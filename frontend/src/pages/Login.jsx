import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Lock, User } from 'lucide-react'
import { api } from '../api'
import { homePath, useAuth } from '../auth'
import { Brand } from '../components/Layout'
import ThemeMenu from '../components/ThemeMenu'

// what each demo persona can show, keyed by the quick-sign-in label from the server
const ROLE_NOTE = {
  CEO: 'Organisation view, talent grid & rewards',
  'CHRO + HR': 'HR console, people, rules & rewards',
  'CBO (manager)': 'Approves a team of managers',
  Manager: 'Approves Rohan’s goals and reviews',
  Executive: 'Sets goals, enters results',
  Board: 'Approves the CEO',
}

const initials = n => (n || '').replace(/^Dr\.\s*/, '').split(' ').map(w => w[0]).join('').slice(0, 2)

export default function Login() {
  const { user, login } = useAuth()
  const nav = useNavigate()
  const [demo, setDemo] = useState(null)
  const [who, setWho] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [caps, setCaps] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null) // null | 'form' | quick-code

  useEffect(() => {
    api('/auth/demo-users').then(d => {
      setDemo(d)
      if (d.enabled) { setWho('E001'); setPassword(d.password) }
    }).catch(() => setDemo({ enabled: false }))
  }, [])

  if (user) return <Navigate to={homePath(user)} replace />

  async function go(loginId, pw, source = 'form') {
    setBusy(source)
    setError('')
    try {
      const u = await login(loginId, pw)
      nav(homePath(u))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(null)
    }
  }
  const capsCheck = e => setCaps(e.getModifierState?.('CapsLock') ?? false)

  return (
    <div className="grid min-h-screen bg-paper md:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col justify-center bg-header px-6 py-10 text-header-ink md:px-10">
        <div className="mb-8"><Brand big /></div>
        <h1 className="max-w-[16ch] text-3xl font-extrabold leading-tight md:text-[2.4rem]">Goals, reviews and talent decisions in one place</h1>
        <p className="mt-3 max-w-[46ch] opacity-85">Bonus follows what you delivered against the AOP. Increment follows where you can go next. Both start with the goals you set here.</p>
        <p className="mt-8 text-[13px] opacity-70">Cycle FY 2025-26. Every employee has a login.{demo?.enabled && <> Demo password for all users: <strong>{demo.password}</strong></>}</p>
      </div>

      {/* ---------------------------------------------------- sign-in card (wireframe right side) */}
      <main className="relative flex items-center justify-center px-5 py-8 md:px-10">
        <div className="absolute right-4 top-4"><ThemeMenu /></div>
        <div className="w-full max-w-[400px]">
          <div className="rounded-2xl border border-line bg-surface p-6 shadow-[0_10px_40px_-12px_rgba(23,35,58,0.18)] sm:p-7">
            <h2 className="text-[1.45rem] font-extrabold tracking-tight">Welcome back</h2>
            <p className="mt-0.5 text-[14px] text-muted">Sign in to your performance portal.</p>

            <form className="mt-5 space-y-4" onSubmit={e => { e.preventDefault(); go(who, password) }} noValidate>
              <div>
                <label className="label" htmlFor="who">{demo?.enabled ? 'User' : 'Employee ID or work email'}</label>
                <div className="relative">
                  <User size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                  {demo?.enabled ? (
                    <select id="who" className="field !h-11 !pl-9" value={who} onChange={e => setWho(e.target.value)}>
                      <option value="BOARD">BOARD – Board of Directors</option>
                      {demo.groups.map(g => (
                        <optgroup key={g.department} label={g.department}>
                          {g.users.map(u => <option key={u.code} value={u.code}>{u.code} – {u.name} ({u.designation})</option>)}
                        </optgroup>
                      ))}
                    </select>
                  ) : (
                    <input id="who" className="field !h-11 !pl-9" value={who} onChange={e => setWho(e.target.value)}
                      placeholder="e.g. E024 or name@hospital.in" autoComplete="username" autoFocus required />
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between">
                  <label className="label" htmlFor="pw">Password</label>
                  <Link to="/forgot" className="text-[12.5px] font-semibold text-blue hover:underline">Forgot password?</Link>
                </div>
                <div className="relative">
                  <Lock size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                  <input id="pw" type={show ? 'text' : 'password'} className="field !h-11 !pl-9 !pr-10" value={password}
                    onChange={e => setPassword(e.target.value)} onKeyUp={capsCheck} onKeyDown={capsCheck}
                    autoComplete="current-password" required aria-describedby={caps ? 'caps' : undefined} />
                  <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-muted hover:text-ink">
                    {show ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
                {caps && <p id="caps" className="mt-1 text-[12px] font-semibold text-amber">Caps Lock is on</p>}
              </div>

              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-red bg-[color-mix(in_srgb,var(--red)_8%,var(--surface))] px-3 py-2.5 text-[13.5px] text-red">
                  <AlertCircle size={17} className="mt-px shrink-0" /><span>{error}</span>
                </div>
              )}

              <button className="btn-primary !h-11 w-full !text-[15px]" disabled={!!busy || !who || !password}>
                {busy === 'form' ? <><Loader2 size={17} className="animate-spin" /> Signing in…</> : <>Sign in <ArrowRight size={17} /></>}
              </button>
            </form>

            <p className="mt-4 border-t border-line pt-4 text-center text-[13px] text-muted">
              New here? Open the <strong className="text-ink">invite link</strong> HR sent you to set your password.
            </p>
          </div>

          {demo?.enabled && demo.quick.length > 0 && (
            <section className="mt-5" aria-labelledby="demo-title">
              <div className="mb-2 flex items-center gap-2">
                <span className="rounded bg-amber px-1.5 py-px text-[10.5px] font-extrabold uppercase tracking-wider text-black">Demo mode</span>
                <h3 id="demo-title" className="text-[13px] font-bold">Quick sign-in</h3>
                <span className="ml-auto text-[12px] text-muted">password <code className="rounded bg-sunk px-1 font-mono">{demo.password}</code></span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {demo.quick.map(q => (
                  <button key={q.code} type="button" disabled={!!busy} onClick={() => go(q.code, demo.password, q.code)}
                    className="group flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface p-2.5 text-left transition hover:-translate-y-px hover:border-accent hover:shadow-md disabled:opacity-60">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--accent)_14%,var(--surface))] text-[12px] font-extrabold text-accent">
                      {busy === q.code ? <Loader2 size={15} className="animate-spin" /> : q.code === 'BOARD' ? 'BD' : initials(q.name)}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-bold leading-tight">{q.label}</span>
                      <span className="block truncate text-[11.5px] text-muted">{q.name}</span>
                      <span className="line-clamp-2 block text-[11px] leading-snug text-muted opacity-80">{ROLE_NOTE[q.label]}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  )
}
