// controllers/walletController.js
const db = require('../db/database');
const { v4: uuidv4 } = require('uuid');

/**
 * Internal atomic helper to update the Main Wallet balance and log the transaction.
 * Must be called inside an existing database transaction when used by other controllers.
 * 
 * @param {number} walletId - Always 1 (Main Wallet)
 * @param {number} amount - Positive for incoming, negative for outgoing
 * @param {string} type - 'in' or 'out'
 * @param {string} source - 'sale', 'purchase', 'payment', 'collection', 'deposit', 'withdrawal'
 * @param {string} referenceId - ID of the related object
 * @param {string} description - Human-readable description of the transaction
 * @throws Error if insufficient funds
 */
exports.updateBalance = (walletId, amount, type, source, referenceId, description = '') => {
  const wallet = db.prepare('SELECT allow_negative FROM wallets WHERE id = ?').get(walletId);
  if (!wallet) throw new Error('Wallet not found');

  const sumRow = db.prepare(`SELECT COALESCE(SUM(CASE WHEN type = 'in' THEN amount ELSE -amount END), 0) as total FROM wallet_transactions WHERE wallet_id = ?`).get(walletId);
  const currentBalance = sumRow.total;
  const newBalance = currentBalance + amount;

  // Rule: Main Wallet must never go below zero
  if (wallet.allow_negative === 0 && newBalance < 0) {
    throw new Error('رصيد المحفظة غير كافي');
  }

  // Update balance
  db.prepare('UPDATE wallets SET balance = ? WHERE id = ?').run(newBalance, walletId);

  // Log transaction
  db.prepare(`
    INSERT INTO wallet_transactions (id, wallet_id, type, amount, source, description, reference_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(uuidv4(), walletId, type, Math.abs(amount), source, description, referenceId || null);

  return newBalance;
};

// GET /api/wallet — returns Main Wallet info
exports.list = (req, res) => {
  try {
    const sumRow = db.prepare(`SELECT COALESCE(SUM(CASE WHEN type = 'in' THEN amount ELSE -amount END), 0) as total FROM wallet_transactions WHERE wallet_id = 1`).get();
    const trueBalance = sumRow.total;

    // Cache the true balance back to the wallets table
    db.prepare('UPDATE wallets SET balance = ? WHERE id = 1').run(trueBalance);

    const wallet = db.prepare('SELECT id, name, balance FROM wallets WHERE id = 1').get();
    res.json(wallet || { id: 1, name: 'Main Wallet', balance: trueBalance });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// POST /api/wallet/adjust — set the wallet to the real cash on hand.
// Records the difference as an 'adjustment' transaction so the statement stays
// consistent. Does not touch profit, customers, suppliers or inventory.
exports.adjust = (req, res) => {
  try {
    const { newBalance, note, password } = req.body || {};
    const wallet = db.prepare('SELECT password FROM wallets WHERE id = 1').get();
    if (!wallet) return res.status(404).json({ error: 'Wallet not found' });
    if (String(password ?? '') !== String(wallet.password ?? '123456')) {
      return res.status(403).json({ error: 'كلمة السر غير صحيحة' });
    }

    const target = Number(newBalance);
    if (newBalance === '' || newBalance == null || !Number.isFinite(target) || target < 0) {
      return res.status(400).json({ error: 'اكتب رصيد صحيح (صفر أو أكثر)' });
    }

    const current = db.prepare(`SELECT COALESCE(SUM(CASE WHEN type = 'in' THEN amount ELSE -amount END), 0) AS total FROM wallet_transactions WHERE wallet_id = 1`).get().total;
    const diff = Math.round((target - current) * 100) / 100;
    if (diff === 0) return res.status(400).json({ error: 'الرصيد الجديد هو نفس الرصيد الحالي' });

    const description = note && String(note).trim() ? `تسوية رصيد: ${String(note).trim()}` : 'تسوية رصيد';
    db.transaction(() => {
      exports.updateBalance(1, diff, diff > 0 ? 'in' : 'out', 'adjustment', null, description);
    })();

    res.json({ success: true, balance: target, difference: diff });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /api/wallet/statement — full wallet statement with running balance
exports.getStatement = (req, res) => {
  try {
    const { from, to, period } = req.query;

    let dateFrom = null;
    let dateTo = null;

    // Handle period presets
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

    // Get all transactions for wallet 1, ordered by date ascending
    let query = 'SELECT * FROM wallet_transactions WHERE wallet_id = 1';
    const params = [];

    if (dateFrom) {
      query += ' AND created_at >= ?';
      params.push(dateFrom);
    }
    if (dateTo) {
      query += ' AND created_at <= ?';
      params.push(dateTo);
    }

    query += ' ORDER BY created_at ASC';
    const transactions = db.prepare(query).all(...params);

    // Calculate running balance
    // We need the balance BEFORE the filtered window to start the running balance correctly
    let startBalance = 0;
    if (dateFrom) {
      const beforeSum = db.prepare(`
        SELECT 
          COALESCE(SUM(CASE WHEN type = 'in' THEN amount ELSE -amount END), 0) AS net
        FROM wallet_transactions 
        WHERE wallet_id = 1 AND created_at < ?
      `).get(dateFrom);
      startBalance = beforeSum.net;
    }

    let runningBalance = startBalance;
    const result = transactions.map(tx => {
      const txAmount = tx.type === 'in' ? tx.amount : -tx.amount;
      runningBalance += txAmount;

      // Generate human-readable type label
      let typeLabel = '';
      switch (tx.source) {
        case 'sale':       typeLabel = 'فاتورة بيع'; break;
        case 'purchase':   typeLabel = 'فاتورة شراء'; break;
        case 'payment':    typeLabel = 'سداد مورد'; break;
        case 'collection': typeLabel = 'تحصيل عميل'; break;
        case 'deposit':    typeLabel = 'إيداع شخصي'; break;
        case 'withdrawal': typeLabel = 'سحب شخصي'; break;
        case 'expense':    typeLabel = 'مصروف'; break;
        case 'transfer':   typeLabel = 'تحويل'; break;
        case 'adjustment': typeLabel = 'تسوية رصيد'; break;
        case 'invoice_edit': typeLabel = 'تعديل فاتورة'; break;
        default:           typeLabel = tx.source; break;
      }

      return {
        id: tx.id,
        date: tx.created_at,
        type: tx.type,
        source: tx.source,
        typeLabel,
        description: tx.description || '',
        amount: tx.amount,
        direction: tx.type === 'in' ? '+' : '-',
        runningBalance,
      };
    });

    // Current wallet balance
    const wallet = db.prepare('SELECT balance FROM wallets WHERE id = 1').get();

    res.json({
      balance: wallet?.balance || 0,
      startBalance,
      transactions: result,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /api/wallet/transactions (legacy, simplified)
exports.getTransactions = (req, res) => {
  try {
    const rows = db.prepare(
      'SELECT * FROM wallet_transactions WHERE wallet_id = 1 ORDER BY created_at DESC LIMIT 100'
    ).all();
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
