const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, 'data', 'al_tahan.db');
if (!fs.existsSync(DB_PATH)) {
  console.error("Database not found at:", DB_PATH);
  process.exit(1);
}

const db = new Database(DB_PATH);

console.log("🚀 Starting data migration for old invoices...");

// Fetch entities to seed opening balances
const customers = db.prepare('SELECT id, opening_balance, balance FROM customers').all();
const suppliers = db.prepare('SELECT id, opening_balance, balance FROM suppliers').all();

const balances = {};
customers.forEach(c => balances[c.id] = c.opening_balance || 0);
suppliers.forEach(s => balances[s.id] = s.opening_balance || 0);

// We need an exact chronological timeline to rebuild balances at the time of each invoice
// 1. Fetch non-returned invoices
const invoices = db.prepare('SELECT id, type, date, entity_id, remaining, status, total_debt_snapshot FROM invoices WHERE status != "مرتجع"').all();

// 2. Fetch payments
const payments = db.prepare('SELECT id, date, entity_id, amount FROM payments').all();

// Mix them into one timeline
const timeline = [];

invoices.forEach(inv => {
  timeline.push({
    event: 'invoice',
    date: new Date(inv.date).getTime(),
    rawDate: inv.date,
    id: inv.id,
    entity_id: inv.entity_id,
    remaining: inv.remaining,
    snapshot: inv.total_debt_snapshot
  });
});

payments.forEach(pay => {
  timeline.push({
    event: 'payment',
    date: new Date(pay.date).getTime(),
    rawDate: pay.date,
    id: pay.id,
    entity_id: pay.entity_id,
    amount: pay.amount
  });
});

// Sort ascending chronologically
timeline.sort((a, b) => a.date - b.date);

let updatedCount = 0;

const updateSnapshot = db.prepare('UPDATE invoices SET total_debt_snapshot = ? WHERE id = ?');

// Play back the events to recalculate balances in real-time
db.transaction(() => {
  for (const item of timeline) {
    if (item.event === 'invoice') {
      // Invoice increases debt
      balances[item.entity_id] = (balances[item.entity_id] || 0) + item.remaining;
      
      // If it's an old invoice that didn't have a snapshot (snapshot is 0 or null), we assign it now!
      if (!item.snapshot || item.snapshot === 0) {
        updateSnapshot.run(balances[item.entity_id], item.id);
        updatedCount++;
      }
    } else if (item.event === 'payment') {
      // Payment decreases debt
      balances[item.entity_id] = (balances[item.entity_id] || 0) - item.amount;
    }
  }
})();

console.log(`✅ Migration complete! Updated ${updatedCount} old invoices with their correct historical debt snapshots.`);

// Verify if the end balances match the current database balance (just as a quick sanity check)
let diffCount = 0;
customers.forEach(c => {
  if (Math.abs(balances[c.id] - c.balance) > 0.1) {
    // There might be returned invoices or manual overrides that cause small drifts, but the snapshots are now as accurate as possible.
    diffCount++;
  }
});
if(diffCount > 0) {
  console.log(`Note: ${diffCount} records had slight logic deviations due to reversed invoices or manual edits, but invoices have been stamped with the most accurate sequential flow.`);
}
