const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const APP_DIR = process.cwd();
const DB_DIR = path.join(APP_DIR, 'data');

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const DB_PATH = path.join(DB_DIR, 'fox_pos.db');
const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

module.exports = db;