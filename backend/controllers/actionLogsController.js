const db = require('../db/database');
const walletController = require('./walletController');
const { v4: uuidv4 } = require('uuid');

// GET /api/action-logs/last
exports.getLast = (req, res) => {
  try {
    const rawIds = db.prepare('SELECT id, action_type, reference_id, details_json, created_at, is_reversed FROM action_logs WHERE is_reversed = 0 ORDER BY created_at DESC LIMIT 1').get();
    
    if (!rawIds) {
      return res.status(200).json({ hasAction: false });
    }
    
    // Parse JSON details if any
    let details = {};
    if (rawIds.details_json) {
      try { details = JSON.parse(rawIds.details_json); } catch(e){}
    }
    
    res.status(200).json({ hasAction: true, ...rawIds, details });
  } catch(err) {
    res.status(500).json({ error: err.message });
  }
};

// POST /api/action-logs/undo
exports.undo = (req, res) => {
  try {
    const lastAction = db.prepare('SELECT * FROM action_logs WHERE is_reversed = 0 ORDER BY created_at DESC LIMIT 1').get();
    
    if (!lastAction) {
      return res.status(400).json({ error: 'لا يوجد عمليات للتراجع عنها.' });
    }

    const { id: logId, action_type, reference_id, details_json } = lastAction;
    let details = {};
    if (details_json) { try { details = JSON.parse(details_json); } catch(e){} }

    const tx = db.transaction(() => {
      if (action_type === 'sale') {
        const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(reference_id);
        if (invoice && invoice.status !== 'مرتجع') {
          // 1. Mark invoice as returned
          db.prepare('UPDATE invoices SET status = ? WHERE id = ?').run('مرتجع', reference_id);
          
          // 2. Restore stock
          const items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(reference_id);
          for (const item of items) {
            db.prepare('UPDATE inventory SET quantity = quantity + ? WHERE id = ?').run(item.quantity, item.product_id);
          }
          
          // 3. Reverse customer balance (reduce it by the remaining amount that was added)
          if (invoice.remaining > 0) {
             db.prepare('UPDATE customers SET balance = balance - ? WHERE id = ?').run(invoice.remaining, invoice.entity_id);
          }

          // 4. Refund wallet if paid
          if (invoice.paid > 0) {
            walletController.updateBalance(1, -invoice.paid, 'out', 'undo_sale', reference_id, `تراجع عن فاتورة بيع رقم ${invoice.number}`);
          }
        }
      } 
      else if (action_type === 'purchase') {
        const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(reference_id);
        if (invoice && invoice.status !== 'مرتجع') {
          // 1. Mark as returned
          db.prepare('UPDATE invoices SET status = ? WHERE id = ?').run('مرتجع', reference_id);
          
          // Note: Purchase invoices don't link to inventory currently (they use supplier_products).
          // So no stock to reverse.

          // 2. Reverse supplier balance (reduce it by the remaining amount)
          if (invoice.remaining > 0) {
             db.prepare('UPDATE suppliers SET balance = balance - ? WHERE id = ?').run(invoice.remaining, invoice.entity_id);
          }

          // 3. Refund wallet
          if (invoice.paid > 0 && invoice.payment_source === 'wallet') {
             walletController.updateBalance(1, invoice.paid, 'in', 'undo_purchase', reference_id, `تراجع عن فاتورة شراء رقم ${invoice.number}`);
          }
        }
      }
      else if (action_type === 'expense') {
        const expense = db.prepare('SELECT * FROM expenses WHERE id = ?').get(reference_id);
        if (expense) {
          // Insert negative correcting expense
          const newId = uuidv4();
          db.prepare('INSERT INTO expenses (id, category, amount, note) VALUES (?, ?, ?, ?)').run(
            newId, expense.category, -expense.amount, `إلغاء: ${expense.note || ''}`
          );
          // Refund wallet
          walletController.updateBalance(1, expense.amount, 'in', 'undo_expense', newId, `تراجع عن مصروف: ${expense.category}`);
        }
      }
      else if (action_type === 'payment') {
        const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(reference_id);
        if (payment) {
          // Insert negative payment
          const newId = uuidv4();
          db.prepare('INSERT INTO payments (id, date, entity_type, entity_id, entity_name, amount, payment_source, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
            newId, new Date().toISOString(), payment.entity_type, payment.entity_id, payment.entity_name, -payment.amount, payment.payment_source, `إلغاء دفعة`
          );
          
          // Reverse Entity Balance and Wallet
          if (payment.entity_type === 'customer') {
            db.prepare('UPDATE customers SET balance = balance + ? WHERE id = ?').run(payment.amount, payment.entity_id);
            walletController.updateBalance(1, -payment.amount, 'out', 'undo_collection', newId, `تراجع عن تحصيل من ${payment.entity_name}`);
          } else {
            db.prepare('UPDATE suppliers SET balance = balance + ? WHERE id = ?').run(payment.amount, payment.entity_id);
            if (payment.payment_source === 'wallet') {
               walletController.updateBalance(1, payment.amount, 'in', 'undo_payment', newId, `تراجع عن سداد للمورد ${payment.entity_name}`);
            }
          }
        }
      }
      else if (action_type === 'personal_deposit') {
         // It was a deposit. So remove it by creating a withdrawal log and adjusting balances.
         const txRef = db.prepare('SELECT * FROM personal_transactions WHERE id = ?').get(reference_id);
         if (txRef) {
            const newId = uuidv4();
            db.prepare('INSERT INTO personal_transactions (id, person_id, type, amount, note, date) VALUES (?, ?, ?, ?, ?, ?)').run(
              newId, txRef.person_id, 'withdrawal', txRef.amount, 'إلغاء إيداع', new Date().toISOString()
            );
            db.prepare('UPDATE personal_accounts SET balance = balance - ? WHERE id = ?').run(txRef.amount, txRef.person_id);
            walletController.updateBalance(1, -txRef.amount, 'out', 'undo_deposit', newId, `تراجع عن إيداع حساب شخصي`);
         }
      }
      else if (action_type === 'personal_withdraw') {
         const txRef = db.prepare('SELECT * FROM personal_transactions WHERE id = ?').get(reference_id);
         if (txRef) {
            const newId = uuidv4();
            db.prepare('INSERT INTO personal_transactions (id, person_id, type, amount, note, date) VALUES (?, ?, ?, ?, ?, ?)').run(
              newId, txRef.person_id, 'deposit', txRef.amount, 'إلغاء سحب', new Date().toISOString()
            );
            db.prepare('UPDATE personal_accounts SET balance = balance + ? WHERE id = ?').run(txRef.amount, txRef.person_id);
            walletController.updateBalance(1, txRef.amount, 'in', 'undo_withdraw', newId, `تراجع عن سحب حساب شخصي`);
         }
      }

      // Mark the log as reversed
      db.prepare('UPDATE action_logs SET is_reversed = 1 WHERE id = ?').run(logId);
    });

    tx();
    res.json({ success: true, message: 'تم التراجع عن العملية بنجاح.' });

  } catch(err) {
    res.status(500).json({ error: err.message });
  }
};
