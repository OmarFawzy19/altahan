// server.js — Al Tahan Group Backend Entry Point
const express = require('express');
const cors    = require('cors');
const setupDatabase = require('./db/setup');
const path = require('path');
const fs = require('fs');
const db = require('./db/database');

// ── Initialize DB ────────────────────────────────────────────────────────────
setupDatabase();

// ── Express App ──────────────────────────────────────────────────────────────
const app  = express();
const PORT = process.env.PORT || 3001;

// ── Middleware ───────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// ── Routes ───────────────────────────────────────────────────────────────────
app.use('/api/customers',  require('./routes/customers'));
app.use('/api/suppliers',  require('./routes/suppliers'));
app.use('/api/inventory',  require('./routes/inventory'));
app.use('/api/invoices',   require('./routes/invoices'));
app.use('/api/payments',   require('./routes/payments'));
app.use('/api/wallet',             require('./routes/wallet'));
app.use('/api/personal-accounts',  require('./routes/personalAccounts'));
app.use('/api/settings',           require('./routes/settings'));
app.use('/api/expenses',           require('./routes/expenses'));
app.use('/api/profit',             require('./routes/profit'));
app.use('/api/quotations',         require('./routes/quotations'));
app.use('/api/action-logs',        require('./routes/actionLogs'));

// ── Health check ─────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── 404 handler ──────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

// ── Global error handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`Al Tahan Group backend running on http://localhost:${PORT}`);
  console.log(`   API base: http://localhost:${PORT}/api`);
  
  // ── Auto Backup (Run every 24 hours) ────────────────────────
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  setInterval(async () => {
    try {
      const backupDir = process.env.BACKUP_DIR || db.BACKUP_DIR;
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }
      const date = new Date();
      const formattedDate = date.toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const backupPath = path.join(backupDir, `al_tahan_auto_${formattedDate}.db`);
      
      console.log(`[Auto-Backup] Starting daily backup to ${backupPath}`);
      await db.backup(backupPath);
      console.log(`[Auto-Backup] Completed successfully.`);
    } catch (err) {
      console.error(`[Auto-Backup] Failed:`, err);
    }
  }, ONE_DAY_MS);
});
