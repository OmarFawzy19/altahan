import { cn } from '@/lib/utils';

export type PaymentTerm = 'cash' | 'credit';

// نقدي / آجل switch for sale and purchase invoices. It is a label printed on the invoice only.
export function PaymentTermToggle({ value, onChange }: { value: PaymentTerm; onChange: (v: PaymentTerm) => void }) {
  const options: { v: PaymentTerm; label: string }[] = [{ v: 'cash', label: 'نقدي' }, { v: 'credit', label: 'آجل' }];
  return (
    <div role="radiogroup" aria-label="نوع الفاتورة" className="inline-flex rounded-lg border border-border p-1 bg-muted">
      {options.map(o => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={cn('px-6 py-1.5 rounded-md text-sm font-semibold', value === o.v ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
