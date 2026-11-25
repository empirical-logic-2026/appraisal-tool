// Mirror of backend/app/scoring.py (which is verified against the client's Excel) for live previews.
// The server's numbers are the numbers of record.

export const BANDS = [
  { lo: 0, label: 'Below 50%', rating: 1, color: 'var(--b1)' },
  { lo: 50, label: '50–75%', rating: 2, color: 'var(--b2)' },
  { lo: 75, label: '75–100%', rating: 3, color: 'var(--b3)' },
  { lo: 100, label: '100–125%', rating: 4, color: 'var(--b4)' },
  { lo: 125, label: '125–150%', rating: 5, color: 'var(--b5)' },
]

export const PHASES = { goal: 'Goal setting', h1: 'Half-year review', annual: 'Annual review' }
export const PHASE_WHEN = { goal: 'FY 2025-26 plan', h1: 'Actuals as on 30 Sep', annual: 'Actuals as on 31 Mar' }

export const roundHalfUp = x => Math.floor(x + 0.5 + 1e-9)
const isNum = v => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v))

export function achievement(actual, target, direction, cap = 1.5) {
  if (!isNum(actual) || !isNum(target) || Number(target) === 0) return null
  const a = Number(actual), t = Number(target)
  const v = direction === 'Higher' ? a / t : a <= 0 ? cap : t / a
  return Math.max(0, Math.min(cap, v))
}

export const kraWeight = (goalWeight, share) => ((Number(goalWeight) || 0) * (Number(share) || 0)) / 100

const field = phase => (phase === 'h1' ? ['h1_actual', 'h1_target'] : ['fy_actual', 'fy_target'])

export function kraAch(kra, phase, cap) {
  if (!kra.kpi) return null
  const [a, t] = field(phase)
  return achievement(kra[a], kra[t], kra.kpi.direction, cap)
}

export function goalAch(goal, phase, cap) {
  let s = 0
  for (const k of goal.kras) {
    const a = kraAch(k, phase, cap)
    if (a === null) return null
    s += (Number(k.share) || 0) * a
  }
  return s
}

export function sheetScore(goals, phase, cap = 1.5) {
  let total = 0, complete = true, any = false
  for (const g of goals) for (const k of g.kras) {
    const a = kraAch(k, phase, cap)
    if (a === null) complete = false
    else { any = true; total += kraWeight(g.weight, k.share) * a }
  }
  if (!goals.length || !any) return null
  return { raw: total, value: roundHalfUp(total), complete }
}

export function bandFor(score) {
  if (score === null || score === undefined) return null
  let b = BANDS[0]
  for (const x of BANDS) if (score >= x.lo) b = x
  return b
}
export const ratingFor = s => bandFor(s)?.rating ?? null
export const bandColor = s => bandFor(s)?.color ?? 'var(--line)'

export function potentialRating(answers, who = 'mgr') {
  if (!answers || answers.length !== 5) return null
  let w = 0, s = 0
  for (const x of answers) {
    const r = who === 'self' ? x.self_rating : (x.mgr_rating ?? x.self_rating)
    if (!r || x.question_id == null) return null
    w += Number(x.weight) || 0
    s += (Number(x.weight) || 0) * r
  }
  return Math.abs(w - 100) > 0.001 ? null : roundHalfUp(s / 100)
}

export const fmt = (v, d = 2) =>
  v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d })
export const pct = v => (v === null || v === undefined ? '—' : `${roundHalfUp(v * 100)}%`)
export const firstName = n => (n || '').replace(/^Dr\.\s*/, '').split(' ')[0]
export const initials = n => (n || '').replace(/^Dr\.\s*/, '').split(' ').map(w => w[0]).join('').slice(0, 2)
