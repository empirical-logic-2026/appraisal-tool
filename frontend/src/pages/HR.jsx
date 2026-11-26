import { useCallback, useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { api, download, setToken } from '../api'
import { useApp } from '../components/Layout'
import { Loading, Modal, Pill, failure, fmtDate, useResult, useToast } from '../components/ui'
import { firstName } from '../scoring'

export default function HR() {
  const { refreshMeta, refreshCounts } = useApp()
  const toast = useToast()
  const result = useResult()
  const [o, setO] = useState(null)
  const [confirm, setConfirm] = useState(null) // {title, body, run}
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => api('/hr/overview').then(setO), [])
  useEffect(() => { load() }, [load])
  if (!o) return <Loading />

  async function run(fn, done = {}) {
    setBusy(true)
    try {
      const r = await fn()
      if (r?.token) setToken(r.token)  // a sample reload renews your own session
      setConfirm(null)
      result({ ok: true, title: done.title || 'Done', message: r.message, next: done.next })
      await Promise.all([load(), refreshMeta(), refreshCounts()])
    } catch (e) { setConfirm(null); failure(result, done.failTitle || 'That didn’t work', e) } finally { setBusy(false) }
  }
  const openPhase = p => setConfirm({
    title: `Open ${p.name.toLowerCase()}?`,
    body: `This opens the ${p.name.toLowerCase()} and sends instructions with a due date to all ${o.rows.length} employees.`,
    run: () => api(`/hr/phases/${p.phase}/open`, { method: 'POST' }),
    done: { title: `${p.name} is open`, failTitle: `${p.name} was not opened`, next: p.phase === 'goal' ? 'Employees set goals and submit them to their reporting manager for approval.' : 'Employees enter actuals and the potential questionnaire, then submit to their reporting manager.' },
  })

  return (
    <>
      <div className="panel mb-4">
        <div className="flex flex-wrap items-start gap-3">
          <div>
            <h1 className="text-[1.75rem] font-extrabold tracking-tight">HR console</h1>
            <p className="text-muted">Open each stage of the {o.cycle} cycle. Opening a stage messages every employee with instructions and a due date.</p>
          </div>
          <button className="btn ml-auto" onClick={() => download('/export/scorecard', 'scorecard.xlsx').catch(e => toast(e.message, true))}><Download size={15} /> Status export (Excel)</button>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {o.phases.map(p => (
            <div key={p.phase} className="tile">
              <h3 className="font-bold">{p.name}</h3>
              <p className="text-[13px] text-muted">{p.on ? `Opened ${fmtDate(p.date)} · due ${fmtDate(p.due)}` : 'Not opened.'}</p>
              <p className="my-1.5 text-sm">{p.on ? `${p.pending} not yet approved.` : ' '}</p>
              {p.on
                ? <button className="btn btn-sm" disabled={busy || !p.pending} onClick={() => run(() => api(`/hr/phases/${p.phase}/remind`, { method: 'POST' }), { title: 'Reminders sent', failTitle: 'Reminders were not sent', next: 'Each person still pending sees the reminder in their inbox.' })}>Send reminder to {p.pending}</button>
                : <button className="btn-primary btn-sm" disabled={busy || !p.can_open} onClick={() => openPhase(p)}>Open and message everyone</button>}
            </div>
          ))}
        </div>
      </div>

      <div className="panel mb-4">
        <h2 className="mb-2 text-lg font-bold">Who’s where</h2>
        <div className="overflow-x-auto"><table className="data">
          <thead><tr><th>ID</th><th>Name</th><th>Dept</th><th>Approver</th><th>Goals</th><th>Half-year</th><th>Annual</th></tr></thead>
          <tbody>{o.rows.map(r => (
            <tr key={r.id}>
              <td>{r.code}</td><td>{r.name}</td><td>{r.dept_code}</td><td>{firstName(r.approver)}</td>
              <td><Pill status={r.status.goal} /></td><td><Pill status={r.status.h1} /></td><td><Pill status={r.status.annual} /></td>
            </tr>
          ))}</tbody>
        </table></div>
      </div>

      {o.demo_mode && (
        <div className="panel">
          <h2 className="text-lg font-bold">Demo data</h2>
          <p className="mb-3 text-[13px] text-muted">Start a blank cycle to walk through the full flow from goal setting, or reload the sample FY 2025-26 data from the client’s Excel model.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-danger" disabled={busy} onClick={() => setConfirm({
              title: 'Start a blank cycle?', body: 'This clears all goals, reviews, history and messages, and closes every stage.',
              run: () => api('/hr/reset', { method: 'POST', body: { mode: 'blank' } }),
              done: { title: 'Blank cycle ready', next: 'Open goal setting to start the cycle.' },
            })}>Start a blank cycle</button>
            <button className="btn" disabled={busy} onClick={() => setConfirm({
              title: 'Reload sample data?', body: 'This replaces everything with the FY 2025-26 sample from Sunrise_PMS_Model.xlsx.',
              run: () => api('/hr/reset', { method: 'POST', body: { mode: 'sample' } }),
              done: { title: 'Sample data reloaded', next: 'All 23 employees from the client’s Excel model are back, mid-way through the annual review.' },
            })}>Reload sample data</button>
          </div>
        </div>
      )}

      <Modal open={!!confirm} title={confirm?.title} onClose={() => setConfirm(null)} footer={<>
        <button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
        <button className="btn-primary" disabled={busy} onClick={() => run(confirm.run, confirm.done)}>Continue</button>
      </>}>
        {confirm?.body}
      </Modal>
    </>
  )
}
