import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { BarChart3, ClipboardCheck, Contact, Grid3x3, Inbox, LayoutDashboard, Settings2, ShieldCheck, Target, TrendingUp, Users } from 'lucide-react'
import { api, getToken, setToken } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(!!getToken())

  useEffect(() => {
    if (!getToken()) return
    api('/me').then(setUser).catch(() => setToken(null)).finally(() => setLoading(false))
  }, [])

  const login = useCallback(async (login, password) => {
    const res = await api('/auth/login', { method: 'POST', body: { login, password } })
    setToken(res.token)
    setUser(res.user)
    return res.user
  }, [])

  const logout = useCallback(() => { setToken(null); setUser(null) }, [])
  const refreshUser = useCallback(() => api('/me').then(setUser).catch(() => {}), [])

  const value = useMemo(() => ({ user, loading, login, logout, refreshUser }), [user, loading, login, logout, refreshUser])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)

/** True when the signed-in employee has something to do at this stage (stage open + editable status). */
export function needsAction(user, phases, phase) {
  const st = user?.my_status?.[phase]
  if (!st || !phases?.[phase]?.on) return false
  if (phase !== 'goal' && user.my_status.goal !== 'Approved') return false
  return ['Not started', 'Draft', 'Discussion requested'].includes(st)
}

export function tabsFor(u) {
  if (!u) return []
  if (u.is_board) return [{ to: '/team', label: 'CEO review', icon: ShieldCheck }, { to: '/inbox', label: 'Inbox', icon: Inbox }]
  const t = [
    { to: '/', label: 'My dashboard', icon: LayoutDashboard },
    { to: '/goals', label: 'My goals', icon: Target, phase: 'goal' },
    { to: '/review/h1', label: 'Half-year review', icon: ClipboardCheck, phase: 'h1' },
    { to: '/review/annual', label: 'Annual review', icon: TrendingUp, phase: 'annual' },
  ]
  if (u.has_team) t.push({ to: '/team', label: 'My team', icon: Users })
  if (u.can_view_talent) t.push({ to: '/org', label: 'Organisation', icon: BarChart3 }, { to: '/talent', label: 'Talent grid & rewards', icon: Grid3x3 })
  if (u.is_hr) t.push({ to: '/hr', label: 'HR console', icon: ShieldCheck }, { to: '/people', label: 'People', icon: Contact }, { to: '/setup', label: 'Rules & setup', icon: Settings2 })
  t.push({ to: '/inbox', label: 'Inbox', icon: Inbox })
  return t
}

export function roleLabel(u) {
  if (!u) return ''
  if (u.is_board) return 'Board'
  if (u.can_view_talent && u.is_hr) return 'CHRO'
  if (u.can_view_talent) return 'CEO'
  if (u.is_hr) return 'HR'
  if (u.has_team) return 'Manager'
  return 'Employee'
}

export const homePath = u => (!u ? '/login' : u.is_board ? '/team' : '/')
