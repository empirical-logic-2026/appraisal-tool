import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Upload } from 'lucide-react'
import { ApiError, api, getToken } from '../api'
import { useAuth } from '../auth'
import { useApp } from '../components/Layout'
import { Banner, Loading, Modal, failure, fmtDate, useResult, useToast } from '../components/ui'

const toPct = v => Math.round(v * 10000) / 100   // 0.125 → 12.5
const fromPct = v => (v === '' || v === null ? 0 : Number(v) / 100)

function toForm(s) {
  return {
    cap: toPct(s.rules.cap), bonus_min: s.rules.bonus_min,
    levels: s.levels.map(l => ({ ...l, pct: toPct(l.target_bonus) })),
    grid: s.grid.map(g => ({ ...g, pct: toPct(g.increment) })),
    questions: s.questions.map(q => ({ ...q })),
  }
}

export default function Setup() {
  const { logout } = useAuth()
  const { refreshMeta } = useApp()
  const nav = useNavigate()
  const toast = useToast()
  const result = useResult()
  const [s, setS] = useState(null)
  const [f, setF] = useState(null)
  const [hist, setHist] = useState([])
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState(null)

  const load = useCallback(async () => {
    const [st, h] = await Promise.all([api('/settings'), api('/settings/history')])
    setS(st); setF(toForm(st)); setHist(h)
  }, [])
  useEffect(() => { load() }, [load])

  const dirty = useMemo(() => s && f && JSON.stringify(toForm(s)) !== JSON.stringify(f), [s, f])
  if (!s || !f) return <Loading />
  const edit = s.can_edit
  const set = patch => setF(x => ({ ...x, ...patch }))

  async function save() {
    setBusy(true)
    try {
      const out = await api('/settings', {
        method: 'PUT', body: {
          cap: fromPct(f.cap), bonus_min: Number(f.bonus_min),
          levels: f.levels.map(l => ({ code: l.code, target_bonus: fromPct(l.pct) })),
          grid: f.grid.map(g => ({ perf: g.perf, pot: g.pot, name: g.name, increment: fromPct(g.pct) })),
          questions: f.questions.map(q => ({ id: q.id, text: q.text })),
        },
      })
      result({ ok: true, title: 'Rules saved', message: out.message, next: 'Every score, grid placement, increment and bonus now uses the new rules. The change is in the history below.' })
      setS(out); setF(toForm(out))
      setHist(await api('/settings/history'))
      refreshMeta()
    } catch (e) { failure(result, 'Rules were not saved', e) } finally { setBusy(false) }
  }

  async function importWorkbook() {
    setBusy(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/settings/import', { method: 'POST', headers: { Authorization: `Bearer ${getToken()}` }, body: fd })
      const data = await res.json()
      if (!res.ok) throw new ApiError(res.status, data.detail)
      result({ ok: true, title: 'Workbook loaded', message: data.message, next: 'You’ll be signed out in a moment. Sign in again to see the new data.' })
      setFile(null)
      setTimeout(() => { logout(); nav('/login') }, 2500)
    } catch (e) { failure(result, 'Workbook was not loaded', e); setFile(null) } finally { setBusy(false) }
  }

  const cell = (perf, pot) => f.grid.findIndex(g => g.perf === perf && g.pot === pot)
  const setGrid = (i, patch) => set({ grid: f.grid.map((g, j) => (j === i ? { ...g, ...patch } : g)) })

  return (
    <>
      <div className="panel mb-4">
        <h1 className="text-[1.75rem] font-extrabold tracking-tight">Rules &amp; setup</h1>
        <p className="max-w-[80ch] text-muted">The rules every score, rating, increment and bonus is calculated from. The client’s model lists the target bonus %, the increment % per box, the bonus threshold and the box names as assumptions to confirm. Change them here and every view recalculates immediately.</p>
      </div>
      {!edit && <Banner tone="note" title="View only">Only the CHRO can change these rules. Ask them if something needs to change.</Banner>}

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <div className="panel">
          <h2 className="mb-2 text-lg font-bold">Achievement and bonus</h2>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="cap">Achievement cap per KPI (%)</label>
              <input id="cap" type="number" min="100" max="200" className="field num text-right" disabled={!edit} value={f.cap} onChange={e => set({ cap: e.target.value })} /></div>
            <div><label className="label" htmlFor="bm">No bonus below score (%)</label>
              <input id="bm" type="number" min="0" max="100" className="field num text-right" disabled={!edit} value={f.bonus_min} onChange={e => set({ bonus_min: e.target.value })} /></div>
          </div>
          <h3 className="mb-1 mt-4 font-bold">Performance rating bands</h3>
          <table className="data"><tbody>
            {s.rules.bands.map((b, i) => <tr key={i}><td>{b[1]} achievement</td><td className="n">Rating {b[2]}</td></tr>)}
          </tbody></table>
          <p className="mt-1.5 text-[12.5px] text-muted">Up to {s.rules.max_goals} goals per person, up to {s.rules.max_kras} KRAs per goal.</p>
        </div>
        <div className="panel">
          <h2 className="mb-2 text-lg font-bold">Target bonus by level</h2>
          <table className="data"><tbody>
            {f.levels.map((l, i) => (
              <tr key={l.code}>
                <td>{l.code} {l.name}</td>
                <td className="n w-36">
                  <div className="flex items-center gap-1.5">
                    <input type="number" min="0" max="100" step="0.5" aria-label={`${l.name} target bonus`} className="field num text-right" disabled={!edit}
                      value={l.pct} onChange={e => set({ levels: f.levels.map((x, j) => (j === i ? { ...x, pct: e.target.value } : x)) })} />
                    <span className="text-muted">%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody></table>
        </div>
      </div>

      <div className="panel mb-4">
        <h2 className="text-lg font-bold">Performance × potential grid</h2>
        <p className="mb-2 text-[12.5px] text-muted">Box name and increment % for each combination. Rows are potential (5 at the top), columns are performance.</p>
        <div className="overflow-x-auto">
          <div className="grid min-w-[760px] grid-cols-[34px_repeat(5,minmax(130px,1fr))] gap-1.5">
            <div />
            {[1, 2, 3, 4, 5].map(p => <div key={p} className="text-center text-[12px] font-bold text-muted">Perf {p}</div>)}
            {[5, 4, 3, 2, 1].flatMap(q => [
              <div key={`l${q}`} className="flex rotate-180 items-center justify-center text-[12px] font-bold text-muted [writing-mode:vertical-rl]">Pot {q}</div>,
              ...[1, 2, 3, 4, 5].map(p => {
                const i = cell(p, q), g = f.grid[i]
                return (
                  <div key={`${p}-${q}`} className="rounded-md border border-line bg-sunk p-1.5">
                    <input className="field !px-1.5 !py-1 text-[12.5px] font-bold" aria-label={`Name of box ${p}-${q}`} disabled={!edit} value={g.name} onChange={e => setGrid(i, { name: e.target.value })} />
                    <div className="mt-1 flex items-center gap-1 text-[12px] text-muted">
                      {p}-{q} · inc
                      <input type="number" min="0" max="100" step="0.5" className="field num !w-16 !px-1.5 !py-0.5 text-right" aria-label={`Increment for box ${p}-${q}`}
                        disabled={!edit} value={g.pct} onChange={e => setGrid(i, { pct: e.target.value })} />%
                    </div>
                  </div>
                )
              }),
            ])}
          </div>
        </div>
      </div>

      <div className="panel mb-4">
        <h2 className="mb-2 text-lg font-bold">Potential question bank</h2>
        <p className="mb-2 text-[12.5px] text-muted">Employees pick 5 of these each cycle. Rewording a question keeps answers already given against it.</p>
        {f.questions.map((q, i) => (
          <div key={q.id} className="mb-1.5 flex items-center gap-2">
            <span className="num w-6 text-right text-[13px] font-bold text-muted">{q.number}</span>
            <input className="field" aria-label={`Question ${q.number}`} disabled={!edit} value={q.text}
              onChange={e => set({ questions: f.questions.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
          </div>
        ))}
      </div>

      {s.demo_mode && edit && (
        <div className="panel mb-4">
          <h2 className="text-lg font-bold">Load a hospital from Excel</h2>
          <p className="mb-3 text-[13px] text-muted">Upload a workbook in the same layout as <strong>Sunrise_PMS_Model.xlsx</strong>: employee master, levels, AOP KPI library, goal sheet, potential, question bank, grid and rating rules. The file is checked first, and replaces all current data only if it loads cleanly.</p>
          <label className="btn cursor-pointer">
            <Upload size={15} /> Choose workbook…
            <input type="file" accept=".xlsx" className="sr-only" onChange={e => { const x = e.target.files[0]; e.target.value = ''; if (x) setFile(x) }} />
          </label>
        </div>
      )}

      <div className="panel">
        <h2 className="mb-2 text-lg font-bold">Change history</h2>
        {hist.length === 0 ? <p className="text-[13px] text-muted">No changes recorded yet.</p> : (
          <div className="overflow-x-auto"><table className="data">
            <thead><tr><th>When</th><th>Who</th><th>What</th><th>Detail</th></tr></thead>
            <tbody>{hist.map((h, i) => (
              <tr key={i}><td className="whitespace-nowrap">{fmtDate(h.at)}</td><td>{h.by}</td><td>{h.action.replaceAll('_', ' ').toLowerCase()}</td><td className="text-[13px]">{h.detail}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </div>

      {edit && dirty && (
        <div className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-accent bg-surface px-4 py-3 shadow-lg">
          <span className="text-sm font-semibold">Unsaved rule changes</span>
          <div className="ml-auto flex gap-2">
            <button className="btn" disabled={busy} onClick={() => setF(toForm(s))}>Discard</button>
            <button className="btn-primary" disabled={busy} onClick={save}>Save rules</button>
          </div>
        </div>
      )}

      <Modal open={!!file} title="Replace all data with this workbook?" onClose={() => setFile(null)} footer={<>
        <button className="btn" onClick={() => setFile(null)}>Cancel</button>
        <button className="btn-primary" disabled={busy} onClick={importWorkbook}>{busy ? 'Loading…' : 'Load workbook'}</button>
      </>}>
        <p><strong>{file?.name}</strong> will replace every employee, goal, review, message and rule. Everyone, including you, will need to sign in again.</p>
      </Modal>
    </>
  )
}
