import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { assetUrl, useSettings } from '../../lib/settings'
import { hoursSince, orderCode } from '../../lib/format'
import { Loading, useToast } from '../../components/ui'

const NAV = [
  ['/admin', 'الرئيسية', true],
  ['/admin/orders', 'الطلبات'],
  ['/admin/rate', 'سعر الصرف'],
  ['/admin/settings', 'الإعدادات'],
]

export default function Layout() {
  const { user, isAdmin, loading, signOut } = useAuth()
  const { s, at, reload } = useSettings()
  const toast = useToast()
  const [tick, setTick] = useState(0)
  const bump = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!isAdmin) return
    const ch = supabase
      .channel('orders-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, (p) => {
        toast('وصل طلب جديد ' + orderCode(p.new.order_number), 'info'); bump()
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, bump)
      .subscribe()
    const poll = setInterval(bump, 30000) // احتياط إن انقطع Realtime
    return () => { clearInterval(poll); supabase.removeChannel(ch) }
  }, [isAdmin, bump, toast])

  useEffect(() => { if (isAdmin) reload() }, [isAdmin, tick, reload])

  if (loading) return <Loading />
  if (!user) return <Navigate to="/admin/login" replace />
  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <p className="mb-4 font-bold">هذا الحساب ليس حساب مدير.</p>
        <button className="btn btn-dark" onClick={signOut}>تسجيل الخروج</button>
      </div>
    )
  }

  const rate = Number(s.exchange_rate) || null
  const stale = !rate || hoursSince(at.exchange_rate) > 24

  return (
    <div className="min-h-screen bg-beige-50 lg:flex">
      <aside className="hidden w-64 shrink-0 flex-col border-e border-beige-100 bg-white p-4 lg:flex">
        <Link to="/" className="mb-6 flex items-center gap-3">
          <img src={assetUrl(s.logo_url || 'logo.jpg')} alt="" className="h-10 w-10 rounded-xl object-cover" />
          <span className="font-extrabold">{s.project_name || 'سلة'} · الإدارة</span>
        </Link>
        <nav className="flex flex-1 flex-col gap-1">
          {NAV.map(([to, t, end]) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `rounded-2xl px-4 py-3 font-semibold ${isActive ? 'bg-ink text-cream' : 'hover:bg-beige-50'}`}>{t}</NavLink>
          ))}
        </nav>
        <div className="text-xs text-ink/50" dir="ltr">{user.email}</div>
        <button className="btn btn-light btn-sm mt-3" onClick={signOut}>تسجيل الخروج</button>
      </aside>

      <div className="min-w-0 flex-1 pb-24 lg:pb-8">
        <header className="flex items-center justify-between border-b border-beige-100 bg-white px-4 py-3 lg:hidden">
          <span className="font-extrabold">{s.project_name || 'سلة'} · الإدارة</span>
          <button className="btn btn-light btn-sm" onClick={signOut}>خروج</button>
        </header>
        {stale && (
          <Link to="/admin/rate" role="alert" className="block bg-amber-100 px-4 py-2 text-center text-sm font-bold text-amber-900">
            {rate ? '⚠️ لم يُحدَّث سعر الصرف خلال آخر 24 ساعة. اضغط للتحديث.' : '⚠️ لم يُحدَّد سعر الصرف بعد. لن يستطيع الزبائن إرسال طلبات. اضغط للتحديد.'}
          </Link>
        )}
        <div className="mx-auto max-w-6xl p-4 sm:p-6"><Outlet context={{ tick, bump }} /></div>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-beige-100 bg-white lg:hidden">
        {NAV.map(([to, t, end]) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `py-3 text-center text-xs font-bold ${isActive ? 'text-blush-600' : 'text-ink/60'}`}>{t}</NavLink>
        ))}
      </nav>
    </div>
  )
}
