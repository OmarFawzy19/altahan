// controllers/paymentsController.js
const db = require('../db/database');
const { v4: uuidv4 } = require('uuid');
const walletController = require('./walletController');

function toPayment(row) {
  return {
    id: row.id,
    date: row.date,
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityName: row.entity_name,
    amount: row.amount,
    invoiceId: row.invoice_id || undefined,
    note: row.note || undefined,
    paymentSource: row.payment_source || 'wallet',
  };
}

// GET /api/payments
exports.list = (req, res) => {
  try {
    const { sort, clientId, supplierId, from, to, period } = req.query;
    let query = 'SELECT * FROM payments WHERE 1=1';
    const params = [];

    if (clientId) {
      query += ' AND entity_id = ? AND entity_type = "customer"';
      params.push(clientId);
    } else if (supplierId) {
      query += ' AND entity_id = ? AND entity_type = "supplier"';
      params.push(supplierId);
    }

    // Date filtering
    let dateFrom = null;
    let dateTo = null;

    if (period) {
      const now = new Date();
      dateTo = now.toISOString();
      switch (period) {
        case 'last_month':
          dateFrom = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate()).toISOString();
          break;
        case 'last_3_months':
          dateFrom = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate()).toISOString();
          break;
        case 'last_6_months':
          dateFrom = new Date(now.getFullYear(), now.getMonth() - 6, now.getDate()).toISOString();
          break;
      }
    } else {
      if (from) dateFrom = from;
      if (to) dateTo = to;
    }

    if (dateFrom) {
      query += ' AND date >= ?';
      params.push(dateFrom);
    }
    if (dateTo) {
      query += ' AND date <= ?';
      params.push(dateTo);
    }

    if (sort === 'asc') {
      query += ' ORDER BY date ASC';
    } else {
      query += ' ORDER BY date DESC';
    }

    const rows = db.prepare(query).all(...params);
    res.json(rows.map(toPayment));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// POST /api/payments
exports.add = (req, res) => {
  try {
    const { date, entityType, entityId, entityName, amount, invoiceId, note, paymentSource } = req.body;
    if (!entityType || !entityId || !amount) {
      return res.status(400).json({ error: 'entityType, entityId and amount are required' });
    }

    const source = paymentSource || 'wallet';
    const id = uuidv4();

    const addPaymentTx = db.transaction(() => {
      db.prepare(`
        INSERT INTO payments (id, date, entity_type, entity_id, entity_name, amount, invoice_id, note, payment_source)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, date, entityType, entityId, entityName, amount, invoiceId || null, note || null, source);

      // Wallet Updates
      if (entityType === 'customer') {
        // Customer collection increases Main Wallet
        walletController.updateBalance(1, amount, 'in', 'collection', id, `تحصيل من ${entityName}`);
        // Decrease customer debt
        db.prepare('UPDATE customers SET balance = balance - ? WHERE id = ?').run(amount, entityId);
      } else if (entityType === 'supplier') {
        // Supplier payment: only affect wallet if source is 'wallet'
        if (source === 'wallet') {
          walletController.updateBalance(1, -amount, 'out', 'payment', id, `سداد إلى ${entityName}`);
        }
        // If source is 'external', wallet is NOT affected

        // Decrease supplier debt
        db.prepare('UPDATE suppliers SET balance = balance - ? WHERE id = ?').run(amount, entityId);
      }

      // Log action for Undo System
      db.prepare('INSERT INTO action_logs (id, action_type, reference_id) VALUES (?, ?, ?)').run(uuidv4(), 'payment', id);
    });

    addPaymentTx();

    const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
    res.status(201).json(toPayment(payment));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// DELETE /api/payments/:id
exports.remove = (req, res) => {
  try {
    const { id } = req.params;
    
    const removePaymentTx = db.transaction(() => {
      const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
      if (!payment) throw new Error('الدفعة غير موجودة');

      // 1. Reverse Wallet & Entity Balance
      if (payment.entity_type === 'customer') {
        // Customer payment reversed -> money leaves wallet, debt increases
        walletController.updateBalance(1, -payment.amount, 'out', 'reversal', id, `عكس تحصيل من ${payment.entity_name}`);
        db.prepare('UPDATE customers SET balance = balance + ? WHERE id = ?').run(payment.amount, payment.entity_id);
      } else if (payment.entity_type === 'supplier') {
        // Supplier payment reversed -> money returns to wallet, debt increases
        if (payment.payment_source === 'wallet') {
          walletController.updateBalance(1, payment.amount, 'in', 'reversal', id, `عكس سداد إلى ${payment.entity_name}`);
        }
        db.prepare('UPDATE suppliers SET balance = balance + ? WHERE id = ?').run(payment.amount, payment.entity_id);
      }

      // 2. Remove Payment Record
      db.prepare('DELETE FROM payments WHERE id = ?').run(id);

      // 3. Remove Action Log
      db.prepare('DELETE FROM action_logs WHERE reference_id = ?').run(id);
    });

    removePaymentTx();
    res.json({ success: true, message: 'تم حذف الدفعة بنجاح وعكس آثارها' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
