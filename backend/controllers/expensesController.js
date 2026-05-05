// controllers/expensesController.js
const db = require('../db/database');
const { v4: uuidv4 } = require('uuid');
const walletController = require('./walletController');

// GET /api/expenses
exports.list = (req, res) => {
  try {
    const { from, to, period, category } = req.query;
    let query = 'SELECT * FROM expenses WHERE 1=1';
    const params = [];

    // Date filtering on created_at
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
      query += ' AND created_at >= ?';
      params.push(dateFrom);
    }
    if (dateTo) {
      query += ' AND created_at <= ?';
      params.push(dateTo);
    }
    if (category && category !== 'all') {
      query += ' AND category = ?';
      params.push(category);
    }

    query += ' ORDER BY created_at DESC';
    const rows = db.prepare(query).all(...params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /api/expenses/report — grouped by category
exports.report = (req, res) => {
  try {
    const { from, to, period, category } = req.query;
    let whereClause = '';
    const params = [];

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
      whereClause += ' AND created_at >= ?';
      params.push(dateFrom);
    }
    if (dateTo) {
      whereClause += ' AND created_at <= ?';
      params.push(dateTo);
    }
    if (category && category !== 'all') {
      whereClause += ' AND category = ?';
      params.push(category);
    }

    // Category breakdown
    const categories = db.prepare(`
      SELECT category, COUNT(*) as count, SUM(amount) as total
      FROM expenses
      WHERE 1=1 ${whereClause}
      GROUP BY category
      ORDER BY total DESC
    `).all(...params);

    // Grand total
    const grandTotal = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) as total
      FROM expenses
      WHERE 1=1 ${whereClause}
    `).get(...params);

    res.json({
      categories,
      grandTotal: grandTotal.total,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// POST /api/expenses
exports.add = (req, res) => {
  try {
    const { category, amount, note } = req.body;
    if (!category || !amount || amount <= 0) {
      return res.status(400).json({ error: 'التصنيف والمبلغ مطلوبان' });
    }

    const id = uuidv4();

    const now = new Date().toISOString();

    const addExpenseTx = db.transaction(() => {
      // Record expense with explicit created_at
      const columns = db.prepare("PRAGMA table_info(expenses)").all();
      const hasDateColumn = columns.some(c => c.name === 'date');

      if (hasDateColumn) {
        db.prepare(
          'INSERT INTO expenses (id, category, amount, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(id, category, amount, note || null, now, now);
      } else {
        db.prepare(
          'INSERT INTO expenses (id, category, amount, note, created_at) VALUES (?, ?, ?, ?, ?)'
        ).run(id, category, amount, note || null, now);
      }

      // Deduct from Main Wallet
      walletController.updateBalance(1, -amount, 'out', 'expense', id, `مصروف: ${category}`);

      // Log action for Undo System
      db.prepare('INSERT INTO action_logs (id, action_type, reference_id) VALUES (?, ?, ?)').run(uuidv4(), 'expense', id);
    });

    addExpenseTx();

    const expense = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
    res.status(201).json(expense);
  } catch (err) {
    // This will catch "Insufficient funds" from walletController
    res.status(400).json({ error: err.message });
  }
};

// DELETE /api/expenses/:id
exports.remove = (req, res) => {
  try {
    const expense = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id);
    if (!expense) return res.status(404).json({ error: 'المصروف غير موجود' });

    db.transaction(() => {
      // Reverse wallet: return the money that was deducted
      walletController.updateBalance(1, expense.amount, 'in', 'expense', expense.id, `عكس مصروف: ${expense.category}`);
      // Remove action log if exists
      db.prepare('DELETE FROM action_logs WHERE reference_id = ?').run(expense.id);
      // Delete the expense
      db.prepare('DELETE FROM expenses WHERE id = ?').run(expense.id);
    })();

    res.json({ success: true, message: 'تم حذف المصروف وإعادة المبلغ للمحفظة' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
