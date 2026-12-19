import { useEffect, useState } from 'react';
import { CustomersAPI, SuppliersAPI, InventoryAPI, InvoicesAPI, WalletAPI, Customer, Supplier, InventoryItem, Invoice, WalletInfo } from '@/lib/api';
import { formatCurrency } from '@/lib/formatters';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Database, Download, Upload, AlertTriangle, FilePlus2, ShoppingCart, ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { formatDate, getStatusColor } from '@/lib/formatters';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SettingsAPI } from '@/lib/api';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';

export default function DashboardPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [wallet, setWallet] = useState(0);
  const [loading, setLoading] = useState(true);

  // Reset System State
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([
      CustomersAPI.list(),
      SuppliersAPI.list(),
      InventoryAPI.list(),
      InvoicesAPI.list(),
      WalletAPI.get(),
    ]).then(([c, s, inv, invs, w]) => {
      setCustomers(c); setSuppliers(s); setInventory(inv); setInvoices(invs);
      setWallet(Number(w?.balance || 0));
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleResetSystem = async () => {
    if (!resetPassword) return toast.error('يرجى إدخال كلمة المرور');
    try {
      const res = await SettingsAPI.resetSystem(resetPassword);
      toast.success(res.message);
      setResetOpen(false);
      setResetPassword('');
      load(); // Reload dashboard stats
    } catch (err: any) {
      toast.error(err.message || 'Error occurred');
    }
  };

  const totalCustomerDebt = customers.reduce((sum, c) => sum + c.balance, 0);
  const totalSupplierDebt = suppliers.reduce((sum, s) => sum + s.balance, 0);
  const totalInventoryItems = inventory.reduce((sum, i) => sum + i.quantity, 0);
  const recentInvoices = [...invoices].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 5);

  const stats = [
    { title: 'رصيد المحفظة', value: formatCurrency(wallet), hint: 'النقدية المتاحة الآن', tone: 'text-foreground' },
    { title: 'ديون العملاء', value: formatCurrency(totalCustomerDebt), hint: `${customers.length} عميل`, tone: totalCustomerDebt > 0 ? 'text-destructive' : 'text-foreground' },
    { title: 'ديون الموردين', value: formatCurrency(totalSupplierDebt), hint: `${suppliers.length} مورد`, tone: totalSupplierDebt > 0 ? 'text-warning' : 'text-foreground' },
    { title: 'المخزن', value: totalInventoryItems.toLocaleString('ar-EG'), hint: `قطعة في ${inventory.length} صنف`, tone: 'text-foreground' },
  ];

  const handleRestore = async () => {
    try {
      const result = await window.electronAPI!.restoreDatabase();
      if (result.error) toast.error(result.error);
    } catch (err: any) {
      toast.error(err.message || 'فشل في الاستعادة');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">لوحة التحكم</h1>
          <p className="text-sm text-muted-foreground mt-1">ملخص الحسابات وآخر الحركات</p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" className="gap-2">
            <Link to="/purchase-invoice"><ShoppingCart className="size-4" />فاتورة شراء</Link>
          </Button>
          <Button asChild className="gap-2">
            <Link to="/sales-invoice"><FilePlus2 className="size-4" />فاتورة بيع جديدة</Link>
          </Button>
        </div>
      </div>

      <Card className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-x-reverse divide-border overflow-hidden">
        {stats.map((stat, i) => (
          <div key={i} className={`p-5 ${i >= 2 ? 'border-t lg:border-t-0' : ''}`}>
            <p className="text-xs font-medium text-muted-foreground">{stat.title}</p>
            {loading ? (
              <Skeleton className="h-7 w-28 mt-2" />
            ) : (
              <p className={`text-2xl font-semibold mt-2 tabular-nums truncate ${stat.tone}`}>{stat.value}</p>
            )}
            <p className="text-xs text-muted-foreground mt-1">{loading ? '\u00a0' : stat.hint}</p>
          </div>
        ))}
      </Card>

      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-semibold">آخر الفواتير</h2>
          <Link to="/invoices" className="text-sm text-primary hover:underline inline-flex items-center gap-1">
            سجل الفواتير <ArrowLeft className="size-3.5" />
          </Link>
        </div>
        <Card className="overflow-hidden">
          {loading ? (
            <div className="p-4 space-y-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
          ) : recentInvoices.length === 0 ? (
            <div className="py-14 text-center">
              <p className="text-sm text-muted-foreground">لا توجد فواتير بعد</p>
              <Button asChild size="sm" className="mt-4"><Link to="/sales-invoice">أنشئ أول فاتورة بيع</Link></Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/60">
                  <tr className="border-b border-border">
                    <th className="text-right py-2.5 px-4">رقم</th>
                    <th className="text-right py-2.5 px-4">النوع</th>
                    <th className="text-right py-2.5 px-4">الطرف</th>
                    <th className="text-right py-2.5 px-4">الإجمالي</th>
                    <th className="text-right py-2.5 px-4">الحالة</th>
                    <th className="text-right py-2.5 px-4">التاريخ</th>
                  </tr>
                </thead>
                <tbody>
                  {recentInvoices.map(inv => (
                    <tr key={inv.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                      <td className="py-3 px-4 text-muted-foreground">#{inv.number}</td>
                      <td className="py-3 px-4">{inv.type === 'purchase' ? 'شراء' : 'بيع'}</td>
                      <td className="py-3 px-4 font-medium">{inv.entityName}</td>
                      <td className="py-3 px-4">{formatCurrency(inv.total)}</td>
                      <td className="py-3 px-4">
                        <Badge className={getStatusColor(inv.status)} variant="secondary">{inv.status}</Badge>
                      </td>
                      <td className="py-3 px-4 text-muted-foreground">{formatDate(inv.date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>

      <section className="border-t border-border pt-6">
        <h2 className="text-base font-semibold">البيانات والنسخ الاحتياطي</h2>
        <p className="text-sm text-muted-foreground mt-1 mb-4">احفظ نسخة من بياناتك بانتظام، أو صدّر قوائم العملاء والموردين.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="gap-2" onClick={() => {
            SettingsAPI.backup()
              .then(res => toast.success(res.message))
              .catch(err => toast.error(err.message));
          }}>
            <Database className="size-4" />
            نسخ احتياطي
          </Button>

          {window.electronAPI?.restoreDatabase && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="gap-2"><Upload className="size-4" />استعادة نسخة</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>استعادة نسخة احتياطية؟</AlertDialogTitle>
                  <AlertDialogDescription>سيتم استبدال البيانات الحالية بالنسخة التي تختارها، ثم يُعاد تشغيل البرنامج. تُحفظ نسخة من بياناتك الحالية قبل الاستبدال.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>إلغاء</AlertDialogCancel>
                  <AlertDialogAction onClick={handleRestore}>اختيار الملف</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}

          <Button asChild variant="outline" className="gap-2">
            <a href={SettingsAPI.exportCustomersUrl} download><Download className="size-4" />تصدير العملاء</a>
          </Button>
          <Button asChild variant="outline" className="gap-2">
            <a href={SettingsAPI.exportSuppliersUrl} download><Download className="size-4" />تصدير الموردين</a>
          </Button>

          <Dialog open={resetOpen} onOpenChange={v => { setResetOpen(v); if(!v) setResetPassword(''); }}>
            <DialogTrigger asChild>
              <Button variant="ghost" className="gap-2 text-destructive hover:text-destructive hover:bg-destructive/10 sm:mr-auto">
                <AlertTriangle className="size-4" />
                إعادة ضبط النظام
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle className="text-destructive flex items-center gap-2">
                  <AlertTriangle className="size-5"/> إعادة ضبط النظام بالكامل
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <p className="text-sm text-muted-foreground">
                  سيتم حذف جميع البيانات (العملاء، الموردين، الفواتير، المدفوعات، إلخ). لا يمكن التراجع عن هذا الإجراء.
                </p>
                <div>
                  <Label htmlFor="reset-password">كلمة المرور للتأكيد</Label>
                  <Input id="reset-password" type="password" value={resetPassword} onChange={e => setResetPassword(e.target.value)} placeholder="أدخل كلمة المرور" className="mt-1" />
                </div>
                <Button variant="destructive" className="w-full" onClick={handleResetSystem}>تأكيد الحذف</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </section>
    </div>
  );
}
