import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { useApp } from '../components/Layout'
import { ApprovalsCard, NextStepCard, nextStep } from '../components/NextStep'
import { Banner, HBar, Loading, Pill, Seg, Strip, fmtDate } from '../components/ui'
import { PHASES, firstName, ratingFor, roundHalfUp } from '../scoring'

export default function Dashboard() {
  const { user } = useAuth()
  const { meta, counts } = useApp()
  const [d, setD] = useState(null)
  const [ph, setPh] = useState('annual')

  useEffect(() => { api(`/sheets/${user.id}`).then(setD) }, [user.id])
  if (!d) return <Loading />

  const sc = d.scores[ph]
  const me = sc?.complete ? sc.value : null
  const dept = d.compare.dept_avg[ph], org = d.compare.org_avg[ph]
  const markers = [
    { label: 'You', v: me },
    { label: d.employee.dept_code, v: dept == null ? null : roundHalfUp(dept), alt: true, title: `${d.employee.department} average` },
    { label: 'Hospital', v: org == null ? null : roundHalfUp(org), alt: true, title: 'All employees average' },
  ]
  const which = PHASES[ph].toLowerCase()

  return (
    <>
      <div className="mb-4 space-y-3">
        <NextStepCard step={nextStep(d, meta.cycle.phases)} />
        <ApprovalsCard n={counts.approvals} />
      </div>
      <div className="panel mb-4">
        <div className="flex flex-wrap items-start gap-3">
          <div>
            <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight">Hi {firstName(user.name)}</h1>
            <p className="text-muted">{user.designation}, {user.department}. Reports to {user.manager?.name}.</p>
          </div>
          <div className="ml-auto"><Seg label="Review" value={ph} onChange={setPh} options={[['h1', 'Half-year'], ['annual', 'Annual']]} /></div>
        </div>
        <h2 className="mt-3 text-lg font-bold">Where you stand against your goals</h2>
        {me == null && (
          <Banner>{sc ? `Your ${which} is partly filled: ${sc.value}% so far. Enter all actuals to see your position.` : `No ${which} actuals yet. They appear here once you enter them.`}</Banner>
        )}
        <Strip markers={markers} />
        {me != null && <p className="mt-3">Weighted achievement <strong>{me}%</strong>, which is performance rating <strong>{ratingFor(me)} of 5</strong>.</p>}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="panel">
          <h2 className="mb-2 text-lg font-bold">Goal-wise achievement</h2>
          {d.goals.length === 0 ? <p className="text-muted">No goals yet. Open <Link className="text-blue underline" to="/goals">My goals</Link> to create them.</p> : d.goals.map(g => {
            const v = ph === 'h1' ? g.h1_ach : g.fy_ach
            return (
              <div key={g.id} className="grid grid-cols-[minmax(140px,1.4fr)_2fr_56px] items-center gap-3 border-b border-dashed border-line py-2 last:border-0">
                <div>
                  <strong className="text-[14px]">{g.title}</strong>
                  <div className="text-[12.5px] text-muted">Weight {g.weight}% · {g.kras.map(k => k.kpi?.name).join(', ')}</div>
                </div>
                <HBar value={v} />
                <div className="num text-right font-extrabold">{v == null ? '—' : `${v}%`}</div>
              </div>
            )
          })}
          <p className="mt-2 text-[12.5px] text-muted">Bar scale runs 0–150%; the dark line marks 100%.</p>
        </div>

        <div className="panel">
          <h2 className="mb-2 text-lg font-bold">Your cycle</h2>
          <table className="data"><tbody>
            {['goal', 'h1', 'annual'].map(p => (
              <tr key={p}>
                <td>{PHASES[p]}</td>
                <td><Pill status={d.status[p]} /></td>
                <td className="n"><Link className="btn btn-sm" to={p === 'goal' ? '/goals' : `/review/${p}`}>Open</Link></td>
              </tr>
            ))}
          </tbody></table>
          <h3 className="mb-1 mt-4 font-bold">Recent activity</h3>
          {d.history.length === 0 ? <p className="text-[13px] text-muted">Nothing yet.</p> :
            d.history.slice(-4).reverse().map((h, i) => (
              <div key={i} className="border-b border-dashed border-line py-1.5 text-[13px] last:border-0">
                <strong>{h.action}</strong> – {PHASES[h.phase]} by {h.by} on {fmtDate(h.at)}
                {h.comment && <div className="text-muted">{h.comment}</div>}
              </div>
            ))}
        </div>
      </div>
    </>
  )
}
