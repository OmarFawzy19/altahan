// One standard for every printable document (invoice, quotation, statements, expenses).
//
// A document is ONE standalone HTML page (A4, or A5 for invoices). Printing, PDF, image and sharing all
// render that same page in Electron (see electron/main.cjs "document-output"), so
// the paper, the PDF and the image always match.
//
// The page carries:
//   - the app's own stylesheet, so content cloned from the screen looks like the screen;
//   - the Readex Pro font embedded inside it by Electron (works offline, same font everywhere);
//   - the page size (A4 or A5) and margins; Electron reads the size from <body data-paper>.
import { toast } from 'sonner';
import { CompanySettings } from '@/lib/api';
import { bannerSrc, esc } from '@/lib/company';
import { printWhenReady } from '@/lib/print';

export type DocAction = 'print' | 'pdf' | 'image' | 'share-pdf' | 'share-image';
export type Paper = 'A4' | 'A5';

// Page size, margins (the bottom one holds the page number) and the matching sheet width on screen.
const PAPER: Record<Paper, { width: string; margin: string; screenPad: string }> = {
  A4: { width: '210mm', margin: '12mm 12mm 14mm', screenPad: '12mm' },
  A5: { width: '148mm', margin: '8mm 8mm 10mm', screenPad: '8mm' },
};

// /*DOC_FONTS*/ is replaced by Electron with the Readex Pro font embedded in the page
// (electron/main.cjs embedDocFonts), so documents look the same offline and online.
const docCss = (paper: Paper, pageNumbers: boolean) => `
  /*DOC_FONTS*/
  @page {
    size: ${paper}; margin: ${PAPER[paper].margin};
    ${pageNumbers ? `@bottom-center { content: "صفحة " counter(page) " من " counter(pages); direction: rtl; font-family: 'DocFont', Tahoma, Arial, sans-serif; font-size: 9px; color: #666; }` : ''}
  }
  html, body { background: #fff !important; color: #1a1a2e; }
  body { margin: 0; direction: rtl; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body, body * { font-family: 'DocFont', Tahoma, Arial, sans-serif !important; }
  /* On screen (image capture) the page is drawn as a sheet of the same width and margins. */
  @media screen { body { width: ${PAPER[paper].width}; box-sizing: border-box; padding: ${PAPER[paper].screenPad}; } }
  ::-webkit-scrollbar { display: none; }  /* never captured in the image */
  .doc { width: 100%; }
  .no-print, [data-doc-skip], button { display: none !important; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr, img, .doc-keep { break-inside: avoid; page-break-inside: avoid; }
  .doc-banner { width: 100%; height: auto; display: block; margin-bottom: 16px; border-radius: 8px; }
  /* Same header layout as the invoice: company on the right, title in the middle. */
  .doc-head { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 16px; margin-bottom: 24px; border-bottom: 3px solid #2a211b; }
  .doc-company { width: 220px; text-align: right; display: flex; flex-direction: column; gap: 3px; font-size: 13px; color: #444; }
  .doc-company .name { font-size: 18px; font-weight: 700; color: #2a211b; }
  .doc-company .phones { font-weight: 700; color: #2a211b; }
  .doc-title { flex: 1; text-align: center; font-size: 22px; font-weight: 700; color: #2a211b; margin-top: 8px; }
  .doc-spacer { width: 220px; }
  /* Tables copied from the screen (statements): compact so rows stay on one line. */
  .doc-screen table { font-size: 12px; }
  .doc-screen th, .doc-screen td { padding: 6px 8px !important; height: auto !important; white-space: nowrap; }
  .doc-screen td .inline-flex, .doc-screen td [class*="badge"] { white-space: nowrap; }
  .doc-footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #ddd; text-align: center; font-size: 13px; color: #555; }
`;

// The app's own CSS (Tailwind + theme), so cloned screen content keeps its look.
function appCss(): string {
  let css = '';
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) css += rule.cssText + '\n';
    } catch { /* cross-origin sheet: skip */ }
  }
  return css;
}

export const absUrl = (src: string) => (src.startsWith('data:') ? src : new URL(src, window.location.href).href);

// A full standalone document page. Invoices pass their paper size and ask for page numbers.
export function buildDocument(title: string, body: string, opts: { paper?: Paper; pageNumbers?: boolean } = {}): string {
  const paper = opts.paper ?? 'A4';
  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<style>${appCss()}</style>
<style>${docCss(paper, !!opts.pageNumbers)}</style>
</head>
<body data-paper="${paper}"><div class="doc">${body}</div></body>
</html>`;
}

// Copy of an on-screen element as HTML: drops buttons and anything marked
// no-print / data-doc-skip, and makes image links absolute.
// `screen` marks copied screen content (statements) so its tables get the compact print style.
export function elementHtml(el: HTMLElement, screen = false): string {
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.no-print, [data-doc-skip], button').forEach(n => n.remove());
  const srcImgs = Array.from(el.querySelectorAll('img'));
  Array.from(clone.querySelectorAll('img')).forEach((img, i) => {
    const src = srcImgs[i]?.src;
    if (src) img.setAttribute('src', absUrl(src));
  });
  return screen ? `<div class="doc-screen">${clone.outerHTML}</div>` : clone.outerHTML;
}

// Standard top of a document (same layout as the invoice): banner, company details
// and the extra lines on the right, the title in the middle.
export function docHeader(company: CompanySettings, title: string, subLines: string[] = []): string {
  return `
    <img class="doc-banner" src="${absUrl(bannerSrc(company))}" alt="" />
    <div class="doc-head">
      <div class="doc-company">
        <div class="name">${esc(company.name)}</div>
        ${company.address ? `<div>${esc(company.address)}</div>` : ''}
        ${company.phones ? `<div class="phones">هاتف: ${esc(company.phones)}</div>` : ''}
        ${company.extra ? `<div>${esc(company.extra)}</div>` : ''}
        ${subLines.filter(Boolean).map(l => `<div>${esc(l)}</div>`).join('')}
      </div>
      <div class="doc-title">${esc(title)}</div>
      <div class="doc-spacer"></div>
    </div>`;
}

export function docFooter(company: CompanySettings): string {
  return company.footer ? `<div class="doc-footer">${esc(company.footer)}</div>` : '';
}

const OK_TEXT: Record<DocAction, string> = {
  print: '',
  pdf: 'تم حفظ PDF',
  image: 'تم حفظ الصورة',
  'share-pdf': 'اختار واتساب أو أي برنامج من نافذة المشاركة',
  'share-image': 'اختار واتساب أو أي برنامج من نافذة المشاركة',
};

// Runs one action on a document. `name` is the file name (without extension).
export async function outputDocument(html: string, name: string, action: DocAction) {
  const api = window.electronAPI?.documentOutput;
  if (!api) {
    // Browser (no Electron): only printing is possible.
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(html);
    w.document.close();
    printWhenReady(w);
    return;
  }
  const t = action === 'print' ? undefined : toast.loading('جاري تجهيز الملف...');
  try {
    const r = await api(html, name, action);
    if (r.success) { if (t !== undefined) toast.success(OK_TEXT[action], { id: t }); }
    else if (r.error) toast.error(r.error, { id: t });
    else if (t !== undefined) toast.dismiss(t); // cancelled save dialog
  } catch {
    toast.error('حدث خطأ أثناء تجهيز الملف', { id: t });
  }
}

// Standard file name for every document, in English letters only: Arabic names mixed with
// numbers show up reversed or garbled in WhatsApp. Example: AlTahan_Sale-Invoice-12_2026-12-23
export function docFileName(kind: string, ref?: string | number): string {
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `AlTahan_${kind}${ref !== undefined && ref !== '' ? `-${ref}` : ''}_${date}`;
}

export const canShareDocs = () => !!window.electronAPI?.documentOutput && window.electronAPI.platform === 'win32';
export const hasElectronDocs = () => !!window.electronAPI?.documentOutput;
