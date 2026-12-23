import { useState, useMemo, useEffect } from 'react';
import { InvoicesAPI, Invoice, DateFilter } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { formatCurrency, formatDate, getStatusColor } from '@/lib/formatters';
import { Search, FileText, CalendarDays, RotateCcw, Trash2 } from 'lucide-react';
import InvoicePreview from '@/components/InvoicePreview';

type PeriodPreset = 'last_month' | 'last_3_months' | 'last_6_months';

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  // Date filter
  const [activePeriod, setActivePeriod] = useState<PeriodPreset | 'custom' | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const loadInvoices = async () => {
    const filter: DateFilter = {};
    if (activePeriod === 'custom') {
      if (dateFrom) filter.from = dateFrom;
      if (dateTo) filter.to = dateTo + 'T23:59:59';
    } else if (activePeriod !== 'all') {
      filter.period = activePeriod;
    }
    const data = await InvoicesAPI.list(filter);
    setInvoices(data);
  };

  useEffect(() => { loadInvoices(); }, [activePeriod, dateFrom, dateTo]);

  const filtered = useMemo(() => {
    let result = [...invoices].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    if (typeFilter !== 'all') result = result.filter(i => i.type === typeFilter);
    if (search.trim()) {
      const q = search.trim();
      result = result.filter(i => i.number.toString().includes(q) || i.entityName.includes(q));
    }
    return result;
  }, [invoices, typeFilter, search]);

  const resetDateFilters = () => {
    setActivePeriod('all');
    setDateFrom('');
    setDateTo('');
  };

  const handleDeleteInvoice = async (e: React.MouseEvent, inv: Invoice) => {
    e.stopPropagation();
    const typeLabel = inv.status === 'مرتجع'
      ? (inv.type === 'sale' ? 'مرتجع مبيعات' : 'مرتجع مشتريات')
      : (inv.type === 'sale' ? 'فاتورة بيع' : 'فاتورة شراء');
    if (!confirm(`حذف ${typeLabel} #${inv.number} — ${inv.entityName}\nالمبلغ: ${inv.total.toLocaleString()} ج.\n\nسيتم عكس جميع آثارها (المحفظة • الرصيد • المخزون). هل أنت متأكد؟`)) return;
    try {
      await InvoicesAPI.delete(inv.id);
      await loadInvoices();
    } catch (err: any) {
      alert(err.message || 'حدث خطأ أثناء الحذف');
    }
  };

  const periodButtons: { key: PeriodPreset | 'all'; label: string }[] = [
    { key: 'all', label: 'الكل' },
    { key: 'last_month', label: 'آخر شهر' },
    { key: 'last_3_months', label: 'آخر 3 شهور' },
    { key: 'last_6_months', label: 'آخر 6 شهور' },
  ];

  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground mb-6">سجل الفواتير</h1>
      <Card className="mb-6">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[200px]">
              <Label>بحث</Label>
              <div className="relative">
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="رقم الفاتورة أو اسم العميل/المورد" className="pr-10" />
              </div>
            </div>
            <div className="w-48">
              <Label>نوع الفاتورة</Label>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">الكل</SelectItem>
                  <SelectItem value="sale">بيع</SelectItem>
                  <SelectItem value="purchase">شراء</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Date Filter */}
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

      {filtered.length === 0 ? (
        <Card><CardContent className="p-12 text-center text-muted-foreground">
          <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p className="text-lg">لا توجد فواتير</p>
        </CardContent></Card>
      ) : (
        <Card><CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border bg-muted/50">
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">رقم</th>
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">النوع</th>
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">العميل / المورد</th>
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">التاريخ</th>
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">الإجمالي</th>
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">المدفوع</th>
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">الباقي</th>
                <th className="text-right py-3 px-4 text-muted-foreground font-medium">الحالة</th>
                <th className="py-3 px-4"></th>
              </tr></thead>
              <tbody>
                {filtered.map(inv => (
                  <tr key={inv.id} onClick={() => setPreviewInvoice(inv)} className="border-b border-border/50 hover:bg-muted/30 cursor-pointer transition-colors">
                    <td className="py-3 px-4 font-medium">{inv.number}</td>
                    <td className="py-3 px-4">
                      {inv.status === 'مرتجع' ? (
                        <Badge variant="outline" className="border-warning/50 text-warning">
                          {inv.type === 'sale' ? 'مرتجع مبيعات' : 'مرتجع مشتريات'}
                        </Badge>
                      ) : (
                        <Badge variant={inv.type === 'sale' ? 'default' : 'secondary'}>
                          {inv.type === 'sale' ? 'بيع' : 'شراء'}
                        </Badge>
                      )}
                    </td>
                    <td className="py-3 px-4">{inv.entityName}</td>
                    <td className="py-3 px-4 text-muted-foreground">{formatDate(inv.date)}</td>
                    <td className="py-3 px-4">{formatCurrency(inv.total)}</td>
                    <td className="py-3 px-4">{formatCurrency(inv.paid)}</td>
                    <td className="py-3 px-4 font-medium text-destructive">{formatCurrency(inv.remaining)}</td>
                    <td className="py-3 px-4"><span className={`text-xs px-2 py-1 rounded-full font-medium ${getStatusColor(inv.status)}`}>{inv.status}</span></td>
                    <td className="py-2 px-3" onClick={e => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        onClick={(e) => handleDeleteInvoice(e, inv)}
                        title="حذف الفاتورة"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent></Card>
      )}
      <InvoicePreview invoice={previewInvoice} open={!!previewInvoice} onClose={() => setPreviewInvoice(null)} onInvoiceChange={inv => { setPreviewInvoice(inv); loadInvoices(); }} />
    </div>
  );
}