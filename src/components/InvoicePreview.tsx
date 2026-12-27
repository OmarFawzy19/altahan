import { buildDocument, elementHtml, outputDocument, DocAction, docFileName, Paper } from '@/lib/document';
import { DocumentActions } from '@/components/DocumentActions';
import EditInvoiceDialog from '@/components/EditInvoiceDialog';
import { Pencil } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Invoice, InvoicesAPI } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { useRef, useEffect, useState } from 'react';
import { useCompanySettings, bannerSrc, invoicePaperOf } from '@/lib/company';
import { cn } from '@/lib/utils';
import './invoice-print.css';

// Sale-Invoice / Purchase-Invoice / Sale-Return / Purchase-Return
function invoiceFileKind(inv: Invoice) {
  return `${inv.type === 'purchase' ? 'Purchase' : 'Sale'}-${inv.status === 'مرتجع' ? 'Return' : 'Invoice'}`;
}

interface InvoicePreviewProps {
  invoice: Invoice | null;
  open: boolean;
  onClose: () => void;
  // When given, the preview shows an "تعديل" button and reports the edited invoice back.
  onInvoiceChange?: (updated: Invoice) => void;
}

export default function InvoicePreview({ invoice, open, onClose, onInvoiceChange }: InvoicePreviewProps) {
  const [editing, setEditing] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  const [totalDebt, setTotalDebt] = useState<number>(0);
  const company = useCompanySettings();
  // Paper for this preview and its outputs: the saved default, changeable here for one print.
  const defaultPaper = invoicePaperOf(company);
  const [paper, setPaper] = useState<Paper>(defaultPaper);
  useEffect(() => { if (open) setPaper(defaultPaper); }, [open, defaultPaper]);

  // Fetch totalDebt when the invoice is opened
  useEffect(() => {
    if (invoice && open) {
      InvoicesAPI.getDetails(invoice.id)
        .then(data => setTotalDebt(Number(data.totalDebt || 0)))
        .catch(() => setTotalDebt(0));
    } else {
      setTotalDebt(0);
    }
  }, [invoice, open]);

  if (!invoice) return null;

  // Print / PDF / image / share all use the same document built from the preview below,
  // on the paper chosen above it (A5 or A4).
  const runDocument = async (action: DocAction) => {
    const content = printRef.current;
    if (!content) return;
    const title = `فاتورة رقم ${invoice.number}`;
    const html = buildDocument(title, elementHtml(content), { paper, pageNumbers: true });
    await outputDocument(html, docFileName(invoiceFileKind(invoice), invoice.number), action);
  };

  const entityLabel = invoice.type === 'purchase' ? 'المورد' : 'العميل';
  const debtLabel = invoice.type === 'purchase' ? 'إجمالي مديونية المورد' : 'إجمالي مديونية العميل';

  const subtotal = invoice.subtotal || invoice.items.reduce((sum, item) => sum + item.total, 0);
  const discountAmount = invoice.discount || 0;
  const hasDiscount = discountAmount > 0.01;
  const isReturn = invoice.status === 'مرتجع';
  const title = isReturn
    ? (invoice.type === 'purchase' ? 'فاتورة مرتجع مشتريات' : 'فاتورة مرتجع مبيعات')
    : (invoice.type === 'purchase' ? 'فاتورة شراء' : 'فاتورة بيع');
  const statusClass = invoice.status === 'مدفوع' ? 'inv-status-paid' : invoice.status === 'جزئي' ? 'inv-status-partial' : 'inv-status-other';

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-0">
        {/* Action buttons */}
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 p-4 bg-background border-b border-border">
          <DocumentActions run={runDocument} />
          <div role="radiogroup" aria-label="مقاس الورقة" className="inline-flex items-center rounded-lg border border-border p-1 bg-muted">
            {(['A5', 'A4'] as const).map(p => (
              <button key={p} type="button" role="radio" aria-checked={paper === p} onClick={() => setPaper(p)}
                className={cn('px-3 py-1 rounded-md text-sm font-semibold tabular-nums', paper === p ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')}>
                {p}
              </button>
            ))}
          </div>
          {onInvoiceChange && invoice.status !== 'مرتجع' && (
            <Button variant="outline" className="gap-2" onClick={() => setEditing(true)}>
              <Pencil className="w-4 h-4" /> تعديل
            </Button>
          )}
          <Button onClick={onClose} variant="ghost" className="mr-auto">إغلاق</Button>
        </div>

        {/* Invoice content: the same layout is printed (see invoice-print.css) */}
        <div className="p-8">
          <div ref={printRef} className={cn('invoice-container inv', paper === 'A5' && 'inv-a5')}>
            <img className="inv-banner" src={bannerSrc(company)} alt={company.name} />

            <div className="inv-head">
              <div className="inv-company">
                <div className="inv-company-name">{company.name}</div>
                {company.address && <div>{company.address}</div>}
                {company.phones && <div className="inv-strong">هاتف: {company.phones}</div>}
                {company.extra && <div>{company.extra}</div>}
              </div>

              <div className="inv-title-box">
                <div className="inv-title">{title}</div>
                {invoice.paymentTerm && !isReturn && (
                  <div className="inv-term">{invoice.paymentTerm === 'credit' ? 'آجل' : 'نقدي'}</div>
                )}
              </div>

              <div className="inv-meta">
                <div><span>فاتورة رقم</span><b className="tabular-nums">{invoice.number}</b></div>
                <div><span>التاريخ</span><b>{formatDate(invoice.date)}</b></div>
                <div className="inv-entity"><span>{entityLabel}</span><b>{invoice.entityName}</b></div>
              </div>
            </div>

            <table className="inv-table">
              <thead>
                <tr>
                  <th className="inv-no">م</th>
                  <th>المنتج</th>
                  <th className="inv-qty">الكمية</th>
                  <th className="inv-money">السعر</th>
                  <th className="inv-money inv-sum">الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="inv-no tabular-nums">{idx + 1}</td>
                    <td className="inv-name">{item.productName}</td>
                    <td className="inv-qty tabular-nums">{item.quantity}</td>
                    <td className="inv-money tabular-nums">{formatCurrency(item.unitPrice)}</td>
                    <td className="inv-money inv-sum tabular-nums">{formatCurrency(item.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="inv-summary">
              {!isReturn && (
                <div className="inv-debt tabular-nums">
                  <div className="inv-row"><span>مديونية الفاتورة الحالية</span><span>{formatCurrency(invoice.remaining)}</span></div>
                  <div className="inv-row"><span>المديونية السابقة</span><span>{formatCurrency(totalDebt - invoice.remaining)}</span></div>
                  <div className="inv-row"><span>{debtLabel}</span><span>{formatCurrency(totalDebt)}</span></div>
                </div>
              )}
              <div className="inv-totals tabular-nums">
                <div className="inv-row"><span>الإجمالي</span><span>{formatCurrency(hasDiscount ? subtotal : invoice.total)}</span></div>
                {hasDiscount && (
                  <>
                    <div className="inv-row"><span>الخصم</span><span>{formatCurrency(discountAmount)}</span></div>
                    <div className="inv-row"><span>السعر بعد الخصم</span><span>{formatCurrency(invoice.total)}</span></div>
                  </>
                )}
                <div className="inv-row"><span>المدفوع</span><span>{formatCurrency(invoice.paid)}</span></div>
                <div className="inv-row inv-grand"><span>الباقي</span><span>{formatCurrency(invoice.remaining)}</span></div>
                <div className="inv-row inv-status-row">
                  <span>حالة الدفع</span>
                  <span className={cn('inv-status', statusClass)}>{invoice.status}</span>
                </div>
              </div>
            </div>

            {company.footer && <div className="inv-footer">{company.footer}</div>}
          </div>
        </div>
      </DialogContent>
      {onInvoiceChange && editing && (
        <EditInvoiceDialog
          invoice={invoice}
          open={editing}
          onClose={() => setEditing(false)}
          onSaved={updated => { setEditing(false); onInvoiceChange(updated); }}
        />
      )}
    </Dialog>
  );
}
