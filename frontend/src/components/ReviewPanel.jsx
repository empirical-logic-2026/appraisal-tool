import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Paperclip, Send, X } from 'lucide-react'
import { api, download, getToken, ApiError } from '../api'
import { useApp } from './Layout'
import { Banner, Checklist, ErrorList, Modal, RatingPills, failure, useResult, useToast } from './ui'
import {
  BANDS, achievement, bandColor, bandFor, fmt, goalAch, kraWeight, pct, potentialRating, ratingFor, roundHalfUp, sheetScore,
} from '../scoring'

const blankSlots = () => [1, 2, 3, 4, 5].map(slot => ({ slot, question_id: null, answer: '', self_rating: null, weight: 20 }))

async function uploadFile(empId, phase, slot, file) {
  const fd = new FormData()
  fd.append('file', file)
  const res = await fetch(`/api/sheets/${empId}/review/${phase}/evidence?slot=${slot}`, {
    method: 'POST', headers: { Authorization: `Bearer ${getToken()}` }, body: fd,
  })
  const data = await res.json()
  if (!res.ok) throw new ApiError(res.status, data.detail)
  return data
}

export default function ReviewPanel({ d, phase, mode, onChange }) {
  const { meta } = useApp()
  const toast = useToast()
  const result = useResult()
  const cap = meta.rules.cap
  const an = phase === 'annual'
  const perm = d.permissions[phase]
  const edit = mode === 'self' && perm.can_edit
  const decide = mode === 'mgr' && perm.can_decide
  const F = an ? 'fy' : 'h1'

  // ---------- local editable state
  const [actuals, setActuals] = useState(() => Object.fromEntries(d.goals.flatMap(g => g.kras.map(k => [k.id, k[`${F}_actual`] ?? '']))))
  const [pot, setPot] = useState(() => {
    const a = d.potential[phase].answers
    return a.length === 5 ? a.map(x => ({ slot: x.slot, question_id: x.question_id, answer: x.answer, self_rating: x.self_rating, weight: x.weight })) : blankSlots()
  })
  const [mgrR, setMgrR] = useState(() => Object.fromEntries(d.potential[phase].answers.map(x => [x.slot, x.mgr_rating ?? x.self_rating])))
  const [comment, setComment] = useState('')
  const [errors, setErrors] = useState([])
  const [saving, setSaving] = useState('saved')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const timer = useRef(null)
  const latest = useRef({ actuals, pot })
  latest.current = { actuals, pot }
  useEffect(() => () => clearTimeout(timer.current), [])

  const goals = useMemo(() => d.goals.map(g => ({
    ...g, kras: g.kras.map(k => ({ ...k, [`${F}_actual`]: edit ? (actuals[k.id] === '' ? null : Number(actuals[k.id])) : k[`${F}_actual`] })),
  })), [d.goals, actuals, edit, F])
  const score = sheetScore(goals, phase, cap)
  const answersView = edit ? pot : d.potential[phase].answers
  const potWeight = answersView.reduce((s, x) => s + (Number(x.weight) || 0), 0)
  const potSelf = potentialRating(answersView, 'self')
  const potMgr = mode === 'mgr' ? potentialRating(answersView.map(x => ({ ...x, mgr_rating: decide ? mgrR[x.slot] : x.mgr_rating })), 'mgr') : null
  const qMap = Object.fromEntries(meta.questions.map(q => [q.id, q]))
  const evidenceBySlot = Object.fromEntries(d.potential[phase].answers.map(x => [x.slot, x.evidence]))
  const allKras = goals.flatMap(g => g.kras)
  const nActual = allKras.filter(k => k[`${F}_actual`] !== null && k[`${F}_actual`] !== undefined).length
  const nQ = pot.filter(x => x.question_id != null).length
  const nA = pot.filter(x => (x.answer || '').trim().length >= 20).length
  const nR = pot.filter(x => x.self_rating).length
  const checklist = [
    { label: 'KPI actuals entered', ok: nActual === allKras.length, detail: `${nActual} of ${allKras.length}` },
    { label: '5 different questions chosen', ok: nQ === 5 && new Set(pot.map(x => x.question_id).filter(Boolean)).size === 5, detail: `${nQ} of 5` },
    { label: 'Each answer has an example (20+ characters)', ok: nA === 5, detail: `${nA} of 5` },
    { label: 'Self rating on every answer', ok: nR === 5, detail: `${nR} of 5` },
    { label: 'Question weights add up to 100%', ok: Math.abs(pot.reduce((t, x) => t + (Number(x.weight) || 0), 0) - 100) < 0.001, detail: `${pot.reduce((t, x) => t + (Number(x.weight) || 0), 0)}%` },
  ]
  const ready = checklist.every(i => i.ok)
  const slotDone = x => x.question_id != null && (x.answer || '').trim().length >= 20 && x.self_rating

  // ---------- persistence
  const body = () => ({
    actuals: Object.entries(latest.current.actuals).map(([id, v]) => ({ kra_id: Number(id), value: v === '' || v === null ? null : Number(v) })),
    potential: latest.current.pot,
  })
  async function save() {
    clearTimeout(timer.current)
    setSaving('saving')
    try {
      const nd = await api(`/sheets/${d.employee.id}/review/${phase}`, { method: 'PUT', body: body() })
      setSaving('saved')
      onChange(nd, false)
      return true
    } catch (e) { setSaving('dirty'); toast(e.message, true); return false }
  }
  const schedule = () => { setSaving('dirty'); clearTimeout(timer.current); timer.current = setTimeout(save, 900) }
  const setA = (id, v) => { setActuals(a => ({ ...a, [id]: v })); schedule() }
  const setP = (slot, patch) => { setPot(p => p.map(x => (x.slot === slot ? { ...x, ...patch } : x))); schedule() }

  async function submit() {
    if (!(await save())) return
    try {
      const nd = await api(`/sheets/${d.employee.id}/review/${phase}/submit`, { method: 'POST' })
      setErrors([])
      const name = phase === 'h1' ? 'Half-year review' : 'Annual review'
      result({ ok: true, title: `${name} submitted`, message: `Sent to ${d.approver.name} with a score of ${nd.scores[phase]?.value ?? '—'}%.`,
        next: `${d.approver.name} gets an inbox message, checks your actuals and potential answers, then approves or asks for a discussion.` })
      onChange(nd, true)
    } catch (e) {
      setErrors(e.errors?.length ? e.errors : [e.message])
      failure(result, 'Your review was not submitted', e)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  async function onFiles(slot, files) {
    if (!(await save())) return
    let nd = null
    for (const f of files) {
      try { nd = await uploadFile(d.employee.id, phase, slot, f) } catch (e) { toast(`${f.name}: ${e.message}`, true) }
    }
    if (nd) { onChange(nd, false); toast(`${files.length} file(s) attached.`) }
  }
  async function removeFile(id) {
    try { onChange(await api(`/evidence/${id}`, { method: 'DELETE' }), false) } catch (e) { toast(e.message, true) }
  }

  async function act(action) {
    if (action === 'discuss' && !comment.trim()) { toast('Add a comment so the employee knows what to discuss.', true); return }
    try {
      const nd = await api(`/sheets/${d.employee.id}/decide/${phase}`, {
        method: 'POST', body: { action, comment, mgr_ratings: Object.entries(mgrR).map(([slot, rating]) => ({ slot: Number(slot), rating })) },
      })
      const name = phase === 'h1' ? 'Half-year review' : 'Annual review'
      result(action === 'approve'
        ? { ok: true, title: `${name} approved`, message: `${d.employee.name}’s ${name.toLowerCase()} is approved with a manager-agreed potential of ${nd.potential[phase]?.mgr_rating ?? '—'} of 5.`, next: `${d.employee.name} gets an inbox message. The result now counts in team, organisation and talent views.` }
        : { ok: true, title: 'Sent back for discussion', message: `${d.employee.name}’s ${name.toLowerCase()} is open for editing again.`, next: `${d.employee.name} sees your comment, updates the review and resubmits it to you.` })
      onChange(nd, true)
    } catch (e) { failure(result, 'Your decision was not saved', e) }
  }

  // ---------- owner cross-check (manager mode)
  function ownerCheck(k) {
    const ref = k.owner_ref
    if (!ref) return null
    const refA = ref[`${F}_actual`], refT = ref[`${F}_target`], mine = k[`${F}_actual`], myT = k[`${F}_target`]
    const sameTarget = refT != null && myT != null && Math.abs(refT - myT) < 1e-9
    const differs = sameTarget && refA != null && mine != null && Math.abs(refA - mine) > Math.max(1e-9, Math.abs(refA) * 0.005)
    return { refA, owner: ref.owner, sameTarget, differs }
  }

  const cols = an ? 8 : 5
  return (
    <>
      {edit && <ErrorList errors={errors} />}
      <div className="panel mb-4">
        <h3 className="font-bold">KPI actuals</h3>
        <p className="mb-2 text-[12.5px] text-muted">
          Achievement = actual ÷ target for higher-is-better KPIs and target ÷ actual for lower-is-better KPIs, capped at {cap * 100}%.
          Cumulative KPIs use the period total; as-on-date KPIs use the closing figure.{an && ' Half-year columns are locked and kept for reference.'}
        </p>
        <div className="overflow-x-auto">
          <table className="data">
            <thead><tr>
              <th>KRA</th><th>KPI</th><th className="n">KPI wt</th>
              {an && <><th className="n">H1 target</th><th className="n">H1 actual</th><th className="n">H1 ach.</th></>}
              <th className="n">{an ? 'FY' : 'H1'} target</th><th className="n">{an ? 'FY' : 'H1'} actual</th>
              {mode === 'mgr' && <th className="n">KPI owner reported</th>}
              <th className="n">Achievement</th><th className="n">Weighted pts</th>
            </tr></thead>
            <tbody>
              {goals.map(g => {
                const ga = goalAch(g, phase, cap), gh1 = goalAch(g, 'h1', cap)
                return (
                  <Fragment key={g.id}>
                    <tr className="goalrow">
                      <td colSpan={2}>{g.title}</td><td className="n">{g.weight}%</td>
                      {an && <><td colSpan={2} /><td className="n">{gh1 == null ? '—' : `${roundHalfUp(gh1)}%`}</td></>}
                      <td /><td />{mode === 'mgr' && <td />}
                      <td className="n">{ga == null ? '—' : `${roundHalfUp(ga)}%`}</td><td />
                    </tr>
                    {g.kras.map(k => {
                      const a = achievement(k[`${F}_actual`], k[`${F}_target`], k.kpi?.direction, cap)
                      const chk = mode === 'mgr' ? ownerCheck(k) : null
                      return (
                        <tr key={k.id}>
                          <td>{k.text}</td>
                          <td>{k.kpi?.code} {k.kpi?.name}<div className="text-[12px] text-muted">{k.kpi?.unit}, {k.kpi?.type}, {k.kpi?.direction === 'Higher' ? 'higher' : 'lower'} is better</div></td>
                          <td className="n">{fmt(k.weight, 1)}%</td>
                          {an && <><td className="n bg-sunk text-muted">{fmt(k.h1_target)}</td><td className="n bg-sunk text-muted">{fmt(k.h1_actual)}</td><td className="n bg-sunk text-muted">{pct(k.h1_ach)}</td></>}
                          <td className="n">{fmt(k[`${F}_target`])}</td>
                          <td className="n">
                            {edit ? <input type="number" step="any" className="field num min-w-[90px] text-right" aria-label={`Actual for ${k.kpi?.name}`}
                              value={actuals[k.id] ?? ''} onChange={e => setA(k.id, e.target.value)} /> : fmt(k[`${F}_actual`])}
                          </td>
                          {mode === 'mgr' && (
                            <td className="n">
                              {chk ? (
                                <span title={`${chk.owner}'s ${an ? 'FY' : 'H1'} actual${chk.sameTarget ? ' (same target)' : ' (different target, for reference)'}`}
                                  className={chk.differs ? 'inline-flex items-center gap-1 font-bold text-amber' : 'text-muted'}>
                                  {chk.differs && <AlertTriangle size={13} aria-label="Differs from owner" />}{fmt(chk.refA)}
                                  <span className="block text-[11px] font-normal">{chk.owner.split(' ').slice(-1)[0]}{chk.differs ? ' · differs' : ''}</span>
                                </span>
                              ) : <span className="text-muted">Own KPI</span>}
                            </td>
                          )}
                          <td className="n font-bold" style={{ color: a == null ? undefined : bandColor(a * 100) }}>{pct(a)}</td>
                          <td className="n">{a == null ? '—' : fmt(kraWeight(g.weight, k.share) * a, 1)}</td>
                        </tr>
                      )
                    })}
                  </Fragment>
                )
              })}
              <tr className="tot">
                <td colSpan={cols + (mode === 'mgr' ? 1 : 0)}>Weighted achievement (whole number)</td>
                <td className="n text-[1.1rem]">{score ? `${score.value}%` : '—'}</td>
                <td className="n">{score ? fmt(score.raw, 1) : '—'}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {score && (
          <p className="mt-2 text-sm">
            {score.complete
              ? <>Band <strong>{bandFor(score.value).label}</strong>, performance rating <strong>{ratingFor(score.value)} of 5</strong>.</>
              : <>Partly filled. {score.value}% from the KPIs entered so far.</>}
          </p>
        )}
      </div>

      <div className="panel mb-4">
        <h3 className="font-bold">Potential questionnaire</h3>
        <p className="mb-3 text-[12.5px] text-muted">Pick 5 of the 10 questions. Answer with an example and a testimonial, attach evidence, rate yourself 1–5 and set weights that add up to 100%. The weighted rating is rounded to a whole number.</p>
        {!edit && d.potential[phase].answers.length === 0 ? <p className="text-[13px] text-muted">Not filled yet.</p> : answersView.map(x => {
          const used = answersView.filter(y => y.slot !== x.slot).map(y => y.question_id)
          const ev = evidenceBySlot[x.slot] || []
          return (
            <div key={x.slot} className={`mb-3 rounded-xl border p-3 ${edit && slotDone(x) ? 'border-b5' : 'border-line'}`}>
              <div className="mb-1 flex items-center">
                <span className="label !mb-0">Question {x.slot} of 5</span>
                {edit && slotDone(x) && <span className="ml-auto inline-flex items-center gap-1 text-[12px] font-bold text-b5"><CheckCircle2 size={14} /> Complete</span>}
              </div>
              {edit ? (
                <select className="field" value={x.question_id ?? ''} onChange={e => setP(x.slot, { question_id: e.target.value === '' ? null : Number(e.target.value) })}>
                  <option value="">Choose a question…</option>
                  {meta.questions.map(q => <option key={q.id} value={q.id} disabled={used.includes(q.id)}>{q.text}</option>)}
                </select>
              ) : <strong>{x.question || qMap[x.question_id]?.text || '—'}</strong>}
              <div className="mt-2">
                {edit ? <textarea className="field min-h-[84px]" placeholder="Give a specific example, the result, and a testimonial (who said what)."
                  value={x.answer} onChange={e => setP(x.slot, { answer: e.target.value })} />
                  : <p className="whitespace-pre-wrap text-sm">{x.answer || '—'}</p>}
                {edit && (
                  <div className={`text-right text-[11.5px] ${(x.answer || '').trim().length >= 20 ? 'text-muted' : 'text-amber'}`}>
                    {(x.answer || '').trim().length} characters{(x.answer || '').trim().length < 20 && ' · at least 20 needed'}
                  </div>
                )}
              </div>
              {ev.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ev.map(f => (
                    <span key={f.id} className="inline-flex items-center gap-1 rounded border border-line bg-sunk px-1.5 py-0.5 text-[12px]">
                      <Paperclip size={12} />
                      {f.downloadable ? <button className="cursor-pointer underline" onClick={() => download(`/evidence/${f.id}`, f.filename).catch(e => toast(e.message, true))}>{f.filename}</button> : f.filename}
                      {edit && <button className="cursor-pointer text-muted hover:text-red" aria-label={`Remove ${f.filename}`} onClick={() => removeFile(f.id)}><X size={12} /></button>}
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-2 grid grid-cols-2 gap-2.5 md:grid-cols-[1fr_auto_100px_auto] md:items-start">
                <div>{edit && <><label className="label">Attach evidence</label>
                  <input type="file" multiple className="text-[13px]" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
                    onChange={e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) onFiles(x.slot, fs) }} /></>}</div>
                <div><span className="label">Self rating</span>{edit ? <RatingPills label={`Self rating ${x.slot}`} value={x.self_rating} onChange={v => setP(x.slot, { self_rating: v })} /> : <strong>{x.self_rating ?? '—'}</strong>}</div>
                <div><label className="label">Weight %</label>{edit ? <input type="number" min="0" max="100" className="field num text-right" value={x.weight} onChange={e => setP(x.slot, { weight: e.target.value === '' ? 0 : Number(e.target.value) })} /> : <strong>{x.weight}%</strong>}</div>
                {mode === 'mgr' && <div><span className="label">Manager rating</span>{decide ? <RatingPills tone="blue" label={`Manager rating ${x.slot}`} value={mgrR[x.slot]} onChange={v => setMgrR(m => ({ ...m, [x.slot]: v }))} /> : <strong>{x.mgr_rating ?? '—'}</strong>}</div>}
              </div>
            </div>
          )
        })}
        {(edit || d.potential[phase].answers.length > 0) && (
          <div className="flex flex-wrap gap-3 text-sm">
            <span>Weights <strong style={{ color: potWeight === 100 ? 'var(--b5)' : 'var(--red)' }}>{potWeight}%</strong></span>
            <span className="ml-auto">Weighted self rating <strong>{potSelf == null ? '—' : `${potSelf} of 5`}</strong>
              {mode === 'mgr' && <> · Manager-agreed rating <strong>{potMgr == null ? '—' : `${potMgr} of 5`}</strong></>}</span>
          </div>
        )}
      </div>

      {edit && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-lg">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-bold uppercase tracking-wide text-muted">Live score</span>
            <span className="num rounded-md px-2 py-0.5 text-[15px] font-extrabold" style={{ background: score ? `color-mix(in srgb, ${bandColor(score.value)} 18%, var(--surface))` : 'var(--sunk)' }}>{score ? `${score.value}%` : '—'}</span>
            {score?.complete && <span className="text-[13px] text-muted">rating {ratingFor(score.value)}</span>}
          </div>
          <span className="text-[13px] text-muted">{checklist.filter(i => i.ok).length} of {checklist.length} checks done</span>
          <span className="text-[12.5px] text-muted">{saving === 'saving' ? 'Saving…' : saving === 'dirty' ? 'Unsaved changes' : 'All changes saved'}</span>
          <div className="ml-auto flex gap-2">
            <button className="btn" onClick={() => save().then(ok => ok && toast('Draft saved.'))}>Save draft</button>
            <button className="btn-primary" onClick={() => setConfirmOpen(true)}><Send size={15} /> Submit to {d.approver?.name}</button>
          </div>
        </div>
      )}
      <Modal open={confirmOpen} title={ready ? `Submit to ${d.approver?.name}?` : 'A few things are missing'} onClose={() => setConfirmOpen(false)} footer={<>
        <button className="btn" onClick={() => setConfirmOpen(false)}>{ready ? 'Cancel' : 'Back to the form'}</button>
        {ready && <button className="btn-primary" onClick={() => { setConfirmOpen(false); submit() }}><Send size={15} /> Submit</button>}
      </>}>
        {ready && (
          <div className="mb-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-sunk p-3"><div className="text-[12px] text-muted">Weighted achievement</div><div className="num text-xl font-extrabold">{score ? `${score.value}%` : '—'}</div><div className="text-[12px] text-muted">rating {ratingFor(score?.value) ?? '—'} of 5</div></div>
            <div className="rounded-lg bg-sunk p-3"><div className="text-[12px] text-muted">Potential (self)</div><div className="num text-xl font-extrabold">{potSelf ?? '—'} of 5</div><div className="text-[12px] text-muted">{d.approver?.name} can adjust this</div></div>
          </div>
        )}
        <Checklist items={checklist} title={ready ? 'Everything is complete' : 'Complete these before submitting'} />
        {ready && <p className="mt-3 text-[13px] text-muted">You can’t edit after submitting unless {d.approver?.name} requests a discussion.</p>}
      </Modal>
      {mode === 'mgr' && <DecisionBar d={d} phase={phase} decide={decide} comment={comment} setComment={setComment} act={act} />}
    </>
  )
}

export function DecisionBar({ d, phase, decide, comment, setComment, act }) {
  if (!decide) {
    return <div className="panel text-[13px] text-muted">Status: <strong>{d.status[phase]}</strong>. Actions appear here when {d.employee.name.replace(/^Dr\.\s*/, '').split(' ')[0]} submits for approval.</div>
  }
  return (
    <div className="panel">
      <h3 className="font-bold">Your decision</h3>
      {phase !== 'goal' && <p className="text-[12.5px] text-muted">You can adjust the manager rating on each potential answer above before approving. Check any actual flagged as differing from the KPI owner.</p>}
      <label className="label mt-2" htmlFor="mc">Comment (required to request a discussion)</label>
      <textarea id="mc" className="field min-h-[84px]" value={comment} onChange={e => setComment(e.target.value)} placeholder="What should change, or a note for the record" />
      <div className="mt-2.5 flex gap-2">
        <button className="btn-warn" onClick={() => act('discuss')}>Request discussion</button>
        <button className="btn-primary ml-auto" onClick={() => act('approve')}>Approve</button>
      </div>
    </div>
  )
}

export { BANDS }
