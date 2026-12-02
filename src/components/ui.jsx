import { createContext, useCallback, useContext, useState } from 'react'
import { statusInfo } from '../lib/format'

export function Spinner({ className = '' }) {
  return <span role="status" aria-label="جارٍ التحميل" className={`inline-block h-5 w-5 animate-spin rounded-full border-2 border-ink/20 border-t-ink ${className}`} />
}

export function Loading({ text = 'جارٍ التحميل…' }) {
  return <div className="flex items-center justify-center gap-3 py-16 text-ink/60"><Spinner /> {text}</div>
}

export function Empty({ title, hint, children }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed border-beige-200 bg-beige-50/60 px-6 py-14 text-center">
      <div className="text-4xl" aria-hidden>🛍️</div>
      <p className="font-bold">{title}</p>
      {hint && <p className="text-sm text-ink/60">{hint}</p>}
      {children}
    </div>
  )
}

export function ErrorBox({ children, onRetry }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <span>{children}</span>
      {onRetry && <button className="btn btn-light btn-sm" onClick={onRetry}>إعادة المحاولة</button>}
    </div>
  )
}

export const StatusBadge = ({ status }) => {
  const i = statusInfo(status)
  return <span className={`chip ${i.cls}`}>{i.label}</span>
}

const ToastCtx = createContext(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const push = useCallback((text, kind = 'ok') => {
    const id = Math.random().toString(36).slice(2)
    setItems((a) => [...a, { id, text, kind }])
    setTimeout(() => setItems((a) => a.filter((x) => x.id !== id)), kind === 'err' ? 6000 : 3500)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`pointer-events-auto max-w-md animate-rise rounded-2xl px-4 py-3 text-sm font-semibold shadow-soft ${t.kind === 'err' ? 'bg-red-600 text-white' : t.kind === 'info' ? 'bg-ink text-cream' : 'bg-emerald-600 text-white'}`}>
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function Field({ label, hint, children, id }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-ink/50">{hint}</p>}
    </div>
  )
}
