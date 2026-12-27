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
      preload: path.join(__dirname, 'preload.cjs'),
      devTools: !app.isPackaged
    }
  })

  if (isDev) {
    win.loadURL('http://localhost:8080')
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  if (!app.isPackaged) win.webContents.openDevTools()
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

// ── Documents: print / PDF / image / share ──────────────────────────────────
// Every document (invoice, quotation, statement...) is ONE standalone HTML page
// built by src/lib/document.ts. All outputs render that same page, so the printed
// paper, the PDF, the image and the shared file always look the same.

// Paper size comes from the page itself (<body data-paper="A5">); A4 when missing.
const PAPER_PX = { A4: { width: 794, height: 1123 }, A5: { width: 560, height: 794 } } // at 96 dpi, rounded up (148mm = 559.4px)
const paperOf = html => (/<body[^>]*data-paper="A5"/.test(html) ? 'A5' : 'A4')

// Readex Pro (Arabic + Latin, 3 weights) as base64 @font-face rules, built once.
// Replaces the /*DOC_FONTS*/ marker that src/lib/document.ts puts in every document.
let docFontCss = null
function embedDocFonts(html) {
  if (docFontCss === null) {
    docFontCss = ''
    try {
      const dir = path.join(path.dirname(require.resolve('@fontsource/readex-pro/package.json')), 'files')
      const ranges = {
        arabic: 'U+0600-06FF,U+0750-077F,U+0870-08FF,U+200C-200E,U+2010-2011,U+FB50-FDFF,U+FE70-FEFF',
        latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215',
      }
      for (const w of [400, 600, 700]) {
        for (const [subset, range] of Object.entries(ranges)) {
          const b64 = fs.readFileSync(path.join(dir, `readex-pro-${subset}-${w}-normal.woff2`)).toString('base64')
          docFontCss += `@font-face{font-family:'DocFont';font-weight:${w};src:url(data:font/woff2;base64,${b64}) format('woff2');unicode-range:${range};}\n`
        }
      }
    } catch (e) {
      console.error('Document fonts not found:', e.message)
    }
  }
  return html.replace('/*DOC_FONTS*/', docFontCss)
}

// Loads the document in a hidden window and waits until fonts and images are ready.
async function openDocWindow(html, { offscreen = false, zoom = 1 } = {}) {
  const tempPath = path.join(app.getPath('temp'), `doc_${Date.now()}_${Math.random().toString(36).slice(2)}.html`)
  fs.writeFileSync(tempPath, embedDocFonts(html), 'utf-8')
  const px = PAPER_PX[paperOf(html)]
  const win = new BrowserWindow({
    show: false, width: Math.round(px.width * zoom), height: px.height,
    webPreferences: { nodeIntegration: false, contextIsolation: true, offscreen }
  })
  try {
    await win.loadFile(tempPath)
    if (zoom !== 1) win.webContents.setZoomFactor(zoom)
    await win.webContents.executeJavaScript(`Promise.all([
      document.fonts ? document.fonts.ready : true,
      ...Array.from(document.images).map(i => i.complete ? true : new Promise(r => { i.onload = r; i.onerror = r }))
    ]).then(() => true)`)
    await new Promise(r => setTimeout(r, 150))
  } catch (e) {
    win.destroy(); throw e
  } finally {
    try { fs.unlinkSync(tempPath) } catch (_) {}
  }
  return win
}

async function docToPdf(html) {
  const win = await openDocWindow(html)
  try {
    return await win.webContents.printToPDF({ pageSize: paperOf(html), printBackground: true, preferCSSPageSize: true })
  } finally { win.destroy() }
}

// One tall PNG, paper width at 2x for sharp text.
async function docToImage(html) {
  const zoom = 2
  const win = await openDocWindow(html, { offscreen: true, zoom })
  try {
    const cssHeight = await win.webContents.executeJavaScript('Math.ceil(document.documentElement.scrollHeight)')
    win.setContentSize(Math.round(PAPER_PX[paperOf(html)].width * zoom), Math.min(Math.max(cssHeight * zoom, 400), 16000))
    await new Promise(r => setTimeout(r, 300))
    return (await win.webContents.capturePage()).toPNG()
  } finally { win.destroy() }
}

function docPrint(html) {
  return openDocWindow(html).then(win => new Promise(resolve => {
    win.webContents.print({ silent: false, printBackground: true, pageSize: paperOf(html) }, (ok, reason) => {
      win.destroy()
      resolve(ok || reason === 'cancelled' ? { success: true } : { success: false, error: 'تعذرت الطباعة' })
    })
  }))
}

function safeFileName(name) {
  return String(name || 'document').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 80) || 'document'
}

async function saveWithDialog(bytes, name, ext) {
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: ext === 'pdf' ? 'حفظ PDF' : 'حفظ صورة',
    defaultPath: path.join(app.getPath('documents'), `${safeFileName(name)}.${ext}`),
    filters: [ext === 'pdf' ? { name: 'PDF', extensions: ['pdf'] } : { name: 'PNG', extensions: ['png'] }]
  })
  if (canceled || !filePath) return { success: false, message: 'Canceled' }
  fs.writeFileSync(filePath, bytes)
  return { success: true, filePath }
}

// ShareHelper.exe is a tiny C# program (electron/share-helper) that opens the Windows Share sheet for one file.
function shareHelperPath() {
  return path.join(__dirname, 'share-helper', 'ShareHelper.exe').replace('app.asar', 'app.asar.unpacked')
}

function shareBytes(bytes, name, ext) {
  const helper = shareHelperPath()
  if (process.platform !== 'win32' || !fs.existsSync(helper)) throw new Error('المشاركة غير متاحة على هذا الجهاز')
  const dir = path.join(app.getPath('temp'), 'AlTahanShare')
  fs.mkdirSync(dir, { recursive: true })
  for (const f of fs.readdirSync(dir)) { // clean files from shares older than an hour
    try { const p = path.join(dir, f); if (Date.now() - fs.statSync(p).mtimeMs > 3600000) fs.unlinkSync(p) } catch (_) {}
  }
  const safe = safeFileName(name)
  const filePath = path.join(dir, `${safe}.${ext}`)
  fs.writeFileSync(filePath, bytes)
  require('child_process').spawn(helper, [filePath, safe], { detached: true, stdio: 'ignore' }).unref()
  return { success: true }
}

// action: print | pdf | image | share-pdf | share-image
ipcMain.handle('document-output', async (event, html, name, action) => {
  try {
    switch (action) {
      case 'print': return await docPrint(html)
      case 'pdf': return await saveWithDialog(await docToPdf(html), name, 'pdf')
      case 'image': return await saveWithDialog(await docToImage(html), name, 'png')
      case 'share-pdf': return shareBytes(await docToPdf(html), name, 'pdf')
      case 'share-image': return shareBytes(await docToImage(html), name, 'png')
      default: return { success: false, error: 'Unknown action' }
    }
  } catch (error) {
    console.error('Document output error:', error)
    return { success: false, error: error.message || 'حدث خطأ أثناء تجهيز المستند' }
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