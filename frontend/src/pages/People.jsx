import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Copy, KeyRound, Pencil, Search, UserCheck, UserPlus, UserX, Users } from 'lucide-react'
import { api } from '../api'
import { Empty, Loading, Modal, failure, fmtDate, useResult, useToast } from '../components/ui'

const STATUS_CLS = {
  Active: 'text-b5', Invited: 'text-blue', Locked: 'text-amber', Deactivated: 'text-muted opacity-70',
}
const StatusPill = ({ s }) => <span className={`inline-block whitespace-nowrap rounded-full border border-current px-2 py-px text-[12px] font-bold ${STATUS_CLS[s]}`}>{s}</span>

const blank = opts => ({
  code: '', name: '', email: '', designation: '', department_code: opts.departments[0]?.code || '', level_code: opts.levels[0]?.code || '',
  manager_id: '', entity: opts.entities[0] || '', joined_on: new Date().toISOString().slice(0, 10), ctc: '',
})

export default function People() {
  const toast = useToast()
  const result = useResult()
  const [params] = useSearchParams()
  const focus = Number(params.get('focus')) || null
  const [data, setData] = useState(null)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('All')
  const [form, setForm] = useState(null)       // { mode: 'add' | 'edit', id?, values }
  const [link, setLink] = useState(null)       // { name, path, purpose, hours, message }
  const [confirm, setConfirm] = useState(null) // { person, action }
  const [busy, setBusy] = useState(false)
  const focusRef = useRef(null)

  const load = useCallback(() => api('/people').then(setData), [])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (focus && data) focusRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, [focus, data])

  const rows = useMemo(() => {
    if (!data) return []
    const t = q.trim().toLowerCase()
    return data.rows.filter(r => (filter === 'All' || r.status === filter) && (!t || `${r.code} ${r.name} ${r.email} ${r.designation} ${r.manager}`.toLowerCase().includes(t)))
  }, [data, q, filter])
  if (!data) return <Loading />
  const counts = data.rows.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] || 0) + 1 }), {})

  async function save() {
    const v = form.values
    const body = { ...v, manager_id: Number(v.manager_id), ctc: v.ctc === '' ? null : Number(v.ctc), joined_on: v.joined_on || null }
    setBusy(true)
    try {
      if (form.mode === 'add') {
        const r = await api('/people', { method: 'POST', body })
        setForm(null)
        setLink({ name: r.person.name, path: r.link.path, purpose: 'invite', hours: r.link.expires_in_hours, message: r.message })
      } else {
        const r = await api(`/people/${form.id}`, { method: 'PUT', body })
        setForm(null)
        result({ ok: true, title: 'Changes saved', message: r.message, next: 'If the manager changed, anything waiting for approval now goes to the new manager.' })
      }
      load()
    } catch (e) { failure(result, form.mode === 'add' ? 'Employee was not added' : 'Changes were not saved', e) } finally { setBusy(false) }
  }

  async function sendLink(p) {
    try {
      const r = await api(`/people/${p.id}/link`, { method: 'POST' })
      setLink({ name: p.name, path: r.link.path, purpose: r.link.purpose, hours: r.link.expires_in_hours, message: r.message })
      load()
    } catch (e) { failure(result, 'No link was created', e) }
  }

  async function doConfirm() {
    const { person, action } = confirm
    setBusy(true)
    try {
      const r = await api(`/people/${person.id}/${action}`, { method: 'POST' })
      setConfirm(null)
      result({ ok: true, title: action === 'deactivate' ? `${person.name} deactivated` : `${person.name} reactivated`, message: r.message })
      load()
    } catch (e) { setConfirm(null); failure(result, action === 'deactivate' ? 'Account was not deactivated' : 'Account was not reactivated', e) } finally { setBusy(false) }
  }

  const edit = p => setForm({
    mode: 'edit', id: p.id, values: {
      code: p.code, name: p.name, email: p.email, designation: p.designation, department_code: p.dept_code, level_code: p.level_code,
      manager_id: String(p.manager_id || ''), entity: p.entity, joined_on: p.joined_on || '', ctc: p.ctc ?? '',
    },
  })
  const fullLink = link ? `${window.location.origin}${link.path}` : ''

  return (
    <>
      <div className="panel mb-4">
        <div className="flex flex-wrap items-start gap-3">
          <div>
            <h1 className="text-[1.75rem] font-extrabold tracking-tight">People</h1>
            <p className="max-w-[70ch] text-muted">Add joiners, update reporting lines and roles, and deactivate leavers. New people get a one-time invite link to set their own password; nobody shares passwords.</p>
          </div>
          <button className="btn-primary ml-auto" onClick={() => setForm({ mode: 'add', values: blank(data.options) })}><UserPlus size={16} /> Add employee</button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
            <input className="field !pl-8" placeholder="Search name, ID, email, role or manager" aria-label="Search people" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by account status">
            {['All', 'Active', 'Invited', 'Locked', 'Deactivated'].map(f => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={`cursor-pointer rounded-full border px-3 py-1 text-[12.5px] font-semibold ${filter === f ? 'border-ink bg-ink text-paper' : 'border-line bg-surface text-muted hover:text-ink'}`}>
                {f} <span className="num opacity-75">{f === 'All' ? data.rows.length : counts[f] || 0}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="overflow-x-auto">
          <table className="data">
            <thead><tr>
              <th>Employee</th><th>Dept · Level</th><th>Reports to</th><th>Account</th><th>Last sign-in</th>
              {data.can_edit_pay && <th className="n">CTC (₹ L)</th>}<th className="text-right">Actions</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={7}><Empty icon={Users} title="No one matches">Try another filter or clear the search.</Empty></td></tr>}
              {rows.map(p => (
                <tr key={p.id} ref={p.id === focus ? focusRef : undefined} className={p.id === focus ? 'outline-2 outline-amber' : ''}>
                  <td><strong>{p.name}</strong><div className="text-[12px] text-muted">{p.code} · {p.designation}</div><div className="text-[12px] text-muted">{p.email}</div></td>
                  <td>{p.dept_code} · {p.level_code}{p.reports > 0 && <div className="text-[12px] text-muted">manages {p.reports}</div>}</td>
                  <td>{p.manager || '—'}</td>
                  <td><StatusPill s={p.status} /></td>
                  <td className="whitespace-nowrap text-[13px] text-muted">{p.last_login_at ? fmtDate(p.last_login_at) : 'Never'}</td>
                  {data.can_edit_pay && <td className="n">{p.ctc ?? '—'}</td>}
                  <td>
                    <div className="flex justify-end gap-1.5">
                      {p.status !== 'Deactivated' && (
                        <button className="btn btn-sm" onClick={() => sendLink(p)} title={p.status === 'Invited' ? 'Create a new invite link' : 'Create a password reset link (also unlocks)'}>
                          <KeyRound size={14} /> {p.status === 'Invited' ? 'Invite link' : 'Reset link'}
                        </button>
                      )}
                      <button className="btn btn-sm" onClick={() => edit(p)} aria-label={`Edit ${p.name}`}><Pencil size={14} /> Edit</button>
                      {p.status === 'Deactivated'
                        ? <button className="btn btn-sm" onClick={() => setConfirm({ person: p, action: 'reactivate' })}><UserCheck size={14} /> Reactivate</button>
                        : p.id !== data.me && <button className="btn-danger btn-sm" onClick={() => setConfirm({ person: p, action: 'deactivate' })}><UserX size={14} /> Deactivate</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={!!form} title={form?.mode === 'add' ? 'Add employee' : `Edit ${form?.values.name}`} onClose={() => setForm(null)} footer={<>
        <button className="btn" onClick={() => setForm(null)}>Cancel</button>
        <button className="btn-primary" disabled={busy} onClick={save}>{form?.mode === 'add' ? <><UserPlus size={15} /> Add and create invite</> : 'Save changes'}</button>
      </>}>
        {form && <PersonForm values={form.values} options={data.options} canPay={data.can_edit_pay} editingId={form.id}
          onChange={v => setForm(f => ({ ...f, values: { ...f.values, ...v } }))} />}
      </Modal>

      <Modal open={!!link} title={link?.purpose === 'invite' ? 'Invite link ready' : 'Reset link ready'} onClose={() => setLink(null)} footer={
        <button className="btn-primary" onClick={() => setLink(null)}>Done</button>}>
        {link && (
          <>
            <p>{link.message}</p>
            <p className="mt-2">Send this link to <strong>{link.name}</strong> yourself (work email or WhatsApp). It works <strong>once</strong> and expires in <strong>{link.hours} hours</strong>.</p>
            <div className="mt-3 flex gap-2">
              <input className="field font-mono !text-[12px]" readOnly value={fullLink} onFocus={e => e.target.select()} aria-label="One-time link" />
              <button className="btn shrink-0" onClick={() => navigator.clipboard.writeText(fullLink).then(() => toast('Link copied.'), () => toast('Copy failed. Select the link and copy it.', true))}>
                <Copy size={15} /> Copy
              </button>
            </div>
            <p className="mt-3 text-[12.5px] text-muted">Once email is connected, the app sends this automatically. Never ask anyone for their password; they set it themselves on this link.</p>
          </>
        )}
      </Modal>

      <Modal open={!!confirm} title={confirm?.action === 'deactivate' ? `Deactivate ${confirm?.person.name}?` : `Reactivate ${confirm?.person.name}?`} onClose={() => setConfirm(null)} footer={<>
        <button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
        <button className={confirm?.action === 'deactivate' ? 'btn-danger' : 'btn-primary'} disabled={busy} onClick={doConfirm}>{confirm?.action === 'deactivate' ? 'Deactivate' : 'Reactivate'}</button>
      </>}>
        {confirm?.action === 'deactivate'
          ? <p>They’ll be signed out everywhere and won’t be able to sign in. Their goals, reviews and history stay for records. You can reactivate them later.</p>
          : <p>They’ll be able to sign in again with their old password. Send a reset link if they need a new one.</p>}
      </Modal>
    </>
  )
}

function PersonForm({ values: v, options: o, canPay, editingId, onChange }) {
  const field = (key, label, props = {}) => (
    <div className={props.wide ? 'sm:col-span-2' : ''}>
      <label className="label" htmlFor={`pf-${key}`}>{label}</label>
      <input id={`pf-${key}`} className="field" value={v[key]} onChange={e => onChange({ [key]: e.target.value })} {...{ ...props, wide: undefined }} />
    </div>
  )
  const select = (key, label, items) => (
    <div>
      <label className="label" htmlFor={`pf-${key}`}>{label}</label>
      <select id={`pf-${key}`} className="field" value={v[key]} onChange={e => onChange({ [key]: e.target.value })}>{items}</select>
    </div>
  )
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {field('name', 'Full name', { wide: true, autoFocus: true, placeholder: 'e.g. Asha Thomas' })}
      {field('code', 'Employee ID', { placeholder: 'e.g. E024' })}
      {field('email', 'Work email', { type: 'email', placeholder: 'name@hospital.in' })}
      {field('designation', 'Designation', { wide: true, placeholder: 'e.g. Staff Nurse' })}
      {select('department_code', 'Department', o.departments.map(d => <option key={d.code} value={d.code}>{d.name}</option>))}
      {select('level_code', 'Level', o.levels.map(l => <option key={l.code} value={l.code}>{l.code} {l.name}</option>))}
      {select('manager_id', 'Reporting manager (approver)', [
        <option key="" value="">Choose…</option>,
        ...o.managers.filter(m => m.id !== editingId).map(m => <option key={m.id} value={m.id}>{m.code === 'BOARD' ? 'Board of Directors' : `${m.code} ${m.name} · ${m.designation}`}</option>),
      ])}
      {select('entity', 'Company', o.entities.map(e => <option key={e} value={e}>{e}</option>))}
      {field('joined_on', 'Date of joining', { type: 'date' })}
      {canPay
        ? field('ctc', 'Annual CTC (₹ lakh)', { type: 'number', min: 0, step: '0.1' })
        : <p className="self-end text-[12.5px] text-muted">Salary is set by the CHRO.</p>}
    </div>
  )
}
