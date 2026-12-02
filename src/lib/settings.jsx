import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from './supabase'

const Ctx = createContext({ s: {}, at: {}, loading: true, error: null, reload: () => {} })
export const useSettings = () => useContext(Ctx)

export function SettingsProvider({ children }) {
  const [s, setS] = useState({})
  const [at, setAt] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('settings').select('key,value,updated_at')
    if (error) { setError(error); setLoading(false); return }
    const o = {}, a = {}
    for (const r of data) { o[r.key] = r.value; a[r.key] = r.updated_at }
    setS(o); setAt(a); setError(null); setLoading(false)
  }, [])

  useEffect(() => { reload() }, [reload])
  return <Ctx.Provider value={{ s, at, loading, error, reload }}>{children}</Ctx.Provider>
}

export function assetUrl(u) {
  if (!u) return ''
  if (/^https:\/\//.test(u)) return u
  return import.meta.env.BASE_URL + String(u).replace(/^\.?\//, '')
}
