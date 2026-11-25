import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { api, download } from '../api'
import { HBar, Hist, Loading, Seg, Strip, useToast } from '../components/ui'
import { bandColor, fmt, pct, roundHalfUp } from '../scoring'

const STATUSES = ['Not started', 'Draft', 'Pending approval', 'Discussion requested', 'Approved']

export default function Org() {
  const toast = useToast()
  const [ph, setPh] = useState('annual')
  const [o, setO] = useState(null)
  useEffect(() => { api(`/org?phase=${ph}`).then(setO) }, [ph])
  if (!o) return <Loading />

  const markers = o.departments.map(d => ({ label: d.code, v: d[ph] == null ? null : roundHalfUp(d[ph]), title: d.name }))
  if (o.org_avg != null) markers.push({ label: 'Hospital avg', v: roundHalfUp(o.org_avg), alt: true })
  const ratingCounts = o.distribution[ph]
  const name = ph === 'h1' ? 'Half-year review' : 'Annual review'

  return (
    <>
      <div className="panel mb-4">
        <div className="flex flex-wrap items-start gap-3">
          <div>
            <h1 className="text-[1.75rem] font-extrabold tracking-tight">Organisation view</h1>
            <p className="text-muted">{o.entities.join(' and ')}, {o.employees} employees.</p>
          </div>
          <div className="ml-auto flex gap-2">
            <button className="btn" onClick={() => download('/export/scorecard', 'scorecard.xlsx').catch(e => toast(e.message, true))}><Download size={15} /> Scorecard (Excel)</button>
            <Seg label="Review" value={ph} onChange={setPh} options={[['h1', 'Half-year'], ['annual', 'Annual']]} />
          </div>
        </div>
        <div className="my-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile v={o.ceo_score == null ? '—' : `${o.ceo_score}%`} l="Hospital scorecard (CEO goals = AOP)" />
          <Tile v={o.org_avg == null ? '—' : `${roundHalfUp(o.org_avg)}%`} l="Average employee achievement" />
          <Tile v={`${o.assessed}/${o.employees}`} l="Employees with complete actuals" />
          <Tile v={`${o.approved}/${o.employees}`} l={`${name}s approved`} />
        </div>
        <h2 className="text-lg font-bold">Departments against goals</h2>
        <Strip markers={markers} />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <div className="panel">
          <h2 className="text-lg font-bold">Achievement distribution</h2>
          <Hist series={[{ name: 'Half-year', color: 'var(--blue)', vals: o.distribution.h1 }, { name: 'Annual', color: 'var(--accent)', vals: o.distribution.annual }]} />
          <h3 className="mb-1 mt-4 font-bold">Performance rating ({name.toLowerCase()})</h3>
          <div className="overflow-x-auto"><table className="data">
            <thead><tr>{[1, 2, 3, 4, 5].map(r => <th key={r} className="n">Rating {r}</th>)}</tr></thead>
            <tbody><tr>{ratingCounts.map((c, i) => <td key={i} className="n">{c}</td>)}</tr></tbody>
          </table></div>
        </div>
        <div className="panel">
          <h2 className="text-lg font-bold">Department × goal pillar heatmap</h2>
          <p className="mb-2 text-[12.5px] text-muted">Average KPI achievement (capped at 150%) for every KRA in that pillar. · = no KRA in that pillar.</p>
          <div className="overflow-x-auto"><table className="data">
            <thead><tr><th />{o.heatmap.pillars.map(p => <th key={p} className="!whitespace-normal text-center">{p}</th>)}</tr></thead>
            <tbody>{o.heatmap.rows.map(r => (
              <tr key={r.code}>
                <th className="!bg-transparent !text-[13px] !text-ink">{r.name}</th>
                {r.cells.map((v, i) => v == null ? <td key={i} className="text-center text-muted">·</td> : (
                  <td key={i} className="num text-center font-bold" style={{ background: `color-mix(in srgb, ${bandColor(v)} 30%, var(--surface))` }}>{v}%</td>
                ))}
              </tr>
            ))}</tbody>
          </table></div>
        </div>
      </div>

      <div className="panel mb-4">
        <h2 className="text-lg font-bold">AOP tracker</h2>
        <p className="mb-2 text-[12.5px] text-muted">Each AOP KPI read from its owner’s goal sheet. Where several people share a KPI (for example revenue for the CEO, CBO and CFO), each carries their own target; the owner’s line is the hospital figure.</p>
        <div className="overflow-x-auto"><table className="data">
          <thead><tr><th>KPI</th><th>Pillar</th><th>Owner</th><th className="n">Target</th><th className="n">Actual</th><th className="n">Ach.</th><th className="min-w-[110px]" /></tr></thead>
          <tbody>{o.aop.map(k => (
            <tr key={k.code}>
              <td>{k.code} {k.name}<div className="text-[12px] text-muted">{k.unit}, {k.type}</div></td>
              <td>{k.pillar}</td><td>{k.owner?.replace(/^Dr\.\s*/, '').split(' ')[0]}</td>
              <td className="n">{fmt(k.target)}</td><td className="n">{fmt(k.actual)}</td>
              <td className="n font-bold" style={{ color: k.ach == null ? undefined : bandColor(k.ach * 100) }}>{pct(k.ach)}</td>
              <td><HBar value={k.ach == null ? null : k.ach * 100} /></td>
            </tr>
          ))}</tbody>
        </table></div>
      </div>

      <div className="panel">
        <h2 className="mb-2 text-lg font-bold">Cycle progress</h2>
        <div className="overflow-x-auto"><table className="data">
          <thead><tr><th>Stage</th>{STATUSES.map(s => <th key={s} className="n">{s}</th>)}</tr></thead>
          <tbody>{o.progress.map(p => <tr key={p.phase}><td>{p.name}</td>{STATUSES.map(s => <td key={s} className="n">{p.counts[s] || 0}</td>)}</tr>)}</tbody>
        </table></div>
      </div>
    </>
  )
}

function Tile({ v, l }) {
  return <div className="tile"><div className="num text-[1.9rem] font-extrabold tracking-tight">{v}</div><div className="text-[13px] text-muted">{l}</div></div>
}
