import { useCallback, useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useSettings } from '../../lib/settings'
import { errText, fmt, fmtDate } from '../../lib/format'
import { ErrorBox, Loading, Spinner, useToast } from '../../components/ui'
import RateCard from '../../components/RateCard'

export default function Rate() {
  const { tick } = useOutletContext()
  const { user } = useAuth()
  const { s, reload } = useSettings()
  const toast = useToast()
  const cur = Number(s.exchange_rate) || null
  const [val, setVal] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [warn, setWarn] = useState('')
  const [hist, setHist] = useState(null)
  const [err, setErr] = useState('')

  const loadHist = useCallback(async () => {
    const { data, error } = await supabase.from('exchange_rate_history').select('*').order('id', { ascending: false }).limit(60)
    if (error) { setErr(errText(error)); return }
    setErr(''); setHist(data)
  }, [])
  useEffect(() => { loadHist() }, [loadHist, tick])

  async function submit(e) {
    e.preventDefault()
    const n = Number(val)
    if (!(n > 0) || n > 1000) { setWarn(''); toast('اكتب سعر صرف صحيحًا (رقم أكبر من 0).', 'err'); return }
    if (cur && !warn && Math.abs(n - cur) / cur > 0.15) {
      setWarn(`السعر الجديد يختلف ${Math.round((Math.abs(n - cur) / cur) * 100)}% عن الحالي (${fmt(cur, 2)}). تأكد من عدم وجود خطأ ثم اضغط «تأكيد التحديث».`)
      return
    }
    setBusy(true)
    const { error } = await supabase.rpc('admin_set_exchange_rate', { p_rate: n, p_note: note })
    setBusy(false)
    if (error) { toast(errText(error), 'err'); return }
    toast('تم تحديث سعر الصرف إلى ' + fmt(n, 2)); setVal(''); setNote(''); setWarn('')
    await Promise.all([reload(), loadHist()])
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">سعر صرف الدولار</h1>
      <RateCard />
      <form onSubmit={submit} className="card space-y-4">
        <h2 className="font-extrabold">تحديث سعر الصرف</h2>
        <p className="text-sm text-ink/60">السعر يُدخَل يدويًا ويُستخدم في الطلبات الجديدة فقط. الطلبات السابقة تحتفظ بسعرها المثبّت.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="nr">سعر الدولار الجديد (د.ل)</label><input id="nr" type="number" step="0.01" min="0" dir="ltr" inputMode="decimal" className="field" placeholder={cur ? fmt(cur, 2) : '0.00'} value={val} onChange={(e) => { setVal(e.target.value); setWarn('') }} /></div>
          <div><label className="label" htmlFor="nn">ملاحظة (اختياري)</label><input id="nn" className="field" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
        {warn && <div role="alert" className="rounded-2xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">{warn}</div>}
        <button className="btn btn-dark" disabled={busy || !val}>{busy ? <Spinner className="border-cream/30 border-t-cream" /> : warn ? 'تأكيد التحديث' : 'تحديث سعر الصرف'}</button>
      </form>
      <section aria-labelledby="hh">
        <h2 id="hh" className="mb-3 font-extrabold">سجل التغييرات</h2>
        {err && <ErrorBox onRetry={loadHist}>{err}</ErrorBox>}
        {!hist && !err ? <Loading /> : hist && hist.length === 0 ? <p className="rounded-2xl border border-dashed border-beige-200 p-6 text-center text-sm text-ink/60">لا توجد تغييرات مسجّلة بعد.</p> : hist && (
          <div className="card overflow-x-auto p-0 sm:p-0">
            <table className="w-full min-w-[560px]">
              <thead className="border-b border-beige-100 bg-beige-50/70"><tr>{['التاريخ', 'السعر القديم', 'السعر الجديد', 'التغيّر', 'بواسطة', 'ملاحظة'].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-beige-100">
                {hist.map((h) => {
                  const d = h.old_rate ? ((h.new_rate - h.old_rate) / h.old_rate) * 100 : null
                  return (
                    <tr key={h.id}>
                      <td className="td whitespace-nowrap">{fmtDate(h.created_at)}</td>
                      <td className="td" dir="ltr">{h.old_rate ? fmt(h.old_rate, 2) : '—'}</td>
                      <td className="td font-bold" dir="ltr">{fmt(h.new_rate, 2)}</td>
                      <td className="td" dir="ltr">{d === null ? '—' : (d > 0 ? '+' : '') + d.toFixed(1) + '%'}</td>
                      <td className="td">{h.changed_by === user?.id ? 'أنت' : 'مدير'}</td>
                      <td className="td text-ink/70">{h.note || '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
