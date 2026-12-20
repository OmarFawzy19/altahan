const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  printToPDF: (htmlContent) => ipcRenderer.invoke('print-to-pdf', htmlContent),
  restoreDatabase: () => ipcRenderer.invoke('restore-database'),
  chooseBackupFolder: () => ipcRenderer.invoke('choose-backup-folder'),
})

contextBridge.exposeInMainWorld("API_URL", "http://localhost:3001/api")