import { printWhenReady } from '@/lib/print';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Invoice, InvoicesAPI } from '@/lib/api';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { Printer, Download, ImageDown, Send } from 'lucide-react';
import { useRef, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useCompanySettings, bannerSrc } from '@/lib/company';

interface InvoicePreviewProps {
  invoice: Invoice | null;
  open: boolean;
  onClose: () => void;
}

export default function InvoicePreview({ invoice, open, onClose }: InvoicePreviewProps) {
  const printRef = useRef<HTMLDivElement>(null);
  const [totalDebt, setTotalDebt] = useState<number>(0);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isSavingImage, setIsSavingImage] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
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

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.document.write(`
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8" />
        <base href="${window.location.href.split('#')[0]}" />
        <title>فاتورة رقم ${invoice.number}</title>
        <link href="https://fonts.googleapis.com/css2?family=Readex+Pro:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family:'Readex Pro',Tahoma,sans-serif; direction: rtl; padding: 40px; color: #1a1a2e; }
          .invoice-container { max-width: 780px; margin: 0 auto; }
          .header { text-align: center; margin-bottom: 32px; padding-bottom: 20px; border-bottom: 3px solid #2a211b; }
          .company-fox { font-size: 42px; font-weight: 800; color: #2a211b; letter-spacing: 6px; text-transform: uppercase; }
          .company-arabic { font-size: 18px; color: #2a211b; margin-top: 4px; font-weight: 700; }
          .invoice-type { font-size: 16px; color: #666; margin-top: 8px; }
          .invoice-meta { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; font-size: 14px; color: #555; }
          .invoice-meta strong { color: #2a211b; font-size: 16px; }
          .entity-section { background: #f8f9fa; padding: 16px; border-radius: 8px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; }
          .entity-section strong { color: #2a211b; font-size: 16px; }
          .contact-info { font-size: 14px; color: #555; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
          thead th { background: #2a211b; color: white; padding: 10px 12px; text-align: right; font-weight: 500; }
          tbody td { padding: 10px 12px; border-bottom: 1px solid #e0e0e0; }
          tbody tr:nth-child(even) { background: #f8f9fa; }
          .totals { margin-right: auto; width: 280px; }
          .totals .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #eee; font-size: 15px; }
          .totals .row.total { font-size: 18px; font-weight: 700; color: #2a211b; border-bottom: 2px solid #2a211b; }
          .status-badge { display: inline-block; padding: 4px 16px; border-radius: 20px; font-weight: 700; font-size: 14px; margin-top: 12px; }
          .status-paid { background: #d4edda; color: #155724; }
          .status-partial { background: #fff3cd; color: #856404; }
          .status-credit { background: #f8d7da; color: #721c24; }
          .debt-badge { display: inline-block; padding: 6px 20px; border-radius: 20px; font-weight: 700; font-size: 15px; margin-top: 8px; background: #f8d7da; color: #721c24; border: 2px solid #f5c6cb; }
          @media print { body { padding: 20px; } }
        </style>
      </head>
      <body>${content.innerHTML}</body>
      </html>
    `);
    printWindow.document.close();
    printWhenReady(printWindow);
  };

  // Same standalone HTML for PDF and image export.
  const buildExportHtml = (content: HTMLDivElement) => `
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8" />
        <base href="${window.location.href.split('#')[0]}" />
        <title>فاتورة رقم ${invoice.number}</title>
        <link href="https://fonts.googleapis.com/css2?family=Readex+Pro:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family:'Readex Pro',Tahoma,sans-serif; direction: rtl; padding: 40px; color: #1a1a2e; }
          .invoice-container { max-width: 780px; margin: 0 auto; }
          .header { text-align: center; margin-bottom: 32px; padding-bottom: 20px; border-bottom: 3px solid #2a211b; }
          .company-fox { font-size: 42px; font-weight: 800; color: #2a211b; letter-spacing: 6px; text-transform: uppercase; }
          .company-arabic { font-size: 18px; color: #2a211b; margin-top: 4px; font-weight: 700; }
          .invoice-type { font-size: 16px; color: #666; margin-top: 8px; }
          .invoice-meta { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; font-size: 14px; color: #555; }
          .invoice-meta strong { color: #2a211b; font-size: 16px; }
          .entity-section { background: #f8f9fa; padding: 16px; border-radius: 8px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; }
          .entity-section strong { color: #2a211b; font-size: 16px; }
          .contact-info { font-size: 14px; color: #555; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
          thead th { background: #2a211b; color: white; padding: 10px 12px; text-align: right; font-weight: 500; }
          tbody td { padding: 10px 12px; border-bottom: 1px solid #e0e0e0; }
          tbody tr:nth-child(even) { background: #f8f9fa; }
          .totals { margin-right: auto; width: 280px; }
          .totals .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #eee; font-size: 15px; }
          .totals .row.total { font-size: 18px; font-weight: 700; color: #2a211b; border-bottom: 2px solid #2a211b; }
          .status-badge { display: inline-block; padding: 4px 16px; border-radius: 20px; font-weight: 700; font-size: 14px; margin-top: 12px; }
          .status-paid { background: #d4edda; color: #155724; }
          .status-partial { background: #fff3cd; color: #856404; }
          .status-credit { background: #f8d7da; color: #721c24; }
          .debt-badge { display: inline-block; padding: 6px 20px; border-radius: 20px; font-weight: 700; font-size: 15px; margin-top: 8px; background: #f8d7da; color: #721c24; border: 2px solid #f5c6cb; }
        </style>
      </head>
      <body>${content.innerHTML}</body>
      </html>
    `;

  const handleSaveImage = async () => {
    const content = printRef.current;
    if (!content || !window.electronAPI?.saveAsImage) return;
    setIsSavingImage(true);
    try {
      const result = await window.electronAPI.saveAsImage(buildExportHtml(content), `فاتورة_${invoice.number}`);
      if (result.success) toast.success('تم حفظ الفاتورة كصورة');
      else if (result.error) toast.error(result.error);
    } catch {
      toast.error('حدث خطأ أثناء حفظ الصورة');
    } finally {
      setIsSavingImage(false);
    }
  };

  // Image goes to the clipboard and WhatsApp opens; the user picks the chat and pastes.
  const handleShareWhatsApp = async (printFirst = false) => {
    const content = printRef.current;
    if (!content || !window.electronAPI?.shareWhatsApp) return;
    if (printFirst) handlePrint();
    setIsSharing(true);
    try {
      const result = await window.electronAPI.shareWhatsApp(buildExportHtml(content));
      if (result.success) toast.success('صورة الفاتورة اتنسخت. اختار الشخص في واتساب ودوس Ctrl+V', { duration: 8000 });
      else if (result.error) toast.error(result.error);
    } catch {
      toast.error('حدث خطأ أثناء الإرسال');
    } finally {
      setIsSharing(false);
    }
  };

  const handleDownloadPDF = async () => {
    const content = printRef.current;
    if (!content) return;

    if (!window.electronAPI || !window.electronAPI.printToPDF) {
      // Fallback if not running inside Electron
      handlePrint();
      return;
    }

    setIsGeneratingPDF(true);
    const htmlString = buildExportHtml(content);

    try {
      const result = await window.electronAPI.printToPDF(htmlString);
      if (result.success) {
        toast.success('تمت تهيئة الملف وحفظه كـ PDF بنجاح.');
      } else if (result.error) {
        toast.error(result.error);
      }
    } catch (err) {
      console.error(err);
      toast.error('حدث خطأ أثناء التواصل مع النظام لإنشاء PDF.');
    } finally {
      setIsGeneratingPDF(false);
    }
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
          <Button onClick={handlePrint} className="gap-2">
            <Printer className="w-4 h-4" /> طباعة
          </Button>
          <Button onClick={handleDownloadPDF} variant="outline" className="gap-2" disabled={isGeneratingPDF}>
            <Download className="w-4 h-4" /> {isGeneratingPDF ? 'جاري التوليد...' : 'تحميل PDF'}
          </Button>
          {window.electronAPI?.saveAsImage && (
            <Button onClick={handleSaveImage} variant="outline" className="gap-2" disabled={isSavingImage}>
              <ImageDown className="w-4 h-4" /> {isSavingImage ? 'جاري الحفظ...' : 'حفظ صورة'}
            </Button>
          )}
          {window.electronAPI?.shareWhatsApp && (
            <>
              <Button onClick={() => handleShareWhatsApp(false)} variant="outline" className="gap-2" disabled={isSharing}>
                <Send className="w-4 h-4" /> {isSharing ? 'جاري التجهيز...' : 'صورة وإرسال'}
              </Button>
              <Button onClick={() => handleShareWhatsApp(true)} variant="outline" className="gap-2" disabled={isSharing}>
                <Printer className="w-4 h-4" /> طباعة وإرسال
              </Button>
            </>
          )}
          <Button onClick={onClose} variant="ghost" className="mr-auto">إغلاق</Button>
        </div>

        {/* Invoice content */}
        <div ref={printRef} className="p-8">
          <div className="invoice-container">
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
    </Dialog>
  );
}
