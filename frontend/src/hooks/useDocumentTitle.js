import { useEffect } from 'react'

export const SITE_TITLE = 'Cortex — Repository Analysis'

// Sets the browser tab title while the calling page is shown. Pages re-render on
// hash navigation, so the title follows the route without a full reload.
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title || SITE_TITLE
  }, [title])
}

/** "<page> · Cortex" */
export function pageTitle(...parts) {
  return [...parts.filter(Boolean), 'Cortex'].join(' · ')
}
