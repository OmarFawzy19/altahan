// controllers/profitController.js
const db = require('../db/database');

/**
 * GET /api/profit/report
 * 
 * Returns per-product profit analysis:
 *   - Product name
 *   - Total quantity sold
 *   - Total sell revenue
 *   - Total purchase cost (based on actual purchase unit prices for the same product)
 *   - Profit = sell revenue - purchase cost
 * 
 * Also returns:
 *   - Grand total profit
 *   - Grand total expenses
 *   - Net profit = profit - expenses
 */
exports.report = (req, res) => {
  try {
    const { from, to, period } = req.query;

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

    // Build date filter clause for invoices
    let invoiceDateClause = '';
    const dateParams = [];
    if (dateFrom) {
      invoiceDateClause += ' AND i.date >= ?';
      dateParams.push(dateFrom);
    }
    if (dateTo) {
      invoiceDateClause += ' AND i.date <= ?';
      dateParams.push(dateTo);
    }

    // ── Per-product SALES aggregation ──
    // Gets: product_name, total_qty_sold, total_sell_revenue
    const salesQuery = `
      SELECT 
        ii.product_id,
        ii.product_name,
        SUM(ii.quantity) AS total_qty_sold,
        SUM(ii.total * (CASE WHEN i.subtotal > 0 THEN i.total * 1.0 / i.subtotal ELSE 1 END)) AS total_sell_revenue
      FROM invoice_items ii
      JOIN invoices i ON ii.invoice_id = i.id
      WHERE i.type = 'sale' ${invoiceDateClause}
      GROUP BY ii.product_id
    `;
    const salesRows = db.prepare(salesQuery).all(...dateParams);

    // ── Per-product average PURCHASE price ──
    // We compute the weighted average purchase price for each product across all time
    const purchaseQuery = `
      SELECT 
        ii.product_id,
        SUM(ii.quantity) AS total_qty_purchased,
        SUM(ii.total * (CASE WHEN i.subtotal > 0 THEN i.total * 1.0 / i.subtotal ELSE 1 END)) AS total_purchase_cost
      FROM invoice_items ii
      JOIN invoices i ON ii.invoice_id = i.id
      WHERE i.type = 'purchase'
      GROUP BY ii.product_id
    `;
    const purchaseRows = db.prepare(purchaseQuery).all();

    // Build purchase lookup  
    const purchaseMap = {};
    for (const row of purchaseRows) {
      purchaseMap[row.product_id] = {
        totalQtyPurchased: row.total_qty_purchased,
        totalPurchaseCost: row.total_purchase_cost,
        avgPurchasePrice: row.total_qty_purchased > 0 ? row.total_purchase_cost / row.total_qty_purchased : 0,
      };
    }

    // ── Inventory Fallback for purchase_price ──
    const inventoryRows = db.prepare('SELECT id, purchase_price FROM inventory').all();
    const inventoryMap = {};
    for (const row of inventoryRows) {
      inventoryMap[row.id] = row.purchase_price;
    }

    // ── Build product profit report ──
    let grandTotalSell = 0;
    let grandTotalCost = 0;

    const products = salesRows.map(sale => {
      const purchase = purchaseMap[sale.product_id];
      let avgBuyPrice = 0;

      if (purchase && purchase.totalQtyPurchased > 0) {
        avgBuyPrice = purchase.totalPurchaseCost / purchase.totalQtyPurchased;
      } else if (inventoryMap[sale.product_id]) {
        avgBuyPrice = inventoryMap[sale.product_id];
      }
      
      const estimatedCost = avgBuyPrice * sale.total_qty_sold;
      const profit = sale.total_sell_revenue - estimatedCost;

      grandTotalSell += sale.total_sell_revenue;
      grandTotalCost += estimatedCost;

      return {
        productId: sale.product_id,
        productName: sale.product_name,
        qtySold: sale.total_qty_sold,
        totalSell: sale.total_sell_revenue,
        totalCost: estimatedCost,
        avgBuyPrice,
        avgSellPrice: sale.total_qty_sold > 0 ? sale.total_sell_revenue / sale.total_qty_sold : 0,
        profit,
      };
    });

    const grandTotalProfit = grandTotalSell - grandTotalCost;

    // ── Total Expenses (with same date filter, on created_at) ──
    let expenseDateClause = '';
    const expDateParams = [];
    if (dateFrom) {
      expenseDateClause += ' AND created_at >= ?';
      expDateParams.push(dateFrom);
    }
    if (dateTo) {
      expenseDateClause += ' AND created_at <= ?';
      expDateParams.push(dateTo);
    }

    const expenseTotal = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) AS total
      FROM expenses
      WHERE 1=1 ${expenseDateClause}
    `).get(...expDateParams);

    const totalExpenses = expenseTotal.total;
    const netProfit = grandTotalProfit - totalExpenses;

    res.json({
      products,
      summary: {
        totalSell: grandTotalSell,
        totalCost: grandTotalCost,
        grossProfit: grandTotalProfit,
        totalExpenses,
        netProfit,
      },
    });
  } catch (err) {
    console.error('Profit report error:', err.message);
    res.status(500).json({ error: err.message });
  }
};
