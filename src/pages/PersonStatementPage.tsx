import { buildDocument, docHeader, docFooter, elementHtml, outputDocument, DocAction, docFileName } from '@/lib/document';
import { DocumentActions } from '@/components/DocumentActions';
import { useCompanySettings } from '@/lib/company';
import { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { PersonalAccountsAPI, PersonalAccount, PersonalTransactionEntry, DateFilter } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowRight, CalendarDays, RotateCcw, ArrowUpCircle, ArrowDownCircle } from 'lucide-react';

type PeriodPreset = 'last_month' | 'last_3_months' | 'last_6_months';

export default function PersonStatementPage() {
  const { id } = useParams<{ id: string }>();
  const [person, setPerson] = useState<PersonalAccount | null>(null);
  const docRef = useRef<HTMLDivElement>(null);
  const company = useCompanySettings();
  const [transactions, setTransactions] = useState<PersonalTransactionEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Date filter
  const [activePeriod, setActivePeriod] = useState<PeriodPreset | 'custom' | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const load = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const filter: DateFilter = {};
      if (activePeriod === 'custom') {
        if (dateFrom) filter.from = dateFrom;
        if (dateTo) filter.to = dateTo + 'T23:59:59';
      } else if (activePeriod !== 'all') {
        filter.period = activePeriod;
      }

      const statement = await PersonalAccountsAPI.getStatement(id, filter);
      setPerson(statement.person);
      setTransactions(statement.transactions);
    } catch (err: any) {
      toast.error('فشل في تحميل البيانات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [id, activePeriod, dateFrom, dateTo]);

  const totalDeposits = transactions.filter(t => t.type === 'deposit').reduce((s, t) => s + t.amount, 0);
  const totalWithdrawals = transactions.filter(t => t.type === 'withdrawal').reduce((s, t) => s + t.amount, 0);

  // Print / PDF / image / share: the statement as on screen, inside the standard A4 document.
  const runDocument = async (action: DocAction) => {
    if (!docRef.current || !person) return;
    const periodLine = (dateFrom || dateTo) ? `الفترة: ${dateFrom || 'البداية'} إلى ${dateTo || 'اليوم'}` : '';
    const body = docHeader(company, `كشف حساب: ${person.name}`, [periodLine, `تاريخ الإصدار: ${new Date().toLocaleDateString('ar-EG')}`])
      + elementHtml(docRef.current, true) + docFooter(company);
    await outputDocument(buildDocument(`كشف حساب: ${person.name}`, body), docFileName('Account-Statement'), action);
  };

  const resetDateFilters = () => {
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

  if (loading && !person) {
    return <div className="text-center py-12 text-muted-foreground">جاري التحميل...</div>;
  }

  if (!person) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">الحساب غير موجود</p>
        <Link to="/personal-accounts"><Button variant="outline" className="mt-4">العودة للحسابات</Button></Link>
      </div>
    );
  }

  return (
    <div className="print-container" ref={docRef}>
      {/* Header */}
      <div className="flex items-center justify-between mb-6" data-doc-skip>
        <div className="flex items-center gap-3">
          <Link to="/personal-accounts" className="no-print">
            <Button variant="ghost" size="icon"><ArrowRight className="w-5 h-5" /></Button>
          </Link>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">كشف حساب: {person.name}</h1>
            <p className="text-sm text-muted-foreground">
              الرصيد الحالي: <span className={`font-bold ${person.balance > 0 ? 'text-destructive' : 'text-success'}`}>{formatCurrency(person.balance)}</span>
              {person.balance > 0 && ' (مستحق للشخص)'}
            </p>
          </div>
        </div>
        <DocumentActions run={runDocument} />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-sm text-muted-foreground">إجمالي الإيداعات</p>
            <p className="text-xl font-bold text-success">{formatCurrency(totalDeposits)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-sm text-muted-foreground">إجمالي المسحوبات</p>
            <p className="text-xl font-bold text-destructive">{formatCurrency(totalWithdrawals)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-sm text-muted-foreground">الرصيد الحالي</p>
            <p className={`text-xl font-bold ${person.balance > 0 ? 'text-destructive' : 'text-success'}`}>
              {formatCurrency(person.balance)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Date Filter */}
      <Card className="mb-6 no-print">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap gap-2 items-end">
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
            {activePeriod !== 'all' && (
              <Button variant="ghost" size="sm" onClick={resetDateFilters} className="gap-1 text-muted-foreground">
                <RotateCcw className="w-3.5 h-3.5" /> إلغاء
              </Button>
            )}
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
        </CardContent>
      </Card>

      {/* Statement Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            كشف الحساب
            <Badge variant="secondary">{transactions.length} حركة</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : transactions.length === 0 ? (
            <p className="text-center text-muted-foreground py-12">لا توجد حركات</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">التاريخ</TableHead>
                  <TableHead className="text-right">النوع</TableHead>
                  <TableHead className="text-right">المبلغ</TableHead>
                  <TableHead className="text-right">ملاحظات</TableHead>
                  <TableHead className="text-right font-bold text-primary">الرصيد المتحرك</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map(tx => (
                  <TableRow key={tx.id}>
                    <TableCell className="text-muted-foreground">{formatDate(tx.date)}</TableCell>
                    <TableCell>
                      <Badge variant={tx.type === 'deposit' ? 'default' : 'secondary'} className="gap-1">
                        {tx.type === 'deposit' ? <ArrowUpCircle className="w-3 h-3" /> : <ArrowDownCircle className="w-3 h-3" />}
                        {tx.typeLabel}
                      </Badge>
                    </TableCell>
                    <TableCell className={`font-bold ${tx.type === 'deposit' ? 'text-success' : 'text-destructive'}`}>
                      {tx.type === 'deposit' ? '+' : '-'}{formatCurrency(tx.amount)}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{tx.note || '—'}</TableCell>
                    <TableCell className="font-bold">{formatCurrency(tx.runningBalance)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
