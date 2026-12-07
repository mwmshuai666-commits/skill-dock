'use strict'

const { contextBridge, ipcRenderer, webUtils } = require('electron')
const call = (name, ...args) => ipcRenderer.invoke('dock:' + name, ...args)

contextBridge.exposeInMainWorld('skillDock', {
  bootstrap: () => call('bootstrap'),
  search: query => call('search', query),
  remoteDetail: id => call('remoteDetail', id),
  setFavorite: (id, enabled) => call('setFavorite', id, enabled),
  recordView: id => call('recordView', id),
  saveRemote: token => call('saveRemote', token),
  importChoose: kind => call('importChoose', kind),
  importDrop: file => call('importPath', webUtils.getPathForFile(file)),
  saveImports: entries => call('saveImports', entries),
  library: () => call('library'),
  libraryDetail: (id, revision) => call('libraryDetail', id, revision),
  exportBundle: (token, folderLayout) => call('exportBundle', token, folderLayout),
  exportFolder: token => call('exportFolder', token),
  openMarvis: () => call('openMarvis'),
  appUpdateState: () => call('appUpdateState'),
  checkAppUpdate: () => call('checkAppUpdate'),
  downloadAppUpdate: () => call('downloadAppUpdate'),
  installAppUpdate: () => call('installAppUpdate'),
  onAppUpdate: callback => {
    const handler = (_event, state) => callback(state)
    ipcRenderer.on('dock:app-update', handler)
    return () => ipcRenderer.removeListener('dock:app-update', handler)
  },
  targets: () => call('targets'),
  quickInstall: (id, target, remember) => call('quickInstall', id, target, remember),
  setQuickTarget: id => call('setQuickTarget', id),
  chooseLocation: key => call('chooseLocation', key),
  resetLocation: key => call('resetLocation', key),
  chooseInstallFolder: (token, targetId, folder) => call('chooseInstallFolder', token, targetId, folder),
  setInstallFolder: (token, targetId, folder) => call('setInstallFolder', token, targetId, folder),
  scanInstalled: () => call('scanInstalled'),
  install: request => call('install', request),
  previewUpdate: id => call('previewUpdate', id),
  removeInstall: id => call('removeInstall', id),
  openInstalled: id => call('openInstalled', id),
  copyInstalledPath: id => call('copyInstalledPath', id),
  openExternal: url => call('openExternal', url),
  copyPlugin: id => call('copyPlugin', id),
  gitRepos: () => call('gitRepos'),
  gitSave: form => call('gitSave', form),
  gitRefresh: id => call('gitRefresh', id),
  gitRemove: id => call('gitRemove', id),
  gitChooseFolder: () => call('gitChooseFolder'),
  setThemeColor: value => call('setThemeColor', value),
})
