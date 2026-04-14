import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { PersonalAccountsAPI, PersonalAccount } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency } from '@/lib/formatters';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { UserPlus, ArrowUpCircle, ArrowDownCircle, FileText, Trash2, Users2 } from 'lucide-react';

export default function PersonalAccountsPage() {
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState<PersonalAccount[]>([]);
  const [loading, setLoading] = useState(true);

  // Add person form
  const [newName, setNewName] = useState('');

  // Transaction dialog
  const [txOpen, setTxOpen] = useState(false);
  const [txType, setTxType] = useState<'deposit' | 'withdrawal'>('deposit');
  const [txPersonId, setTxPersonId] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txNote, setTxNote] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const data = await PersonalAccountsAPI.list();
      setAccounts(data);
    } catch (err: any) {
      toast.error('فشل في تحميل البيانات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleAddPerson = async () => {
    if (!newName.trim()) { toast.error('يرجى إدخال الاسم'); return; }
    try {
      await PersonalAccountsAPI.add({ name: newName.trim() });
      toast.success('تم إضافة الحساب بنجاح');
      setNewName('');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'فشل في إضافة الحساب');
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`هل أنت متأكد من حذف حساب "${name}"؟`)) return;
    try {
      await PersonalAccountsAPI.delete(id);
      toast.success('تم حذف الحساب');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'فشل في الحذف');
    }
  };

  const openTransaction = (type: 'deposit' | 'withdrawal', personId: string) => {
    setTxType(type);
    setTxPersonId(personId);
    setTxAmount('');
    setTxNote('');
    setTxOpen(true);
  };

  const handleTransaction = async () => {
    const amt = Number(txAmount);
    if (!txPersonId || !amt || amt <= 0) { toast.error('يرجى إدخال بيانات صحيحة'); return; }

    try {
      if (txType === 'deposit') {
        await PersonalAccountsAPI.deposit({ personId: txPersonId, amount: amt, note: txNote || undefined, date: new Date().toISOString() });
        toast.success(`تم إيداع ${formatCurrency(amt)} بنجاح`);
      } else {
        await PersonalAccountsAPI.withdraw({ personId: txPersonId, amount: amt, note: txNote || undefined, date: new Date().toISOString() });
        toast.success(`تم سحب ${formatCurrency(amt)} بنجاح`);
      }
      setTxOpen(false);
      await load();
    } catch (err: any) {
      toast.error(err.message || 'فشل في العملية');
    }
  };

  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);

  return (
    <div>
      <h1 className="text-2xl font-bold text-foreground mb-6">الحسابات الشخصية</h1>

      {/* Summary + Add Form */}
      <div className="grid gap-6 lg:grid-cols-3 mb-6">
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">عدد الحسابات</p>
              <p className="text-2xl font-bold text-foreground mt-1">{accounts.length}</p>
            </div>
            <Users2 className="w-10 h-10 text-primary opacity-80" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">إجمالي الأرصدة المستحقة</p>
              <p className={`text-2xl font-bold mt-1 ${totalBalance > 0 ? 'text-destructive' : 'text-accent'}`}>
                {formatCurrency(totalBalance)}
              </p>
              {totalBalance > 0 && <p className="text-xs text-muted-foreground mt-1">مستحق للأشخاص</p>}
            </div>
            <ArrowUpCircle className="w-10 h-10 text-destructive opacity-80" />
          </CardContent>
        </Card>

        {/* Add Person */}
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base flex items-center gap-2"><UserPlus className="w-5 h-5" /> إضافة حساب جديد</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div>
              <Label>اسم الشخص</Label>
              <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="أدخل الاسم..." />
            </div>
            <Button onClick={handleAddPerson} className="w-full">إضافة</Button>
          </CardContent>
        </Card>
      </div>

      {/* Accounts Table */}
      <Card>
        <CardHeader>
          <CardTitle>قائمة الحسابات</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : accounts.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <Users2 className="w-12 h-12 mx-auto mb-4 opacity-30" />
              <p className="text-lg">لا توجد حسابات شخصية</p>
              <p className="text-sm mt-1">قم بإضافة حساب جديد من النموذج أعلاه</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">الاسم</TableHead>
                  <TableHead className="text-right">الرصيد</TableHead>
                  <TableHead className="text-center">العمليات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {accounts.map(account => (
                  <TableRow key={account.id}>
                    <TableCell className="font-medium">{account.name}</TableCell>
                    <TableCell>
                      <span className={`font-bold ${account.balance > 0 ? 'text-destructive' : account.balance < 0 ? 'text-accent' : 'text-foreground'}`}>
                        {formatCurrency(account.balance)}
                      </span>
                      {account.balance > 0 && <span className="text-xs text-muted-foreground mr-2">(مستحق له)</span>}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1 text-accent border-accent/30 hover:bg-accent/10"
                          onClick={() => openTransaction('deposit', account.id)}
                        >
                          <ArrowUpCircle className="w-3.5 h-3.5" /> إيداع
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1 text-destructive border-destructive/30 hover:bg-destructive/10"
                          onClick={() => openTransaction('withdrawal', account.id)}
                        >
                          <ArrowDownCircle className="w-3.5 h-3.5" /> سحب
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="gap-1"
                          onClick={() => navigate(`/personal-accounts/${account.id}/statement`)}
                        >
                          <FileText className="w-3.5 h-3.5" /> كشف حساب
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDelete(account.id, account.name)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Transaction Dialog */}
      <Dialog open={txOpen} onOpenChange={setTxOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {txType === 'deposit' ? (
                <><ArrowUpCircle className="w-5 h-5 text-accent" /> إيداع</>
              ) : (
                <><ArrowDownCircle className="w-5 h-5 text-destructive" /> سحب</>
              )}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              {txType === 'deposit' 
                ? 'الشخص يضيف مبلغ للنظام — يزداد رصيد المحفظة ويزداد المبلغ المستحق للشخص' 
                : 'الشخص يسحب مبلغ من النظام — يقل رصيد المحفظة ويقل المبلغ المستحق للشخص'}
            </p>
            <div>
              <Label>المبلغ (ج.م)</Label>
              <Input value={txAmount} onChange={e => setTxAmount(e.target.value)} type="number" placeholder="0" />
            </div>
            <div>
              <Label>ملاحظات</Label>
              <Input value={txNote} onChange={e => setTxNote(e.target.value)} placeholder="ملاحظات (اختياري)" />
            </div>
            <Button 
              onClick={handleTransaction} 
              className="w-full"
              variant={txType === 'deposit' ? 'default' : 'destructive'}
            >
              {txType === 'deposit' ? 'تأكيد الإيداع' : 'تأكيد السحب'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
