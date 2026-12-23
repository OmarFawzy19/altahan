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
    id:                 invoice.id,
    number:             invoice.number,
    type:               invoice.type,
    date:               invoice.date,
    entityId:           invoice.entity_id,
    entityName:         invoice.entity_name,
    total:              invoice.total,
    subtotal:           invoice.subtotal,
    discount:           invoice.discount,
    paid:               invoice.paid,
    paidFromCredit:     invoice.paid_from_credit || 0,
    remaining:          invoice.remaining,
    status:             invoice.status,
    originalInvoiceId:  invoice.original_invoice_id || null,
    paymentTerm:        invoice.payment_term || null,
    paymentSource:      invoice.payment_source || undefined,
    items,
  };
}

// GET /api/invoices
exports.list = (req, res) => {
  try {
    const { from, to, period, entityId } = req.query;
    let query = 'SELECT * FROM invoices WHERE 1=1';
    const params = [];

    // Filter by entity (customer or supplier)
    if (entityId) {
      query += ' AND entity_id = ?';
      params.push(entityId);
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
      paymentSource, paidFromCredit, originalInvoiceId, paymentTerm,
    } = req.body;

    const isReturn = status === 'مرتجع';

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

    // ── Validate paid amount (skip for returns) ──
    if (!isReturn && paid != null && paid > total) {
      return res.status(400).json({ error: 'المبلغ المدفوع لا يمكن أن يتجاوز الإجمالي' });
    }

    const id = uuidv4();
    // paidCash = actual cash that goes into/out of the wallet
    // paidFromCredit = amount deducted from entity's advance balance (no wallet effect)
    const creditUsed = Number(paidFromCredit) || 0;
    const paidCash = (Number(paid) || 0) - creditUsed;

    const insertInvoice = db.prepare(`
      INSERT INTO invoices (id, number, type, date, entity_id, entity_name, total, subtotal, discount, paid, remaining, status, original_invoice_id, paid_from_credit, payment_term, payment_source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertItem = db.prepare(`
      INSERT INTO invoice_items (id, invoice_id, product_id, product_name, quantity, unit_price, total)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const addInvoiceTx = db.transaction(() => {
      insertInvoice.run(id, number, type, date, entityId, entityName, total, subtotal || total, discount || 0, paid, remaining, status, originalInvoiceId || null, creditUsed,
        paymentTerm === 'credit' || paymentTerm === 'cash' ? paymentTerm : null,
        type === 'purchase' && !isReturn ? (paymentSource === 'external' ? 'external' : 'wallet') : null);
      for (const item of items) {
        const unitPrice = item.unitPrice ?? item.unit_price;
        insertItem.run(
          uuidv4(), id,
          item.productId, item.productName,
          item.quantity, unitPrice, item.total
        );
      }

      const walletController = require('./walletController');

      if (isReturn) {
        // ════════════════════════════════════════════════════
        //  RETURN LOGIC
        // ════════════════════════════════════════════════════
        if (type === 'sale') {
          // Sale Return: refund cash from wallet if paid > 0
          if (paidCash > 0) {
            walletController.updateBalance(1, -paidCash, 'out', 'sale_return', id, `مرتجع بيع #${number} - ${entityName}`);
          }
          // Decrease customer debt ONLY by the remaining amount (Total - Refunded Cash)
          const remainingToCredit = total - Math.max(0, paidCash);
          db.prepare('UPDATE customers SET balance = balance - ? WHERE id = ?').run(remainingToCredit, entityId);
          
          // Return items to inventory (quantity only)
          const addBack = db.prepare('UPDATE inventory SET quantity = quantity + ? WHERE id = ?');
          for (const item of items) {
            addBack.run(item.quantity, item.productId);
          }
        } else if (type === 'purchase') {
          // Purchase Return: if supplier refunded cash, deposit to wallet
          if (paidCash > 0) {
            walletController.updateBalance(1, paidCash, 'in', 'purchase_return', id, `مرتجع شراء #${number} - ${entityName}`);
          }
          // Decrease supplier debt ONLY by the remaining amount (Total - Refunded Cash)
          const remainingToDebit = total - Math.max(0, paidCash);
          db.prepare('UPDATE suppliers SET balance = balance - ? WHERE id = ?').run(remainingToDebit, entityId);
          
          // Note: Inventory is NOT updated here because purchases intentionally use supplier_products and do not link to the inventory table.
        }
      } else {
        // ════════════════════════════════════════════════════
        //  NORMAL INVOICE LOGIC
        // ════════════════════════════════════════════════════
        // Wallet: only paidCash affects the wallet (credit usage does not)
        if (type === 'sale' && paidCash > 0) {
          walletController.updateBalance(1, paidCash, 'in', 'sale', id, `فاتورة بيع #${number} - ${entityName}`);
        } else if (type === 'purchase' && paidCash > 0) {
          const source = paymentSource || 'wallet';
          if (source === 'wallet') {
            walletController.updateBalance(1, -paidCash, 'out', 'purchase', id, `فاتورة شراء #${number} - ${entityName}`);
          }
        }

        if (type === 'sale') {
          // remaining = total - paid (paid includes credit + cash)
          const remainingToPay = total - (Number(paid) || 0);
          if (remainingToPay > 0) {
            db.prepare('UPDATE customers SET balance = balance + ? WHERE id = ?').run(remainingToPay, entityId);
          }
          // Credit used: cancel the negative advance balance by adding back the used credit
          // e.g. balance was -10000 from advance, using 10000 credit → balance += 10000 → balance = 0
          if (creditUsed > 0) {
            db.prepare('UPDATE customers SET balance = balance + ? WHERE id = ?').run(creditUsed, entityId);
          }
          // Deduct inventory
          const deduct = db.prepare('UPDATE inventory SET quantity = MAX(0, quantity - ?) WHERE id = ?');
          for (const item of items) {
            deduct.run(item.quantity, item.productId);
          }
        } else if (type === 'purchase') {
          const remainingToPay = total - (Number(paid) || 0);
          if (remainingToPay > 0) {
            db.prepare('UPDATE suppliers SET balance = balance + ? WHERE id = ?').run(remainingToPay, entityId);
          }
          // Credit used: cancel the negative advance balance
          if (creditUsed > 0) {
            db.prepare('UPDATE suppliers SET balance = balance + ? WHERE id = ?').run(creditUsed, entityId);
          }
        }
      }

      // Debt snapshot
      let currentDebtSnapshot = 0;
      if (type === 'sale') {
        const customer = db.prepare('SELECT balance FROM customers WHERE id = ?').get(entityId);
        currentDebtSnapshot = customer ? customer.balance : 0;
      } else if (type === 'purchase') {
        const supplier = db.prepare('SELECT balance FROM suppliers WHERE id = ?').get(entityId);
        currentDebtSnapshot = supplier ? supplier.balance : 0;
      }
      db.prepare('UPDATE invoices SET total_debt_snapshot = ? WHERE id = ?').run(currentDebtSnapshot, id);

      // Log action for Undo System
      db.prepare('INSERT INTO action_logs (id, action_type, reference_id) VALUES (?, ?, ?)').run(uuidv4(), isReturn ? type + '_return' : type, id);
    });
    addInvoiceTx();

    const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
    res.status(201).json(withItems(invoice));
  } catch (err) {
    console.error('Invoice creation error:', err.message);
    res.status(500).json({ error: err.message });
  }
};

// Returns invoice with items + totalDebt snapshot
exports.getDetails = (req, res) => {
  try {
    const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });

    // The balance right after this invoice, stored when it was saved (and kept in step by edits).
    // A stored 0 is a real value (the customer owed nothing then), so it is shown as 0.
    // Only a missing value (NULL) falls back to the live balance.
    let totalDebt = invoice.total_debt_snapshot;
    if (totalDebt == null) {
      if (invoice.type === 'sale') {
         const customer = db.prepare('SELECT balance FROM customers WHERE id = ?').get(invoice.entity_id);
         totalDebt = customer ? customer.balance : invoice.remaining;
      } else {
         const supplier = db.prepare('SELECT balance FROM suppliers WHERE id = ?').get(invoice.entity_id);
         totalDebt = supplier ? supplier.balance : invoice.remaining;
      }
    }

    res.json({
      ...withItems(invoice),
      totalDebt,
      total_debt_snapshot: invoice.total_debt_snapshot
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /api/invoices/:id/return-summary
// Returns original invoice items with already-returned quantities and max returnable
exports.getReturnSummary = (req, res) => {
  try {
    const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });

    if (invoice.status === 'مرتجع') {
      return res.status(400).json({ error: 'هذه الفاتورة هي نفسها مرتجع ولا يمكن إنشاء مرتجع لها' });
    }

    // Get original items
    const originalItems = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(invoice.id);

    // Get all return invoices linked to this original
    const returnInvoices = db.prepare(
      "SELECT id FROM invoices WHERE original_invoice_id = ? AND status = 'مرتجع'"
    ).all(invoice.id);

    // Sum already-returned quantities per product
    const alreadyReturned = {}; // { productId: totalReturnedQty }
    for (const ret of returnInvoices) {
      const retItems = db.prepare('SELECT product_id, quantity FROM invoice_items WHERE invoice_id = ?').all(ret.id);
      for (const ri of retItems) {
        alreadyReturned[ri.product_id] = (alreadyReturned[ri.product_id] || 0) + ri.quantity;
      }
    }

    // Calculate discount ratio (to get effective discounted unit price)
    const discountRatio = invoice.subtotal > 0 ? invoice.total / invoice.subtotal : 1;

    const items = originalItems.map(item => {
      const returnedQty = alreadyReturned[item.product_id] || 0;
      const maxReturnable = item.quantity - returnedQty;
      return {
        productId:       item.product_id,
        productName:     item.product_name,
        originalQty:     item.quantity,
        returnedQty,
        maxReturnable,
        unitPrice:       item.unit_price,                          // full price pre-discount
        effectivePrice:  Math.round(item.unit_price * discountRatio * 100) / 100, // actual paid price
        total:           item.total,
      };
    });

    const isFullyReturned = items.every(i => i.maxReturnable <= 0);

    res.json({
      invoiceId:       invoice.id,
      invoiceNumber:   invoice.number,
      discountRatio,
      isFullyReturned,
      items,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// DELETE /api/invoices/:id
exports.remove = (req, res) => {
  try {
    const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id);
    if (!invoice) return res.status(404).json({ error: 'الفاتورة غير موجودة' });

    // ── Block delete if linked returns exist ──
    const linkedReturns = db.prepare(
      "SELECT COUNT(*) as cnt FROM invoices WHERE original_invoice_id = ? AND status = 'مرتجع'"
    ).get(req.params.id);
    if (linkedReturns.cnt > 0) {
      return res.status(400).json({
        error: `لا يمكن حذف هذه الفاتورة — عليها ${linkedReturns.cnt} مرتجع مرتبط. احذف المرتجعات أولاً.`
      });
    }

    const walletController = require('./walletController');
    const isReturn = invoice.status === 'مرتجع';
    const creditUsed = invoice.paid_from_credit || 0;
    const paidCash = (invoice.paid || 0) - creditUsed;

    db.transaction(() => {
      const items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(invoice.id);

      if (isReturn) {
        // ── Reverse a Return invoice ──
        if (invoice.type === 'sale') {
          // Reverse the cash refund that went out of wallet
          if (paidCash > 0) {
            walletController.updateBalance(1, paidCash, 'in', 'sale_return', invoice.id, `عكس مرتجع بيع #${invoice.number}`);
          }
          // Reverse the debt reduction (add back to customer balance)
          const debtReduced = invoice.total - Math.max(0, paidCash);
          db.prepare('UPDATE customers SET balance = balance + ? WHERE id = ?').run(debtReduced, invoice.entity_id);
          // Remove items from inventory (they were added back on return)
          const deduct = db.prepare('UPDATE inventory SET quantity = MAX(0, quantity - ?) WHERE id = ?');
          for (const item of items) deduct.run(item.quantity, item.product_id);

        } else if (invoice.type === 'purchase') {
          // Reverse the cash deposit that came into wallet from supplier
          if (paidCash > 0) {
            walletController.updateBalance(1, -paidCash, 'out', 'purchase_return', invoice.id, `عكس مرتجع شراء #${invoice.number}`);
          }
          // Reverse the supplier debt reduction
          const debtReduced = invoice.total - Math.max(0, paidCash);
          db.prepare('UPDATE suppliers SET balance = balance + ? WHERE id = ?').run(debtReduced, invoice.entity_id);
        }

      } else {
        // ── Reverse a Normal invoice ──
        if (invoice.type === 'sale') {
          // Reverse wallet: deduct what was collected as cash
          if (paidCash > 0) {
            walletController.updateBalance(1, -paidCash, 'out', 'sale', invoice.id, `عكس فاتورة بيع #${invoice.number}`);
          }
          // Reverse customer balance: remove the debt that was added (remaining)
          const remaining = invoice.remaining || 0;
          if (remaining > 0) {
            db.prepare('UPDATE customers SET balance = balance - ? WHERE id = ?').run(remaining, invoice.entity_id);
          }
          // Reverse credit used: restore the credit (add negative back)
          if (creditUsed > 0) {
            db.prepare('UPDATE customers SET balance = balance - ? WHERE id = ?').run(creditUsed, invoice.entity_id);
          }
          // Restore inventory (items were deducted on sale)
          const restore = db.prepare('UPDATE inventory SET quantity = quantity + ? WHERE id = ?');
          for (const item of items) restore.run(item.quantity, item.product_id);

        } else if (invoice.type === 'purchase') {
          // Reverse wallet: return what was paid as cash
          if (paidCash > 0 && invoice.payment_source !== 'external') {
            walletController.updateBalance(1, paidCash, 'in', 'purchase', invoice.id, `عكس فاتورة شراء #${invoice.number}`);
          }
          // Reverse supplier balance: remove the debt that was added
          const remaining = invoice.remaining || 0;
          if (remaining > 0) {
            db.prepare('UPDATE suppliers SET balance = balance - ? WHERE id = ?').run(remaining, invoice.entity_id);
          }
          if (creditUsed > 0) {
            db.prepare('UPDATE suppliers SET balance = balance - ? WHERE id = ?').run(creditUsed, invoice.entity_id);
          }
        }
      }

      // Remove action log
      db.prepare('DELETE FROM action_logs WHERE reference_id = ?').run(invoice.id);
      // Remove items
      db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(invoice.id);
      // Remove invoice
      db.prepare('DELETE FROM invoices WHERE id = ?').run(invoice.id);
    })();

    res.json({ success: true, message: 'تم حذف الفاتورة وعكس جميع آثارها بنجاح' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// DEV ONLY: Temporary route to migrate snapshots
exports.migrateSnapshots = (req, res) => {
  try {
    const customers = db.prepare('SELECT id, opening_balance FROM customers').all();
    const suppliers = db.prepare('SELECT id, opening_balance FROM suppliers').all();
    const balances = {};
    customers.forEach(c => balances[c.id] = c.opening_balance || 0);
    suppliers.forEach(s => balances[s.id] = s.opening_balance || 0);

    const invoices = db.prepare('SELECT id, type, date, entity_id, remaining, status, total_debt_snapshot FROM invoices WHERE status != "مرتجع"').all();
    const payments = db.prepare('SELECT id, date, entity_id, amount FROM payments').all();
    const timeline = [];
    invoices.forEach(inv => timeline.push({ event: 'invoice', date: new Date(inv.date).getTime(), ...inv }));
    payments.forEach(pay => timeline.push({ event: 'payment', date: new Date(pay.date).getTime(), ...pay }));
    timeline.sort((a, b) => a.date - b.date);

    let updatedCount = 0;
    const updateSnapshot = db.prepare('UPDATE invoices SET total_debt_snapshot = ? WHERE id = ?');

    db.transaction(() => {
      for (const item of timeline) {
        if (item.event === 'invoice') {
          balances[item.entity_id] = (balances[item.entity_id] || 0) + item.remaining;
          if (!item.total_debt_snapshot || item.total_debt_snapshot === 0) {
            updateSnapshot.run(balances[item.entity_id], item.id);
            updatedCount++;
          }
        } else if (item.event === 'payment') {
          balances[item.entity_id] = (balances[item.entity_id] || 0) - item.amount;
        }
      }
    })();

    res.json({ success: true, updatedCount, balances });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// ════════════════════════════════════════════════════════════════════════════
//  EDIT AN INVOICE
// ════════════════════════════════════════════════════════════════════════════
// Changes items / prices / discount / cash paid / payment term (and, for a
// purchase, where the cash came from) of a normal sale or purchase invoice.
// Same number, date and customer/supplier.
//
// Instead of undoing the old invoice and redoing it, only the DIFFERENCE is
// applied, everything inside one transaction (if any step fails nothing changes):
//   - stock (sales): per product, new quantity minus old quantity;
//   - wallet: the invoice's cash effect is read from its own wallet entries
//     (the real history) and one "تعديل فاتورة" entry brings it to the new value;
//   - customer/supplier balance: new debt minus old debt; the debt snapshots of
//     this invoice and every later one for the same person shift by the same
//     amount, so "previous debt" on reprinted invoices stays right.
// Credit taken from an advance balance (paid_from_credit) stays as it was.
// Not allowed: returns, and invoices that have returns (those are tied to the quantities).

const r2 = x => Math.round((Number(x) || 0) * 100) / 100;
const userError = msg => Object.assign(new Error(msg), { status: 400 });

// Net cash this invoice has moved in the wallet so far (in − out).
function walletNetFor(invoiceId) {
  return db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN type = 'in' THEN amount ELSE -amount END), 0) AS net
    FROM wallet_transactions WHERE wallet_id = 1 AND reference_id = ?
  `).get(invoiceId).net;
}

// Purchase: 'wallet' or 'external'. Older rows have no payment_source, so it is
// inferred: cash was paid but the wallet never moved => it was paid from outside.
function purchaseSourceOf(inv) {
  if (inv.payment_source === 'wallet' || inv.payment_source === 'external') return inv.payment_source;
  const cash = (inv.paid || 0) - (inv.paid_from_credit || 0);
  return cash > 0.001 && Math.abs(walletNetFor(inv.id)) < 0.001 ? 'external' : 'wallet';
}

function editBlockReason(inv) {
  if (inv.status === 'مرتجع') return 'لا يمكن تعديل فاتورة مرتجع';
  const r = db.prepare("SELECT COUNT(*) AS cnt FROM invoices WHERE original_invoice_id = ? AND status = 'مرتجع'").get(inv.id);
  if (r.cnt > 0) return `الفاتورة دي عليها ${r.cnt} مرتجع، ومينفعش تتعدل. احذف المرتجع الأول لو محتاج تعدلها.`;
  return null;
}

// GET /api/invoices/:id/edit-info
exports.getEditInfo = (req, res) => {
  try {
    const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id);
    if (!inv) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
    const reason = editBlockReason(inv);
    const credit = r2(inv.paid_from_credit || 0);
    res.json({
      canEdit: !reason,
      reason,
      paidCash: r2((inv.paid || 0) - credit),
      paidFromCredit: credit,
      paymentSource: inv.type === 'purchase' ? purchaseSourceOf(inv) : null,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// PUT /api/invoices/:id
// body: { items: [{productId, productName, quantity, unitPrice}], discount (amount),
//         paidCash, paymentTerm?, paymentSource? (purchase) }
exports.update = (req, res) => {
  try {
    const walletController = require('./walletController');
    const inv = db.prepare('SELECT rowid AS rid, * FROM invoices WHERE id = ?').get(req.params.id);
    if (!inv) return res.status(404).json({ error: 'الفاتورة غير موجودة' });
    const blocked = editBlockReason(inv);
    if (blocked) return res.status(400).json({ error: blocked });

    const isSale = inv.type === 'sale';
    const { items, discount = 0, paidCash = 0, paymentTerm, paymentSource } = req.body || {};

    // ── Validate the new invoice ──
    if (!Array.isArray(items) || items.length === 0) throw userError('لازم يكون في الفاتورة منتج واحد على الأقل');
    const newItems = items.map((it, i) => {
      const name = String(it.productName || '').trim();
      const q = Number(it.quantity), p = Number(it.unitPrice);
      if (!it.productId || !name) throw userError(`المنتج رقم ${i + 1} ناقص`);
      if (!Number.isFinite(q) || q <= 0) throw userError(`الكمية لازم تكون أكبر من صفر (${name})`);
      if (!Number.isFinite(p) || p <= 0) throw userError(`السعر لازم يكون أكبر من صفر (${name})`);
      return { productId: String(it.productId), productName: name, quantity: q, unitPrice: p, total: r2(q * p) };
    });
    const subtotal = r2(newItems.reduce((s, it) => s + it.total, 0));
    const disc = r2(discount);
    if (!Number.isFinite(Number(discount)) || disc < 0) throw userError('الخصم لازم يكون صفر أو أكتر');
    if (disc > subtotal) throw userError('الخصم أكبر من إجمالي الفاتورة');
    const total = r2(subtotal - disc);
    const credit = r2(inv.paid_from_credit || 0);
    const cash = r2(paidCash);
    if (!Number.isFinite(Number(paidCash)) || cash < 0) throw userError('المدفوع لازم يكون صفر أو أكتر');
    const paid = r2(cash + credit);
    if (paid > total + 0.001) {
      throw userError(credit > 0
        ? `المدفوع (${cash} كاش + ${credit} من الرصيد المقدم) أكبر من إجمالي الفاتورة (${total})`
        : `المدفوع (${cash}) أكبر من إجمالي الفاتورة (${total})`);
    }
    const remaining = r2(total - paid);
    const status = paid >= total - 0.001 ? 'مدفوع' : paid > 0 ? 'جزئي' : 'آجل';
    const term = paymentTerm === 'cash' || paymentTerm === 'credit' ? paymentTerm : inv.payment_term;
    const source = isSale ? null
      : (paymentSource === 'wallet' || paymentSource === 'external' ? paymentSource : purchaseSourceOf(inv));

    const label = `${isSale ? 'بيع' : 'شراء'} #${inv.number} - ${inv.entity_name}`;

    db.transaction(() => {
      // 1. Stock (sales only; purchases use supplier products, not the inventory)
      if (isSale) {
        const oldItems = db.prepare('SELECT product_id, quantity FROM invoice_items WHERE invoice_id = ?').all(inv.id);
        const delta = new Map();
        for (const it of newItems) delta.set(it.productId, (delta.get(it.productId) || 0) + it.quantity);
        for (const it of oldItems) delta.set(it.product_id, (delta.get(it.product_id) || 0) - it.quantity);
        for (const [productId, d] of delta) {
          if (Math.abs(d) < 1e-9) continue;
          const row = db.prepare('SELECT name, quantity FROM inventory WHERE id = ?').get(productId);
          if (d > 0) {
            const name = newItems.find(i => i.productId === productId)?.productName || productId;
            if (!row) throw userError(`المنتج "${name}" مش موجود في المخزن`);
            if (row.quantity + 1e-9 < d) throw userError(`المخزن فيه ${row.quantity} بس من "${row.name}"، والتعديل محتاج ${d} زيادة`);
            db.prepare('UPDATE inventory SET quantity = quantity - ? WHERE id = ?').run(d, productId);
          } else if (row) {
            db.prepare('UPDATE inventory SET quantity = quantity + ? WHERE id = ?').run(-d, productId);
          }
        }
      }

      // 2. Wallet: bring this invoice's net cash effect to the new value
      const wanted = isSale ? cash : (source === 'wallet' ? -cash : 0);
      const diff = r2(wanted - walletNetFor(inv.id));
      if (Math.abs(diff) > 0.001) {
        try {
          walletController.updateBalance(1, diff, diff > 0 ? 'in' : 'out', 'invoice_edit', inv.id, `تعديل فاتورة ${label}`);
        } catch (e) {
          if (e.message === 'رصيد المحفظة غير كافي') {
            throw userError(`رصيد المحفظة مش كفاية: التعديل ده محتاج يطلّع ${Math.abs(diff)} من المحفظة`);
          }
          throw e;
        }
      }

      // 3. Customer / supplier balance, and the debt snapshots from this invoice on
      const oldDebt = Math.max(0, r2((inv.total || 0) - (inv.paid || 0))) + credit;
      const newDebt = Math.max(0, remaining) + credit;
      const debtDelta = r2(newDebt - oldDebt);
      if (Math.abs(debtDelta) > 0.001) {
        const table = isSale ? 'customers' : 'suppliers';
        db.prepare(`UPDATE ${table} SET balance = balance + ? WHERE id = ?`).run(debtDelta, inv.entity_id);
        db.prepare('UPDATE invoices SET total_debt_snapshot = COALESCE(total_debt_snapshot, 0) + ? WHERE entity_id = ? AND rowid >= ?')
          .run(debtDelta, inv.entity_id, inv.rid);
      }

      // 4. The invoice itself
      db.prepare(`
        UPDATE invoices SET total = ?, subtotal = ?, discount = ?, paid = ?, remaining = ?, status = ?,
          payment_term = ?, payment_source = ? WHERE id = ?
      `).run(total, subtotal, disc, paid, remaining, status, term, source, inv.id);
      db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(inv.id);
      const insertItem = db.prepare(`
        INSERT INTO invoice_items (id, invoice_id, product_id, product_name, quantity, unit_price, total)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const it of newItems) insertItem.run(uuidv4(), inv.id, it.productId, it.productName, it.quantity, it.unitPrice, it.total);
    })();

    res.json(withItems(db.prepare('SELECT * FROM invoices WHERE id = ?').get(inv.id)));
  } catch (err) {
    if (!err.status) console.error('Invoice update error:', err.message);
    res.status(err.status || 500).json({ error: err.message });
  }
};
