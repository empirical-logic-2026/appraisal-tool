import { useState } from 'react'
import { api, setToken } from '../api'
import { PasswordInput, RuleList, passwordRules } from './PasswordField'
import { Modal, failure, useResult } from './ui'

export default function ChangePassword({ open, onClose, user }) {
  const result = useResult()
  const [cur, setCur] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const rules = passwordRules(pw, user)
  const extra = [{ label: 'Different from your current password', ok: !!pw && pw !== cur }, { label: 'Both new passwords match', ok: !!pw && pw === pw2 }]
  const ready = !!cur && rules.every(r => r.ok) && extra.every(r => r.ok)

  function close() { setCur(''); setPw(''); setPw2(''); onClose() }

  async function submit() {
    setBusy(true)
    try {
      const r = await api('/auth/change-password', { method: 'POST', body: { current: cur, new: pw } })
      setToken(r.token)  // this session continues; every other session was ended
      close()
      result({ ok: true, title: 'Password changed', message: r.message, next: 'Use the new password next time you sign in.' })
    } catch (e) { failure(result, 'Password was not changed', e) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} title="Change password" onClose={close} footer={<>
      <button className="btn" onClick={close}>Cancel</button>
      <button className="btn-primary" disabled={!ready || busy} onClick={submit}>{busy ? 'Saving…' : 'Change password'}</button>
    </>}>
      <div className="space-y-3">
        <PasswordInput id="cp-cur" label="Current password" value={cur} onChange={setCur} autoComplete="current-password" autoFocus />
        <PasswordInput id="cp-new" label="New password" value={pw} onChange={setPw} />
        <PasswordInput id="cp-new2" label="Type the new password again" value={pw2} onChange={setPw2} />
      </div>
      <RuleList rules={rules} extra={extra} />
      <p className="mt-3 text-[12.5px] text-muted">Changing your password signs you out on every other device.</p>
    </Modal>
  )
}
