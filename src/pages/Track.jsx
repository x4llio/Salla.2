import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useSettings } from '../lib/settings'
import { STATUSES, errText, fmtDate, lyd, orderCode, statusInfo, waNumber } from '../lib/format'
import { Field, ErrorBox, Spinner } from '../components/ui'

const FLOW = STATUSES.filter((s) => s.key !== 'cancelled')
const MSG = {
  new: 'استلمنا طلبك وسنبدأ مراجعته قريبًا.',
  reviewing: 'نراجع سلتك والأسعار الآن.',
  awaiting_approval: 'راجعنا طلبك ونحتاج موافقتك على السعر النهائي. تواصل معنا عبر واتساب.',
  confirmed: 'تم تأكيد طلبك وسنشتريه قريبًا.',
  purchased: 'اشترينا طلبك من SHEIN.',
  shipped: 'تم شحن طلبك من SHEIN.',
  in_transit: 'طلبك في الطريق إلى ليبيا.',
  arrived: 'وصلت الطلبية إلينا وهي جاهزة للتسليم.',
  delivered: 'تم تسليم طلبك. شكرًا لثقتك بنا.',
  cancelled: 'تم إلغاء هذا الطلب. تواصل معنا إن كان لديك أي استفسار.',
}
const KEY = 'salla_my_orders'
export function rememberOrder(n, phone) {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) || '[]').filter((x) => x.n !== n)
    localStorage.setItem(KEY, JSON.stringify([{ n, phone }, ...l].slice(0, 10)))
  } catch { /* storage unavailable */ }
}
function saved() { try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : [] } catch { return [] } }
function parseNum(v) { const m = String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).match(/\d+/); return m ? Number(m[0]) : NaN }

export default function Track() {
  const { num } = useParams()
  const { s } = useSettings()
  const [code, setCode] = useState(num ? orderCode(num) : '')
  const [phone, setPhone] = useState('')
  const [res, setRes] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [mine, setMine] = useState([])
  const last = useRef(null)

  const lookup = useCallback(async (n, ph, quiet) => {
    if (!quiet) { setBusy(true); setErr('') }
    const { data, error } = await supabase.rpc('track_order', { p_number: n, p_phone: ph })
    if (!quiet) setBusy(false)
    if (error || !data?.found) {
      if (quiet) return
      setRes(null)
      setErr(error ? errText(error) : data?.locked ? 'محاولات كثيرة خاطئة. حاول بعد 15 دقيقة أو تواصل معنا عبر واتساب.' : 'لم نجد طلبًا بهذا الرقم ورقم الهاتف. تأكد من البيانات وحاول مرة أخرى.')
      return
    }
    last.current = { n, ph }
    setRes(data)
    rememberOrder(n, ph)
    setMine(saved())
  }, [])

  useEffect(() => {
    const l = saved(); setMine(l)
    const hit = num && l.find((x) => String(x.n) === String(num))
    if (hit) { setPhone(hit.phone); lookup(hit.n, hit.phone) }
  }, [num, lookup])
  useEffect(() => {
    const t = setInterval(() => { if (last.current && !document.hidden) lookup(last.current.n, last.current.ph, true) }, 60000)
    return () => clearInterval(t)
  }, [lookup])

  function submit(ev) {
    ev.preventDefault()
    const n = parseNum(code)
    if (!(n > 0)) { setErr('اكتب رقم الطلب (مثال: SL-1001).'); return }
    if (phone.replace(/\D/g, '').length < 8) { setErr('اكتب رقم الهاتف الذي استخدمته في الطلب.'); return }
    lookup(n, phone)
  }

  const wa = waNumber(s.whatsapp)
  const cancelled = res?.status === 'cancelled'
  const idx = res ? FLOW.findIndex((x) => x.key === res.status) : -1
  const when = (k) => res?.history?.find((h) => h.status === k)?.at
  const showFinal = res && !['new', 'reviewing'].includes(res.status) && !cancelled
  const total = showFinal ? res.final_total_lyd : res?.est_total_lyd

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-3xl font-extrabold">تتبّع طلبك</h1>
      <p className="mt-1 text-ink/70">اكتب رقم طلبك ورقم الهاتف لتعرف أين وصل طلبك.</p>

      <form onSubmit={submit} noValidate className="card mt-6 space-y-4">
        <Field label="رقم الطلب" id="tcode"><input id="tcode" dir="ltr" placeholder="SL-1001" value={code} onChange={(e) => setCode(e.target.value)} className="field" /></Field>
        <Field label="رقم الهاتف" id="tphone" hint="نفس الرقم الذي كتبته عند الطلب."><input id="tphone" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="09XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} className="field" /></Field>
        {err && <ErrorBox>{err}</ErrorBox>}
        <button className="btn btn-dark w-full py-3" disabled={busy}>{busy ? <><Spinner className="border-cream/30 border-t-cream" /> جارٍ البحث…</> : 'تتبّع'}</button>
      </form>

      {!res && mine.length > 0 && (
        <div className="mt-6">
          <p className="mb-2 text-sm font-semibold text-ink/60">طلباتك على هذا الجهاز</p>
          <div className="flex flex-wrap gap-2">
            {mine.map((x) => <button key={x.n} className="btn btn-light btn-sm" onClick={() => { setCode(orderCode(x.n)); setPhone(x.phone); lookup(x.n, x.phone) }}><span dir="ltr">{orderCode(x.n)}</span></button>)}
          </div>
        </div>
      )}

      {res && (
        <section className="card mt-6 animate-rise" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold" dir="ltr">{orderCode(res.order_number)}</h2>
            <span className={`rounded-full px-3 py-1 text-sm font-bold ${statusInfo(res.status).cls}`}>{statusInfo(res.status).label}</span>
          </div>
          <p className="mt-1 text-sm text-ink/60">تاريخ الطلب: {fmtDate(res.created_at)}</p>
          <p className={`mt-4 rounded-2xl p-4 font-semibold ${cancelled ? 'bg-neutral-100 text-neutral-700' : 'bg-blush-50 text-ink'}`}>{MSG[res.status]}</p>

          {!cancelled && (
            <ol className="mt-6 space-y-0">
              {FLOW.map((st, i) => {
                const done = i <= idx, cur = i === idx, at = when(st.key)
                return (
                  <li key={st.key} className="flex gap-3" aria-current={cur ? 'step' : undefined}>
                    <div className="flex flex-col items-center">
                      <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-ink text-cream' : 'bg-beige-100 text-ink/40'} ${cur ? 'ring-4 ring-blush-200' : ''}`}>{done ? '✓' : i + 1}</span>
                      {i < FLOW.length - 1 && <span className={`h-8 w-0.5 ${i < idx ? 'bg-ink' : 'bg-beige-100'}`} />}
                    </div>
                    <div className={`pb-5 ${done ? '' : 'text-ink/40'}`}>
                      <p className={`font-bold ${cur ? 'text-ink' : ''}`}>{st.label}</p>
                      {done && at && <p className="text-xs text-ink/50">{fmtDate(at)}</p>}
                    </div>
                  </li>
                )
              })}
            </ol>
          )}

          <dl className="mt-4 space-y-2 rounded-2xl bg-beige-50 p-4 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-ink/60">{showFinal ? 'السعر النهائي' : 'المجموع التقديري'}</dt><dd className="font-extrabold">{lyd(total)}</dd></div>
            {showFinal && Number(res.paid_lyd) > 0 && <>
              <div className="flex justify-between gap-3"><dt className="text-ink/60">المدفوع</dt><dd className="font-semibold">{lyd(res.paid_lyd)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-ink/60">المتبقي</dt><dd className="font-extrabold">{lyd(res.remaining_lyd)}</dd></div>
            </>}
          </dl>
          {!showFinal && !cancelled && <p className="mt-2 text-xs text-ink/50">السعر تقديري حتى نراجع سلتك ونؤكده معك.</p>}

          <div className="mt-5 flex flex-wrap gap-3">
            {wa && <a className="btn btn-dark btn-sm" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${wa}?text=${encodeURIComponent(`مرحبًا، بخصوص طلبي رقم ${orderCode(res.order_number)}`)}`}>تواصل معنا عن هذا الطلب</a>}
            <Link to="/order" className="btn btn-light btn-sm">طلب جديد</Link>
          </div>
        </section>
      )}
    </div>
  )
}
