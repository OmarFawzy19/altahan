import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { SuppliersAPI, Supplier, SupplierProduct } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { formatCurrency } from '@/lib/formatters';
import { Plus, Trash2, Edit, Package, Check, X } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';

export default function SuppliersPage() {
  const navigate = useNavigate();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [products, setProducts] = useState<SupplierProduct[]>([]);
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');

  const load = async () => {
    setLoading(true);
    setSuppliers(await SuppliersAPI.list());
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const resetForm = () => {
    setName(''); setPhone(''); setAddress(''); setProducts([]); setProdName(''); setProdPrice(''); setOpeningBalance('');
    setEditingId(null);
  };

  const handleSave = async () => {
    if (!name.trim()) return;
    if (editingId) {
      await SuppliersAPI.update(editingId, { name, phone, address, products });
    } else {
      await SuppliersAPI.add({ name, phone, address, products, opening_balance: Number(openingBalance) || 0 } as any);
    }
    await load();
    resetForm();
    setDialogOpen(false);
  };

  const handleEdit = (s: Supplier) => {
    setEditingId(s.id); setName(s.name); setPhone(s.phone); setAddress(s.address);
    setProducts([...s.products]);
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    await SuppliersAPI.delete(id);
    await load();
  };

  const addProduct = () => {
    if (!prodName.trim() || !prodPrice) return;
    setProducts(prev => [...prev, { id: crypto.randomUUID(), name: prodName, purchasePrice: Number(prodPrice) }]);
    setProdName(''); setProdPrice('');
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold text-foreground">الموردين</h1>
        <Dialog open={dialogOpen} onOpenChange={(v) => { setDialogOpen(v); if (!v) resetForm(); }}>
          <DialogTrigger asChild>
            <Button><Plus className="w-4 h-4 ml-2" />إضافة مورد</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingId ? 'تعديل مورد' : 'إضافة مورد جديد'}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div><Label>اسم المورد</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="اسم المورد" /></div>
              <div><Label>رقم الهاتف</Label><Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="رقم الهاتف" /></div>
              <div><Label>العنوان</Label><Input value={address} onChange={e => setAddress(e.target.value)} placeholder="العنوان" /></div>
              {!editingId && (
                <div><Label>رصيد سابق</Label><Input type="number" value={openingBalance} onChange={e => setOpeningBalance(e.target.value)} placeholder="0" min="0" /></div>
              )}
              <div className="border-t border-border pt-4">
                <Label className="text-base font-semibold">المنتجات (مواد خام)</Label>
                <div className="flex gap-2 mt-2">
                  <Input value={prodName} onChange={e => setProdName(e.target.value)} placeholder="اسم المنتج" className="flex-1" />
                  <Input value={prodPrice} onChange={e => setProdPrice(e.target.value)} placeholder="السعر" type="number" className="w-28" />
                  <Button type="button" variant="secondary" onClick={addProduct}><Plus className="w-4 h-4" /></Button>
                </div>
                {products.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {products.map(p => (
                      <ProductRow
                        key={p.id}
                        product={p}
                        onSave={(name, purchasePrice) => setProducts(prev => prev.map(x => x.id === p.id ? { ...x, name, purchasePrice } : x))}
                        onDelete={() => setProducts(prev => prev.filter(x => x.id !== p.id))}
                      />
                    ))}
                  </div>
                )}
              </div>
              <Button onClick={handleSave} className="w-full">{editingId ? 'حفظ التعديلات' : 'إضافة المورد'}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : suppliers.length === 0 ? (
        <Card className="border-2 border-dashed shadow-none"><CardContent className="py-12 text-center text-muted-foreground">لا يوجد بيانات حالياً</CardContent></Card>
      ) : (
        <div className="grid gap-4">
          {suppliers.map(s => (
            <Card key={s.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate(`/suppliers/${s.id}/statement`)}>
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-lg text-foreground">{s.name}</h3>
                    <p className="text-sm text-muted-foreground">{s.phone} • {s.address}</p>
                    <div className="flex items-center gap-2 mt-2">
                      <Package className="w-4 h-4 text-muted-foreground" />
                      <span className="text-sm text-muted-foreground">{s.products.length} منتج</span>
                    </div>
                    <p className="text-sm mt-2">
                      {s.balance > 0 
                        ? <>عليا فلوس: <span className="font-bold text-destructive">{formatCurrency(s.balance)}</span></>
                        : s.balance < 0
                          ? <>ليا فلوس: <span className="font-bold text-success">{formatCurrency(Math.abs(s.balance))}</span></>
                          : <>الرصيد: <span className="font-bold">{formatCurrency(0)}</span></>
                      }
                    </p>
                  </div>
                  <div className="flex gap-2" onClick={e => e.stopPropagation()}>
                    <Button variant="ghost" size="icon" onClick={() => handleEdit(s)}><Edit className="w-4 h-4" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => handleDelete(s.id)}><Trash2 className="w-4 h-4 text-destructive" /></Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
// One supplier product in the form: shows name and price, with a pencil to fix them in place.
function ProductRow({ product, onSave, onDelete }: { product: SupplierProduct; onSave: (name: string, price: number) => void; onDelete: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(product.name);
  const [price, setPrice] = useState(String(product.purchasePrice));
  const start = () => { setName(product.name); setPrice(String(product.purchasePrice)); setEditing(true); };
  const save = () => {
    const n = Number(price);
    if (!name.trim() || price.trim() === '' || !Number.isFinite(n) || n < 0) return;
    onSave(name.trim(), n);
    setEditing(false);
  };
  if (editing) {
    return (
      <div className="flex items-center gap-2 bg-muted rounded-md px-2 py-1.5">
        <Input value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false); }} className="flex-1 h-8" aria-label="اسم المنتج" autoFocus />
        <Input value={price} onChange={e => setPrice(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false); }} type="number" min="0" className="w-24 h-8 tabular-nums" aria-label="السعر" />
        <Button type="button" size="icon" variant="ghost" className="size-8" onClick={save} aria-label="حفظ"><Check className="w-4 h-4 text-success" /></Button>
        <Button type="button" size="icon" variant="ghost" className="size-8" onClick={() => setEditing(false)} aria-label="إلغاء"><X className="w-4 h-4" /></Button>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between bg-muted rounded-md px-3 py-2">
      <span className="text-sm">{product.name} - {formatCurrency(product.purchasePrice)}</span>
      <div className="flex items-center gap-2">
        <button type="button" onClick={start} aria-label={`تعديل ${product.name}`}><Edit className="w-4 h-4 text-muted-foreground" /></button>
        <button type="button" onClick={onDelete} aria-label={`حذف ${product.name}`}><Trash2 className="w-4 h-4 text-destructive" /></button>
      </div>
    </div>
  );
}
