import { cn } from './ui.jsx'

// Simplified brand marks drawn inline (24 x 24 viewBox). Each is shown beside, or labelled with, its written name.
export const BRAND_ICONS = {
  email: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  ),
  github: (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.82-.26.82-.57v-2.04c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5 1 .1-.78.42-1.3.76-1.6-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22v3.29c0 .32.21.7.82.58A12 12 0 0 0 12 .3z" />
    </svg>
  ),
  gitlab: (
    <svg viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 21.5 2.4 14.3a1 1 0 0 1-.36-1.1l1.2-3.7L5.6 2.3a.5.5 0 0 1 .95 0l2.36 7.2h6.18l2.36-7.2a.5.5 0 0 1 .95 0l2.36 7.2 1.2 3.7a1 1 0 0 1-.36 1.1z" />
    </svg>
  ),
}

export function BrandLogo({ id, className }) {
  return <span className={cn('brand-logo', `brand-logo-${id}`, className)} aria-hidden="true">{BRAND_ICONS[id]}</span>
}

// ">_ cortex" wordmark. The prompt is decorative, so the accessible text is just "cortex".
export function CortexWordmark({ className }) {
  return (
    <span className={cn('cortex-wordmark', className)}>
      <span className="cortex-prompt" aria-hidden="true">&gt;_</span>
      <span>cortex</span>
    </span>
  )
}
