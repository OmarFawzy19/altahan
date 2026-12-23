const { app, BrowserWindow, dialog, ipcMain } = require('electron')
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
    title: 'الطحان جروب',
    icon: path.join(__dirname, 'icon.png'),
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
  // Packaged app keeps its data in Documents so a reinstall never touches it.
  if (!isDev) process.env.APP_DATA_DIR = path.join(app.getPath('documents'), 'Al Tahan Group')
  process.env.APP_VERSION = app.getVersion()
  require('../backend/server.js')

  try {
    await waitForBackend()
  } catch (err) {
    dialog.showErrorBox("Startup Error", err.toString())
  }

  createWindow()
  setupAutoUpdates()
})

// ── Auto updates from GitHub Releases (OmarFawzy19/altahan-releases) ────────
// Downloads in the background and installs when the user closes the app, so
// an update never interrupts a sale.
let updateState = { status: 'idle', version: null, error: null }

function sendUpdateState() {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('update-state', updateState)
}

function setupAutoUpdates() {
  if (isDev) return
  const { autoUpdater } = require('electron-updater')
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => { updateState = { status: 'checking', version: null, error: null }; sendUpdateState() })
  autoUpdater.on('update-available', info => { updateState = { status: 'downloading', version: info.version, error: null }; sendUpdateState() })
  autoUpdater.on('update-not-available', () => { updateState = { status: 'latest', version: null, error: null }; sendUpdateState() })
  autoUpdater.on('update-downloaded', info => { updateState = { status: 'ready', version: info.version, error: null }; sendUpdateState() })
  autoUpdater.on('error', err => { updateState = { status: 'error', version: null, error: String(err && err.message || err) }; sendUpdateState() })

  checkForUpdates = () => autoUpdater.checkForUpdates().catch(() => {})
  installUpdate = () => autoUpdater.quitAndInstall(false, true)
  checkForUpdates()
  setInterval(checkForUpdates, 4 * 60 * 60 * 1000)
}

// In development there is nothing to update; the handlers just report 'idle'.
let checkForUpdates = async () => {}
let installUpdate = () => {}
ipcMain.handle('check-for-updates', async () => { await checkForUpdates(); return updateState })
ipcMain.handle('install-update', () => { installUpdate() })

ipcMain.handle('app-version', () => app.getVersion())
ipcMain.handle('update-state', () => updateState)

app.on('window-all-closed', () => {

  if (process.platform !== 'darwin') app.quit()
})

// Render the same HTML used for PDF and save it as one tall PNG image.
// Renders an HTML page offscreen (900px wide, full height) and returns it as an image.
async function renderHtmlToImage(htmlContent) {
  const tempPath = path.join(app.getPath('temp'), `image_${Date.now()}.html`)
  fs.writeFileSync(tempPath, htmlContent, 'utf-8')
  const win = new BrowserWindow({
    show: false, width: 900, height: 1200,
    webPreferences: { nodeIntegration: false, contextIsolation: true, offscreen: true }
  })
  try {
    await win.loadFile(tempPath)
    await win.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => true) : true')
    await new Promise(r => setTimeout(r, 300))
    const height = await win.webContents.executeJavaScript('Math.ceil(document.documentElement.scrollHeight)')
    win.setContentSize(900, Math.min(Math.max(height, 400), 16000))
    await new Promise(r => setTimeout(r, 300))
    return await win.webContents.capturePage()
  } finally {
    win.destroy()
    try { fs.unlinkSync(tempPath) } catch (_) {}
  }
}

ipcMain.handle('save-as-image', async (event, htmlContent, baseName) => {
  try {
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'حفظ كصورة',
      defaultPath: `${baseName || 'invoice'}_${Date.now()}.png`,
      filters: [{ name: 'PNG', extensions: ['png'] }]
    })
    if (canceled || !filePath) return { success: false, message: 'Canceled' }
    const image = await renderHtmlToImage(htmlContent)
    fs.writeFileSync(filePath, image.toPNG())
    return { success: true, filePath }
  } catch (error) {
    console.error('Image export error:', error)
    return { success: false, error: 'حدث خطأ أثناء حفظ الصورة' }
  }
})

// Renders an HTML page offscreen to PDF bytes.
async function renderHtmlToPdf(htmlContent) {
  const tempPath = path.join(app.getPath('temp'), `print_${Date.now()}.html`)
  fs.writeFileSync(tempPath, htmlContent, 'utf-8')
  const printWin = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: false, contextIsolation: true } })
  try {
    await printWin.loadFile(tempPath)
    await printWin.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => true) : true')
    return await printWin.webContents.printToPDF({
      printBackground: true,
      margin: { marginType: 'custom', top: 10, bottom: 10, left: 10, right: 10 }
    })
  } finally {
    printWin.destroy()
    try { fs.unlinkSync(tempPath) } catch (_) {}
  }
}

ipcMain.handle('print-to-pdf', async (event, htmlContent) => {
  try {
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'حفظ الفاتورة كـ PDF',
      defaultPath: `invoice_${Date.now()}.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (canceled || !filePath) return { success: false, message: 'Canceled' }
    fs.writeFileSync(filePath, await renderHtmlToPdf(htmlContent))
    return { success: true, filePath }
  } catch (error) {
    console.error('PDF generation error:', error)
    return { success: false, error: 'حدث خطأ أثناء إنشاء الـ PDF' }
  }
})

// ── Windows Share sheet (WhatsApp, Outlook, Nearby sharing...) ──
// ShareHelper.exe is a tiny C# program (electron/share-helper) that opens the sheet for one file.
function shareHelperPath() {
  return path.join(__dirname, 'share-helper', 'ShareHelper.exe').replace('app.asar', 'app.asar.unpacked')
}

// Writes the bytes to a temp file with a readable name and opens the Share sheet for it.
function shareBytes(bytes, baseName, ext) {
  const dir = path.join(app.getPath('temp'), 'AlTahanShare')
  fs.mkdirSync(dir, { recursive: true })
  // Clean files from earlier shares (older than an hour).
  for (const f of fs.readdirSync(dir)) {
    try { const p = path.join(dir, f); if (Date.now() - fs.statSync(p).mtimeMs > 3600000) fs.unlinkSync(p) } catch (_) {}
  }
  const safe = String(baseName || 'file').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80)
  const filePath = path.join(dir, `${safe}.${ext}`)
  fs.writeFileSync(filePath, bytes)
  const helper = shareHelperPath()
  if (process.platform !== 'win32' || !fs.existsSync(helper)) throw new Error('المشاركة غير متاحة على هذا الجهاز')
  const child = require('child_process').spawn(helper, [filePath, safe], { detached: true, stdio: 'ignore' })
  child.unref()
}

ipcMain.handle('share-file', async (event, htmlContent, baseName, kind) => {
  try {
    if (kind === 'image') shareBytes((await renderHtmlToImage(htmlContent)).toPNG(), baseName, 'png')
    else shareBytes(await renderHtmlToPdf(htmlContent), baseName, 'pdf')
    return { success: true }
  } catch (error) {
    console.error('Share error:', error)
    return { success: false, error: error.message || 'حدث خطأ أثناء المشاركة' }
  }
})

// Shares the page currently on screen as PDF (statements), using its print styles.
ipcMain.handle('share-page-pdf', async (event, baseName) => {
  try {
    const pdf = await event.sender.printToPDF({ printBackground: true, margin: { marginType: 'custom', top: 10, bottom: 10, left: 10, right: 10 } })
    shareBytes(pdf, baseName, 'pdf')
    return { success: true }
  } catch (error) {
    console.error('Share page error:', error)
    return { success: false, error: error.message || 'حدث خطأ أثناء المشاركة' }
  }
})

// ── Pick a folder for backups (defaults to the Google Drive folder) ─────────
function findGoogleDriveFolder() {
  const names = ['My Drive', 'محرك أقراصي', 'Mon Drive', 'Meine Ablage'];
  for (const letter of 'GHIJKLMNOPQRSTUVWXYZDEF') {
    for (const name of names) {
      const p = `${letter}:\\${name}`;
      try { if (fs.existsSync(p)) return p; } catch (_) {}
    }
  }
  const legacy = path.join(app.getPath('home'), 'Google Drive');
  return fs.existsSync(legacy) ? legacy : undefined;
}

ipcMain.handle('choose-backup-folder', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'اختر فولدر جوجل درايف لحفظ النسخ الاحتياطية',
    defaultPath: findGoogleDriveFolder(),
    properties: ['openDirectory', 'createDirectory'],
  });
  return canceled || !filePaths.length ? null : filePaths[0];
});

// ── Restore Database from Backup ───────────────────────────────────────────
ipcMain.handle('restore-database', async () => {
  try {
    // 1. Ask user to pick a .db file
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'اختر ملف النسخة الاحتياطية',
      filters: [{ name: 'SQLite Database', extensions: ['db', 'sqlite'] }],
      properties: ['openFile'],
    });

    if (canceled || !filePaths.length) {
      return { success: false, message: 'تم الإلغاء' };
    }

    const selectedFile = filePaths[0];
    const dbModule = require('../backend/db/database');
    const dbPath = dbModule.DB_PATH;

    // 2. Create a safety backup of the current database before replacing
    const backupDir = dbModule.BACKUP_DIR;
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }
    const safetyBackupPath = path.join(backupDir, `al_tahan_pre_restore_${Date.now()}.db`);

    // 3. Close the database connection
    const db = require('../backend/db/database');
    try {
      // Backup current DB before closing
      if (fs.existsSync(dbPath)) {
        await db.backup(safetyBackupPath);
      }
      db.close();
    } catch (closeErr) {
      console.error('Error closing DB:', closeErr);
      // Continue anyway — we need to replace the file
    }

    // 4. Copy the selected backup file over the current database
    // Also remove WAL and SHM journal files if they exist
    try {
      fs.copyFileSync(selectedFile, dbPath);
      const walPath = dbPath + '-wal';
      const shmPath = dbPath + '-shm';
      if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
      if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);
    } catch (copyErr) {
      return { success: false, error: 'فشل في نسخ ملف النسخة الاحتياطية: ' + copyErr.message };
    }

    // 5. Restart the app so the new database is loaded fresh with migrations
    app.relaunch();
    app.exit(0);

    return { success: true };
  } catch (error) {
    console.error('Restore error:', error);
    return { success: false, error: 'حدث خطأ أثناء الاستعادة: ' + error.message };
  }
});