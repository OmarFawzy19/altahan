import { useState, useEffect } from 'react';
import { WalletAPI, WalletInfo, WalletStatementEntry, DateFilter } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { toast } from 'sonner';
import { Wallet as WalletIcon, TrendingUp, TrendingDown, CalendarDays, RotateCcw } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';

type PeriodPreset = 'last_month' | 'last_3_months' | 'last_6_months';

export default function WalletPage() {
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [transactions, setTransactions] = useState<WalletStatementEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Date Filter
  const [activePeriod, setActivePeriod] = useState<PeriodPreset | 'custom' | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const filter: DateFilter = {};
      if (activePeriod === 'custom') {
        if (dateFrom) filter.from = dateFrom;
        if (dateTo) filter.to = dateTo + 'T23:59:59';
      } else if (activePeriod !== 'all') {
        filter.period = activePeriod;
      }

      const [w, statement] = await Promise.all([
        WalletAPI.get(),
        WalletAPI.getStatement(filter),
      ]);
      setWallet(w);
      setTransactions(statement.transactions);
    } catch (err: any) {
      toast.error('فشل في تحميل البيانات: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [activePeriod, dateFrom, dateTo]);

  const totalIn = transactions.filter(t => t.direction === '+').reduce((s, t) => s + t.amount, 0);
  const totalOut = transactions.filter(t => t.direction === '-').reduce((s, t) => s + t.amount, 0);

  const resetFilters = () => {
    setActivePeriod('all');
    setDateFrom('');
    setDateTo('');
  };

  const periodButtons: { key: PeriodPreset | 'all'; label: string }[] = [
    { key: 'all', label: 'الكل' },
    { key: 'last_month', label: 'آخر شهر' },
    { key: 'last_3_months', label: 'آخر 3 شهور' },
    { key: 'last_6_months', label: 'آخر 6 شهور' },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold text-foreground mb-6">كشف حساب المحفظة</h1>

      {/* Balance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">رصيد المحفظة</p>
              {loading ? (
                <Skeleton className="h-8 w-32 mt-1" />
              ) : (
                <p className="text-2xl font-bold text-primary mt-1">{formatCurrency(wallet?.balance || 0)}</p>
              )}
            </div>
            <WalletIcon className="w-10 h-10 text-primary opacity-80" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">إجمالي الوارد</p>
              {loading ? (
                <Skeleton className="h-8 w-32 mt-1" />
              ) : (
                <p className="text-2xl font-bold text-accent mt-1">+{formatCurrency(totalIn)}</p>
              )}
            </div>
            <TrendingUp className="w-10 h-10 text-accent opacity-80" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">إجمالي الصادر</p>
              {loading ? (
                <Skeleton className="h-8 w-32 mt-1" />
              ) : (
                <p className="text-2xl font-bold text-destructive mt-1">-{formatCurrency(totalOut)}</p>
              )}
            </div>
            <TrendingDown className="w-10 h-10 text-destructive opacity-80" />
          </CardContent>
        </Card>
      </div>

      {/* Date Filter Toolbar */}
      <Card className="mb-6">
        <CardContent className="p-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div className="flex gap-2 flex-wrap">
              {periodButtons.map(btn => (
                <Button
                  key={btn.key}
                  variant={activePeriod === btn.key ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => { setActivePeriod(btn.key as PeriodPreset | 'all'); setDateFrom(''); setDateTo(''); }}
                >
                  {btn.label}
                </Button>
              ))}
              <Button
                variant={activePeriod === 'custom' ? 'default' : 'outline'}
                size="sm"
                onClick={() => setActivePeriod('custom')}
                className="gap-1"
              >
                <CalendarDays className="w-3.5 h-3.5" /> فترة مخصصة
              </Button>
            </div>

            {activePeriod === 'custom' && (
              <div className="flex gap-3 items-end">
                <div>
                  <Label className="text-xs">من تاريخ</Label>
                  <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-40 h-9" />
                </div>
                <div>
                  <Label className="text-xs">إلى تاريخ</Label>
                  <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-40 h-9" />
                </div>
              </div>
            )}

            {activePeriod !== 'all' && (
              <Button variant="ghost" size="sm" onClick={resetFilters} className="gap-1 text-muted-foreground">
                <RotateCcw className="w-3.5 h-3.5" /> إلغاء الفلاتر
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Statement Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarDays className="w-5 h-5" />
            كشف الحساب
            <Badge variant="secondary" className="mr-2">{transactions.length} حركة</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : transactions.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <WalletIcon className="w-12 h-12 mx-auto mb-4 opacity-30" />
              <p className="text-lg">لا توجد حركات في الفترة المحددة</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-right">التاريخ</TableHead>
                    <TableHead className="text-right">النوع</TableHead>
                    <TableHead className="text-right">الوصف</TableHead>
                    <TableHead className="text-right">المبلغ</TableHead>
                    <TableHead className="text-right font-bold text-primary">الرصيد المتحرك</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transactions.map(tx => (
                    <TableRow key={tx.id}>
                      <TableCell className="text-muted-foreground">{formatDate(tx.date)}</TableCell>
                      <TableCell>
                        <Badge variant={tx.direction === '+' ? 'default' : 'secondary'}>
                          {tx.typeLabel}
                        </Badge>
                      </TableCell>
                      <TableCell>{tx.description || '—'}</TableCell>
                      <TableCell className={`font-bold ${tx.direction === '+' ? 'text-accent' : 'text-destructive'}`}>
                        {tx.direction}{formatCurrency(tx.amount)}
                      </TableCell>
                      <TableCell className="font-bold">
                        {formatCurrency(tx.runningBalance)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}