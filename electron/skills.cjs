'use strict'

const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const {
  readImport, readFolder, summarize, statOrNull, writeFolder, writeZip, validName, parseSkill,
} = require('./bundles.cjs')
const { agents, expandAgents } = require('./catalog.cjs')

const names = { codex: 'Codex', claude: 'Claude Code', openclaw: 'OpenClaw', antigravity: 'Antigravity', marvis: 'Marvis' }
const samePath = (a, b) => {
  const left = path.resolve(a)
  const right = path.resolve(b)
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right
}
const entryId = location => createHash('sha256').update(process.platform === 'win32' ? location.toLowerCase() : location).digest('hex')
const targets = [
  ['codex-user', 'codex', '用户级', ['.agents', 'skills']],
  ['codex-project', 'codex', '项目级', ['.agents', 'skills']],
  ['claude-user', 'claude', '用户级', ['skills']],
  ['claude-project', 'claude', '项目级', ['.claude', 'skills']],
  ['openclaw-user', 'openclaw', '共享级', ['skills']],
  ['openclaw-workspace', 'openclaw', '工作区', ['skills']],
  ['antigravity-user', 'antigravity', '全局', ['.gemini', 'config', 'skills']],
  ['antigravity-project', 'antigravity', '项目级', ['.agents', 'skills']],
  ['marvis-user', 'marvis', '本机账户', ['skills', 'custom']],
]
const targetKeys = new Set(targets.map(([id]) => id))
const sharedProjectAgents = ['codex', 'antigravity']

function isSharedProjectRoot(root) {
  return samePath(root, path.join(path.dirname(path.dirname(root)), '.agents', 'skills'))
}

function withSharedProject(record) {
  return sharedProjectAgents.includes(record.agent) && isSharedProjectRoot(record.root)
    ? { ...record, sharedAgents: sharedProjectAgents } : record
}

function validPath(configured, fallback) {
  return typeof configured === 'string' && path.isAbsolute(configured) && !configured.startsWith('\\\\.\\')
    ? path.normalize(configured) : fallback
}

async function ensureRoot(location, create = false) {
  const requested = path.resolve(location)
  let ancestor = requested
  while (true) {
    const stat = await statOrNull(ancestor)
    if (stat) {
      if (!stat.isDirectory() || stat.isSymbolicLink() || !samePath(await fs.realpath(ancestor), ancestor)) {
        throw new Error('技能目录或上级路径包含链接，或不是实际文件夹。')
      }
      break
    }
    const parent = path.dirname(ancestor)
    if (parent === ancestor) throw new Error('找不到技能目录所属的磁盘。')
    ancestor = parent
  }
  if (create && !samePath(ancestor, requested)) {
    await fs.mkdir(requested, { recursive: true })
    return ensureRoot(requested)
  }
  return samePath(ancestor, requested)
}

function availableAgents(bundle, item) {
  if (bundle.pluginManifest) return []
  const authored = bundle.compatibility.toLowerCase()
  const notes = bundle.readme.slice(0, 16000)
  const reservedClaude = ['synced', 'anthropic-skills'].includes(bundle.name)
  if (/for openclaw only|only (?:works|runs) (?:on|in) openclaw|openclaw only/i.test(notes + '\n' + authored)) return ['openclaw']
  if (/for claude code only|claude code only/i.test(notes + '\n' + authored)) return reservedClaude ? [] : ['claude']
  if (/(?:for )?(?:google )?antigravity only|only (?:works|runs) (?:on|in) (?:google )?antigravity/i.test(notes + '\n' + authored)) return ['antigravity']
  if (/marvis only|only (?:works|runs) (?:on|in) marvis|仅适用于马维斯/i.test(notes + '\n' + authored)) return ['marvis']
  if (item.locator?.kind === 'clawhub') return ['openclaw']
  return agents.filter(agent => agent !== 'claude' || !reservedClaude)
}

async function folderHash(location) {
  return summarize(await readFolder(location, { skipIgnored: false })).hash
}

function createSkillService(store, catalog, { home = os.homedir(), env = process.env, trash } = {}) {
  const tickets = new Map()
  const pendingImports = new Map()
  const temporaryLocations = new Map()
  const scanned = new Map()
  const claudeRoot = validPath(env.CLAUDE_CONFIG_DIR, path.join(home, '.claude'))
  const clawRoot = validPath(env.OPENCLAW_STATE_DIR, path.join(home, '.openclaw'))
  let mutations = Promise.resolve()

  function serialize(fn) {
    const current = mutations.then(fn)
    mutations = current.catch(() => {})
    return current
  }

  function boundedSet(map, key, value, max) {
    map.set(key, value)
    while (map.size > max) map.delete(map.keys().next().value)
  }

  function prepareTicket(detail, bundle) {
    const token = randomUUID()
    const { files, ...metadata } = bundle
    const compatible = availableAgents(bundle, detail.item)
    const supported = expandAgents(detail.item.agents)
    const entry = { ...detail, ...metadata, kind: 'bundle', token,
      item: { ...detail.item, agents: supported },
      agents: compatible.filter(agent => supported.includes(agent)) }
    boundedSet(tickets, token, entry, 100)
    return entry
  }

  function ticketFor(token) {
    const entry = tickets.get(token)
    if (!entry) throw new Error('预览已失效，请重新打开技能详情。')
    return entry
  }

  async function prepareImport(location) {
    const { bundles, errors } = await readImport(location)
    const prepared = await Promise.all(bundles.map(async bundle => {
      const saved = await store.saveBundle(bundle)
      const token = randomUUID()
      boundedSet(pendingImports, token, saved.hash, 100)
      const entries = store.byName(bundle.name)
      const previous = entries[0]
      return { ...saved, token, duplicate: previous?.title || '', unchanged: previous?.hash === bundle.hash }
    }))
    return { prepared, errors, filename: path.basename(location) }
  }

  function saveLibraryBundle(bundle, mode, compatibleAgents, categories) {
    const sameName = store.byName(bundle.name)
    const existing = mode === 'update' ? sameName[0] : null
    if (existing?.hash === bundle.hash) return existing
    const now = Date.now()
    const revisionCount = (existing?.revisionCount ?? existing?.revisions.length ?? 0) + 1
    const version = bundle.version || '修订 ' + revisionCount
    const entry = {
      id: existing?.id || randomUUID(),
      title: existing?.title || (sameName.length ? bundle.name + '（副本 ' + sameName.length + '）' : bundle.name),
      name: bundle.name, description: bundle.description, hash: bundle.hash, version, updatedAt: now, revisionCount,
      categories: categories?.length ? categories : existing?.categories,
      revisions: [{ hash: bundle.hash, version, date: now, agents: compatibleAgents },
        ...(existing?.revisions ?? []).filter(revision => revision.hash !== bundle.hash)],
    }
    store.saveLibrary(entry)
    return entry
  }

  function saveImports(request) {
    if (!Array.isArray(request) || !request.length || request.length > 32) throw new Error('请选择要保存的技能。')
    const selected = request.map(({ token, mode }) => {
      const hash = pendingImports.get(token)
      if (!hash || !['copy', 'update'].includes(mode)) throw new Error('导入预览已失效，请重新选择文件。')
      return { bundle: store.getBundle(hash), token, mode }
    })
    const entries = store.transact(() => selected.map(({ bundle, mode }) => saveLibraryBundle(bundle, mode)))
    selected.forEach(row => pendingImports.delete(row.token))
    return entries
  }

  function saveRemote(token) {
    const detail = ticketFor(token)
    if (detail.libraryId) return store.getLibrary(detail.libraryId)
    const bundle = store.getBundle(detail.hash)
    return store.transact(() => {
      const sameCopy = store.byName(detail.name).find(entry => {
        if (entry.hash !== detail.hash) return false
        const supported = entry.revisions[0]?.agents
          ? expandAgents(entry.revisions[0].agents) : availableAgents(bundle, libraryItem(entry))
        return supported.length === detail.agents.length && supported.every(agent => detail.agents.includes(agent))
      })
      if (!sameCopy) return saveLibraryBundle(bundle, 'copy', detail.agents, detail.item.categories)
      const categories = [...new Set([...(sameCopy.categories ?? []), ...(detail.item.categories ?? [])])]
      if (categories.length === (sameCopy.categories?.length ?? 0)) return sameCopy
      const entry = { ...sameCopy, categories }
      store.saveLibrary(entry)
      return entry
    })
  }

  function libraryItem(entry, compatibleAgents = agents) {
    return { id: entry.id, kind: 'skill', name: entry.name, title: entry.title, description: entry.description,
      publisher: '本地技能库', sources: [], metrics: [], categories: entry.categories,
      agents: compatibleAgents, url: '', version: entry.version, icon: 'tools', tone: 'violet' }
  }

  async function libraryDetail(id, revision) {
    const entry = store.getLibrary(id)
    if (!entry) throw new Error('未找到这个本地技能。')
    const version = revision ? entry.revisions.find(candidate => candidate.hash === revision) : entry.revisions[0]
    if (!version) throw new Error('未找到这个版本。')
    const bundle = await store.loadBundle(version.hash)
    return prepareTicket({
      item: libraryItem(entry, version.agents), libraryId: entry.id, displayVersion: version.version, revision: version.hash,
      history: entry.revisions,
    }, bundle)
  }

  async function remoteDetail(idOrItem, fresh = false) {
    const item = typeof idOrItem === 'string' ? catalog.get(idOrItem) : idOrItem
    if (!item) throw new Error('搜索结果已失效，请重新搜索。')
    if (item.kind === 'plugin') return { kind: 'plugin', item }
    if (item.kind === 'repository') return { kind: 'repository', item, children: await catalog.repositoryItems(item) }
    // Store the freshly inspected bundle so installation uses exactly the files shown in its preview.
    const remote = await catalog.fetchSkill(item, fresh)
    await store.saveBundle(remote.bundle)
    return prepareTicket({ item: remote.item, revision: remote.revision, displayVersion: remote.version }, remote.bundle)
  }

  async function clawWorkspace() {
    const override = store.get('workspace')
    if (override) return override
    const config = validPath(env.OPENCLAW_CONFIG_PATH, path.join(clawRoot, 'openclaw.json'))
    try {
      const stat = await statOrNull(config)
      if (stat?.isFile() && stat.size < 1024 * 1024) {
        const text = (await fs.readFile(config, 'utf8')).replace(/^\uFEFF/, '')
        const configured = JSON.parse(text).agents?.defaults?.workspace
        if (typeof configured === 'string' && /^~[\\/]/.test(configured)) return path.join(home, configured.slice(2))
        if (validPath(configured, null)) return configured
      }
    } catch {
      // The default workspace is offered when the configuration cannot be read.
    }
    const defaultPath = path.join(clawRoot, 'workspace')
    return (await statOrNull(defaultPath).catch(() => null))?.isDirectory() ? defaultPath : null
  }

  async function marvisProfile() {
    const roaming = validPath(env.APPDATA, path.join(home, 'AppData', 'Roaming'))
    const directory = path.join(roaming, 'Tencent', 'Marvis', 'User')
    const entries = await fs.readdir(directory, { withFileTypes: true }).catch(() => [])
    const profiles = (await Promise.all(entries.filter(entry => entry.isDirectory()).map(async entry => {
      const folder = path.join(directory, entry.name)
      const current = await statOrNull(path.join(folder, 'skills', 'custom')).catch(() => null)
      return current?.isDirectory() && !current.isSymbolicLink() ? { name: entry.name, folder } : null
    }))).filter(Boolean)
    const signedIn = profiles.filter(profile => profile.name !== 'default_user')
    if (signedIn.length === 1) return signedIn[0].folder
    return signedIn.length ? null : profiles.find(profile => profile.name === 'default_user')?.folder ?? null
  }

  async function targetList() {
    const project = store.get('project')
    const [workspace, marvis] = await Promise.all([clawWorkspace(), marvisProfile()])
    const baseFor = {
      'codex-user': home, 'codex-project': project, 'claude-user': claudeRoot, 'claude-project': project,
      'openclaw-user': clawRoot, 'openclaw-workspace': workspace,
      'antigravity-user': home, 'antigravity-project': project,
      'marvis-user': marvis,
    }
    const detectionTests = {
      codex: [validPath(env.CODEX_HOME, path.join(home, '.codex')), path.join(home, '.agents', 'skills')],
      claude: [claudeRoot],
      openclaw: [clawRoot],
      antigravity: [path.join(home, '.gemini', 'config', 'skills'), path.join(home, '.gemini', 'antigravity'),
        path.join(validPath(env.LOCALAPPDATA, path.join(home, 'AppData', 'Local')), 'Programs', 'Antigravity')],
      marvis: marvis ? [marvis] : [],
    }
    const detected = {}
    await Promise.all(Object.entries(detectionTests).map(async ([agent, locations]) => {
      const dirs = await Promise.all(locations.map(async location => !!(await statOrNull(location).catch(() => null))))
      detected[agent] = dirs.some(Boolean)
    }))
    return Promise.all(targets.map(async ([id, agent, scope, segments]) => {
      const custom = store.get('target:' + id)
      const defaultPath = baseFor[id] ? path.join(baseFor[id], ...segments) : null
      const location = custom || defaultPath
      let state = 'unconfigured'
      let error = ''
      if (location) {
        try { state = await ensureRoot(location) ? 'present' : 'creatable' } catch (cause) {
          state = 'blocked'
          error = cause.message
        }
      }
      return { id, agent, agentName: names[agent], scope, path: location, state, error, custom: Boolean(custom), detected: detected[agent] }
    }))
  }

  async function locations() {
    return { project: store.get('project'), workspace: await clawWorkspace(), targets: await targetList(), quickTarget: store.get('quick-install-target') }
  }

  async function setQuickTarget(id) {
    if (id === null) store.set('quick-install-target', null)
    else {
      if (typeof id !== 'string' || !targetKeys.has(id)) throw new Error('请选择有效的技能安装位置。')
      const target = (await targetList()).find(row => row.id === id)
      if (!target?.path || target.state === 'blocked') throw new Error('该应用的技能目录暂不可用。')
      store.set('quick-install-target', id)
    }
    return locations()
  }

  async function selectedDirectory(value) {
    const selected = await fs.realpath(value)
    if (!(await fs.stat(selected)).isDirectory()) throw new Error('请选择一个文件夹。')
    if (samePath(selected, path.parse(selected).root)) throw new Error('请选择磁盘下的具体文件夹。')
    return selected
  }

  async function setLocation(key, value) {
    if (!['project', 'workspace'].includes(key) && !targetKeys.has(key)) throw new Error('无效的安装位置。')
    const selected = value ? await selectedDirectory(value) : null
    store.set(targetKeys.has(key) ? 'target:' + key : key, selected)
    return locations()
  }

  async function installFolderOptions(token, targetId) {
    const entry = ticketFor(token)
    const target = (await targetList()).find(row => row.id === targetId)
    if (!target || !entry.agents.includes(target.agent)) throw new Error('技能与安装目标不兼容。')
    return target.path
  }

  async function chooseInstallFolder(token, targetId, location) {
    await installFolderOptions(token, targetId)
    if (typeof location !== 'string' || location.length > 1024) throw new Error('请输入完整的安装目录路径。')
    let value = location.trim()
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1)
    if (!path.isAbsolute(value) || /[\u0000-\u001f]/.test(value)) throw new Error('请输入完整的安装目录路径。')
    if (process.platform === 'win32') {
      const windowsPath = value.replaceAll('/', '\\')
      if (!/^(?:[a-z]:\\|\\\\[^\\]+\\[^\\]+\\?)/i.test(windowsPath) || /^\\\\[?.]\\/.test(windowsPath)) {
        throw new Error('请输入带磁盘盘符或网络共享名称的完整路径。')
      }
      const parts = windowsPath.slice(path.parse(windowsPath).root.length).split('\\').filter(Boolean)
      const invalid = /[<>:"|?*]|[. ]$|^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i
      if (parts.some(part => part !== '.' && part !== '..' && invalid.test(part))) throw new Error('目录名称包含 Windows 无法使用的字符。')
    }
    const normalized = path.resolve(value)
    if (samePath(normalized, path.parse(normalized).root)) throw new Error('请选择磁盘下的具体文件夹。')
    const chosen = await ensureRoot(normalized) ? await selectedDirectory(normalized) : normalized
    const selection = { id: randomUUID(), path: chosen }
    boundedSet(temporaryLocations, selection.id, { token, targetId, path: chosen }, 150)
    return selection
  }

  function recordedTarget(record) {
    return { id: record.targetId, agent: record.agent, agentName: record.agentName, scope: record.scope,
      path: record.root, state: 'creatable', error: '', custom: true, detected: true }
  }

  async function scanInstalled() {
    scanned.clear()
    const known = new Map(store.installs().map(record => [record.id, record]))
    const list = await targetList()
    const warnings = []

    async function scan(root, directory, target, depth, budget) {
      if (depth > 4 || budget.count >= 350) return
      const entries = await fs.readdir(directory, { withFileTypes: true })
      for (const file of entries) {
        if (file.name.startsWith('.') || ++budget.count > 350) continue
        if (!file.isDirectory() && !file.isSymbolicLink()) continue
        const location = path.join(directory, file.name)
        const id = entryId(location)
        const registered = known.get(id)
        if (registered || scanned.has(id)) continue
        try {
          const readme = path.join(location, 'SKILL.md')
          const stat = await statOrNull(readme)
          if (stat?.isFile()) {
            let skill = null
            if (stat.size <= 512 * 1024) {
              try { skill = parseSkill(await fs.readFile(readme)) } catch { /* keep legacy folders visible */ }
            }
            scanned.set(id, withSharedProject({ id, name: skill?.name || file.name, title: skill?.name || file.name, version: skill?.version || '',
              path: location, root, targetId: target.id, agent: target.agent, agentName: target.agentName,
              scope: target.scope, managed: false, status: 'external' }))
          } else if (file.isDirectory()) await scan(root, location, target, depth + 1, budget)
        } catch (error) {
          if (error.code !== 'ENOENT') warnings.push(target.agentName + ' · ' + error.message)
        }
      }
    }

    for (const target of list.filter(target => target.state === 'present')) {
      try { await scan(target.path, target.path, target, 0, { count: 0 }) }
      catch (error) { warnings.push(target.agentName + ' · ' + error.message) }
    }
    // Older Codex installations sometimes retain skills under CODEX_HOME; discover those as external.
    const legacy = path.join(detectionRoot(), 'skills')
    if (!list.some(target => target.path && samePath(target.path, legacy))) {
      const stat = await statOrNull(legacy).catch(() => null)
      if (stat?.isDirectory()) await scan(legacy, legacy, { id: 'codex-legacy', agent: 'codex', agentName: 'Codex', scope: '历史目录' }, 0, { count: 0 }).catch(error => warnings.push(error.message))
    }

    for (const record of known.values()) {
      let status = 'installed'
      try {
        const stat = await statOrNull(record.path)
        if (!stat) status = 'missing'
        else if (!stat.isDirectory() || stat.isSymbolicLink() || await folderHash(record.path) !== record.hash) status = 'modified'
        else if (record.libraryId && store.getLibrary(record.libraryId)?.hash !== record.hash) status = 'update'
      } catch { status = 'modified' }
      scanned.set(record.id, withSharedProject({ ...record, managed: true, status }))
    }
    return { items: [...scanned.values()].sort((a, b) => Number(b.managed) - Number(a.managed) || a.title.localeCompare(b.title)), warnings: [...new Set(warnings)].slice(0, 6) }
  }

  function detectionRoot() { return validPath(env.CODEX_HOME, path.join(home, '.codex')) }

  async function cleanStage(stage) {
    await fs.rm(stage, { force: true, recursive: true }).catch(() => {})
  }

  async function createStage(root) {
    try { return await fs.mkdtemp(path.join(path.dirname(root), '.skill-dock-')) }
    catch (error) {
      if (!['EACCES', 'EPERM', 'EROFS'].includes(error.code)) throw error
      return fs.mkdtemp(path.join(root, '.skill-dock-'))
    }
  }

  async function recover(operation) {
    const { id, type, stage, destination, record } = operation
    const targetRoot = path.dirname(destination)
    const stageParents = [path.dirname(targetRoot), targetRoot]
    if (!stageParents.includes(path.dirname(stage)) || !path.basename(stage).startsWith('.skill-dock-')) {
      throw new Error('检测到无效的安装暂存位置。')
    }
    const staged = path.join(stage, 'incoming')
    const backup = path.join(stage, 'previous')
    const live = await statOrNull(destination)
    const old = await statOrNull(backup)
    if (type === 'remove') {
      if (old && live) throw new Error('卸载暂存期间发现了同名目录，请检查 ' + destination)
      if (old || !live) {
        // The rename happened before the interruption; finish the uninstall on the next launch.
        if (old && trash) await trash(backup)
        else if (old) await fs.rename(backup, destination)
        if (old && !trash) store.abort(id)
        else store.finish(operation, null)
      } else store.abort(id)
    } else {
      const incoming = await statOrNull(staged)
      if (!incoming && live && record && live.isDirectory() && !live.isSymbolicLink() && await folderHash(destination) === record.hash) {
        store.finish(operation, record)
      } else if (live && old) {
        throw new Error('暂存时发现了本地变更，请检查 ' + destination)
      } else {
        if (!live && old) await fs.rename(backup, destination)
        store.abort(id)
      }
    }
    await cleanStage(stage)
  }

  async function recoverAll() {
    const issues = []
    for (const operation of store.operations()) {
      try { await recover(operation) } catch (error) { issues.push(error.message) }
    }
    return issues
  }

  async function installOne(entry, bundle, target, updateId) {
    if (!target || !target.path || target.state === 'blocked') throw new Error(target?.error || '请先配置安装目录。')
    if (!entry.agents.includes(target.agent)) throw new Error('该技能的安装范围不包括 ' + target.agentName + '。')
    if (!validName(bundle.name)) throw new Error('技能名称无效。')
    const root = path.resolve(target.path)
    await ensureRoot(root, true)
    const destination = path.join(root, bundle.name)
    const id = entryId(destination)
    const previous = store.getInstall(id)
    const live = await statOrNull(destination)
    const currentIsManaged = previous && previous.item.id === entry.item.id
    if (updateId && (!currentIsManaged || id !== updateId)) throw new Error('安装位置或技能名称发生变化，无法自动更新。')
    const sharedProject = isSharedProjectRoot(root) && sharedProjectAgents.includes(previous?.agent) && sharedProjectAgents.includes(target.agent)
    if (currentIsManaged && previous.agent !== target.agent && !sharedProject) {
      throw new Error('此目录已有 ' + previous.agentName + ' 的安装记录，请选择另一个目录。')
    }
    if (live) {
      if (!live.isDirectory() || live.isSymbolicLink() || !currentIsManaged) throw new Error('已有同名文件或技能。请使用其他安装位置。')
      if (await folderHash(destination) !== previous.hash) throw new Error('现有技能包含本地修改，请先备份并移出该目录。')
      if (previous.hash === bundle.hash) {
        return { status: 'unchanged', path: destination, message: sharedProject && previous.agent !== target.agent ? '共享目录已安装' : '此版本已安装' }
      }
      if (!updateId) throw new Error('已有其他版本，请在「已安装」中确认更新。')
    }

    const stage = await createStage(root)
    const incoming = path.join(stage, 'incoming')
    const backup = path.join(stage, 'previous')
    const record = {
      id, targetId: target.id, agent: target.agent, agentName: target.agentName, scope: target.scope,
      path: destination, root, name: bundle.name, title: entry.item.title, hash: bundle.hash,
      item: entry.item, libraryId: entry.libraryId || null, revision: entry.revision,
      version: entry.displayVersion, installedAt: Date.now(),
    }
    const operation = { id: randomUUID(), type: 'install', stage, destination, record, countNewGitInstall: !live && !updateId }
    let journaled = false
    try {
      await writeFolder(bundle.files, incoming)
      store.begin(operation)
      journaled = true
      if (live) await fs.rename(destination, backup)
      // Detect a directory created by another process while the files were staged.
      if (await statOrNull(destination)) throw new Error('安装位置刚刚出现了同名目录。')
      await fs.rename(incoming, destination)
      store.finish(operation, record)
      await cleanStage(stage)
      return { status: 'installed', path: destination, message: updateId ? '已更新' : '已安装' }
    } catch (error) {
      if (journaled) await recover(operation).catch(() => {})
      else await cleanStage(stage)
      if (store.getInstall(id)?.hash === bundle.hash) return { status: 'installed', path: destination, message: updateId ? '已更新' : '已安装' }
      throw error
    }
  }

  async function install(token, targetIds, updateId = '', selections = {}) {
    const entry = ticketFor(token)
    const bundle = await store.loadBundle(entry.hash)
    if (!Array.isArray(targetIds) || !targetIds.length || targetIds.length > targets.length || targetIds.some(id => !targetKeys.has(id))) {
      throw new Error('请选择有效的安装目标。')
    }
    return serialize(async () => {
      const list = await targetList()
      const update = updateId ? store.getInstall(updateId) : null
      if (updateId && (!update || targetIds.length !== 1 || targetIds[0] !== update.targetId)) {
        throw new Error('找不到要更新的原安装位置。')
      }
      const result = []
      for (const id of new Set(targetIds)) {
        let target = update ? recordedTarget(update) : list.find(row => row.id === id)
        const selectionId = selections?.[id]
        try {
          if (!update && selectionId) {
            const location = temporaryLocations.get(selectionId)
            if (!location || location.token !== token || location.targetId !== id) throw new Error('目录选择已失效，请重新选择。')
            target = { ...target, path: location.path, state: 'present', error: '', custom: true, scope: '自选目录' }
          }
          const installed = await installOne(entry, bundle, target, updateId)
          result.push({ targetId: id, label: target.agentName + ' · ' + target.scope, ...installed })
        } catch (error) {
          result.push({ targetId: id, label: target.agentName + ' · ' + target.scope, path: target.path, status: 'error', message: error.message })
        }
      }
      return result
    })
  }

  async function previewUpdate(id) {
    const record = store.getInstall(id)
    if (!record) throw new Error('该技能由其他方式安装。')
    const detail = record.libraryId ? await libraryDetail(record.libraryId) : await remoteDetail(record.item, true)
    const existing = await statOrNull(record.path)
    return { ...detail, update: { id, target: recordedTarget(record), current: record.version,
      unchanged: detail.hash === record.hash && !!existing, path: record.path } }
  }

  async function quickInstall(id, targetId, remember = false) {
    const item = catalog.get(id)
    const target = (await targetList()).find(row => row.id === targetId)
    if (item.kind !== 'skill' || !target || !target.path || target.state === 'blocked' || !expandAgents(item.agents).includes(target.agent)) {
      throw new Error('请选择和技能兼容的应用目录。')
    }
    const detail = await remoteDetail(item)
    const [result] = await install(detail.token, [targetId])
    if (remember && result.status !== 'error') store.set('quick-install-target', targetId)
    return result
  }

  async function removeInstall(id) {
    return serialize(async () => {
      const record = store.getInstall(id)
      if (!record) throw new Error('只能卸载由技能坞管理的技能。')
      if (!(await statOrNull(record.path))) { store.removeInstall(id); return true }
      await ensureRoot(record.root)
      const stat = await statOrNull(record.path)
      if (!stat?.isDirectory() || stat.isSymbolicLink() || await folderHash(record.path) !== record.hash) {
        throw new Error('技能目录有本地变更，请先备份并手动管理。')
      }
      const stage = await createStage(record.root)
      const backup = path.join(stage, 'previous')
      const operation = { id: randomUUID(), type: 'remove', stage, destination: record.path, installId: id }
      try {
        store.begin(operation)
        await fs.rename(record.path, backup)
        if (trash) await trash(backup)
        store.finish(operation, null)
        await cleanStage(stage)
      } catch (error) {
        let restored = true
        if (await statOrNull(backup)) {
          try { await fs.rename(backup, record.path) } catch { restored = false }
        }
        if (restored) await recover(operation).catch(() => {})
        if (store.getInstall(id)) throw error
      }
      return true
    })
  }

  async function exportBundle(token, destination, folderLayout = false) {
    const entry = ticketFor(token)
    const bundle = await store.loadBundle(entry.hash)
    const folder = await fs.mkdtemp(path.join(path.dirname(destination), '.skill-dock-export-'))
    try {
      const temporary = path.join(folder, 'bundle.zip')
      await writeZip(bundle.files, temporary, folderLayout ? bundle.name : '')
      await fs.rename(temporary, destination)
    } finally { await cleanStage(folder) }
  }

  async function exportFolder(token, parent) {
    const entry = ticketFor(token)
    const bundle = await store.loadBundle(entry.hash)
    const directory = await fs.realpath(parent)
    if (!(await ensureRoot(directory))) throw new Error('请选择有效的导出目录。')
    const destination = path.join(directory, bundle.name)
    if (await statOrNull(destination)) throw new Error('此位置已有同名文件或文件夹，请选择其他位置。')
    const stage = await fs.mkdtemp(path.join(directory, '.skill-dock-export-'))
    try {
      const exported = path.join(stage, bundle.name)
      await writeFolder(bundle.files, exported)
      await fs.rename(exported, destination)
      return destination
    } finally { await cleanStage(stage) }
  }

  return {
    prepareImport, saveImports, library: store.library, libraryDetail, ticketFor, remoteDetail, exportBundle, exportFolder,
    locations, setLocation, installFolderOptions, chooseInstallFolder, scanInstalled, install, previewUpdate, removeInstall, recoverAll, saveRemote,
    waitForWrites: () => mutations,
    quickInstall, setQuickTarget,
    installedPath: id => (store.getInstall(id) || scanned.get(id))?.path,
    targetKeys,
  }
}

module.exports = { createSkillService }
