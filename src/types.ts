export type Agent = 'codex' | 'claude' | 'openclaw' | 'antigravity' | 'marvis'
export type Source = 'anthropic' | 'clawhub' | 'skills-sh' | 'skillhub' | 'skillsmp' | 'github' | 'claude-market' | 'git-connected'
export type Page = 'discover' | 'library' | 'installed' | 'settings'
export type SettingsTab = 'agents' | 'sources' | 'git' | 'about'
export type Tone = 'violet' | 'ice' | 'amber' | 'mint'

export interface AppUpdateState {
  status: 'idle' | 'unavailable' | 'checking' | 'current' | 'available' | 'downloading' | 'downloaded' | 'installing' | 'failed'
  version: string
  release: { version: string; notes: string } | null
  progress: number
  error: string
}

export interface Metric {
  source: Source
  key: 'installs' | 'stars' | 'downloads'
  scope: 'skill' | 'repository' | 'plugin'
  value: number
}

export interface Skill {
  id: string
  kind: 'skill' | 'repository' | 'plugin'
  name: string
  title: string
  description: string
  publisher: string
  sources: Source[]
  categories?: string[]
  agents: Agent[]
  metrics: Metric[]
  url: string
  version: string
  icon: string
  tone: Tone
  pluginCommand?: string
  includedSkills?: string[]
}

export interface SourceStatus {
  source: Source
  state: 'online' | 'cached' | 'unavailable'
  saved: number | null
  error: string
}

export interface SearchResult {
  items: Skill[]
  statuses: SourceStatus[]
  direct?: boolean
  next?: SourcePages
}

export type SourcePages = Partial<Record<Source, string | number>>

export interface Revision { hash: string; version: string; date: number }
export interface LibraryEntry {
  id: string
  name: string
  title: string
  description: string
  categories?: string[]
  version: string
  hash: string
  updatedAt: number
  revisions: Revision[]
}

export interface BundleMetadata {
  name: string
  description: string
  readme: string
  compatibility: string
  pluginManifest: boolean
  hash: string
  version: string
  size: number
  manifest: { path: string; bytes: number }[]
}

export interface BundleDetail extends BundleMetadata {
  kind: 'bundle'
  item: Skill
  token: string
  revision: string
  displayVersion: string
  agents: Agent[]
  libraryId?: string
  history?: Revision[]
  update?: { id: string; target: Target; current: string; unchanged: boolean; path: string }
}

export type Detail = BundleDetail
  | { kind: 'plugin'; item: Skill }
  | { kind: 'repository'; item: Skill; children: Skill[] }

export interface PreparedEntry extends BundleMetadata { token: string; duplicate: string; unchanged: boolean }
export interface PreparedImport { prepared: PreparedEntry[]; errors: string[]; filename: string }
export interface ImportChoice { token: string; mode: 'copy' | 'update' }

export interface Target {
  id: string
  agent: Agent
  agentName: string
  scope: string
  path: string | null
  state: 'unconfigured' | 'present' | 'creatable' | 'blocked'
  error: string
  custom: boolean
  detected: boolean
}

export interface Locations { project: string | null; workspace: string | null; targets: Target[]; quickTarget: string | null }
export const usableInstallTarget = (target: Target) => !!target.path && (target.state === 'present' || target.state === 'creatable')
export interface ChosenInstallFolder { id: string; path: string }

export interface GitRepoForm {
  id?: string
  kind: 'remote' | 'local'
  label: string
  url: string
  ref: string
  folder: string
  username: string
  token: string
  clearToken?: boolean
}

export interface GitRepo extends Omit<GitRepoForm, 'id' | 'token' | 'clearToken'> {
  id: string
  hasToken: boolean
  revision: string
  syncedAt: number
  installs: number
  skillCount: number
  skipped: number
}

export interface InstallRecord {
  id: string
  name: string
  title: string
  path: string
  targetId: string
  agent: Agent
  agentName: string
  sharedAgents?: Agent[]
  scope: string
  version: string
  installedAt?: number
  managed: boolean
  status: 'installed' | 'external' | 'update' | 'missing' | 'modified'
}

export interface InstallResult {
  targetId: string
  label: string
  path: string | null
  status: 'installed' | 'unchanged' | 'error'
  message: string
}

export const sources: Record<Source, { label: string; url: string }> = {
  'skills-sh': { label: 'skills.sh', url: 'https://skills.sh' },
  clawhub: { label: 'ClawHub', url: 'https://clawhub.ai' },
  skillhub: { label: '腾讯 SkillHub', url: 'https://www.skillhub.cn/' },
  skillsmp: { label: 'SkillsMP', url: 'https://skillsmp.com/search' },
  anthropic: { label: 'Claude 官方', url: 'https://github.com/anthropics/skills' },
  github: { label: 'GitHub', url: 'https://github.com/topics/agent-skills' },
  'claude-market': { label: 'Claude Marketplace', url: 'https://claude.com/marketplace/plugins' },
  'git-connected': { label: '已连接 Git', url: '' },
}
export const agentNames: Record<Agent, string> = { codex: 'Codex', claude: 'Claude Code', openclaw: 'OpenClaw', antigravity: 'Antigravity', marvis: 'Marvis' }
export const agentTones: Record<Agent, Tone> = { codex: 'violet', claude: 'amber', openclaw: 'mint', antigravity: 'ice', marvis: 'ice' }
export const installAgentLabel = (row: InstallRecord) => row.sharedAgents?.map(agent => agentNames[agent]).join(' / ') || row.agentName
export const pageNames: Record<Page, string> = { discover: '发现技能', library: '我的技能', installed: '已安装', settings: '设置' }
export const agentIds = Object.keys(agentNames) as Agent[]
export const sourceIds = Object.keys(sources) as Source[]

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '操作未能完成，请重试。'
}
export function metricName(metric: Metric) {
  if (metric.source === 'git-connected') return '本机安装'
  if (metric.scope === 'plugin' && metric.key === 'installs') return '插件安装'
  return metric.key === 'stars' ? (metric.scope === 'repository' ? '仓库 Star' : 'Star')
    : metric.key === 'downloads' ? '下载' : '安装'
}
export function formatCount(count: number) {
  return new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 }).format(count)
}
export function formatDate(time: number) {
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(time)
}
export function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return bytes + ' B'
}
