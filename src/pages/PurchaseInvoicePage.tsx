import { useState, useMemo, useEffect } from 'react';
import { SuppliersAPI, InvoicesAPI, Supplier, Invoice, InvoiceItem } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { PaymentTermToggle, PaymentTerm } from '@/components/PaymentTermToggle';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency, getPaymentStatus } from '@/lib/formatters';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import InvoicePreview from '@/components/InvoicePreview';
import ProductCombobox from '@/components/ProductCombobox';

export default function PurchaseInvoicePage() {
  const [paymentTerm, setPaymentTerm] = useState<PaymentTerm>('cash');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [qty, setQty] = useState('');
  const [price, setPrice] = useState('');
  const [paid, setPaid] = useState('');
  const [discount, setDiscount] = useState('');
  const [paymentSource, setPaymentSource] = useState<'wallet' | 'external'>('wallet');
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  useEffect(() => { SuppliersAPI.list().then(setSuppliers); }, []);

  const supplier = useMemo(() => suppliers.find(s => s.id === supplierId), [suppliers, supplierId]);
  const subtotal = useMemo(() => items.reduce((sum, i) => sum + i.total, 0), [items]);
  const discountPercent = Math.min(100, Math.max(0, Number(discount) || 0));
  const discountAmount = subtotal * (discountPercent / 100);
  const total = subtotal - discountAmount;
  const remaining = total - (Number(paid) || 0);

  const addItemToInvoice = () => {
    if (!supplier || !selectedProduct || !qty) return;
    const product = supplier.products.find(p => p.id === selectedProduct);
    if (!product) return;
    const quantity = Number(qty);
    const unitPrice = price === '' ? product.purchasePrice : Number(price);
    if (!unitPrice || unitPrice <= 0) { toast.error('سعر الشراء يجب أن يكون أكبر من صفر'); return; }

    setItems(prev => {
      const existingItemIndex = prev.findIndex(item => item.productId === product.id && item.unitPrice === unitPrice);
      if (existingItemIndex > -1) {
        const newItems = [...prev];
        const existingItem = newItems[existingItemIndex];
        const newQuantity = existingItem.quantity + quantity;
        newItems[existingItemIndex] = {
          ...existingItem,
          quantity: newQuantity,
          total: newQuantity * existingItem.unitPrice
        };
        return newItems;
      }
      return [...prev, { productId: product.id, productName: product.name, quantity, unitPrice, total: quantity * unitPrice }];
    });

    setSelectedProduct(''); setQty(''); setPrice('');
  };

  const updateItemPrice = (idx: number, value: string) => {
    const unitPrice = Number(value) || 0;
    setItems(prev => prev.map((item, i) => i === idx ? { ...item, unitPrice, total: item.quantity * unitPrice } : item));
  };

  const handleSubmit = async () => {
    if (!supplier || items.length === 0) { toast.error('يرجى اختيار المورد وإضافة منتجات'); return; }

    // Validate all items have prices
    const invalidItem = items.find(item => !item.unitPrice || item.unitPrice <= 0);
    if (invalidItem) {
      toast.error(`سعر الوحدة مطلوب لجميع المنتجات (${invalidItem.productName})`);
      return;
    }

    try {
      const paidAmount = Number(paid) || 0;
      const status = getPaymentStatus(paidAmount, total);
      const { number } = await InvoicesAPI.getNextNumber('purchase');

      const invoice = await InvoicesAPI.add({
        number, type: 'purchase', date: new Date().toISOString(),
        entityId: supplier.id, entityName: supplier.name,
        items, total, subtotal, discount: discountAmount,
        paid: paidAmount, remaining: total - paidAmount, status,
        paymentSource,
        paymentTerm,
      });

      toast.success('تم إنشاء فاتورة الشراء بنجاح');
      setPreviewInvoice(invoice);
      setSupplierId(''); setItems([]); setPaid(''); setPaymentSource('wallet'); setPaymentTerm('cash');
      SuppliersAPI.list().then(setSuppliers);
    } catch (err: any) {
      toast.error(err.message || 'فشل في إنشاء الفاتورة');
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-2xl font-semibold text-foreground mb-6">فاتورة شراء</h1>
      <Card>
        <CardContent className="p-6 space-y-6">
          <div>
            <Label>اختر المورد</Label>
            <Select value={supplierId} onValueChange={v => { setSupplierId(v); setItems([]); }}>
              <SelectTrigger><SelectValue placeholder="اختر المورد" /></SelectTrigger>
              <SelectContent>
                {suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {supplier && (
            <>
              <div className="border-t border-border pt-4">
                <Label className="text-base font-semibold">إضافة منتجات</Label>
                <div className="flex gap-2 mt-2">
                  <ProductCombobox
                    className="flex-1"
                    value={selectedProduct}
                    onChange={v => { setSelectedProduct(v); const p = supplier.products.find(x => x.id === v); setPrice(p ? String(p.purchasePrice) : ''); }}
                    options={supplier.products.map(p => ({ value: p.id, label: p.name, hint: formatCurrency(p.purchasePrice) }))}
                  />
                  <Input value={qty} onChange={e => setQty(e.target.value)} type="number" placeholder="الكمية" className="w-24" />
                  <Input value={price} onChange={e => setPrice(e.target.value)} type="number" placeholder="سعر الشراء" className="w-28" />
                  <Button type="button" onClick={addItemToInvoice}><Plus className="w-4 h-4" /></Button>
                </div>
              </div>

              {items.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="border-b border-border">
                      <th className="text-right py-2 text-muted-foreground">المنتج</th>
                      <th className="text-right py-2 text-muted-foreground">الكمية</th>
                      <th className="text-right py-2 text-muted-foreground">السعر</th>
                      <th className="text-right py-2 text-muted-foreground">الإجمالي</th>
                      <th className="py-2"></th>
                    </tr></thead>
                    <tbody>
                      {items.map((item, idx) => (
                        <tr key={idx} className="border-b border-border/50">
                          <td className="py-2">{item.productName}</td>
                          <td className="py-2">{item.quantity}</td>
                          <td className="py-2"><Input value={item.unitPrice || ''} onChange={e => updateItemPrice(idx, e.target.value)} type="number" min="0" className="w-28 h-8" /></td>
                          <td className="py-2">{formatCurrency(item.total)}</td>
                          <td className="py-2"><button onClick={() => setItems(prev => prev.filter((_, i) => i !== idx))}><Trash2 className="w-4 h-4 text-destructive" /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="border-t border-border pt-4 space-y-3">
                <div className="flex justify-between text-base"><span>المجموع الفرعي</span><span>{formatCurrency(subtotal)}</span></div>
                <div className="flex items-center justify-between">
                  <Label>نوع الفاتورة</Label>
                  <PaymentTermToggle value={paymentTerm} onChange={setPaymentTerm} />
                </div>
                <div>
                  <Label>نسبة الخصم (%)</Label>
                  <Input value={discount} onChange={e => { const v = Number(e.target.value); if (e.target.value === '' || (v >= 0 && v <= 100)) setDiscount(e.target.value); }} type="number" min="0" max="100" placeholder="0" />
                </div>
                {discountAmount > 0 && <div className="flex justify-between text-sm text-muted-foreground"><span>الخصم ({discountPercent}%)</span><span>- {formatCurrency(discountAmount)}</span></div>}
                <div className="flex justify-between text-lg font-bold"><span>الإجمالي</span><span>{formatCurrency(total)}</span></div>
                <div><Label>المدفوع (ج.م)</Label><Input value={paid} onChange={e => setPaid(e.target.value)} type="number" placeholder="0" /></div>
                
                {Number(paid) > 0 && (
                  <div>
                    <Label>مصدر الدفع</Label>
                    <Select value={paymentSource} onValueChange={(v: any) => setPaymentSource(v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="wallet">من المحفظة</SelectItem>
                        <SelectItem value="external">دفع خارجي (لا يخصم من المحفظة)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="flex justify-between text-lg font-bold text-destructive"><span>الباقي</span><span>{formatCurrency(Math.max(0, remaining))}</span></div>
                <Button onClick={handleSubmit} className="w-full" size="lg">إنشاء الفاتورة</Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      <InvoicePreview invoice={previewInvoice} open={!!previewInvoice} onClose={() => setPreviewInvoice(null)} onInvoiceChange={setPreviewInvoice} />
    </div>
  );
}