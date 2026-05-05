// controllers/quotationsController.js
// ⚠️ ISOLATED — Does NOT affect inventory, wallet, or profit.
const db = require('../db/database');
const { v4: uuidv4 } = require('uuid');

// GET /api/quotations
exports.list = (req, res) => {
  try {
    const quotations = db.prepare(
      'SELECT * FROM quotations ORDER BY date DESC, number DESC'
    ).all();

    const result = quotations.map(q => {
      const items = db.prepare(
        'SELECT * FROM quotation_items WHERE quotation_id = ?'
      ).all(q.id);
      return { ...q, items };
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// POST /api/quotations
exports.add = (req, res) => {
  try {
    const { customer_name = '', items = [], note = '', subtotal, discount } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'يجب إضافة منتج واحد على الأقل' });
    }

    // Calculate next number
    const row = db.prepare('SELECT MAX(number) as maxNum FROM quotations').get();
    const number = (row?.maxNum ?? 0) + 1;

    const id = uuidv4();
    const date = new Date().toISOString().slice(0, 10);

    // Calculate total locally from items — no side effects
    const computedSubtotal = items.reduce((sum, item) => {
      return sum + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0);
    }, 0);
    
    const finalSubtotal = subtotal ?? computedSubtotal;
    const finalDiscount = discount ?? 0;
    const total = finalSubtotal - finalDiscount;

    const insertQuotation = db.prepare(
      'INSERT INTO quotations (id, number, date, customer_name, total, subtotal, discount, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const insertItem = db.prepare(
      'INSERT INTO quotation_items (id, quotation_id, product_name, quantity, unit_price, total) VALUES (?, ?, ?, ?, ?, ?)'
    );

    const tx = db.transaction(() => {
      insertQuotation.run(id, number, date, customer_name, total, finalSubtotal, finalDiscount, note);
      for (const item of items) {
        const qty = Number(item.quantity) || 0;
        const price = Number(item.unit_price) || 0;
        insertItem.run(uuidv4(), id, item.product_name, qty, price, qty * price);
      }
    });
    tx();

    const quotation = db.prepare('SELECT * FROM quotations WHERE id = ?').get(id);
    const savedItems = db.prepare('SELECT * FROM quotation_items WHERE quotation_id = ?').all(id);
    res.status(201).json({ ...quotation, items: savedItems });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// DELETE /api/quotations/:id
exports.remove = (req, res) => {
  try {
    const info = db.prepare('DELETE FROM quotations WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return res.status(404).json({ error: 'Quotation not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
