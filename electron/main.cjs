const { app, BrowserWindow, dialog } = require('electron')
const path = require('path')

const fs = require('fs')
const http = require('http')

const isDev = !app.isPackaged


// ✅ استنى السيرفر يشتغل
function waitForBackend(retries = 20) {
  return new Promise((resolve, reject) => {
    const tryConnect = () => {
      http.get('http://127.0.0.1:3001/api/health', () => {
        console.log("Backend is ready ✅")
        resolve()
      }).on('error', () => {
        if (retries-- === 0) {
          reject("Backend failed to start ❌")
        } else {
          setTimeout(tryConnect, 500)
        }
      })
    }
    tryConnect()
  })
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs')
    }
  })

  if (isDev) {
    win.loadURL('http://localhost:8080')
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  win.webContents.openDevTools() // 🔥 مهم للديباج
}

app.whenReady().then(async () => {
  process.env.PORT = '3001'
  process.env.DB_PATH = path.join(app.getPath('userData'), 'database.sqlite')
  process.env.BACKUP_DIR = path.join(app.getPath('userData'), 'backups')
  require('../backend/server.js')

  try {
    await waitForBackend()
  } catch (err) {
    dialog.showErrorBox("Startup Error", err.toString())
  }

  createWindow()
})

app.on('window-all-closed', () => {

  if (process.platform !== 'darwin') app.quit()
})