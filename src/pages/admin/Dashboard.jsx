import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { errText, fmtDate, lyd, orderCode } from '../../lib/format'
import { Empty, ErrorBox, Loading, StatusBadge } from '../../components/ui'
import RateCard from '../../components/RateCard'

export default function Dashboard() {
  const { tick } = useOutletContext()
  const [st, setSt] = useState(null)
  const [recent, setRecent] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    let live = true
    ;(async () => {
      const [a, b] = await Promise.all([
        supabase.rpc('admin_stats'),
        supabase.from('orders').select('id,order_number,customer_name,city,created_at,final_total_lyd,status').order('created_at', { ascending: false }).limit(6),
      ])
      if (!live) return
      if (a.error || b.error) { setErr(errText(a.error || b.error)); return }
      setErr(''); setSt(a.data); setRecent(b.data)
    })()
    return () => { live = false }
  }, [tick])

  if (err) return <ErrorBox>{err}</ErrorBox>
  if (!st || !recent) return <Loading />

  const cards = [
    ['إجمالي الطلبات', st.total, '/admin/orders'],
    ['طلبات جديدة', st.new, '/admin/orders?status=new', true],
    ['قيد المراجعة', st.reviewing + st.awaiting, '/admin/orders?status=reviewing'],
    ['مؤكدة', st.confirmed, '/admin/orders?status=confirmed'],
    ['مكتملة (تم التسليم)', st.delivered, '/admin/orders?status=delivered'],
    ['ملغاة', st.cancelled, '/admin/orders?status=cancelled'],
  ]
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">لوحة التحكم</h1>
      <RateCard compact />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {cards.map(([t, v, to, hi]) => (
          <Link key={t} to={to} className={`card transition hover:-translate-y-0.5 ${hi && v > 0 ? 'border-blush-400 bg-blush-50' : ''}`}>
            <p className="text-sm text-ink/60">{t}</p><p className="mt-1 text-3xl font-extrabold">{v}</p>
          </Link>
        ))}
        <div className="card col-span-2 sm:col-span-3">
          <p className="text-sm text-ink/60">إجمالي قيمة الطلبات (غير الملغاة)</p>
          <p className="mt-1 text-3xl font-extrabold">{lyd(st.total_value_lyd)}</p>
          <p className="mt-1 text-sm text-ink/60">المتبقي للتحصيل: {lyd(st.remaining_lyd)}</p>
        </div>
      </div>
      {st.failed_notifications > 0 && <Link to="/admin/settings" className="block rounded-2xl bg-red-50 p-4 text-sm font-bold text-red-800">⚠️ {st.failed_notifications} إشعار Telegram فشل إرساله. اضغط للمراجعة.</Link>}
      <div>
        <div className="mb-3 flex items-center justify-between"><h2 className="font-extrabold">آخر الطلبات</h2><Link to="/admin/orders" className="text-sm font-semibold text-blush-600">عرض الكل</Link></div>
        {recent.length === 0 ? <Empty title="لا توجد طلبات بعد" hint="ستظهر الطلبات هنا فور وصولها." /> : (
          <div className="card divide-y divide-beige-100 p-0 sm:p-0">
            {recent.map((o) => (
              <Link key={o.id} to={`/admin/orders/${o.id}`} className="flex items-center justify-between gap-3 px-5 py-4 hover:bg-beige-50">
                <div><p className="font-bold"><span dir="ltr">{orderCode(o.order_number)}</span> · {o.customer_name}</p><p className="text-xs text-ink/60">{o.city || '—'} · {fmtDate(o.created_at)}</p></div>
                <div className="text-end"><p className="text-sm font-bold">{lyd(o.final_total_lyd)}</p><StatusBadge status={o.status} /></div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
