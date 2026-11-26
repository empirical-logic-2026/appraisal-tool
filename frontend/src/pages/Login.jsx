import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { homePath, useAuth } from '../auth'
import { Brand } from '../components/Layout'

export default function Login() {
  const { user, login } = useAuth()
  const nav = useNavigate()
  const [demo, setDemo] = useState(null)
  const [who, setWho] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api('/auth/demo-users').then(d => {
      setDemo(d)
      if (d.enabled) { setWho('E001'); setPassword(d.password) }
    }).catch(() => setDemo({ enabled: false }))
  }, [])

  if (user) return <Navigate to={homePath(user)} replace />

  async function go(loginId, pw) {
    setBusy(true)
    setError('')
    try {
      const u = await login(loginId, pw)
      nav(homePath(u))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-screen md:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col justify-center bg-header px-6 py-10 text-header-ink md:px-10">
        <div className="mb-8"><Brand big /></div>
        <h1 className="max-w-[16ch] text-3xl font-extrabold leading-tight md:text-[2.4rem]">Goals, reviews and talent decisions in one place</h1>
        <p className="mt-3 max-w-[46ch] opacity-85">Bonus follows what you delivered against the AOP. Increment follows where you can go next. Both start with the goals you set here.</p>
        <p className="mt-8 text-[13px] opacity-70">Cycle FY 2025-26. Every employee has a login.{demo?.enabled && <> Demo password for all users: <strong>{demo.password}</strong></>}</p>
      </div>
      <div className="flex items-center justify-center px-6 py-10">
        <form className="w-full max-w-sm" onSubmit={e => { e.preventDefault(); go(who, password) }}>
          <h2 className="mb-4 text-xl font-bold">Sign in</h2>
          <label className="label" htmlFor="who">{demo?.enabled ? 'User' : 'Email or employee ID'}</label>
          {demo?.enabled ? (
            <select id="who" className="field" value={who} onChange={e => setWho(e.target.value)}>
              <option value="BOARD">BOARD – Board of Directors</option>
              {demo.groups.map(g => (
                <optgroup key={g.department} label={g.department}>
                  {g.users.map(u => <option key={u.code} value={u.code}>{u.code} – {u.name} ({u.designation})</option>)}
                </optgroup>
              ))}
            </select>
          ) : (
            <input id="who" className="field" value={who} onChange={e => setWho(e.target.value)} autoComplete="username" required />
          )}
          <label className="label mt-3" htmlFor="pw">Password</label>
          <input id="pw" type="password" className="field" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
          {error && <div role="alert" className="mt-3 rounded-md border border-red px-3 py-2 text-sm text-red">{error}</div>}
          <button className="btn-primary mt-4 w-full" disabled={busy}>Sign in</button>
          <div className="mt-3 flex justify-between text-[13px]">
            <Link to="/forgot" className="text-blue hover:underline">Forgot password?</Link>
            <span className="text-muted">New here? Use the invite link from HR.</span>
          </div>
          {demo?.enabled && demo.quick.length > 0 && (
            <>
              <p className="mt-6 text-[13px] text-muted">Quick sign-in for the demo</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {demo.quick.map(q => (
                  <button key={q.code} type="button" className="btn btn-sm" disabled={busy} title={q.name} onClick={() => go(q.code, demo.password)}>
                    {q.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  )
}
