// Theme preference: 'system' (follow the device), 'light' or 'dark'. Stored per device.
// index.html applies the saved choice before first paint, so there is no flash of the wrong theme.
const KEY = 'pms_theme'

export function getTheme() {
  try {
    const t = localStorage.getItem(KEY)
    return t === 'light' || t === 'dark' ? t : 'system'
  } catch {
    return 'system'
  }
}

export function applyTheme(mode) {
  const root = document.documentElement
  if (mode === 'light' || mode === 'dark') root.setAttribute('data-theme', mode)
  else root.removeAttribute('data-theme')
}

export function setTheme(mode) {
  try {
    if (mode === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, mode)
  } catch { /* private mode: the choice just won't be remembered */ }
  applyTheme(mode)
  window.dispatchEvent(new CustomEvent('pms-theme', { detail: mode }))
}

/** What is actually showing right now (resolves 'system'). */
export function effectiveTheme(mode = getTheme()) {
  if (mode !== 'system') return mode
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}
