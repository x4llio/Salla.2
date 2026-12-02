import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from './supabase'

const Ctx = createContext(null)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, isAdmin: false })

  const check = useCallback(async (session) => {
    if (!session?.user) { setState({ loading: false, user: null, isAdmin: false }); return }
    const { data, error } = await supabase.rpc('is_admin')
    setState({ loading: false, user: session.user, isAdmin: !error && data === true })
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => check(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((evt, session) => {
      if (evt === 'TOKEN_REFRESHED') return
      setTimeout(() => check(session), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [check])

  const signIn = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    await check(data.session)
    const { data: ok } = await supabase.rpc('is_admin')
    if (ok !== true) { await supabase.auth.signOut(); throw new Error('NOT_ADMIN') }
  }
  const signOut = async () => { await supabase.auth.signOut(); setState({ loading: false, user: null, isAdmin: false }) }

  return <Ctx.Provider value={{ ...state, signIn, signOut }}>{children}</Ctx.Provider>
}
