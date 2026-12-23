const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  printToPDF: (htmlContent) => ipcRenderer.invoke('print-to-pdf', htmlContent),
  saveAsImage: (htmlContent, baseName) => ipcRenderer.invoke('save-as-image', htmlContent, baseName),
  shareFile: (htmlContent, baseName, kind) => ipcRenderer.invoke('share-file', htmlContent, baseName, kind),
  sharePagePdf: (baseName) => ipcRenderer.invoke('share-page-pdf', baseName),
  restoreDatabase: () => ipcRenderer.invoke('restore-database'),
  chooseBackupFolder: () => ipcRenderer.invoke('choose-backup-folder'),
  getVersion: () => ipcRenderer.invoke('app-version'),
  getUpdateState: () => ipcRenderer.invoke('update-state'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateState: (cb) => {
    const handler = (_e, state) => cb(state)
    ipcRenderer.on('update-state', handler)
    return () => ipcRenderer.removeListener('update-state', handler)
  },
})

contextBridge.exposeInMainWorld("API_URL", "http://localhost:3001/api")