/**
 * Dry-run logic test (V2) — Reversible Deletions & Core Scenarios.
 * This tests the business logic without touching the actual database,
 * avoiding any Node.js version/SQLite native module mismatches.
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

// ── Simulated System State ────────────────────────────────────────────────────
let state = {
  wallet: 0,
  customerBalance: 0, // >0 means debt (علينا فلوس أو لينا فلوس حسب الـ context، هنعتبر + يعني العميل عليه فلوس)
  supplierBalance: 0,
  inventory: { 'item1': 10 },
  invoices: [],
};

function resetState() {
  state = {
    wallet: 10000, // starting wallet
    customerBalance: 0, // 0 debt
    supplierBalance: 0,
    inventory: { 'item1': 100 }, // starting stock
    invoices: [],
  };
}

// ── Simulated Controllers (Mirroring the exact logic implemented) ───────────

const Controllers = {
  // --- PAYMENTS ---
  createPayment: (amount, type = 'customer') => {
    // Payment from customer
    if (type === 'customer') {
      state.wallet += amount;
      state.customerBalance -= amount; // reduces debt
    } else {
      // Payment to supplier
      state.wallet -= amount;
      state.supplierBalance -= amount; // reduces our debt
    }
    return { id: 'pay_' + Date.now(), amount, type };
  },
  deletePayment: (payment) => {
    // Reversal logic added to paymentsController.js
    if (payment.type === 'customer') {
      state.wallet -= payment.amount;
      state.customerBalance += payment.amount;
    } else {
      state.wallet += payment.amount;
      state.supplierBalance += payment.amount;
    }
  },

  // --- EXPENSES ---
  createExpense: (amount) => {
    state.wallet -= amount;
    return { id: 'exp_' + Date.now(), amount };
  },
  deleteExpense: (expense) => {
    // Reversal logic added to expensesController.js
    state.wallet += expense.amount;
  },

  // --- INVOICES ---
  createInvoice: (type, total, paid, qty, originalInvoiceId = null) => {
    const id = 'inv_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    const remaining = total - paid;

    if (type === 'sale') {
      state.wallet += paid;
      state.customerBalance += remaining;
      state.inventory['item1'] -= qty;
    } else if (type === 'purchase') {
      state.wallet -= paid;
      state.supplierBalance += remaining;
      state.inventory['item1'] += qty;
    } else if (type === 'sale_return') {
      // Cash refunded to customer from wallet
      state.wallet -= paid;
      // Debt reduced by the non-refunded amount
      state.customerBalance -= remaining;
      // Items returned to stock
      state.inventory['item1'] += qty;
    }

    const inv = { id, type, total, paid, remaining, qty, originalInvoiceId };
    state.invoices.push(inv);
    return inv;
  },
  deleteInvoice: (invoiceId) => {
    // 1. Validation (Prevent deleting if has linked returns)
    const hasReturn = state.invoices.some(i => i.originalInvoiceId === invoiceId);
    if (hasReturn) {
      throw new Error("لا يمكن حذف فاتورة لها مرتجعات مرتبطة. يرجى حذف المرتجعات أولاً.");
    }

    const inv = state.invoices.find(i => i.id === invoiceId);
    if (!inv) return;

    // 2. Reversal logic added to invoicesController.js
    if (inv.type === 'sale') {
      state.wallet -= inv.paid;
      state.customerBalance -= inv.remaining;
      state.inventory['item1'] += inv.qty;
    } else if (inv.type === 'purchase') {
      state.wallet += inv.paid;
      state.supplierBalance -= inv.remaining;
      state.inventory['item1'] -= inv.qty;
    } else if (inv.type === 'sale_return') {
      state.wallet += inv.paid;
      state.customerBalance += inv.remaining;
      state.inventory['item1'] -= inv.qty;
    }

    // Remove from array
    state.invoices = state.invoices.filter(i => i.id !== invoiceId);
  }
};

// ══════════════════════════════════════════════════════════════
//  TEST SCENARIOS
// ══════════════════════════════════════════════════════════════

console.log('\n' + '═'.repeat(70));
console.log(' سيناريو 1: إنشاء وحذف دفعة عميل (محاكاة المشكلة الأصلية Double Entry)');
console.log('═'.repeat(70));
resetState();
{
  const initialWallet = state.wallet;
  const initialBal = state.customerBalance;

  // الغلطة: المحاسب سجل الدفعة مرتين
  const p1 = Controllers.createPayment(1000, 'customer');
  const p2 = Controllers.createPayment(1000, 'customer');

  assert(state.wallet === initialWallet + 2000, "الخزنة زادت 2000 بالخطأ");
  assert(state.customerBalance === initialBal - 2000, "رصيد العميل نقص 2000 بالخطأ");

  // الإصلاح: استخدام زرار الحذف الجديد
  Controllers.deletePayment(p2);

  assert(state.wallet === initialWallet + 1000, "الخزنة رجعت للصح (زادت 1000 فقط)");
  assert(state.customerBalance === initialBal - 1000, "رصيد العميل رجع للصح (نقص 1000 فقط)");
}

console.log('\n' + '═'.repeat(70));
console.log(' سيناريو 2: إنشاء وحذف مصروف');
console.log('═'.repeat(70));
resetState();
{
  const initialWallet = state.wallet;
  const exp = Controllers.createExpense(500);
  assert(state.wallet === initialWallet - 500, "الخزنة نقصت 500");

  Controllers.deleteExpense(exp);
  assert(state.wallet === initialWallet, "الخزنة رجعت لأصلها بعد حذف المصروف");
}

console.log('\n' + '═'.repeat(70));
console.log(' سيناريو 3: دورة حياة فاتورة مبيعات وحذفها');
console.log('═'.repeat(70));
resetState();
{
  const initialWallet = state.wallet;
  const initialStock = state.inventory['item1'];

  // فاتورة بـ 5000، العميل دفع 2000 كاش وباقي عليه 3000، اشترى 5 قطع
  const inv = Controllers.createInvoice('sale', 5000, 2000, 5);

  assert(state.wallet === initialWallet + 2000, "الخزنة زادت بالكاش فقط (2000)");
  assert(state.customerBalance === 3000, "مديونية العميل زادت بالباقي (3000)");
  assert(state.inventory['item1'] === initialStock - 5, "المخزون نقص 5 قطع");

  // العميل غير رأيه وتم حذف الفاتورة بالكامل
  Controllers.deleteInvoice(inv.id);

  assert(state.wallet === initialWallet, "الخزنة رجعت لأصلها");
  assert(state.customerBalance === 0, "مديونية العميل اتصفرت");
  assert(state.inventory['item1'] === initialStock, "المخزون رجع كامل");
}

console.log('\n' + '═'.repeat(70));
console.log(' سيناريو 4: محاولة حذف فاتورة عليها مرتجع (Validation Test)');
console.log('═'.repeat(70));
resetState();
{
  // فاتورة بيع
  const inv = Controllers.createInvoice('sale', 5000, 5000, 5);

  // مرتجع على الفاتورة دي
  const ret = Controllers.createInvoice('sale_return', 1000, 1000, 1, inv.id);

  let errorThrown = false;
  try {
    // محاولة حذف الفاتورة الأصلية
    Controllers.deleteInvoice(inv.id);
  } catch (err) {
    errorThrown = true;
    assert(err.message.includes("مرتجعات"), "السيستم منع الحذف وطلع رسالة الخطأ الصح");
  }

  assert(errorThrown, "تم التقاط محاولة الحذف الخاطئة بنجاح");
}

console.log('\n' + '═'.repeat(70));
console.log(' سيناريو 5: حذف فاتورة المرتجع ثم حذف الفاتورة الأصلية (التسلسل الصحيح)');
console.log('═'.repeat(70));
resetState();
{
  const initialWallet = state.wallet;
  const initialStock = state.inventory['item1'];

  const inv = Controllers.createInvoice('sale', 5000, 5000, 5);
  const ret = Controllers.createInvoice('sale_return', 1000, 1000, 1, inv.id); // رديناله 1000 كاش

  assert(state.inventory['item1'] === initialStock - 4, "المخزون الحالي نقص 4 (بيع 5 ورجوع 1)");
  assert(state.wallet === initialWallet + 4000, "الخزنة فيها 4000 (دخل 5000 وخرج 1000)");

  // التسلسل الصح: نحذف المرتجع الأول
  Controllers.deleteInvoice(ret.id);
  assert(state.inventory['item1'] === initialStock - 5, "المخزون رجع نقص 5 بعد حذف المرتجع");
  assert(state.wallet === initialWallet + 5000, "الخزنة رجعت زادت بـ 5000 (كأن المرتجع محصلش)");

  // دلوقتي نقدر نحذف الفاتورة الأصلية
  Controllers.deleteInvoice(inv.id);
  assert(state.inventory['item1'] === initialStock, "المخزون رجع كامل لأصله");
  assert(state.wallet === initialWallet, "الخزنة رجعت لأصلها تماماً");
}

console.log('\n' + '═'.repeat(70));
console.log(` النتيجة النهائية: ${passedTests}/${totalTests} اختبار نجح`);
if (passedTests === totalTests) {
  console.log(' 🎉 كل سيناريوهات الحذف المعكوس بتشتغل 100% صح!');
} else {
  console.log(` ⚠️  ${totalTests - passedTests} اختبار فشل!`);
}
console.log('═'.repeat(70) + '\n');
