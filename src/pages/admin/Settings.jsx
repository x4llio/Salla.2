import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useSettings } from '../../lib/settings'
import { errText, fmtDate, orderCode } from '../../lib/format'
import { ErrorBox, Spinner, useToast } from '../../components/ui'

const toRows = (fees) => Object.entries(fees || {}).map(([city, fee]) => ({ city, fee: fee === null || fee === undefined ? '' : String(fee) }))

export default function Settings() {
  const { s, reload, loading } = useSettings()
  const toast = useToast()
  const [f, setF] = useState(null)
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState('')
  const [notifs, setNotifs] = useState(null)
  const [nerr, setNerr] = useState('')

  useEffect(() => {
    if (loading || f) return
    setF({
      project_name: s.project_name ?? '', logo_url: s.logo_url ?? '', whatsapp: s.whatsapp ?? '', orders_enabled: s.orders_enabled !== false,
      commission_pct: String(s.commission_pct ?? 0), commission_fixed_lyd: String(s.commission_fixed_lyd ?? 0),
      telegram_chat_id: s.telegram_chat_id ?? '', site_url: s.site_url ?? '',
      notify_new: s.notify_new !== false, notify_confirmed: s.notify_confirmed === true, notify_cancelled: s.notify_cancelled === true,
    })
    setRows(toRows(s.delivery_fees))
  }, [loading, s, f])

  const loadN = useCallback(async () => {
    const { data, error } = await supabase.from('notifications').select('id,event,status,attempts,last_error,created_at,orders(order_number)').order('id', { ascending: false }).limit(15)
    if (error) { setNerr(errText(error)); return }
    setNerr(''); setNotifs(data)
  }, [])
  useEffect(() => { supabase.rpc('admin_notifications_sync').then(() => loadN(), () => loadN()) }, [loadN])

  if (!f) return null
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  async function save(silent) {
    const names = rows.map((r) => r.city.trim())
    if (new Set(names).size !== names.length || names.some((n) => n.length < 2)) { toast('أسماء المدن يجب أن تكون فريدة (حرفان على الأقل).', 'err'); return false }
    const fees = {}
    for (const r of rows) {
      const v = r.fee.trim()
      if (v !== '' && !(Number(v) >= 0)) { toast(`رسوم ${r.city} غير صحيحة.`, 'err'); return false }
      fees[r.city.trim()] = v === '' ? null : Number(v)
    }
    setBusy('save')
    const { error } = await supabase.rpc('admin_save_settings', {
      p: {
        project_name: f.project_name.trim(), logo_url: f.logo_url.trim(), whatsapp: f.whatsapp.replace(/\D/g, ''), orders_enabled: f.orders_enabled,
        commission_pct: Number(f.commission_pct) || 0, commission_fixed_lyd: Number(f.commission_fixed_lyd) || 0, delivery_fees: fees,
        telegram_chat_id: f.telegram_chat_id.trim(), site_url: f.site_url.trim().replace(/\/+$/, ''),
        notify_new: f.notify_new, notify_confirmed: f.notify_confirmed, notify_cancelled: f.notify_cancelled,
      },
    })
    setBusy('')
    if (error) { toast(errText(error), 'err'); return false }
    if (!silent) toast('تم حفظ الإعدادات')
    await reload(); return true
  }

  async function testTg() {
    if (!(await save(true))) return
    setBusy('test')
    const { data, error } = await supabase.rpc('admin_send_test_notification')
    setBusy('')
    if (error) { toast(errText(error), 'err'); return }
    if (!data?.ok) { toast(data?.error === 'NO_TOKEN' ? 'لم تضع توكن البوت بعد. راجع خطوة SQL في الشرح.' : 'اكتب Chat ID واحفظ أولًا.', 'err'); return }
    toast('أُرسلت رسالة اختبار. تحقق من Telegram.', 'info')
    setTimeout(syncN, 4000); setTimeout(syncN, 10000)
  }
  async function syncN() { await supabase.rpc('admin_notifications_sync'); loadN() }
  async function retry(id) {
    const { error } = await supabase.rpc('admin_retry_notification', { p_id: id })
    if (error) { toast(errText(error), 'err'); return }
    toast('أُعيدت المحاولة', 'info'); setTimeout(syncN, 4000)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-extrabold">الإعدادات</h1>
        <button className="btn btn-dark" disabled={!!busy} onClick={() => save(false)}>{busy === 'save' ? <Spinner className="border-cream/30 border-t-cream" /> : 'حفظ الإعدادات'}</button></div>

      <section className="card space-y-4" aria-labelledby="g">
        <h2 id="g" className="font-extrabold">المشروع</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="pn">اسم المشروع</label><input id="pn" className="field" value={f.project_name} onChange={set('project_name')} /></div>
          <div><label className="label" htmlFor="wa">رقم واتساب (بصيغة دولية بدون +)</label><input id="wa" dir="ltr" inputMode="numeric" placeholder="218912345678" className="field" value={f.whatsapp} onChange={set('whatsapp')} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="lg">رابط الشعار</label><input id="lg" dir="ltr" className="field" value={f.logo_url} onChange={set('logo_url')} />
            <p className="mt-1 text-xs text-ink/50">رابط https لصورة، أو اسم ملف داخل مجلد public (الافتراضي logo.jpg).</p></div>
        </div>
        <label className="flex items-center gap-3 font-semibold"><input type="checkbox" className="h-5 w-5 accent-black" checked={f.orders_enabled} onChange={set('orders_enabled')} /> استقبال الطلبات مفعّل</label>
      </section>

      <section className="card space-y-4" aria-labelledby="c">
        <h2 id="c" className="font-extrabold">العمولة</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="cp">نسبة العمولة (%)</label><input id="cp" type="number" step="0.01" min="0" max="100" dir="ltr" className="field" value={f.commission_pct} onChange={set('commission_pct')} /></div>
          <div><label className="label" htmlFor="cf">عمولة ثابتة (د.ل)</label><input id="cf" type="number" step="0.01" min="0" dir="ltr" className="field" value={f.commission_fixed_lyd} onChange={set('commission_fixed_lyd')} /></div>
        </div>
        <p className="text-xs text-ink/50">العمولة = قيمة المنتجات بالدينار × النسبة + العمولة الثابتة. تنطبق على الطلبات الجديدة فقط.</p>
      </section>

      <section className="card space-y-3" aria-labelledby="d">
        <h2 id="d" className="font-extrabold">رسوم التوصيل حسب المدينة</h2>
        <p className="text-xs text-ink/50">اترك الرسوم فارغة لتُحدَّد بعد مراجعة الطلب. مدينة غير مدرجة تُعتبر «تُحدَّد لاحقًا».</p>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_130px_auto] gap-2">
              <input aria-label="المدينة" className="field py-2" value={r.city} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, city: e.target.value } : x)))} />
              <input aria-label={'رسوم ' + r.city} type="number" min="0" step="0.01" dir="ltr" placeholder="لاحقًا" className="field py-2" value={r.fee} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, fee: e.target.value } : x)))} />
              <button className="btn btn-light btn-sm" aria-label={'حذف ' + r.city} onClick={() => setRows(rows.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
        <button className="btn btn-light btn-sm" onClick={() => setRows([...rows, { city: '', fee: '' }])}>+ إضافة مدينة</button>
      </section>

      <section className="card space-y-4" aria-labelledby="t">
        <h2 id="t" className="font-extrabold">إشعارات Telegram</h2>
        <ol className="list-decimal space-y-1 ps-5 text-sm text-ink/70">
          <li>أنشئ بوتًا من <b dir="ltr">@BotFather</b>، وضع توكنه في Supabase عبر SQL (راجع الشرح). لا تكتبه هنا.</li>
          <li>افتح بوتك واضغط Start، ثم أرسل رسالة إلى <b dir="ltr">@userinfobot</b> لتعرف رقمك (Chat ID).</li>
          <li>الصق الرقم أدناه واحفظ، ثم اضغط «إرسال رسالة اختبار».</li>
        </ol>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="ci">Telegram Chat ID</label><input id="ci" dir="ltr" inputMode="numeric" className="field" placeholder="123456789" value={f.telegram_chat_id} onChange={set('telegram_chat_id')} /></div>
          <div><label className="label" htmlFor="su">رابط الموقع (لروابط الإشعارات)</label><input id="su" dir="ltr" className="field" placeholder="https://username.github.io/salla" value={f.site_url} onChange={set('site_url')} /></div>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {[['notify_new', 'عند وصول طلب جديد'], ['notify_confirmed', 'عند تأكيد الطلب'], ['notify_cancelled', 'عند إلغاء الطلب']].map(([k, t]) => (
            <label key={k} className="flex items-center gap-3 rounded-2xl border border-beige-100 p-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-black" checked={f[k]} onChange={set(k)} /> {t}</label>
          ))}
        </div>
        <button className="btn btn-blush btn-sm" disabled={!!busy || !f.telegram_chat_id} onClick={testTg}>{busy === 'test' ? <Spinner /> : 'حفظ وإرسال رسالة اختبار'}</button>

        <h3 className="pt-2 text-sm font-bold">آخر الإشعارات</h3>
        {nerr && <ErrorBox onRetry={loadN}>{nerr}</ErrorBox>}
        {notifs && notifs.length === 0 && <p className="text-sm text-ink/60">لا توجد إشعارات بعد.</p>}
        {notifs && notifs.length > 0 && (
          <ul className="divide-y divide-beige-100 rounded-2xl border border-beige-100 text-sm">
            {notifs.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span><b dir="ltr">{n.orders ? orderCode(n.orders.order_number) : '—'}</b> · {{ new: 'طلب جديد', confirmed: 'تأكيد', cancelled: 'إلغاء', test: 'اختبار' }[n.event]} · <span className="text-ink/50">{fmtDate(n.created_at)}</span></span>
                <span className="flex items-center gap-2">
                  <span className={`chip ${n.status === 'sent' ? 'bg-emerald-100 text-emerald-800' : n.status === 'failed' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>{n.status === 'sent' ? 'أُرسل' : n.status === 'failed' ? `فشل (${n.attempts})` : 'بالانتظار'}</span>
                  {n.status !== 'sent' && <button className="btn btn-light btn-sm" onClick={() => retry(n.id)}>إعادة</button>}
                </span>
                {n.last_error && n.status !== 'sent' && <p className="w-full break-words text-xs text-red-700" dir="ltr">{n.last_error}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
