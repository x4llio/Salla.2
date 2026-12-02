import { useEffect, useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { STATUSES, errText, fmtDate, lyd, orderCode, usd, waNumber } from '../../lib/format'
import { Empty, ErrorBox, Loading, StatusBadge } from '../../components/ui'

const PAGE = 50

export default function Orders() {
  const { tick } = useOutletContext()
  const [sp, setSp] = useSearchParams()
  const status = sp.get('status') || ''
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const [asc, setAsc] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => { const t = setTimeout(() => { setSearch(text.trim()); setLimit(PAGE) }, 300); return () => clearTimeout(t) }, [text])

  useEffect(() => {
    let live = true
    ;(async () => {
      let q = supabase.from('orders')
        .select('id,order_number,customer_name,phone,city,created_at,cart_usd,est_total_lyd,final_total_lyd,status')
        .order('created_at', { ascending: asc }).limit(limit)
      if (status) q = q.eq('status', status)
      if (search) {
        const t = search.replace(/[%,()*]/g, ' ').trim()
        const parts = [`customer_name.ilike.*${t}*`, `phone.ilike.*${t}*`]
        const n = t.replace(/^sl-?/i, '')
        if (/^\d{1,9}$/.test(n)) parts.push(`order_number.eq.${n}`)
        q = q.or(parts.join(','))
      }
      const { data, error } = await q
      if (!live) return
      if (error) { setErr(errText(error)); return }
      setErr(''); setRows(data)
    })()
    return () => { live = false }
  }, [status, search, asc, limit, tick])

  const setStatus = (v) => { const n = new URLSearchParams(sp); v ? n.set('status', v) : n.delete('status'); setSp(n); setLimit(PAGE) }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">الطلبات</h1>
      <div className="grid gap-3 sm:grid-cols-[1fr_220px_160px]">
        <input className="field" placeholder="ابحث بالاسم أو الهاتف أو رقم الطلب" aria-label="بحث" value={text} onChange={(e) => setText(e.target.value)} />
        <select className="field" aria-label="تصفية الحالة" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">كل الحالات</option>
          {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <button className="btn btn-light" onClick={() => setAsc((a) => !a)}>{asc ? 'الأقدم أولًا ↑' : 'الأحدث أولًا ↓'}</button>
      </div>
      {err && <ErrorBox onRetry={() => setLimit((l) => l)}>{err}</ErrorBox>}
      {!rows && !err ? <Loading /> : rows && rows.length === 0 ? (
        <Empty title={search || status ? 'لا توجد نتائج مطابقة' : 'لا توجد طلبات بعد'} hint={search || status ? 'جرّب تغيير البحث أو التصفية.' : 'ستظهر الطلبات هنا فور وصولها.'} />
      ) : rows && (
        <>
          <div className="card overflow-x-auto p-0 sm:p-0">
            <table className="w-full min-w-[820px]">
              <thead className="border-b border-beige-100 bg-beige-50/70"><tr>
                {['رقم الطلب', 'العميل', 'الهاتف', 'المدينة', 'التاريخ', 'قيمة السلة', 'القيمة التقديرية', 'الحالة', ''].map((h) => <th key={h} className="th">{h}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-beige-100">
                {rows.map((o) => (
                  <tr key={o.id} className="hover:bg-beige-50/60">
                    <td className="td font-bold"><Link to={`/admin/orders/${o.id}`} className="text-blush-600" dir="ltr">{orderCode(o.order_number)}</Link></td>
                    <td className="td">{o.customer_name}</td>
                    <td className="td" dir="ltr">{o.phone}</td>
                    <td className="td">{o.city || '—'}</td>
                    <td className="td whitespace-nowrap">{fmtDate(o.created_at)}</td>
                    <td className="td" dir="ltr">{usd(o.cart_usd)}</td>
                    <td className="td whitespace-nowrap font-semibold">{lyd(o.final_total_lyd)}</td>
                    <td className="td"><StatusBadge status={o.status} /></td>
                    <td className="td"><a className="btn btn-light btn-sm" href={`https://wa.me/${waNumber(o.phone)}`} target="_blank" rel="noopener noreferrer" aria-label="واتساب العميل">واتساب</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length >= limit && <div className="text-center"><button className="btn btn-light" onClick={() => setLimit((l) => l + PAGE)}>عرض المزيد</button></div>}
        </>
      )}
    </div>
  )
}
