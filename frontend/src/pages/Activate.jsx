import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { KeyRound, ShieldAlert } from 'lucide-react'
import { api, setToken } from '../api'
import { useAuth } from '../auth'
import { Brand } from '../components/Layout'
import ThemeMenu from '../components/ThemeMenu'
import { PasswordInput, RuleList, passwordRules } from '../components/PasswordField'
import { failure, useResult } from '../components/ui'

/** Opened from an invite (new joiner) or reset link: the person sets their own password. */
export default function Activate() {
  const { token } = useParams()
  const nav = useNavigate()
  const { login, logout } = useAuth()
  const result = useResult()
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setToken(null)  // a link always acts for its own person, never for whoever was signed in on this browser
    logout()
    api(`/auth/link/${token}`).then(setInfo).catch(e => setError(e.message))
  }, [token, logout])

  const rules = info ? passwordRules(pw, info) : []
  const match = { label: 'Both passwords match', ok: !!pw && pw === pw2 }
  const ready = rules.every(r => r.ok) && match.ok

  async function submit(e) {
    e.preventDefault()
    if (!ready) return
    setBusy(true)
    try {
      const r = await api('/auth/set-password', { method: 'POST', body: { token, password: pw } })
      await login(r.login, pw)
      result({ ok: true, title: info.purpose === 'invite' ? `Welcome, ${info.name.replace(/^Dr\.\s*/, '').split(' ')[0]}` : 'Password changed',
        message: info.purpose === 'invite' ? 'Your account is ready and you’re signed in.' : 'You’re signed in with your new password.',
        next: 'Sign in next time with your employee ID or email and this password. Never share it, not even with HR.' })
      nav('/')
    } catch (err) { failure(result, 'Your password was not set', err) } finally { setBusy(false) }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-paper px-4 py-10">
      <div className="absolute right-4 top-4"><ThemeMenu /></div>
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center"><Brand big /></div>
        <div className="panel !p-6">
          {error ? (
            <div className="text-center">
              <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-sunk text-red"><ShieldAlert size={24} /></span>
              <h1 className="text-lg font-extrabold">This link can’t be used</h1>
              <p className="mt-1 text-sm text-muted">{error}</p>
              <Link to="/login" className="btn mt-4">Go to sign in</Link>
            </div>
          ) : !info ? <div className="skel h-48" /> : (
            <form onSubmit={submit}>
              <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-[color-mix(in_srgb,var(--accent)_14%,var(--surface))] text-accent"><KeyRound size={22} /></span>
              <h1 className="text-xl font-extrabold">{info.purpose === 'invite' ? `Welcome, ${info.name}` : `Reset your password, ${info.name.replace(/^Dr\.\s*/, '').split(' ')[0]}`}</h1>
              <p className="mt-1 text-sm text-muted">
                {info.purpose === 'invite' ? 'Set a password to activate your account.' : 'Choose a new password.'} You’ll sign in with <strong className="text-ink">{info.code}</strong> or <strong className="text-ink">{info.email}</strong>.
              </p>
              <div className="mt-4 space-y-3">
                <PasswordInput id="pw" label="New password" value={pw} onChange={setPw} autoFocus />
                <PasswordInput id="pw2" label="Type it again" value={pw2} onChange={setPw2} />
              </div>
              <RuleList rules={rules} extra={[match]} />
              <button className="btn-primary mt-5 w-full" disabled={!ready || busy}>{busy ? 'Saving…' : info.purpose === 'invite' ? 'Activate my account' : 'Set new password'}</button>
              <p className="mt-3 text-center text-[12px] text-muted">This link works once and expires {new Date(info.expires_at + 'Z').toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}.</p>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
