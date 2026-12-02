import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { assetUrl, useSettings } from '../../lib/settings'
import { ErrorBox, Loading, Spinner } from '../../components/ui'

export default function Login() {
  const { user, isAdmin, loading, signIn } = useAuth()
  const { s } = useSettings()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  if (loading) return <Loading />
  if (user && isAdmin) return <Navigate to="/admin" replace />

  async function go(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    try { await signIn(email.trim(), password); nav('/admin', { replace: true }) }
    catch (x) {
      setErr(x.message === 'NOT_ADMIN' ? 'هذا الحساب ليس حساب مدير.' : /Invalid login/i.test(x.message) ? 'البريد أو كلمة المرور غير صحيحة.' : 'تعذّر تسجيل الدخول. حاول مرة ثانية.')
    } finally { setBusy(false) }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-beige-50 p-4">
      <form onSubmit={go} className="card w-full max-w-sm space-y-4">
        <div className="text-center">
          <img src={assetUrl(s.logo_url || 'logo.jpg')} alt="" className="mx-auto mb-3 h-16 w-16 rounded-2xl object-cover" />
          <h1 className="text-xl font-extrabold">دخول الإدارة</h1>
        </div>
        <div><label className="label" htmlFor="em">البريد الإلكتروني</label><input id="em" type="email" dir="ltr" autoComplete="username" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div><label className="label" htmlFor="pw">كلمة المرور</label><input id="pw" type="password" dir="ltr" autoComplete="current-password" required className="field" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        {err && <ErrorBox>{err}</ErrorBox>}
        <button className="btn btn-dark w-full" disabled={busy}>{busy ? <Spinner className="border-cream/30 border-t-cream" /> : 'دخول'}</button>
      </form>
    </div>
  )
}
