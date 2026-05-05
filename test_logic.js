/**
 * Dry-run logic test — does NOT touch the database or server.
 * Simulates the backend balance logic + frontend statement page calculations
 * to verify correctness across all scenarios.
 */

const PASS = '✅';
const FAIL = '❌';
let totalTests = 0;
let passedTests = 0;

function assert(condition, label) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ${PASS} ${label}`);
  } else {
    console.log(`  ${FAIL} ${label}`);
  }
}

// ══════════════════════════════════════════════════════════════
//  Simulate BACKEND balance logic (from invoicesController.js)
// ══════════════════════════════════════════════════════════════
function simulateBackendBalance(events) {
  let balance = 0; // customer/supplier balance in DB

  for (const ev of events) {
    if (ev.type === 'advance_payment') {
      // paymentsController: balance -= amount
      balance -= ev.amount;
    } else if (ev.type === 'invoice') {
      const paid = ev.paid || 0;
      const creditUsed = ev.paidFromCredit || 0;
      const paidCash = paid - creditUsed;
      const remainingToPay = ev.total - paid;

      // Add unpaid portion as debt
      if (remainingToPay > 0) {
        balance += remainingToPay;
      }
      // Cancel used advance credit
      if (creditUsed > 0) {
        balance += creditUsed;
      }
    } else if (ev.type === 'return') {
      const paidCash = ev.refundCash || 0;
      const remainingToCredit = ev.total - Math.max(0, paidCash);
      balance -= remainingToCredit;
    }
  }

  return balance;
}

// ══════════════════════════════════════════════════════════════
//  Simulate FRONTEND statement page (CustomerStatementPage.tsx)
// ══════════════════════════════════════════════════════════════
function simulateStatementPage(events, openingBalance = 0) {
  // Build entries like the frontend does
  const entries = [];

  for (const ev of events) {
    if (ev.type === 'advance_payment') {
      entries.push({
        entryType: 'payment',
        isReturn: false,
        total: ev.amount,
        paid: ev.amount,
        paidFromCredit: 0,
        date: ev.date || '2026-01-01',
      });
    } else if (ev.type === 'invoice') {
      entries.push({
        entryType: 'invoice',
        isReturn: false,
        total: ev.total,
        paid: ev.paid || 0,
        paidFromCredit: ev.paidFromCredit || 0,
        date: ev.date || '2026-01-02',
      });
    } else if (ev.type === 'return') {
      entries.push({
        entryType: 'invoice',
        isReturn: true,
        total: ev.total,
        paid: ev.refundCash || 0,
        paidFromCredit: 0,
        date: ev.date || '2026-01-03',
      });
    }
  }

  // Sort by date
  entries.sort((a, b) => new Date(a.date) - new Date(b.date));

  // Calculate running balance (mirrors CustomerStatementPage.tsx)
  let runningBalance = openingBalance;

  const displayEntries = entries.map(entry => {
    let debit = 0;
    let credit = 0;

    if (entry.entryType === 'invoice') {
      if (entry.isReturn) {
        // Return: only the non-cash portion reduces debt
        // entry.paid = cash refund (doesn't affect debt)
        credit = entry.total - entry.paid;
      } else {
        debit = entry.total;
        // Only CASH portion — credit was already counted from the payment entry
        credit = entry.paid - (entry.paidFromCredit || 0);
      }
    } else {
      // payment
      credit = entry.total;
    }

    runningBalance += (debit - credit);
    return { ...entry, runningBalance, debit, credit };
  });

  // Calculate summary (mirrors the summary useMemo)
  const normalInvoices = entries.filter(e => e.entryType === 'invoice' && !e.isReturn);
  const returnInvoices = entries.filter(e => e.entryType === 'invoice' && e.isReturn);
  const totalInvoices = normalInvoices.reduce((s, e) => s + e.total, 0);
  const totalReturns  = returnInvoices.reduce((s, e) => s + e.total, 0);
  const totalReturnRefunds = returnInvoices.reduce((s, e) => s + e.paid, 0);
  const totalPaid =
    entries.filter(e => e.entryType === 'payment').reduce((s, e) => s + e.paid, 0) +
    normalInvoices.reduce((s, e) => s + (e.paid - (e.paidFromCredit || 0)), 0);
  const remaining = totalInvoices - totalReturns - totalPaid + totalReturnRefunds + openingBalance;

  return { displayEntries, summary: { totalInvoices, totalReturns, totalPaid, remaining }, finalBalance: runningBalance };
}


// ══════════════════════════════════════════════════════════════
//  TEST SCENARIOS
// ══════════════════════════════════════════════════════════════

console.log('\n' + '═'.repeat(60));
console.log(' سيناريو 1: دفعة مقدمة 10,000 + فاتورة 10,000 بالرصيد');
console.log('═'.repeat(60));
{
  const events = [
    { type: 'advance_payment', amount: 10000, date: '2026-01-01' },
    { type: 'invoice', total: 10000, paid: 10000, paidFromCredit: 10000, date: '2026-01-02' },
  ];

  const dbBalance = simulateBackendBalance(events);
  const stmt = simulateStatementPage(events);

  console.log(`  DB balance بعد العمليات: ${dbBalance}`);
  console.log(`  Statement final balance: ${stmt.finalBalance}`);
  console.log(`  Summary remaining: ${stmt.summary.remaining}`);
  console.log('');
  assert(dbBalance === 0, 'DB: الرصيد يجب أن يكون 0 (الرصيد المقدم اتأكل)');
  assert(stmt.finalBalance === 0, 'Statement: الرصيد النهائي = 0');
  assert(stmt.summary.remaining === 0, 'Summary: المتبقي = 0');
  assert(stmt.summary.totalPaid === 10000, `Summary: إجمالي المدفوعات = 10,000 (فعلي: ${stmt.summary.totalPaid})`);
}


console.log('\n' + '═'.repeat(60));
console.log(' سيناريو 2: دفعة مقدمة 10,000 + فاتورة 15,000 (10,000 رصيد + 5,000 كاش)');
console.log('═'.repeat(60));
{
  const events = [
    { type: 'advance_payment', amount: 10000, date: '2026-01-01' },
    { type: 'invoice', total: 15000, paid: 15000, paidFromCredit: 10000, date: '2026-01-02' },
  ];

  const dbBalance = simulateBackendBalance(events);
  const stmt = simulateStatementPage(events);

  console.log(`  DB balance: ${dbBalance}`);
  console.log(`  Statement final balance: ${stmt.finalBalance}`);
  console.log(`  Summary remaining: ${stmt.summary.remaining}`);
  console.log('');
  assert(dbBalance === 0, 'DB: الرصيد = 0 (كله مدفوع)');
  assert(stmt.finalBalance === 0, 'Statement: الرصيد النهائي = 0');
  assert(stmt.summary.remaining === 0, 'Summary: المتبقي = 0');
}


console.log('\n' + '═'.repeat(60));
console.log(' سيناريو 3: دفعة مقدمة 10,000 + فاتورة 20,000 (10,000 رصيد + 5,000 كاش + 5,000 آجل)');
console.log('═'.repeat(60));
{
  const events = [
    { type: 'advance_payment', amount: 10000, date: '2026-01-01' },
    { type: 'invoice', total: 20000, paid: 15000, paidFromCredit: 10000, date: '2026-01-02' },
  ];

  const dbBalance = simulateBackendBalance(events);
  const stmt = simulateStatementPage(events);

  console.log(`  DB balance: ${dbBalance}`);
  console.log(`  Statement final balance: ${stmt.finalBalance}`);
  console.log(`  Summary remaining: ${stmt.summary.remaining}`);
  console.log('');
  assert(dbBalance === 5000, 'DB: الرصيد = 5,000 (عليه 5,000 باقي)');
  assert(stmt.finalBalance === 5000, 'Statement: الرصيد النهائي = 5,000');
  assert(stmt.summary.remaining === 5000, 'Summary: المتبقي = 5,000');
}


console.log('\n' + '═'.repeat(60));
console.log(' سيناريو 4: فاتورة بيع آجل + دفعة جزئية + مرتجع');
console.log('═'.repeat(60));
{
  const events = [
    { type: 'invoice', total: 20000, paid: 5000, paidFromCredit: 0, date: '2026-01-01' },
    { type: 'advance_payment', amount: 10000, date: '2026-01-02' },
    { type: 'return', total: 5000, refundCash: 2000, date: '2026-01-03' },
  ];
  // After invoice: debt = 20000 - 5000 = 15000, balance = 15000
  // After payment: balance = 15000 - 10000 = 5000
  // After return: refund 2000 cash, reduce debt by (5000-2000)=3000, balance = 5000 - 3000 = 2000

  const dbBalance = simulateBackendBalance(events);
  const stmt = simulateStatementPage(events);

  console.log(`  DB balance: ${dbBalance}`);
  console.log(`  Statement final balance: ${stmt.finalBalance}`);
  console.log(`  Summary remaining: ${stmt.summary.remaining}`);
  console.log('');
  assert(dbBalance === 2000, `DB: الرصيد = 2,000 (فعلي: ${dbBalance})`);
  assert(stmt.finalBalance === 2000, `Statement: الرصيد النهائي = 2,000 (فعلي: ${stmt.finalBalance})`);
  assert(stmt.summary.remaining === 2000, `Summary: المتبقي = 2,000 (فعلي: ${stmt.summary.remaining})`);
}


console.log('\n' + '═'.repeat(60));
console.log(' سيناريو 5: فاتورة بدون دفعة مقدمة (فقط كاش جزئي)');
console.log('═'.repeat(60));
{
  const events = [
    { type: 'invoice', total: 10000, paid: 3000, paidFromCredit: 0, date: '2026-01-01' },
  ];

  const dbBalance = simulateBackendBalance(events);
  const stmt = simulateStatementPage(events);

  console.log(`  DB balance: ${dbBalance}`);
  console.log(`  Statement final balance: ${stmt.finalBalance}`);
  console.log('');
  assert(dbBalance === 7000, 'DB: الرصيد = 7,000 (دين)');
  assert(stmt.finalBalance === 7000, 'Statement: الرصيد النهائي = 7,000');
}


console.log('\n' + '═'.repeat(60));
console.log(' سيناريو 6: دفعة مقدمة فقط بدون فاتورة');
console.log('═'.repeat(60));
{
  const events = [
    { type: 'advance_payment', amount: 5000, date: '2026-01-01' },
  ];

  const dbBalance = simulateBackendBalance(events);
  const stmt = simulateStatementPage(events);

  console.log(`  DB balance: ${dbBalance}`);
  console.log(`  Statement final balance: ${stmt.finalBalance}`);
  console.log('');
  assert(dbBalance === -5000, 'DB: الرصيد = -5,000 (رصيد مقدم)');
  assert(stmt.finalBalance === -5000, 'Statement: الرصيد النهائي = -5,000 (رصيد مقدم)');
}


console.log('\n' + '═'.repeat(60));
console.log(' سيناريو 7: فاتورة مدفوعة بالكامل كاش');
console.log('═'.repeat(60));
{
  const events = [
    { type: 'invoice', total: 10000, paid: 10000, paidFromCredit: 0, date: '2026-01-01' },
  ];

  const dbBalance = simulateBackendBalance(events);
  const stmt = simulateStatementPage(events);

  console.log(`  DB balance: ${dbBalance}`);
  console.log(`  Statement final balance: ${stmt.finalBalance}`);
  console.log('');
  assert(dbBalance === 0, 'DB: الرصيد = 0 (مدفوعة كاملة)');
  assert(stmt.finalBalance === 0, 'Statement: الرصيد النهائي = 0');
}


console.log('\n' + '═'.repeat(60));
console.log(' سيناريو 8: دفعتين مقدمتين + فاتورة تستخدم جزء');
console.log('═'.repeat(60));
{
  const events = [
    { type: 'advance_payment', amount: 5000, date: '2026-01-01' },
    { type: 'advance_payment', amount: 5000, date: '2026-01-02' },
    { type: 'invoice', total: 8000, paid: 8000, paidFromCredit: 8000, date: '2026-01-03' },
  ];

  const dbBalance = simulateBackendBalance(events);
  const stmt = simulateStatementPage(events);

  console.log(`  DB balance: ${dbBalance}`);
  console.log(`  Statement final balance: ${stmt.finalBalance}`);
  console.log('');
  assert(dbBalance === -2000, 'DB: الرصيد = -2,000 (لسه باقي 2,000 رصيد مقدم)');
  assert(stmt.finalBalance === -2000, `Statement: الرصيد النهائي = -2,000 (فعلي: ${stmt.finalBalance})`);
}


console.log('\n' + '═'.repeat(60));
console.log(' سيناريو 9: مرتجع كامل بدون كاش (خصم من الرصيد)');
console.log('═'.repeat(60));
{
  const events = [
    { type: 'invoice', total: 10000, paid: 0, paidFromCredit: 0, date: '2026-01-01' },
    { type: 'return', total: 10000, refundCash: 0, date: '2026-01-02' },
  ];

  const dbBalance = simulateBackendBalance(events);
  const stmt = simulateStatementPage(events);

  console.log(`  DB balance: ${dbBalance}`);
  console.log(`  Statement final balance: ${stmt.finalBalance}`);
  console.log('');
  assert(dbBalance === 0, 'DB: الرصيد = 0 (المرتجع ألغى الفاتورة)');
  assert(stmt.finalBalance === 0, `Statement: الرصيد النهائي = 0 (فعلي: ${stmt.finalBalance})`);
}


// ═══════════════════════════════════════════════════════
//  SUMMARY
// ═══════════════════════════════════════════════════════
console.log('\n' + '═'.repeat(60));
console.log(` النتيجة النهائية: ${passedTests}/${totalTests} اختبار نجح`);
if (passedTests === totalTests) {
  console.log(' 🎉 كل الاختبارات نجحت!');
} else {
  console.log(` ⚠️  ${totalTests - passedTests} اختبار فشل!`);
}
console.log('═'.repeat(60) + '\n');
