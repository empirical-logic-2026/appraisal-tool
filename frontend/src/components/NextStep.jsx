import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Clock, MessageSquareWarning, PencilLine, Users } from 'lucide-react'
import { PHASES } from '../scoring'
import { fmtDate } from './ui'

const LINK = { goal: '/goals', h1: '/review/h1', annual: '/review/annual' }
const WHAT = { goal: 'goals', h1: 'half-year review', annual: 'annual review' }

/** Works out the single most useful thing for this employee to do right now. */
export function nextStep(d, phases) {
  const order = ['goal', 'h1', 'annual']
  for (const p of order) {
    const st = d.status[p]
    const open = phases[p]?.on
    if (!open) continue
    if (p !== 'goal' && d.status.goal !== 'Approved') break
    const due = phases[p]?.due ? ` Due ${fmtDate(phases[p].due)}.` : ''
    if (st === 'Discussion requested') {
      const h = [...d.history].reverse().find(x => x.phase === p && x.action === 'Discussion requested')
      return { tone: 'warn', icon: MessageSquareWarning, title: `${h?.by || 'Your manager'} asked you to revisit your ${WHAT[p]}`, body: h?.comment ? `“${h.comment}”` : 'Update and resubmit.', cta: 'Review and resubmit', to: LINK[p] }
    }
    if (st === 'Not started') return { tone: 'act', icon: PencilLine, title: `${PHASES[p]} is open. Time to start.`, body: (p === 'goal' ? 'Set up to 6 goals tied to AOP KPIs, with weights adding up to 100%.' : 'Enter your actuals and answer 5 potential questions.') + due, cta: p === 'goal' ? 'Set my goals' : `Start my ${WHAT[p]}`, to: LINK[p] }
    if (st === 'Draft') return { tone: 'act', icon: PencilLine, title: `Your ${WHAT[p]} is a draft`, body: `Finish it and submit to ${d.approver?.name}.${due}`, cta: 'Continue', to: LINK[p] }
    if (st === 'Pending approval') return { tone: 'wait', icon: Clock, title: `Waiting for ${d.approver?.name}`, body: `Your ${WHAT[p]} is submitted. You’ll get a message when it’s reviewed.`, cta: 'View what I submitted', to: LINK[p] }
  }
  const next = order.find(p => !phases[p]?.on)
  if (next) return { tone: 'done', icon: CheckCircle2, title: 'You’re up to date', body: `Nothing to do right now. HR will open the ${PHASES[next].toLowerCase()} next, and you’ll get a message.` }
  return { tone: 'done', icon: CheckCircle2, title: 'All done for this cycle', body: 'Every stage of your appraisal is approved.' }
}

const TONE = {
  act: 'border-accent bg-[color-mix(in_srgb,var(--accent)_7%,var(--surface))]',
  warn: 'border-amber bg-[color-mix(in_srgb,var(--amber)_9%,var(--surface))]',
  wait: 'border-blue bg-[color-mix(in_srgb,var(--blue)_7%,var(--surface))]',
  done: 'border-line bg-surface',
}
const ICON = { act: 'bg-accent text-accent-ink', warn: 'bg-amber text-black', wait: 'bg-blue text-white', done: 'bg-b5 text-white' }

export function NextStepCard({ step }) {
  const Icon = step.icon
  return (
    <div className={`flex flex-wrap items-center gap-4 rounded-xl border-2 px-4 py-3.5 ${TONE[step.tone]}`}>
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${ICON[step.tone]}`}><Icon size={20} /></span>
      <div className="min-w-[200px] flex-1">
        <div className="text-[11.5px] font-bold uppercase tracking-wide text-muted">Your next step</div>
        <div className="text-[16px] font-bold">{step.title}</div>
        <div className="text-[13.5px] text-muted">{step.body}</div>
      </div>
      {step.cta && <Link to={step.to} className={step.tone === 'wait' ? 'btn' : 'btn-primary'}>{step.cta} <ArrowRight size={15} /></Link>}
    </div>
  )
}

export function ApprovalsCard({ n }) {
  if (!n) return null
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border-2 border-amber bg-[color-mix(in_srgb,var(--amber)_9%,var(--surface))] px-4 py-3.5">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber text-black"><Users size={20} /></span>
      <div className="min-w-[200px] flex-1">
        <div className="text-[11.5px] font-bold uppercase tracking-wide text-muted">As a manager</div>
        <div className="text-[16px] font-bold">{n} submission{n === 1 ? '' : 's'} waiting for your approval</div>
      </div>
      <Link to="/team" className="btn-primary">Review now <ArrowRight size={15} /></Link>
    </div>
  )
}
