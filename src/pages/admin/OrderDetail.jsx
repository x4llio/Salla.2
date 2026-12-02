import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useSettings } from '../../lib/settings'
import { STATUSES, errText, fmt, fmtDate, lyd, num, orderCode, round2, statusInfo, usd, waNumber } from '../../lib/format'
import { ErrorBox, Loading, Spinner, StatusBadge, useToast } from '../../components/ui'

const FLOW = ['new', 'reviewing', 'awaiting_approval', 'confirmed', 'purchased', 'shipped', 'in_transit', 'arrived', 'delivered']
const INFO = [['customer_name', 'الاسم'], ['phone', 'الهاتف'], ['city', 'المدينة'], ['area', 'المنطقة'], ['address', 'العنوان'], ['shein_url', 'رابط SHEIN'], ['notes', 'ملاحظات العميل']]

export default function OrderDetail() {
  const { id } = useParams()
  const { tick, bump } = useOutletContext()
  const { s } = useSettings()
  const toast = useToast()
  const [o, setO] = useState(null)
  const [hist, setHist] = useState([])
  const [err, setErr] = useState('')
  const [f, setF] = useState(null)
  const [commTouched, setCommTouched] = useState(false)
  const [busy, setBusy] = useState('')
  const [edit, setEdit] = useState(false)
  const [info, setInfo] = useState({})
  const [notes, setNotes] = useState('')
  const [shotUrl, setShotUrl] = useState('')
  const [shotErr, setShotErr] = useState(false)
  const [newStatus, setNewStatus] = useState('')
  const [stNote, setStNote] = useState('')
  const dirty = useRef(false)

  const load = useCallback(async (force) => {
    const [a, b] = await Promise.all([
      supabase.from('orders').select('*').eq('id', id).limit(1),
      supabase.from('order_status_history').select('*').eq('order_id', id).order('created_at', { ascending: true }),
    ])
    if (a.error || b.error) { setErr(errText(a.error || b.error)); return }
    if (!a.data.length) { setErr('الطلب غير موجود.'); return }
    setErr('')
    const row = a.data[0]
    setO(row); setHist(b.data)
    if (force || !dirty.current) {
      setF({ products_usd: String(row.products_usd), rate_used: String(row.rate_used), commission: '', delivery_fee_lyd: row.delivery_fee_lyd === null ? '' : String(row.delivery_fee_lyd), paid_lyd: String(row.paid_lyd) })
      setCommTouched(false); dirty.current = false
      setInfo(Object.fromEntries(INFO.map(([k]) => [k, row[k] ?? ''])))
      setNotes(row.admin_notes ?? ''); setNewStatus(row.status)
    }
  }, [id])

  useEffect(() => { load(true) }, [load])
  const shotPath = o?.screenshot_path
  useEffect(() => {
    let off = false
    setShotUrl(''); setShotErr(false)
    if (!shotPath) return
    supabase.storage.from('cart-shots').createSignedUrl(shotPath, 3600).then(({ data, error }) => { if (off) return; if (error || !data) setShotErr(true); else setShotUrl(data.signedUrl) })
    return () => { off = true }
  }, [shotPath])
  useEffect(() => { if (tick) load(false) }, [tick, load])

  if (err && !o) return <ErrorBox onRetry={() => load(true)}>{err}</ErrorBox>
  if (!o || !f) return <Loading />

  // معاينة الحسبة بنفس منطق الخادم (admin_update_order)
  const usdV = num(f.products_usd) ?? 0
  const rateV = num(f.rate_used) ?? 0
  const prodLyd = round2(usdV * rateV)
  const baseChanged = usdV !== Number(o.products_usd) || rateV !== Number(o.rate_used)
  const commEff = commTouched ? num(f.commission) ?? 0 : baseChanged ? round2((prodLyd * Number(o.commission_pct)) / 100 + Number(o.commission_fixed)) : Number(o.commission_lyd)
  const feeV = f.delivery_fee_lyd === '' ? null : num(f.delivery_fee_lyd)
  const total = round2(prodLyd + commEff + (feeV ?? 0))
  const paid = num(f.paid_lyd) ?? 0
  const remaining = round2(total - paid)

  const setField = (k) => (e) => { dirty.current = true; setF((p) => ({ ...p, [k]: e.target.value })) }

  async function run(name, fn, ok) {
    setBusy(name)
    const { error } = await fn()
    setBusy('')
    if (error) { toast(errText(error), 'err'); return false }
    toast(ok); await load(true); bump(); return true
  }

  const savePricing = () => {
    const p = { products_usd: usdV, rate_used: rateV, delivery_fee_lyd: f.delivery_fee_lyd === '' ? null : feeV, paid_lyd: paid }
    if (commTouched) p.commission_lyd = num(f.commission) ?? 0
    return run('price', () => supabase.rpc('admin_update_order', { p_id: o.id, p }), 'تم حفظ الأسعار')
  }
  const saveInfo = async () => { if (await run('info', () => supabase.rpc('admin_update_order', { p_id: o.id, p: info }), 'تم حفظ بيانات الطلب')) setEdit(false) }
  const saveNotes = () => run('notes', () => supabase.rpc('admin_update_order', { p_id: o.id, p: { admin_notes: notes } }), 'تم حفظ الملاحظة')
  const saveStatus = (st) => run('status', () => supabase.rpc('admin_set_status', { p_id: o.id, p_status: st, p_note: stNote }), 'تم تغيير الحالة إلى: ' + statusInfo(st).label).then((x) => x && setStNote(''))
  const next = FLOW[FLOW.indexOf(o.status) + 1]
  const curRate = Number(s.exchange_rate) || null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/admin/orders" className="text-sm font-semibold text-blush-600">← الطلبات</Link>
          <h1 className="text-2xl font-extrabold"><span dir="ltr">{orderCode(o.order_number)}</span> · {o.customer_name}</h1>
          <p className="text-sm text-ink/60">أُنشئ {fmtDate(o.created_at)} · آخر تعديل {fmtDate(o.updated_at)}</p>
        </div>
        <StatusBadge status={o.status} />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card space-y-4" aria-labelledby="cust">
          <div className="flex items-center justify-between"><h2 id="cust" className="font-extrabold">بيانات العميل والطلب</h2>
            {!edit ? <button className="btn btn-light btn-sm" onClick={() => setEdit(true)}>تعديل</button> : <button className="btn btn-light btn-sm" onClick={() => { setEdit(false); load(true) }}>إلغاء</button>}
          </div>
          {!edit ? (
            <dl className="space-y-2 text-sm">
              {INFO.map(([k, t]) => (
                <div key={k} className="flex gap-3"><dt className="w-28 shrink-0 text-ink/60">{t}</dt>
                  <dd className="min-w-0 break-words font-semibold">{k === 'shein_url'
                    ? <a className="text-blush-600 underline" dir="ltr" href={o.shein_url} target="_blank" rel="noopener noreferrer">فتح السلة في SHEIN ↗</a>
                    : o[k] || '—'}</dd></div>
              ))}
              <div className="flex gap-3"><dt className="w-28 shrink-0 text-ink/60">الاستلام</dt><dd className="font-semibold">{o.delivery_method === 'delivery' ? 'توصيل' : 'استلام بنفسه'}</dd></div>
              <div className="flex gap-3"><dt className="w-28 shrink-0 text-ink/60">قيمة السلة (من العميل)</dt><dd className="font-semibold" dir="ltr">{usd(o.cart_usd)}</dd></div>
            </dl>
          ) : (
            <div className="space-y-3">
              {INFO.map(([k, t]) => (
                <div key={k}><label className="label" htmlFor={'i-' + k}>{t}</label>
                  {k === 'notes' || k === 'address' ? <textarea id={'i-' + k} rows="2" className="field" value={info[k]} onChange={(e) => setInfo({ ...info, [k]: e.target.value })} />
                    : <input id={'i-' + k} className="field" dir={k === 'phone' || k === 'shein_url' ? 'ltr' : undefined} value={info[k]} onChange={(e) => setInfo({ ...info, [k]: e.target.value })} />}
                </div>
              ))}
              <button className="btn btn-dark" disabled={busy === 'info'} onClick={saveInfo}>{busy === 'info' ? <Spinner /> : 'حفظ البيانات'}</button>
            </div>
          )}
          {shotPath && (
            <div>
              <p className="mb-2 text-sm font-semibold text-ink/60">سكرين شوت السلة</p>
              {shotUrl ? <a href={shotUrl} target="_blank" rel="noopener noreferrer"><img src={shotUrl} alt="سكرين شوت السلة" className="max-h-96 rounded-2xl border border-beige-200 object-contain" /></a>
                : shotErr ? <p className="text-sm text-red-600">تعذّر تحميل الصورة.</p> : <Spinner />}
            </div>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <a className="btn btn-dark btn-sm" href={`https://wa.me/${waNumber(o.phone)}`} target="_blank" rel="noopener noreferrer">واتساب العميل</a>
            <a className="btn btn-light btn-sm" href={`tel:${o.phone}`}>اتصال</a>
            <a className="btn btn-light btn-sm" href={o.shein_url} target="_blank" rel="noopener noreferrer">رابط SHEIN ↗</a>
          </div>
        </section>

        <section className="card space-y-4" aria-labelledby="price">
          <h2 id="price" className="font-extrabold">التسعير</h2>
          <div className="rounded-2xl bg-blush-50 p-3 text-sm">
            <p className="font-bold">سعر الصرف المستخدم في هذا الطلب: <span dir="ltr">{fmt(o.rate_used, 2)}</span> د.ل</p>
            <p className="text-xs text-ink/60">ثُبِّت عند إنشاء الطلب ({fmtDate(o.rate_set_at || o.created_at)}) ولا يتغير بتحديث سعر الصرف اليومي. التقدير الأول: {lyd(o.est_total_lyd)}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className="label" htmlFor="pu">قيمة المنتجات ($)</label><input id="pu" type="number" step="0.01" min="0" dir="ltr" className="field" value={f.products_usd} onChange={setField('products_usd')} /></div>
            <div><label className="label" htmlFor="pr">سعر الصرف (د.ل)</label><input id="pr" type="number" step="0.0001" min="0" dir="ltr" className="field" value={f.rate_used} onChange={setField('rate_used')} />
              {curRate && Number(f.rate_used) !== curRate && <button type="button" className="mt-1 text-xs font-semibold text-blush-600" onClick={() => { dirty.current = true; setF({ ...f, rate_used: String(curRate) }) }}>استخدم سعر اليوم ({fmt(curRate, 2)})</button>}</div>
            <div><label className="label" htmlFor="pc">عمولة الخدمة (د.ل)</label><input id="pc" type="number" step="0.01" min="0" dir="ltr" className="field" value={commTouched ? f.commission : String(commEff)} onChange={(e) => { dirty.current = true; setCommTouched(true); setF({ ...f, commission: e.target.value }) }} /></div>
            <div><label className="label" htmlFor="pf">تكلفة الشحن/التوصيل (د.ل)</label><input id="pf" type="number" step="0.01" min="0" dir="ltr" placeholder="غير محددة" className="field" value={f.delivery_fee_lyd} onChange={setField('delivery_fee_lyd')} /></div>
            <div className="sm:col-span-2"><label className="label" htmlFor="pp">المبلغ المدفوع (د.ل)</label><input id="pp" type="number" step="0.01" min="0" dir="ltr" className="field" value={f.paid_lyd} onChange={setField('paid_lyd')} /></div>
          </div>
          <dl className="space-y-1.5 rounded-2xl bg-beige-50 p-4 text-sm">
            <Row k="قيمة المنتجات بالدينار" v={lyd(prodLyd)} />
            <Row k="العمولة" v={lyd(commEff)} />
            <Row k="الشحن" v={feeV === null ? (o.delivery_method === 'pickup' ? lyd(0) : 'غير محدد') : lyd(feeV)} />
            <Row k="السعر النهائي" v={lyd(total)} strong />
            <Row k="المدفوع" v={lyd(paid)} />
            <Row k="المتبقي" v={lyd(remaining)} strong />
          </dl>
          <button className="btn btn-dark w-full" disabled={busy === 'price'} onClick={savePricing}>{busy === 'price' ? <Spinner className="border-cream/30 border-t-cream" /> : 'حفظ الأسعار'}</button>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="card space-y-3" aria-labelledby="stat">
          <h2 id="stat" className="font-extrabold">حالة الطلب</h2>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <select aria-label="الحالة" className="field" value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>{STATUSES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
            <button className="btn btn-dark" disabled={busy === 'status' || newStatus === o.status} onClick={() => saveStatus(newStatus)}>تحديث الحالة</button>
          </div>
          <input className="field" placeholder="ملاحظة على التغيير (اختياري)" aria-label="ملاحظة الحالة" value={stNote} onChange={(e) => setStNote(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {next && o.status !== 'cancelled' && <button className="btn btn-blush btn-sm" disabled={busy === 'status'} onClick={() => saveStatus(next)}>التالي: {statusInfo(next).label}</button>}
            {o.status !== 'cancelled' && o.status !== 'delivered' && <button className="btn btn-light btn-sm text-red-700" disabled={busy === 'status'} onClick={() => saveStatus('cancelled')}>إلغاء الطلب</button>}
          </div>
          <h3 className="pt-2 text-sm font-bold">السجل</h3>
          <ol className="space-y-2 text-sm">
            {hist.map((h) => (
              <li key={h.id} className="flex items-start justify-between gap-2 rounded-xl bg-beige-50 px-3 py-2">
                <span>{h.from_status ? statusInfo(h.from_status).label + ' ← ' : ''}<b>{statusInfo(h.to_status).label}</b>{h.note && <span className="text-ink/60"> — {h.note}</span>}</span>
                <span className="shrink-0 text-xs text-ink/50">{fmtDate(h.created_at)}</span>
              </li>
            ))}
          </ol>
        </section>
        <section className="card space-y-3" aria-labelledby="nt">
          <h2 id="nt" className="font-extrabold">ملاحظات إدارية (لا يراها العميل)</h2>
          <textarea aria-label="ملاحظات إدارية" rows="6" className="field" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button className="btn btn-dark" disabled={busy === 'notes'} onClick={saveNotes}>{busy === 'notes' ? <Spinner className="border-cream/30 border-t-cream" /> : 'حفظ الملاحظة'}</button>
        </section>
      </div>
    </div>
  )
}

function Row({ k, v, strong }) {
  return <div className="flex items-center justify-between gap-3"><dt className="text-ink/60">{k}</dt><dd className={strong ? 'text-base font-extrabold' : 'font-semibold'}>{v}</dd></div>
}
