import { useEffect, useRef, useState } from 'react'
import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { effectiveTheme, getTheme, setTheme } from '../theme'

const OPTIONS = [
  { value: 'system', label: 'System', hint: 'Match this device', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
]

/** Theme picker. `variant="header"` for the dark app header; `"page"` for plain pages such as sign-in. */
export default function ThemeMenu({ variant = 'page' }) {
  const [mode, setMode] = useState(getTheme)
  const [shown, setShown] = useState(() => effectiveTheme())
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)

  // keep the icon right when the device switches theme or another tab changes the choice
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    const sync = () => { setMode(getTheme()); setShown(effectiveTheme()) }
    mq?.addEventListener?.('change', sync)
    window.addEventListener('pms-theme', sync)
    window.addEventListener('storage', sync)
    return () => { mq?.removeEventListener?.('change', sync); window.removeEventListener('pms-theme', sync); window.removeEventListener('storage', sync) }
  }, [])

  useEffect(() => {
    if (!open) return
    const onDown = e => { if (!wrap.current?.contains(e.target)) setOpen(false) }
    const onKey = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const Icon = mode === 'system' ? Monitor : shown === 'dark' ? Moon : Sun
  const btn = variant === 'header'
    ? 'rounded-lg p-1.5 opacity-85 hover:bg-white/10 hover:opacity-100'
    : 'rounded-lg border border-line bg-surface p-2 text-muted shadow-sm hover:text-ink'

  return (
    <div ref={wrap} className="relative">
      <button type="button" className={`cursor-pointer ${btn}`} onClick={() => setOpen(o => !o)}
        aria-haspopup="menu" aria-expanded={open} aria-label={`Theme: ${OPTIONS.find(o => o.value === mode).label}`} title="Theme">
        <Icon size={variant === 'header' ? 17 : 16} />
      </button>
      {open && (
        <div role="menu" aria-label="Theme" className="absolute right-0 z-50 mt-2 w-48 overflow-hidden rounded-xl border border-line bg-surface p-1 text-ink shadow-xl">
          {OPTIONS.map(({ value, label, hint, icon: OptIcon }) => (
            <button key={value} type="button" role="menuitemradio" aria-checked={mode === value}
              onClick={() => { setTheme(value); setOpen(false) }}
              className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] hover:bg-sunk ${mode === value ? 'font-bold' : ''}`}>
              <OptIcon size={16} className="text-muted" />
              <span className="flex-1">{label}{hint && <span className="block text-[11.5px] font-normal text-muted">{hint}</span>}</span>
              {mode === value && <Check size={15} className="text-accent" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
