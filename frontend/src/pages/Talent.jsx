import { Fragment, useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { api, download } from '../api'
import { useApp } from '../components/Layout'
import { BandKey, Loading, Modal, Pill, useToast } from '../components/ui'
import { fmt, initials, roundHalfUp } from '../scoring'

const zone = (p, q) => { const s = p + q; return s >= 9 ? 'var(--b5)' : s >= 7 ? 'var(--b4)' : s >= 6 ? 'var(--b3)' : s >= 4 ? 'var(--b2)' : 'var(--b1)' }
const lakh = v => (v == null ? '—' : fmt(v))
const pc = v => (v == null ? '—' : `${roundHalfUp(v * 100)}%`)

export default function Talent() {
  const { meta } = useApp()
  const toast = useToast()
  const [dept, setDept] = useState('')
  const [t, setT] = useState(null)
  const [who, setWho] = useState(null)
  useEffect(() => { api(`/talent${dept ? `?dept=${dept}` : ''}`).then(setT) }, [dept])
  if (!t) return <Loading />

  const rowsById = Object.fromEntries(t.rows.map(r => [r.id, r]))
  const sel = who ? rowsById[who] : null

  return (
    <>
      <div className="panel mb-4">
        <div className="flex flex-wrap items-start gap-3">
          <div>
            <h1 className="text-[1.75rem] font-extrabold tracking-tight">Talent grid &amp; rewards</h1>
            <p className="max-w-[70ch] text-muted">Visible only to the CEO and CHRO. Performance = annual achievement rating. Potential = manager-agreed weighted questionnaire rating.</p>
          </div>
          <div className="ml-auto flex items-end gap-2">
            <div><label className="label" htmlFor="td">Department</label>
              <select id="td" className="field" value={dept} onChange={e => setDept(e.target.value)}>
                <option value="">All departments</option>
                {meta.departments.map(d => <option key={d.code} value={d.code}>{d.name}</option>)}
              </select></div>
            <button className="btn" onClick={() => download('/export/scorecard', 'scorecard.xlsx').catch(e => toast(e.message, true))}><Download size={15} /> Excel</button>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile v={t.totals.placed} l="People placed on the grid" />
          <Tile v={t.totals.avg_increment_pct == null ? '—' : `${fmt(t.totals.avg_increment_pct * 100, 1)}%`} l="Weighted average increment" />
          <Tile v={`₹${fmt(t.totals.increment, 1)} L`} l="Increment cost" />
          <Tile v={`₹${fmt(t.totals.bonus, 1)} L`} l="Bonus payout" />
        </div>
      </div>

      <div className="panel mb-4">
        <h2 className="text-lg font-bold">Performance × potential grid</h2>
        <div className="overflow-x-auto">
          <div className="grid min-w-[640px] grid-cols-[34px_repeat(5,minmax(110px,1fr))] gap-1">
            <div />
            {[1, 2, 3, 4, 5].map(p => <div key={p} className="text-center text-[12px] font-bold text-muted">Perf {p}</div>)}
            {[5, 4, 3, 2, 1].map(q => (
              <Fragment key={q}>
                <div className="flex items-center justify-center text-[12px] font-bold text-muted [writing-mode:vertical-rl] rotate-180">Pot {q}</div>
                {[1, 2, 3, 4, 5].map(p => {
                  const c = t.cells.find(x => x.perf === p && x.pot === q)
                  return (
                    <div key={`${p}-${q}`} className="min-h-[92px] rounded-md border border-line p-1.5"
                      style={{ background: `color-mix(in srgb, ${zone(p, q)} ${10 + c.people.length * 6}%, var(--surface))` }}>
                      <div className="text-[12px] font-extrabold leading-tight">{c.name}</div>
                      <div className="text-[11px] text-muted">{p}-{q} · {c.people.length} · inc {roundHalfUp(c.increment * 100)}%</div>
                      {c.people.map(x => (
                        <button key={x.id} onClick={() => setWho(x.id)} title={`${x.name}, ${x.designation}`}
                          className="mr-0.5 mt-0.5 inline-block cursor-pointer rounded-full border border-ink bg-surface px-1.5 text-[11px] font-bold hover:bg-ink hover:text-paper">
                          {initials(x.name)}
                        </button>
                      ))}
                    </div>
                  )
                })}
              </Fragment>
            ))}
          </div>
        </div>
        <p className="mt-2 text-[12.5px] text-muted">Read each box as performance-potential (5-4 = performance 5, potential 4). Select an initial for details.</p>
      </div>

      <div className="panel mb-4">
        <h2 className="text-lg font-bold">Increment and bonus by employee</h2>
        <p className="mb-2 text-[12.5px] text-muted">Increment % comes from the grid box. Bonus = CTC × target bonus % for the level × annual achievement (capped at {t.rules.cap * 100}%); no bonus below {t.rules.bonus_min}% achievement. Amounts in ₹ lakh.</p>
        <div className="overflow-x-auto"><table className="data">
          <thead><tr>
            <th>Employee</th><th>Dept</th><th>Level</th><th className="n">CTC</th><th className="n">FY ach.</th><th className="n">Perf</th><th className="n">Pot</th>
            <th>Grid box</th><th className="n">Inc %</th><th className="n">Inc amt</th><th className="n">New CTC</th><th className="n">Target bonus</th><th className="n">Bonus</th><th>Annual status</th>
          </tr></thead>
          <tbody>
            {t.rows.map(r => (
              <tr key={r.id}>
                <td><button className="cursor-pointer text-left font-bold hover:underline" onClick={() => setWho(r.id)}>{r.name}</button><div className="text-[12px] text-muted">{r.designation}</div></td>
                <td>{r.dept_code}</td><td>{r.level_code}</td><td className="n">{lakh(r.ctc)}</td>
                <td className="n">{r.score == null ? '—' : `${r.score}%`}</td><td className="n">{r.perf ?? '—'}</td><td className="n">{r.pot ?? '—'}</td>
                <td>{r.placed ? r.box : <span className="text-muted">Pending</span>}</td>
                <td className="n">{r.placed ? pc(r.increment_pct) : '—'}</td><td className="n">{r.placed ? lakh(r.increment_amt) : '—'}</td>
                <td className="n">{r.placed ? lakh(r.new_ctc) : '—'}</td><td className="n">{r.placed ? pc(r.target_bonus) : '—'}</td>
                <td className="n">{r.placed ? lakh(r.bonus) : '—'}</td><td><Pill status={r.annual_status} /></td>
              </tr>
            ))}
            <tr className="tot">
              <td colSpan={3}>Total (placed)</td><td className="n">{lakh(t.totals.ctc)}</td><td colSpan={5} />
              <td className="n">{lakh(t.totals.increment)}</td><td className="n">{lakh(t.totals.new_ctc)}</td><td /><td className="n">{lakh(t.totals.bonus)}</td><td />
            </tr>
          </tbody>
        </table></div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel">
          <h2 className="mb-2 text-lg font-bold">Increment matrix</h2>
          <div className="overflow-x-auto"><table className="data">
            <thead><tr><th>Perf \ Pot</th>{[1, 2, 3, 4, 5].map(q => <th key={q} className="n">{q}</th>)}</tr></thead>
            <tbody>{[5, 4, 3, 2, 1].map(p => (
              <tr key={p}><th className="!text-ink">{p}</th>{[1, 2, 3, 4, 5].map(q => <td key={q} className="n">{pc(t.cells.find(c => c.perf === p && c.pot === q).increment)}</td>)}</tr>
            ))}</tbody>
          </table></div>
        </div>
        <div className="panel">
          <h2 className="mb-2 text-lg font-bold">Rating and bonus rules</h2>
          <BandKey />
          <h3 className="mb-1 mt-3 font-bold">Target bonus by level</h3>
          <table className="data"><tbody>{t.levels.map(l => <tr key={l.code}><td>{l.code} {l.name}</td><td className="n">{pc(l.target_bonus)} of CTC</td></tr>)}</tbody></table>
        </div>
      </div>

      <Modal open={!!sel} title={sel?.name} onClose={() => setWho(null)}>
        {sel && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            <dt className="text-muted">Role</dt><dd>{sel.designation}</dd>
            <dt className="text-muted">Level · CTC</dt><dd>{sel.level} · ₹{lakh(sel.ctc)} L</dd>
            <dt className="text-muted">Annual achievement</dt><dd className="font-bold">{sel.score == null ? '—' : `${sel.score}%`} (rating {sel.perf ?? '—'})</dd>
            <dt className="text-muted">Potential</dt><dd className="font-bold">{sel.pot ?? '—'} of 5</dd>
            <dt className="text-muted">Grid box</dt><dd>{sel.box ?? 'Not placed'}</dd>
            <dt className="text-muted">Increment</dt><dd>{sel.placed ? `${pc(sel.increment_pct)} · ₹${lakh(sel.increment_amt)} L` : '—'}</dd>
            <dt className="text-muted">Bonus</dt><dd>{sel.placed ? `₹${lakh(sel.bonus)} L` : '—'}</dd>
          </dl>
        )}
      </Modal>
    </>
  )
}

function Tile({ v, l }) {
  return <div className="tile"><div className="num text-[1.9rem] font-extrabold tracking-tight">{v}</div><div className="text-[13px] text-muted">{l}</div></div>
}
