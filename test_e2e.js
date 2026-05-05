/**
 * End-to-End Test Script for Fox POS
 * Tests: Customer/Supplier creation, Sales, Purchases, Advance Payments, Credit Usage, Returns, Wallet, Statement
 * 
 * USAGE: 1) Start backend: node backend/server.js
 *        2) Run tests:    node test_e2e.js
 * 
 * Creates test data with prefix [TEST] — cleaned up at the end.
 */

const BASE = 'http://localhost:3001/api';
let totalTests = 0, passed = 0, failed = 0;
const cleanup = { customers: [], suppliers: [], invoices: [], inventory: [] };

async function api(path, opts) {
  const res = await fetch(`${BASE}${path}`, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}
const post = (p, body) => api(p, { method: 'POST', body: JSON.stringify(body) });
const del = (p) => api(p, { method: 'DELETE' });

function assert(cond, label, actual, expected) {
  totalTests++;
  if (cond) { passed++; console.log(`  ✅ ${label}`); }
  else { failed++; console.log(`  ❌ ${label} (expected: ${expected}, got: ${actual})`); }
}
function assertEq(actual, expected, label) { assert(actual === expected, label, actual, expected); }
function assertClose(actual, expected, label, tol = 0.01) { assert(Math.abs(actual - expected) < tol, label, actual, expected); }

function section(title) { console.log(`\n${'═'.repeat(60)}\n ${title}\n${'═'.repeat(60)}`); }

// ─── Helpers ───
function getPaymentStatus(paid, total) {
  if (paid >= total) return 'مدفوع';
  if (paid > 0) return 'جزئي';
  return 'آجل';
}

async function getCustomerBalance(id) {
  const customers = await api('/customers');
  return customers.find(c => c.id === id)?.balance ?? null;
}
async function getSupplierBalance(id) {
  const suppliers = await api('/suppliers');
  return suppliers.find(s => s.id === id)?.balance ?? null;
}
async function getWalletBalance() {
  const w = await api('/wallet');
  return w.balance;
}

// ─── CLEANUP ───
async function cleanupAll() {
  console.log('\n🧹 Cleaning up test data...');
  for (const id of cleanup.invoices) { try { await del(`/invoices/${id}`); } catch(e){} }
  for (const id of cleanup.customers) { try { await del(`/customers/${id}`); } catch(e){} }
  for (const id of cleanup.suppliers) { try { await del(`/suppliers/${id}`); } catch(e){} }
  for (const id of cleanup.inventory) { try { await del(`/inventory/${id}`); } catch(e){} }
  console.log('✅ Cleanup done.\n');
}

// ══════════════════════════════════════════════════════════════
async function runTests() {
  const walletBefore = await getWalletBalance();

  // ─── Setup: Create test customer, supplier, inventory ───
  section('إعداد بيانات الاختبار');
  
  const customer = await post('/customers', { name: '[TEST] عميل تجريبي', phone: '0100000', address: 'تيست' });
  cleanup.customers.push(customer.id);
  console.log(`  📌 Customer created: ${customer.id}`);
  
  const supplier = await post('/suppliers', { 
    name: '[TEST] مورد تجريبي', phone: '0110000', address: 'تيست',
    products: [{ name: 'مادة خام تيست', purchasePrice: 50 }]
  });
  cleanup.suppliers.push(supplier.id);
  const supplierProductId = supplier.products[0].id;
  console.log(`  📌 Supplier created: ${supplier.id}`);

  const invItem = await post('/inventory', { name: '[TEST] منتج تجريبي', quantity: 100, purchasePrice: 50, salePrice: 100 });
  cleanup.inventory.push(invItem.id);
  console.log(`  📌 Inventory item created: ${invItem.id}`);

  // ══════════════════════════════════════════════════════════
  // TEST 1: Basic sale (partial cash)
  // ══════════════════════════════════════════════════════════
  section('تيست 1: فاتورة بيع جزئية الدفع');
  {
    const { number } = await api('/invoices/next-number/sale');
    const inv = await post('/invoices', {
      number, type: 'sale', date: new Date().toISOString(),
      entityId: customer.id, entityName: '[TEST] عميل تجريبي',
      items: [{ productId: invItem.id, productName: '[TEST] منتج تجريبي', quantity: 5, unitPrice: 100, total: 500 }],
      total: 500, subtotal: 500, discount: 0,
      paid: 200, remaining: 300, status: getPaymentStatus(200, 500),
    });
    cleanup.invoices.push(inv.id);

    const bal = await getCustomerBalance(customer.id);
    assertEq(bal, 300, 'رصيد العميل = 300 (دين)');
    
    const wallet = await getWalletBalance();
    assertEq(wallet, walletBefore + 200, 'المحفظة زادت 200 (كاش وارد)');
  }

  // ══════════════════════════════════════════════════════════
  // TEST 2: Customer payment (advance 1000)
  // ══════════════════════════════════════════════════════════
  section('تيست 2: دفعة من العميل (تسديد 300 + مقدم 700 = 1000)');
  {
    await post('/payments', {
      date: new Date().toISOString(), entityType: 'customer',
      entityId: customer.id, entityName: '[TEST] عميل تجريبي',
      amount: 1000, note: 'تيست دفعة مقدمة'
    });

    const bal = await getCustomerBalance(customer.id);
    assertEq(bal, -700, 'رصيد العميل = -700 (رصيد مقدم بعد سداد الدين)');
    
    const wallet = await getWalletBalance();
    assertEq(wallet, walletBefore + 200 + 1000, 'المحفظة زادت 1000 تحصيل');
  }

  // ══════════════════════════════════════════════════════════
  // TEST 3: Sale using advance credit
  // ══════════════════════════════════════════════════════════
  section('تيست 3: فاتورة بيع باستخدام الرصيد المقدم (700 رصيد + 300 كاش)');
  {
    const { number } = await api('/invoices/next-number/sale');
    const inv = await post('/invoices', {
      number, type: 'sale', date: new Date().toISOString(),
      entityId: customer.id, entityName: '[TEST] عميل تجريبي',
      items: [{ productId: invItem.id, productName: '[TEST] منتج تجريبي', quantity: 10, unitPrice: 100, total: 1000 }],
      total: 1000, subtotal: 1000, discount: 0,
      paid: 1000, remaining: 0, status: 'مدفوع',
      paidFromCredit: 700,
    });
    cleanup.invoices.push(inv.id);

    const bal = await getCustomerBalance(customer.id);
    assertEq(bal, 0, 'رصيد العميل = 0 (الرصيد المقدم اتأكل + كاش)');
    assertEq(inv.paidFromCredit, 700, 'الفاتورة حافظة على paidFromCredit = 700');
  }

  // ══════════════════════════════════════════════════════════
  // TEST 4: Sale return (partial cash refund)
  // ══════════════════════════════════════════════════════════
  section('تيست 4: مرتجع بيع (5 قطع من فاتورة 1) - رد 200 كاش');
  {
    const walletBeforeReturn = await getWalletBalance();
    const { number } = await api('/invoices/next-number/sale');
    const ret = await post('/invoices', {
      number, type: 'sale', date: new Date().toISOString(),
      entityId: customer.id, entityName: '[TEST] عميل تجريبي',
      items: [{ productId: invItem.id, productName: '[TEST] منتج تجريبي', quantity: 3, unitPrice: 100, total: 300 }],
      total: 300, subtotal: 300, discount: 0,
      paid: 100, remaining: 200, status: 'مرتجع',
      originalInvoiceId: cleanup.invoices[0],
    });
    cleanup.invoices.push(ret.id);

    const bal = await getCustomerBalance(customer.id);
    assertEq(bal, -200, 'رصيد العميل = -200 (المرتجع أضاف رصيد مقدم 200)');
    
    const walletAfter = await getWalletBalance();
    assertEq(walletAfter, walletBeforeReturn - 100, 'المحفظة نقصت 100 (رد كاش)');
  }

  // ══════════════════════════════════════════════════════════
  // TEST 5: Purchase invoice
  // ══════════════════════════════════════════════════════════
  section('تيست 5: فاتورة شراء (2000 - مدفوع 800 خارجي)');
  {
    const walletBeforePurchase = await getWalletBalance();
    const { number } = await api('/invoices/next-number/purchase');
    const inv = await post('/invoices', {
      number, type: 'purchase', date: new Date().toISOString(),
      entityId: supplier.id, entityName: '[TEST] مورد تجريبي',
      items: [{ productId: supplierProductId, productName: 'مادة خام تيست', quantity: 40, unitPrice: 50, total: 2000 }],
      total: 2000, subtotal: 2000, discount: 0,
      paid: 800, remaining: 1200, status: getPaymentStatus(800, 2000),
      paymentSource: 'external',
    });
    cleanup.invoices.push(inv.id);

    const bal = await getSupplierBalance(supplier.id);
    assertEq(bal, 1200, 'رصيد المورد = 1200 (عليا فلوس)');
    
    const walletAfter = await getWalletBalance();
    assertEq(walletAfter, walletBeforePurchase, 'المحفظة ماتغيرتش (دفع خارجي)');
  }

  // ══════════════════════════════════════════════════════════
  // TEST 6: Payment to supplier
  // ══════════════════════════════════════════════════════════
  section('تيست 6: سداد للمورد (1500 → يبقى ليه رصيد مقدم 300)');
  {
    await post('/payments', {
      date: new Date().toISOString(), entityType: 'supplier',
      entityId: supplier.id, entityName: '[TEST] مورد تجريبي',
      amount: 1500, note: 'تيست سداد + مقدم',
      paymentSource: 'external',
    });

    const bal = await getSupplierBalance(supplier.id);
    assertEq(bal, -300, 'رصيد المورد = -300 (رصيد مقدم ليه)');
  }

  // ══════════════════════════════════════════════════════════
  // TEST 7: Purchase return
  // ══════════════════════════════════════════════════════════
  section('تيست 7: مرتجع شراء (500 - المورد رد 200 كاش)');
  {
    const { number } = await api('/invoices/next-number/purchase');
    const ret = await post('/invoices', {
      number, type: 'purchase', date: new Date().toISOString(),
      entityId: supplier.id, entityName: '[TEST] مورد تجريبي',
      items: [{ productId: supplierProductId, productName: 'مادة خام تيست', quantity: 10, unitPrice: 50, total: 500 }],
      total: 500, subtotal: 500, discount: 0,
      paid: 200, remaining: 300, status: 'مرتجع',
      originalInvoiceId: cleanup.invoices[3],
    });
    cleanup.invoices.push(ret.id);

    const bal = await getSupplierBalance(supplier.id);
    // was -300, return reduces debt by (500-200)=300 → balance -= 300 → -600
    assertEq(bal, -600, 'رصيد المورد = -600 (رصيد مقدم زاد)');
  }

  // ══════════════════════════════════════════════════════════
  // TEST 8: Inventory check
  // ══════════════════════════════════════════════════════════
  section('تيست 8: فحص المخزون');
  {
    const items = await api('/inventory');
    const testItem = items.find(i => i.id === invItem.id);
    // Started 100, sold 5+10=15, returned 3 → 100-15+3=88
    assertEq(testItem.quantity, 88, 'المخزون = 88 (100 - 15 مباع + 3 مرتجع)');
  }

  // ══════════════════════════════════════════════════════════
  // TEST 9: Statement page logic (Customer)
  // ══════════════════════════════════════════════════════════
  section('تيست 9: منطق كشف حساب العميل (Frontend Simulation)');
  {
    const allInvoices = await api('/invoices');
    const allPayments = await api('/payments');
    const custInvoices = allInvoices.filter(i => i.type === 'sale' && i.entityId === customer.id);
    const custPayments = allPayments.filter(p => p.entityType === 'customer' && p.entityId === customer.id);

    // Build statement entries
    const entries = [];
    custInvoices.forEach(inv => entries.push({
      type: 'invoice', isReturn: inv.status === 'مرتجع',
      total: inv.total, paid: inv.paid, paidFromCredit: inv.paidFromCredit || 0,
      date: inv.date,
    }));
    custPayments.forEach(p => entries.push({
      type: 'payment', total: p.amount, paid: p.amount, paidFromCredit: 0, date: p.date,
    }));
    entries.sort((a, b) => new Date(a.date) - new Date(b.date));

    // Running balance
    let runBal = 0;
    for (const e of entries) {
      let debit = 0, credit = 0;
      if (e.type === 'invoice') {
        if (e.isReturn) { credit = e.total - e.paid; }
        else { debit = e.total; credit = e.paid - (e.paidFromCredit || 0); }
      } else { credit = e.total; }
      runBal += (debit - credit);
    }

    const dbBal = await getCustomerBalance(customer.id);
    assertEq(runBal, dbBal, `Statement running balance (${runBal}) = DB balance (${dbBal})`);

    // Summary
    const normal = entries.filter(e => e.type === 'invoice' && !e.isReturn);
    const returns = entries.filter(e => e.type === 'invoice' && e.isReturn);
    const totalInv = normal.reduce((s, e) => s + e.total, 0);
    const totalRet = returns.reduce((s, e) => s + e.total, 0);
    const totalRetRefunds = returns.reduce((s, e) => s + e.paid, 0);
    const totalPaid = entries.filter(e => e.type === 'payment').reduce((s, e) => s + e.paid, 0)
      + normal.reduce((s, e) => s + (e.paid - (e.paidFromCredit || 0)), 0);
    const remaining = totalInv - totalRet - totalPaid + totalRetRefunds;
    
    assertEq(remaining, dbBal, `Summary remaining (${remaining}) = DB balance (${dbBal})`);
  }

  // ══════════════════════════════════════════════════════════
  // TEST 10: Statement page logic (Supplier)
  // ══════════════════════════════════════════════════════════
  section('تيست 10: منطق كشف حساب المورد (Frontend Simulation)');
  {
    const allInvoices = await api('/invoices');
    const allPayments = await api('/payments');
    const supInvoices = allInvoices.filter(i => i.type === 'purchase' && i.entityId === supplier.id);
    const supPayments = allPayments.filter(p => p.entityType === 'supplier' && p.entityId === supplier.id);

    const entries = [];
    supInvoices.forEach(inv => entries.push({
      type: 'invoice', isReturn: inv.status === 'مرتجع',
      total: inv.total, paid: inv.paid, paidFromCredit: inv.paidFromCredit || 0,
      date: inv.date,
    }));
    supPayments.forEach(p => entries.push({
      type: 'payment', total: p.amount, paid: p.amount, paidFromCredit: 0, date: p.date,
    }));
    entries.sort((a, b) => new Date(a.date) - new Date(b.date));

    let runBal = 0;
    for (const e of entries) {
      let debit = 0, credit = 0;
      if (e.type === 'invoice') {
        if (e.isReturn) { debit = e.total - e.paid; }
        else { credit = e.total; debit = e.paid - (e.paidFromCredit || 0); }
      } else { debit = e.total; }
      runBal += (credit - debit);
    }

    const dbBal = await getSupplierBalance(supplier.id);
    assertEq(runBal, dbBal, `Statement running balance (${runBal}) = DB balance (${dbBal})`);
  }

  // ══════════════════════════════════════════════════════════
  // CLEANUP & RESULTS
  // ══════════════════════════════════════════════════════════
  await cleanupAll();

  console.log('═'.repeat(60));
  console.log(` النتيجة: ${passed}/${totalTests} نجح${failed > 0 ? ` | ${failed} فشل ⚠️` : ' 🎉'}`);
  console.log('═'.repeat(60) + '\n');
  
  process.exit(failed > 0 ? 1 : 0);
}

// ─── Entry Point ───
runTests().catch(err => {
  console.error('\n💥 Fatal error:', err.message);
  cleanupAll().then(() => process.exit(1));
});
