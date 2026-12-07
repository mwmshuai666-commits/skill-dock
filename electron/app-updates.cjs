'use strict'

const path = require('node:path')

function createAppUpdates({ app, notify, confirm, waitForWrites }) {
  const packagedWindows = app.isPackaged && process.platform === 'win32'
  let state = { status: packagedWindows ? 'idle' : 'unavailable', version: app.getVersion(), release: null, progress: 0, error: '' }
  let updater

  function setState(status, fields = {}) {
    state = { ...state, status, error: '', ...fields }
    notify(state)
    return state
  }

  if (packagedWindows) {
    updater = require('electron-updater').autoUpdater
    updater.autoDownload = false
    updater.autoInstallOnAppQuit = false
    updater.allowPrerelease = false
    updater.allowDowngrade = false
    updater.disableWebInstaller = true
    updater.installDirectory = path.dirname(app.getPath('exe'))
    updater.on('download-progress', progress => {
      if (state.status === 'downloading') setState('downloading', { progress: Math.min(100, Math.max(0, progress.percent)) })
    })
    updater.on('error', error => {
      console.error('Skill Dock update:', error.message)
      if (state.status === 'installing') setState('downloaded', { error: '无法启动安装程序，请重试或打开发布页。' })
    })
  }

  async function check() {
    if (!updater || !['idle', 'current', 'available', 'failed'].includes(state.status)) return state
    setState('checking', { release: null, progress: 0 })
    try {
      const result = await updater.checkForUpdates()
      if (!result?.isUpdateAvailable) return setState('current')
      const { version, releaseNotes } = result.updateInfo
      const notes = Array.isArray(releaseNotes) ? releaseNotes.map(entry => entry.note).join('\n') : releaseNotes ?? ''
      return setState('available', { release: {
        version, notes: notes.replace(/<\/?(?:p|li|ul|ol|h[1-6]|div|br)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, '').trim().slice(0, 2500),
      } })
    } catch {
      return setState('failed', { error: '无法查看最新版本，请检查 GitHub 连接后重试。' })
    }
  }

  async function download() {
    if (!updater || state.status !== 'available') return state
    setState('downloading', { progress: 0 })
    try {
      const files = await updater.downloadUpdate()
      if (!files.length) throw new Error('Missing installer')
      return setState('downloaded', { progress: 100 })
    } catch {
      return setState('available', { error: '下载或校验失败，请重试或从发布页下载安装包。' })
    }
  }

  async function install() {
    if (!updater || state.status !== 'downloaded') return state
    setState('installing')
    try {
      if (!(await confirm(state.release.version))) return setState('downloaded')
      await waitForWrites()
      updater.quitAndInstall(true, true)
      return state
    } catch {
      return setState('downloaded', { error: '无法启动安装程序，请重试或打开发布页。' })
    }
  }

  return { getState: () => state, check, download, install }
}

module.exports = { createAppUpdates }
