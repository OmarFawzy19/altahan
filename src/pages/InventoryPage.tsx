import { useState, useEffect } from 'react';
import { InventoryAPI, InventoryItem } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { formatCurrency } from '@/lib/formatters';
import { Plus, Trash2, Edit, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';

export default function InventoryPage() {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [search, setSearch] = useState('');
  const filtered = inventory.filter(i => i.name.toLowerCase().includes(search.trim().toLowerCase()));

  // Saves a quantity typed straight into the table (on Enter or leaving the box).
  const saveQuantity = async (item: InventoryItem, value: string) => {
    const qty = Number(value);
    if (value.trim() === '' || !Number.isFinite(qty) || qty < 0) {
      toast.error('الكمية لازم تكون رقم صفر أو أكثر');
      return false;
    }
    if (qty === item.quantity) return true;
    try {
      await InventoryAPI.update(item.id, { quantity: qty });
      setInventory(prev => prev.map(i => i.id === item.id ? { ...i, quantity: qty } : i));
      toast.success(`${item.name}: الكمية بقت ${qty}`);
      return true;
    } catch (err: any) {
      toast.error(err.message);
      return false;
    }
  };

  const load = async () => {
    setLoading(true);
    setInventory(await InventoryAPI.list());
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const resetForm = () => { setName(''); setQuantity(''); setPurchasePrice(''); setSalePrice(''); setEditingId(null); };

  const handleSave = async () => {
    if (!name.trim() || !quantity || !salePrice) return;
    if (editingId) {
      await InventoryAPI.update(editingId, { name, quantity: Number(quantity), purchasePrice: Number(purchasePrice), salePrice: Number(salePrice) });
    } else {
      await InventoryAPI.add({ name, quantity: Number(quantity), purchasePrice: Number(purchasePrice), salePrice: Number(salePrice) });
    }
    await load();
    resetForm();
    setDialogOpen(false);
  };

  const handleEdit = (item: InventoryItem) => {
    setEditingId(item.id); setName(item.name); setQuantity(String(item.quantity));
    setPurchasePrice(String(item.purchasePrice)); setSalePrice(String(item.salePrice));
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    await InventoryAPI.delete(id);
    await load();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold text-foreground">المخزن</h1>
        <Dialog open={dialogOpen} onOpenChange={(v) => { setDialogOpen(v); if (!v) resetForm(); }}>
          <DialogTrigger asChild>
            <Button><Plus className="w-4 h-4 ml-2" />إضافة منتج</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editingId ? 'تعديل منتج' : 'إضافة منتج جديد'}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div><Label>اسم المنتج</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="اسم المنتج" /></div>
              <div><Label>الكمية</Label><Input value={quantity} onChange={e => setQuantity(e.target.value)} type="number" placeholder="الكمية" /></div>
              <div><Label>سعر الشراء (ج.م)</Label><Input value={purchasePrice} onChange={e => setPurchasePrice(e.target.value)} type="number" placeholder="سعر الشراء" /></div>
              <div><Label>سعر البيع (ج.م)</Label><Input value={salePrice} onChange={e => setSalePrice(e.target.value)} type="number" placeholder="سعر البيع" /></div>
              <Button onClick={handleSave} className="w-full">{editingId ? 'حفظ التعديلات' : 'إضافة المنتج'}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {!loading && inventory.length > 0 && (
        <div className="relative mb-4 max-w-sm">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="ابحث عن منتج..." className="pr-9" aria-label="ابحث عن منتج" />
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : inventory.length === 0 ? (
        <Card className="border-2 border-dashed shadow-none"><CardContent className="py-12 text-center text-muted-foreground">لا يوجد بيانات حالياً</CardContent></Card>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm bg-card rounded-lg border border-border">
            <thead>
              <tr className="border-b border-border">
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">المنتج</th>
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">الكمية</th>
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">سعر الشراء</th>
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">سعر البيع</th>
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">مفيش منتج بالاسم ده</td></tr>
              )}
              {filtered.map(item => (
                <tr key={item.id} className="border-b border-border/50">
                  <td className="py-3 px-4 font-medium text-foreground">{item.name}</td>
                  <td className="py-2 px-4"><QuantityCell item={item} onSave={saveQuantity} /></td>
                  <td className="py-3 px-4">{formatCurrency(item.purchasePrice)}</td>
                  <td className="py-3 px-4">{formatCurrency(item.salePrice)}</td>
                  <td className="py-3 px-4">
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" onClick={() => handleEdit(item)}><Edit className="w-4 h-4" /></Button>
                      <Button variant="ghost" size="icon" onClick={() => handleDelete(item.id)}><Trash2 className="w-4 h-4 text-destructive" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
// Quantity in the table row: shows the current stock, plus a box to add more on top of it.
function QuantityCell({ item, onSave }: { item: InventoryItem; onSave: (item: InventoryItem, value: string) => Promise<boolean> }) {
  const [add, setAdd] = useState('');
  const [saving, setSaving] = useState(false);
  const amount = Number(add);
  const valid = add.trim() !== '' && Number.isFinite(amount) && amount > 0;
  const commit = async () => {
    if (!valid || saving) return;
    setSaving(true);
    const ok = await onSave(item, String(item.quantity + amount));
    setSaving(false);
    if (ok) setAdd('');
  };
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 font-semibold tabular-nums">{item.quantity}</span>
      <Input
        type="number"
        min="1"
        value={add}
        onChange={e => setAdd(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setAdd(''); }}
        placeholder="كمية جديدة"
        className="w-28 h-9 tabular-nums"
        aria-label={`كمية تضاف إلى ${item.name}`}
      />
      <Button size="sm" variant="outline" onClick={commit} disabled={!valid || saving}>
        <Plus className="w-4 h-4 ml-1" />إضافة
      </Button>
      {valid && <span className="text-xs text-muted-foreground tabular-nums">= {item.quantity + amount}</span>}
    </div>
  );
}
