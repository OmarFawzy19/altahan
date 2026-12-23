import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Plus, Trash2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import ProductCombobox from '@/components/ProductCombobox';
import { PaymentTermToggle, PaymentTerm } from '@/components/PaymentTermToggle';
import { Invoice, InvoiceEditInfo, InventoryAPI, InventoryItem, InvoicesAPI, SuppliersAPI, SupplierProduct } from '@/lib/api';
import { formatCurrency } from '@/lib/formatters';

interface Row { productId: string; productName: string; quantity: string; unitPrice: string }

const r2 = (x: number) => Math.round(x * 100) / 100;

// Edit a saved sale or purchase invoice. The server applies only the difference to
// stock, wallet and balance in one transaction (backend invoicesController.update);
// this screen shows that difference before saving.
export default function EditInvoiceDialog({ invoice, open, onClose, onSaved }: {
  invoice: Invoice;
  open: boolean;
  onClose: () => void;
  onSaved: (updated: Invoice) => void;
}) {
  const isSale = invoice.type === 'sale';
  const [info, setInfo] = useState<InvoiceEditInfo | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [supplierProducts, setSupplierProducts] = useState<SupplierProduct[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [discount, setDiscount] = useState('0');
  const [paidCash, setPaidCash] = useState('0');
  const [term, setTerm] = useState<PaymentTerm>('cash');
  // Older invoices have no نقدي/آجل label; keep it that way unless the user picks one.
  const [termTouched, setTermTouched] = useState(false);
  const [source, setSource] = useState<'wallet' | 'external'>('wallet');
  const [pick, setPick] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setInfo(null); setError(''); setPick('');
    setRows(invoice.items.map(i => ({ productId: i.productId, productName: i.productName, quantity: String(i.quantity), unitPrice: String(i.unitPrice) })));
    setDiscount(String(invoice.discount || 0));
    setTerm(invoice.paymentTerm === 'credit' ? 'credit' : 'cash');
    setTermTouched(false);
    InvoicesAPI.getEditInfo(invoice.id).then(i => {
      setInfo(i);
      setPaidCash(String(i.paidCash));
      if (i.paymentSource) setSource(i.paymentSource);
    }).catch(e => setError(e.message));
    if (isSale) InventoryAPI.list().then(setInventory).catch(() => {});
    else SuppliersAPI.list().then(list => setSupplierProducts(list.find(s => s.id === invoice.entityId)?.products || [])).catch(() => {});
  }, [open, invoice, isSale]);

  // Quantity of each product already on this invoice (it goes back to stock when reduced).
  const originalQty = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of invoice.items) m.set(i.productId, (m.get(i.productId) || 0) + i.quantity);
    return m;
  }, [invoice]);
  const available = (productId: string) => (inventory.find(p => p.id === productId)?.quantity || 0) + (originalQty.get(productId) || 0);

  const options = isSale
    ? inventory.map(p => ({ value: p.id, label: p.name, hint: `متاح ${available(p.id)} • ${formatCurrency(p.salePrice)}` }))
    : supplierProducts.map(p => ({ value: p.id, label: p.name, hint: formatCurrency(p.purchasePrice) }));

  const addRow = () => {
    if (!pick) return;
    const existing = rows.findIndex(r => r.productId === pick);
    if (existing >= 0) {
      setRows(rows.map((r, i) => i === existing ? { ...r, quantity: String((Number(r.quantity) || 0) + 1) } : r));
    } else {
      const p = isSale ? inventory.find(x => x.id === pick) : supplierProducts.find(x => x.id === pick);
      if (!p) return;
      const price = isSale ? (p as InventoryItem).salePrice : (p as SupplierProduct).purchasePrice;
      setRows([...rows, { productId: p.id, productName: p.name, quantity: '1', unitPrice: String(price) }]);
    }
    setPick('');
  };
  const setRow = (idx: number, patch: Partial<Row>) => setRows(rows.map((r, i) => i === idx ? { ...r, ...patch } : r));

  // ── Totals and what will change ──
  const credit = info?.paidFromCredit || 0;
  const subtotal = r2(rows.reduce((s, r) => s + (Number(r.quantity) || 0) * (Number(r.unitPrice) || 0), 0));
  const disc = r2(Number(discount) || 0);
  const total = r2(subtotal - disc);
  const cash = r2(Number(paidCash) || 0);
  const paid = r2(cash + credit);
  const remaining = r2(total - paid);

  const problems: string[] = [];
  if (rows.length === 0) problems.push('لازم يكون في الفاتورة منتج واحد على الأقل');
  rows.forEach(r => {
    if (!(Number(r.quantity) > 0)) problems.push(`الكمية لازم تكون أكبر من صفر (${r.productName})`);
    if (!(Number(r.unitPrice) > 0)) problems.push(`السعر لازم يكون أكبر من صفر (${r.productName})`);
  });
  if (isSale && inventory.length) {
    const wanted = new Map<string, number>();
    rows.forEach(r => wanted.set(r.productId, (wanted.get(r.productId) || 0) + (Number(r.quantity) || 0)));
    wanted.forEach((q, id) => {
      if (!inventory.some(p => p.id === id) && q > (originalQty.get(id) || 0)) problems.push(`منتج "${rows.find(r => r.productId === id)?.productName}" مش موجود في المخزن`);
      else if (q > available(id)) problems.push(`المتاح من "${rows.find(r => r.productId === id)?.productName}" ${available(id)} بس`);
    });
  }
  if (disc < 0) problems.push('الخصم لازم يكون صفر أو أكتر');
  if (disc > subtotal) problems.push('الخصم أكبر من إجمالي الفاتورة');
  if (cash < 0) problems.push('المدفوع لازم يكون صفر أو أكتر');
  if (paid > total + 0.001) problems.push(credit > 0 ? 'المدفوع (كاش + الرصيد المقدم) أكبر من إجمالي الفاتورة' : 'المدفوع أكبر من إجمالي الفاتورة');

  const oldCash = info?.paidCash || 0;
  const oldSource = info?.paymentSource || 'wallet';
  const walletDiff = info
    ? r2(isSale ? cash - oldCash : (oldSource === 'wallet' ? oldCash : 0) - (source === 'wallet' ? cash : 0))
    : 0;
  const debtDiff = r2(Math.max(0, remaining) - Math.max(0, invoice.remaining));
  const stockChanges = isSale ? (() => {
    const m = new Map<string, { name: string; d: number }>();
    rows.forEach(r => { const e = m.get(r.productId) || { name: r.productName, d: 0 }; e.d -= Number(r.quantity) || 0; m.set(r.productId, e); });
    invoice.items.forEach(i => { const e = m.get(i.productId) || { name: i.productName, d: 0 }; e.d += i.quantity; m.set(i.productId, e); });
    return [...m.values()].filter(x => Math.abs(x.d) > 1e-9);
  })() : [];

  const save = async () => {
    if (problems.length || !info) return;
    setSaving(true); setError('');
    try {
      const updated = await InvoicesAPI.update(invoice.id, {
        items: rows.map(r => ({ productId: r.productId, productName: r.productName, quantity: Number(r.quantity), unitPrice: Number(r.unitPrice) })),
        discount: disc, paidCash: cash,
        ...(invoice.paymentTerm || termTouched ? { paymentTerm: term } : {}),
        ...(isSale ? {} : { paymentSource: source }),
      });
      toast.success(`تم تعديل الفاتورة رقم ${invoice.number}`);
      onSaved(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'فشل التعديل');
    } finally {
      setSaving(false);
    }
  };

  const entity = isSale ? 'العميل' : 'المورد';
  const signed = (n: number) => `${n > 0 ? '+' : '−'} ${formatCurrency(Math.abs(n))}`;

  return (
    <Dialog open={open} onOpenChange={v => { if (!v && !saving) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>تعديل فاتورة {isSale ? 'بيع' : 'شراء'} رقم {invoice.number} • {invoice.entityName}</DialogTitle>
        </DialogHeader>

        {!info && !error ? (
          <div className="space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-32 w-full" /></div>
        ) : info && !info.canEdit ? (
          <div className="flex gap-2 items-start rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
            <AlertTriangle className="size-5 text-warning shrink-0" />
            <p className="text-pretty">{info.reason}</p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Items */}
            <div className="space-y-2">
              <div className="grid grid-cols-[1fr_6rem_7rem_7rem_2.25rem] gap-2 text-xs text-muted-foreground px-1">
                <span>المنتج</span><span>الكمية</span><span>السعر</span><span>الإجمالي</span><span />
              </div>
              {rows.map((r, idx) => (
                <div key={r.productId + idx} className="grid grid-cols-[1fr_6rem_7rem_7rem_2.25rem] gap-2 items-center">
                  <div className="truncate text-sm font-medium" title={r.productName}>
                    {r.productName}
                    {isSale && <span className="block text-xs text-muted-foreground tabular-nums">متاح {available(r.productId)}</span>}
                  </div>
                  <Input type="number" min="0" value={r.quantity} onChange={e => setRow(idx, { quantity: e.target.value })} className="tabular-nums" aria-label={`كمية ${r.productName}`} />
                  <Input type="number" min="0" value={r.unitPrice} onChange={e => setRow(idx, { unitPrice: e.target.value })} className="tabular-nums" aria-label={`سعر ${r.productName}`} />
                  <span className="text-sm tabular-nums">{formatCurrency(r2((Number(r.quantity) || 0) * (Number(r.unitPrice) || 0)))}</span>
                  <Button type="button" variant="ghost" size="icon" onClick={() => setRows(rows.filter((_, i) => i !== idx))} aria-label={`حذف ${r.productName}`}>
                    <Trash2 className="w-4 h-4 text-destructive" />
                  </Button>
                </div>
              ))}
              <div className="flex gap-2 pt-1">
                <ProductCombobox options={options} value={pick} onChange={setPick} placeholder="إضافة منتج..." className="flex-1" />
                <Button type="button" variant="secondary" onClick={addRow} disabled={!pick} className="gap-1"><Plus className="w-4 h-4" />إضافة</Button>
              </div>
            </div>

            {/* Totals and payment */}
            <div className="grid sm:grid-cols-2 gap-4 border-t border-border pt-4">
              <div className="space-y-3">
                <div><Label>الخصم (ج.م)</Label><Input type="number" min="0" value={discount} onChange={e => setDiscount(e.target.value)} className="tabular-nums" /></div>
                <div><Label>المدفوع كاش (ج.م)</Label><Input type="number" min="0" value={paidCash} onChange={e => setPaidCash(e.target.value)} className="tabular-nums" /></div>
                {!isSale && (
                  <div>
                    <Label>الدفع من</Label>
                    <Select value={source} onValueChange={v => setSource(v as 'wallet' | 'external')}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="wallet">المحفظة</SelectItem>
                        <SelectItem value="external">من بره المحفظة</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="flex items-center justify-between"><Label>نوع الفاتورة</Label><PaymentTermToggle value={term} onChange={v => { setTerm(v); setTermTouched(true); }} /></div>
              </div>
              <div className="space-y-1.5 text-sm tabular-nums">
                <div className="flex justify-between"><span>المجموع</span><span>{formatCurrency(subtotal)}</span></div>
                {disc > 0 && <div className="flex justify-between text-muted-foreground"><span>الخصم</span><span>− {formatCurrency(disc)}</span></div>}
                <div className="flex justify-between font-bold text-base"><span>الإجمالي</span><span>{formatCurrency(total)}</span></div>
                {credit > 0 && <div className="flex justify-between text-muted-foreground"><span>مدفوع من رصيد مقدم</span><span>{formatCurrency(credit)}</span></div>}
                <div className="flex justify-between"><span>مدفوع كاش</span><span>{formatCurrency(cash)}</span></div>
                <div className="flex justify-between font-semibold"><span>الباقي</span><span>{formatCurrency(Math.max(0, remaining))}</span></div>
              </div>
            </div>

            {/* What will change */}
            <div className="rounded-lg bg-muted p-3 text-sm space-y-1">
              <p className="font-semibold mb-1">اللي هيتغير لما تحفظ:</p>
              <p className="tabular-nums">المحفظة: {Math.abs(walletDiff) < 0.005 ? 'مفيش تغيير' : signed(walletDiff)}</p>
              <p className="tabular-nums">مديونية {entity}: {Math.abs(debtDiff) < 0.005 ? 'مفيش تغيير' : signed(debtDiff)}</p>
              {isSale && (
                <p className="tabular-nums">المخزن: {stockChanges.length === 0 ? 'مفيش تغيير' : stockChanges.map(s => `${s.name} ${s.d > 0 ? '+' : '−'}${Math.abs(s.d)}`).join('، ')}</p>
              )}
            </div>

            {(problems.length > 0 || error) && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive space-y-1" role="alert">
                {[...new Set(problems)].map(p => <p key={p}>{p}</p>)}
                {error && <p>{error}</p>}
              </div>
            )}
          </div>
        )}

        {error && !info && <p className="text-sm text-destructive" role="alert">{error}</p>}

        <div className="flex gap-2 justify-end pt-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>إلغاء</Button>
          {info?.canEdit && (
            <Button onClick={save} disabled={saving || problems.length > 0}>{saving ? 'جاري الحفظ...' : 'حفظ التعديل'}</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
