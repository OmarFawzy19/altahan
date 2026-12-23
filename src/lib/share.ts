import { toast } from 'sonner';

// Opens the Windows Share sheet (WhatsApp, Outlook...) for a document built from HTML.
export const canShare = () => !!window.electronAPI?.shareFile;

export async function shareHtml(html: string, name: string, kind: 'pdf' | 'image') {
  if (!window.electronAPI?.shareFile) return;
  const t = toast.loading('جاري تجهيز الملف للمشاركة...');
  try {
    const r = await window.electronAPI.shareFile(html, name, kind);
    if (r.success) toast.success('اختار واتساب أو أي برنامج من نافذة المشاركة', { id: t });
    else toast.error(r.error || 'حدث خطأ أثناء المشاركة', { id: t });
  } catch {
    toast.error('حدث خطأ أثناء المشاركة', { id: t });
  }
}

// Shares the page on screen as PDF (uses its print layout, like the print button).
export async function sharePage(name: string) {
  if (!window.electronAPI?.sharePagePdf) return;
  const t = toast.loading('جاري تجهيز الملف للمشاركة...');
  try {
    const r = await window.electronAPI.sharePagePdf(name);
    if (r.success) toast.success('اختار واتساب أو أي برنامج من نافذة المشاركة', { id: t });
    else toast.error(r.error || 'حدث خطأ أثناء المشاركة', { id: t });
  } catch {
    toast.error('حدث خطأ أثناء المشاركة', { id: t });
  }
}
