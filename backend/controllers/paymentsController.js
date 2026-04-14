// controllers/paymentsController.js
const db = require('../db/database');
const { v4: uuidv4 } = require('uuid');

function toPayment(row) {
  return {
    id:            row.id,
    date:          row.date,
    entityType:    row.entity_type,
    entityId:      row.entity_id,
    entityName:    row.entity_name,
    amount:        row.amount,
    invoiceId:     row.invoice_id || undefined,
    note:          row.note || undefined,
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
      const walletController = require('./walletController');
      if (entityType === 'customer') {
        // Customer collection increases Main Wallet
        walletController.updateBalance(1, amount, 'in', 'collection', id, `تحصيل من ${entityName}`);
      } else if (entityType === 'supplier') {
        // Supplier payment: only affect wallet if source is 'wallet'
        if (source === 'wallet') {
          walletController.updateBalance(1, -amount, 'out', 'payment', id, `سداد إلى ${entityName}`);
        }
        // If source is 'external', wallet is NOT affected
        // Supplier debt reduction is handled by the frontend updating supplier.balance
      }
    });

    addPaymentTx();

    const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
    res.status(201).json(toPayment(payment));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
