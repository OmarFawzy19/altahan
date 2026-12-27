// controllers/settingsController.js
const db = require('../db/database');
const path = require('path');
const fs = require('fs');

/** Helper to convert rows to UTF-8 CSV with BOM for Excel */
function generateCSV(headers, rows) {
  // UTF-8 BOM helps Excel recognize the file correctly
  const BOM = '\uFEFF';
  const csvHeaders = headers.join(',') + '\n';
  const csvRows = rows.map(row => {
    return headers.map(header => {
      let val = row[header] === null || row[header] === undefined ? '' : row[header];
      val = String(val).replace(/"/g, '""');
      if (val.search(/("|,|\n)/g) >= 0) {
        val = `"${val}"`;
      }
      return val;
    }).join(',');
  }).join('\n');

  return BOM + csvHeaders + csvRows;
}

// ── Company settings ───────────────────────────────────────────────────────
// invoicePaper: 'A5' | 'A4' (empty = A5, the client's paper)
const COMPANY_KEYS = ['name', 'address', 'phones', 'extra', 'footer', 'banner', 'invoicePaper'];

// GET /api/settings/company
exports.getCompany = (req, res) => {
  try {
    const rows = db.prepare('SELECT key, value FROM company_settings').all();
    const out = {};
    for (const k of COMPANY_KEYS) out[k] = '';
    for (const r of rows) if (COMPANY_KEYS.includes(r.key)) out[r.key] = r.value || '';
    res.json(out);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// PUT /api/settings/company — only the known keys are saved
exports.updateCompany = (req, res) => {
  try {
    const body = req.body || {};
    if (body.name !== undefined && !String(body.name).trim()) {
      return res.status(400).json({ error: 'اسم الشركة مطلوب' });
    }
    if (body.banner && !/^data:image\/(png|jpe?g|webp);base64,/.test(body.banner)) {
      return res.status(400).json({ error: 'صيغة الصورة غير مدعومة (PNG أو JPG)' });
    }
    if (body.invoicePaper !== undefined && !['', 'A4', 'A5'].includes(String(body.invoicePaper))) {
      return res.status(400).json({ error: 'مقاس الورقة لازم يكون A4 أو A5' });
    }
    const upsert = db.prepare('INSERT INTO company_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    db.transaction(() => {
      for (const k of COMPANY_KEYS) {
        if (body[k] !== undefined) upsert.run(k, String(body[k]).trim());
      }
    })();
    exports.getCompany(req, res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// POST /api/settings/backup
exports.backupDatabase = async (req, res) => {
  try {
    const backupDir = db.BACKUP_DIR;
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    const date = new Date();
    const formattedDate = date.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const backupFileName = `al_tahan_${formattedDate}.db`;
    const backupPath = path.join(backupDir, backupFileName);

    // .backup is safe and locks correctly while reading
    await db.backup(backupPath);

    // Optional second copy, e.g. into the Google Drive for Desktop folder.
    const extraDir = req.body && req.body.extraDir;
    if (extraDir) {
      if (!fs.existsSync(extraDir) || !fs.statSync(extraDir).isDirectory()) {
        return res.status(400).json({ error: 'فولدر جوجل درايف غير موجود: ' + extraDir });
      }
      const extraPath = path.join(extraDir, backupFileName);
      fs.copyFileSync(backupPath, extraPath);
      return res.json({ success: true, message: 'تم حفظ النسخة على جوجل درايف', filename: backupFileName, copiedTo: extraPath });
    }

    res.json({ success: true, message: 'Backup created successfully', filename: backupFileName });
  } catch (err) {
    console.error('Backup failed:', err);
    res.status(500).json({ error: 'Failed to create backup: ' + err.message });
  }
};

// GET /api/settings/export/customers
exports.exportCustomersCSV = (req, res) => {
  try {
    const rows = db.prepare('SELECT id, name, phone, address, balance FROM customers').all();
    if (rows.length === 0) {
      return res.status(404).send('No customers found');
    }
    const headers = Object.keys(rows[0]);
    const csvContent = generateCSV(headers, rows);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="customers.csv"');
    res.send(csvContent);
  } catch (err) {
    console.error('Customer export failed:', err);
    res.status(500).send('Export failed');
  }
};

// GET /api/settings/export/suppliers
exports.exportSuppliersCSV = (req, res) => {
  try {
    const rows = db.prepare('SELECT id, name, phone, address, balance FROM suppliers').all();
    if (rows.length === 0) {
      return res.status(404).send('No suppliers found');
    }
    const headers = Object.keys(rows[0]);
    const csvContent = generateCSV(headers, rows);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="suppliers.csv"');
    res.send(csvContent);
  } catch (err) {
    console.error('Supplier export failed:', err);
    res.status(500).send('Export failed');
  }
};

// POST /api/settings/reset-system
exports.resetSystem = (req, res) => {
  try {
    console.log('RESET ENDPOINT CALLED');
    const { password } = req.body;
    if (password !== '123456') {
      return res.status(401).json({ error: 'كلمة المرور غير صحيحة' });
    }

    const clearDB = db.transaction(() => {
      // Order matters: items before parents (FK constraints)
      db.prepare('DELETE FROM wallet_transactions').run();
      db.prepare('DELETE FROM invoice_items').run();
      db.prepare('DELETE FROM invoices').run();
      db.prepare('DELETE FROM supplier_products').run();
      db.prepare('DELETE FROM expenses').run();
      db.prepare('DELETE FROM payments').run();
      db.prepare('DELETE FROM inventory').run();
      db.prepare('DELETE FROM suppliers').run();
      db.prepare('DELETE FROM customers').run();

      // Reset both wallets to zero balance
      db.prepare('UPDATE wallets SET balance = 0 WHERE id IN (1, 2)').run();
    });

    clearDB();
    res.json({ success: true, message: 'تم إعادة ضبط النظام بنجاح' });
  } catch (err) {
    console.error('System reset failed:', err);
    res.status(500).json({ error: 'فشل في إعادة ضبط النظام: ' + err.message });
  }
};

