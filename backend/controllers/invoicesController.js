// controllers/invoicesController.js
const db = require('../db/database');
const { v4: uuidv4 } = require('uuid');

// Helper: attach items[] to an invoice row
function withItems(invoice) {
  const items = db
    .prepare('SELECT * FROM invoice_items WHERE invoice_id = ?')
    .all(invoice.id)
    .map(r => ({
      productId:   r.product_id,
      productName: r.product_name,
      quantity:    r.quantity,
      unitPrice:   r.unit_price,
      total:       r.total,
    }));
  return {
    id:         invoice.id,
    number:     invoice.number,
    type:       invoice.type,
    date:       invoice.date,
    entityId:   invoice.entity_id,
    entityName: invoice.entity_name,
    total:      invoice.total,
    subtotal:   invoice.subtotal,
    discount:   invoice.discount,
    paid:       invoice.paid,
    remaining:  invoice.remaining,
    status:     invoice.status,
    items,
  };
}

// GET /api/invoices
exports.list = (req, res) => {
  try {
    const { from, to, period } = req.query;
    let query = 'SELECT * FROM invoices WHERE 1=1';
    const params = [];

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

    query += ' ORDER BY date DESC';
    const rows = db.prepare(query).all(...params);
    res.json(rows.map(withItems));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /api/invoices/next-number/:type
exports.getNextNumber = (req, res) => {
  try {
    const { type } = req.params;
    if (!['purchase', 'sale'].includes(type)) {
      return res.status(400).json({ error: 'type must be purchase or sale' });
    }
    const row = db
      .prepare('SELECT COUNT(*) AS count FROM invoices WHERE type = ?')
      .get(type);
    res.json({ number: (row.count || 0) + 1 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// POST /api/invoices
exports.add = (req, res) => {
  try {
    const {
      number, type, date, entityId, entityName,
      items = [], total, subtotal, discount, paid, remaining, status,
      paymentSource
    } = req.body;

    // ── Basic validation ──
    if (!type || !entityId || !items.length) {
      return res.status(400).json({ error: 'type, entityId and items are required' });
    }

    // ── Validate every item has required fields ──
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.unitPrice == null && item.unit_price == null) {
        return res.status(400).json({
          error: `سعر الوحدة مطلوب لجميع المنتجات (المنتج: ${item.productName || i + 1})`,
        });
      }
      if (!item.quantity || item.quantity <= 0) {
        return res.status(400).json({
          error: `الكمية يجب أن تكون أكبر من صفر (المنتج: ${item.productName || i + 1})`,
        });
      }
    }

    // ── Validate paid amount ──
    if (paid != null && paid > total) {
      return res.status(400).json({ error: 'المبلغ المدفوع لا يمكن أن يتجاوز الإجمالي' });
    }

    const id = uuidv4();

    const insertInvoice = db.prepare(`
      INSERT INTO invoices (id, number, type, date, entity_id, entity_name, total, subtotal, discount, paid, remaining, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertItem = db.prepare(`
      INSERT INTO invoice_items (id, invoice_id, product_id, product_name, quantity, unit_price, total)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const addInvoiceTx = db.transaction(() => {
      insertInvoice.run(id, number, type, date, entityId, entityName, total, subtotal || total, discount || 0, paid, remaining, status);
      for (const item of items) {
        // Accept both camelCase (frontend) and snake_case (fallback)
        const unitPrice = item.unitPrice ?? item.unit_price;
        insertItem.run(
          uuidv4(), id,
          item.productId, item.productName,
          item.quantity, unitPrice, item.total
        );
      }

      // Wallet Updates — Single Main Wallet only
      const walletController = require('./walletController');
      if (type === 'sale' && paid > 0) {
        // Sale: cash received goes into Main Wallet
        walletController.updateBalance(1, paid, 'in', 'sale', id, `فاتورة بيع #${number} - ${entityName}`);
      } else if (type === 'purchase' && paid > 0) {
        const source = paymentSource || 'wallet';
        if (source === 'wallet') {
          // Purchase: upfront payment deducted from Main Wallet
          walletController.updateBalance(1, -paid, 'out', 'purchase', id, `فاتورة شراء #${number} - ${entityName}`);
        }
      }
    });
    addInvoiceTx();

    const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
    res.status(201).json(withItems(invoice));
  } catch (err) {
    console.error('Invoice creation error:', err.message);
    res.status(500).json({ error: err.message });
  }
};

// GET /api/invoices/:id/details
// Returns invoice with items + totalDebt for the entity
exports.getDetails = (req, res) => {
  try {
    const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });

    const invoiceType = invoice.type === 'sale' ? 'sale' : 'purchase';

    // Sum all remaining amounts for this entity across all invoices of the same type
    const debtRow = db.prepare(
      'SELECT COALESCE(SUM(remaining), 0) AS totalDebt FROM invoices WHERE entity_id = ? AND type = ?'
    ).get(invoice.entity_id, invoiceType);

    res.json({
      ...withItems(invoice),
      totalDebt: debtRow.totalDebt || 0,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// DELETE /api/invoices/:id
exports.remove = (req, res) => {
  try {
    const info = db.prepare('DELETE FROM invoices WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return res.status(404).json({ error: 'Invoice not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
