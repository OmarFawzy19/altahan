export function formatCurrency(amount: number | undefined | null): string {
  const value = Number(amount || 0);
  return `${value.toLocaleString('ar-EG')} ج.م`;
}

export function formatDate(date: string): string {
  return new Date(date).toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function getPaymentStatus(paid: number, total: number): 'مدفوع' | 'جزئي' | 'آجل' {
  if (paid >= total) return 'مدفوع';
  if (paid > 0) return 'جزئي';
  return 'آجل';
}

export function getStatusColor(status: string): string {
  switch (status) {
    case 'مدفوع': return 'bg-success/10 text-success border border-success/25 hover:bg-success/10';
    case 'جزئي': return 'bg-warning/10 text-warning border border-warning/25 hover:bg-warning/10';
    case 'آجل': return 'bg-destructive/10 text-destructive border border-destructive/25 hover:bg-destructive/10';
    default: return 'bg-muted text-muted-foreground';
  }
}
