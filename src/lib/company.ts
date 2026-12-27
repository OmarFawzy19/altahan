import { useEffect, useState } from 'react';
import { CompanySettings, SettingsAPI } from '@/lib/api';
import defaultBanner from '@/assets/tahan-banner.png';

// Used until the settings load (and if the backend is unreachable).
export const DEFAULT_COMPANY: CompanySettings = {
  name: 'شركه الطحان لتجارة وتوريد الادوات الصحية',
  address: 'الجيزه المريوطيه فيصل',
  phones: '01022539080 *** 01069900085',
  extra: '',
  footer: 'شكراً لتعاملكم معنا',
  banner: '',
  invoicePaper: '',
};

let cache: CompanySettings | null = null;
const listeners = new Set<(c: CompanySettings) => void>();

export function setCompanyCache(c: CompanySettings) {
  cache = c;
  listeners.forEach(l => l(c));
}

export function useCompanySettings(): CompanySettings {
  const [company, setCompany] = useState<CompanySettings>(cache ?? DEFAULT_COMPANY);
  useEffect(() => {
    listeners.add(setCompany);
    if (!cache) SettingsAPI.getCompany().then(setCompanyCache).catch(() => {});
    return () => { listeners.delete(setCompany); };
  }, []);
  return company;
}

// Paper size for invoices. The client prints on A5, so that is the default.
export function invoicePaperOf(c: CompanySettings): 'A4' | 'A5' {
  return c.invoicePaper === 'A4' ? 'A4' : 'A5';
}

export function bannerSrc(c: CompanySettings): string {
  return c.banner || defaultBanner;
}

// Escape user-typed text before putting it into raw HTML strings.
export function esc(s: string): string {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
}
