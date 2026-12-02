import { Link } from 'react-router-dom'
import { useSettings } from '../lib/settings'
import { ago, fmt, fmtDate, hoursSince } from '../lib/format'

export default function RateCard({ compact }) {
  const { s, at } = useSettings()
  const rate = Number(s.exchange_rate) || null
  const h = hoursSince(at.exchange_rate)
  const stale = !rate || h > 24
  return (
    <div className={`card ${stale ? 'border-amber-300 bg-amber-50' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-ink/60">سعر صرف الدولار الحالي</p>
          <p className="mt-1 text-4xl font-extrabold" dir="ltr">{rate ? fmt(rate, 2) : '—'} <span className="text-base font-semibold text-ink/60">د.ل</span></p>
          <p className="mt-1 text-xs text-ink/60">{rate ? <>آخر تحديث: {fmtDate(at.exchange_rate)} ({ago(at.exchange_rate)})</> : 'لم يُحدَّد بعد'}</p>
        </div>
        {compact && <Link to="/admin/rate" className="btn btn-dark btn-sm">تحديث سعر الصرف</Link>}
      </div>
      {stale && <p role="alert" className="mt-3 rounded-xl bg-amber-100 p-3 text-sm font-bold text-amber-900">{rate ? '⚠️ مرّت أكثر من 24 ساعة على آخر تحديث. حدّث السعر اليوم.' : '⚠️ حدّد سعر الصرف ليتمكن الزبائن من إرسال الطلبات.'}</p>}
    </div>
  )
}
