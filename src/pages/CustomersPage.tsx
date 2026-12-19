import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CustomersAPI, Customer } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { formatCurrency } from '@/lib/formatters';
import { Plus, Trash2, Edit } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';

export default function CustomersPage() {
  const navigate = useNavigate();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('');

  const load = async () => {
    setLoading(true);
    setCustomers(await CustomersAPI.list());
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const resetForm = () => { setName(''); setPhone(''); setAddress(''); setOpeningBalance(''); setEditingId(null); };

  const handleSave = async () => {
    if (!name.trim()) return;
    if (editingId) {
      await CustomersAPI.update(editingId, { name, phone, address });
    } else {
      await CustomersAPI.add({ name, phone, address, opening_balance: Number(openingBalance) || 0 } as any);
    }
    await load();
    resetForm();
    setDialogOpen(false);
  };

  const handleEdit = (c: Customer) => {
    setEditingId(c.id); setName(c.name); setPhone(c.phone); setAddress(c.address);
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    await CustomersAPI.delete(id);
    await load();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold text-foreground">العملاء</h1>
        <Dialog open={dialogOpen} onOpenChange={(v) => { setDialogOpen(v); if (!v) resetForm(); }}>
          <DialogTrigger asChild>
            <Button><Plus className="w-4 h-4 ml-2" />إضافة عميل</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editingId ? 'تعديل عميل' : 'إضافة عميل جديد'}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div><Label>اسم العميل</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="اسم العميل" /></div>
              <div><Label>رقم الهاتف</Label><Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="رقم الهاتف" /></div>
              <div><Label>العنوان</Label><Input value={address} onChange={e => setAddress(e.target.value)} placeholder="العنوان" /></div>
              {!editingId && (
                <div><Label>رصيد سابق</Label><Input type="number" value={openingBalance} onChange={e => setOpeningBalance(e.target.value)} placeholder="0" min="0" /></div>
              )}
              <Button onClick={handleSave} className="w-full">{editingId ? 'حفظ التعديلات' : 'إضافة العميل'}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : customers.length === 0 ? (
        <Card className="border-2 border-dashed shadow-none"><CardContent className="py-12 text-center text-muted-foreground">لا يوجد بيانات حالياً</CardContent></Card>
      ) : (
        <div className="grid gap-4">
          {customers.map(c => (
            <Card key={c.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate(`/customers/${c.id}/statement`)}>
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-lg text-foreground">{c.name}</h3>
                    <p className="text-sm text-muted-foreground">{c.phone} • {c.address}</p>
                    <p className="text-sm mt-2">
                      {c.balance > 0 
                        ? <>ليا فلوس: <span className="font-bold text-destructive">{formatCurrency(c.balance)}</span></>
                        : c.balance < 0
                          ? <>عليا فلوس: <span className="font-bold text-success">{formatCurrency(Math.abs(c.balance))}</span></>
                          : <>الرصيد: <span className="font-bold">{formatCurrency(0)}</span></>
                      }
                    </p>
                  </div>
                  <div className="flex gap-2" onClick={e => e.stopPropagation()}>
                    <Button variant="ghost" size="icon" onClick={() => handleEdit(c)}><Edit className="w-4 h-4" /></Button>
                    <Button variant="ghost" size="icon" onClick={() => handleDelete(c.id)}><Trash2 className="w-4 h-4 text-destructive" /></Button>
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