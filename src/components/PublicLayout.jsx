import { Link, Outlet, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { assetUrl, useSettings } from '../lib/settings'

export default function PublicLayout() {
  const { s } = useSettings()
  const loc = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname])
  const name = s.project_name || 'سلة'
  const wa = s.whatsapp

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-beige-100 bg-cream/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-3">
            <img src={assetUrl(s.logo_url || 'logo.jpg')} alt="" width="40" height="40" className="h-10 w-10 rounded-xl object-cover" />
            <span className="text-xl font-extrabold">{name}</span>
          </Link>
          <nav className="flex items-center gap-2">
            {wa && (
              <a className="btn btn-light btn-sm hidden sm:inline-flex" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">واتساب</a>
            )}
            <Link to="/track" className="btn btn-light btn-sm">تتبّع طلبك</Link>
            <Link to="/order" className="btn btn-dark btn-sm">اطلب من SHEIN</Link>
          </nav>
        </div>
      </header>
      <main className="flex-1"><Outlet /></main>
      <footer className="border-t border-beige-100 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-ink/60">
          <span>© {new Date().getFullYear()} {name}. خدمة شراء وتوصيل من SHEIN داخل ليبيا.</span>
          <Link to="/admin" className="hover:text-ink">دخول الإدارة</Link>
        </div>
      </footer>
    </div>
  )
}
