/**
 * Integration Test — Reversible Delete
 * بيتصل بالسيرفر الفعلي ويجرب كل عمليات الحذف
 * 
 * شغّل الـ backend أولاً، ثم:
 *   node test_delete_integration.js
 */

const BASE = 'http://localhost:3001/api';

let passed = 0;
let failed = 0;

// ── Helpers ──────────────────────────────────────────────────────────────────
async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok && method !== 'DELETE') throw new Error(json.error || `HTTP ${res.status}`);
  return { ok: res.ok, status: res.status, data: json };
}

function assert(condition, label, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ✅ ${label}`);
  } else {
    failed++;
    console.log(`  ❌ ${label}${detail ? ' — ' + detail : ''}`);
  }
}

function section(title) {
  console.log('\n' + '═'.repeat(60));
  console.log(` ${title}`);
  console.log('═'.repeat(60));
}

// ── Snapshot Helpers ──────────────────────────────────────────────────────────
async function getWalletBalance() {
  const { data } = await api('GET', '/wallet');
  return data.balance;
}

async function getCustomerBalance(id) {
  const { data } = await api('GET', '/customers');
  const c = data.find(x => x.id === id);
  return c ? c.balance : null;
}

async function getSupplierBalance(id) {
  const { data } = await api('GET', '/suppliers');
  const s = data.find(x => x.id === id);
  return s ? s.balance : null;
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function run() {
  console.log('\n🚀 بدء اختبارات الحذف المعكوس...\n');

  // ── 0. Get existing data ──────────────────────────────────────────────────
  let customers, suppliers;
  try {
    ({ data: customers } = await api('GET', '/customers'));
    ({ data: suppliers } = await api('GET', '/suppliers'));
  } catch (e) {
    console.error('❌ السيرفر مش شغّال! شغّل الـ backend أولاً.\n', e.message);
    process.exit(1);
  }

  if (!customers.length || !suppliers.length) {
    console.log('⚠️  مفيش عملاء أو موردين في الداتا. الاختبارات محتاجة بيانات.');
    process.exit(0);
  }

  const customer = customers[0];
  const supplier = suppliers[0];
  console.log(`  📌 العميل: ${customer.name} (id: ${customer.id})`);
  console.log(`  📌 المورّد: ${supplier.name} (id: ${supplier.id})`);


  // ══════════════════════════════════════════════════════════════
  section('اختبار 1: حذف دفعة عميل — يجب أن يعكس الـ Wallet والرصيد');
  // ══════════════════════════════════════════════════════════════
  {
    const walletBefore = await getWalletBalance();
    const customerBalBefore = await getCustomerBalance(customer.id);
    const amount = 500;

    // Add payment
    const { data: payment } = await api('POST', '/payments', {
      date: new Date().toISOString(),
      entityType: 'customer',
      entityId: customer.id,
      entityName: customer.name,
      amount,
    });
    assert(!!payment.id, 'إنشاء الدفعة نجح');

    const walletAfterAdd = await getWalletBalance();
    const customerBalAfterAdd = await getCustomerBalance(customer.id);
    assert(Math.abs(walletAfterAdd - walletBefore - amount) < 0.01, `الـ Wallet زاد بـ ${amount}`);
    assert(Math.abs(customerBalAfterAdd - customerBalBefore + amount) < 0.01, `رصيد العميل نقص بـ ${amount}`);

    // Delete payment
    const { ok, data: delResult } = await api('DELETE', `/payments/${payment.id}`);
    assert(ok, 'حذف الدفعة نجح', delResult.error);

    const walletAfterDel = await getWalletBalance();
    const customerBalAfterDel = await getCustomerBalance(customer.id);
    assert(Math.abs(walletAfterDel - walletBefore) < 0.01, `الـ Wallet رجع لقيمته الأصلية (${walletBefore})`, `فعلي: ${walletAfterDel}`);
    assert(Math.abs(customerBalAfterDel - customerBalBefore) < 0.01, `رصيد العميل رجع لقيمته الأصلية (${customerBalBefore})`, `فعلي: ${customerBalAfterDel}`);
  }


  // ══════════════════════════════════════════════════════════════
  section('اختبار 2: حذف دفعة مورّد — يجب أن يعكس الـ Wallet والرصيد');
  // ══════════════════════════════════════════════════════════════
  {
    const walletBefore = await getWalletBalance();
    const supplierBalBefore = await getSupplierBalance(supplier.id);
    const amount = 300;

    const { data: payment } = await api('POST', '/payments', {
      date: new Date().toISOString(),
      entityType: 'supplier',
      entityId: supplier.id,
      entityName: supplier.name,
      amount,
      paymentSource: 'wallet',
    });
    assert(!!payment.id, 'إنشاء دفعة مورّد نجح');

    const walletAfterAdd = await getWalletBalance();
    assert(Math.abs(walletAfterAdd - walletBefore + amount) < 0.01, `الـ Wallet نقص بـ ${amount}`);

    const { ok, data: delResult } = await api('DELETE', `/payments/${payment.id}`);
    assert(ok, 'حذف دفعة المورّد نجح', delResult.error);

    const walletAfterDel = await getWalletBalance();
    const supplierBalAfterDel = await getSupplierBalance(supplier.id);
    assert(Math.abs(walletAfterDel - walletBefore) < 0.01, `الـ Wallet رجع (${walletBefore})`, `فعلي: ${walletAfterDel}`);
    assert(Math.abs(supplierBalAfterDel - supplierBalBefore) < 0.01, `رصيد المورّد رجع (${supplierBalBefore})`, `فعلي: ${supplierBalAfterDel}`);
  }


  // ══════════════════════════════════════════════════════════════
  section('اختبار 3: حذف مصروف — يجب أن يرجع المبلغ للـ Wallet');
  // ══════════════════════════════════════════════════════════════
  {
    const walletBefore = await getWalletBalance();
    const amount = 200;

    const { data: expense } = await api('POST', '/expenses', {
      category: 'اختبار',
      amount,
      note: 'مصروف تجريبي للحذف',
    });
    assert(!!expense.id, 'إنشاء المصروف نجح');

    const walletAfterAdd = await getWalletBalance();
    assert(Math.abs(walletAfterAdd - walletBefore + amount) < 0.01, `الـ Wallet نقص بـ ${amount}`);

    const { ok, data: delResult } = await api('DELETE', `/expenses/${expense.id}`);
    assert(ok, 'حذف المصروف نجح', delResult.error);

    const walletAfterDel = await getWalletBalance();
    assert(Math.abs(walletAfterDel - walletBefore) < 0.01, `الـ Wallet رجع (${walletBefore})`, `فعلي: ${walletAfterDel}`);
  }


  // ══════════════════════════════════════════════════════════════
  section('اختبار 4: حذف فاتورة بيع — يعكس الـ Wallet والمخزون والرصيد');
  // ══════════════════════════════════════════════════════════════
  {
    // Get inventory items
    const { data: inventory } = await api('GET', '/inventory');
    if (!inventory.length) {
      console.log('  ⚠️  مفيش مخزون — تخطي اختبار الفاتورة');
    } else {
      const item = inventory[0];
      const walletBefore = await getWalletBalance();
      const customerBalBefore = await getCustomerBalance(customer.id);
      const stockBefore = item.quantity;

      const invoiceTotal = item.salePrice * 1;
      const paid = invoiceTotal; // fully paid

      const { data: nextNum } = await api('GET', '/invoices/next-number/sale');
      const { data: invoice } = await api('POST', '/invoices', {
        number: nextNum.number,
        type: 'sale',
        date: new Date().toISOString(),
        entityId: customer.id,
        entityName: customer.name,
        items: [{ productId: item.id, productName: item.name, quantity: 1, unitPrice: item.salePrice, total: invoiceTotal }],
        total: invoiceTotal,
        subtotal: invoiceTotal,
        discount: 0,
        paid,
        remaining: 0,
        status: 'مكتملة',
        paidFromCredit: 0,
      });
      assert(!!invoice.id, 'إنشاء فاتورة بيع نجح');

      // Check wallet increased
      const walletAfterAdd = await getWalletBalance();
      assert(Math.abs(walletAfterAdd - walletBefore - paid) < 0.01, `الـ Wallet زاد بـ ${paid}`);

      // Check stock decreased
      const { data: invAfter } = await api('GET', '/inventory');
      const itemAfter = invAfter.find(x => x.id === item.id);
      assert(itemAfter.quantity === stockBefore - 1, `المخزون نقص بـ 1 (${stockBefore} → ${itemAfter.quantity})`);

      // Delete invoice
      const { ok, data: delResult } = await api('DELETE', `/invoices/${invoice.id}`);
      assert(ok, 'حذف الفاتورة نجح', delResult.error);

      // Check wallet reversed
      const walletAfterDel = await getWalletBalance();
      assert(Math.abs(walletAfterDel - walletBefore) < 0.01, `الـ Wallet رجع (${walletBefore})`, `فعلي: ${walletAfterDel}`);

      // Check stock restored
      const { data: invFinal } = await api('GET', '/inventory');
      const itemFinal = invFinal.find(x => x.id === item.id);
      assert(itemFinal.quantity === stockBefore, `المخزون رجع (${stockBefore})`, `فعلي: ${itemFinal.quantity}`);
    }
  }


  // ══════════════════════════════════════════════════════════════
  section('اختبار 5: منع حذف فاتورة عليها مرتجع');
  // ══════════════════════════════════════════════════════════════
  {
    const { data: invoices } = await api('GET', '/invoices');
    // Find an invoice that has a linked return
    const { data: allInvoices } = await api('GET', '/invoices');
    const returnInvoices = allInvoices.filter(inv => inv.status === 'مرتجع' && inv.originalInvoiceId);
    
    if (!returnInvoices.length) {
      console.log('  ⚠️  مفيش مرتجعات في الداتا — تخطي هذا الاختبار');
    } else {
      const originalId = returnInvoices[0].originalInvoiceId;
      const { ok, status, data } = await api('DELETE', `/invoices/${originalId}`);
      assert(!ok && status === 400, 'السيرفر رفض الحذف (400) بسبب مرتجع مرتبط', data.error);
      assert(data.error && data.error.includes('مرتجع'), `رسالة الخطأ واضحة: "${data.error}"`);
    }
  }


  // ══════════════════════════════════════════════════════════════
  section('اختبار 6: حذف دفعة مكررة (المشكلة الأصلية)');
  // ══════════════════════════════════════════════════════════════
  {
    const walletBefore = await getWalletBalance();
    const customerBalBefore = await getCustomerBalance(customer.id);
    const amount = 1000;

    // Simulate: record same payment TWICE by mistake
    const { data: p1 } = await api('POST', '/payments', {
      date: new Date().toISOString(), entityType: 'customer',
      entityId: customer.id, entityName: customer.name, amount,
    });
    const { data: p2 } = await api('POST', '/payments', {
      date: new Date().toISOString(), entityType: 'customer',
      entityId: customer.id, entityName: customer.name, amount,
    });
    assert(!!p1.id && !!p2.id, 'تم تسجيل نفس الدفعة مرتين (محاكاة الغلط)');

    const walletAfterDouble = await getWalletBalance();
    const customerBalAfterDouble = await getCustomerBalance(customer.id);
    assert(Math.abs(walletAfterDouble - walletBefore - amount * 2) < 0.01, `الـ Wallet زاد ضعف المبلغ (${amount * 2})`);

    // Fix: delete the duplicate
    const { ok } = await api('DELETE', `/payments/${p2.id}`);
    assert(ok, 'حذف الدفعة المكررة نجح');

    const walletAfterFix = await getWalletBalance();
    const customerBalAfterFix = await getCustomerBalance(customer.id);
    assert(Math.abs(walletAfterFix - walletBefore - amount) < 0.01, `الـ Wallet رجع لقيمة دفعة واحدة فقط`, `فعلي: ${walletAfterFix}`);
    assert(Math.abs(customerBalAfterFix - customerBalBefore + amount) < 0.01, `رصيد العميل صح (دفعة واحدة فقط)`, `فعلي: ${customerBalAfterFix}`);

    // Cleanup: delete the first payment too
    await api('DELETE', `/payments/${p1.id}`);
    console.log('  🧹 تنظيف: حذف الدفعة الأولى التجريبية');
  }


  // ══════════════════════════════════════════════════════════════
  // RESULTS
  // ══════════════════════════════════════════════════════════════
  console.log('\n' + '═'.repeat(60));
  const total = passed + failed;
  console.log(` النتيجة: ${passed}/${total} اختبار نجح`);
  if (failed === 0) {
    console.log(' 🎉 كل الاختبارات نجحت! الحذف المعكوس يعمل بشكل صحيح.');
  } else {
    console.log(` ⚠️  ${failed} اختبار فشل!`);
  }
  console.log('═'.repeat(60) + '\n');
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(err => {
  console.error('❌ خطأ غير متوقع:', err.message);
  process.exit(1);
});
