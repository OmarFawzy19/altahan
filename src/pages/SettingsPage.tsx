import { useEffect, useState } from 'react';
import { CompanySettings, SettingsAPI } from '@/lib/api';
import { DEFAULT_COMPANY, bannerSrc, setCompanyCache, invoicePaperOf } from '@/lib/company';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';

const MAX_BANNER_BYTES = 3 * 1024 * 1024;

export default function SettingsPage() {
  const [form, setForm] = useState<CompanySettings>(DEFAULT_COMPANY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Reset system (moved here from the home screen so it is not pressed by mistake)
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [resetError, setResetError] = useState('');

  useEffect(() => {
    SettingsAPI.getCompany()
      .then(setForm)
      .catch(err => setError('تعذر تحميل الإعدادات: ' + err.message))
      .finally(() => setLoading(false));
  }, []);

  const set = (key: keyof CompanySettings) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [key]: e.target.value }));

  const onBannerFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { setError('اختار صورة PNG أو JPG'); return; }
    if (file.size > MAX_BANNER_BYTES) { setError('حجم الصورة كبير، أقصى حجم 3 ميجا'); return; }
    const reader = new FileReader();
    reader.onload = () => { setError(''); setForm(f => ({ ...f, banner: String(reader.result) })); };
    reader.readAsDataURL(file);
  };

  const save = async () => {
    if (!form.name.trim()) { setError('اسم الشركة مطلوب'); return; }
    setSaving(true); setError('');
    try {
      const saved = await SettingsAPI.updateCompany(form);
      setForm(saved);
      setCompanyCache(saved);
      toast.success('تم حفظ بيانات الشركة');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const doReset = async () => {
    setResetError('');
    if (resetConfirm.trim() !== 'حذف') { setResetError('اكتب كلمة "حذف" للتأكيد'); return; }
    if (!resetPassword) { setResetError('اكتب كلمة المرور'); return; }
    try {
      const res = await SettingsAPI.resetSystem(resetPassword);
      toast.success(res.message);
      setResetOpen(false);
      setResetPassword(''); setResetConfirm('');
    } catch (err: any) {
      setResetError(err.message || 'حدث خطأ');
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <h1 className="text-2xl font-semibold text-foreground">الإعدادات</h1>

      <Card>
        <CardHeader>
          <CardTitle>بيانات الشركة</CardTitle>
          <p className="text-sm text-muted-foreground text-pretty">البيانات دي بتظهر في أول الفاتورة وعرض السعر.</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="c-name">اسم الشركة *</Label>
            <Input id="c-name" value={form.name} onChange={set('name')} disabled={loading} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="c-address">العنوان</Label>
            <Input id="c-address" value={form.address} onChange={set('address')} disabled={loading} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="c-phones">أرقام التليفون</Label>
            <Input id="c-phones" value={form.phones} onChange={set('phones')} disabled={loading} placeholder="01000000000 - 01100000000" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="c-extra">بيانات إضافية (اختياري)</Label>
            <Input id="c-extra" value={form.extra} onChange={set('extra')} disabled={loading} placeholder="مثلاً: سجل تجاري 12345 · بطاقة ضريبية 678-910" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="c-footer">سطر آخر الفاتورة (اختياري)</Label>
            <Input id="c-footer" value={form.footer} onChange={set('footer')} disabled={loading} placeholder="شكراً لتعاملكم معنا" className="mt-1" />
          </div>

          <div>
            <Label>صورة أول الفاتورة (البانر)</Label>
            <img src={bannerSrc(form)} alt="" className="mt-2 w-full rounded-lg border border-border bg-white" />
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="outline" asChild>
                <label className="cursor-pointer">
                  تغيير الصورة
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={onBannerFile} />
                </label>
              </Button>
              {form.banner && (
                <Button variant="ghost" onClick={() => setForm(f => ({ ...f, banner: '' }))}>رجوع للصورة الأصلية</Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1">يفضل صورة عريضة (زي 2800×350). أقصى حجم 3 ميجا.</p>
          </div>

          <div>
            <Label id="c-paper">مقاس ورقة الفاتورة</Label>
            <div role="radiogroup" aria-labelledby="c-paper" className="mt-2 inline-flex rounded-lg border border-border p-1 bg-muted">
              {([['A5', 'A5 (نص ورقة)'], ['A4', 'A4 (ورقة كاملة)']] as const).map(([v, label]) => (
                <button key={v} type="button" role="radio" aria-checked={invoicePaperOf(form) === v} disabled={loading}
                  onClick={() => setForm(f => ({ ...f, invoicePaper: v }))}
                  className={cn('px-4 py-1.5 rounded-md text-sm font-semibold', invoicePaperOf(form) === v ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')}>
                  {label}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-1">ده المقاس اللي الفاتورة بتتطبع وتتحفظ PDF وصورة بيه. تقدر تغيّره لفاتورة واحدة من شاشة الفاتورة نفسها.</p>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button onClick={save} disabled={saving || loading}>{saving ? 'جاري الحفظ...' : 'حفظ بيانات الشركة'}</Button>
        </CardContent>
      </Card>

      <section className="pt-10">
        <details className="rounded-xl border border-border bg-card">
          <summary className="cursor-pointer select-none px-4 py-3 text-sm text-muted-foreground">إعدادات متقدمة</summary>
          <div className="border-t border-border p-4 space-y-3">
            <p className="text-sm text-muted-foreground text-pretty">إعادة ضبط النظام بتمسح كل البيانات: العملاء والموردين والفواتير والمخزن والمحفظة. خد نسخة احتياطية الأول.</p>
            <Dialog open={resetOpen} onOpenChange={v => { setResetOpen(v); if (!v) { setResetPassword(''); setResetConfirm(''); setResetError(''); } }}>
              <DialogTrigger asChild>
                <Button variant="ghost" className="gap-2 text-destructive hover:text-destructive hover:bg-destructive/10">
                  <AlertTriangle className="size-4" />
                  إعادة ضبط النظام
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle className="text-destructive flex items-center gap-2">
                    <AlertTriangle className="size-5" /> إعادة ضبط النظام بالكامل
                  </DialogTitle>
                  <DialogDescription>سيتم حذف جميع البيانات ولا يمكن التراجع. بيانات الشركة في الإعدادات مش هتتمسح.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-2">
                  <div>
                    <Label htmlFor="reset-confirm">اكتب كلمة "حذف" للتأكيد</Label>
                    <Input id="reset-confirm" value={resetConfirm} onChange={e => setResetConfirm(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="reset-password">كلمة المرور</Label>
                    <Input id="reset-password" type="password" value={resetPassword} onChange={e => setResetPassword(e.target.value)} className="mt-1" />
                  </div>
                  {resetError && <p className="text-sm text-destructive">{resetError}</p>}
                  <Button variant="destructive" className="w-full" onClick={doReset}>تأكيد الحذف</Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </details>
      </section>
    </div>
  );
}
