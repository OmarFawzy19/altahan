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

module.exports = db;
module.exports.DB_PATH = DB_PATH;
module.exports.DATA_ROOT = DATA_ROOT;
module.exports.BACKUP_DIR = BACKUP_DIR;
