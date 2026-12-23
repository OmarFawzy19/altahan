import { buildDocument, docHeader, docFooter, elementHtml, outputDocument, DocAction, docFileName } from '@/lib/document';
import { DocumentActions } from '@/components/DocumentActions';
import { useCompanySettings } from '@/lib/company';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { CustomersAPI, InvoicesAPI, PaymentsAPI, Customer, Invoice, Payment } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { ArrowRight, Trash2 } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface StatementEntry {
  date: string;
  type: 'invoice' | 'payment';
  isReturn?: boolean;
  invoiceNumber?: number;
  total: number;
  paid: number;
  paidFromCredit: number;
  remaining: number;
  paymentId?: string;
}

export default function CustomerStatementPage() {
  const { id } = useParams<{ id: string }>();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const docRef = useRef<HTMLDivElement>(null);
  const company = useCompanySettings();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'invoices' | 'payments'>('all');

  useEffect(() => {
    if (!id) return;
    Promise.all([
      CustomersAPI.list(),
      InvoicesAPI.list(),
      PaymentsAPI.list(),
    ]).then(([customers, invs, pays]) => {
      setCustomer(customers.find(c => c.id === id) ?? null);
      setInvoices(invs);
      setPayments(pays);
      setLoading(false);
    });
  }, [id]);

  const allEntries = useMemo((): StatementEntry[] => {
    if (!id) return [];
    let items: StatementEntry[] = [];

    // Sales invoices + sale returns for this customer
    invoices
      .filter(inv => inv.type === 'sale' && inv.entityId === id)
      .forEach(inv => {
        items.push({
          date: inv.date,
          type: 'invoice',
          isReturn: inv.status === 'مرتجع',
          invoiceNumber: inv.number,
          total: inv.total,
          paid: inv.paid,
          paidFromCredit: inv.paidFromCredit || 0,
          remaining: inv.remaining,
        });
      });

    // Payments made by this customer
    payments
      .filter(p => p.entityType === 'customer' && p.entityId === id)
      .forEach(p => {
        items.push({
          date: p.date,
          type: 'payment',
          total: p.amount,
          paid: p.amount,
          paidFromCredit: 0,
          remaining: 0,
          paymentId: p.id,
        });
      });

    // Sort ascending by date
    items = items.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    return items;
  }, [id, invoices, payments]);

  // Apply filters and calculate running balance
  const displayEntries = useMemo(() => {
    let runningBalance = customer?.opening_balance ?? 0; // seed running balance with opening

    return allEntries.map(entry => {
      let debit = 0;  // Invoice to customer (increases debt)
      let credit = 0; // Payment from customer (decreases debt)

      if (entry.type === 'invoice') {
        if (entry.isReturn) {
          // Return: only the non-cash-refunded portion reduces debt.
          // entry.paid = cash refunded from wallet (doesn't affect debt)
          // entry.total - entry.paid = amount actually deducted from customer's balance
          credit = entry.total - entry.paid;
        } else {
          debit = entry.total;
          // Only the CASH portion reduces balance here.
          // The credit portion was already counted as a payment entry above.
          credit = entry.paid - (entry.paidFromCredit || 0);
        }
      } else {
        // Standalone payment from customer
        credit = entry.total;
      }

      runningBalance += (debit - credit);
      return { ...entry, runningBalance };
    })
    .filter(entry => {
      if (dateFrom && entry.date < dateFrom) return false;
      if (dateTo && entry.date > dateTo) return false;
      if (typeFilter === 'invoices' && entry.type !== 'invoice') return false;
      if (typeFilter === 'payments' && entry.type !== 'payment') return false;
      return true;
    });
  }, [allEntries, dateFrom, dateTo, typeFilter, customer]);

  const summary = useMemo(() => {
    const normalInvoices = allEntries.filter(e => e.type === 'invoice' && !e.isReturn);
    const returnInvoices = allEntries.filter(e => e.type === 'invoice' && e.isReturn);
    const totalInvoices = normalInvoices.reduce((s, e) => s + e.total, 0);
    const totalReturns  = returnInvoices.reduce((s, e) => s + e.total, 0);
    // Cash refunded to customer for returns (goes through wallet, not debt)
    const totalReturnRefunds = returnInvoices.reduce((s, e) => s + e.paid, 0);
    // totalPaid = standalone payments + cash paid at time of invoice (excluding credit-from-advance)
    const totalPaid =
      allEntries.filter(e => e.type === 'payment').reduce((s, e) => s + e.paid, 0) +
      normalInvoices.reduce((s, e) => s + (e.paid - (e.paidFromCredit || 0)), 0);
    // remaining = invoices - returns - paid + returnRefunds (refunds cancel part of the return's debt effect)
    return { totalInvoices, totalReturns, totalPaid, remaining: totalInvoices - totalReturns - totalPaid + totalReturnRefunds + (customer?.opening_balance ?? 0) };
  }, [allEntries, customer]);

  // Print / PDF / image / share: the statement as on screen, inside the standard A4 document.
  const runDocument = async (action: DocAction) => {
    if (!docRef.current || !customer) return;
    const periodLine = (dateFrom || dateTo) ? `الفترة: ${dateFrom || 'البداية'} إلى ${dateTo || 'اليوم'}` : '';
    const body = docHeader(company, `كشف حساب عميل: ${customer.name}`, [[customer.phone, customer.address].filter(Boolean).join(" • "), periodLine, `تاريخ الإصدار: ${new Date().toLocaleDateString('ar-EG')}`])
      + elementHtml(docRef.current, true) + docFooter(company);
    await outputDocument(buildDocument(`كشف حساب عميل: ${customer.name}`, body), docFileName('Customer-Statement'), action);
  };

  const handleDeletePayment = async (paymentId: string, amount: number) => {
    if (!confirm(`هل أنت متأكد من حذف هذه الدفعة (${formatCurrency(amount)})؟\nسيتم عكس جميع آثارها على الرصيد والمحفظة.`)) return;
    try {
      await PaymentsAPI.remove(paymentId);
      // Refresh data
      const [customers, invs, pays] = await Promise.all([CustomersAPI.list(), InvoicesAPI.list(), PaymentsAPI.list()]);
      setCustomer(customers.find(c => c.id === id) ?? null);
      setInvoices(invs);
      setPayments(pays);
    } catch (err: any) {
      alert(err.message || 'حدث خطأ أثناء الحذف');
    }
  };

  if (loading) {
    return <div className="text-center py-12 text-muted-foreground">جاري التحميل...</div>;
  }

  if (!customer) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">العميل غير موجود</p>
        <Link to="/customers"><Button variant="outline" className="mt-4">العودة للعملاء</Button></Link>
      </div>
    );
  }

  return (
    <div className="print-container" ref={docRef}>
      {/* Header section */}
      <div className="flex items-center justify-between mb-6" data-doc-skip>
        <div className="flex items-center gap-3">
          <Link to="/customers" className="no-print">
            <Button variant="ghost" size="icon"><ArrowRight className="w-5 h-5" /></Button>
          </Link>
          <div>
            <h1 className="text-2xl font-semibold text-foreground">كشف حساب عميل: {customer.name}</h1>
            <p className="text-sm text-muted-foreground">{customer.phone} • {customer.address}</p>
          </div>
        </div>
        <DocumentActions run={runDocument} />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-sm text-muted-foreground">إجمالي الفواتير (مبيعات)</p>
            <p className="text-xl font-bold text-foreground">{formatCurrency(summary.totalInvoices)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-sm text-muted-foreground">إجمالي المرتجعات</p>
            <p className="text-xl font-bold text-warning">{formatCurrency(summary.totalReturns)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-sm text-muted-foreground">إجمالي المدفوعات (وارد)</p>
            <p className="text-xl font-bold text-foreground">{formatCurrency(summary.totalPaid)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-center">
            <p className="text-sm text-muted-foreground">
              {summary.remaining > 0 ? 'الرصيد المتبقي (ليا فلوس)' : summary.remaining < 0 ? 'رصيد مقدم (عليا فلوس)' : 'الرصيد'}
            </p>
            <p className={`text-xl font-bold ${summary.remaining > 0 ? 'text-destructive' : summary.remaining < 0 ? 'text-success' : 'text-foreground'}`}>
              {formatCurrency(Math.abs(summary.remaining))}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="mb-6 no-print">
        <CardContent className="p-4 flex flex-wrap gap-4 items-end">
          <div>
            <label className="block text-sm font-medium mb-1">من تاريخ</label>
            <input type="date" className="border rounded bg-transparent p-2 text-sm max-w-[150px]" 
                   value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">إلى تاريخ</label>
            <input type="date" className="border rounded bg-transparent p-2 text-sm max-w-[150px]" 
                   value={dateTo} onChange={e => setDateTo(e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">النوع</label>
            <select className="border rounded bg-transparent p-2 text-sm" 
                    value={typeFilter} onChange={e => setTypeFilter(e.target.value as any)}>
              <option value="all">الكل</option>
              <option value="invoices">فقط الفواتير</option>
              <option value="payments">فقط المدفوعات</option>
            </select>
          </div>
          <div className="flex-1"></div>
          <Button variant="outline" onClick={() => { setDateFrom(''); setDateTo(''); setTypeFilter('all'); }}>
            إلغاء الفلاتر
          </Button>
        </CardContent>
      </Card>

      {/* Statement Table */}
      <Card>
        <CardContent className="p-0">
          {displayEntries.length === 0 ? (
            <p className="text-center text-muted-foreground py-12">لا توجد حركات مطابقة للبحث</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-right">التاريخ</TableHead>
                  <TableHead className="text-right">النوع</TableHead>
                  <TableHead className="text-right">رقم الفاتورة</TableHead>
                  <TableHead className="text-right">إجمالي الفاتورة</TableHead>
                  <TableHead className="text-right">المدفوع / الدفعة</TableHead>
                  <TableHead className="text-right font-bold text-primary">الرصيد</TableHead>
                  <TableHead className="no-print"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayEntries.map((entry, idx) => (
                  <TableRow key={idx}>
                    <TableCell>{formatDate(entry.date)}</TableCell>
                    <TableCell>
                      <Badge variant={entry.type === 'invoice' ? (entry.isReturn ? 'outline' : 'default') : 'secondary'}
                        className={entry.isReturn ? 'border-warning/50 text-warning' : ''}>
                        {entry.type === 'invoice' ? (entry.isReturn ? 'مرتجع مبيعات' : 'فاتورة مبيعات') : 'دفعة من العميل'}
                      </Badge>
                    </TableCell>
                    <TableCell>{entry.invoiceNumber ?? '—'}</TableCell>
                    <TableCell>{entry.type === 'invoice' ? formatCurrency(entry.total) : '—'}</TableCell>
                    <TableCell>{formatCurrency(entry.paid)}</TableCell>
                    <TableCell className={`font-bold ${(entry as any).runningBalance > 0 ? 'text-destructive' : (entry as any).runningBalance < 0 ? 'text-success' : ''}`}>
                      {(entry as any).runningBalance > 0 
                        ? `ليا: ${formatCurrency((entry as any).runningBalance)}`
                        : (entry as any).runningBalance < 0 
                          ? `عليا: ${formatCurrency(Math.abs((entry as any).runningBalance))}`
                          : formatCurrency(0)
                      }
                    </TableCell>
                    <TableCell className="no-print">
                      {entry.type === 'payment' && entry.paymentId && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() => handleDeletePayment(entry.paymentId!, entry.paid)}
                          title="حذف الدفعة"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </TableCell>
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
