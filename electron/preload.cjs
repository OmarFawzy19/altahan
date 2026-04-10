const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform
})

contextBridge.exposeInMainWorld("API_URL", "http://localhost:3001/api")