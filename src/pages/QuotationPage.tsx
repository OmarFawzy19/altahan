import { printWhenReady } from '@/lib/print';
// ⚠️ FEATURE 4: عرض سعر — Fully Isolated
// Does NOT affect: inventory, wallet, profit, or any existing logic.

import { useState, useEffect } from 'react';
import { QuotationsAPI, InventoryAPI, Quotation, QuotationItem, InventoryItem } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { Plus, Trash2, FileText, Save, ChevronDown, ChevronUp, Printer, Download, ImageDown, Share2 } from 'lucide-react';
import { shareHtml, canShare } from '@/lib/share';
import { toast } from 'sonner';
import { useCompanySettings, bannerSrc, esc } from '@/lib/company';

export default function QuotationPage() {
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const company = useCompanySettings();
  const companyHeaderHtml = `
              <div style="font-size:18px;font-weight:700;color:#2a211b;margin-top:4px">${esc(company.name)}</div>
              ${company.address ? `<div style="font-size:13px;color:#444">${esc(company.address)}</div>` : ''}
              ${company.phones ? `<div style="font-size:13px;font-weight:700;color:#2a211b">هاتف: ${esc(company.phones)}</div>` : ''}
              ${company.extra ? `<div style="font-size:13px;color:#444">${esc(company.extra)}</div>` : ''}`;
  const companyFooterHtml = company.footer
    ? `<div style="margin-top:28px;padding-top:12px;border-top:1px solid #e0e0e0;text-align:center;font-size:14px;color:#666">${esc(company.footer)}</div>`
    : '';
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form state
  const [customerName, setCustomerName] = useState('');
  const [note, setNote] = useState('');
  const [discount, setDiscount] = useState('');
  const [items, setItems] = useState<QuotationItem[]>([]);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [qty, setQty] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');

  // UI
  const [formOpen, setFormOpen] = useState(true);

  const load = async () => {
    setLoading(true);
    const [qs, inv] = await Promise.all([QuotationsAPI.list(), InventoryAPI.list()]);
    setQuotations(qs);
    setInventory(inv);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  // When product selected from inventory, auto-fill price
  const handleProductSelect = (productName: string) => {
    setSelectedProduct(productName);
    const found = inventory.find(i => i.name === productName);
    if (found) setUnitPrice(String(found.salePrice));
  };

  const addItem = () => {
    const name = selectedProduct.trim();
    const quantity = Number(qty) || 1;
    const price = Number(unitPrice) || 0;
    if (!name || price <= 0) return;

    setItems(prev => {
      const existingItemIndex = prev.findIndex(item => item.product_name === name && item.unit_price === price);
      if (existingItemIndex > -1) {
        const newItems = [...prev];
        const existingItem = newItems[existingItemIndex];
        const newQuantity = existingItem.quantity + quantity;
        newItems[existingItemIndex] = {
          ...existingItem,
          quantity: newQuantity,
          total: newQuantity * existingItem.unit_price
        };
        return newItems;
      }
      return [...prev, {
        product_name: name,
        quantity,
        unit_price: price,
        total: quantity * price,
      }];
    });

    setSelectedProduct('');
    setQty('1');
    setUnitPrice('');
  };

  const removeItem = (idx: number) => {
    setItems(prev => prev.filter((_, i) => i !== idx));
  };

  // Local total
  const subtotal = items.reduce((s, i) => s + i.total, 0);
  const discountPercent = Math.min(100, Math.max(0, Number(discount) || 0));
  const discountAmount = subtotal * (discountPercent / 100);
  const localTotal = Math.max(0, subtotal - discountAmount);

  const handleSave = async () => {
    if (items.length === 0) {
      toast.error('يجب إضافة منتج واحد على الأقل');
      return;
    }
    setSaving(true);
    try {
      await QuotationsAPI.add({ customer_name: customerName, items, note, subtotal, discount: discountAmount });
      toast.success('تم حفظ عرض السعر بنجاح');
      setCustomerName('');
      setNote('');
      setDiscount('');
      setItems([]);
      await load();
    } catch (e: any) {
      toast.error(e.message || 'فشل الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await QuotationsAPI.delete(id);
    await load();
    toast.success('تم حذف عرض السعر');
  };

  // ── Print a single quotation ──
  const handlePrintQuotation = (q: Quotation) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const itemsHtml = q.items.map((item, idx) => `
      <tr style="background:${idx % 2 === 1 ? '#f2f2f2' : 'white'};page-break-inside:avoid">
        <td style="padding:8px;border:1px solid #000;font-weight:600;word-break:break-word">${item.product_name}</td>
        <td style="padding:8px;border:1px solid #000;text-align:center;font-weight:600">${item.quantity}</td>
        <td style="padding:8px;border:1px solid #000;text-align:center;font-weight:600">${formatCurrency(item.unit_price)}</td>
        <td style="padding:8px;border:1px solid #000;text-align:right;font-weight:600">${formatCurrency(item.total)}</td>
      </tr>
    `).join('');

    printWindow.document.write(`
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8" />
        <base href="${window.location.href.split('#')[0]}" />
        <title>عرض سعر رقم ${q.number}</title>
        <link href="https://fonts.googleapis.com/css2?family=Readex+Pro:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <style>
          * { margin:0; padding:0; box-sizing:border-box; }
          body { font-family:'Readex Pro',Tahoma,sans-serif; direction:rtl; padding:40px; color:#1a1a2e; }
          .invoice-container { max-width:780px; margin:0 auto; }
          table { width:100%; border-collapse:collapse; margin-bottom:24px; font-size:17px; border:1px solid #000; }
          thead th { background:#ffffffff; color:#000; padding:8px; text-align:center; font-weight:700; border:1px solid #000; }
          @media print { body { padding:20px; } }
        </style>
      </head>
      <body>
        <div class="invoice-container">
          <img src="${bannerSrc(company)}" alt="" style="width:100%;height:auto;display:block;margin-bottom:20px;border-radius:8px" />
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:32px;padding-bottom:20px;border-bottom:3px solid #2a211b">
            <div style="text-align:right;display:flex;flex-direction:column;gap:4px;width:200px">
${companyHeaderHtml}
              <div style="font-size:13px;color:#444">عرض سعر رقم: ${q.number}</div>
              <div style="font-size:13px;color:#444">التاريخ: ${formatDate(q.date)}</div>
            </div>
            <div style="text-align:center;flex:1">
              <div style="font-size:22px;font-weight:700;color:#2a211b;margin-top:8px">عرض سعر</div>
            </div>
            <div style="width:200px"></div>
          </div>

          <div style="background:#f8f9fa;padding:16px;border-radius:8px;margin-bottom:24px">
            <strong style="color:#2a211b;font-size:16px">العميل: </strong>
            <span style="font-size:16px;font-weight:700">${q.customer_name || '___________'}</span>
            ${q.note ? `<div style="margin-top:8px;font-size:14px;color:#666">ملاحظة: ${q.note}</div>` : ''}
          </div>

          <table>
            <thead>
              <tr>
                <th style="padding:8px;text-align:center;border:1px solid #000">المنتج</th>
                <th style="padding:8px;text-align:center;border:1px solid #000">الكمية</th>
                <th style="padding:8px;text-align:center;border:1px solid #000">السعر</th>
                <th style="padding:8px;text-align:right;border:1px solid #000">الإجمالي</th>
              </tr>
            </thead>
            <tbody>${itemsHtml}</tbody>
          </table>

          <div style="margin-right:auto;width:280px">
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #eee;font-size:15px">
              <span>الإجمالي</span><span>${formatCurrency(q.subtotal || q.total)}</span>
            </div>
            ${(q.discount || 0) > 0 ? `
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #eee;font-size:15px">
              <span>الخصم</span><span>${formatCurrency(q.discount!)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:2px solid #2a211b;font-size:18px;font-weight:700;color:#2a211b">
              <span>السعر بعد الخصم</span><span>${formatCurrency(q.total)}</span>
            </div>
            ` : `
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:2px solid #2a211b;font-size:18px;font-weight:700;color:#2a211b">
              <span>الإجمالي الكلي</span><span>${formatCurrency(q.total)}</span>
            </div>
            `}
          </div>
          ${companyFooterHtml}
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWhenReady(printWindow);
  };

  // ── Download PDF via Electron (fallback to print) ──
  const [generatingPDF, setGeneratingPDF] = useState<string | null>(null);

  // mode: save as PDF/image, or open the Windows Share sheet with it.
  const handleDownloadPDF = async (q: Quotation, mode: 'pdf' | 'image' | 'share-pdf' | 'share-image' = 'pdf') => {
    const asImage = mode === 'image';
    if (!window.electronAPI?.printToPDF) {
      handlePrintQuotation(q);
      return;
    }
    setGeneratingPDF(q.id);

    const itemsHtml = q.items.map((item, idx) => `
      <tr style="background:${idx % 2 === 1 ? '#f2f2f2' : 'white'};page-break-inside:avoid">
        <td style="padding:8px;border:1px solid #000;font-weight:600;word-break:break-word">${item.product_name}</td>
        <td style="padding:8px;border:1px solid #000;text-align:center;font-weight:600">${item.quantity}</td>
        <td style="padding:8px;border:1px solid #000;text-align:center;font-weight:600">${formatCurrency(item.unit_price)}</td>
        <td style="padding:8px;border:1px solid #000;text-align:right;font-weight:600">${formatCurrency(item.total)}</td>
      </tr>
    `).join('');

    const html = `
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8" />
        <base href="${window.location.href.split('#')[0]}" />
        <title>عرض سعر رقم ${q.number}</title>
        <link href="https://fonts.googleapis.com/css2?family=Readex+Pro:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <style>
          * { margin:0; padding:0; box-sizing:border-box; }
          body { font-family:'Readex Pro',Tahoma,sans-serif; direction:rtl; padding:40px; color:#1a1a2e; }
          .invoice-container { max-width:780px; margin:0 auto; }
          table { width:100%; border-collapse:collapse; margin-bottom:24px; font-size:17px; border:1px solid #000; }
          thead th { background:#ffffffff; color:#000; padding:8px; text-align:center; font-weight:700; border:1px solid #000; }
        </style>
      </head>
      <body>
        <div class="invoice-container">
          <img src="${bannerSrc(company)}" alt="" style="width:100%;height:auto;display:block;margin-bottom:20px;border-radius:8px" />
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:32px;padding-bottom:20px;border-bottom:3px solid #2a211b">
            <div style="text-align:right;display:flex;flex-direction:column;gap:4px;width:200px">
${companyHeaderHtml}
              <div style="font-size:13px;color:#444">عرض سعر رقم: ${q.number}</div>
              <div style="font-size:13px;color:#444">التاريخ: ${formatDate(q.date)}</div>
            </div>
            <div style="text-align:center;flex:1">
              <div style="font-size:22px;font-weight:700;color:#2a211b;margin-top:8px">عرض سعر</div>
            </div>
            <div style="width:200px"></div>
          </div>

          <div style="background:#f8f9fa;padding:16px;border-radius:8px;margin-bottom:24px">
            <strong style="color:#2a211b;font-size:16px">العميل: </strong>
            <span style="font-size:16px;font-weight:700">${q.customer_name || '___________'}</span>
            ${q.note ? `<div style="margin-top:8px;font-size:14px;color:#666">ملاحظة: ${q.note}</div>` : ''}
          </div>

          <table>
            <thead>
              <tr>
                <th style="padding:8px;text-align:center;border:1px solid #000">المنتج</th>
                <th style="padding:8px;text-align:center;border:1px solid #000">الكمية</th>
                <th style="padding:8px;text-align:center;border:1px solid #000">السعر</th>
                <th style="padding:8px;text-align:right;border:1px solid #000">الإجمالي</th>
              </tr>
            </thead>
            <tbody>${itemsHtml}</tbody>
          </table>

          <div style="margin-right:auto;width:280px">
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #eee;font-size:15px">
              <span>الإجمالي</span><span>${formatCurrency(q.subtotal || q.total)}</span>
            </div>
            ${(q.discount || 0) > 0 ? `
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #eee;font-size:15px">
              <span>الخصم</span><span>${formatCurrency(q.discount!)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:2px solid #2a211b;font-size:18px;font-weight:700;color:#2a211b">
              <span>السعر بعد الخصم</span><span>${formatCurrency(q.total)}</span>
            </div>
            ` : `
            <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:2px solid #2a211b;font-size:18px;font-weight:700;color:#2a211b">
              <span>الإجمالي الكلي</span><span>${formatCurrency(q.total)}</span>
            </div>
            `}
          </div>
          ${companyFooterHtml}
        </div>
      </body></html>`;

    if (mode === 'share-pdf' || mode === 'share-image') {
      await shareHtml(html, `عرض_سعر_${q.number}`, mode === 'share-pdf' ? 'pdf' : 'image');
      setGeneratingPDF(null);
      return;
    }

    try {
      const result = asImage && window.electronAPI.saveAsImage
        ? await window.electronAPI.saveAsImage(html, `عرض_سعر_${q.number}`)
        : await window.electronAPI.printToPDF(html);
      if (result.success) toast.success(asImage ? 'تم حفظ الصورة بنجاح' : 'تم حفظ PDF بنجاح');
      else if (result.error) toast.error(result.error);
    } catch {
      toast.error('حدث خطأ أثناء إنشاء PDF');
    } finally {
      setGeneratingPDF(null);
    }
  };

  return (
    <div>
      {/* Page Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <FileText className="w-6 h-6 text-primary" />
          <h1 className="text-2xl font-semibold text-foreground">عرض سعر</h1>
        </div>
        <Button variant="outline" size="sm" onClick={() => setFormOpen(v => !v)}>
          {formOpen ? <ChevronUp className="w-4 h-4 ml-1" /> : <ChevronDown className="w-4 h-4 ml-1" />}
          {formOpen ? 'إخفاء النموذج' : 'نموذج جديد'}
        </Button>
      </div>

      {/* ── New Quotation Form ── */}
      {formOpen && (
        <Card className="mb-6">
          <CardContent className="p-5 space-y-4">
            <h2 className="text-lg font-semibold border-b border-border pb-2">إنشاء عرض سعر جديد</h2>

            {/* Customer & Note */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label>اسم العميل (اختياري)</Label>
                <Input
                  value={customerName}
                  onChange={e => setCustomerName(e.target.value)}
                  placeholder="اسم العميل"
                />
              </div>
              <div>
                <Label>ملاحظة</Label>
                <Input
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  placeholder="ملاحظة اختيارية"
                />
              </div>
            </div>

            {/* Add Item Row */}
            <div className="border border-border rounded-md p-4 space-y-3">
              <p className="text-sm font-medium text-muted-foreground">إضافة منتج</p>
              <div className="flex flex-wrap gap-3 items-end">
                {/* Product selector: from inventory or free-text */}
                <div className="flex-1 min-w-[160px]">
                  <Label>المنتج</Label>
                  <select
                    className="w-full border rounded bg-transparent p-2 text-sm"
                    value={selectedProduct}
                    onChange={e => handleProductSelect(e.target.value)}
                  >
                    <option value="">اختر من المخزن...</option>
                    {inventory.map(i => (
                      <option key={i.id} value={i.name}>{i.name}</option>
                    ))}
                  </select>
                </div>

                {/* Free-text product name override */}
                <div className="flex-1 min-w-[140px]">
                  <Label>أو اكتب اسم المنتج</Label>
                  <Input
                    value={selectedProduct}
                    onChange={e => setSelectedProduct(e.target.value)}
                    placeholder="اسم المنتج"
                  />
                </div>

                <div className="w-24">
                  <Label>الكمية</Label>
                  <Input
                    type="number"
                    min="1"
                    value={qty}
                    onChange={e => setQty(e.target.value)}
                  />
                </div>
                <div className="w-32">
                  <Label>سعر الوحدة</Label>
                  <Input
                    type="number"
                    min="0"
                    value={unitPrice}
                    onChange={e => setUnitPrice(e.target.value)}
                    placeholder="0"
                  />
                </div>
                <Button type="button" onClick={addItem} className="gap-1">
                  <Plus className="w-4 h-4" />
                  إضافة
                </Button>
              </div>
            </div>

            {/* Items Table */}
            {items.length > 0 && (
              <div className="rounded-md border border-border overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-right">المنتج</TableHead>
                      <TableHead className="text-right">الكمية</TableHead>
                      <TableHead className="text-right">سعر الوحدة</TableHead>
                      <TableHead className="text-right">الإجمالي</TableHead>
                      <TableHead className="text-right"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((item, idx) => (
                      <TableRow key={idx}>
                        <TableCell>{item.product_name}</TableCell>
                        <TableCell>{item.quantity}</TableCell>
                        <TableCell>{formatCurrency(item.unit_price)}</TableCell>
                        <TableCell className="font-medium">{formatCurrency(item.total)}</TableCell>
                        <TableCell>
                          <Button variant="ghost" size="icon" onClick={() => removeItem(idx)}>
                            <Trash2 className="w-4 h-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <div className="p-4 border-t border-border space-y-3">
                  <div className="flex justify-between text-base"><span>المجموع الفرعي</span><span>{formatCurrency(subtotal)}</span></div>
                  <div>
                    <Label>نسبة الخصم (%)</Label>
                    <Input value={discount} onChange={e => { const v = Number(e.target.value); if (e.target.value === '' || (v >= 0 && v <= 100)) setDiscount(e.target.value); }} type="number" min="0" max="100" placeholder="0" />
                  </div>
                  {discountAmount > 0 && <div className="flex justify-between text-sm text-muted-foreground"><span>الخصم ({discountPercent}%)</span><span>- {formatCurrency(discountAmount)}</span></div>}
                  <div className="flex justify-between text-lg font-bold"><span>الإجمالي</span><span className="text-primary">{formatCurrency(localTotal)}</span></div>
                </div>
              </div>
            )}

            <Button
              onClick={handleSave}
              disabled={saving || items.length === 0}
              className="w-full gap-2"
            >
              <Save className="w-4 h-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ عرض السعر'}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* ── Saved Quotations List ── */}
      <h2 className="text-lg font-semibold mb-3">عروض الأسعار المحفوظة</h2>
      {loading ? (
        <p className="text-muted-foreground text-center py-8">جاري التحميل...</p>
      ) : quotations.length === 0 ? (
        <Card className="border-2 border-dashed shadow-none">
          <CardContent className="py-12 text-center text-muted-foreground">
            لا توجد عروض أسعار حتى الآن
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {quotations.map(q => (
            <Card key={q.id} className="shadow-sm">
              <CardContent className="p-4">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">#{q.number}</Badge>
                      <span className="font-semibold text-foreground">
                        {q.customer_name || 'عميل غير محدد'}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      {formatDate(q.date)}
                      {q.note && <> • {q.note}</>}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="font-bold text-primary text-lg">{formatCurrency(q.total)}</p>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="طباعة"
                      onClick={() => handlePrintQuotation(q)}
                    >
                      <Printer className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="تحميل PDF"
                      disabled={generatingPDF === q.id}
                      onClick={() => handleDownloadPDF(q)}
                      aria-label="تحميل PDF"
                    >
                      <Download className="w-4 h-4" />
                    </Button>
                    {window.electronAPI?.saveAsImage && (
                      <Button
                        variant="ghost"
                        size="icon"
                        title="حفظ صورة"
                        aria-label="حفظ صورة"
                        disabled={generatingPDF === q.id}
                        onClick={() => handleDownloadPDF(q, 'image')}
                      >
                        <ImageDown className="w-4 h-4" />
                      </Button>
                    )}
                    {canShare() && (
                      <>
                        <Button variant="ghost" size="icon" title="مشاركة صورة" aria-label="مشاركة صورة" disabled={generatingPDF === q.id} onClick={() => handleDownloadPDF(q, 'share-image')}>
                          <Share2 className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="مشاركة PDF" aria-label="مشاركة PDF" disabled={generatingPDF === q.id} onClick={() => handleDownloadPDF(q, 'share-pdf')}>
                          <FileText className="w-4 h-4" />
                        </Button>
                      </>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete(q.id)}
                    >
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  </div>
                </div>

                {/* Items breakdown */}
                {q.items && q.items.length > 0 && (
                  <div className="border border-border rounded-md overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-right text-xs py-2">المنتج</TableHead>
                          <TableHead className="text-right text-xs py-2">الكمية</TableHead>
                          <TableHead className="text-right text-xs py-2">سعر الوحدة</TableHead>
                          <TableHead className="text-right text-xs py-2">الإجمالي</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {q.items.map((item, idx) => (
                          <TableRow key={idx}>
                            <TableCell className="py-2 text-sm">{item.product_name}</TableCell>
                            <TableCell className="py-2 text-sm">{item.quantity}</TableCell>
                            <TableCell className="py-2 text-sm">{formatCurrency(item.unit_price)}</TableCell>
                            <TableCell className="py-2 text-sm font-medium">{formatCurrency(item.total)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
