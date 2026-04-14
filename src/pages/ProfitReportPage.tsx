import { useState, useEffect } from 'react';
import { ProfitAPI, ProfitReport, ProfitProductRow, DateFilter } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCurrency } from '@/lib/formatters';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import {
  TrendingUp, TrendingDown, DollarSign, CalendarDays, RotateCcw,
  BarChart3, ShoppingCart, Package, Receipt, ArrowDown, ArrowUp,
} from 'lucide-react';

type PeriodPreset = 'last_month' | 'last_3_months' | 'last_6_months';

export default function ProfitReportPage() {
  const [report, setReport] = useState<ProfitReport | null>(null);
  const [loading, setLoading] = useState(true);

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
      const data = await ProfitAPI.report(buildFilter());
      setReport(data);
    } catch (err: any) {
      toast.error('فشل في تحميل التقرير: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [activePeriod, dateFrom, dateTo]);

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

  const summary = report?.summary;
  const products = report?.products || [];

  return (
    <div>
      <h1 className="text-2xl font-bold text-foreground mb-6">تقرير الأرباح</h1>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        {/* Total Sales */}
        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">إجمالي البيع</p>
              {loading ? (
                <Skeleton className="h-7 w-28 mt-1" />
              ) : (
                <p className="text-xl font-bold text-primary mt-1">
                  {formatCurrency(summary?.totalSell || 0)}
                </p>
              )}
            </div>
            <ShoppingCart className="w-8 h-8 text-primary opacity-70" />
          </CardContent>
        </Card>

        {/* Total Cost */}
        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">إجمالي الشراء</p>
              {loading ? (
                <Skeleton className="h-7 w-28 mt-1" />
              ) : (
                <p className="text-xl font-bold text-orange-500 mt-1">
                  {formatCurrency(summary?.totalCost || 0)}
                </p>
              )}
            </div>
            <Package className="w-8 h-8 text-orange-500 opacity-70" />
          </CardContent>
        </Card>

        {/* Gross Profit */}
        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">إجمالي الأرباح</p>
              {loading ? (
                <Skeleton className="h-7 w-28 mt-1" />
              ) : (
                <p className={`text-xl font-bold mt-1 ${(summary?.grossProfit || 0) >= 0 ? 'text-accent' : 'text-destructive'}`}>
                  {formatCurrency(summary?.grossProfit || 0)}
                </p>
              )}
            </div>
            <TrendingUp className="w-8 h-8 text-accent opacity-70" />
          </CardContent>
        </Card>

        {/* Total Expenses */}
        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">إجمالي المصروفات</p>
              {loading ? (
                <Skeleton className="h-7 w-28 mt-1" />
              ) : (
                <p className="text-xl font-bold text-destructive mt-1">
                  {formatCurrency(summary?.totalExpenses || 0)}
                </p>
              )}
            </div>
            <Receipt className="w-8 h-8 text-destructive opacity-70" />
          </CardContent>
        </Card>

        {/* Net Profit */}
        <Card className={`ring-2 ${(summary?.netProfit || 0) >= 0 ? 'ring-accent/30' : 'ring-destructive/30'}`}>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-semibold">صافي الربح</p>
              {loading ? (
                <Skeleton className="h-7 w-28 mt-1" />
              ) : (
                <p className={`text-xl font-black mt-1 ${(summary?.netProfit || 0) >= 0 ? 'text-accent' : 'text-destructive'}`}>
                  {formatCurrency(summary?.netProfit || 0)}
                </p>
              )}
            </div>
            <DollarSign className={`w-8 h-8 opacity-70 ${(summary?.netProfit || 0) >= 0 ? 'text-accent' : 'text-destructive'}`} />
          </CardContent>
        </Card>
      </div>

      {/* Net Profit Breakdown */}
      {!loading && summary && (
        <Card className="mb-6">
          <CardContent className="p-4">
            <div className="flex flex-wrap items-center justify-center gap-4 text-sm">
              <span className="flex items-center gap-1 font-semibold">
                <ArrowUp className="w-4 h-4 text-accent" />
                الأرباح: {formatCurrency(summary.grossProfit)}
              </span>
              <span className="text-muted-foreground">−</span>
              <span className="flex items-center gap-1 font-semibold">
                <ArrowDown className="w-4 h-4 text-destructive" />
                المصروفات: {formatCurrency(summary.totalExpenses)}
              </span>
              <span className="text-muted-foreground">=</span>
              <span className={`flex items-center gap-1 font-black text-base ${summary.netProfit >= 0 ? 'text-accent' : 'text-destructive'}`}>
                <DollarSign className="w-4 h-4" />
                صافي الربح: {formatCurrency(summary.netProfit)}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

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

      {/* Per-Product Profit Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5" />
            تحليل الأرباح حسب المنتج
            <Badge variant="secondary" className="mr-2">{products.length} منتج</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground">
              <BarChart3 className="w-12 h-12 mx-auto mb-4 opacity-30" />
              <p className="text-lg">لا توجد بيانات أرباح في الفترة المحددة</p>
              <p className="text-sm mt-1">تأكد من وجود فواتير بيع وشراء</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-right">اسم المنتج</TableHead>
                    <TableHead className="text-right">الكمية المباعة</TableHead>
                    <TableHead className="text-right">متوسط سعر الشراء</TableHead>
                    <TableHead className="text-right">متوسط سعر البيع</TableHead>
                    <TableHead className="text-right">إجمالي البيع</TableHead>
                    <TableHead className="text-right">إجمالي الشراء</TableHead>
                    <TableHead className="text-right font-bold">الربح</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.map(product => (
                    <TableRow key={product.productId}>
                      <TableCell className="font-medium">{product.productName}</TableCell>
                      <TableCell>{product.qtySold}</TableCell>
                      <TableCell className="text-orange-500">
                        {formatCurrency(product.avgBuyPrice)}
                      </TableCell>
                      <TableCell className="text-primary">
                        {formatCurrency(product.avgSellPrice)}
                      </TableCell>
                      <TableCell>{formatCurrency(product.totalSell)}</TableCell>
                      <TableCell>{formatCurrency(product.totalCost)}</TableCell>
                      <TableCell>
                        <span className={`font-bold text-base ${product.profit >= 0 ? 'text-accent' : 'text-destructive'}`}>
                          {product.profit >= 0 ? '+' : ''}{formatCurrency(product.profit)}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}

                  {/* Totals Row */}
                  {summary && (
                    <TableRow className="bg-muted/50 font-bold border-t-2">
                      <TableCell>الإجمالي</TableCell>
                      <TableCell>{products.reduce((s, p) => s + p.qtySold, 0)}</TableCell>
                      <TableCell>—</TableCell>
                      <TableCell>—</TableCell>
                      <TableCell className="text-primary">{formatCurrency(summary.totalSell)}</TableCell>
                      <TableCell className="text-orange-500">{formatCurrency(summary.totalCost)}</TableCell>
                      <TableCell>
                        <span className={`text-lg font-black ${summary.grossProfit >= 0 ? 'text-accent' : 'text-destructive'}`}>
                          {summary.grossProfit >= 0 ? '+' : ''}{formatCurrency(summary.grossProfit)}
                        </span>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
