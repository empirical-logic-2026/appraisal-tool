import { useEffect, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { useApp } from '../components/Layout'
import { DiscussBanner, GoalEditor, GoalTable, SheetHeader } from '../components/GoalsPanel'
import { Loading } from '../components/ui'

export default function Goals() {
  const { user } = useAuth()
  const { refreshCounts } = useApp()
  const [d, setD] = useState(null)
  const [version, setVersion] = useState(0)

  useEffect(() => { api(`/sheets/${user.id}`).then(setD) }, [user.id])
  if (!d) return <Loading />

  const perm = d.permissions.goal
  if (!perm.open) {
    return <div className="panel"><h2 className="text-lg font-bold">My goals</h2><p className="text-muted">HR hasn’t opened goal setting yet. You’ll get a message in your Inbox when it opens.</p></div>
  }
  return (
    <>
      <SheetHeader d={d} title="My goals" phase="goal" />
      <DiscussBanner d={d} phase="goal" />
      {perm.can_edit ? (
        <GoalEditor key={version} d={d} onChange={(nd, remount) => { if (remount || nd.status['goal'] !== d.status['goal']) refreshCounts(); setD(nd); if (remount) setVersion(v => v + 1) }} />
      ) : d.goals.length ? (
        <div className="panel"><GoalTable d={d} /></div>
      ) : (
        <div className="panel text-muted">No goals created yet.</div>
      )}
    </>
  )
}
