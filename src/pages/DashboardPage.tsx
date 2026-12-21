import { useEffect, useState } from 'react';
import { CustomersAPI, SuppliersAPI, InventoryAPI, InvoicesAPI, WalletAPI, Customer, Supplier, InventoryItem, Invoice, WalletInfo } from '@/lib/api';
import { formatCurrency } from '@/lib/formatters';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Database, Download, Upload, AlertTriangle, ArrowLeft, CloudUpload } from 'lucide-react';
import { tileGroups } from '@/lib/nav';
import { cn } from '@/lib/utils';
import { Link } from 'react-router-dom';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { formatDate, getStatusColor } from '@/lib/formatters';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SettingsAPI } from '@/lib/api';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { useUpdateState, updateStatusText } from '@/lib/updates';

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
  const { state: updateState, version: appVersion } = useUpdateState();
  const [driveFolder, setDriveFolder] = useState(() => localStorage.getItem('driveBackupFolder') || '');

  const backupToDrive = async (pickNew: boolean) => {
    let folder = driveFolder;
    if (!folder || pickNew) {
      const picked = await window.electronAPI?.chooseBackupFolder?.();
      if (!picked) return;
      folder = picked;
      localStorage.setItem('driveBackupFolder', folder);
      setDriveFolder(folder);
    }
    SettingsAPI.backup(folder)
      .then(res => toast.success(res.message, { description: res.copiedTo }))
      .catch(err => toast.error(err.message));
  };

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
    { title: 'ديون العملاء', value: formatCurrency(totalCustomerDebt), tone: totalCustomerDebt > 0 ? 'text-destructive' : '' },
    { title: 'ديون الموردين', value: formatCurrency(totalSupplierDebt), tone: totalSupplierDebt > 0 ? 'text-warning' : '' },
    { title: 'قطع في المخزن', value: totalInventoryItems.toLocaleString('ar-EG'), tone: '' },
  ];

  const handleRestore = async () => {
    try {
      const result = await window.electronAPI!.restoreDatabase();
      if (result.error) toast.error(result.error);
    } catch (err: any) {
      toast.error(err.message || 'فشل في الاستعادة');
    }
  };

  const [daily, accounts] = tileGroups;

  return (
    <div className="space-y-10">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
          <h1 className="text-2xl font-bold">{daily.title}</h1>
          <div className="flex flex-wrap gap-2">
            {stats.map(s => (
              <div key={s.title} className="flex items-baseline gap-2 h-10 px-4 rounded-xl bg-card border border-border">
                <span className="text-sm text-muted-foreground">{s.title}</span>
                {loading ? <Skeleton className="h-4 w-16 self-center" /> : <span className={cn('font-semibold tabular-nums', s.tone)}>{s.value}</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {daily.tiles.map((t, i) => (
            <Link
              key={t.path}
              to={t.path}
              className={cn(
                'group relative flex flex-col justify-between rounded-2xl p-5 text-white min-h-36 outline-none',
                'focus-visible:ring-4 focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:ring-foreground/40',
                t.tone,
                i === 0 && 'lg:col-span-2 lg:row-span-2 lg:min-h-[19rem] lg:p-7'
              )}
            >
              <div className="flex items-start justify-between">
                <span className={cn('grid place-items-center rounded-xl bg-white/15', i === 0 ? 'size-14 lg:size-20' : 'size-12')}>
                  <t.icon className={i === 0 ? 'size-7 lg:size-10' : 'size-6'} />
                </span>
                {t.key && (
                  <kbd className="rounded-md border border-white/30 bg-white/10 px-2 py-0.5 text-xs font-medium tabular-nums">{t.key}</kbd>
                )}
              </div>
              <div>
                <p className={cn('font-bold', i === 0 ? 'text-xl lg:text-4xl' : 'text-xl')}>{t.label}</p>
                <p className={cn('text-white/80 mt-1', i === 0 ? 'text-sm lg:text-base' : 'text-sm')}>{t.hint}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-lg font-bold mb-4">{accounts.title}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {accounts.tiles.map(t => (
            <Link
              key={t.path}
              to={t.path}
              className="group flex items-center gap-3 rounded-xl bg-card border border-border p-4 hover:border-foreground/25 hover:bg-muted/50 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="grid place-items-center size-11 shrink-0 rounded-lg bg-slate-800 text-white">
                <t.icon className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="font-semibold truncate">{t.label}</p>
                <p className="text-xs text-muted-foreground truncate">{t.hint}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">آخر الفواتير</h2>
          <Link to="/invoices" className="text-sm font-medium text-primary hover:underline inline-flex items-center gap-1">
            كل الفواتير <ArrowLeft className="size-3.5" />
          </Link>
        </div>
        <Card className="overflow-hidden">
          {loading ? (
            <div className="p-4 space-y-3"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
          ) : recentInvoices.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-muted-foreground">لا توجد فواتير بعد</p>
              <Button asChild className="mt-4"><Link to="/sales-invoice">أنشئ أول فاتورة بيع</Link></Button>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {recentInvoices.map(inv => (
                <li key={inv.id} className="flex items-center gap-4 px-5 py-3">
                  <span className={cn('grid place-items-center size-10 shrink-0 rounded-lg text-white text-xs font-bold', inv.type === 'purchase' ? 'bg-sky-700' : 'bg-emerald-700')}>
                    {inv.type === 'purchase' ? 'شراء' : 'بيع'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold truncate">{inv.entityName}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">#{inv.number} · {formatDate(inv.date)}</p>
                  </div>
                  <Badge className={getStatusColor(inv.status)} variant="secondary">{inv.status}</Badge>
                  <span className="font-bold tabular-nums w-32 text-left">{formatCurrency(inv.total)}</span>
                </li>
              ))}
            </ul>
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

          {window.electronAPI?.chooseBackupFolder && (
            <>
              <Button variant="outline" className="gap-2" onClick={() => backupToDrive(false)}>
                <CloudUpload className="size-4" />
                نسخ على جوجل درايف
              </Button>
              {driveFolder && (
                <Button variant="ghost" className="text-xs text-muted-foreground" onClick={() => backupToDrive(true)} title={driveFolder}>
                  تغيير فولدر الدرايف
                </Button>
              )}
            </>
          )}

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
              {appVersion && (
          <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span>نسخة البرنامج: <span className="font-semibold text-foreground tabular-nums">{appVersion}</span></span>
            <span>{updateStatusText(updateState)}</span>
            {updateState?.status === 'ready' ? (
              <Button size="sm" onClick={() => window.electronAPI?.installUpdate?.()}>ثبّت التحديث الآن</Button>
            ) : (
              <Button size="sm" variant="ghost" disabled={updateState?.status === 'checking' || updateState?.status === 'downloading'} onClick={() => window.electronAPI?.checkForUpdates?.()}>
                دوّر على تحديث
              </Button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
