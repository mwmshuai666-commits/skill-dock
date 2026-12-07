'use strict'

const { createHash } = require('node:crypto')
const { MAX_BYTES, MAX_FILES, ignoredPath, safePath, makeBundle, readZip, findBundles } = require('./bundles.cjs')

const ids = ['skills-sh', 'clawhub', 'skillhub', 'skillsmp', 'anthropic', 'github', 'claude-market', 'git-connected']
const agents = ['codex', 'claude', 'openclaw', 'antigravity', 'marvis']
function expandAgents(supported) {
  return supported.includes('codex') && supported.includes('openclaw')
    ? [...new Set([...supported, 'antigravity', 'marvis'])] : supported
}
const publisherSites = new Set(['open.feishu.cn', 'uizze.sh'])
const hosts = new Set(['api.github.com', 'raw.githubusercontent.com', 'clawhub.ai', 'www.clawhub.ai', 'skills.sh', 'www.skills.sh', 'claude.com',
  'api.skillhub.cn', 'skillsmp.com', 'www.skillsmp.com', 'skillhub-1388575217.cos.accelerate.myqcloud.com',
  'skillhub-1388575217.cos.ap-guangzhou.myqcloud.com', ...publisherSites])
const pageSize = 32
const categoryQueries = {
  integrations: 'integration', automation: 'automation', research: 'research', development: 'development',
  productivity: 'productivity', communication: 'communication', creative: 'design', knowledge: 'knowledge',
  agents: 'agent', operations: 'devops', security: 'security', finance: 'finance', lifestyle: 'lifestyle', other: '',
}
const hubCategories = {
  'office-efficiency': ['productivity'], 'content-creation': ['creative'], 'dev-programming': ['development'],
  'data-analysis': ['research'], 'design-media': ['creative'], 'ai-agent': ['agents'],
  'knowledge-management': ['knowledge'], 'education': ['knowledge'], 'it-ops-security': ['operations', 'security'],
  'life-service': ['lifestyle'],
}
const mpCategories = {
  integrations: 'productivity-tools', automation: 'automation-tools', productivity: 'productivity-tools',
  knowledge: 'knowledge-base', agents: 'llm-ai', security: 'security', finance: 'finance-investment',
}
const officialRepo = 'anthropics/skills'
const marketRepo = 'anthropics/claude-plugins-official'
const localOfficial = [
  ['frontend-design', '设计有辨识度的网页、组件与视觉界面。', 'design'],
  ['pdf', '读取、提取、合并及处理 PDF 文件。', 'document'],
  ['skill-creator', '编写、评估并迭代自己的 Agent Skill。', 'tools'],
  ['docx', '创建、编辑和检查 Word 文档。', 'document'],
  ['xlsx', '处理电子表格、公式和结构化数据。', 'document'],
  ['pptx', '制作、修改和检查 PowerPoint 演示文稿。', 'design'],
  ['doc-coauthoring', '协作编写规范、提案和技术文档。', 'document'],
  ['canvas-design', '在画布上设计海报及静态视觉作品。', 'design'],
  ['theme-factory', '为文档、网页和演示稿应用统一主题。', 'design'],
  ['webapp-testing', '检查本地网页应用的功能和交互。', 'code'],
]
const tones = {
  design: ['design', 'violet'], document: ['document', 'ice'],
  tools: ['tools', 'amber'], code: ['code', 'mint'],
}
const plain = (value, limit = 1000) => typeof value === 'string' ? value.trim().slice(0, limit) : ''
const segment = /^[a-z0-9][a-z0-9_.-]{0,99}$/i
const ownerSegment = /^[a-z0-9][a-z0-9-]{0,99}$/i
const encodePath = value => value.split('/').map(encodeURIComponent).join('/')
const asPage = value => Number.isSafeInteger(value) && value >= 1 ? value : 1
const asCursor = value => typeof value === 'string' && value.length <= 2048 ? value : ''
const categoriesOf = value => Array.isArray(value) ? value.filter(id => Object.hasOwn(categoryQueries, id)) : []

function repoName(value) {
  if (typeof value !== 'string') return null
  const parts = value.replace(/\.git$/i, '').split('/')
  return parts.length === 2 && ownerSegment.test(parts[0]) && segment.test(parts[1]) ? parts.join('/') : null
}

function metric(source, key, value, scope = 'skill') {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? [{ source, key, value, scope }] : []
}

function appearance(name, text = '') {
  const search = name + ' ' + text.slice(0, 100)
  if (/design|theme|style|canvas|poster|presentation|pptx/i.test(search)) return tones.design
  if (/document|pdf|xlsx|docx|markdown|notes|spreadsheet|report/i.test(search)) return tones.document
  if (/search|skill|research|browser|workflow/i.test(search)) return tones.tools
  return tones.code
}

function githubItem({ repo, directory, slug, ref = 'HEAD', source = 'github', description, title, metrics = [] }) {
  const name = slug || (directory ? directory.split('/').at(-1) : repo.split('/')[1])
  const [icon, tone] = appearance(name, description)
  const link = directory !== undefined
    ? 'https://github.com/' + repo + '/blob/' + encodeURIComponent(ref) + '/' + (directory ? encodePath(directory) + '/' : '') + 'SKILL.md'
    : 'https://github.com/' + repo
  const isRepo = directory === undefined && !slug
  return {
    id: ['git', repo.toLowerCase(), ref, (directory ?? '$' + (slug || ''))].join(':'),
    title: title || name, name, description: description || '', publisher: repo.split('/')[0],
    url: link, kind: isRepo ? 'repository' : 'skill', sources: [source], metrics, icon, tone,
    agents: isRepo ? [] : agents, version: '', locator: { kind: 'github', repo, directory, slug, ref },
  }
}

function officialItems(directories, stars) {
  const preferred = new Map(localOfficial.map(([name, desc]) => [name, desc]))
  return directories.map(directory => {
    const name = directory.split('/').at(-1)
    const skill = githubItem({ repo: officialRepo, ref: 'HEAD', directory, source: 'anthropic', description: preferred.get(name),
      metrics: metric('github', 'stars', stars, 'repository') })
    skill.publisher = 'Anthropic'
    return skill
  }).sort((a, b) => {
    const order = localOfficial.map(item => item[0])
    const index = name => order.includes(name) ? order.indexOf(name) : order.length
    return index(a.name) - index(b.name) || a.name.localeCompare(b.name)
  })
}

function clawItem(row) {
  const native = row.native?.skill ?? row
  const owner = row.ownerHandle ?? row.native?.ownerHandle
  const slug = row.slug ?? native.slug
  if (!ownerSegment.test(owner || '') || !segment.test(slug || '')) return null
  const title = plain(row.displayName ?? native.displayName, 120) || slug
  const description = plain(row.summary ?? native.summary, 900)
  const [icon, tone] = appearance(slug, description)
  const stats = native.stats ?? row.stats ?? {}
  return {
    id: 'claw:' + owner.toLowerCase() + '/' + slug.toLowerCase(), title, name: slug, description, publisher: owner,
    url: 'https://clawhub.ai/' + owner + '/skills/' + slug, kind: 'skill', sources: ['clawhub'], icon, tone,
    metrics: [
      ...metric('clawhub', 'downloads', stats.downloads ?? row.downloads),
      ...metric('clawhub', 'installs', stats.installs),
      ...metric('clawhub', 'stars', stats.stars),
    ],
    agents: ['openclaw'], version: plain(row.latestVersion?.version ?? native.tags?.latest, 64),
    categories: categoriesOf(row.categories ?? native.categories),
    locator: { kind: 'clawhub', owner, slug },
  }
}

function skillFromIndex(row) {
  const repo = repoName(row.source)
  const slug = plain(row.skillId || row.id?.split('/').at(-1), 128)
  if (!segment.test(slug)) return null
  if (publisherSites.has(row.source)) {
    const [icon, tone] = appearance(slug)
    return {
      id: 'site:' + row.source + '/' + slug, kind: 'skill', name: slug, title: plain(row.name, 120) || slug,
      description: '', publisher: row.source, url: 'https://skills.sh/' + row.source + '/' + encodeURIComponent(slug),
      sources: ['skills-sh'], agents, metrics: metric('skills-sh', 'installs', row.installs), icon, tone, version: '',
      locator: { kind: 'publisher-site', host: row.source, slug },
    }
  }
  if (!repo) return null
  const official = repo.toLowerCase() === officialRepo
  const item = githubItem({
    repo, directory: official ? 'skills/' + slug : undefined, slug,
    title: plain(row.name, 120) || slug, source: 'skills-sh',
    metrics: metric('skills-sh', 'installs', row.installs),
  })
  item.url = 'https://skills.sh/' + repo + '/' + encodeURIComponent(slug)
  return item
}

function skillHubItem(row, version) {
  const slug = plain(row?.slug, 100)
  if (!segment.test(slug)) return null
  const title = plain(row.name ?? row.displayName, 120) || slug
  const description = plain(row.description_zh || row.summary_zh || row.description || row.summary, 900)
  const [icon, tone] = appearance(slug, description)
  return {
    id: 'skillhub:' + slug.toLowerCase(), kind: 'skill', name: slug, title, description,
    publisher: plain(row.ownerName || row.publisher || row.githubAuthorLogin, 120) || 'SkillHub',
    url: 'https://www.skillhub.cn/skills/' + encodeURIComponent(slug), sources: ['skillhub'],
    agents: agents, categories: hubCategories[row.category] || [], icon, tone,
    version: plain(version ?? row.version, 64),
    metrics: [...metric('skillhub', 'downloads', row.downloads ?? row.stats?.downloads), ...metric('skillhub', 'stars', row.stars ?? row.stats?.stars)],
    locator: { kind: 'skillhub', slug },
  }
}

function skillsMpItem(row, category) {
  let target
  try { target = parseLink(row?.githubUrl) } catch { return null }
  if (target?.kind !== 'github' || !target.tail?.length) return null
  const name = plain(row.name, 120)
  if (!name) return null
  const description = plain(row.description, 900)
  const [icon, tone] = appearance(name, description)
  return {
    id: 'skillsmp:' + createHash('sha256').update(row.githubUrl).digest('hex').slice(0, 24),
    kind: 'skill', name, title: name, description, publisher: target.repo.split('/')[0],
    url: row.githubUrl, version: '', icon, tone, sources: ['skillsmp'], agents, categories: category ? [category] : [],
    metrics: metric('skillsmp', 'stars', row.stars, 'repository'), locator: { kind: 'skillsmp', target },
  }
}

function publishedPlugins(markup) {
  // Decode the public page's serialized JSON without executing its scripts.
  const chunks = []
  const script = /<script[^>]*>self\.__next_f\.push\((\[1,"(?:\\.|[^"\\])*"\])\)<\/script>/g
  for (const match of markup.matchAll(script)) {
    try { chunks.push(JSON.parse(match[1])[1]) } catch { /* ignore malformed chunks */ }
  }
  for (const line of chunks.join('').split('\n')) {
    const start = line.indexOf(':')
    const payload = line.slice(start + 1)
    if (start < 0 || !payload.startsWith('[') || !payload.includes('"directoryPlugin.') || !payload.includes('"installs"')) continue
    try {
      const nodes = [JSON.parse(payload)]
      while (nodes.length) {
        const node = nodes.pop()
        if (!node || typeof node !== 'object') continue
        if (Array.isArray(node.items) && node.items.some(item => typeof item?._id === 'string' && item._id.startsWith('directoryPlugin.'))) {
          return node.items.filter(item => typeof item?.slug === 'string' && segment.test(item.slug))
        }
        for (const child of Object.values(node)) if (child && typeof child === 'object') nodes.push(child)
      }
    } catch { /* the official manifest remains available if the website presentation changes */ }
  }
  return []
}

function marketItem(row, published) {
  const name = plain(row?.name ?? published?.slug, 96)
  if (!segment.test(name)) return null
  const description = plain(published?.subheading || row?.description, 900)
  const bundled = Array.isArray(row?.skills) ? row.skills.filter(path => typeof path === 'string').slice(0, 40) : []
  if (!bundled.length && name !== 'frontend-design' && !/\bskills?\b/i.test(description + ' ' + plain(row?.description, 900))) return null
  if (!row && !published?.worksWith?.some(work => work?.value === 'claude-code')) return null
  const [icon, tone] = appearance(name, description)
  return {
    id: 'market:' + name, title: plain(published?.title, 120) || name, name, description,
    publisher: plain(row?.author?.name, 120) || plain(published?.madeBy, 100) || 'Claude Marketplace',
    url: 'https://claude.com/marketplace/plugins/' + encodeURIComponent(published?.slug || name), kind: 'plugin', sources: ['claude-market'],
    metrics: metric('claude-market', 'installs', published?.installs, 'plugin'), agents: ['claude'], icon, tone,
    version: plain(row?.version, 64),
    pluginCommand: row ? 'claude plugin install ' + name + '@claude-plugins-official' : undefined,
    includedSkills: bundled.map(file => file.replace(/^\.\//, '')),
  }
}

function matches(item, query) {
  const haystack = [item.title, item.description, item.publisher, ...item.sources, ...(item.includedSkills ?? [])].join(' ').toLowerCase()
  return query.toLowerCase().split(/\s+/).every(term => haystack.includes(term))
}

function combine(items) {
  const result = new Map()
  for (const item of items) {
    const old = result.get(item.id)
    if (!old) { result.set(item.id, item); continue }
    const metrics = new Map([...old.metrics, ...item.metrics].map(point => [[point.source, point.key, point.scope].join(':'), point]))
    result.set(item.id, { ...old, description: old.description || item.description,
      categories: [...new Set([...(old.categories || []), ...(item.categories || [])])],
      sources: [...new Set([...old.sources, ...item.sources])], metrics: [...metrics.values()] })
  }
  return [...result.values()]
}

function parseLink(raw) {
  const shorthand = repoName(raw)
  if (shorthand) return { kind: 'github', repo: shorthand }
  if (!/^https?:\/\//i.test(raw)) return null
  let url
  try { url = new URL(raw) } catch { throw new Error('链接格式无效。') }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) throw new Error('请输入公开来源的 HTTPS 链接。')
  const parts = url.pathname.split('/').filter(Boolean).map(part => decodeURIComponent(part))
  const [owner, repo, operation, ...tail] = parts
  if (url.hostname === 'github.com' && repoName(owner + '/' + repo)) {
    if (parts.length === 2) return { kind: 'github', repo: repoName(owner + '/' + repo) }
    if (['tree', 'blob'].includes(operation) && tail.length) return { kind: 'github', repo: repoName(owner + '/' + repo), tail }
  }
  if (['skills.sh', 'www.skills.sh'].includes(url.hostname) && parts.length === 3 && repoName(owner + '/' + repo) && segment.test(operation)) {
    return { kind: 'skills-sh', repo: repoName(owner + '/' + repo), slug: operation }
  }
  if (['skills.sh', 'www.skills.sh'].includes(url.hostname) && parts.length === 2 && publisherSites.has(owner) && segment.test(repo)) {
    return { kind: 'publisher-site', host: owner, slug: repo }
  }
  if (['clawhub.ai', 'www.clawhub.ai'].includes(url.hostname)) {
    const slug = parts.length === 3 && repo === 'skills' ? operation : (parts.length === 2 ? repo : null)
    if (ownerSegment.test(owner || '') && segment.test(slug || '')) return { kind: 'clawhub', owner, slug }
  }
  if (['skillhub.cn', 'www.skillhub.cn'].includes(url.hostname) && owner === 'skills' && parts.length === 2 && segment.test(repo)) {
    return { kind: 'skillhub', slug: repo }
  }
  if (url.hostname === 'claude.com') {
    const slug = owner === 'marketplace' && repo === 'plugins' && parts.length === 3 ? operation
      : owner === 'plugins' && parts.length === 2 ? repo : ''
    if (segment.test(slug)) return { kind: 'claude-market', slug }
  }
  throw new Error('目前支持 GitHub、skills.sh、ClawHub、SkillHub 和 Claude Marketplace 的链接。')
}

function createCatalog(store, request = fetch, connectedGit) {
  const index = new Map()
  const inFlight = new Map()
  const ttl = 15 * 60 * 1000

  function remember(items) {
    const updated = items.map(item => ({ ...item, agents: expandAgents(item.agents) }))
    for (const item of updated) {
      index.delete(item.id)
      index.set(item.id, item)
    }
    while (index.size > 1600) index.delete(index.keys().next().value)
    return updated
  }

  async function bytes(raw, limit, accept = 'application/json', timeout = 11000) {
    let url = new URL(raw)
    const signal = AbortSignal.timeout(timeout)
    for (let redirects = 0; redirects < 4; redirects++) {
      if (!hosts.has(url.hostname) || url.protocol !== 'https:' || url.port || url.username || url.password) {
        throw new Error('该数据源返回了不受支持的下载地址。')
      }
      const res = await request(url.href, { signal, redirect: 'manual', headers: { Accept: accept, 'User-Agent': 'Skill-Dock/0.1' } })
      if (res.status >= 300 && res.status < 400 && res.headers.has('location')) {
        await res.body?.cancel()
        url = new URL(res.headers.get('location'), url)
        continue
      }
      if (!res.ok) {
        const error = new Error([403, 429].includes(res.status) ? '上游请求受限，请稍后重试。' : '上游服务返回 HTTP ' + res.status + '。')
        error.status = res.status
        await res.body?.cancel()
        throw error
      }
      const reader = res.body?.getReader()
      if (!reader) throw new Error('数据源返回了空响应。')
      const chunks = []
      let length = 0
      try {
        const encoding = res.headers.get('content-encoding')
        if ((!encoding || encoding === 'identity') && Number(res.headers.get('content-length')) > limit) {
          throw new Error('上游文件超过可读取的大小。')
        }
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          length += value.length
          if (length > limit) throw new Error('上游文件超过可读取的大小。')
          chunks.push(value)
        }
      } catch (error) {
        await reader.cancel().catch(() => {})
        throw error
      } finally { reader.releaseLock() }
      return { data: Buffer.concat(chunks, length), headers: res.headers }
    }
    throw new Error('上游重定向次数过多。')
  }

  async function json(url, limit = 4 * 1024 * 1024) {
    const { data } = await bytes(url, limit)
    return JSON.parse(data.toString('utf8'))
  }

  function rememberPromise(key, factory) {
    if (inFlight.has(key)) return inFlight.get(key)
    const promise = Promise.resolve().then(factory).finally(() => inFlight.delete(key))
    inFlight.set(key, promise)
    return promise
  }

  async function cached(key, factory, { force = false, duration = ttl, allowStale = true } = {}) {
    const previous = store.cache(key)
    if (previous && !force && Date.now() - previous.saved < duration) return { value: previous.items, state: 'online', saved: previous.saved }
    try {
      const value = await rememberPromise(key, factory)
      store.putCache(key, value)
      return { value, state: 'online', saved: Date.now() }
    } catch (error) {
      if (previous && allowStale) return { value: previous.items, state: 'cached', saved: previous.saved, error: error.message }
      throw error
    }
  }

  const getRepo = repo => json('https://api.github.com/repos/' + repo)
  const getCommit = (repo, ref) => json('https://api.github.com/repos/' + repo + '/commits/' + encodeURIComponent(ref))
  const getTree = (repo, sha) => json('https://api.github.com/repos/' + repo + '/git/trees/' + sha + '?recursive=1', 10 * 1024 * 1024)
  function skillEntries(tree) {
    if (!Array.isArray(tree.tree) || tree.truncated) throw new Error('该仓库文件树过大，请粘贴单个技能的目录链接。')
    return tree.tree.filter(entry => entry.type === 'blob' && entry.mode !== '120000' &&
      (entry.path === 'SKILL.md' || entry.path.endsWith('/SKILL.md')) && !ignoredPath(entry.path))
  }
  async function repoIndex(repo, ref = 'HEAD', fresh = false) {
    const state = await cached('tree:' + repo.toLowerCase() + ':' + ref, async () => {
      const commit = await getCommit(repo, ref)
      if (!/^[a-f0-9]{40}$/i.test(commit.sha)) throw new Error('无法确认仓库提交版本。')
      const tree = await getTree(repo, commit.sha)
      return { sha: commit.sha, tree: tree.tree, truncated: tree.truncated }
    }, { force: fresh, allowStale: !fresh })
    return state.value
  }

  async function loadSource(source, query, force, { category = '', cursor, rank } = {}) {
    if (source === 'git-connected') {
      const region = connectedGit?.search(query)
      return { source, items: region?.items || [], state: 'online', saved: region?.saved || null, error: '' }
    }
    const categoryQuery = categoryQueries[category] || ''
    const phrase = query || categoryQuery
    const pageKey = 'page:' + source + ':' + JSON.stringify([query.toLowerCase(), category, cursor || '', rank || ''])
    try {
      let result
      if (source === 'anthropic') {
        result = await cached('list:anthropic', async () => {
          const [tree, repo] = await Promise.allSettled([getTree(officialRepo, 'HEAD'), getRepo(officialRepo)])
          if (tree.status === 'rejected') throw tree.reason
          const directories = skillEntries(tree.value).map(entry => entry.path.replace(/\/?SKILL\.md$/, ''))
            .filter(directory => /^skills\/[^/]+$/.test(directory))
          return officialItems(directories, repo.status === 'fulfilled' ? repo.value.stargazers_count : undefined)
        }, { force, duration: 6 * 60 * 60 * 1000 })
      } else if (source === 'claude-market') {
        result = await cached('list:claude-market', async () => {
          const [manifest, publicPage] = await Promise.allSettled([
            json('https://raw.githubusercontent.com/' + marketRepo + '/main/.claude-plugin/marketplace.json', 6 * 1024 * 1024),
            bytes('https://claude.com/marketplace/plugins', 3 * 1024 * 1024, 'text/html', 5000),
          ])
          const plugins = manifest.status === 'fulfilled' && Array.isArray(manifest.value.plugins) ? manifest.value.plugins : []
          const published = publicPage.status === 'fulfilled' ? publishedPlugins(publicPage.value.data.toString('utf8')) : []
          if (!plugins.length && !published.length) throw new Error('无法读取 Claude Marketplace 的公开目录。')
          const byName = new Map(plugins.filter(plugin => typeof plugin?.name === 'string').map(plugin => [plugin.name.toLowerCase(), plugin]))
          const bySlug = new Map(published.map(plugin => [plugin.slug.toLowerCase(), plugin]))
          return [...new Set([...byName.keys(), ...bySlug.keys()])]
            .map(name => marketItem(byName.get(name), bySlug.get(name))).filter(Boolean)
            .sort((a, b) => (b.metrics[0]?.value ?? -1) - (a.metrics[0]?.value ?? -1))
        }, { force, duration: 6 * 60 * 60 * 1000 })
      } else if (source === 'clawhub') {
        result = await cached(pageKey, async () => {
          const params = new URLSearchParams({ limit: String(pageSize) })
          if (query) params.set('q', query)
          else params.set('sort', rank === 'stars' ? 'stars' : 'downloads')
          if (category) params.set('category', category)
          if (asCursor(cursor)) params.set('cursor', cursor)
          const data = await json('https://clawhub.ai/api/v1/' + (query ? 'search?' : 'skills?') + params)
          const rows = data.results ?? data.items
          if (!Array.isArray(rows)) throw new Error('ClawHub 返回了未知格式。')
          return { items: rows.map(clawItem).filter(Boolean), next: data.nextCursor !== cursor ? asCursor(data.nextCursor) || undefined : undefined }
        }, { force })
      } else if (source === 'skillhub') {
        result = await cached(pageKey, async () => {
          const page = asPage(cursor)
          const selected = Object.keys(hubCategories).filter(key => hubCategories[key].includes(category))
          const groups = selected.length ? selected : ['']
          const pages = await Promise.allSettled(groups.map(async group => {
            const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), sortBy: 'downloads', order: 'desc' })
            if (group) params.set('category', group)
            if (query || (!group && categoryQuery)) params.set('keyword', query || categoryQuery)
            const data = (await json('https://api.skillhub.cn/api/skills?' + params)).data
            if (!Array.isArray(data?.skills)) throw new Error('SkillHub 返回了未知格式。')
            return data
          }))
          const usable = pages.filter(page => page.status === 'fulfilled').map(page => page.value)
          if (usable.length !== groups.length) throw pages.find(page => page.status === 'rejected').reason
          const items = combine(usable.flatMap(data => data.skills.map(row => skillHubItem(row)).filter(Boolean)))
          items.sort((a, b) => (b.metrics[0]?.value ?? 0) - (a.metrics[0]?.value ?? 0))
          return { items, next: usable.some(data => Number(data.total) > page * pageSize) ? page + 1 : undefined }
        }, { force })
      } else if (source === 'skillsmp') {
        if (!/[\p{L}\p{N}]/u.test(phrase)) return { source, items: [], state: 'online', saved: null, error: '' }
        result = await cached(pageKey, async () => {
          const page = asPage(cursor)
          const params = new URLSearchParams({ q: phrase, page: String(page), limit: String(pageSize), sortBy: 'stars' })
          const nativeCategory = mpCategories[category]
          if (nativeCategory) params.set('category', nativeCategory)
          const data = (await json('https://skillsmp.com/api/v1/skills/search?' + params)).data
          if (!Array.isArray(data?.skills)) throw new Error('SkillsMP 返回了未知格式。')
          return { items: data.skills.map(row => skillsMpItem(row, nativeCategory ? category : '')).filter(Boolean),
            next: data.pagination?.hasNext ? page + 1 : undefined }
        }, { force })
      } else if (source === 'skills-sh') {
        result = await cached(pageKey, async () => {
          const page = asPage(cursor)
          const url = phrase ? 'https://www.skills.sh/api/search?' + new URLSearchParams({ q: phrase })
            : 'https://www.skills.sh/api/skills/all-time/' + (page - 1)
          const data = await json(url)
          if (!Array.isArray(data.skills)) throw new Error('skills.sh 返回了未知格式。')
          const items = combine(data.skills.map(skillFromIndex).filter(Boolean))
          return { items, next: !phrase && data.hasMore && data.skills.length ? page + 1 : undefined }
        }, { force })
      } else {
        result = await cached(pageKey, async () => {
          const page = asPage(cursor)
          const term = phrase.replace(/[:"\\]/g, ' ').trim()
          const q = term ? term + ' agent skills in:name,description,readme' : 'topic:agent-skills'
          const parameters = new URLSearchParams({ q, per_page: String(pageSize), page: String(page) })
          if (!query) parameters.set('sort', 'stars')
          const data = await json('https://api.github.com/search/repositories?' + parameters)
          if (!Array.isArray(data.items)) throw new Error('GitHub 返回了未知格式。')
          const items = data.items.filter(item => repoName(item.full_name)).map(item => githubItem({
            repo: item.full_name, description: plain(item.description, 900),
            metrics: metric('github', 'stars', item.stargazers_count, 'repository'),
          }))
          return { items, next: Math.min(1000, Number(data.total_count)) > page * pageSize && data.items.length ? page + 1 : undefined }
        }, { force })
      }
      const data = Array.isArray(result.value) ? { items: result.value } : result.value
      const items = ['anthropic', 'claude-market'].includes(source) && query
        ? data.items.filter(item => matches(item, query)) : data.items
      return { source, items, next: data.next, state: result.state, saved: result.saved, error: result.error || '' }
    } catch (error) {
      const legacy = !cursor && !category && ['clawhub', 'skills-sh', 'github'].includes(source)
        ? store.cache('list:' + source + ':' + query.toLowerCase()) : null
      if (Array.isArray(legacy?.items)) return { source, items: legacy.items, state: 'cached', saved: legacy.saved, error: error.message }
      const items = source === 'anthropic' ? officialItems(localOfficial.map(item => 'skills/' + item[0])).filter(item => !query || matches(item, query)) : []
      return { source, items, next: cursor, state: items.length ? 'cached' : 'unavailable', saved: null, error: error.message }
    }
  }

  function weave(batches, query) {
    const lists = ids.map(id => batches.find(batch => batch.source === id)?.items ?? [])
    const rows = []
    // Keep the first view useful when one registry is slow or has no results.
    for (let i = 0; i < Math.max(...lists.map(list => list.length)); i++) {
      for (const list of lists) if (list[i]) rows.push(list[i])
    }
    const items = combine(rows)
    if (!query) return items
    const q = query.toLowerCase()
    const score = item => (item.name.toLowerCase() === q ? 6 : item.name.toLowerCase().includes(q) ? 3 : 0)
      + (item.kind === 'skill' ? 2 : 0) + (item.sources.includes('anthropic') ? 1 : 0)
    return items.sort((a, b) => score(b) - score(a))
  }

  const initial = () => remember(officialItems(localOfficial.map(item => 'skills/' + item[0])))
  async function find(query, source = 'all', force = false, options = {}) {
    const phrase = plain(query, 200)
    const connected = phrase.includes(':') ? connectedGit?.search(phrase, true) : null
    if (connected) return { items: remember(connected.items), statuses: [], direct: true }
    if (source === 'git-connected') {
      const result = await loadSource(source, phrase, force)
      const { items, ...status } = result
      return { items: remember(items), statuses: [status], direct: false }
    }
    const link = parseLink(phrase)
    if (link) return { items: remember(await resolveLink(link)), statuses: [], direct: true }
    if (source !== 'all' && !ids.includes(source)) throw new Error('请选择有效的数据来源。')
    const category = Object.hasOwn(categoryQueries, options.category) ? options.category : ''
    const selected = (source === 'all' ? ids : [source]).filter(id => !options.next || options.next[id] !== undefined)
    const batches = await Promise.all(selected.map(id => loadSource(id, phrase, force, {
      category, rank: options.rank, cursor: options.next?.[id],
    })))
    return { items: remember(weave(batches, phrase)),
      statuses: batches.map(({ items, next, ...batch }) => batch), direct: false,
      next: Object.fromEntries(batches.filter(batch => batch.next !== undefined).map(batch => [batch.source, batch.next])) }
  }

  async function resolveLink(link) {
    if (link.kind === 'skillhub') {
      const record = await skillHubDetail(link.slug)
      const item = skillHubItem(record.skill, record.latestVersion?.version)
      if (!item) throw new Error('SkillHub 未找到该技能。')
      return [item]
    }
    if (link.kind === 'claude-market') {
      const market = await loadSource('claude-market', '', false)
      const slug = link.slug.toLowerCase()
      const item = market.items.find(row => row.name.toLowerCase() === slug || row.url.toLowerCase().endsWith('/' + slug))
      if (!item) throw new Error('公开插件目录里没有找到这个含技能的 Claude Code 插件。')
      return [item]
    }
    if (link.kind === 'clawhub') {
      const data = await clawDetail(link)
      const item = clawItem({ ...data.skill, ownerHandle: data.owner?.handle ?? link.owner, latestVersion: data.latestVersion })
      if (!item) throw new Error('ClawHub 技能不存在。')
      return [item]
    }
    if (link.kind === 'skills-sh') return [skillFromIndex({ source: link.repo, skillId: link.slug, name: link.slug })]
    if (link.kind === 'publisher-site') return [skillFromIndex({ source: link.host, skillId: link.slug, name: link.slug })]
    let ref = 'HEAD'
    let prefix = ''
    const repo = link.repo
    if (link.tail) {
      // Branches can include slashes. Prefer the usual first segment and retry a few longer refs.
      let resolved = false
      for (let i = 1; i <= Math.min(5, link.tail.length); i++) {
        const candidate = link.tail.slice(0, i).join('/')
        try {
          await repoIndex(repo, candidate)
          ref = candidate
          prefix = link.tail.slice(i).join('/').replace(/\/?SKILL\.md$/, '')
          if (prefix) safePath(prefix)
          resolved = true
          break
        } catch (error) {
          if (error.status !== 404 && error.status !== 422) throw error
        }
      }
      if (!resolved) throw new Error('找不到链接指定的 GitHub 分支或版本。')
    }
    return repositoryItems(githubItem({ repo, ref }), prefix)
  }

  async function repositoryItems(item, prefix = '') {
    const { repo, ref } = item.locator
    const tree = await repoIndex(repo, ref)
    const repoStats = await cached('repo:' + repo.toLowerCase(), () => getRepo(repo), { duration: 3600000 }).catch(() => null)
    const stars = metric('github', 'stars', repoStats?.value?.stargazers_count, 'repository')
    const entries = skillEntries(tree).map(file => file.path.replace(/\/?SKILL\.md$/, ''))
      .filter(dir => !prefix || dir === prefix || dir.startsWith(prefix + '/')).slice(0, 60)
    if (!entries.length) throw new Error('这个目录中没有找到独立的 SKILL.md。')
    return remember(entries.map(directory => githubItem({
      repo, ref, directory, source: repo.toLowerCase() === officialRepo ? 'anthropic' : 'github',
      description: item.description, metrics: stars.length ? stars : item.metrics,
    })))
  }

  function get(id) {
    const item = index.get(id) ?? store.activitySkill(id) ?? store.cachedSkill?.(id)
    if (!item) throw new Error('请重新搜索此技能。')
    return { ...item, agents: expandAgents(item.agents) }
  }

  async function clawDetail(locator) {
    const query = new URLSearchParams({ ownerHandle: locator.owner })
    const result = await json('https://clawhub.ai/api/v1/skills/' + encodeURIComponent(locator.slug) + '?' + query)
    if (!result.skill || (result.owner?.handle && result.owner.handle.toLowerCase() !== locator.owner.toLowerCase())) {
      throw new Error('ClawHub 未能确认技能发布者。')
    }
    return result
  }

  async function skillHubDetail(slug) {
    const record = await json('https://api.skillhub.cn/api/v1/skills/' + encodeURIComponent(slug))
    if ((record.skill?.slug || record.slug)?.toLowerCase() !== slug.toLowerCase()) {
      throw new Error('SkillHub 未能确认技能。')
    }
    return record
  }

  async function readPublisherSkill(item) {
    const { host, slug } = item.locator
    const root = 'https://' + host + '/.well-known/skills/'
    const index = await json(root + 'index.json')
    const entry = index.skills?.find(skill => skill.name === slug)
    if (!Array.isArray(entry?.files) || !entry.files.includes('SKILL.md') || entry.files.length > MAX_FILES) {
      throw new Error('发布者未提供完整的技能文件清单。')
    }
    const names = entry.files.map(safePath).filter(name => !ignoredPath(name))
    if (new Set(names).size !== names.length) throw new Error('技能文件清单包含重名文件。')
    const files = new Map()
    let size = 0
    for (let offset = 0; offset < names.length; offset += 8) {
      await Promise.all(names.slice(offset, offset + 8).map(async name => {
        const { data } = await bytes(root + encodeURIComponent(slug) + '/' + encodePath(name), MAX_BYTES, '*/*')
        size += data.length
        if (size > MAX_BYTES) throw new Error('源技能目录超过 32 MB。')
        files.set(name, data)
      }))
    }
    const bundle = makeBundle(files)
    return { bundle, item: { ...item, description: bundle.description }, revision: bundle.hash, version: bundle.version || bundle.hash.slice(0, 8) }
  }

  async function fetchSkill(item, fresh = false) {
    const locator = item.locator
    if (locator.kind === 'connected-git') {
      if (!connectedGit) throw new Error('这个 Git 仓库已断开。')
      return connectedGit.fetchSkill(item, fresh)
    }
    if (locator.kind === 'publisher-site') return readPublisherSkill(item)
    if (locator.kind === 'skillhub') {
      const record = await skillHubDetail(locator.slug)
      const version = plain(record.latestVersion?.version, 64)
      if (!version) throw new Error('SkillHub 当前未提供可下载的技能版本。')
      const query = new URLSearchParams({ slug: locator.slug, version })
      const { data } = await bytes('https://api.skillhub.cn/api/v1/download?' + query, MAX_BYTES, 'application/zip', 20000)
      if (data[0] !== 0x50 || data[1] !== 0x4b) throw new Error('SkillHub 没有返回有效的技能 ZIP。')
      const { bundles } = findBundles(await readZip(data), 1)
      const canonical = skillHubItem(record.skill, version)
      return { bundle: bundles[0], item: canonical ? { ...item, ...canonical, categories: canonical.categories.length ? canonical.categories : item.categories } : item,
        revision: version, version }
    }
    if (locator.kind === 'skillsmp') {
      const results = await resolveLink(locator.target)
      const named = results.filter(row => row.name.toLowerCase() === item.name.toLowerCase())
      const match = named.length === 1 ? named[0] : results.length === 1 ? results[0] : null
      if (!match) throw new Error('原仓库包含多个技能，请选择具体技能目录。')
      const downloaded = await fetchSkill(match, fresh)
      return { ...downloaded, item: { ...item, sources: [...new Set([...item.sources, ...downloaded.item.sources])] } }
    }
    if (locator.kind === 'clawhub') {
      const record = await clawDetail(locator)
      const version = plain(record.latestVersion?.version, 64)
      const canonical = clawItem({ ...record.skill, ownerHandle: locator.owner, latestVersion: record.latestVersion }) || item
      const query = new URLSearchParams({ slug: locator.slug, ownerHandle: locator.owner })
      if (version) query.set('version', version)
      const { data, headers } = await bytes('https://clawhub.ai/api/v1/download?' + query, MAX_BYTES, 'application/zip, application/json')
      if (data.length < 128 * 1024 && headers.get('content-type')?.includes('application/json')) {
        const handoff = JSON.parse(data.toString('utf8'))
        const repo = repoName(handoff.repo)
        if (handoff.sourceRef !== 'public-github' || !repo || !/^[a-f0-9]{40}$/i.test(handoff.commit) || typeof handoff.path !== 'string') {
          throw new Error('ClawHub 没有提供有效的公开 GitHub 下载信息。')
        }
        const directory = handoff.path === '.' ? '' : handoff.path.replace(/\/?SKILL\.md$/, '')
        const downloaded = await fetchSkill(githubItem({ repo, ref: handoff.commit, directory }), fresh)
        return { ...downloaded, item: canonical }
      }
      if (data[0] !== 0x50 || data[1] !== 0x4b) throw new Error('此技能未提供可直接导入的 ZIP，请使用原站安装方式。')
      const digest = headers.get('x-clawhub-artifact-sha256')
      if (digest && createHash('sha256').update(data).digest('hex') !== digest.toLowerCase()) throw new Error('ClawHub 下载内容校验失败。')
      const { bundles } = findBundles(await readZip(data), 1)
      return { bundle: bundles[0], item: canonical, revision: version || bundles[0].hash, version: version || bundles[0].version }
    }
    const { repo, ref, slug } = locator
    const tree = await repoIndex(repo, ref, fresh)
    const entries = skillEntries(tree)
    let directory = locator.directory
    if (directory === undefined) {
      const candidates = entries.filter(file => file.path.split('/').at(-2)?.toLowerCase() === slug.toLowerCase())
      const conventional = ['skills/' + slug + '/SKILL.md', slug + '/SKILL.md', '.agents/skills/' + slug + '/SKILL.md']
      const preferred = conventional.map(name => candidates.find(file => file.path === name)).find(Boolean)
      const selected = preferred || (candidates.length === 1 ? candidates[0] : null)
      if (selected) directory = selected.path.replace(/\/?SKILL\.md$/, '')
      else if (entries.length === 1 && entries[0].path === 'SKILL.md') directory = ''
      else throw new Error('无法唯一定位这个技能，请打开 GitHub 仓库并选择具体技能目录。')
    }
    const prefix = directory ? safePath(directory) + '/' : ''
    const expected = prefix + 'SKILL.md'
    if (!entries.some(file => file.path === expected)) throw new Error('源仓库中已找不到这个 SKILL.md。')
    const packageEntries = tree.tree.filter(file => file.path.startsWith(prefix) && file.type !== 'tree' && !ignoredPath(file.path.slice(prefix.length)))
    if (packageEntries.some(file => file.type !== 'blob' || file.mode === '120000')) throw new Error('源技能包含链接或子模块，无法直接导入。')
    if (packageEntries.length > MAX_FILES || packageEntries.reduce((sum, file) => sum + (file.size || 0), 0) > MAX_BYTES) {
      throw new Error('源技能目录超过文件数或大小限制。')
    }
    const files = new Map()
    let size = 0
    for (let i = 0; i < packageEntries.length; i += 8) {
      await Promise.all(packageEntries.slice(i, i + 8).map(async file => {
        const name = safePath(file.path.slice(prefix.length))
        const target = 'https://raw.githubusercontent.com/' + repo + '/' + tree.sha + '/' + encodePath(file.path)
        const { data } = await bytes(target, Math.min(MAX_BYTES, (file.size ?? MAX_BYTES - 1) + 1), '*/*')
        size += data.length
        if (size > MAX_BYTES) throw new Error('源技能目录超过 32 MB。')
        if (file.size !== undefined && file.size !== data.length) throw new Error('远程技能文件大小不一致。')
        files.set(name, data)
      }))
    }
    const bundle = makeBundle(files)
    const final = { ...item, url: 'https://github.com/' + repo + '/blob/' + tree.sha + '/' + encodePath(expected),
      locator: { ...locator, directory } }
    return { bundle, item: final, revision: tree.sha, version: bundle.version || tree.sha.slice(0, 8) }
  }

  return { initial, find, get, repositoryItems, fetchSkill }
}

module.exports = { createCatalog, ids, agents, expandAgents }
