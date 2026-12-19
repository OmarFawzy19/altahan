import { useState, useEffect } from 'react';
import { CustomersAPI, SuppliersAPI, PaymentsAPI, Customer, Supplier, Payment } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { toast } from 'sonner';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { CalendarDays, RotateCcw } from 'lucide-react';

type PeriodPreset = 'last_month' | 'last_3_months' | 'last_6_months';

export default function PaymentsPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  // Add Payment form
  const [entityType, setEntityType] = useState<'customer' | 'supplier'>('customer');
  const [entityId, setEntityId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [paymentSource, setPaymentSource] = useState<'wallet' | 'external'>('wallet');

  // Filtering list
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [filterType, setFilterType] = useState<'all' | 'customer' | 'supplier'>('all');
  const [filterEntityId, setFilterEntityId] = useState('');

  // Date filter
  const [activePeriod, setActivePeriod] = useState<PeriodPreset | 'custom' | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const load = async () => {
    setLoading(true);
    const filterObj: any = { sort: sortOrder };
    if (filterType === 'customer' && filterEntityId) filterObj.clientId = filterEntityId;
    if (filterType === 'supplier' && filterEntityId) filterObj.supplierId = filterEntityId;

    // Date filtering
    if (activePeriod === 'custom') {
      if (dateFrom) filterObj.from = dateFrom;
      if (dateTo) filterObj.to = dateTo + 'T23:59:59';
    } else if (activePeriod !== 'all') {
      filterObj.period = activePeriod;
    }

    const [c, s, p] = await Promise.all([
      CustomersAPI.list(), 
      SuppliersAPI.list(), 
      PaymentsAPI.list(filterObj)
    ]);
    setCustomers(c); setSuppliers(s); setPayments(p);
    setLoading(false);
  };
  useEffect(() => { load(); }, [sortOrder, filterType, filterEntityId, activePeriod, dateFrom, dateTo]);

  const entities = entityType === 'customer' ? customers : suppliers;
  const selectedEntity = entityType === 'customer' ? customers.find(c => c.id === entityId) : suppliers.find(s => s.id === entityId);

  const handlePayment = async () => {
    const amt = Number(amount);
    if (!entityId || !amt || amt <= 0) { toast.error('يرجى إدخال بيانات صحيحة'); return; }
    if (!selectedEntity) { toast.error('يرجى اختيار العميل أو المورد'); return; }

    if (entityType === 'customer') {
      await PaymentsAPI.add({ date: new Date().toISOString(), entityType: 'customer', entityId, entityName: selectedEntity.name, amount: amt, note, paymentSource: 'wallet' });
      toast.success(`تم تسجيل تحصيل ${formatCurrency(amt)} من ${selectedEntity.name}`);
    } else {
      await PaymentsAPI.add({ date: new Date().toISOString(), entityType: 'supplier', entityId, entityName: selectedEntity.name, amount: amt, note, paymentSource });
      toast.success(`تم تسجيل سداد ${formatCurrency(amt)} إلى ${selectedEntity.name}`);
    }

    setEntityId(''); setAmount(''); setNote(''); setPaymentSource('wallet');
    await load();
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

  return (
    <div>
      <h1 className="text-2xl font-semibold text-foreground mb-6">التحصيل والسداد</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>تسجيل دفعة</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Tabs value={entityType} onValueChange={v => { setEntityType(v as 'customer' | 'supplier'); setEntityId(''); setPaymentSource('wallet'); }}>
              <TabsList className="w-full">
                <TabsTrigger value="customer" className="flex-1">تحصيل من عميل</TabsTrigger>
                <TabsTrigger value="supplier" className="flex-1">سداد لمورد</TabsTrigger>
              </TabsList>
            </Tabs>
            <div>
              <Label>{entityType === 'customer' ? 'اختر العميل' : 'اختر المورد'}</Label>
              <Select value={entityId} onValueChange={setEntityId}>
                <SelectTrigger><SelectValue placeholder="اختر..." /></SelectTrigger>
                <SelectContent>
                  {entities.map(e => <SelectItem key={e.id} value={e.id}>{e.name} - {e.balance > 0 ? `ليا: ${formatCurrency(e.balance)}` : e.balance < 0 ? `عليا: ${formatCurrency(Math.abs(e.balance))}` : formatCurrency(0)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {selectedEntity && (
              <p className="text-sm text-muted-foreground">
                {selectedEntity.balance > 0 
                  ? <>الرصيد (ليا فلوس): <span className="font-bold text-destructive">{formatCurrency(selectedEntity.balance)}</span></>
                  : selectedEntity.balance < 0
                    ? <>رصيد مقدم (عليا فلوس): <span className="font-bold text-success">{formatCurrency(Math.abs(selectedEntity.balance))}</span></>
                    : <>الرصيد: <span className="font-bold">{formatCurrency(0)}</span></>
                }
              </p>
            )}

            {/* Payment Source — only for suppliers */}
            {entityType === 'supplier' && (
              <div>
                <Label>مصدر الدفع</Label>
                <div className="flex gap-3 mt-2">
                  <Button
                    type="button"
                    variant={paymentSource === 'wallet' ? 'default' : 'outline'}
                    size="sm"
                    className="flex-1"
                    onClick={() => setPaymentSource('wallet')}
                  >
                    من المحفظة
                  </Button>
                  <Button
                    type="button"
                    variant={paymentSource === 'external' ? 'default' : 'outline'}
                    size="sm"
                    className="flex-1"
                    onClick={() => setPaymentSource('external')}
                  >
                    خارجي
                  </Button>
                </div>
                {paymentSource === 'external' && (
                  <p className="text-xs text-muted-foreground mt-2">الدفع الخارجي لن يؤثر على رصيد المحفظة</p>
                )}
              </div>
            )}

            <div><Label>المبلغ (ج.م)</Label><Input value={amount} onChange={e => setAmount(e.target.value)} type="number" placeholder="0" /></div>
            <div><Label>ملاحظات</Label><Input value={note} onChange={e => setNote(e.target.value)} placeholder="ملاحظات (اختياري)" /></div>
            <Button onClick={handlePayment} className="w-full">تسجيل الدفعة</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>سجل المدفوعات</CardTitle></CardHeader>
          <CardContent>
            {/* Filters */}
            <div className="flex flex-col gap-3 mb-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1">
                  <Select value={sortOrder} onValueChange={(v: 'desc'|'asc') => setSortOrder(v)}>
                    <SelectTrigger><SelectValue placeholder="ترتيب" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="desc">الأحدث للأقدم</SelectItem>
                      <SelectItem value="asc">الأقدم للأحدث</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex-1">
                  <Select value={filterType} onValueChange={(v: 'all'|'customer'|'supplier') => { setFilterType(v); setFilterEntityId(''); }}>
                    <SelectTrigger><SelectValue placeholder="فلتر بالنوع" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">كل المعاملات</SelectItem>
                      <SelectItem value="customer">عميل محدد</SelectItem>
                      <SelectItem value="supplier">مورد محدد</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {filterType !== 'all' && (
                  <div className="flex-1 hidden sm:block">
                    <Select value={filterEntityId} onValueChange={setFilterEntityId}>
                      <SelectTrigger><SelectValue placeholder="اختر الاسم..." /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all_entities">الكل</SelectItem>
                        {filterType === 'customer' 
                          ? customers.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)
                          : suppliers.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                )}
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
                  <CalendarDays className="w-3.5 h-3.5" /> مخصص
                </Button>
                {activePeriod !== 'all' && (
                  <Button variant="ghost" size="sm" onClick={resetDateFilters} className="gap-1 text-muted-foreground">
                    <RotateCcw className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
              {activePeriod === 'custom' && (
                <div className="flex gap-3 items-end">
                  <div>
                    <Label className="text-xs">من</Label>
                    <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="w-40 h-9" />
                  </div>
                  <div>
                    <Label className="text-xs">إلى</Label>
                    <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="w-40 h-9" />
                  </div>
                </div>
              )}
            </div>

            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </div>
            ) : payments.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground border-2 border-dashed border-border rounded-lg">
                <p>لا توجد بيانات مطابقة للبحث</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {payments.map(p => (
                  <div key={p.id} className="bg-muted rounded-lg p-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-medium text-foreground">{p.entityName}</p>
                        <p className="text-xs text-muted-foreground">{p.entityType === 'customer' ? 'تحصيل من عميل' : 'سداد لمورد'}</p>
                        {p.note && <p className="text-xs text-muted-foreground mt-1">{p.note}</p>}
                      </div>
                      <div className="text-left">
                        <p className="font-bold text-success">{formatCurrency(p.amount)}</p>
                        <p className="text-xs text-muted-foreground">{formatDate(p.date)}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}