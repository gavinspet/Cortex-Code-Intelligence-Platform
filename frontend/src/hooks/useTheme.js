import { useCallback, useEffect, useState } from 'react'

// index.html applies the initial theme before the first paint (saved choice, else system preference);
// this hook keeps it in sync afterwards. Only a manual toggle is saved, so without one the theme
// follows the system preference live.
const STORAGE_KEY = 'cortex-theme'
export const THEMES = ['light', 'dark']
// Browser UI colour per theme; matches --color-page in App.css.
const THEME_COLORS = { light: '#f6f7f4', dark: '#0b0f0c' }
const DARK_QUERY = '(prefers-color-scheme: dark)'

function readTheme() {
  const current = document.documentElement.dataset.theme
  return THEMES.includes(current) ? current : 'light'
}

function readSavedTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return THEMES.includes(saved) ? saved : null
  } catch {
    return null
  }
}

function applyTheme(next) {
  const apply = () => { document.documentElement.dataset.theme = next }
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  // Cross-fade between themes where the browser supports view transitions.
  // A skipped transition (e.g. hidden tab) still applies the theme, so its rejection is ignored.
  if (document.startViewTransition && !reduceMotion) document.startViewTransition(apply).ready.catch(() => {})
  else apply()
}

export function useTheme() {
  const [theme, setThemeState] = useState(readTheme)
  const [followsSystem, setFollowsSystem] = useState(() => readSavedTheme() === null)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme])
  }, [theme])

  useEffect(() => {
    const query = followsSystem ? window.matchMedia?.(DARK_QUERY) : null
    if (!query) return undefined
    const onChange = (event) => {
      const next = event.matches ? 'dark' : 'light'
      applyTheme(next)
      setThemeState(next)
    }
    // Pre-2020 Safari only supports the deprecated addListener API.
    if (query.addEventListener) query.addEventListener('change', onChange)
    else query.addListener?.(onChange)
    return () => {
      if (query.removeEventListener) query.removeEventListener('change', onChange)
      else query.removeListener?.(onChange)
    }
  }, [followsSystem])

  // Manual choice: saved, and system changes are ignored from now on.
  const setTheme = useCallback((next) => {
    if (!THEMES.includes(next)) return
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Storage can be unavailable (private mode); the choice still holds for this visit.
    }
    setFollowsSystem(false)
    applyTheme(next)
    setThemeState(next)
  }, [])

  return [theme, setTheme]
}
