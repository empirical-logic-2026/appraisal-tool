import { useState } from 'react'
import { CheckCircle2, Circle, Eye, EyeOff } from 'lucide-react'

/** Mirror of the server's password policy (backend/app/auth.py password_problems) for live feedback. */
export function passwordRules(pw, person) {
  const low = (pw || '').toLowerCase()
  const parts = person ? [person.code, (person.email || '').split('@')[0], ...(person.name || '').replace(/^Dr\.\s*/, '').split(' ').filter(w => w.length >= 3)]
    .map(x => (x || '').toLowerCase()).filter(Boolean) : []
  return [
    { label: 'At least 10 characters', ok: (pw || '').length >= 10 },
    { label: 'Letters and numbers', ok: /[A-Za-z]/.test(pw || '') && /\d/.test(pw || '') },
    { label: 'Not your name, employee ID or email', ok: !!pw && !parts.some(x => low.includes(x)) },
  ]
}

export function PasswordInput({ id, label, value, onChange, autoComplete = 'new-password', autoFocus }) {
  const [show, setShow] = useState(false)
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <div className="relative">
        <input id={id} type={show ? 'text' : 'password'} className="field !pr-10" value={value} onChange={e => onChange(e.target.value)}
          autoComplete={autoComplete} autoFocus={autoFocus} required />
        <button type="button" className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-muted hover:text-ink"
          onClick={() => setShow(s => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  )
}

export function RuleList({ rules, extra = [] }) {
  return (
    <ul className="mt-2 space-y-0.5 text-[12.5px]" aria-label="Password rules">
      {[...rules, ...extra].map(r => (
        <li key={r.label} className={`flex items-center gap-1.5 ${r.ok ? 'text-b5' : 'text-muted'}`}>
          {r.ok ? <CheckCircle2 size={14} /> : <Circle size={14} />}{r.label}
        </li>
      ))}
    </ul>
  )
}
