import { useState, useMemo, useEffect } from 'react';
import { SuppliersAPI, InvoicesAPI, Supplier, Invoice, ReturnSummary, ReturnSummaryItem } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { Undo2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import InvoicePreview from '@/components/InvoicePreview';
import DirectReturn from '@/components/DirectReturn';
import { cn } from '@/lib/utils';

export default function PurchaseReturnPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [returnSummary, setReturnSummary] = useState<ReturnSummary | null>(null);
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({}); // productId → qty
  const [paidCash, setPaidCash] = useState('');
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  // 'direct': return straight to a supplier from his products; 'invoice': from an original purchase invoice.
  const [mode, setMode] = useState<'direct' | 'invoice'>('direct');

  useEffect(() => {
    SuppliersAPI.list().then(setSuppliers);
  }, []);

  // When supplier changes, fetch their purchase invoices (non-returned)
  useEffect(() => {
    if (!supplierId) { setInvoices([]); setSelectedInvoiceId(''); setReturnSummary(null); return; }
    InvoicesAPI.list({ entityId: supplierId })
      .then(data => setInvoices(data.filter(inv => inv.type === 'purchase' && inv.status !== 'مرتجع')));
  }, [supplierId]);

  // When invoice selected, fetch its return summary
  useEffect(() => {
    if (!selectedInvoiceId) { setReturnSummary(null); setReturnQtys({}); setPaidCash(''); return; }
    setLoadingSummary(true);
    InvoicesAPI.getReturnSummary(selectedInvoiceId)
      .then(summary => {
        setReturnSummary(summary);
        const initial: Record<string, number> = {};
        summary.items.forEach(item => { initial[item.productId] = 0; });
        setReturnQtys(initial);
      })
      .catch(err => toast.error(err.message || 'فشل في جلب بيانات الفاتورة'))
      .finally(() => setLoadingSummary(false));
  }, [selectedInvoiceId]);

  const supplier = useMemo(() => suppliers.find(s => s.id === supplierId), [suppliers, supplierId]);
  const selectedInvoice = useMemo(() => invoices.find(i => i.id === selectedInvoiceId), [invoices, selectedInvoiceId]);

  const returnItems = useMemo(() => {
    if (!returnSummary) return [];
    return returnSummary.items
      .filter(item => (returnQtys[item.productId] || 0) > 0)
      .map(item => ({
        productId: item.productId,
        productName: item.productName,
        quantity: returnQtys[item.productId],
        unitPrice: item.effectivePrice,
        total: returnQtys[item.productId] * item.effectivePrice,
      }));
  }, [returnSummary, returnQtys]);

  const returnTotal = useMemo(() => returnItems.reduce((s, i) => s + i.total, 0), [returnItems]);
  const cashRefund = Number(paidCash) || 0;
  const deductFromBalance = returnTotal - cashRefund;

  const handleQtyChange = (productId: string, value: string, max: number) => {
    const n = Math.min(max, Math.max(0, Number(value) || 0));
    setReturnQtys(prev => ({ ...prev, [productId]: n }));
  };

  const handleSelectAll = () => {
    if (!returnSummary) return;
    const all: Record<string, number> = {};
    returnSummary.items.forEach(item => { all[item.productId] = item.maxReturnable; });
    setReturnQtys(all);
  };

  const handleSubmit = async () => {
    if (!supplier || !selectedInvoice || returnItems.length === 0) {
      toast.error('يرجى اختيار مورد وفاتورة وتحديد كميات للإرجاع');
      return;
    }
    if (cashRefund > returnTotal) {
      toast.error('المسترد كاش لا يمكن أن يتجاوز إجمالي المرتجع');
      return;
    }

    try {
      const { number } = await InvoicesAPI.getNextNumber('purchase');
      const invoice = await InvoicesAPI.add({
        number,
        type: 'purchase',
        date: new Date().toISOString(),
        entityId: supplier.id,
        entityName: supplier.name,
        items: returnItems,
        total: returnTotal,
        subtotal: returnTotal,
        discount: 0,
        paid: cashRefund,
        remaining: deductFromBalance,
        status: 'مرتجع',
        originalInvoiceId: selectedInvoice.id,
      } as any);

      toast.success('تم إنشاء فاتورة مرتجع المشتريات بنجاح');
      setPreviewInvoice(invoice);

      setSupplierId('');
      setSelectedInvoiceId('');
      setReturnSummary(null);
      setReturnQtys({});
      setPaidCash('');
    } catch (err: any) {
      toast.error(err.message || 'فشل في إنشاء فاتورة المرتجع');
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-2xl font-semibold text-foreground mb-6 flex items-center gap-2">
        <Undo2 className="w-6 h-6 text-warning" />
        مرتجع مشتريات
      </h1>

      <Card>
        <CardContent className="p-6 space-y-6">
          <div role="radiogroup" aria-label="نوع المرتجع" className="inline-flex rounded-lg border border-border p-1 bg-muted">
            {([['direct', 'مرتجع مباشر'], ['invoice', 'من فاتورة شراء']] as const).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => setMode(v)}
                className={cn('px-5 py-1.5 rounded-md text-sm font-semibold', mode === v ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')}>
                {label}
              </button>
            ))}
          </div>

          {mode === 'direct' ? (
            <DirectReturn kind="purchase" entities={suppliers}
              productsFor={id => (suppliers.find(x => x.id === id)?.products || []).map(p => ({ id: p.id, name: p.name, price: p.purchasePrice }))}
              onCreated={inv => { setPreviewInvoice(inv); SuppliersAPI.list().then(setSuppliers); }} />
          ) : (<>
          <div className="bg-warning/10 border border-warning/25 rounded-lg p-3">
            <p className="text-sm text-warning">
              اختر المورد، ثم الفاتورة الأصلية. ستظهر الأصناف بأسعارها الفعلية بعد الخصم.
            </p>
          </div>

          {/* Step 1: Supplier */}
          <div>
            <Label>اختر المورد</Label>
            <Select value={supplierId} onValueChange={v => { setSupplierId(v); setSelectedInvoiceId(''); }}>
              <SelectTrigger><SelectValue placeholder="اختر المورد" /></SelectTrigger>
              <SelectContent>
                {suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {/* Step 2: Invoice */}
          {supplierId && (
            <div>
              <Label>اختر الفاتورة الأصلية</Label>
              {invoices.length === 0 ? (
                <p className="text-sm text-muted-foreground mt-1">لا توجد فواتير شراء لهذا المورد</p>
              ) : (
                <Select value={selectedInvoiceId} onValueChange={setSelectedInvoiceId}>
                  <SelectTrigger><SelectValue placeholder="اختر الفاتورة" /></SelectTrigger>
                  <SelectContent>
                    {invoices.map(inv => (
                      <SelectItem key={inv.id} value={inv.id}>
                        فاتورة #{inv.number} — {formatDate(inv.date)} — {formatCurrency(inv.total)}
                        {inv.discount > 0 ? ` (خصم ${formatCurrency(inv.discount)})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}

          {loadingSummary && (
            <p className="text-sm text-muted-foreground animate-pulse">جاري تحميل بيانات الفاتورة...</p>
          )}

          {returnSummary && !loadingSummary && (
            <>
              {returnSummary.isFullyReturned ? (
                <div className="flex items-center gap-2 text-warning bg-warning/10 border border-warning/25 rounded-lg p-3">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <p className="text-sm font-medium">تم إرجاع جميع أصناف هذه الفاتورة مسبقاً. لا يمكن إنشاء مرتجع جديد.</p>
                </div>
              ) : (
                <>
                  {selectedInvoice && selectedInvoice.discount > 0 && (
                    <div className="flex items-center gap-2 text-success bg-success/10 border border-success/25 rounded-lg p-3">
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <p className="text-sm">
                        الفاتورة الأصلية تحتوي على خصم {formatCurrency(selectedInvoice.discount)} —
                        الأسعار أدناه تعكس المبالغ الفعلية بعد الخصم.
                      </p>
                    </div>
                  )}

                  <div className="border-t border-border pt-4">
                    <div className="flex items-center justify-between mb-3">
                      <Label className="text-base font-semibold">أصناف الفاتورة</Label>
                      <Button variant="outline" size="sm" onClick={handleSelectAll}>إرجاع الكل</Button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-border">
                            <th className="text-right py-2 text-muted-foreground">المنتج</th>
                            <th className="text-right py-2 text-muted-foreground">الكمية الأصلية</th>
                            <th className="text-right py-2 text-muted-foreground">سبق إرجاعه</th>
                            <th className="text-right py-2 text-muted-foreground">السعر الفعلي</th>
                            <th className="text-right py-2 text-muted-foreground">كمية الإرجاع</th>
                            <th className="text-right py-2 text-muted-foreground">الإجمالي</th>
                          </tr>
                        </thead>
                        <tbody>
                          {returnSummary.items.map((item: ReturnSummaryItem) => {
                            const qty = returnQtys[item.productId] || 0;
                            const lineTotal = qty * item.effectivePrice;
                            const isFullyReturned = item.maxReturnable <= 0;
                            return (
                              <tr key={item.productId} className={`border-b border-border/50 ${isFullyReturned ? 'opacity-40' : ''}`}>
                                <td className="py-2 font-medium">{item.productName}</td>
                                <td className="py-2">{item.originalQty}</td>
                                <td className="py-2 text-warning">{item.returnedQty > 0 ? item.returnedQty : '—'}</td>
                                <td className="py-2">{formatCurrency(item.effectivePrice)}</td>
                                <td className="py-2">
                                  {isFullyReturned ? (
                                    <span className="text-xs text-muted-foreground">تم الإرجاع</span>
                                  ) : (
                                    <Input
                                      type="number"
                                      min={0}
                                      max={item.maxReturnable}
                                      value={qty || ''}
                                      onChange={e => handleQtyChange(item.productId, e.target.value, item.maxReturnable)}
                                      placeholder="0"
                                      className="w-20 h-8 text-center"
                                    />
                                  )}
                                </td>
                                <td className="py-2 font-medium">{qty > 0 ? formatCurrency(lineTotal) : '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {returnItems.length > 0 && (
                    <div className="border-t border-border pt-4 space-y-3">
                      <div className="flex justify-between text-lg font-bold">
                        <span>إجمالي المرتجع</span>
                        <span>{formatCurrency(returnTotal)}</span>
                      </div>
                      <div>
                        <Label>المسترد كاش من المورد (ج.م) — اختياري</Label>
                        <Input
                          value={paidCash}
                          onChange={e => setPaidCash(e.target.value)}
                          type="number"
                          placeholder="0"
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                          لو استلمت كاش من المورد، هيتضاف للمحفظة. الباقي هيتخصم من ديونه المستحقة لك.
                        </p>
                      </div>
                      {deductFromBalance > 0 && (
                        <div className="flex justify-between text-sm text-muted-foreground">
                          <span>سيتم خصمه من ديون المورد</span>
                          <span>{formatCurrency(deductFromBalance)}</span>
                        </div>
                      )}
                      {cashRefund > 0 && (
                        <div className="flex justify-between text-sm text-muted-foreground">
                          <span>كاش يُضاف للمحفظة</span>
                          <span className="text-success">{formatCurrency(cashRefund)}</span>
                        </div>
                      )}
                      <Button
                        onClick={handleSubmit}
                        className="w-full bg-warning text-warning-foreground hover:bg-warning/90"
                        size="lg"
                        disabled={cashRefund > returnTotal}
                      >
                        إنشاء فاتورة المرتجع
                      </Button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
          </>)}
        </CardContent>
      </Card>

      <InvoicePreview invoice={previewInvoice} open={!!previewInvoice} onClose={() => setPreviewInvoice(null)} />
    </div>
  );
}
