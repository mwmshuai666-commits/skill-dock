'use strict'

const { spawn } = require('node:child_process')
const { createHash, randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { ignoredPath, safePath, parseSkill, makeBundle, statOrNull, MAX_BYTES, MAX_FILES } = require('./bundles.cjs')

const source = 'git-connected'
const agents = ['codex', 'claude', 'openclaw']
const gitHash = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/
const repoId = /^[a-f0-9-]{36}$/
const MAX_SKILLS = 300
const MAX_README = 512 * 1024
const nullFile = process.platform === 'win32' ? 'NUL' : '/dev/null'
const sshShorthand = /^([A-Za-z0-9_.-]+)@([A-Za-z0-9.-]+):([^\s:]+)$/

function normalizedRemote(input) {
  if (typeof input !== 'string' || input.length > 600) throw new Error('请输入 Git 仓库的克隆地址。')
  const text = input.trim()
  const shorthand = sshShorthand.exec(text)
  let url
  try { url = new URL(shorthand ? 'ssh://' + shorthand[1] + '@' + shorthand[2] + '/' + shorthand[3] : text) }
  catch { throw new Error('请输入 HTTPS 或 SSH 的 Git 克隆地址。') }
  if (!['https:', 'ssh:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2 ||
      url.search || url.hash || url.password || (url.protocol === 'https:' && url.username) ||
      (url.protocol === 'ssh:' && !/^[A-Za-z0-9_.-]*$/.test(url.username))) {
    throw new Error('请输入 HTTPS 或 SSH 克隆地址，并在单独的认证字段输入令牌。')
  }
  if (url.hostname.startsWith('-') || /[\u0000-\u0020]/.test(text)) throw new Error('Git 仓库地址格式无效。')
  return url
}

function gitEnvironment(transport = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(GIT_|GCM_|ELECTRON_RUN_AS_NODE$)/i.test(key)))
  env.GIT_CONFIG_NOSYSTEM = '1'
  env.GIT_CONFIG_GLOBAL = nullFile
  env.GIT_TERMINAL_PROMPT = '0'
  env.GCM_INTERACTIVE = 'Never'
  env.SSH_ASKPASS_REQUIRE = 'never'
  env.GIT_SSH_COMMAND = 'ssh -o BatchMode=yes'
  env.GIT_OPTIONAL_LOCKS = '0'
  env.GIT_NO_REPLACE_OBJECTS = '1'
  if (process.env.GIT_SSL_CAINFO) env.GIT_SSL_CAINFO = process.env.GIT_SSL_CAINFO
  const config = {
    'core.hooksPath': nullFile,
    'init.templateDir': '',
    'credential.helper': '',
    'http.sslVerify': 'true',
    'http.followRedirects': 'false',
    'protocol.allow': 'never',
    'protocol.https.allow': 'always',
    'protocol.ssh.allow': 'always',
    'protocol.file.allow': transport.local ? 'always' : 'never',
    'fetch.recurseSubmodules': 'false',
    'gc.auto': '0',
    'maintenance.auto': 'false',
  }
  if (process.platform === 'win32') {
    config['http.sslBackend'] = 'schannel'
    if (env.GIT_SSL_CAINFO) config['http.schannelUseSSLCAInfo'] = 'true'
  }
  if (transport.token) {
    config['http.' + transport.url + '.extraHeader'] =
      'Authorization: Basic ' + Buffer.from(transport.username + ':' + transport.token).toString('base64')
  }
  const values = Object.entries(config)
  env.GIT_CONFIG_COUNT = String(values.length)
  values.forEach(([key, value], index) => {
    env['GIT_CONFIG_KEY_' + index] = key
    env['GIT_CONFIG_VALUE_' + index] = value
  })
  return env
}

function gitCommand(args, { gitDir, cwd, transport, input, maximum = 12 * 1024 * 1024, timeout = 18000 } = {}) {
  const command = gitDir ? ['--git-dir=' + gitDir, ...args] : args
  return new Promise((resolve, reject) => {
    const git = spawn('git', command, { cwd, env: gitEnvironment(transport), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    const output = []
    let errorOutput = ''
    let length = 0
    let termination
    const timer = setTimeout(() => {
      termination = new Error('Git 操作超时，请检查网络或选择较小的技能仓库。')
      git.kill()
    }, timeout)
    git.stdout.on('data', bytes => {
      length += bytes.length
      if (length > maximum) {
        termination = new Error('Git 返回的数据超过大小限制。')
        git.kill()
      } else output.push(bytes)
    })
    git.stderr.on('data', bytes => { if (errorOutput.length < 8192) errorOutput += bytes.toString('utf8').slice(0, 8192) })
    git.stdin.on('error', () => {})
    git.on('error', error => {
      clearTimeout(timer)
      reject(new Error(error.code === 'ENOENT' ? '请安装 Git for Windows，并把 git 加入 PATH。' : '无法启动 Git。'))
    })
    git.on('close', code => {
      clearTimeout(timer)
      if (termination) { reject(termination); return }
      if (code === 0) { resolve(Buffer.concat(output, length)); return }
      let message = 'Git 操作失败。请检查克隆地址、分支和仓库读取权限。'
      if (/authentication failed|access denied|401|403|could not read username|terminal prompts disabled|permission denied/i.test(errorOutput)) {
        message = 'Git 仓库认证失败，请检查令牌和读取权限，或确认本机 SSH 密钥可用。'
      } else if (/remote ref|invalid ref|couldn.t find remote/i.test(errorOutput)) {
        message = 'Git 仓库中找不到指定的分支或标签。'
      } else if (/certificate|SSL|schannel|host key verification/i.test(errorOutput)) {
        message = 'Git 无法验证服务器证书或 SSH 主机身份，请检查本机信任配置。'
      }
      reject(new Error(message))
    })
    git.stdin.end(input)
  })
}

function getTree(raw) {
  return raw.toString('utf8').split('\0').filter(Boolean).map(line => {
    const match = /^(\d+) (blob|commit|tree) ([a-f0-9]+) +(\d+|-)\t([\s\S]+)$/.exec(line)
    if (!match || !gitHash.test(match[3])) throw new Error('Git 文件清单格式无效。')
    return { mode: match[1], kind: match[2], hash: match[3], size: Number(match[4]) || 0, file: match[5] }
  }).filter(row => !ignoredPath(row.file))
}

async function readBlobs(options, entries) {
  if (!entries.length) return []
  const total = entries.reduce((sum, file) => sum + file.size, 0)
  if (total > MAX_BYTES || entries.length > MAX_FILES) throw new Error('Git 技能包超过文件数或大小限制。')
  const output = await gitCommand(['cat-file', '--batch'], {
    ...options, input: entries.map(entry => entry.hash).join('\n') + '\n', maximum: total + entries.length * 250,
  })
  let cursor = 0
  return entries.map(entry => {
    const end = output.indexOf(10, cursor)
    const header = output.toString('ascii', cursor, end).split(' ')
    if (end < cursor || header[0] !== entry.hash || header[1] !== 'blob' || Number(header[2]) !== entry.size ||
        output[end + 1 + entry.size] !== 10) throw new Error('Git 文件内容与索引不一致。')
    const value = output.subarray(end + 1, end + 1 + entry.size)
    cursor = end + entry.size + 2
    return value
  })
}

function createGitSources(store, root, crypt) {
  const mirrors = path.join(root, 'git-sources')
  let pending = Promise.resolve()
  function serialize(task) {
    const next = pending.then(task)
    pending = next.catch(() => {})
    return next
  }
  function repo(id) {
    const row = typeof id === 'string' && repoId.test(id) ? store.getGitRepo(id) : null
    if (!row) throw new Error('这个 Git 仓库已断开，请先在设置中连接。')
    return row
  }
  function summary(row, counts = store.gitCounts()) {
    const { index, secret, ...visible } = row
    return { ...visible, hasToken: !!secret, skillCount: index.length,
      installs: counts.filter(event => event.repo_id === row.id).reduce((sum, event) => sum + event.count, 0) }
  }
  function list() {
    const counts = store.gitCounts()
    return store.gitRepos().map(row => summary(row, counts))
  }
  const mirrorFor = id => path.join(mirrors, id)
  const directoryPathspec = folder => folder ? ['--', ':(literal)' + folder] : []

  async function synchronize(row) {
    await fs.mkdir(mirrors, { recursive: true })
    const gitDir = mirrorFor(row.id)
    if (!(await statOrNull(path.join(gitDir, 'HEAD')))) {
      await gitCommand(['init', '--bare', gitDir], { cwd: mirrors })
    }
    const token = row.secret ? crypt.decrypt(row.secret) : ''
    const options = { gitDir, cwd: mirrors }
    const transport = { url: row.url, token, username: row.username, local: row.kind === 'local' }
    await gitCommand(['fetch', '--depth=1', '--no-tags', '--no-recurse-submodules', '--no-auto-maintenance',
      '--', row.url, row.ref || 'HEAD'], { ...options, transport, timeout: 65000 })
    const revision = (await gitCommand(['rev-parse', '--verify', 'FETCH_HEAD^{commit}'], options)).toString('ascii').trim()
    if (!gitHash.test(revision)) throw new Error('无法确认已同步的 Git 提交。')
    const tree = getTree(await gitCommand(['ls-tree', '-r', '-l', '-z', revision, ...directoryPathspec(row.folder)], options))
    const candidates = tree.filter(entry => (entry.file === 'SKILL.md' || entry.file.endsWith('/SKILL.md')) &&
      entry.kind === 'blob' && entry.mode !== '120000' && entry.size <= MAX_README)
    if (candidates.length > MAX_SKILLS) throw new Error('这个目录包含超过 300 个技能，请设置技能子目录。')
    const index = []
    let skipped = 0
    for (let offset = 0; offset < candidates.length; offset += 16) {
      const batch = candidates.slice(offset, offset + 16)
      const contents = await readBlobs(options, batch)
      batch.forEach((entry, number) => {
        try {
          const file = safePath(entry.file)
          const meta = parseSkill(contents[number])
          index.push({ directory: file.slice(0, -'SKILL.md'.length).replace(/\/$/, ''), name: meta.name,
            description: meta.description, version: meta.version })
        } catch { skipped++ }
      })
    }
    await gitCommand(['update-ref', 'refs/skill-dock/snapshot', revision], options)
    const synced = { ...row, revision, index, skipped, syncedAt: Date.now() }
    store.saveGitRepo(synced)
    return summary(synced)
  }

  async function save(form) {
    const previous = form.id ? repo(form.id) : null
    const kind = previous?.kind || form.kind
    if (!['remote', 'local'].includes(kind)) throw new Error('请选择 Git 仓库类型。')
    let url, remote
    if (kind === 'local') {
      if (typeof form.url !== 'string' || !path.isAbsolute(form.url)) throw new Error('请选择本机 Git 仓库目录。')
      url = await fs.realpath(form.url)
      if (!(await fs.stat(url)).isDirectory()) throw new Error('请选择本机 Git 仓库目录。')
    } else {
      remote = normalizedRemote(form.url)
      const address = form.url.trim()
      url = sshShorthand.test(address) ? address : remote.href
    }
    if (previous && previous.url !== url) throw new Error('要连接其他地址，请新增一个 Git 仓库。')
    const label = String(form.label || '').trim().slice(0, 80) || (remote ? remote.pathname.split('/').filter(Boolean).at(-1).replace(/\.git$/i, '') : path.basename(url))
    const ref = String(form.ref || '').trim()
    if (ref && (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/.test(ref) || ref.includes('..') || ref.includes('//') || ref.endsWith('/'))) {
      throw new Error('请输入有效的 Git 分支、标签或提交。')
    }
    const folder = String(form.folder || '').trim().replaceAll('\\', '/').replace(/^\.\/|\/$/g, '')
    if (folder) safePath(folder)
    const username = remote?.protocol === 'https:' ? String(form.username || '').trim() || (remote.hostname === 'github.com' ? 'x-access-token' : 'oauth2') : ''
    if (username && !/^[A-Za-z0-9_.@+-]{1,100}$/.test(username)) throw new Error('Git 用户名格式无效。')
    let secret = (form.clearToken ? null : previous?.secret) || null
    if (form.token) {
      if (remote?.protocol !== 'https:' || typeof form.token !== 'string' || !/^[\x21-\x7e]{1,2048}$/.test(form.token)) {
        throw new Error('HTTPS 访问令牌格式无效。')
      }
      secret = crypt.encrypt(form.token)
    }
    return serialize(async () => {
      if (previous && !store.getGitRepo(previous.id)) throw new Error('Git 仓库已断开。')
      if (store.gitRepos().some(row => row.id !== previous?.id && row.url === url && row.ref === ref && row.folder === folder)) {
        throw new Error('这个 Git 仓库和目录已经连接。')
      }
      const id = previous?.id || randomUUID()
      try { return await synchronize({ id, label, kind, url, ref, folder, username, secret }) }
      catch (error) {
        if (!previous) await fs.rm(mirrorFor(id), { recursive: true, force: true }).catch(() => {})
        throw error
      }
    })
  }

  function refresh(id) { return serialize(() => synchronize(repo(id))) }
  function remove(id) {
    return serialize(async () => {
      const row = repo(id)
      await fs.rm(mirrorFor(row.id), { recursive: true, force: true })
      store.removeGitRepo(row.id)
      return true
    })
  }

  function item(row, entry, value = 0) {
    const suffix = createHash('sha256').update(entry.directory).digest('hex').slice(0, 24)
    return {
      id: 'connected-git:' + row.id + ':' + suffix, name: entry.name, title: entry.name,
      description: entry.description, publisher: row.label, sources: [source], agents, url: '',
      kind: 'skill', version: entry.version || row.revision.slice(0, 8), icon: 'code', tone: 'mint',
      metrics: [{ source, key: 'installs', value, scope: 'skill' }],
      locator: { kind: 'connected-git', repoId: row.id, directory: entry.directory },
    }
  }

  function search(query = '', matchUrl = false) {
    let repos = store.gitRepos()
    const counts = new Map(store.gitCounts().map(row => [row.skill_id, row.count]))
    if (matchUrl) {
      let url
      const comparable = value => normalizedRemote(value).href.replace(/\.git\/?$/, '').replace(/\/$/, '')
      try { url = comparable(query) }
      catch { return null }
      repos = repos.filter(row => row.kind === 'remote' && comparable(row.url) === url)
      if (!repos.length) return null
    }
    const terms = matchUrl || !query ? [] : query.toLowerCase().split(/\s+/)
    const items = repos.flatMap(row => row.index.map(entry => {
      const skill = item(row, entry)
      skill.metrics[0].value = counts.get(skill.id) || 0
      return skill
    })).filter(skill => {
      const searchable = [skill.name, skill.publisher, skill.description, skill.locator.directory].join(' ').toLowerCase()
      return terms.every(term => searchable.includes(term))
    })
    return { items, saved: Math.max(0, ...repos.map(row => row.syncedAt)) || null, connected: repos.length }
  }

  async function fetchSkill(skill, fresh) {
    const reference = skill.locator
    return serialize(async () => {
      let row = repo(reference.repoId)
      if (fresh) { await synchronize(row); row = repo(row.id) }
      const indexed = row.index.find(entry => entry.directory === reference.directory)
      if (!indexed) throw new Error('该技能已从同步的 Git 目录移除。')
      const options = { gitDir: mirrorFor(row.id), cwd: mirrors }
      const prefix = indexed.directory ? indexed.directory + '/' : ''
      const tree = getTree(await gitCommand(['ls-tree', '-r', '-l', '-z', row.revision, ...directoryPathspec(indexed.directory)], options))
        .filter(entry => entry.file.startsWith(prefix))
      if (tree.some(entry => entry.kind !== 'blob' || entry.mode === '120000')) throw new Error('Git 技能目录包含链接或子模块。')
      const paths = tree.map(entry => safePath(entry.file.slice(prefix.length)))
      const contents = await readBlobs(options, tree)
      const bundle = makeBundle(new Map(paths.map((name, index) => [name, contents[index]])))
      const count = store.gitCounts().find(entry => entry.skill_id === skill.id)?.count || 0
      const current = item(row, indexed, count)
      return { bundle, item: current, revision: row.revision, version: current.version }
    })
  }

  return { list, save, refresh, remove, search, fetchSkill }
}

module.exports = { createGitSources }
