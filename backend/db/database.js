const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Where the data lives. The packaged app sets APP_DATA_DIR (Documents\Al Tahan Group)
// so the database survives reinstalls; in development it stays next to the project.
const DATA_ROOT = process.env.APP_DATA_DIR || process.cwd();
const DB_DIR = path.join(DATA_ROOT, 'data');
const BACKUP_DIR = path.join(DATA_ROOT, 'backups');
const DB_NAME = 'al_tahan.db';

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const DB_PATH = path.join(DB_DIR, DB_NAME);

// One-time move from the old "Fox POS" database (fox_pos.db). The old file is
// copied, never deleted, together with its -wal/-shm journal so no sale is lost.
function migrateFromFoxPos() {
  if (fs.existsSync(DB_PATH)) return;
  const dirs = [
    DB_DIR,
    path.join(process.cwd(), 'data'),
    path.join(path.dirname(process.execPath), 'data'),
  ];
  if (process.env.LOCALAPPDATA) {
    for (const name of ['vite_react_shadcn_ts', 'Fox POS', 'fox-pos']) {
      dirs.push(path.join(process.env.LOCALAPPDATA, 'Programs', name, 'data'));
    }
  }
  const found = dirs
    .map(d => path.join(d, 'fox_pos.db'))
    .filter(f => fs.existsSync(f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (!found) return;
  fs.copyFileSync(found, DB_PATH);
  for (const ext of ['-wal', '-shm']) {
    if (fs.existsSync(found + ext)) fs.copyFileSync(found + ext, DB_PATH + ext);
  }
  console.log(`[DB] Copied old database ${found} -> ${DB_PATH}`);
}
migrateFromFoxPos();

const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Safety copy the first time a new app version opens this database, before
// setup.js runs any table changes. Keeps the last 5 of these copies.
function backupOnVersionChange() {
  const version = process.env.APP_VERSION;
  if (!version) return;
  const marker = path.join(DB_DIR, 'app_version.txt');
  const previous = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : null;
  if (previous === version) return;
  try {
    const hasData = db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'").get().n > 0;
    if (hasData) {
      if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
      db.pragma('wal_checkpoint(TRUNCATE)');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      fs.copyFileSync(DB_PATH, path.join(BACKUP_DIR, `al_tahan_before_v${version}_${stamp}.db`));
      const old = fs.readdirSync(BACKUP_DIR).filter(f => f.startsWith('al_tahan_before_v')).sort();
      for (const f of old.slice(0, Math.max(0, old.length - 5))) fs.unlinkSync(path.join(BACKUP_DIR, f));
    }
    fs.writeFileSync(marker, version);
  } catch (err) {
    console.error('[DB] Version backup failed:', err);
  }
}
backupOnVersionChange();

module.exports = db;
module.exports.DB_PATH = DB_PATH;
module.exports.DATA_ROOT = DATA_ROOT;
module.exports.BACKUP_DIR = BACKUP_DIR;
