'use strict'

const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, nativeTheme, safeStorage, shell, Tray } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { stat } = require('node:fs/promises')
const { createStore } = require('./storage.cjs')
const { createCatalog, expandAgents } = require('./catalog.cjs')
const { createSkillService } = require('./skills.cjs')
const { createGitSources } = require('./git-sources.cjs')
const { createAppUpdates } = require('./app-updates.cjs')

const rendererFile = path.join(__dirname, '..', 'dist', 'index.html')
const iconDirectory = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', 'build')
const windowIcon = path.join(iconDirectory, 'icon.png')
const devOrigin = !app.isPackaged && process.env.SKILL_DOCK_DEV === '1' ? 'http://127.0.0.1:5173' : null
const allowedSites = new Set(['github.com', 'claude.com', 'claude.ai', 'code.claude.com', 'chatgpt.com', 'clawhub.ai', 'skills.sh', 'learn.chatgpt.com', 'docs.openclaw.ai', 'antigravity.google',
  'skillsmp.com', 'www.skillsmp.com', 'skillhub.cn', 'www.skillhub.cn'])
const currentAgents = rows => rows.map(item => ({ ...item, agents: expandAgents(item.agents) }))
let mainWindow
let tray
let quitting = false

function revealWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (process.platform === 'win32') mainWindow.setSkipTaskbar(false)
  if (!mainWindow.isVisible()) mainWindow.show()
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.focus()
}

function hideInTray(window = mainWindow) {
  if (!tray || tray.isDestroyed() || !window || window.isDestroyed()) return false
  window.hide()
  window.setSkipTaskbar(true)
  return true
}

function createTray() {
  if (process.platform !== 'win32' || (tray && !tray.isDestroyed())) return
  const ico = nativeImage.createFromPath(path.join(iconDirectory, 'icon.ico'))
  const image = ico.isEmpty() ? nativeImage.createFromPath(windowIcon) : ico
  if (image.isEmpty()) throw new Error('找不到托盘图标文件。')
  const trayId = app.isPackaged ? '4a7b1233-45a4-4a88-bf2b-9a9c73d95af1' : undefined
  tray = trayId ? new Tray(image, trayId) : new Tray(image)
  tray.setToolTip('技能坞 · Skill Dock')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开技能坞', click: revealWindow },
    { type: 'separator' },
    { label: '退出技能坞', click: () => app.quit() },
  ]))
  tray.on('click', revealWindow)
  tray.on('double-click', revealWindow)
}

function expectedFrame(frame) {
  if (!frame || frame.parent) return false
  if (!devOrigin) return frame.url === pathToFileURL(rendererFile).href
  try { return new URL(frame.url).origin === devOrigin } catch { return false }
}

function registerHandlers(store, catalog, skills, gitSources, recovery, updates) {
  const handlers = {
    bootstrap: () => ({ items: catalog.initial(), version: app.getVersion(), repair: recovery,
      themeColor: store.get('themeColor') ?? '#aa91f1', favorites: currentAgents(store.favorites()), recentlyViewed: currentAgents(store.recentlyViewed()) }),
    appUpdateState: updates.getState,
    checkAppUpdate: updates.check,
    downloadAppUpdate: updates.download,
    installAppUpdate: updates.install,
    setThemeColor(color) {
      if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw new Error('主题色格式无效。')
      const normalized = color.toLowerCase()
      store.set('themeColor', normalized)
      return normalized
    },
    search: ({ query, source, force, category, rank, next }) => catalog.find(query, source, force === true, { category, rank, next }),
    remoteDetail: id => skills.remoteDetail(id),
    setFavorite(id, enabled) {
      if (typeof enabled !== 'boolean') throw new Error('收藏状态无效。')
      return currentAgents(store.setFavorite(catalog.get(id), enabled))
    },
    recordView: id => currentAgents(store.recordView(catalog.get(id))),
    saveRemote: token => skills.saveRemote(token),
    async importChoose(kind) {
      if (!['file', 'folder'].includes(kind)) throw new Error('请选择文件或目录。')
      const result = await dialog.showOpenDialog(mainWindow, kind === 'folder'
        ? { title: '选择技能文件夹', properties: ['openDirectory'] }
        : { title: '选择 SKILL.md 或 ZIP', properties: ['openFile'], filters: [{ name: '技能文件', extensions: ['md', 'zip'] }] })
      return result.canceled ? null : skills.prepareImport(result.filePaths[0])
    },
    importPath: location => {
      if (typeof location !== 'string' || !path.isAbsolute(location)) throw new Error('请拖入本机文件或文件夹。')
      return skills.prepareImport(location)
    },
    saveImports: entries => skills.saveImports(entries),
    library: () => skills.library(),
    libraryDetail: (id, revision) => skills.libraryDetail(id, revision),
    async exportBundle(token, folderLayout = false) {
      const detail = skills.ticketFor(token)
      const result = await dialog.showSaveDialog(mainWindow, { title: '导出技能 ZIP',
        defaultPath: detail.name + '.zip', filters: [{ name: 'ZIP 文件', extensions: ['zip'] }] })
      if (result.canceled || !result.filePath) return null
      const destination = path.extname(result.filePath).toLowerCase() === '.zip' ? result.filePath : result.filePath + '.zip'
      await skills.exportBundle(token, destination, folderLayout === true)
      return destination
    },
    async exportFolder(token) {
      skills.ticketFor(token)
      const result = await dialog.showOpenDialog(mainWindow, {
        title: '选择技能文件夹的导出位置', buttonLabel: '导出技能文件夹',
        properties: ['openDirectory', 'createDirectory'],
      })
      return result.canceled ? null : skills.exportFolder(token, result.filePaths[0])
    },
    async openMarvis() {
      const installed = await app.getApplicationInfoForProtocol('marvis://').catch(() => null)
      if (!installed?.path || !/^marvis(?:launcher)?\.exe$/i.test(path.basename(installed.path))) {
        throw new Error('请打开 Marvis，进入「技能 → 导入文件夹」。')
      }
      const error = await shell.openPath(installed.path)
      if (error) throw new Error('无法打开 Marvis，请从 Windows 开始菜单打开。')
      return true
    },
    targets: () => skills.locations(),
    quickInstall: (id, target, remember) => skills.quickInstall(id, target, remember === true),
    setQuickTarget: id => skills.setQuickTarget(id),
    async chooseLocation(key) {
      if (!['project', 'workspace'].includes(key) && !skills.targetKeys.has(key)) throw new Error('无效的安装位置。')
      const result = await dialog.showOpenDialog(mainWindow, {
        title: key === 'project' ? '选择项目根目录' : key === 'workspace' ? '选择 OpenClaw 工作区' : '选择目标的 skills 目录',
        properties: ['openDirectory', 'createDirectory'],
      })
      return result.canceled ? null : skills.setLocation(key, result.filePaths[0])
    },
    resetLocation: key => skills.setLocation(key, null),
    async chooseInstallFolder(token, targetId, draft) {
      const defaultFolder = await skills.installFolderOptions(token, targetId)
      const candidates = [typeof draft === 'string' && path.isAbsolute(draft) ? draft : null, defaultFolder, app.getPath('home')]
      let defaultPath
      for (const candidate of candidates) {
        if (candidate && (await stat(candidate).catch(() => null))?.isDirectory()) {
          defaultPath = candidate
          break
        }
      }
      const result = await dialog.showOpenDialog(mainWindow, {
        title: '选择此智能体的技能安装目录', buttonLabel: '使用此目录',
        defaultPath, properties: ['openDirectory', 'showHiddenFiles', 'dontAddToRecent'],
      })
      return result.canceled ? null : skills.chooseInstallFolder(token, targetId, result.filePaths[0])
    },
    setInstallFolder: (token, targetId, directory) => skills.chooseInstallFolder(token, targetId, directory),
    scanInstalled: () => skills.scanInstalled(),
    install: ({ token, targets, updateId, selections }) => skills.install(token, targets, updateId, selections),
    previewUpdate: id => skills.previewUpdate(id),
    removeInstall: id => skills.removeInstall(id),
    gitRepos: () => gitSources.list(),
    gitSave: form => gitSources.save(form),
    gitRefresh: id => gitSources.refresh(id),
    gitRemove: id => gitSources.remove(id),
    async gitChooseFolder() {
      const result = await dialog.showOpenDialog(mainWindow, { title: '选择本机 Git 仓库', properties: ['openDirectory'] })
      return result.canceled ? null : result.filePaths[0]
    },
    copyPlugin(id) {
      const plugin = catalog.get(id)
      if (plugin?.kind !== 'plugin' || !plugin.pluginCommand) throw new Error('未找到此插件的安装命令。')
      clipboard.writeText(plugin.pluginCommand)
      return true
    },
    async openInstalled(id) {
      const location = skills.installedPath(id)
      if (!location || !(await stat(location).catch(() => null))?.isDirectory()) throw new Error('技能目录已不存在。')
      const error = await shell.openPath(location)
      if (error) throw new Error(error)
      return true
    },
    copyInstalledPath(id) {
      const location = skills.installedPath(id)
      if (!location) throw new Error('未找到此安装记录。')
      clipboard.writeText(location)
      return true
    },
    async openExternal(raw) {
      const url = new URL(raw)
      if (url.protocol !== 'https:' || url.port || url.username || url.password || !allowedSites.has(url.hostname)) {
        throw new Error('无法打开该来源链接。')
      }
      await shell.openExternal(url.href)
      return true
    },
  }
  for (const [name, handler] of Object.entries(handlers)) {
    ipcMain.handle('dock:' + name, async (event, ...args) => {
      if (event.sender !== mainWindow?.webContents || !expectedFrame(event.senderFrame)) return { error: '无效的窗口请求。' }
      try { return { value: await handler(...args) } } catch (error) {
        const message = error?.name === 'TimeoutError' ? '连接超时，请稍后重试。' : error?.message
        return { error: (message || '操作未能完成。').slice(0, 2400) }
      }
    })
  }
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1370, height: 920, minWidth: 790, minHeight: 610,
    title: '技能坞 · Skill Dock', titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#9ca5bf', height: 32 },
    icon: windowIcon, backgroundColor: '#0c0e16', autoHideMenuBar: true, show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false, contextIsolation: true, sandbox: true, spellcheck: false,
    },
  })
  mainWindow.removeMenu()
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mainWindow.webContents.on('will-navigate', event => event.preventDefault())
  mainWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  mainWindow.once('ready-to-show', () => mainWindow.show())
  const window = mainWindow
  window.on('close', event => {
    if (!quitting && hideInTray(window)) event.preventDefault()
  })
  window.on('minimize', () => {
    setImmediate(() => {
      if (!quitting && !window.isDestroyed() && window.isMinimized()) hideInTray(window)
    })
  })
  window.once('closed', () => { mainWindow = null })
  if (devOrigin) await mainWindow.loadURL(devOrigin)
  else await mainWindow.loadFile(rendererFile)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', revealWindow)
  app.whenReady().then(async () => {
    nativeTheme.themeSource = 'dark'
    app.setAppUserModelId('local.skilldock.desktop')
    const dataDirectory = app.getPath('userData')
    const store = createStore(dataDirectory)
    try { createTray() } catch (error) { console.error('Tray initialization failed:', error.message); tray?.destroy(); tray = null }
    const gitSources = createGitSources(store, dataDirectory, {
      encrypt(token) {
        if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows 凭据加密不可用，无法保存 Git 令牌。')
        return safeStorage.encryptString(token).toString('base64')
      },
      decrypt(secret) {
        try { return safeStorage.decryptString(Buffer.from(secret, 'base64')) }
        catch { throw new Error('无法解密 Git 令牌，请重新填写。') }
      },
    })
    const catalog = createCatalog(store, fetch, gitSources)
    const skills = createSkillService(store, catalog, { trash: location => shell.trashItem(location) })
    const updates = createAppUpdates({
      app,
      notify: state => {
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('dock:app-update', state)
      },
      confirm: async version => {
        const { response } = await dialog.showMessageBox(mainWindow, {
          type: 'question', title: '安装软件更新', message: '重启技能坞并安装 v' + version + '？',
          detail: '更新会写入现有的软件安装目录。',
          buttons: ['重启并安装', '稍后'], defaultId: 0, cancelId: 1, noLink: true,
        })
        return response === 0
      },
      waitForWrites: async () => {
        await skills.waitForWrites()
        store.checkpoint()
      },
    })
    registerHandlers(store, catalog, skills, gitSources, await skills.recoverAll(), updates)
    await createWindow()
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) void createWindow()
    })
  }).catch(error => {
    dialog.showErrorBox('技能坞无法启动', error.message)
    app.exit(1)
  })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
  app.on('before-quit', () => { quitting = true })
  app.on('will-quit', () => tray?.destroy())
}
