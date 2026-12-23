import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import ProductCombobox from '@/components/ProductCombobox';
import { Invoice, InvoicesAPI } from '@/lib/api';
import { formatCurrency } from '@/lib/formatters';

interface Row { productId: string; productName: string; quantity: string; unitPrice: string }

const r2 = (x: number) => Math.round(x * 100) / 100;

export interface ReturnEntity { id: string; name: string; balance: number }
export interface ReturnProduct { id: string; name: string; price: number }

// A return without an original invoice. Pick the customer or supplier, pick products,
// set quantity and price (defaults to the product's price). No cash moves: the whole
// total comes off the customer's or supplier's balance and the wallet is not touched.
// The server applies the usual return rules: a sale return puts the quantities back in
// the inventory; a purchase return never touches the inventory.
export default function DirectReturn({ kind, entities, productsFor, onCreated }: {
  kind: 'sale' | 'purchase';
  entities: ReturnEntity[];
  productsFor: (entityId: string) => ReturnProduct[];
  onCreated: (invoice: Invoice) => void;
}) {
  const sale = kind === 'sale';
  const who = sale ? 'العميل' : 'المورد';
  const [entityId, setEntityId] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [pick, setPick] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const entity = entities.find(s => s.id === entityId);
  const products = entity ? productsFor(entity.id) : [];
  const options = products.map(p => ({ value: p.id, label: p.name, hint: formatCurrency(p.price) }));

  const addRow = () => {
    const p = products.find(x => x.id === pick);
    if (!p) return;
    const i = rows.findIndex(r => r.productId === p.id);
    if (i >= 0) setRows(rows.map((r, k) => k === i ? { ...r, quantity: String((Number(r.quantity) || 0) + 1) } : r));
    else setRows([...rows, { productId: p.id, productName: p.name, quantity: '1', unitPrice: String(p.price) }]);
    setPick('');
  };
  const setRow = (idx: number, patch: Partial<Row>) => setRows(rows.map((r, i) => i === idx ? { ...r, ...patch } : r));

  const total = r2(rows.reduce((s, r) => s + (Number(r.quantity) || 0) * (Number(r.unitPrice) || 0), 0));
  const problems = useMemo(() => {
    const out: string[] = [];
    rows.forEach(r => {
      if (!(Number(r.quantity) > 0)) out.push(`الكمية لازم تكون أكبر من صفر (${r.productName})`);
      if (!(Number(r.unitPrice) > 0)) out.push(`السعر لازم يكون أكبر من صفر (${r.productName})`);
    });
    return out;
  }, [rows]);

  const balance = entity?.balance ?? 0;
  const after = r2(balance - total);

  const submit = async () => {
    if (!entity || rows.length === 0 || problems.length) return;
    setSaving(true); setError('');
    try {
      const items = rows.map(r => {
        const quantity = Number(r.quantity), unitPrice = Number(r.unitPrice);
        return { productId: r.productId, productName: r.productName, quantity, unitPrice, total: r2(quantity * unitPrice) };
      });
      const { number } = await InvoicesAPI.getNextNumber(kind);
      const invoice = await InvoicesAPI.add({
        number, type: kind, date: new Date().toISOString(),
        entityId: entity.id, entityName: entity.name,
        items, total, subtotal: total, discount: 0,
        paid: 0, paidFromCredit: 0, remaining: total, status: 'مرتجع',
      });
      toast.success(`تم إنشاء فاتورة المرتجع رقم ${invoice.number}`);
      setRows([]); setPick('');
      onCreated(invoice);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'فشل في إنشاء فاتورة المرتجع');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Label>اختر {who}</Label>
        <Select value={entityId} onValueChange={v => { setEntityId(v); setRows([]); setPick(''); setError(''); }}>
          <SelectTrigger><SelectValue placeholder={`اختر ${who}`} /></SelectTrigger>
          <SelectContent>
            {entities.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {entity && (
        <>
          {products.length === 0 ? (
            <p className="text-sm text-muted-foreground">{sale ? 'مفيش منتجات في المخزن. ضيف المنتجات من صفحة المخزن الأول.' : 'المورد ده مالوش منتجات متسجلة. ضيف منتجاته من صفحة الموردين الأول.'}</p>
          ) : (
            <div className="flex gap-2">
              <ProductCombobox options={options} value={pick} onChange={setPick} placeholder={sale ? 'اختر منتج من المخزن' : 'اختر منتج من منتجات المورد'} className="flex-1" />
              <Button type="button" variant="secondary" onClick={addRow} disabled={!pick} className="gap-1"><Plus className="w-4 h-4" />إضافة</Button>
            </div>
          )}

          {rows.length > 0 && (
            <div className="space-y-2">
              <div className="grid grid-cols-[1fr_6rem_7rem_7rem_2.25rem] gap-2 text-xs text-muted-foreground px-1">
                <span>المنتج</span><span>الكمية</span><span>السعر</span><span>الإجمالي</span><span />
              </div>
              {rows.map((r, idx) => (
                <div key={r.productId} className="grid grid-cols-[1fr_6rem_7rem_7rem_2.25rem] gap-2 items-center">
                  <span className="truncate text-sm font-medium" title={r.productName}>{r.productName}</span>
                  <Input type="number" min="0" value={r.quantity} onChange={e => setRow(idx, { quantity: e.target.value })} className="tabular-nums" aria-label={`كمية ${r.productName}`} />
                  <Input type="number" min="0" value={r.unitPrice} onChange={e => setRow(idx, { unitPrice: e.target.value })} className="tabular-nums" aria-label={`سعر ${r.productName}`} />
                  <span className="text-sm tabular-nums">{formatCurrency(r2((Number(r.quantity) || 0) * (Number(r.unitPrice) || 0)))}</span>
                  <Button type="button" variant="ghost" size="icon" onClick={() => setRows(rows.filter((_, i) => i !== idx))} aria-label={`حذف ${r.productName}`}>
                    <Trash2 className="w-4 h-4 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          {rows.length > 0 && (
            <div className="border-t border-border pt-4 space-y-2 tabular-nums">
              <div className="flex justify-between text-lg font-bold"><span>إجمالي المرتجع</span><span>{formatCurrency(total)}</span></div>
              <div className="flex justify-between text-sm text-muted-foreground"><span>رصيد {who} دلوقتي</span><span>{formatCurrency(balance)}</span></div>
              <div className="flex justify-between text-sm font-semibold">
                <span>رصيد {who} بعد المرتجع</span>
                <span>{formatCurrency(Math.abs(after))}{after < 0 ? (sale ? ' (ليه عندك)' : ' (المورد عليه ليك)') : ''}</span>
              </div>
              <p className="text-xs text-muted-foreground">{sale
                ? 'المبلغ كله بيتخصم من حساب العميل، والكميات بترجع المخزن. المحفظة مش بتتغير.'
                : 'المبلغ كله بيتخصم من حساب المورد. المحفظة مش بتتغير.'}</p>

              {(problems.length > 0 || error) && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive space-y-1" role="alert">
                  {problems.map(p => <p key={p}>{p}</p>)}
                  {error && <p>{error}</p>}
                </div>
              )}

              <Button onClick={submit} size="lg" className="w-full bg-warning text-warning-foreground hover:bg-warning/90" disabled={saving || problems.length > 0}>
                {saving ? 'جاري الحفظ...' : 'إنشاء فاتورة المرتجع'}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
