import { useEffect } from 'react'
import { warmUpServer } from '../lib/api.js'
import { parseRepoFromUrl } from '../lib/format.js'
import { EXAMPLE_REPO_URL } from '../lib/links.js'
import { SITE_TITLE, useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { cn, ErrorPanel, LoadingSkeleton, StatusBadge } from '../components/ui.jsx'
import { LayerIcon, TechMarks } from '../components/ArchitectureVisuals.jsx'
import { BrandLogo } from '../components/BrandIcons.jsx'
import { AuthorByline } from '../components/AuthorByline.jsx'

// The example (and default input value) comes from EXAMPLE_REPO_URL in lib/links.js.
export const EXAMPLE_REPOSITORY = EXAMPLE_REPO_URL
const EXAMPLE_NAME = parseRepoFromUrl(EXAMPLE_REPOSITORY)?.fullName || EXAMPLE_REPOSITORY

const HOW_IT_WORKS = [
  { layer: 'frontend', icon: 'browser', label: 'Submit', note: 'Paste a public repository URL' },
  { layer: 'queue', icon: 'queue', label: 'Queue', note: 'The job joins a Redis stream' },
  { layer: 'analysis', icon: 'analysis', label: 'Analyse', note: 'A worker clones and inspects it' },
  { layer: 'data', icon: 'layers', label: 'Report', note: 'Structure, technology and health' },
]

const REPORT_CONTENTS = [
  { layer: 'frontend', icon: 'layers', art: 'bars', title: 'Structure', body: 'File, directory and line counts, and the number of files per extension.' },
  { layer: 'queue', icon: 'box', art: 'chips', title: 'Technology', body: 'Heuristic detection of frameworks, build tools, package managers, testing, CI and containers.' },
  { layer: 'data', icon: 'gauge', art: 'ring', title: 'Health and insights', body: 'A rule-based health score with strengths, risks and suggested improvements.' },
]

// Only technologies confirmed in the live deployment (Render API, Vercel front end).
const STACK = ['C++20', 'Drogon', 'Redis Streams', 'Docker', 'Prometheus', 'OpenTelemetry', 'React', 'Vite']

// Each statement matches the committed backend; see the Architecture page for the details.
const INTERNALS = [
  {
    layer: 'queue',
    icon: 'queue',
    title: 'Asynchronous analysis',
    body: 'POST /repositories validates the URL, records the job and adds it to a Redis Stream, then answers 202 Accepted with a job ID. Four worker threads in the same C++ process read the stream as one consumer group, so each message goes to one worker. The browser polls the job until the report is ready.',
    href: '#/architecture',
    link: 'See the request flow',
  },
  {
    layer: 'danger',
    icon: 'retry',
    title: 'Failure handling',
    body: 'A clone error that means the repository is missing or private fails the job at once. Other failures are re-queued immediately, up to 3 retries by default. A job that still fails is marked FAILED and copied to a dead-letter stream with a reason. When 64 jobs are queued or in progress, new submissions get HTTP 429.',
    note: 'Not implemented yet: retry backoff, job timeouts and reclaiming messages from a crashed worker.',
    href: '#/architecture',
    link: 'See failure handling',
  },
  {
    layer: 'observability',
    icon: 'chart',
    title: 'Observability',
    body: 'GET /metrics exposes Prometheus counters, gauges and histograms for jobs and HTTP requests. OpenTelemetry spans cover the API, the Redis hand-off and each analysis step, and the trace context travels inside each stream message.',
    note: 'Traces are exported over OTLP; no trace viewer is connected to the live deployment.',
    href: '#/system',
    link: 'Open the live System page',
  },
]

function HowItWorks() {
  return (
    <ol className="home-flow" aria-label="How Cortex processes a repository">
      {HOW_IT_WORKS.map((step, index) => (
        <li key={step.label} className={cn('home-flow-step', `layer-${step.layer}`)} style={{ '--i': index }}>
          <span className="home-flow-icon"><LayerIcon name={step.icon} size={20} /></span>
          <span className="home-flow-text">
            <strong>{step.label}</strong>
            <span>{step.note}</span>
          </span>
          {index < HOW_IT_WORKS.length - 1 ? <span className="home-flow-link" aria-hidden="true"><span /></span> : null}
        </li>
      ))}
    </ol>
  )
}

// Abstract, unlabelled illustrations: they suggest the kind of section, not real values.
function FeatureArt({ kind }) {
  if (kind === 'bars') {
    return <span className="home-art home-art-bars" aria-hidden="true">{[55, 85, 40, 100, 65].map((h, i) => <span key={i} style={{ '--h': `${h}%`, '--i': i }} />)}</span>
  }
  if (kind === 'chips') {
    return <span className="home-art home-art-chips" aria-hidden="true">{[56, 38, 70, 46, 30, 60].map((w, i) => <span key={i} style={{ '--w': `${w}px`, '--i': i }} />)}</span>
  }
  return (
    <span className="home-art home-art-ring" aria-hidden="true">
      <svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="17" /><circle cx="22" cy="22" r="17" pathLength="100" /></svg>
    </span>
  )
}

function AnalyzeForm({ url, setUrl, phase, validation, onSubmit }) {
  const busy = phase === 'submitting' || phase === 'polling'
  const showError = url.trim().length > 0 && !validation.isValid
  return (
    <form className="analyze-form" onSubmit={onSubmit} noValidate>
      <label className="field-label" htmlFor="repositoryUrl">Repository URL</label>
      <div className="analyze-row">
        <input
          id="repositoryUrl"
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck="false"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://github.com/owner/repository"
          className={cn('text-input', showError ? 'is-invalid' : '')}
          disabled={busy}
          aria-invalid={showError}
          aria-describedby={showError ? 'repositoryUrl-error repositoryUrl-hint' : 'repositoryUrl-hint'}
        />
        <button type="submit" className="button-primary" disabled={busy || !validation.isValid}>
          {busy ? 'Analyzing…' : 'Analyze Repository'}
        </button>
      </div>
      {showError ? <p id="repositoryUrl-error" className="form-message error">{validation.message}</p> : null}
      <p id="repositoryUrl-hint" className="form-hint form-hint-row">
        <span className="form-hint-hosts">
          <BrandLogo id="github" />
          <BrandLogo id="gitlab" />
          Public GitHub or GitLab repositories
        </span>
        <button
          type="button"
          className="example-chip"
          onClick={() => setUrl(EXAMPLE_REPOSITORY)}
          disabled={busy}
          title={EXAMPLE_REPOSITORY}
          aria-label={`Use example repository ${EXAMPLE_REPOSITORY}`}
        >
          <span className="example-chip-label">Try example</span>
          <span className="example-chip-repo">{EXAMPLE_NAME}</span>
        </button>
      </p>
    </form>
  )
}

function CurrentAnalysisLink({ job, submittedUrl }) {
  // Only link to jobs the API has confirmed (a status is known), not IDs from links that failed to load.
  if (!job?.jobId || !job.status) return null
  const repo = parseRepoFromUrl(submittedUrl || job.repositoryUrl)
  return (
    <section className="notice" aria-label="Current analysis">
      <span>Current analysis: <strong>{repo?.fullName || job.jobId}</strong></span>
      <StatusBadge status={job.status} />
      <a className="text-link" href={`#/analysis/${job.jobId}`}>View report</a>
    </section>
  )
}

export function HomePage({ url, setUrl, validation, onSubmit, onRetrySubmit, analysisJob }) {
  useDocumentTitle(SITE_TITLE)
  // Start waking a sleeping backend before the user submits; warmUpServer() sends /health once per page load.
  useEffect(() => { warmUpServer() }, [])
  const { phase, job, submittedUrl, error, statusMessage } = analysisJob
  // Errors that occur before a job is accepted (validation, 400, 429, network) are shown here;
  // errors for an accepted job are shown on its analysis page.
  const submissionFailed = phase === 'error' && !job?.jobId
  return (
    <>
      <section className="home-hero" aria-labelledby="home-title">
        <span className="page-header-orb" aria-hidden="true" />
        <span className="page-header-orb page-header-orb-2" aria-hidden="true" />
        <div className="home-hero-copy">
          <p className="page-header-eyebrow">Code intelligence</p>
          <h1 id="home-title">Analyze a public code repository</h1>
          <p className="home-lead">
            Enter a repository URL. Cortex clones the repository, inspects its contents and produces a report on its
            structure, technologies and engineering health.
          </p>
          <div className="home-form-card">
            <AnalyzeForm url={url} setUrl={setUrl} phase={phase} validation={validation} onSubmit={onSubmit} />
          </div>
        </div>
        <div className="home-hero-flow">
          <p className="home-hero-flow-title">How it works</p>
          <HowItWorks />
        </div>
      </section>
      {submissionFailed ? <ErrorPanel error={error} onRetry={onRetrySubmit} /> : null}
      {phase === 'submitting' ? <LoadingSkeleton phase={phase} message={statusMessage} /> : null}
      <CurrentAnalysisLink job={job} submittedUrl={submittedUrl} />
      <section className="home-contents" aria-labelledby="report-contents-heading">
        <h2 id="report-contents-heading">What the report includes</h2>
        <ul className="home-features">
          {REPORT_CONTENTS.map((item) => (
            <li key={item.title} className={cn('home-feature', `layer-${item.layer}`)}>
              <div className="home-feature-head">
                <span className="arch-icon-tile"><LayerIcon name={item.icon} /></span>
                <FeatureArt kind={item.art} />
              </div>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
      </section>
      <section className="home-contents" aria-labelledby="home-internals-heading">
        <h2 id="home-internals-heading">What's interesting under the hood</h2>
        <ul className="home-features">
          {INTERNALS.map((item) => (
            <li key={item.title} className={cn('home-feature', 'home-internal', `layer-${item.layer}`)}>
              <span className="arch-icon-tile"><LayerIcon name={item.icon} /></span>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
              {item.note ? <p className="home-internal-note">{item.note}</p> : null}
              <a className="home-stack-link home-internal-link" href={item.href}>{item.link} <span aria-hidden="true">→</span></a>
            </li>
          ))}
        </ul>
        <div className="home-stack">
          <div>
            <h3>Running in production</h3>
            <p>A C++20 API and worker pool in one Docker container on Render, with this React front end on Vercel.</p>
          </div>
          <TechMarks names={STACK} />
        </div>
        <p className="home-stack-note">MySQL job storage is supported but optional. The API does not report which storage the live deployment uses, so it is not listed.</p>
      </section>
      <AuthorByline className="home-byline" />
    </>
  )
}
