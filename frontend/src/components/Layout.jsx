import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { KeyRound, LogOut, Mail } from 'lucide-react'
import { api } from '../api'
import { needsAction, roleLabel, tabsFor, useAuth } from '../auth'
import { PHASES } from '../scoring'
import ChangePassword from './ChangePassword'
import ThemeMenu from './ThemeMenu'
import { Pill, fmtDate } from './ui'

const AppCtx = createContext(null)
/** meta (cycle, rules, KPI library, questions) + notification counts, shared by every page */
export const useApp = () => useContext(AppCtx)

export function Brand({ big }) {
  return (
    <span className={`flex items-center gap-2 font-extrabold tracking-tight ${big ? 'text-lg' : ''}`}>
      <span className="relative h-[22px] w-[22px] shrink-0 rounded-[5px] bg-accent" aria-hidden>
        <span className="absolute left-[9px] top-1 h-3.5 w-1 rounded-[1px] bg-accent-ink" />
        <span className="absolute left-1 top-[9px] h-1 w-3.5 rounded-[1px] bg-accent-ink" />
      </span>
      <span>Sunrise Hospitals <span className="font-semibold opacity-80">Performance</span></span>
    </span>
  )
}

const STAGE_LINK = { goal: '/goals', h1: '/review/h1', annual: '/review/annual' }

export default function Layout({ children }) {
  const { user, logout, refreshUser } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const [meta, setMeta] = useState(null)
  const [counts, setCounts] = useState({ unread: 0, approvals: 0 })
  const [pwOpen, setPwOpen] = useState(false)

  const refreshMeta = useCallback(() => api('/meta').then(setMeta), [])
  // counts + the user's own stage statuses (for the action dots) refresh together
  const refreshCounts = useCallback(() => Promise.all([
    api('/notifications').then(setCounts).catch(() => {}), refreshUser(),
  ]), [refreshUser])
  useEffect(() => { refreshMeta() }, [refreshMeta])
  useEffect(() => { refreshCounts() }, [loc.pathname, refreshCounts])

  const tabs = tabsFor(user)
  const phases = meta?.cycle?.phases || {}
  const mine = user.my_status

  return (
    <AppCtx.Provider value={{ meta, refreshMeta, counts, refreshCounts }}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-20 flex items-center gap-3 bg-header px-4 py-2.5 text-header-ink max-md:static">
        <Brand />
        <div className="flex-1" />
        <button onClick={() => nav('/inbox')} className="relative cursor-pointer rounded-lg p-1.5 hover:bg-white/10" aria-label={`Inbox, ${counts.unread} unread`} title="Inbox">
          <Mail size={19} />
          {counts.unread > 0 && <b className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-amber px-1 text-center text-[11px] font-bold text-black">{counts.unread}</b>}
        </button>
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-accent text-[12px] font-bold text-accent-ink max-sm:hidden" aria-hidden>
            {user.name.replace(/^Dr\.\s*/, '').split(' ').map(w => w[0]).join('').slice(0, 2)}
          </span>
          <div className="text-right text-[13px] leading-tight sm:text-left">
            <strong>{user.name}</strong>
            <div className="flex items-center gap-1.5 opacity-85">
              <span className="rounded bg-white/15 px-1.5 text-[11px] font-bold uppercase tracking-wide">{roleLabel(user)}</span>
              <span className="max-md:hidden">{user.is_board ? 'Reviews the CEO' : user.designation}</span>
            </div>
          </div>
        </div>
        <ThemeMenu variant="header" />
        <button className="cursor-pointer rounded-lg p-1.5 opacity-85 hover:bg-white/10 hover:opacity-100" onClick={() => setPwOpen(true)}
          aria-label="Change password" title="Change password">
          <KeyRound size={17} />
        </button>
        <button className="flex cursor-pointer items-center gap-1.5 rounded-md border border-current px-2.5 py-1 text-[13px] opacity-85 hover:opacity-100"
          onClick={() => { logout(); nav('/login') }}>
          <LogOut size={14} /><span className="max-sm:hidden">Sign out</span>
        </button>
      </header>

      <ChangePassword open={pwOpen} onClose={() => setPwOpen(false)} user={user} />
      <nav className="sticky top-[52px] z-10 flex gap-0.5 overflow-x-auto border-b border-line bg-surface px-3 pt-1 max-md:static" aria-label="Sections">
        {tabs.map(({ to, label, icon: Icon, phase }) => {
          const dot = phase && needsAction(user, phases, phase)
          const badge = to === '/team' ? counts.approvals : to === '/inbox' ? counts.unread : 0
          return (
            <NavLink key={to} to={to} end={to === '/'}
              className={({ isActive }) => `flex items-center gap-1.5 whitespace-nowrap border-b-[3px] px-2.5 py-2.5 text-[14px] font-semibold transition ${isActive ? 'border-accent text-ink' : 'border-transparent text-muted hover:border-line hover:text-ink'}`}>
              <Icon size={16} aria-hidden />
              {label}
              {dot && <span className="h-2 w-2 rounded-full bg-amber" title="Needs your action" aria-label="needs your action" />}
              {badge > 0 && <span className="min-w-[20px] rounded-full bg-amber px-1.5 text-center text-[11px] font-bold text-black">{badge}</span>}
            </NavLink>
          )
        })}
      </nav>

      <main id="main" className="mx-auto max-w-[1180px] px-4 pb-16 pt-5">
        <ol className="mb-5 grid gap-2 sm:grid-cols-3" aria-label="Appraisal cycle stages">
          {['goal', 'h1', 'annual'].map((p, i) => {
            const ph = phases[p] || {}
            const st = mine?.[p]
            const act = needsAction(user, phases, p)
            const clickable = !user.is_board && ph.on
            const Tag = clickable ? 'button' : 'div'
            return (
              <li key={p}>
                <Tag type={clickable ? 'button' : undefined} onClick={clickable ? () => nav(STAGE_LINK[p]) : undefined}
                  className={`flex w-full items-center gap-3 rounded-lg border bg-surface px-3 py-2 text-left ${ph.on ? 'border-accent shadow-[inset_4px_0_0_var(--accent)]' : 'border-line'} ${clickable ? 'cursor-pointer hover:bg-sunk' : ''}`}>
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[13px] font-bold ${ph.on ? 'bg-accent text-accent-ink' : 'bg-sunk text-muted'}`}>{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-[14px]">{PHASES[p]}</strong>
                    <span className="block text-[12.5px] text-muted">
                      {ph.on ? <>Opened {fmtDate(ph.date)}{ph.due && <> · due {fmtDate(ph.due)}</>}</> : 'Not opened by HR yet'}
                    </span>
                  </span>
                  {st && ph.on && <span className="flex flex-col items-end gap-0.5">{act && <span className="text-[11px] font-bold text-amber">Your turn</span>}<Pill status={st} /></span>}
                </Tag>
              </li>
            )
          })}
        </ol>
        {meta ? children : <div className="skel h-64" />}
      </main>
    </AppCtx.Provider>
  )
}
