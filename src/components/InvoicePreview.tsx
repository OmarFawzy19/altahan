import { buildDocument, elementHtml, outputDocument, DocAction, docFileName } from '@/lib/document';
import { DocumentActions } from '@/components/DocumentActions';
import EditInvoiceDialog from '@/components/EditInvoiceDialog';
import { Pencil } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Invoice, InvoicesAPI } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { useRef, useEffect, useState } from 'react';
import { useCompanySettings, bannerSrc } from '@/lib/company';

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

  // Print / PDF / image / share all use the same A4 document built from the preview below.
  const runDocument = async (action: DocAction) => {
    const content = printRef.current;
    if (!content) return;
    const title = `فاتورة رقم ${invoice.number}`;
    await outputDocument(buildDocument(title, elementHtml(content)), docFileName(invoiceFileKind(invoice), invoice.number), action);
  };

  const entityLabel = invoice.type === 'purchase' ? 'المورد' : 'العميل';
  const debtLabel = invoice.type === 'purchase' ? 'إجمالي مديونية المورد' : 'إجمالي مديونية العميل';

  const subtotal = invoice.subtotal || invoice.items.reduce((sum, item) => sum + item.total, 0);
  const discountAmount = invoice.discount || 0;
  const hasDiscount = discountAmount > 0.01;
  const finalTotal = invoice.total;

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-0">
        {/* Action buttons */}
        <div className="sticky top-0 z-10 flex gap-2 p-4 bg-background border-b border-border">
          <DocumentActions run={runDocument} />
          {onInvoiceChange && invoice.status !== 'مرتجع' && (
            <Button variant="outline" className="gap-2" onClick={() => setEditing(true)}>
              <Pencil className="w-4 h-4" /> تعديل
            </Button>
          )}
          <Button onClick={onClose} variant="ghost" className="mr-auto">إغلاق</Button>
        </div>

        {/* Invoice content */}
        <div className="p-8">
          <div ref={printRef} className="invoice-container">
            <img src={bannerSrc(company)} alt={company.name} style={{ width: '100%', height: 'auto', display: 'block', marginBottom: 20, borderRadius: 8 }} />

            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 32, paddingBottom: 20, borderBottom: '3px solid #2a211b' }}>

              {/* Right Side */}
              <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', gap: 4, width: 200 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: '#2a211b', marginTop: 4 }}>
                  {company.name}
                </div>
                {company.address && (
                  <div style={{ fontSize: 13, color: '#444' }}>
                    {company.address}
                  </div>
                )}
                {company.phones && (
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#2a211b' }}>
                    هاتف: {company.phones}
                  </div>
                )}
                {company.extra && (
                  <div style={{ fontSize: 13, color: '#444' }}>
                    {company.extra}
                  </div>
                )}
                <div style={{ fontSize: 13, color: '#444' }}>
                  فاتورة رقم: {invoice.number}
                </div>
                <div style={{ fontSize: 13, color: '#444' }}>
                  التاريخ: {formatDate(invoice.date)}
                </div>
              </div>

              {/* Center Side */}
              <div style={{ textAlign: 'center', flex: 1 }}>
                <div style={{ fontSize: 22, fontWeight: 700, color: '#2a211b', marginTop: 8 }}>
                  {invoice.status === 'مرتجع'
                    ? (invoice.type === 'purchase' ? 'فاتورة مرتجع مشتريات' : 'فاتورة مرتجع مبيعات')
                    : (invoice.type === 'purchase' ? 'فاتورة شراء' : 'فاتورة بيع')}
                </div>
                {invoice.paymentTerm && invoice.status !== 'مرتجع' && (
                  <div style={{ display: 'inline-block', marginTop: 8, padding: '2px 14px', border: '2px solid #2a211b', borderRadius: 6, fontWeight: 700, fontSize: 15 }}>
                    {invoice.paymentTerm === 'credit' ? 'آجل' : 'نقدي'}
                  </div>
                )}
              </div>

              {/* Left Side (Spacer to keep center aligned) */}
              <div style={{ width: 200 }}></div>
            </div>

            {/* Entity info */}
            <div style={{ background: '#f8f9fa', padding: 16, borderRadius: 8, marginBottom: 24 }}>
              <div>
                <strong style={{ color: '#2a211b', fontSize: 16 }}>
                  {entityLabel}:{' '}
                </strong>
                <span style={{ fontSize: 16, fontWeight: 700 }}>{invoice.entityName}</span>
              </div>
            </div>

            {/* Items table */}
            <table style={{
              width: '100%',
              borderCollapse: 'collapse',
              marginBottom: 24,
              border: '1px solid #000',
              fontFamily: 'Arial, sans-serif',
              fontSize: 17,
            }}>
              <thead>
                <tr>
                  <th style={{
                    background: '#ffffffff',
                    color: 'black',
                    padding: '8px',
                    textAlign: 'center',
                    fontWeight: 700,
                    border: '1px solid #000'
                  }}>
                    المنتج
                  </th>

                  <th style={{
                    background: '#ffffffff',
                    color: 'black',
                    padding: '8px',
                    textAlign: 'center',
                    fontWeight: 700,
                    border: '1px solid #000'
                  }}>
                    الكمية
                  </th>

                  <th style={{
                    background: '#ffffffff',
                    color: 'black',
                    padding: '8px',
                    textAlign: 'center',
                    fontWeight: 700,
                    border: '1px solid #000'
                  }}>
                    السعر
                  </th>

                  <th style={{
                    background: '#ffffffff',
                    color: 'black',
                    padding: '8px',
                    textAlign: 'right',
                    fontWeight: 700,
                    border: '1px solid #000'
                  }}>
                    الإجمالي
                  </th>
                </tr>
              </thead>

              <tbody>
                {invoice.items.map((item, idx) => (
                  <tr
                    key={idx}
                    style={{
                      background: idx % 2 === 1 ? '#f2f2f2' : 'white',
                      color: '#000',
                      pageBreakInside: 'avoid'
                    }}
                  >
                    <td style={{
                      padding: '8px',
                      border: '1px solid #000',
                      color: '#000',
                      fontWeight: 600,
                      wordBreak: 'break-word'
                    }}>
                      {item.productName}
                    </td>

                    <td style={{
                      padding: '8px',
                      border: '1px solid #000',
                      textAlign: 'center',
                      color: '#000',
                      fontWeight: 600
                    }}>
                      {item.quantity}
                    </td>

                    <td style={{
                      padding: '8px',
                      border: '1px solid #000',
                      textAlign: 'center',
                      color: '#000',
                      fontWeight: 600
                    }}>
                      {formatCurrency(item.unitPrice)}
                    </td>

                    <td style={{
                      padding: '8px',
                      border: '1px solid #000',
                      textAlign: 'right',
                      color: '#000',
                      fontWeight: 600
                    }}>
                      {formatCurrency(item.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals */}
            <div style={{ marginRight: 'auto', width: 280 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eee', fontSize: 15 }}>
                <span>الإجمالي</span>
                <span>{hasDiscount ? formatCurrency(subtotal) : formatCurrency(invoice.total)}</span>
              </div>
              {hasDiscount && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eee', fontSize: 15 }}>
                    <span>الخصم</span>
                    <span>{formatCurrency(discountAmount)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eee', fontSize: 15 }}>
                    <span>السعر بعد الخصم</span>
                    <span>{formatCurrency(invoice.total)}</span>
                  </div>
                </>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #eee', fontSize: 15 }}>
                <span>المدفوع</span>
                <span>{formatCurrency(invoice.paid)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '2px solid #2a211b', fontSize: 18, fontWeight: 700, color: '#2a211b' }}>
                <span>الباقي</span>
                <span>{formatCurrency(invoice.remaining)}</span>
              </div>
            </div>

            {/* Status */}
            <div style={{ marginTop: 16 }}>
              <span style={{
                display: 'inline-block',
                padding: '4px 16px',
                borderRadius: 20,
                fontWeight: 700,
                fontSize: 14,
                ...(invoice.status === 'مدفوع' ? { background: '#d4edda', color: '#155724' } :
                  invoice.status === 'جزئي' ? { background: '#fff3cd', color: '#856404' } :
                    { background: '#f8d7da', color: '#721c24' })
              }}>
                حالة الدفع: {invoice.status}
              </span>
            </div>

            {/* Debt breakdown: current invoice, previous debt, total */}
            {invoice.status !== 'مرتجع' && (
              <div style={{ marginTop: 16, marginRight: 'auto', width: 280, border: '2px solid #f5c6cb', borderRadius: 8, padding: '4px 12px', background: '#fdf2f3' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f5c6cb', fontSize: 15 }}>
                  <span>مديونية الفاتورة الحالية</span>
                  <span>{formatCurrency(invoice.remaining)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f5c6cb', fontSize: 15 }}>
                  <span>المديونية السابقة</span>
                  <span>{formatCurrency(totalDebt - invoice.remaining)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 17, fontWeight: 700, color: '#721c24' }}>
                  <span>{debtLabel}</span>
                  <span>{formatCurrency(totalDebt)}</span>
                </div>
              </div>
            )}

            {company.footer && (
              <div style={{ marginTop: 28, paddingTop: 12, borderTop: '1px solid #e0e0e0', textAlign: 'center', fontSize: 14, color: '#666' }}>
                {company.footer}
              </div>
            )}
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
