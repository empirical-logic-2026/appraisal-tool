import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, MailQuestion } from 'lucide-react'
import { api } from '../api'
import { Brand } from '../components/Layout'
import ThemeMenu from '../components/ThemeMenu'

export default function Forgot() {
  const [login, setLogin] = useState('')
  const [done, setDone] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try { setDone((await api('/auth/forgot', { method: 'POST', body: { login } })).message) } catch (err) { setDone(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-paper px-4 py-10">
      <div className="absolute right-4 top-4"><ThemeMenu /></div>
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center"><Brand big /></div>
        <div className="panel !p-6">
          <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-sunk text-muted"><MailQuestion size={22} /></span>
          <h1 className="text-xl font-extrabold">Forgot your password?</h1>
          {done ? (
            <p className="mt-2 rounded-lg bg-sunk px-3 py-2.5 text-sm">{done}</p>
          ) : (
            <form onSubmit={submit}>
              <p className="mt-1 text-sm text-muted">Enter your employee ID or work email. HR will confirm it’s you and send a one-time reset link.</p>
              <label className="label mt-4" htmlFor="login">Employee ID or email</label>
              <input id="login" className="field" value={login} onChange={e => setLogin(e.target.value)} required autoFocus />
              <button className="btn-primary mt-4 w-full" disabled={busy || !login.trim()}>Request a reset link</button>
            </form>
          )}
          <Link to="/login" className="mt-4 inline-flex items-center gap-1 text-sm text-blue hover:underline"><ArrowLeft size={14} /> Back to sign in</Link>
        </div>
      </div>
    </div>
  )
}
