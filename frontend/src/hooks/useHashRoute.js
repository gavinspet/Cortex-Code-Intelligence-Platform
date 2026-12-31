import { useEffect, useState } from 'react'

const STATIC_PAGES = ['architecture', 'system']
const JOB_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/

// Retired pages. Old links land on Home; Contact's details now live in the footer.
const LEGACY_REDIRECTS = {
  about: {},
  appearance: {},
  contact: { scrollTo: 'site-footer' },
}

export function parseHash(hash) {
  const segments = (hash || '').replace(/^#/, '').split('/').filter(Boolean)
  if (segments.length === 0) return { name: 'home' }
  const [first, second] = segments
  if (segments.length === 1 && STATIC_PAGES.includes(first)) return { name: first }
  if (segments.length === 1 && Object.hasOwn(LEGACY_REDIRECTS, first)) {
    return { name: 'home', redirectedFrom: first, ...LEGACY_REDIRECTS[first] }
  }
  if (segments.length === 2 && first === 'analysis' && JOB_ID_PATTERN.test(second)) {
    return { name: 'analysis', jobId: second }
  }
  return { name: 'not-found' }
}

export function navigate(path) {
  window.location.hash = path
}

// Rewrites a legacy URL to #/ in place (no extra history entry, so Back never loops).
function resolveCurrentRoute() {
  const route = parseHash(window.location.hash)
  if (route.redirectedFrom) window.history.replaceState(window.history.state, '', '#/')
  return route
}

export function useHashRoute() {
  const [route, setRoute] = useState(resolveCurrentRoute)

  useEffect(() => {
    const onHashChange = () => {
      const next = resolveCurrentRoute()
      setRoute(next)
      if (!next.scrollTo) window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  return route
}
