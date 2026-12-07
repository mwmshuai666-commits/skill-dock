import type {
  BundleDetail, Detail, ImportChoice, InstallRecord, InstallResult, LibraryEntry, Locations,
  PreparedImport, SearchResult, Skill, Source, SourcePages, ChosenInstallFolder, GitRepo, GitRepoForm, AppUpdateState,
} from './types'

interface Operations {
  bootstrap: () => { items: Skill[]; version: string; repair: string[]; themeColor: string; favorites: Skill[]; recentlyViewed: Skill[] }
  search: (options: { query: string; source: Source | 'all'; force?: boolean; category?: string; rank?: string; next?: SourcePages }) => SearchResult
  remoteDetail: (id: string) => Detail
  setFavorite: (id: string, enabled: boolean) => Skill[]
  recordView: (id: string) => Skill[]
  saveRemote: (token: string) => LibraryEntry
  importChoose: (kind: 'file' | 'folder') => PreparedImport | null
  importDrop: (file: File) => PreparedImport
  saveImports: (choices: ImportChoice[]) => LibraryEntry[]
  library: () => LibraryEntry[]
  libraryDetail: (id: string, revision?: string) => BundleDetail
  exportBundle: (token: string, folderLayout?: boolean) => string | null
  exportFolder: (token: string) => string | null
  openMarvis: () => boolean
  appUpdateState: () => AppUpdateState
  checkAppUpdate: () => AppUpdateState
  downloadAppUpdate: () => AppUpdateState
  installAppUpdate: () => AppUpdateState
  targets: () => Locations
  quickInstall: (id: string, target: string, remember?: boolean) => InstallResult
  setQuickTarget: (id: string | null) => Locations
  chooseLocation: (key: string) => Locations | null
  resetLocation: (key: string) => Locations
  chooseInstallFolder: (token: string, targetId: string, folder?: string) => ChosenInstallFolder | null
  setInstallFolder: (token: string, targetId: string, folder: string) => ChosenInstallFolder
  scanInstalled: () => { items: InstallRecord[]; warnings: string[] }
  install: (options: { token: string; targets: string[]; updateId?: string; selections?: Record<string, string> }) => InstallResult[]
  previewUpdate: (id: string) => BundleDetail
  removeInstall: (id: string) => boolean
  openInstalled: (id: string) => boolean
  copyInstalledPath: (id: string) => boolean
  openExternal: (url: string) => boolean
  copyPlugin: (id: string) => boolean
  gitRepos: () => GitRepo[]
  gitSave: (form: GitRepoForm) => GitRepo
  gitRefresh: (id: string) => GitRepo
  gitRemove: (id: string) => boolean
  gitChooseFolder: () => string | null
  setThemeColor: (color: string) => string
}

type Response<T> = { value: T } | { error: string }
type Bridge = {
  [K in keyof Operations]: (...args: Parameters<Operations[K]>) => Promise<Response<ReturnType<Operations[K]>>>
} & { onAppUpdate: (listener: (state: AppUpdateState) => void) => () => void }

declare global {
  interface Window { skillDock?: Bridge }
}

export async function request<K extends keyof Operations>(name: K, ...args: Parameters<Operations[K]>): Promise<ReturnType<Operations[K]>> {
  if (!window.skillDock) throw new Error('请从 Windows 桌面应用打开技能坞。')
  const invoke = window.skillDock[name] as (...args: Parameters<Operations[K]>) => Promise<Response<ReturnType<Operations[K]>>>
  const response = await invoke(...args)
  if ('error' in response) throw new Error(response.error)
  return response.value
}
