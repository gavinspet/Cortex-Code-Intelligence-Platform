import { describeError } from '../lib/errors.js'
import { PROJECT_LINKS } from '../lib/links.js'

export function cn(...parts) {
  return parts.filter(Boolean).join(' ')
}

// Gradient page banner shared by every page except System, which has its own live hero.
export function PageHeader({ id, eyebrow, title, description, className, children }) {
  return (
    <header className={cn('page-header', className)}>
      <span className="page-header-orb" aria-hidden="true" />
      <span className="page-header-orb page-header-orb-2" aria-hidden="true" />
      {eyebrow ? <p className="page-header-eyebrow">{eyebrow}</p> : null}
      <h1 id={id}>{title}</h1>
      {description ? <p>{description}</p> : null}
      {children}
    </header>
  )
}

const STATUS_BADGE_TONES = { COMPLETED: 'success', FAILED: 'danger', RUNNING: 'info', QUEUED: 'warning' }

// Status is always conveyed as text; the colour only reinforces it.
export function StatusBadge({ status, fallback = 'Unknown' }) {
  const normalized = (status || '').toUpperCase()
  const tone = STATUS_BADGE_TONES[normalized] || 'neutral'
  return <span className={cn('badge', `badge-${tone}`)}>{normalized || fallback}</span>
}

// Explains an analysis error (see lib/errors.js) and offers the recovery actions that apply.
// Actions without a handler (e.g. "Analyse again" when the repository URL is unknown) are omitted.
export function ErrorPanel({ error, onRetry, onReanalyse }) {
  const copy = describeError(error)
  if (!copy) return null
  const actions = copy.actions.map((action) => {
    if (action === 'retry' && onRetry) {
      return <button key={action} type="button" className="button-primary button-small" onClick={onRetry}>{error.kind === 'poll-timeout' ? 'Check again' : 'Try again'}</button>
    }
    if (action === 'reanalyse' && onReanalyse) {
      return <button key={action} type="button" className="button-primary button-small" onClick={onReanalyse}>Analyse again</button>
    }
    if (action === 'home') return <a key={action} className="button-secondary button-small" href="#/">Analyse another repository</a>
    if (action === 'issue') {
      return <a key={action} className="text-link" href={PROJECT_LINKS.issues} target="_blank" rel="noopener noreferrer">Open an issue<span className="sr-only"> (opens in a new tab)</span></a>
    }
    return null
  }).filter(Boolean)
  return (
    <section className={cn('feedback-panel', 'error-panel', `feedback-${copy.tone}`)} role={copy.tone === 'danger' ? 'alert' : 'status'}>
      <h2 className="feedback-title">{copy.title}</h2>
      {copy.message ? <p>{copy.message}</p> : null}
      {actions.length ? <div className="feedback-actions">{actions}</div> : null}
    </section>
  )
}

export function LoadingSkeleton({ phase, message }) {
  const title = message || (phase === 'submitting' ? 'Submitting the repository…' : 'Loading the report…')
  return (
    <section className="feedback-panel loading-panel" role="status">
      <h2 className="feedback-title">{title}</h2>
      <div className="skeleton-grid" aria-hidden="true"><div className="skeleton-card" /><div className="skeleton-card" /><div className="skeleton-card" /><div className="skeleton-card" /></div>
    </section>
  )
}
