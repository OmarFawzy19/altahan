// controllers/personalAccountsController.js
const db = require('../db/database');
const { v4: uuidv4 } = require('uuid');
const walletController = require('./walletController');

// GET /api/personal-accounts
exports.list = (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM personal_accounts ORDER BY name ASC').all();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /api/personal-accounts/:id
exports.getById = (req, res) => {
  try {
    const person = db.prepare('SELECT * FROM personal_accounts WHERE id = ?').get(req.params.id);
    if (!person) return res.status(404).json({ error: 'الحساب غير موجود' });
    res.json(person);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// POST /api/personal-accounts
exports.add = (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: 'الاسم مطلوب' });

    const id = uuidv4();
    db.prepare('INSERT INTO personal_accounts (id, name, balance) VALUES (?, ?, 0)').run(id, name.trim());

    const person = db.prepare('SELECT * FROM personal_accounts WHERE id = ?').get(id);
    res.status(201).json(person);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// PUT /api/personal-accounts/:id
exports.update = (req, res) => {
  try {
    const { id } = req.params;
    const existing = db.prepare('SELECT * FROM personal_accounts WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'الحساب غير موجود' });

    const name = req.body.name ?? existing.name;
    db.prepare('UPDATE personal_accounts SET name = ? WHERE id = ?').run(name, id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// DELETE /api/personal-accounts/:id
exports.remove = (req, res) => {
  try {
    const info = db.prepare('DELETE FROM personal_accounts WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return res.status(404).json({ error: 'الحساب غير موجود' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// POST /api/personal-accounts/deposit
// Person deposits money into the system → wallet increases, person balance increases (company owes them)
exports.deposit = (req, res) => {
  try {
    const { personId, amount, note, date } = req.body;
    if (!personId || !amount || amount <= 0) {
      return res.status(400).json({ error: 'personId and positive amount are required' });
    }

    const person = db.prepare('SELECT * FROM personal_accounts WHERE id = ?').get(personId);
    if (!person) return res.status(404).json({ error: 'الحساب غير موجود' });

    const txId = uuidv4();
    const txDate = date || new Date().toISOString();

    const depositTx = db.transaction(() => {
      // 1. Increase person's balance (company owes them more)
      db.prepare('UPDATE personal_accounts SET balance = balance + ? WHERE id = ?').run(amount, personId);

      // 2. Increase Main Wallet
      walletController.updateBalance(1, amount, 'in', 'deposit', txId, `إيداع من ${person.name}`);

      // 3. Log personal transaction
      db.prepare(`
        INSERT INTO personal_transactions (id, person_id, type, amount, note, date)
        VALUES (?, ?, 'deposit', ?, ?, ?)
      `).run(txId, personId, amount, note || null, txDate);

      // Log action for Undo System
      db.prepare('INSERT INTO action_logs (id, action_type, reference_id) VALUES (?, ?, ?)').run(uuidv4(), 'personal_deposit', txId);
    });

    depositTx();

    const updated = db.prepare('SELECT * FROM personal_accounts WHERE id = ?').get(personId);
    res.status(201).json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

// POST /api/personal-accounts/withdraw
// Person takes money from the system → wallet decreases, person balance decreases
exports.withdraw = (req, res) => {
  try {
    const { personId, amount, note, date } = req.body;
    if (!personId || !amount || amount <= 0) {
      return res.status(400).json({ error: 'personId and positive amount are required' });
    }

    const person = db.prepare('SELECT * FROM personal_accounts WHERE id = ?').get(personId);
    if (!person) return res.status(404).json({ error: 'الحساب غير موجود' });

    const txId = uuidv4();
    const txDate = date || new Date().toISOString();

    const withdrawTx = db.transaction(() => {
      // 1. Decrease person's balance
      db.prepare('UPDATE personal_accounts SET balance = balance - ? WHERE id = ?').run(amount, personId);

      // 2. Decrease Main Wallet
      walletController.updateBalance(1, -amount, 'out', 'withdrawal', txId, `سحب بواسطة ${person.name}`);

      // 3. Log personal transaction
      db.prepare(`
        INSERT INTO personal_transactions (id, person_id, type, amount, note, date)
        VALUES (?, ?, 'withdrawal', ?, ?, ?)
      `).run(txId, personId, amount, note || null, txDate);

      // Log action for Undo System
      db.prepare('INSERT INTO action_logs (id, action_type, reference_id) VALUES (?, ?, ?)').run(uuidv4(), 'personal_withdraw', txId);
    });

    withdrawTx();

    const updated = db.prepare('SELECT * FROM personal_accounts WHERE id = ?').get(personId);
    res.status(201).json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};

// GET /api/personal-accounts/:id/statement
exports.getStatement = (req, res) => {
  try {
    const { id } = req.params;
    const { from, to, period } = req.query;

    const person = db.prepare('SELECT * FROM personal_accounts WHERE id = ?').get(id);
    if (!person) return res.status(404).json({ error: 'الحساب غير موجود' });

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

    let query = 'SELECT * FROM personal_transactions WHERE person_id = ?';
    const params = [id];

    if (dateFrom) {
      query += ' AND date >= ?';
      params.push(dateFrom);
    }
    if (dateTo) {
      query += ' AND date <= ?';
      params.push(dateTo);
    }

    query += ' ORDER BY date ASC, created_at ASC';
    const transactions = db.prepare(query).all(...params);

    // Running balance calculation
    let startBalance = 0;
    if (dateFrom) {
      const beforeSum = db.prepare(`
        SELECT 
          COALESCE(SUM(CASE WHEN type = 'deposit' THEN amount ELSE -amount END), 0) AS net
        FROM personal_transactions 
        WHERE person_id = ? AND date < ?
      `).get(id, dateFrom);
      startBalance = beforeSum.net;
    }

    let runningBalance = startBalance;
    const result = transactions.map(tx => {
      if (tx.type === 'deposit') {
        runningBalance += tx.amount;
      } else {
        runningBalance -= tx.amount;
      }

      return {
        id: tx.id,
        date: tx.date,
        type: tx.type,
        typeLabel: tx.type === 'deposit' ? 'إيداع' : 'سحب',
        amount: tx.amount,
        note: tx.note || '',
        runningBalance,
      };
    });

    res.json({
      person,
      startBalance,
      transactions: result,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
