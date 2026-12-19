import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, Truck, Package, FileText, CreditCard, Menu, X, Wallet,
  ClipboardList, PanelRightClose, PanelRightOpen, Users2, Receipt, BarChart3, FileSearch, Undo2,
  ShoppingCart,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type NavItem = { path: string; label: string; icon: typeof LayoutDashboard };

const navGroups: { title: string; items: NavItem[] }[] = [
  {
    title: 'عام',
    items: [{ path: '/', label: 'لوحة التحكم', icon: LayoutDashboard }],
  },
  {
    title: 'المبيعات',
    items: [
      { path: '/sales-invoice', label: 'فاتورة بيع', icon: FileText },
      { path: '/sales-return', label: 'مرتجع مبيعات', icon: Undo2 },
      { path: '/quotations', label: 'عرض سعر', icon: FileSearch },
      { path: '/customers', label: 'العملاء', icon: Users },
    ],
  },
  {
    title: 'المشتريات',
    items: [
      { path: '/purchase-invoice', label: 'فاتورة شراء', icon: ShoppingCart },
      { path: '/purchase-return', label: 'مرتجع مشتريات', icon: Undo2 },
      { path: '/suppliers', label: 'الموردين', icon: Truck },
      { path: '/inventory', label: 'المخزن', icon: Package },
    ],
  },
  {
    title: 'الخزينة',
    items: [
      { path: '/payments', label: 'التحصيل والسداد', icon: CreditCard },
      { path: '/wallet', label: 'المحفظة', icon: Wallet },
      { path: '/expenses', label: 'المصروفات', icon: Receipt },
      { path: '/personal-accounts', label: 'الحسابات الشخصية', icon: Users2 },
    ],
  },
  {
    title: 'التقارير',
    items: [
      { path: '/invoices', label: 'سجل الفواتير', icon: ClipboardList },
      { path: '/profit-report', label: 'تقرير الأرباح', icon: BarChart3 },
    ],
  },
];

const todayLabel = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());

function isActive(pathname: string, path: string) {
  if (path === '/') return pathname === '/';
  return pathname === path || pathname.startsWith(path + '/');
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar_collapsed') === 'true');

  useEffect(() => {
    localStorage.setItem('sidebar_collapsed', String(collapsed));
  }, [collapsed]);

  return (
    <div className="min-h-dvh flex">
      {mobileOpen && (
        <div className="fixed inset-0 bg-foreground/40 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 right-0 h-dvh bg-sidebar text-sidebar-foreground z-50 flex flex-col border-l border-sidebar-border',
          'transition-transform duration-200 ease-out lg:transition-none',
          mobileOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0',
          collapsed ? 'lg:w-16 w-60' : 'w-60'
        )}
      >
        <div className={cn('flex items-center h-16 border-b border-sidebar-border', collapsed ? 'lg:justify-center px-4 lg:px-0 justify-between' : 'justify-between px-4')}>
          <div className={cn('flex items-center gap-2.5 min-w-0', collapsed && 'lg:hidden')}>
            <span className="grid place-items-center size-8 rounded bg-sidebar-primary text-sidebar-primary-foreground font-bold text-base">ف</span>
            <div className="min-w-0">
              <p className="font-semibold text-sidebar-accent-foreground leading-tight truncate">فوكس</p>
              <p className="text-[11px] text-sidebar-foreground/60 leading-tight truncate">دفتر الحسابات</p>
            </div>
          </div>
          <button
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
            className="hidden lg:grid place-items-center size-8 rounded text-sidebar-foreground/70 hover:text-sidebar-accent-foreground hover:bg-sidebar-accent"
          >
            {collapsed ? <PanelRightOpen className="size-4" /> : <PanelRightClose className="size-4" />}
          </button>
          <button
            onClick={() => setMobileOpen(false)}
            aria-label="إغلاق القائمة"
            className="lg:hidden grid place-items-center size-8 rounded hover:bg-sidebar-accent"
          >
            <X className="size-4" />
          </button>
        </div>

        <nav className="sidebar-scroll flex-1 overflow-y-auto py-3">
          {navGroups.map(group => (
            <div key={group.title} className="mb-2">
              <p className={cn('px-5 pt-1 pb-1 text-[11px] font-medium text-sidebar-foreground/45', collapsed && 'lg:hidden')}>
                {group.title}
              </p>
              {collapsed && <div className="hidden lg:block mx-4 mb-2 border-t border-sidebar-border first:hidden" />}
              <ul>
                {group.items.map(item => {
                  const active = isActive(location.pathname, item.path);
                  return (
                    <li key={item.path}>
                      <Link
                        to={item.path}
                        onClick={() => setMobileOpen(false)}
                        title={collapsed ? item.label : undefined}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'relative flex items-center gap-3 mx-2 px-3 h-8 rounded text-sm',
                          collapsed && 'lg:justify-center lg:px-0',
                          active
                            ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium'
                            : 'text-sidebar-foreground/75 hover:text-sidebar-accent-foreground hover:bg-sidebar-accent/60'
                        )}
                      >
                        {active && <span className="absolute right-0 top-2 bottom-2 w-0.5 rounded-full bg-sidebar-primary" />}
                        <item.icon className={cn('size-4 shrink-0', active ? 'text-sidebar-primary' : 'opacity-80')} />
                        <span className={cn('truncate', collapsed && 'lg:hidden')}>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className={cn('border-t border-sidebar-border px-5 py-3 text-[11px] text-sidebar-foreground/50', collapsed && 'lg:hidden')}>
          {todayLabel}
        </div>
      </aside>

      <main className={cn('flex-1 min-w-0 min-h-dvh flex flex-col', collapsed ? 'lg:mr-16' : 'lg:mr-60')}>
        <header className="sticky top-0 z-30 bg-card/95 border-b border-border h-14 px-4 flex items-center gap-3 lg:hidden">
          <button onClick={() => setMobileOpen(true)} aria-label="فتح القائمة" className="grid place-items-center size-9 rounded hover:bg-muted">
            <Menu className="size-5" />
          </button>
          <span className="font-semibold">فوكس</span>
        </header>
        <div className="w-full max-w-6xl px-6 py-8 lg:px-10">
          {children}
        </div>
      </main>
    </div>
  );
}
