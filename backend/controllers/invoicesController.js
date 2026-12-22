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
      INSERT INTO invoices (id, number, type, date, entity_id, entity_name, total, subtotal, discount, paid, remaining, status, original_invoice_id, paid_from_credit, payment_term)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertItem = db.prepare(`
      INSERT INTO invoice_items (id, invoice_id, product_id, product_name, quantity, unit_price, total)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const addInvoiceTx = db.transaction(() => {
      insertInvoice.run(id, number, type, date, entityId, entityName, total, subtotal || total, discount || 0, paid, remaining, status, originalInvoiceId || null, creditUsed,
        paymentTerm === 'credit' || paymentTerm === 'cash' ? paymentTerm : null);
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

    // Fallback: if somehow total_debt_snapshot wasn't recorded (old invoices), we try to read live balance
    let totalDebt = invoice.total_debt_snapshot;
    if (totalDebt == null || totalDebt === 0) {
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
