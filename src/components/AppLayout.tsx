import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, Wallet, Settings } from 'lucide-react';
import { WalletAPI } from '@/lib/api';
import logoImage from '@/assets/tahan-logo.png';
import { useUpdateState } from '@/lib/updates';
import { formatCurrency } from '@/lib/formatters';
import { allTiles } from '@/lib/nav';

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const timeFmt = new Intl.DateTimeFormat('ar-EG', { hour: 'numeric', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const now = useClock();
  const [wallet, setWallet] = useState<number | null>(null);
  const { state: update } = useUpdateState();
  const isHome = location.pathname === '/';

  // Refresh the wallet figure on every screen change and right after any save.
  useEffect(() => {
    const load = () => WalletAPI.get().then(w => setWallet(Number(w?.balance || 0))).catch(() => setWallet(null));
    load();
    window.addEventListener('app:data-changed', load);
    return () => window.removeEventListener('app:data-changed', load);
  }, [location.pathname]);

  // F1–F4 open the main cashier screens from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tile = allTiles.find(t => t.key === e.key);
      if (tile) {
        e.preventDefault();
        navigate(tile.path);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-30 bg-card border-b border-border">
        <div className="h-16 px-4 lg:px-6 flex items-center gap-3">
          <Link to="/" className="flex items-center gap-2.5 shrink-0" aria-label="الرئيسية">
            <img src={logoImage} alt="" className="size-10 rounded-xl border border-border bg-white object-contain" />
            <span className="hidden sm:block font-bold text-lg">الطحان جروب</span>
          </Link>

          {!isHome && (
            <>
              <span className="h-8 w-px bg-border mx-1" />
              <Link
                to="/"
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-secondary text-secondary-foreground font-medium hover:bg-secondary/70"
              >
                <Home className="size-4" />
                الرئيسية
              </Link>
            </>
          )}

          <div className="mr-auto flex items-center gap-3">
            <Link
              to="/settings"
              aria-label="الإعدادات"
              title="الإعدادات"
              className="order-last grid place-items-center size-10 rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Settings className="size-5" />
            </Link>
            {update?.status === 'ready' && (
              <button
                type="button"
                onClick={() => window.electronAPI?.installUpdate?.()}
                className="h-10 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90"
                title="البرنامج هيقفل ويفتح تاني بالنسخة الجديدة"
              >
                تحديث جاهز ({update.version}) — ثبّت الآن
              </button>
            )}
            {wallet !== null && (
              <Link
                to="/wallet"
                className="hidden md:flex items-center gap-2 h-10 px-4 rounded-xl border border-border hover:bg-muted"
                title="رصيد المحفظة"
              >
                <Wallet className="size-4 text-primary" />
                <span className="text-sm text-muted-foreground">المحفظة</span>
                <span className="font-semibold tabular-nums">{formatCurrency(wallet)}</span>
              </Link>
            )}
            <div className="text-left leading-tight">
              <p className="font-semibold tabular-nums">{timeFmt.format(now)}</p>
              <p className="text-xs text-muted-foreground">{dateFmt.format(now)}</p>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-6 lg:px-8 lg:py-8">
        {children}
      </main>
    </div>
  );
}
