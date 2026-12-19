import {
  FileText, ShoppingCart, CreditCard, Undo2, FileSearch, Users, Truck, Package,
  Wallet, Receipt, Users2, ClipboardList, BarChart3, type LucideIcon,
} from 'lucide-react';

export type Tile = {
  path: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  /** Solid tile colour (Tailwind classes, white text sits on top). */
  tone: string;
  /** Keyboard shortcut shown on the tile and handled by AppLayout. */
  key?: string;
};

export type TileGroup = { title: string; tiles: Tile[] };

export const tileGroups: TileGroup[] = [
  {
    title: 'العمليات اليومية',
    tiles: [
      { path: '/sales-invoice', label: 'فاتورة بيع', hint: 'بيع لعميل وطباعة الفاتورة', icon: FileText, tone: 'bg-emerald-700 hover:bg-emerald-800', key: 'F1' },
      { path: '/purchase-invoice', label: 'فاتورة شراء', hint: 'شراء بضاعة من مورد', icon: ShoppingCart, tone: 'bg-sky-700 hover:bg-sky-800', key: 'F2' },
      { path: '/payments', label: 'تحصيل وسداد', hint: 'استلام من عميل أو دفع لمورد', icon: CreditCard, tone: 'bg-amber-700 hover:bg-amber-800', key: 'F3' },
      { path: '/sales-return', label: 'مرتجع مبيعات', hint: 'إرجاع من عميل', icon: Undo2, tone: 'bg-rose-700 hover:bg-rose-800', key: 'F4' },
      { path: '/purchase-return', label: 'مرتجع مشتريات', hint: 'إرجاع لمورد', icon: Undo2, tone: 'bg-rose-900 hover:bg-rose-950' },
    ],
  },
  {
    title: 'الحسابات والبيانات',
    tiles: [
      { path: '/quotations', label: 'عرض سعر', hint: 'عرض سعر بدون تأثير على المخزن', icon: FileSearch, tone: 'bg-slate-700 hover:bg-slate-800' },
      { path: '/customers', label: 'العملاء', hint: 'الأرصدة وكشوف الحساب', icon: Users, tone: 'bg-slate-700 hover:bg-slate-800' },
      { path: '/suppliers', label: 'الموردين', hint: 'الأرصدة وكشوف الحساب', icon: Truck, tone: 'bg-slate-700 hover:bg-slate-800' },
      { path: '/inventory', label: 'المخزن', hint: 'الأصناف والكميات والأسعار', icon: Package, tone: 'bg-slate-700 hover:bg-slate-800' },
      { path: '/wallet', label: 'المحفظة', hint: 'حركة النقدية', icon: Wallet, tone: 'bg-slate-700 hover:bg-slate-800' },
      { path: '/expenses', label: 'المصروفات', hint: 'تسجيل ومتابعة المصروفات', icon: Receipt, tone: 'bg-slate-700 hover:bg-slate-800' },
      { path: '/personal-accounts', label: 'حسابات شخصية', hint: 'إيداع وسحب', icon: Users2, tone: 'bg-slate-700 hover:bg-slate-800' },
      { path: '/invoices', label: 'سجل الفواتير', hint: 'كل الفواتير والبحث فيها', icon: ClipboardList, tone: 'bg-slate-700 hover:bg-slate-800' },
      { path: '/profit-report', label: 'تقرير الأرباح', hint: 'الأرباح والمصروفات', icon: BarChart3, tone: 'bg-slate-700 hover:bg-slate-800' },
    ],
  },
];

export const allTiles = tileGroups.flatMap(g => g.tiles);
