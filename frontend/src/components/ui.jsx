import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Circle, X } from 'lucide-react'
import { BANDS, bandColor } from '../scoring'

/* ---------------------------------------------------------------- toast */
const ToastCtx = createContext(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }) {
  const [t, setT] = useState(null)
  const show = useCallback((message, bad = false) => setT({ message, bad, id: Date.now() }), [])
  useEffect(() => {
    if (!t) return
    const h = setTimeout(() => setT(null), t.bad ? 6500 : 3500)
    return () => clearTimeout(h)
  }, [t])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div role="status" aria-live="polite" className="fixed left-1/2 bottom-5 z-50 w-max max-w-[92vw] -translate-x-1/2">
        {t && (
          <div key={t.id} className={`toast-in flex items-center gap-2.5 rounded-xl py-2.5 pl-3.5 pr-2 text-sm font-semibold shadow-xl ${t.bad ? 'bg-red text-white' : 'bg-ink text-paper'}`}>
            {t.bad ? <AlertCircle size={18} className="shrink-0" /> : <CheckCircle2 size={18} className="shrink-0" />}
            <span>{t.message}</span>
            <button onClick={() => setT(null)} className="ml-1 cursor-pointer rounded p-1 opacity-75 hover:opacity-100" aria-label="Dismiss"><X size={15} /></button>
          </div>
        )}
      </div>
    </ToastCtx.Provider>
  )
}

/* ---------------------------------------------------------------- result pop-up (success / failure of important actions) */
const ResultCtx = createContext(() => {})
/** result({ ok, title, message, list, next }) — `next` is an optional "what happens now" line */
export const useResult = () => useContext(ResultCtx)

export function ResultProvider({ children }) {
  const [r, setR] = useState(null)
  const okRef = useRef(null)
  const show = useCallback(x => setR({ ...x, id: Date.now() }), [])
  const close = useCallback(() => setR(null), [])
  useEffect(() => {
    if (!r) return
    okRef.current?.focus()
    const h = e => (e.key === 'Escape' || e.key === 'Enter') && close()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [r, close])
  return (
    <ResultCtx.Provider value={show}>
      {children}
      {r && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4" onMouseDown={close}>
          <div key={r.id} role="alertdialog" aria-labelledby="result-title" aria-describedby="result-msg" onMouseDown={e => e.stopPropagation()}
            className="pop-in w-full max-w-md overflow-hidden rounded-2xl border border-line bg-surface text-center shadow-2xl">
            <div className={`h-1.5 ${r.ok ? 'bg-b5' : 'bg-red'}`} />
            <div className="px-6 pb-5 pt-6">
              <span className={`mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full ${r.ok ? 'bg-[color-mix(in_srgb,var(--b5)_15%,var(--surface))] text-b5' : 'bg-[color-mix(in_srgb,var(--red)_14%,var(--surface))] text-red'}`}>
                {r.ok ? <CheckCircle2 size={30} /> : <AlertCircle size={30} />}
              </span>
              <h2 id="result-title" className="text-lg font-extrabold">{r.title}</h2>
              {r.message && <p id="result-msg" className="mt-1 text-[14px] text-muted">{r.message}</p>}
              {r.list?.length > 0 && (
                <ul className="mx-auto mt-3 max-h-48 max-w-sm overflow-y-auto rounded-lg bg-sunk px-4 py-2.5 text-left text-[13px]">
                  {r.list.map(x => <li key={x} className="flex gap-1.5 py-0.5"><span className="text-red">•</span>{x}</li>)}
                </ul>
              )}
              {r.next && <p className="mt-3 rounded-lg bg-sunk px-3 py-2 text-[13px]"><strong>What happens next:</strong> {r.next}</p>}
            </div>
            <div className="border-t border-line px-6 py-3">
              <button ref={okRef} className={r.ok ? 'btn-primary w-full' : 'btn w-full'} onClick={close}>{r.ok ? 'OK' : r.list?.length ? 'Close and fix' : 'Close'}</button>
            </div>
          </div>
        </div>
      )}
    </ResultCtx.Provider>
  )
}

/** Turns any caught error into the failure pop-up. */
export const failure = (result, title, e) => result({ ok: false, title, message: e.errors?.length ? 'Please fix the following:' : e.message, list: e.errors })

/* ---------------------------------------------------------------- 1–5 rating buttons */
export const RATING_WORDS = { 1: 'Poor', 2: 'Below expectations', 3: 'Meets expectations', 4: 'Exceeds expectations', 5: 'Outstanding' }

export function RatingPills({ value, onChange, label, disabled, tone = 'accent' }) {
  const on = tone === 'accent' ? 'bg-accent border-accent text-accent-ink' : 'bg-blue border-blue text-white'
  return (
    <div>
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map(r => (
          <button key={r} type="button" role="radio" aria-checked={value === r} disabled={disabled} title={RATING_WORDS[r]}
            onClick={() => onChange(value === r ? null : r)}
            className={`num h-9 w-9 rounded-lg border text-sm font-bold transition ${value === r ? on : 'border-line bg-surface text-ink hover:border-muted'} ${disabled ? 'cursor-default' : 'cursor-pointer'}`}>
            {r}
          </button>
        ))}
      </div>
      <div className="mt-0.5 h-4 text-[11.5px] text-muted">{value ? RATING_WORDS[value] : ''}</div>
    </div>
  )
}

/* ---------------------------------------------------------------- progress checklist for forms */
export function Checklist({ items, title = 'Before you submit' }) {
  const done = items.filter(i => i.ok).length
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-[13px]">
        <strong>{title}</strong>
        <span className="num text-muted">{done} of {items.length} done</span>
      </div>
      <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-sunk">
        <span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${(done / items.length) * 100}%` }} />
      </div>
      <ul className="space-y-1 text-[13px]">
        {items.map(i => (
          <li key={i.label} className={`flex items-start gap-1.5 ${i.ok ? 'text-muted' : ''}`}>
            {i.ok ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-b5" /> : <Circle size={15} className="mt-0.5 shrink-0 text-muted" />}
            <span>{i.label}{i.detail && <span className="text-muted"> · {i.detail}</span>}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ---------------------------------------------------------------- small pieces */
const PILL = {
  Approved: 'text-b5', 'Pending approval': 'text-blue', 'Discussion requested': 'text-amber',
  Draft: 'text-muted', 'Not started': 'text-muted opacity-70',
}
export function Pill({ status }) {
  const s = status || 'Not started'
  return <span className={`inline-block whitespace-nowrap rounded-full border border-current px-2 py-px text-[12px] font-bold ${PILL[s] || 'text-muted'}`}>{s}</span>
}

export function Seg({ value, options, onChange, label }) {
  return (
    <div className="inline-flex overflow-hidden rounded-lg border border-line" role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)} aria-pressed={value === v}
          className={`px-3 py-1.5 text-[13px] font-semibold cursor-pointer ${value === v ? 'bg-ink text-paper' : 'bg-surface text-muted hover:text-ink'}`}>
          {l}
        </button>
      ))}
    </div>
  )
}

export function Banner({ tone = 'note', title, children }) {
  const cls = {
    note: 'border-line bg-sunk',
    warn: 'border-amber bg-[color-mix(in_srgb,var(--amber)_10%,var(--surface))]',
    alert: 'border-red bg-[color-mix(in_srgb,var(--red)_10%,var(--surface))]',
    ok: 'border-b5 bg-[color-mix(in_srgb,var(--b5)_10%,var(--surface))]',
  }[tone]
  return (
    <div className={`mb-4 rounded-lg border px-4 py-3 text-sm ${cls}`}>
      {title && <div className="font-bold">{title}</div>}
      {children}
    </div>
  )
}

export function ErrorList({ errors }) {
  if (!errors?.length) return null
  return (
    <Banner tone="alert" title="Fix these before submitting:">
      <ul className="mt-1 list-disc pl-5">{errors.map(e => <li key={e}>{e}</li>)}</ul>
    </Banner>
  )
}

export function Modal({ open, title, children, onClose, footer }) {
  useEffect(() => {
    if (!open) return
    const h = e => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <div className="w-full max-w-lg rounded-xl border border-line bg-surface shadow-xl" onMouseDown={e => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h3 className="font-bold">{title}</h3>
          <button className="text-muted hover:text-ink cursor-pointer" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="p-5 text-sm">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}

export function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-4">
      {[0, 1].map(i => (
        <div key={i} className="panel">
          <div className="skel mb-3 h-6 w-1/3" />
          <div className="skel mb-2 h-4 w-full" />
          <div className="skel mb-2 h-4 w-5/6" />
          <div className="skel h-4 w-2/3" />
        </div>
      ))}
    </div>
  )
}

export function Empty({ icon: Icon, title, children }) {
  return (
    <div className="flex flex-col items-center px-4 py-8 text-center">
      {Icon && <span className="mb-2 grid h-11 w-11 place-items-center rounded-full bg-sunk text-muted"><Icon size={20} /></span>}
      <div className="font-bold">{title}</div>
      {children && <div className="mt-1 max-w-[52ch] text-[13.5px] text-muted">{children}</div>}
    </div>
  )
}

/* ---------------------------------------------------------------- achievement bar (0–150%, line at 100%) */
export function HBar({ value }) {
  const w = value == null ? 0 : (Math.min(value, 150) / 150) * 100
  return (
    <div className="relative h-2.5 min-w-20 overflow-hidden rounded-full bg-sunk" title={value == null ? 'No data' : `${value}%`}>
      <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${w}%`, background: bandColor(value) }} />
      <span className="absolute -inset-y-0.5 w-0.5 bg-ink opacity-50" style={{ left: '66.66%' }} />
    </div>
  )
}

export function BandKey({ extra = [] }) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
      {BANDS.map(b => <span key={b.lo} className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: b.color }} />{b.label} = rating {b.rating}</span>)}
      {extra}
    </div>
  )
}

/* ---------------------------------------------------------------- vital strip: where people stand on the 0–150% band scale */
export function Strip({ markers }) {
  const ref = useRef(null)
  const [width, setWidth] = useState(800)
  useLayoutEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  const ms = markers.filter(m => m.v != null).map(m => ({ ...m, x: (Math.min(m.v, 150) / 150) * 100 })).sort((a, b) => a.x - b.x)
  const lanes = []
  for (const m of ms) {
    const w = (((m.label.length + 5) * 7.4 + 18) / Math.max(width, 280)) * 100
    m.l = m.x - w / 2
    m.r = m.x + w / 2
    let L = lanes.findIndex(r => m.l > r + 0.8)
    if (L < 0) { L = lanes.length; lanes.push(-99) }
    lanes[L] = m.r
    m.L = L
  }
  const n = Math.max(lanes.length, 1), LH = 28, H = n * LH + 10
  const widths = [50, 25, 25, 25, 25].map(x => (x / 150) * 100)
  return (
    <div ref={ref} className="my-2" role="img" aria-label={ms.map(m => `${m.label} ${m.v}%`).join(', ') || 'No scores yet'}>
      <div className="relative" style={{ height: H }}>
        {ms.map(m => {
          const top = (n - 1 - m.L) * LH
          const tx = m.x < 7 ? '-12%' : m.x > 93 ? '-88%' : '-50%'
          return (
            <div key={m.label} className="absolute flex flex-col items-center" style={{ left: `${m.x}%`, top, height: H - top, transform: `translateX(${tx})` }}>
              <span title={m.title || m.label}
                className={`relative z-10 whitespace-nowrap rounded-md px-2 py-px text-[12px] font-bold ${m.alt ? 'border-[1.5px] border-ink bg-surface text-ink' : 'bg-ink text-paper'}`}>
                {m.label} {m.v}%
              </span>
              <span className="w-0.5 flex-1 bg-ink" />
              <span className="-mt-px h-3 w-3 rounded-full border-[3px] border-ink bg-surface" />
            </div>
          )
        })}
      </div>
      <div className="flex h-4 overflow-hidden rounded-full">
        {BANDS.map((b, i) => <span key={b.lo} style={{ width: `${widths[i]}%`, background: b.color }} />)}
      </div>
      <div className="relative h-5 text-[11.5px] text-muted">
        {[0, 50, 75, 100, 125, 150].map(t => (
          <i key={t} className="absolute top-1 not-italic" style={{ left: `${(t / 150) * 100}%`, transform: t === 0 ? 'none' : t === 150 ? 'translateX(-100%)' : 'translateX(-50%)' }}>{t}%</i>
        ))}
      </div>
      <BandKey />
    </div>
  )
}

/* ---------------------------------------------------------------- grouped histogram over the five bands */
export function Hist({ series }) {
  const max = Math.max(1, ...series.flatMap(s => s.vals))
  return (
    <div>
      <div className="flex h-44 items-end gap-2 pt-5">
        {BANDS.map((b, i) => (
          <div key={b.lo} className="flex h-full flex-1 flex-col items-center justify-end">
            <div className="flex h-full w-full items-end justify-center gap-[3px]">
              {series.map(s => (
                <div key={s.name} className="group relative w-[42%] max-w-9 rounded-t" style={{ height: `${(s.vals[i] / max) * 85}%`, minHeight: 2, background: s.color }}>
                  <em className="absolute -top-5 left-1/2 -translate-x-1/2 text-[12px] font-bold not-italic num">{s.vals[i]}</em>
                  <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-6 hidden -translate-x-1/2 whitespace-nowrap rounded bg-ink px-2 py-1 text-[12px] text-paper group-hover:block">
                    {s.name}: {s.vals[i]} in {b.label}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-1.5 whitespace-nowrap text-center text-[11.5px] text-muted">{b.label}</div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-4 text-[12px] text-muted">
        {series.map(s => <span key={s.name} className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}</span>)}
      </div>
    </div>
  )
}

export const fmtDate = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')
