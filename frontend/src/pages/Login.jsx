import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  AlertCircle, ArrowRight, ClipboardCheck, Eye, EyeOff, Grid3x3, Loader2, Lock, ShieldCheck, Target, User,
} from 'lucide-react'
import { api } from '../api'
import { homePath, useAuth } from '../auth'
import { Brand } from '../components/Layout'

const STEPS = [
  { icon: Target, title: 'Set goals', body: 'Up to 6 goals, each tied to an AOP KPI' },
  { icon: ClipboardCheck, title: 'Review results', body: 'Half-year and annual actuals, scored automatically' },
  { icon: Grid3x3, title: 'Grow talent', body: 'Performance × potential drives increment and bonus' },
]

// what each demo persona can show, keyed by the quick-sign-in label from the server
const ROLE_NOTE = {
  CEO: 'Organisation view, talent grid & rewards',
  'CHRO + HR': 'HR console, people, rules & rewards',
  'CBO (manager)': 'Approves a team of managers',
  Manager: 'Approves Rohan’s goals and reviews',
  Executive: 'Sets goals, enters results',
  Board: 'Approves the CEO',
}

const BANDS = ['var(--b1)', 'var(--b2)', 'var(--b3)', 'var(--b4)', 'var(--b5)']
const initials = n => (n || '').replace(/^Dr\.\s*/, '').split(' ').map(w => w[0]).join('').slice(0, 2)

/** Decorative preview of the app's signature "where you stand" strip. */
function StripPreview() {
  const widths = [33.3, 16.7, 16.7, 16.7, 16.6]
  return (
    <div className="rounded-xl bg-white/[0.06] p-4 ring-1 ring-white/10" aria-hidden>
      <div className="mb-1 text-[11px] font-bold uppercase tracking-wider opacity-70">Where you stand</div>
      <div className="relative h-14">
        {[{ x: 64, l: 'Dept 96%', alt: true }, { x: 74.7, l: 'You 112%' }].map(m => (
          <div key={m.l} className="absolute bottom-0 flex -translate-x-1/2 flex-col items-center" style={{ left: `${m.x}%`, height: m.alt ? 48 : 26 }}>
            <span className={`whitespace-nowrap rounded px-1.5 text-[11px] font-bold ${m.alt ? 'bg-header text-header-ink ring-1 ring-current' : 'bg-white text-[#17233A]'}`}>{m.l}</span>
            <span className="w-px flex-1 bg-current opacity-70" />
          </div>
        ))}
      </div>
      <div className="flex h-2.5 overflow-hidden rounded-full">
        {BANDS.map((c, i) => <span key={c} style={{ width: `${widths[i]}%`, background: c }} />)}
      </div>
      <div className="relative mt-1 h-4 text-[10.5px] opacity-60">
        <span className="absolute left-0">0%</span>
        <span className="absolute -translate-x-1/2" style={{ left: '66.67%' }}>100%</span>
        <span className="absolute right-0">150%</span>
      </div>
    </div>
  )
}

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
    <div className="grid min-h-screen bg-paper md:grid-cols-[1.05fr_1fr]">
      {/* ---------------------------------------------------- brand panel (wireframe left side) */}
      <aside className="relative flex flex-col overflow-hidden bg-header px-6 py-7 text-header-ink md:px-12 md:py-10">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent opacity-20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 -left-20 h-72 w-72 rounded-full bg-blue opacity-15 blur-3xl" />
        <Brand big />
        <div className="relative my-auto py-6 md:py-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12px] font-semibold ring-1 ring-white/15">
            <span className="h-1.5 w-1.5 rounded-full bg-b4" /> Appraisal cycle FY 2025-26
          </span>
          <h1 className="mt-4 max-w-[17ch] text-[1.75rem] font-extrabold leading-[1.15] tracking-tight md:text-[2.6rem]">
            Goals, reviews and talent decisions in one place
          </h1>
          <p className="mt-3 max-w-[46ch] text-[15px] leading-relaxed opacity-85">
            Bonus follows what you delivered against the AOP. Increment follows where you can go next. Both start with the goals you set here.
          </p>
          <ol className="mt-8 hidden gap-3 md:grid md:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="rounded-xl bg-white/[0.06] p-3.5 ring-1 ring-white/10">
                <div className="flex items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-accent-ink"><Icon size={15} /></span>
                  <span className="text-[11px] font-bold opacity-60">STEP {i + 1}</span>
                </div>
                <div className="mt-2 text-[14px] font-bold">{title}</div>
                <div className="mt-0.5 text-[12.5px] leading-snug opacity-75">{body}</div>
              </li>
            ))}
          </ol>
          <div className="mt-4 hidden max-w-md md:block"><StripPreview /></div>
        </div>
        <p className="relative hidden items-center gap-2 text-[12.5px] opacity-70 md:flex">
          <ShieldCheck size={15} /> Your data stays inside the hospital. Passwords are never stored in readable form.
        </p>
      </aside>

      {/* ---------------------------------------------------- sign-in card (wireframe right side) */}
      <main className="flex items-center justify-center px-5 py-8 md:px-10">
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
