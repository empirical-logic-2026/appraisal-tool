import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Send, Target, Trash2 } from 'lucide-react'
import { api } from '../api'
import { kraWeight, fmt, PHASE_WHEN } from '../scoring'
import { useApp } from './Layout'
import { Banner, Checklist, Empty, ErrorList, Modal, Pill, failure, useResult, useToast } from './ui'

export function DiscussBanner({ d, phase }) {
  if (d.status[phase] !== 'Discussion requested') return null
  const h = [...d.history].reverse().find(x => x.phase === phase && x.action === 'Discussion requested')
  if (!h) return null
  return (
    <Banner tone="warn" title={`${h.by} requested a discussion`}>
      <div>{h.comment}</div>
      {d.viewer.is_self && <div className="mt-1 text-[13px]">Edit and resubmit when you’re ready.</div>}
    </Banner>
  )
}

export function SheetHeader({ d, title, phase }) {
  return (
    <div className="panel mb-4 flex flex-wrap items-center gap-3">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        <span className="text-[13px] text-muted">{PHASE_WHEN[phase]}. Approver: {d.approver?.name}</span>
      </div>
      <div className="ml-auto"><Pill status={d.status[phase]} /></div>
    </div>
  )
}

export function GoalTable({ d }) {
  const total = d.goals.reduce((s, g) => s + g.kras.reduce((t, k) => t + k.weight, 0), 0)
  return (
    <div className="overflow-x-auto">
      <table className="data">
        <thead><tr>
          <th>Goal</th><th className="n">Goal wt</th><th>KRA</th><th className="n">Share</th><th>KPI (AOP)</th><th>Type</th>
          <th>Better</th><th className="n">H1 target</th><th className="n">FY target</th><th className="n">KPI wt</th>
        </tr></thead>
        <tbody>
          {d.goals.map(g => g.kras.map((k, ki) => (
            <tr key={k.id}>
              {ki === 0 && <><td rowSpan={g.kras.length}><strong>{g.title}</strong></td><td rowSpan={g.kras.length} className="n">{g.weight}%</td></>}
              <td>{k.text}</td><td className="n">{k.share}%</td>
              <td>{k.kpi?.code} {k.kpi?.name}<div className="text-[12px] text-muted">{k.kpi?.unit}</div></td>
              <td>{k.kpi?.type}</td><td>{k.kpi?.direction}</td>
              <td className="n">{fmt(k.h1_target)}</td><td className="n">{fmt(k.fy_target)}</td><td className="n">{fmt(k.weight, 1)}%</td>
            </tr>
          )))}
          <tr className="tot"><td>Total</td><td className="n">{d.total_weight}%</td><td colSpan={7} /><td className="n">{fmt(total, 1)}%</td></tr>
        </tbody>
      </table>
    </div>
  )
}

const toEditable = d => d.goals.map(g => ({
  title: g.title, weight: g.weight,
  kras: g.kras.map(k => ({ text: k.text, share: k.share, kpi_id: k.kpi?.id ?? null, h1_target: k.h1_target, fy_target: k.fy_target })),
}))
const blankKra = () => ({ text: '', share: 100, kpi_id: null, h1_target: null, fy_target: null })

export function GoalEditor({ d, onChange }) {
  const { meta } = useApp()
  const toast = useToast()
  const result = useResult()
  const rules = meta.rules
  const kpis = useMemo(() => Object.fromEntries(meta.kpis.map(k => [k.id, k])), [meta.kpis])
  const [goals, setGoals] = useState(() => toEditable(d))
  const [saving, setSaving] = useState('saved') // saved | dirty | saving
  const [errors, setErrors] = useState([])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const timer = useRef(null)
  const latest = useRef(goals)
  latest.current = goals

  const total = goals.reduce((s, g) => s + (Number(g.weight) || 0), 0)
  const kras = goals.flatMap(g => g.kras)
  const checklist = [
    { label: 'At least one goal', ok: goals.length > 0, detail: `${goals.length} of up to ${rules.max_goals}` },
    { label: 'Every goal has a name and a weight', ok: goals.length > 0 && goals.every(g => g.title.trim() && Number(g.weight) > 0) },
    { label: 'Every KRA is described and linked to an AOP KPI', ok: kras.length > 0 && kras.every(k => k.text.trim() && k.kpi_id) },
    { label: 'H1 and annual targets above 0', ok: kras.length > 0 && kras.every(k => Number(k.h1_target) > 0 && Number(k.fy_target) > 0) },
    { label: 'KRA shares add up to 100% in each goal', ok: goals.every(g => Math.abs(g.kras.reduce((t, k) => t + (Number(k.share) || 0), 0) - 100) < 0.001) },
    { label: 'Goal weights add up to exactly 100%', ok: Math.abs(total - 100) < 0.001, detail: `${fmt(total)}%` },
  ]
  const ready = checklist.every(i => i.ok)

  async function save(gs = latest.current) {
    clearTimeout(timer.current)
    setSaving('saving')
    try {
      const nd = await api(`/sheets/${d.employee.id}/goals`, { method: 'PUT', body: { goals: gs } })
      setSaving('saved')
      onChange(nd, false)
      return true
    } catch (e) {
      setSaving('dirty')
      toast(e.message, true)
      return false
    }
  }

  function update(fn) {
    setGoals(prev => {
      const next = structuredClone(prev)
      fn(next)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => save(next), 900)
      return next
    })
    setSaving('dirty')
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  function setWeight(gi, v) {
    const before = total
    update(gs => { gs[gi].weight = v === '' ? 0 : Number(v) })
    const after = before - (Number(goals[gi].weight) || 0) + (v === '' ? 0 : Number(v))
    if (after > 100 && before <= 100) toast(`Total weight is ${after}%. It can’t be more than 100%.`, true)
  }

  function setKpi(gi, ki, id) {
    update(gs => {
      const k = gs[gi].kras[ki], a = kpis[id]
      k.kpi_id = id ? Number(id) : null
      if (a) { k.h1_target = a.h1_target; k.fy_target = a.fy_target }
    })
  }

  async function submit() {
    if (!(await save())) return
    try {
      const nd = await api(`/sheets/${d.employee.id}/goals/submit`, { method: 'POST' })
      setErrors([])
      result({ ok: true, title: 'Goals submitted', message: `Your ${goals.length} goal${goals.length === 1 ? '' : 's'} went to ${d.approver.name} for approval.`,
        next: `${d.approver.name} gets an inbox message. You’ll get one when they approve or ask for a discussion.` })
      onChange(nd, true)
    } catch (e) {
      setErrors(e.errors?.length ? e.errors : [e.message])
      failure(result, 'Your goals were not submitted', e)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const meterColor = total > 100 ? 'var(--red)' : 'var(--accent)'
  return (
    <>
      <ErrorList errors={errors} />
      <div className="panel sticky top-[104px] z-[5] mb-4 max-md:static">
        <div className="flex items-center"><strong>Total weight</strong><span className="num ml-auto font-extrabold">{fmt(total)}% of 100%</span></div>
        <div className="my-1.5 h-3 overflow-hidden rounded-full bg-sunk" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={total} aria-label="Total goal weight">
          <span className="block h-full transition-[width]" style={{ width: `${Math.min(total, 100)}%`, background: meterColor }} />
        </div>
        <div className="text-[13px]">
          {total > 100 ? <span className="font-bold text-red">Over by {fmt(total - 100)}%. The total can’t be more than 100%.</span>
            : total < 100 ? <span className="text-muted">{fmt(100 - total)}% left to allocate.</span>
              : <span className="font-bold text-b5">Weights add up to 100%.</span>}
        </div>
      </div>

      {goals.length === 0 && (
        <div className="panel mb-4">
          <Empty icon={Target} title="No goals yet">
            Start with <strong>Add goal</strong>. Each goal gets a weight, up to {rules.max_kras} KRAs, and each KRA is measured by one KPI from the AOP list. Targets fill in from the AOP and you can adjust them.
          </Empty>
        </div>
      )}
      {goals.map((g, gi) => (
        <div key={gi} className="mb-3.5 rounded-xl border border-line bg-surface p-4">
          <div className="grid items-end gap-2.5 md:grid-cols-[1fr_120px_auto]">
            <div><label className="label" htmlFor={`g${gi}`}>Goal {gi + 1}</label>
              <input id={`g${gi}`} className="field" value={g.title} placeholder="e.g. Drive business growth" onChange={e => update(gs => { gs[gi].title = e.target.value })} /></div>
            <div><label className="label" htmlFor={`w${gi}`}>Weight %</label>
              <input id={`w${gi}`} type="number" min="0" max="100" className="field num text-right" value={g.weight || ''} onChange={e => setWeight(gi, e.target.value)} /></div>
            <button className="btn-danger btn-sm" onClick={() => { if (confirm('Remove this goal and its KRAs?')) update(gs => { gs.splice(gi, 1) }) }}>
              <Trash2 size={14} /> Remove goal
            </button>
          </div>
          {g.kras.map((k, ki) => {
            const a = kpis[k.kpi_id]
            return (
              <div key={ki} className="mt-3 rounded-r-lg border-l-[3px] border-accent bg-sunk px-3 py-2.5">
                <div className="grid gap-2.5 md:grid-cols-[2fr_100px_2fr]">
                  <div><label className="label">KRA {ki + 1}</label>
                    <input className="field" value={k.text} placeholder="e.g. Achieve the sales target" onChange={e => update(gs => { gs[gi].kras[ki].text = e.target.value })} /></div>
                  <div><label className="label">Share of goal %</label>
                    <input type="number" className="field num text-right" value={k.share} disabled={g.kras.length < 2}
                      onChange={e => update(gs => { gs[gi].kras[ki].share = e.target.value === '' ? 0 : Number(e.target.value) })} /></div>
                  <div><label className="label">KPI (from AOP)</label>
                    <select className="field" value={k.kpi_id ?? ''} onChange={e => setKpi(gi, ki, e.target.value)}>
                      <option value="">Select an AOP KPI…</option>
                      {meta.pillars.map(p => (
                        <optgroup key={p} label={p}>
                          {meta.kpis.filter(x => x.pillar === p).map(x => <option key={x.id} value={x.id}>{x.code} {x.name} ({x.unit})</option>)}
                        </optgroup>
                      ))}
                    </select></div>
                </div>
                {a && (
                  <div className="mt-2 grid gap-2.5 md:grid-cols-[1fr_1fr_2fr]">
                    <div><label className="label">H1 target ({a.unit})</label>
                      <input type="number" step="any" className="field num text-right" value={k.h1_target ?? ''} onChange={e => update(gs => { gs[gi].kras[ki].h1_target = e.target.value === '' ? null : Number(e.target.value) })} /></div>
                    <div><label className="label">Annual target ({a.unit})</label>
                      <input type="number" step="any" className="field num text-right" value={k.fy_target ?? ''} onChange={e => update(gs => { gs[gi].kras[ki].fy_target = e.target.value === '' ? null : Number(e.target.value) })} /></div>
                    <div className="self-end text-[12.5px] text-muted">
                      {a.type} KPI, {a.direction === 'Higher' ? 'higher' : 'lower'} is better. AOP: H1 {fmt(a.h1_target)}, FY {fmt(a.fy_target)}. KPI weight <strong className="text-ink">{fmt(kraWeight(g.weight, k.share), 1)}%</strong>
                    </div>
                  </div>
                )}
                {g.kras.length > 1 && (
                  <button className="btn btn-sm mt-2" onClick={() => update(gs => { gs[gi].kras.splice(ki, 1); gs[gi].kras[0].share = 100 })}>Remove KRA</button>
                )}
              </div>
            )
          })}
          <button className="btn btn-sm mt-3" disabled={g.kras.length >= rules.max_kras}
            onClick={() => update(gs => { gs[gi].kras.push(blankKra()); gs[gi].kras.forEach(x => { x.share = 50 }) })}>
            <Plus size={14} /> Add KRA ({g.kras.length}/{rules.max_kras})
          </button>
        </div>
      ))}
      <button className="btn mb-4" disabled={goals.length >= rules.max_goals} onClick={() => update(gs => { gs.push({ title: '', weight: 0, kras: [blankKra()] }) })}>
        <Plus size={16} /> Add goal ({goals.length}/{rules.max_goals})
      </button>
      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-lg">
        <span className="text-[13px] text-muted">{checklist.filter(i => i.ok).length} of {checklist.length} checks done</span>
        <span className="text-[12.5px] text-muted">{saving === 'saving' ? 'Saving…' : saving === 'dirty' ? 'Unsaved changes' : 'All changes saved'}</span>
        <div className="ml-auto flex gap-2">
          <button className="btn" onClick={() => save().then(okd => okd && toast('Draft saved.'))}>Save draft</button>
          <button className="btn-primary" onClick={() => setConfirmOpen(true)}><Send size={15} /> Submit to {d.approver?.name}</button>
        </div>
      </div>
      <Modal open={confirmOpen} title={ready ? `Submit goals to ${d.approver?.name}?` : 'A few things are missing'} onClose={() => setConfirmOpen(false)} footer={<>
        <button className="btn" onClick={() => setConfirmOpen(false)}>{ready ? 'Cancel' : 'Back to my goals'}</button>
        {ready && <button className="btn-primary" onClick={() => { setConfirmOpen(false); submit() }}><Send size={15} /> Submit</button>}
      </>}>
        {ready && <p className="mb-3">{goals.length} goal{goals.length === 1 ? '' : 's'} and {kras.length} KRA{kras.length === 1 ? '' : 's'}, weights 100%.</p>}
        <Checklist items={checklist} title={ready ? 'Everything is complete' : 'Complete these before submitting'} />
      </Modal>
    </>
  )
}
