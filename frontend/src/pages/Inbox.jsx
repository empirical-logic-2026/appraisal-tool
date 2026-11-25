import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCheck, ChevronDown, Inbox as InboxIcon, Megaphone, Workflow } from 'lucide-react'
import { api } from '../api'
import { useAuth } from '../auth'
import { useApp } from '../components/Layout'
import { Empty, Loading, Seg, fmtDate, useToast } from '../components/ui'

export default function Inbox() {
  const { user } = useAuth()
  const { refreshCounts } = useApp()
  const toast = useToast()
  const [rows, setRows] = useState(null)
  const [open, setOpen] = useState(null)
  const [show, setShow] = useState('all')
  useEffect(() => { api('/inbox').then(setRows) }, [])
  if (!rows) return <Loading />

  const unread = rows.filter(m => !m.read).length
  const list = show === 'unread' ? rows.filter(m => !m.read) : rows

  function toggle(m) {
    setOpen(o => (o === m.id ? null : m.id))
    if (!m.read) {
      setRows(rs => rs.map(x => (x.id === m.id ? { ...x, read: true } : x)))
      api(`/inbox/${m.id}/read`, { method: 'POST' }).then(refreshCounts)
    }
  }
  async function readAll() {
    try {
      const r = await api('/inbox/read-all', { method: 'POST' })
      setRows(rs => rs.map(x => ({ ...x, read: true })))
      refreshCounts()
      toast(r.message)
    } catch (e) { toast(e.message, true) }
  }
  // Board members only have the CEO review page
  const linkFor = m => (user.is_board && !m.link.startsWith('/team') ? null : m.link)

  return (
    <div className="panel">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-[1.75rem] font-extrabold tracking-tight">Inbox</h1>
          <p className="text-[13px] text-muted">{unread ? `${unread} unread · ` : ''}Messages from HR and workflow updates. Select a message to read it.</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Seg label="Show" value={show} onChange={setShow} options={[['all', `All ${rows.length}`], ['unread', `Unread ${unread}`]]} />
          <button className="btn btn-sm" disabled={!unread} onClick={readAll}><CheckCheck size={15} /> Mark all as read</button>
        </div>
      </div>
      <div className="mt-3">
        {list.length === 0 ? (
          <Empty icon={InboxIcon} title={show === 'unread' ? 'You’re all caught up' : 'No messages yet'}>
            {show === 'unread' ? 'Every message has been read.' : 'HR announcements and approval updates will appear here.'}
          </Empty>
        ) : list.map(m => {
          const Icon = m.sender === 'HR Team' ? Megaphone : Workflow
          const isOpen = open === m.id
          return (
            <div key={m.id} className={`border-b border-line ${isOpen ? 'bg-[color-mix(in_srgb,var(--accent)_4%,var(--surface))]' : ''}`}>
              <button className="flex w-full cursor-pointer items-start gap-3 px-2 py-3 text-left hover:bg-sunk" onClick={() => toggle(m)} aria-expanded={isOpen}>
                <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${m.read ? 'bg-sunk text-muted' : 'bg-accent text-accent-ink'}`}><Icon size={15} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex gap-3">
                    <span className={`flex-1 ${m.read ? '' : 'font-extrabold'}`}>{m.subject}</span>
                    <span className="whitespace-nowrap text-[12.5px] text-muted">{fmtDate(m.at)}</span>
                  </span>
                  <span className="flex items-center gap-1 text-[12.5px] text-muted">
                    {!m.read && <span className="h-2 w-2 rounded-full bg-amber" aria-label="Unread" />}
                    From {m.sender}
                  </span>
                </span>
                <ChevronDown size={16} className={`mt-1 shrink-0 text-muted transition ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="pb-4 pl-13 pr-2">
                  <p className="whitespace-pre-wrap text-[14px] leading-relaxed">{m.body}</p>
                  {linkFor(m) && <Link to={linkFor(m)} className="btn-primary btn-sm mt-3">Open <ArrowRight size={14} /></Link>}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
