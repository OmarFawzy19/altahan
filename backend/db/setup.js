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
      balance REAL DEFAULT 0
    );

    -- Suppliers
    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      address TEXT DEFAULT '',
      balance REAL DEFAULT 0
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

    -- Seed Main Wallet if missing
    INSERT OR IGNORE INTO wallets (id, name, balance, allow_negative, password) 
    VALUES (1, 'Main Wallet', 0, 0, '123456');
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
    try { db.exec(`UPDATE expenses SET created_at = date WHERE created_at IS NULL AND date IS NOT NULL`); } catch(e2) {}
  } catch (e) {
    // Column already exists — ignore
  }

  // Add subtotal and discount columns to invoices if they don't exist
  try {
    db.exec(`ALTER TABLE invoices ADD COLUMN subtotal REAL DEFAULT NULL`);
    db.exec(`ALTER TABLE invoices ADD COLUMN discount REAL DEFAULT 0`);
    // For existing invoices, set subtotal = total
    db.exec(`UPDATE invoices SET subtotal = total WHERE subtotal IS NULL`);
  } catch (e) {
    // Column already exists — ignore
  }

  console.log('✅ Database tables initialized');
}

module.exports = setupDatabase;
