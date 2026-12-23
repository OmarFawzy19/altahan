import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Printer, Download, ImageDown, Share2, FileText } from 'lucide-react';
import { DocAction, canShareDocs, hasElectronDocs } from '@/lib/document';

// The same set of document buttons everywhere: print, PDF, image, share image, share PDF.
// `run` builds the document and outputs it; buttons are disabled while it works.
export function DocumentActions({ run, compact = false, disabled = false }: {
  run: (action: DocAction) => Promise<void> | void;
  compact?: boolean;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const go = async (a: DocAction) => {
    if (busy) return;
    setBusy(true);
    try { await run(a); } finally { setBusy(false); }
  };
  const electron = hasElectronDocs();
  const share = canShareDocs();
  const items: { a: DocAction; label: string; icon: typeof Printer; show: boolean; primary?: boolean }[] = [
    { a: 'print', label: 'طباعة', icon: Printer, show: true, primary: true },
    { a: 'pdf', label: 'تحميل PDF', icon: Download, show: electron },
    { a: 'image', label: 'حفظ صورة', icon: ImageDown, show: electron },
    { a: 'share-image', label: 'مشاركة صورة', icon: Share2, show: share },
    { a: 'share-pdf', label: 'مشاركة PDF', icon: FileText, show: share },
  ];
  return (
    <div className="no-print flex flex-wrap gap-2">
      {items.filter(i => i.show).map(({ a, label, icon: Icon, primary }) => compact ? (
        <Button key={a} variant="ghost" size="icon" title={label} aria-label={label} disabled={busy || disabled} onClick={() => go(a)}>
          <Icon className="w-4 h-4" />
        </Button>
      ) : (
        <Button key={a} variant={primary ? 'default' : 'outline'} className="gap-2" disabled={busy || disabled} onClick={() => go(a)}>
          <Icon className="w-4 h-4" /> {label}
        </Button>
      ))}
    </div>
  );
}
