import { Navigate, Route, Routes } from 'react-router-dom'
import { configured } from './lib/supabase'
import { SettingsProvider } from './lib/settings'
import { ToastProvider } from './components/ui'
import PublicLayout from './components/PublicLayout'
import Home from './pages/Home'
import Track from './pages/Track'
import Order from './pages/Order'
import { AuthProvider } from './lib/auth'
import AdminLogin from './pages/admin/Login'
import AdminLayout from './pages/admin/Layout'
import Dashboard from './pages/admin/Dashboard'
import Orders from './pages/admin/Orders'
import OrderDetail from './pages/admin/OrderDetail'
import Rate from './pages/admin/Rate'
import Settings from './pages/admin/Settings'

function NotConfigured() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg items-center p-6">
      <div className="card text-center">
        <h1 className="mb-2 text-xl font-extrabold">الموقع غير مهيّأ بعد</h1>
        <p className="text-sm text-ink/70">
          لم يتم ضبط <code dir="ltr">VITE_SUPABASE_URL</code> و <code dir="ltr">VITE_SUPABASE_ANON_KEY</code> وقت البناء.
          راجع ملف README (خطوة إعداد GitHub Actions).
        </p>
      </div>
    </div>
  )
}

export default function App() {
  if (!configured) return <NotConfigured />
  return (
    <ToastProvider>
      <SettingsProvider>
        <AuthProvider>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route path="/" element={<Home />} />
              <Route path="/order" element={<Order />} />
              <Route path="/track" element={<Track />} />
              <Route path="/track/:num" element={<Track />} />
            </Route>
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="orders" element={<Orders />} />
              <Route path="orders/:id" element={<OrderDetail />} />
              <Route path="rate" element={<Rate />} />
              <Route path="settings" element={<Settings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </SettingsProvider>
    </ToastProvider>
  )
}
