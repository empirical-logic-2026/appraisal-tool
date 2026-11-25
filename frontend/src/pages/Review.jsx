import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { useApp } from '../components/Layout'
import { DiscussBanner, SheetHeader } from '../components/GoalsPanel'
import ReviewPanel from '../components/ReviewPanel'
import { Loading, Pill } from '../components/ui'
import { PHASES } from '../scoring'

export default function Review() {
  const { phase } = useParams()
  const { user } = useAuth()
  const { refreshCounts } = useApp()
  const [d, setD] = useState(null)
  const [version, setVersion] = useState(0)

  useEffect(() => { setD(null); api(`/sheets/${user.id}`).then(setD) }, [user.id, phase])
  if (!['h1', 'annual'].includes(phase)) return <Navigate to="/" replace />
  if (!d) return <Loading />

  const perm = d.permissions[phase]
  if (!perm.open) {
    return <div className="panel"><h2 className="text-lg font-bold">{PHASES[phase]}</h2><p className="text-muted">HR hasn’t opened the {PHASES[phase].toLowerCase()} yet. You’ll get a message in your Inbox when it opens.</p></div>
  }
  if (d.status.goal !== 'Approved') {
    return (
      <div className="panel">
        <h2 className="text-lg font-bold">{PHASES[phase]}</h2>
        <p className="text-muted">Your goals need {d.approver?.name}’s approval before you can enter actuals. Current goal status: <Pill status={d.status.goal} /></p>
        <Link to="/goals" className="btn mt-2">Open My goals</Link>
      </div>
    )
  }
  return (
    <>
      <SheetHeader d={d} title={PHASES[phase]} phase={phase} />
      <DiscussBanner d={d} phase={phase} />
      <ReviewPanel key={`${phase}-${version}`} d={d} phase={phase} mode="self"
        onChange={(nd, remount) => { if (remount || nd.status[phase] !== d.status[phase]) refreshCounts(); setD(nd); if (remount) setVersion(v => v + 1) }} />
    </>
  )
}
