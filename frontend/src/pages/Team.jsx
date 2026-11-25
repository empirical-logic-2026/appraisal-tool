import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { DiscussBanner, GoalTable } from '../components/GoalsPanel'
import { useApp } from '../components/Layout'
import ReviewPanel, { DecisionBar } from '../components/ReviewPanel'
import { Search, Users as UsersIcon } from 'lucide-react'
import { Empty, HBar, Hist, Loading, Pill, Seg, Strip, failure, useResult, useToast } from '../components/ui'
import { PHASES, firstName, roundHalfUp } from '../scoring'

function MemberDetail({ empId, phase, onDecided }) {
  const nav = useNavigate()
  const toast = useToast()
  const result = useResult()
  const [d, setD] = useState(null)
  const [version, setVersion] = useState(0)
  const [comment, setComment] = useState('')

  useEffect(() => { setD(null); api(`/sheets/${empId}`).then(setD).catch(e => toast(e.message, true)) }, [empId, toast])
  useEffect(() => { document.getElementById('member')?.scrollIntoView({ behavior: 'smooth' }) }, [empId, phase])
  if (!d) return <Loading />

  const changed = (nd, remount) => { setD(nd); if (remount) { setVersion(v => v + 1); onDecided() } }
  async function actGoal(action) {
    if (action === 'discuss' && !comment.trim()) { toast('Add a comment so the employee knows what to discuss.', true); return }
    try {
      const nd = await api(`/sheets/${empId}/decide/goal`, { method: 'POST', body: { action, comment } })
      result(action === 'approve'
        ? { ok: true, title: 'Goals approved', message: `${d.employee.name}’s ${d.goals.length} goals are approved and locked for the cycle.`, next: `${d.employee.name} gets an inbox message and can enter actuals once HR opens the half-year review.` }
        : { ok: true, title: 'Sent back for discussion', message: `${d.employee.name}’s goals are open for editing again.`, next: `${d.employee.name} sees your comment, updates the goals and resubmits them to you.` })
      setComment('')
      changed(nd, true)
    } catch (e) { failure(result, 'Your decision was not saved', e) }
  }

  return (
    <div id="member" className="scroll-mt-28">
      <div className="panel mb-4 flex flex-wrap items-center gap-3">
        <div>
          <h2 className="text-lg font-bold">{d.employee.name}</h2>
          <span className="text-[13px] text-muted">{d.employee.designation} · {d.employee.level}</span>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Pill status={d.status[phase]} />
          <Seg label="Stage" value={phase} onChange={p => nav(`/team/${empId}/${p}`)} options={[['goal', 'Goals'], ['h1', 'Half-year'], ['annual', 'Annual']]} />
        </div>
      </div>
      <DiscussBanner d={d} phase={phase} />
      {phase === 'goal' ? (
        <>
          <div className="panel mb-4">{d.goals.length ? <GoalTable d={d} /> : <p className="text-muted">No goals created yet.</p>}</div>
          <DecisionBar d={d} phase="goal" decide={d.permissions.goal.can_decide} comment={comment} setComment={setComment} act={actGoal} />
        </>
      ) : d.goals.length === 0 ? (
        <div className="panel text-muted">No goals yet, so there is nothing to review.</div>
      ) : (
        <ReviewPanel key={`${empId}-${phase}-${version}`} d={d} phase={phase} mode="mgr" onChange={changed} />
      )}
    </div>
  )
}

export default function Team() {
  const { user } = useAuth()
  const { refreshCounts } = useApp()
  const { empId, phase: memberPhase } = useParams()
  const nav = useNavigate()
  const [ph, setPh] = useState('annual')
  const [t, setT] = useState(null)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')

  const load = useCallback(() => api(`/team?phase=${ph}`).then(setT), [ph])
  useEffect(() => { load() }, [load])
  if (!t) return <Loading />

  const direct = t.members.filter(m => m.direct)
  const statuses = m => Object.values(m.status || {})
  const FILTERS = [
    ['all', 'Everyone', () => true],
    ['waiting', 'Waiting for me', m => m.direct && statuses(m).includes('Pending approval')],
    ['discussion', 'In discussion', m => statuses(m).includes('Discussion requested')],
    ['behind', 'Not started', m => statuses(m).includes('Not started') || statuses(m).includes('Draft')],
  ]
  const shown = t.members.filter(FILTERS.find(f => f[0] === filter)[2])
    .filter(m => !q.trim() || `${m.name} ${m.designation} ${m.code}`.toLowerCase().includes(q.trim().toLowerCase()))
  const openStage = m => ['goal', 'h1', 'annual'].find(p => m.status?.[p] === 'Pending approval') || ['annual', 'h1', 'goal'].find(p => m.status?.[p] && m.status[p] !== 'Not started') || 'goal'

  const markers = direct.map(m => ({ label: firstName(m.name), v: m[ph], title: m.name }))
  if (t.total > 1 && t.team_avg[ph] != null) markers.push({ label: 'Team avg', v: roundHalfUp(t.team_avg[ph]), alt: true })

  return (
    <>
      <div className="panel mb-4">
        <div className="flex flex-wrap items-start gap-3">
          <div>
            <h1 className="text-[1.75rem] font-extrabold tracking-tight">{user.is_board ? 'CEO review' : 'My team'}</h1>
            <p className="text-muted">{user.is_board ? 'The Board approves the CEO’s goals and reviews.' : `${t.direct_count} direct report${t.direct_count === 1 ? '' : 's'}, ${t.total} people in your reporting line.`}</p>
          </div>
          <div className="ml-auto"><Seg label="Review" value={ph} onChange={setPh} options={[['h1', 'Half-year'], ['annual', 'Annual']]} /></div>
        </div>
        <Strip markers={markers} />
      </div>

      <div className="panel mb-4">
        <h2 className="mb-2 text-lg font-bold">Waiting for your approval</h2>
        {t.queue.length === 0 ? <p className="text-muted">Nothing waiting. You’ll get an Inbox message when someone submits.</p> : t.queue.map(q => (
          <div key={`${q.employee.id}-${q.phase}`} className="flex items-center border-b border-dashed border-line py-2 last:border-0">
            <span><strong>{q.employee.name}</strong> – {PHASES[q.phase]}</span>
            <button className="btn-primary btn-sm ml-auto" onClick={() => nav(`/team/${q.employee.id}/${q.phase}`)}>Review</button>
          </div>
        ))}
      </div>

      {empId && <div className="mb-4"><MemberDetail empId={Number(empId)} phase={memberPhase || 'goal'} onDecided={() => { load(); refreshCounts() }} /></div>}

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="panel">
          <h2 className="mb-2 text-lg font-bold">Team achievement</h2>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input className="field !pl-8" placeholder="Search name, role or ID" aria-label="Search team" value={q} onChange={e => setQ(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter">
              {FILTERS.map(([k, label, fn]) => {
                const n = t.members.filter(fn).length
                return (
                  <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-[12.5px] font-semibold ${filter === k ? 'border-ink bg-ink text-paper' : 'border-line bg-surface text-muted hover:text-ink'}`}>
                    {label} <span className="num opacity-75">{n}</span>
                  </button>
                )
              })}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="data">
              <thead><tr>
                <th>Employee</th><th>Level</th><th>Goals</th><th>H1</th><th>Annual</th><th className="n">H1 ach.</th><th className="n">FY ach.</th>
                <th className="min-w-[110px]">{ph === 'h1' ? 'H1' : 'FY'} position</th><th className="n">Rating</th><th />
              </tr></thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={10}><Empty icon={UsersIcon} title="No one matches">Try another filter or clear the search.</Empty></td></tr>}
                {shown.map(m => (
                  <tr key={m.id} className="clickable" onClick={() => nav(`/team/${m.id}/${openStage(m)}`)}>
                    <td><strong>{m.name}</strong><div className="text-[12px] text-muted">{m.designation}{!m.direct && ` · via ${firstName(m.via)}`}</div></td>
                    <td>{m.level_code}</td>
                    <td><Pill status={m.status.goal} /></td><td><Pill status={m.status.h1} /></td><td><Pill status={m.status.annual} /></td>
                    <td className="n">{m.h1 == null ? '—' : `${m.h1}%`}</td><td className="n">{m.annual == null ? '—' : `${m.annual}%`}</td>
                    <td><HBar value={m[ph]} /></td>
                    <td className="n">{m.rating ?? '—'}</td>
                    <td><button className="btn btn-sm" onClick={e => { e.stopPropagation(); nav(`/team/${m.id}/${openStage(m)}`) }}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="panel">
          <h2 className="mb-1 text-lg font-bold">Distribution of your reporting line</h2>
          <p className="text-[12.5px] text-muted">People per achievement band</p>
          <Hist series={[{ name: 'Half-year', color: 'var(--blue)', vals: t.distribution.h1 }, { name: 'Annual', color: 'var(--accent)', vals: t.distribution.annual }]} />
        </div>
      </div>
    </>
  )
}
