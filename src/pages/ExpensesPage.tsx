import { shareHtml, canShare } from '@/lib/share';
import { printWhenReady } from '@/lib/print';
import { useState, useEffect } from 'react';
import { ExpensesAPI, Expense, ExpenseReport, DateFilter } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Receipt, Plus, Trash2, CalendarDays, RotateCcw,
  TrendingDown, BarChart3, Layers, FileText, Printer, Download, Share2
} from 'lucide-react';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';

export const CATEGORIES = [
  { value: 'نقل', label: 'نقل' },
  { value: 'إيجار', label: 'إيجار' },
  { value: 'عمال', label: 'عمال' },
  { value: 'كهرباء', label: 'كهرباء' },
  { value: 'مياه', label: 'مياه' },
  { value: 'أخرى', label: 'أخرى' },
];

export const CATEGORY_ICONS: Record<string, string> = {
  'نقل': '🚛',
  'إيجار': '🏠',
  'عمال': '👷',
  'كهرباء': '⚡',
  'مياه': '💧',
  'أخرى': '📌',
};

type PeriodPreset = 'last_month' | 'last_3_months' | 'last_6_months';

// Suggestions for the free-text category box: the defaults plus every category
// already used, so old entries stay searchable.
function useCategorySuggestions() {
  const [used, setUsed] = useState<string[]>([]);
  useEffect(() => {
    ExpensesAPI.list().then(list => setUsed(Array.from(new Set(list.map(e => e.category).filter(Boolean))))).catch(() => {});
  }, []);
  return Array.from(new Set([...CATEGORIES.map(c => c.value), ...used]));
}

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [report, setReport] = useState<ExpenseReport | null>(null);
  const [loading, setLoading] = useState(true);

  // Add form
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const categorySuggestions = useCategorySuggestions();

  // Date filter
  const [activePeriod, setActivePeriod] = useState<PeriodPreset | 'custom' | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const buildFilter = (): DateFilter => {
    const filter: DateFilter = {};
    if (activePeriod === 'custom') {
      if (dateFrom) filter.from = dateFrom;
      if (dateTo) filter.to = dateTo + 'T23:59:59';
    } else if (activePeriod !== 'all') {
      filter.period = activePeriod;
    }
    return filter;
  };

  const load = async () => {
    setLoading(true);
    try {
      const filter = buildFilter();
      const [list, rep] = await Promise.all([
        ExpensesAPI.list(filter),
        ExpensesAPI.report(filter),
      ]);
      setExpenses(list);
      setReport(rep);
    } catch (err: any) {
      toast.error('فشل في تحميل البيانات: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [activePeriod, dateFrom, dateTo]);

  const handleAdd = async () => {
    if (!category.trim()) { toast.error('اكتب الصنف'); return; }
    const amt = Number(amount);
    if (!amt || amt <= 0) { toast.error('يرجى إدخال مبلغ صحيح'); return; }

    setSubmitting(true);
    try {
      await ExpensesAPI.add({ category: category.trim(), amount: amt, note: note || undefined });
      toast.success(`تم إضافة مصروف: ${category} — ${formatCurrency(amt)}`);
      setCategory('');
      setAmount('');
      setNote('');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'فشل في إضافة المصروف');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('هل أنت متأكد من حذف هذا المصروف؟')) return;
    try {
      await ExpensesAPI.delete(id);
      toast.success('تم حذف المصروف');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'فشل في الحذف');
    }
  };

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
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-semibold text-foreground">المصروفات</h1>
        <ExpenseStatementModal />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">إجمالي المصروفات</p>
              {loading ? (
                <Skeleton className="h-8 w-32 mt-1" />
              ) : (
                <p className="text-2xl font-bold text-destructive mt-1">
                  {formatCurrency(report?.grandTotal || 0)}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">عدد المصروفات</p>
              {loading ? (
                <Skeleton className="h-8 w-20 mt-1" />
              ) : (
                <p className="text-2xl font-semibold text-foreground mt-1">{expenses.length}</p>
              )}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">عدد التصنيفات</p>
              {loading ? (
                <Skeleton className="h-8 w-20 mt-1" />
              ) : (
                <p className="text-2xl font-semibold text-foreground mt-1">
                  {report?.categories?.length || 0}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Add Expense Form */}
      <Card className="mb-6">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Plus className="w-5 h-5" /> إضافة مصروف جديد
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
            <div>
              <Label htmlFor="expense-category">الصنف *</Label>
              <Input
                id="expense-category"
                list="expense-category-list"
                value={category}
                onChange={e => setCategory(e.target.value)}
                placeholder="اكتب الصنف، مثلاً: نقل"
              />
              <datalist id="expense-category-list">
                {categorySuggestions.map(c => <option key={c} value={c} />)}
              </datalist>
            </div>
            <div>
              <Label>المبلغ (ج.م) *</Label>
              <Input
                type="number"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                placeholder="0"
                min="0"
              />
            </div>
            <div>
              <Label>ملاحظات</Label>
              <Input
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder="ملاحظات (اختياري)"
              />
            </div>
            <Button onClick={handleAdd} disabled={submitting} className="gap-2">
              <Plus className="w-4 h-4" />
              {submitting ? 'جارٍ الإضافة...' : 'إضافة مصروف'}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-3">
            ⚠️ سيتم خصم المبلغ من رصيد المحفظة تلقائياً
          </p>
        </CardContent>
      </Card>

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

      {/* Report: Category Breakdown */}
      {!loading && report && report.categories.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5" /> تقرير المصروفات حسب التصنيف
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">التصنيف</TableHead>
                  <TableHead className="text-right">عدد المصروفات</TableHead>
                  <TableHead className="text-right">الإجمالي</TableHead>
                  <TableHead className="text-right">النسبة</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.categories.map(cat => (
                  <TableRow key={cat.category}>
                    <TableCell className="font-medium">
                      {CATEGORY_ICONS[cat.category] || '📌'} {cat.category}
                    </TableCell>
                    <TableCell>{cat.count}</TableCell>
                    <TableCell className="font-bold text-destructive">
                      {formatCurrency(cat.total)}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-2 bg-muted rounded-full overflow-hidden">
                          <div
                            className="h-full bg-destructive rounded-full transition-all"
                            style={{ width: `${report.grandTotal > 0 ? (cat.total / report.grandTotal * 100) : 0}%` }}
                          />
                        </div>
                        <span className="text-sm text-muted-foreground">
                          {report.grandTotal > 0 ? (cat.total / report.grandTotal * 100).toFixed(1) : 0}%
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {/* Grand Total Row */}
                <TableRow className="bg-muted/50 font-bold">
                  <TableCell>الإجمالي</TableCell>
                  <TableCell>{report.categories.reduce((s, c) => s + c.count, 0)}</TableCell>
                  <TableCell className="text-destructive text-lg">
                    {formatCurrency(report.grandTotal)}
                  </TableCell>
                  <TableCell>100%</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Expenses List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Receipt className="w-5 h-5" />
            سجل المصروفات
            <Badge variant="secondary" className="mr-2">{expenses.length} مصروف</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : expenses.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <Receipt className="w-12 h-12 mx-auto mb-4 opacity-30" />
              <p className="text-lg">لا توجد مصروفات في الفترة المحددة</p>
              <p className="text-sm mt-1">قم بإضافة مصروف جديد من النموذج أعلاه</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-right">التاريخ</TableHead>
                    <TableHead className="text-right">التصنيف</TableHead>
                    <TableHead className="text-right">المبلغ</TableHead>
                    <TableHead className="text-right">ملاحظات</TableHead>
                    <TableHead className="text-center w-16">حذف</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {expenses.map(exp => (
                    <TableRow key={exp.id}>
                      <TableCell className="text-muted-foreground">
                        {formatDate(exp.created_at)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="gap-1">
                          {CATEGORY_ICONS[exp.category] || '📌'} {exp.category}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-bold text-destructive">
                        {formatCurrency(exp.amount)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {exp.note || '—'}
                      </TableCell>
                      <TableCell className="text-center">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:text-destructive h-8 w-8 p-0"
                          onClick={() => handleDelete(exp.id)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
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

// ── Expense Statement Modal ──────────────────────────────────────────────
function ExpenseStatementModal() {
  const categorySuggestions = useCategorySuggestions();
  const [open, setOpen] = useState(false);
  const [statement, setStatement] = useState<Expense[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  // Filters
  const [activePeriod, setActivePeriod] = useState<PeriodPreset | 'custom' | 'all'>('last_month');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  const printRef = import('react').then(r => r.useRef<HTMLDivElement>(null)); // Actually we can just use normal useRef, but top level useRef needs import.
  const modalPrintRef = (null as any); // hack for typescript if we strictly need it, but let's just use window.print on a crafted HTML.

  const loadStatement = async () => {
    setLoading(true);
    try {
      const filter: DateFilter = {};
      if (activePeriod === 'custom') {
        if (dateFrom) filter.from = dateFrom;
        if (dateTo) filter.to = dateTo + 'T23:59:59';
      } else if (activePeriod !== 'all') {
        filter.period = activePeriod;
      }
      if (catFilter && catFilter !== 'all') {
        filter.category = catFilter;
      }
      
      const list = await ExpensesAPI.list(filter);
      setStatement(list);
      setTotal(list.reduce((sum, item) => sum + item.amount, 0));
    } catch (err: any) {
      toast.error('فشل في تحميل كشف الحساب');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) loadStatement();
  }, [open, activePeriod, dateFrom, dateTo, catFilter]);

  // The statement as a standalone HTML page (used by print and share).
  const buildStatementHtml = () => {
    let rowsHtml = statement.map(exp => `
      <tr>
        <td>${formatDate(exp.created_at)}</td>
        <td>${exp.category}</td>
        <td>${formatCurrency(exp.amount)}</td>
        <td>${exp.note || '—'}</td>
      </tr>
    `).join('');

    return `
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8" />
        <title>كشف حساب المصروفات</title>
        <link href="https://fonts.googleapis.com/css2?family=Readex+Pro:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <style>
          body { font-family:'Readex Pro',Tahoma,sans-serif; direction: rtl; padding: 20px; }
          h1 { text-align: center; margin-bottom: 20px; color: #2a211b; }
          .summary { display: flex; justify-content: space-between; margin-bottom: 20px; font-weight: bold; font-size: 18px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: right; }
          th { background-color: #2a211b; color: white; }
        </style>
      </head>
      <body>
        <h1>كشف حساب المصروفات</h1>
        <div class="summary">
          <span>التصنيف: ${catFilter === 'all' ? 'الكل' : catFilter}</span>
          <span>إجمالي المصروفات: ${formatCurrency(total)}</span>
          <span>عدد العمليات: ${statement.length}</span>
        </div>
        <table>
          <thead>
            <tr><th>التاريخ</th><th>التصنيف</th><th>المبلغ</th><th>ملاحظات</th></tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </body>
      </html>
    `;
  };

  const handlePrint = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.document.write(buildStatementHtml());
    printWindow.document.close();
    printWhenReady(printWindow);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <FileText className="w-4 h-4" /> عرض كشف الحساب
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col p-0">
        <div className="p-4 border-b border-border bg-muted/30">
          <h2 className="text-xl font-bold mb-4">فلترة كشف حساب المصروفات</h2>
          <div className="flex flex-wrap gap-4 items-end">
            <div>
              <Label className="text-xs mb-1 block">التصنيف</Label>
              <Select value={catFilter} onValueChange={setCatFilter}>
                <SelectTrigger className="w-40 bg-background"><SelectValue placeholder="الكل" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">الكل</SelectItem>
                  {categorySuggestions.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            
            <div className="flex gap-2">
              <Button variant={activePeriod === 'all' ? 'default' : 'outline'} size="sm" onClick={() => setActivePeriod('all')}>الكل</Button>
              <Button variant={activePeriod === 'last_month' ? 'default' : 'outline'} size="sm" onClick={() => setActivePeriod('last_month')}>آخر شهر</Button>
              <Button variant={activePeriod === 'last_3_months' ? 'default' : 'outline'} size="sm" onClick={() => setActivePeriod('last_3_months')}>3 شهور</Button>
              <Button variant={activePeriod === 'custom' ? 'default' : 'outline'} size="sm" onClick={() => setActivePeriod('custom')}>مخصص</Button>
            </div>

            {activePeriod === 'custom' && (
              <div className="flex gap-2">
                <div><Label className="text-xs">من</Label><Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="h-9 w-36 bg-background" /></div>
                <div><Label className="text-xs">إلى</Label><Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="h-9 w-36 bg-background" /></div>
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="space-y-4"><Skeleton className="h-10 w-full"/><Skeleton className="h-20 w-full"/></div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 mb-4">
                <Card><CardContent className="p-4 text-center"><p className="text-sm text-muted-foreground">إجمالي المصروفات</p><p className="text-2xl font-bold text-destructive">{formatCurrency(total)}</p></CardContent></Card>
                <Card><CardContent className="p-4 text-center"><p className="text-sm text-muted-foreground">عدد العمليات</p><p className="text-2xl font-bold">{statement.length}</p></CardContent></Card>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-right">التاريخ</TableHead>
                    <TableHead className="text-right">التصنيف</TableHead>
                    <TableHead className="text-right">المبلغ</TableHead>
                    <TableHead className="text-right">ملاحظات</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {statement.length === 0 ? (
                    <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground py-8">لا توجد حركات بهذه الفلترة</TableCell></TableRow>
                  ) : statement.map((exp) => (
                    <TableRow key={exp.id}>
                      <TableCell>{formatDate(exp.created_at)}</TableCell>
                      <TableCell><Badge variant="outline">{exp.category}</Badge></TableCell>
                      <TableCell className="font-bold text-destructive">{formatCurrency(exp.amount)}</TableCell>
                      <TableCell>{exp.note || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
        </div>

        <div className="p-4 border-t border-border bg-muted/30 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>إغلاق</Button>
          <Button onClick={handlePrint} disabled={statement.length === 0} className="gap-2"><Printer className="w-4 h-4"/> طباعة الكشف</Button>
          {canShare() && (
            <Button onClick={() => shareHtml(buildStatementHtml(), 'كشف_المصروفات', 'pdf')} disabled={statement.length === 0} variant="outline" className="gap-2"><Share2 className="w-4 h-4"/> مشاركة PDF</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
