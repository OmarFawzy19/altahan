// db/setup.js — Initialize all tables
const db = require('./database');

function setupDatabase() {
  db.exec(`
    -- Customers
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      address TEXT DEFAULT '',
      balance REAL DEFAULT 0,
      opening_balance REAL DEFAULT 0
    );

    -- Suppliers
    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      address TEXT DEFAULT '',
      balance REAL DEFAULT 0,
      opening_balance REAL DEFAULT 0
    );

    -- Supplier products (raw materials from each supplier)
    CREATE TABLE IF NOT EXISTS supplier_products (
      id TEXT PRIMARY KEY,
      supplier_id TEXT NOT NULL,
      name TEXT NOT NULL,
      purchase_price REAL DEFAULT 0,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
    );

    -- Inventory (finished goods ready for sale)
    CREATE TABLE IF NOT EXISTS inventory (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      quantity REAL DEFAULT 0,
      purchase_price REAL DEFAULT 0,
      sale_price REAL DEFAULT 0
    );

    -- Invoices (both purchase and sale)
    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      number INTEGER NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('purchase', 'sale')),
      date TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      entity_name TEXT NOT NULL,
      total REAL DEFAULT 0,
      subtotal REAL DEFAULT 0,
      discount REAL DEFAULT 0,
      paid REAL DEFAULT 0,
      remaining REAL DEFAULT 0,
      status TEXT DEFAULT 'آجل'
    );

    -- Invoice line items
    CREATE TABLE IF NOT EXISTS invoice_items (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit_price REAL NOT NULL,
      total REAL NOT NULL,
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE
    );

    -- Payments (collections from customers / payments to suppliers)
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      entity_type TEXT NOT NULL CHECK(entity_type IN ('customer', 'supplier')),
      entity_id TEXT NOT NULL,
      entity_name TEXT NOT NULL,
      amount REAL NOT NULL,
      invoice_id TEXT,
      note TEXT,
      payment_source TEXT DEFAULT 'wallet' CHECK(payment_source IN ('wallet', 'external'))
    );

    -- Expenses
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      note TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime'))
    );

    -- Wallets (Single Main Wallet)
    CREATE TABLE IF NOT EXISTS wallets (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      balance REAL DEFAULT 0,
      allow_negative INTEGER DEFAULT 0,
      password TEXT DEFAULT '123456'
    );

    -- Wallet Transactions Log
    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id TEXT PRIMARY KEY,
      wallet_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      source TEXT NOT NULL,
      description TEXT DEFAULT '',
      reference_id TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (wallet_id) REFERENCES wallets(id)
    );

    -- Personal Accounts
    CREATE TABLE IF NOT EXISTS personal_accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      balance REAL DEFAULT 0
    );

    -- Personal Account Transactions
    CREATE TABLE IF NOT EXISTS personal_transactions (
      id TEXT PRIMARY KEY,
      person_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('deposit', 'withdrawal')),
      amount REAL NOT NULL,
      note TEXT,
      date TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (person_id) REFERENCES personal_accounts(id) ON DELETE CASCADE
    );

    -- Quotations (عروض الأسعار) — fully isolated, never affects inventory/wallet/profit
    CREATE TABLE IF NOT EXISTS quotations (
      id TEXT PRIMARY KEY,
      number INTEGER NOT NULL,
      date TEXT NOT NULL,
      customer_name TEXT NOT NULL DEFAULT '',
      total REAL DEFAULT 0,
      subtotal REAL DEFAULT 0,
      discount REAL DEFAULT 0,
      note TEXT DEFAULT ''
    );

    -- Quotation line items
    CREATE TABLE IF NOT EXISTS quotation_items (
      id TEXT PRIMARY KEY,
      quotation_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit_price REAL NOT NULL,
      total REAL NOT NULL,
      FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE
    );

    -- Action Logs (Global Undo System)
    CREATE TABLE IF NOT EXISTS action_logs (
      id TEXT PRIMARY KEY,
      action_type TEXT NOT NULL,
      reference_id TEXT NOT NULL,
      details_json TEXT,
      created_at TEXT DEFAULT (datetime('now', 'localtime')),
      is_reversed INTEGER DEFAULT 0
    );

    -- Seed Main Wallet if missing
    INSERT OR IGNORE INTO wallets (id, name, balance, allow_negative, password) 
    VALUES (1, 'Main Wallet', 0, 0, '123456');

    -- Company details printed on invoices and quotations (editable in Settings)
    CREATE TABLE IF NOT EXISTS company_settings (
      key   TEXT PRIMARY KEY,
      value TEXT
    );
    INSERT OR IGNORE INTO company_settings (key, value) VALUES
      ('name',    'شركه الطحان لتجارة وتوريد الادوات الصحية'),
      ('address', 'الجيزه المريوطيه فيصل'),
      ('phones',  '01022539080 *** 01069900085'),
      ('extra',   ''),
      ('footer',  'شكراً لتعاملكم معنا'),
      ('banner',  '');
  `);

  // Add payment_source column if it doesn't exist (migration for existing DBs)
  try {
    db.exec(`ALTER TABLE payments ADD COLUMN payment_source TEXT DEFAULT 'wallet' CHECK(payment_source IN ('wallet', 'external'))`);
  } catch (e) {
    // Column already exists — ignore
  }

  // Add description column to wallet_transactions if it doesn't exist
  try {
    db.exec(`ALTER TABLE wallet_transactions ADD COLUMN description TEXT DEFAULT ''`);
  } catch (e) {
    // Column already exists — ignore
  }

  // Migrate expenses table: add created_at if it doesn't exist (old schema had 'date')
  try {
    // SQLite requires constant defaults for ALTER TABLE ADD COLUMN
    db.exec(`ALTER TABLE expenses ADD COLUMN created_at TEXT DEFAULT NULL`);
    // Copy old 'date' column data to created_at for existing rows
    try { db.exec(`UPDATE expenses SET created_at = date WHERE created_at IS NULL AND date IS NOT NULL`); } catch (e2) { }
  } catch (e) {
    // Column already exists — ignore
  }

  // Add subtotal, discount, and total_debt_snapshot columns to invoices if they don't exist
  try {
    db.exec(`ALTER TABLE invoices ADD COLUMN subtotal REAL DEFAULT NULL`);
    db.exec(`ALTER TABLE invoices ADD COLUMN discount REAL DEFAULT 0`);
    db.exec(`ALTER TABLE invoices ADD COLUMN total_debt_snapshot REAL DEFAULT 0`);
    // For existing invoices, set subtotal = total
    db.exec(`UPDATE invoices SET subtotal = total WHERE subtotal IS NULL`);
  } catch (e) {
    // Column already exists, try to add total_debt_snapshot just in case it was created without it
    try { db.exec(`ALTER TABLE invoices ADD COLUMN total_debt_snapshot REAL DEFAULT 0`); } catch(e3) {}
  }

  // Add opening_balance to customers if it doesn't exist (migration for existing DBs)
  try {
    db.exec(`ALTER TABLE customers ADD COLUMN opening_balance REAL DEFAULT 0`);
  } catch (e) {
    // Column already exists — ignore
  }

  // Add opening_balance to suppliers if it doesn't exist (migration for existing DBs)
  try {
    db.exec(`ALTER TABLE suppliers ADD COLUMN opening_balance REAL DEFAULT 0`);
  } catch (e) {
    // Column already exists — ignore
  }

  // Add subtotal and discount columns to quotations if they don't exist
  try {
    db.exec(`ALTER TABLE quotations ADD COLUMN subtotal REAL DEFAULT NULL`);
    db.exec(`ALTER TABLE quotations ADD COLUMN discount REAL DEFAULT 0`);
    db.exec(`UPDATE quotations SET subtotal = total WHERE subtotal IS NULL`);
  } catch (e) { }

  // Add original_invoice_id to invoices if it doesn't exist (links return invoices to originals)
  try {
    db.exec(`ALTER TABLE invoices ADD COLUMN original_invoice_id TEXT DEFAULT NULL`);
  } catch (e) {
    // Column already exists — ignore
  }

  // Add paid_from_credit to invoices if it doesn't exist
  // This stores how much of invoice.paid came from the entity's advance balance (not real cash)
  try {
    db.exec(`ALTER TABLE invoices ADD COLUMN paid_from_credit REAL DEFAULT 0`);
  } catch (e) {
    // Column already exists — ignore
  }

  // Purchase invoices: was the cash paid from the wallet or from outside? (NULL on older rows;
  // invoicesController infers it from the wallet entries linked to the invoice.)
  try { db.exec(`ALTER TABLE invoices ADD COLUMN payment_source TEXT DEFAULT NULL`); } catch (e) {}

  // Payment term shown on the invoice: 'cash' (نقدي) or 'credit' (آجل). Label only, no effect on balances.
  try { db.exec(`ALTER TABLE invoices ADD COLUMN payment_term TEXT DEFAULT NULL`); } catch (e) {}

  // ── Auto-Migrate Historical Snapshots ──
  try {
    const checkNeedsMigration = db.prepare('SELECT COUNT(*) as cnt FROM invoices WHERE (total_debt_snapshot = 0 OR total_debt_snapshot IS NULL) AND status != "مرتجع"').get();
    if (checkNeedsMigration && checkNeedsMigration.cnt > 0) {
      console.log('🔄 Detected missing historical debt snapshots. Running transparent database migration...');
      
      const customers = db.prepare('SELECT id, opening_balance FROM customers').all();
      const suppliers = db.prepare('SELECT id, opening_balance FROM suppliers').all();
      const balances = {};
      customers.forEach(c => balances[c.id] = c.opening_balance || 0);
      suppliers.forEach(s => balances[s.id] = s.opening_balance || 0);

      const invoices = db.prepare('SELECT id, type, date, entity_id, remaining, status, total_debt_snapshot FROM invoices WHERE status != "مرتجع"').all();
      const payments = db.prepare('SELECT id, date, entity_id, amount FROM payments').all();
      const timeline = [];
      
      invoices.forEach(inv => timeline.push({ event: 'invoice', date: new Date(inv.date).getTime(), ...inv }));
      payments.forEach(pay => timeline.push({ event: 'payment', date: new Date(pay.date).getTime(), ...pay }));
      timeline.sort((a, b) => a.date - b.date);

      let updatedCount = 0;
      const updateSnapshot = db.prepare('UPDATE invoices SET total_debt_snapshot = ? WHERE id = ?');

      db.transaction(() => {
        for (const item of timeline) {
          if (item.event === 'invoice') {
            balances[item.entity_id] = (balances[item.entity_id] || 0) + item.remaining;
            if (!item.total_debt_snapshot || item.total_debt_snapshot === 0) {
              updateSnapshot.run(balances[item.entity_id], item.id);
              updatedCount++;
            }
          } else if (item.event === 'payment') {
            balances[item.entity_id] = (balances[item.entity_id] || 0) - item.amount;
          }
        }
      })();
      console.log(`✅ Fixed historical snapshots for ${updatedCount} old invoices.`);
    }
  } catch (e) {
    console.error('Failed to run snapshot migration inside setup:', e.message);
  }

  console.log('✅ Database tables initialized');
}

module.exports = setupDatabase;
