import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useSettings } from '../lib/settings'
import { ERRORS, errText, estimate, fmt, lyd, usd, orderCode } from '../lib/format'
import { rememberOrder } from './Track'
import { Field, Loading, ErrorBox, Spinner } from '../components/ui'

const OTHER = '__other'
const SHEIN_HOST = /(^|\.)(shein\.com|shein\.top|shein\.page\.link|shein\.co\.[a-z]{2}|shein\.com\.[a-z]{2}|shein\.[a-z]{2,3})$/
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : 'k' + Date.now() + Math.random().toString(36).slice(2))
const uuid = () => {
  if (crypto.randomUUID) return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
const MAX_SRC = 15 * 1024 * 1024
async function compress(file) {
  let bmp
  try { bmp = await createImageBitmap(file) } catch {
    bmp = await new Promise((res, rej) => { const u = URL.createObjectURL(file); const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u })
  }
  const w0 = bmp.width, h0 = bmp.height, k = Math.min(1, 1800 / Math.max(w0, h0))
  const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k)
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height)
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85))
  if (!blob) throw new Error('compress')
  return blob
}
const empty = { name: '', phone: '', city: '', cityOther: '', area: '', address: '', url: '', cartUsd: '', method: 'delivery', notes: '', shot: null }

function validate(f) {
  const e = {}
  const city = f.city === OTHER ? f.cityOther.trim() : f.city
  if (f.name.trim().length < 2) e.name = 'اكتب اسمك الكامل.'
  if (!/^\+?[0-9]{8,15}$/.test(f.phone.replace(/[\s\-()]/g, ''))) e.phone = 'رقم هاتف غير صحيح (أرقام فقط).'
  if (f.method === 'delivery') {
    if (city.length < 2) e.city = 'اختر المدينة.'
    if (f.area.trim().length < 2) e.area = 'اكتب المنطقة.'
    if (f.address.trim().length < 3) e.address = 'اكتب العنوان بالتفصيل.'
  }
  let host = ''
  try { const u = new URL(f.url.trim()); if (u.protocol === 'https:') host = u.hostname.toLowerCase() } catch { /* ignore */ }
  if (!host || !SHEIN_HOST.test(host) || /\s/.test(f.url.trim())) e.url = 'ضع رابط سلة SHEIN كاملًا يبدأ بـ https://'
  const a = Number(f.cartUsd)
  if (!(a > 0) || a > 5000) e.cartUsd = 'اكتب قيمة السلة بالدولار (أكبر من 0).'
  if (!f.shot) e.shot = 'أرفق سكرين شوت لسلتك.'
  if (f.notes.length > 500) e.notes = 'الملاحظات طويلة (500 حرف كحد أقصى).'
  return e
}

export default function Order() {
  const { s, loading, error, reload } = useSettings()
  const [f, setF] = useState(empty)
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(null)
  const key = useRef(newKey())
  const shotId = useRef(uuid())
  const [preview, setPreview] = useState('')
  const [shotErr, setShotErr] = useState('')
  useEffect(() => { if (!f.shot) { setPreview(''); return } const u = URL.createObjectURL(f.shot); setPreview(u); return () => URL.revokeObjectURL(u) }, [f.shot])
  const set = (k) => (ev) => setF((p) => ({ ...p, [k]: ev.target.value }))

  const fees = s.delivery_fees || {}
  const cities = Object.keys(fees)
  const city = f.city === OTHER ? f.cityOther.trim() : f.city
  const errors = useMemo(() => validate(f), [f])
  const rate = Number(s.exchange_rate) || null
  const est = useMemo(
    () => estimate({ cartUsd: f.cartUsd, rate, pct: Number(s.commission_pct) || 0, fixed: Number(s.commission_fixed_lyd) || 0, fees, city, method: f.method }),
    [f.cartUsd, f.method, city, rate, s.commission_pct, s.commission_fixed_lyd, fees]
  )
  const closed = s.orders_enabled === false
  const blocked = closed || !rate

  async function pickShot(ev) {
    const file = ev.target.files?.[0]; ev.target.value = ''
    setShotErr('')
    if (!file) return
    if (!file.type.startsWith('image/')) { setShotErr('الملف يجب أن يكون صورة.'); return }
    if (file.size > MAX_SRC) { setShotErr('الصورة كبيرة جدًا (الحد 15 ميغابايت).'); return }
    try { const blob = await compress(file); setF((p) => ({ ...p, shot: blob })) } catch { setShotErr('تعذّر قراءة الصورة. جرّب صورة JPG أو PNG.') }
  }

  async function submit(ev) {
    ev.preventDefault()
    setTouched(true); setErr('')
    if (Object.keys(errors).length || busy || blocked) return
    setBusy(true)
    const path = shotId.current + '.jpg'
    const up = await supabase.storage.from('cart-shots').upload(path, f.shot, { contentType: 'image/jpeg', upsert: false })
    if (up.error && !/exist|duplicate/i.test(up.error.message || '')) { setBusy(false); setErr('تعذّر رفع الصورة. تحقق من اتصالك وحاول مرة أخرى.'); return }
    const payload = {
      screenshot: path,
      key: key.current, name: f.name.trim(), phone: f.phone.replace(/[\s\-()]/g, ''), city, area: f.area.trim(),
      address: f.address.trim(), shein_url: f.url.trim(), cart_usd: Number(f.cartUsd), delivery_method: f.method, notes: f.notes.trim(),
    }
    const { data, error } = await supabase.rpc('place_order', { p: payload })
    setBusy(false)
    if (error) { setErr(errText(error)); return }
    rememberOrder(data.order_number, payload.phone)
    setDone(data)
  }

  if (loading) return <Loading />
  if (error) return <div className="mx-auto max-w-lg p-6"><ErrorBox onRetry={reload}>تعذّر تحميل الإعدادات. تحقق من اتصالك.</ErrorBox></div>

  if (done) {
    const waMsg = encodeURIComponent(`مرحبًا، أرسلت طلبًا رقم ${orderCode(done.order_number)} من موقع سلة.`)
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <div className="card animate-rise text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl" aria-hidden>✓</div>
          <h1 className="text-2xl font-extrabold">تم استلام طلبك</h1>
          <p className="mt-1 text-ink/70">رقم الطلب: <b dir="ltr" className="text-ink">{orderCode(done.order_number)}</b></p>
          {done.duplicate && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">طلبك وصلنا بالفعل ولا تحتاج لإرساله مرة أخرى. هذا رقم طلبك الأصلي، وسنتواصل معك قريبًا.</p>}
          <p className="mt-4 rounded-xl bg-blush-50 p-3 text-sm font-semibold">احتفظ برقم طلبك. تقدر تتبّع حالته في أي وقت من صفحة «تتبّع طلبك» برقم الطلب ورقم هاتفك.</p>
          <dl className="mt-6 space-y-2 rounded-2xl bg-beige-50 p-4 text-start text-sm">
            <Row k="سعر الصرف" v={fmt(done.rate, 2) + ' د.ل للدولار'} />
            <Row k="قيمة المنتجات" v={lyd(done.products_lyd)} />
            <Row k="عمولة الخدمة" v={lyd(done.commission_lyd)} />
            <Row k="التوصيل" v={done.delivery_pending ? 'يُحدَّد بعد المراجعة' : lyd(done.delivery_fee_lyd)} />
            <Row k="المجموع التقديري" v={lyd(done.est_total_lyd)} strong />
          </dl>
          <p className="mt-4 text-sm text-ink/60">هذا سعر تقديري. نراجع سلتك ونتواصل معك لتأكيد السعر النهائي والشحن قبل أي شراء.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {s.whatsapp && <a className="btn btn-dark" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${s.whatsapp}?text=${waMsg}`}>تواصل عبر واتساب</a>}
            <Link className="btn btn-dark" to={`/track/${done.order_number}`}>تتبّع طلبك</Link>
            <button className="btn btn-light" onClick={() => { setDone(null); setF(empty); setTouched(false); key.current = newKey(); shotId.current = uuid() }}>طلب جديد</button>
            <Link className="btn btn-light" to="/">الرئيسية</Link>
          </div>
        </div>
      </div>
    )
  }

  const show = (k) => (touched && errors[k]) || ''
  const fe = (k) => show(k) && <p role="alert" className="mt-1 text-xs font-semibold text-red-600">{errors[k]}</p>
  const inv = (k) => (show(k) ? { 'aria-invalid': true, className: 'field border-red-400' } : { className: 'field' })

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-3xl font-extrabold">اطلب من SHEIN</h1>
      <p className="mt-1 text-ink/70">املأ البيانات وسنراجع سلتك ونؤكد لك السعر النهائي.</p>

      {closed && <div role="alert" className="mt-5 rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-800">استقبال الطلبات متوقف مؤقتًا. {s.whatsapp && <a className="underline" href={`https://wa.me/${s.whatsapp}`} target="_blank" rel="noopener noreferrer">تواصل معنا عبر واتساب</a>}</div>}
      {!closed && !rate && <div role="alert" className="mt-5 rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-800">{ERRORS.NO_RATE}</div>}

      <form onSubmit={submit} noValidate className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="card space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="الاسم الكامل" id="name"><input id="name" autoComplete="name" value={f.name} onChange={set('name')} {...inv('name')} />{fe('name')}</Field>
            <Field label="رقم الهاتف" id="phone"><input id="phone" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="09XXXXXXXX" value={f.phone} onChange={set('phone')} {...inv('phone')} />{fe('phone')}</Field>
          </div>

          <fieldset>
            <legend className="label">طريقة الاستلام</legend>
            <div className="grid grid-cols-2 gap-3">
              {[['delivery', 'توصيل إلى العنوان'], ['pickup', 'استلام بنفسي']].map(([v, t]) => (
                <label key={v} className={`flex cursor-pointer items-center justify-center rounded-2xl border px-4 py-3 text-center font-semibold transition ${f.method === v ? 'border-ink bg-ink text-cream' : 'border-beige-200 bg-white'}`}>
                  <input type="radio" name="method" className="sr-only" checked={f.method === v} onChange={() => setF((p) => ({ ...p, method: v }))} />{t}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={'المدينة' + (f.method === 'pickup' ? ' (اختياري)' : '')} id="city">
              <select id="city" value={f.city} onChange={set('city')} {...inv('city')}>
                <option value="">اختر المدينة</option>
                {cities.map((c) => <option key={c} value={c}>{c}</option>)}
                <option value={OTHER}>مدينة أخرى</option>
              </select>{fe('city')}
            </Field>
            {f.city === OTHER
              ? <Field label="اسم المدينة" id="cityOther"><input id="cityOther" value={f.cityOther} onChange={set('cityOther')} className="field" /></Field>
              : <Field label={'المنطقة' + (f.method === 'pickup' ? ' (اختياري)' : '')} id="area"><input id="area" value={f.area} onChange={set('area')} {...inv('area')} />{fe('area')}</Field>}
          </div>
          {f.city === OTHER && <Field label="المنطقة" id="area2"><input id="area2" value={f.area} onChange={set('area')} {...inv('area')} />{fe('area')}</Field>}
          <Field label={'العنوان بالتفصيل' + (f.method === 'pickup' ? ' (اختياري)' : '')} id="address">
            <input id="address" autoComplete="street-address" value={f.address} onChange={set('address')} {...inv('address')} />{fe('address')}
          </Field>

          <Field label="رابط سلة SHEIN" id="url" hint="افتح سلتك في SHEIN ← مشاركة ← انسخ الرابط.">
            <input id="url" dir="ltr" inputMode="url" placeholder="https://shein.top/…" value={f.url} onChange={set('url')} {...inv('url')} />{fe('url')}
          </Field>
          <Field label="قيمة السلة بالدولار ($)" id="cart" hint="اكتب المجموع الظاهر في سلتك.">
            <input id="cart" dir="ltr" inputMode="decimal" type="number" min="0" step="0.01" placeholder="0.00" value={f.cartUsd} onChange={set('cartUsd')} {...inv('cartUsd')} />{fe('cartUsd')}
          </Field>
          <Field label="سكرين شوت للسلة" id="shot" hint="صوّر سلتك في SHEIN بحيث تظهر المنتجات والمجموع.">
            <input id="shot" type="file" accept="image/*" onChange={pickShot} className="sr-only" />
            {preview ? (
              <div className="flex items-center gap-3 rounded-2xl border border-beige-200 bg-white p-2">
                <img src={preview} alt="معاينة سكرين شوت السلة" className="h-20 w-20 rounded-xl object-cover" />
                <label htmlFor="shot" className="btn btn-light btn-sm cursor-pointer">تغيير الصورة</label>
                <button type="button" className="btn btn-light btn-sm" onClick={() => setF((p) => ({ ...p, shot: null }))}>حذف</button>
              </div>
            ) : (
              <label htmlFor="shot" className={`flex cursor-pointer items-center justify-center rounded-2xl border border-dashed px-4 py-6 text-center text-sm font-semibold ${show('shot') ? 'border-red-400 text-red-600' : 'border-beige-300 text-ink/70'}`}>اضغط لإرفاق صورة السلة</label>
            )}
            {fe('shot')}{shotErr && <p role="alert" className="mt-1 text-xs font-semibold text-red-600">{shotErr}</p>}
          </Field>
          <Field label="ملاحظات (اختياري)" id="notes">
            <textarea id="notes" rows="3" maxLength={500} value={f.notes} onChange={set('notes')} className="field" />
          </Field>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="card space-y-3">
            <h2 className="text-lg font-extrabold">الحسبة التقديرية</h2>
            {est ? (
              <dl className="space-y-2 text-sm">
                <Row k="قيمة السلة" v={usd(f.cartUsd)} />
                <Row k="سعر الصرف" v={fmt(rate, 2) + ' د.ل'} />
                <Row k="قيمة المنتجات" v={lyd(est.products)} />
                <Row k="عمولة الخدمة" v={lyd(est.commission)} />
                <Row k="التوصيل" v={est.pending ? 'يُحدَّد بعد المراجعة' : lyd(est.fee)} />
                <div className="border-t border-beige-100 pt-3"><Row k="المجموع التقديري" v={lyd(est.total)} strong /></div>
              </dl>
            ) : <p className="text-sm text-ink/60">اكتب قيمة السلة لتظهر الحسبة.</p>}
            <p className="rounded-xl bg-blush-50 p-3 text-xs leading-6 text-ink/70">السعر المعروض <b>تقديري</b>. السعر النهائي وتكلفة الشحن نؤكدهما معك بعد مراجعة السلة.</p>
            {err && <ErrorBox>{err}</ErrorBox>}
            <button className="btn btn-dark w-full py-4" disabled={busy || blocked}>{busy ? <><Spinner className="border-cream/30 border-t-cream" /> جارٍ الإرسال…</> : 'إرسال الطلب'}</button>
          </div>
        </aside>
      </form>
    </div>
  )
}

function Row({ k, v, strong }) {
  return <div className="flex items-center justify-between gap-3"><dt className="text-ink/60">{k}</dt><dd className={strong ? 'text-lg font-extrabold' : 'font-semibold'}>{v}</dd></div>
}
