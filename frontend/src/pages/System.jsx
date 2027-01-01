import { useEffect, useRef, useState } from 'react'
import { durationBetween, formatDuration, formatNumber, parseRepoFromUrl } from '../lib/format.js'
import { useSystemMetrics } from '../hooks/useSystemMetrics.js'
import { pageTitle, useDocumentTitle } from '../hooks/useDocumentTitle.js'
import { StatusBadge } from '../components/ui.jsx'
import {
  AnimatedNumber,
  AttemptDots,
  ColumnChart,
  Donut,
  JobTrack,
  Legend,
  LivePill,
  Panel,
  QueueTube,
  RingGauge,
  RouteBars,
  StatTile,
  SystemMap,
  WorkerPool,
} from '../components/SystemVisuals.jsx'

const LIVE_PIPELINE_STAGES = [
  ['Submitted', 'browser'],
  ['Job created', 'box'],
  ['Queued', 'queue'],
  ['Worker', 'workers'],
  ['Analysis', 'analysis'],
  ['Persisted', 'database'],
  ['Complete', 'layers'],
]

// Theme tokens (App.css) so the chart follows light and dark mode; the legend names every segment.
const COLORS = {
  completed: 'var(--color-success)',
  failed: 'var(--color-danger)',
  running: 'var(--color-info)',
}

const STATUS_COPY = {
  idle: 'Submit a repository to run the production analysis pipeline.',
  submitting: 'Submitting repository for analysis...',
  polling: 'Polling the live job status from the backend worker system...',
  done: 'Analysis complete.',
  error: 'The latest request did not complete successfully.',
}

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value)

function formatTime(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toLocaleTimeString()
}

function resolveLiveStageState(index, phase, job, analysis) {
  const status = (job?.status || '').toUpperCase()
  const hasJob = Boolean(job?.jobId)
  const hasAnalysis = Boolean(analysis)
  if (index === 0) return phase === 'idle' ? 'idle' : 'done'
  if (index === 1) return hasJob ? 'done' : phase === 'submitting' ? 'active' : 'idle'
  if (index === 2) {
    if (status === 'QUEUED') return 'active'
    if (status === 'RUNNING' || status === 'COMPLETED' || status === 'FAILED') return 'done'
    return hasJob ? 'done' : 'idle'
  }
  if (index === 3) {
    if (status === 'RUNNING') return 'active'
    if (status === 'COMPLETED' || status === 'FAILED') return 'done'
    return 'idle'
  }
  if (index === 4) {
    if (status === 'RUNNING') return 'active'
    if (status === 'COMPLETED' || status === 'FAILED') return 'done'
    return 'idle'
  }
  if (index === 5) {
    if (hasAnalysis) return 'done'
    if (status === 'COMPLETED') return 'active'
    return 'idle'
  }
  if (index === 6) {
    if (phase === 'done') return 'done'
    if (phase === 'error' && status === 'FAILED') return 'error'
    return 'idle'
  }
  return 'idle'
}

function deriveRetryState(jobDetails) {
  const attempt = jobDetails?.reliability?.attempt
  const maxRetries = jobDetails?.reliability?.maxRetries
  const deadLettered = jobDetails?.reliability?.deadLettered
  const status = jobDetails?.job?.status

  if (deadLettered) return 'Dead-lettered'
  if (typeof attempt !== 'number') return 'Unavailable'
  if (status === 'FAILED') return 'Failed'
  if (status === 'RUNNING' && attempt > 1) return `Retrying (${attempt - 1}/${maxRetries ?? '?'})`
  if (status === 'COMPLETED' && attempt > 1) return `Completed after ${attempt - 1} retries`
  return 'No retry observed'
}

function buildTimeline(jobDetails) {
  if (!jobDetails?.job) return []

  const timeline = [
    { label: 'Submitted', timestamp: jobDetails.job.createdAt, note: 'Recorded', tone: 'info' },
  ]

  if (jobDetails.queue?.streamId) {
    timeline.push({ label: 'Queued', timestamp: null, note: 'In stream', tone: 'queue' })
  }

  if (jobDetails.job.startedAt) {
    timeline.push({ label: 'Processing', timestamp: jobDetails.job.startedAt, note: 'Started', tone: 'analysis' })
  }

  if (jobDetails.job.status === 'COMPLETED') {
    timeline.push({ label: 'Complete', timestamp: jobDetails.job.completedAt, note: 'Stored', tone: 'done' })
  }

  if (jobDetails.job.status === 'FAILED') {
    timeline.push({ label: 'Failed', timestamp: jobDetails.job.completedAt, note: 'Failed', tone: 'error' })
  }

  if (jobDetails.reliability?.deadLettered) {
    timeline.push({ label: 'Dead-lettered', timestamp: null, note: 'In dead-letter stream', tone: 'error' })
  }

  return timeline
}

function CurrentJob({ phase, job, analysis, statusMessage, jobDetails, expanded, onToggle }) {
  const stages = LIVE_PIPELINE_STAGES.map(([label, icon], index) => ({
    label,
    icon,
    state: resolveLiveStageState(index, phase, job, analysis),
  }))
  const durationMs = durationBetween(job?.createdAt, job?.completedAt) || durationBetween(job?.createdAt, job?.startedAt)
  return (
    <Panel className="sys-span-current" layer="frontend" icon="route" title="Current job" aside={<StatusBadge status={job?.status} fallback="Idle" />}>
      <JobTrack stages={stages} />
      <div className="sys-job-bar">
        <p className="sys-job-status" aria-live="polite">{statusMessage || STATUS_COPY[phase]}</p>
        {job?.jobId ? (
          <>
            <span className="sys-chip mono" title={job.jobId}>{job.jobId.slice(0, 8)}</span>
            <span className="sys-chip">{durationMs ? formatDuration(durationMs) : 'In progress'}</span>
            <AttemptDots attempt={jobDetails?.reliability?.attempt} maxRetries={jobDetails?.reliability?.maxRetries} />
            <button
              type="button"
              className="button-secondary button-small"
              onClick={onToggle}
              aria-expanded={expanded}
              aria-controls={expanded ? 'job-detail' : undefined}
            >
              {expanded ? 'Hide detail' : 'Show detail'}
            </button>
          </>
        ) : (
          <a className="button-secondary button-small" href="#/">Analyse a repository</a>
        )}
      </div>
    </Panel>
  )
}

function JobDetail({ job, jobDetails, submittedUrl, expanded }) {
  if (!job?.jobId || !expanded) return null
  const detailJob = jobDetails?.job || {
    id: job.jobId,
    repositoryUrl: job.repositoryUrl,
    status: job.status,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    durationMs: durationBetween(job.createdAt, job.completedAt),
  }
  const timeline = buildTimeline(jobDetails)
  const duration = typeof detailJob.durationMs === 'number' ? detailJob.durationMs : durationBetween(detailJob.createdAt, detailJob.completedAt)
  const repo = parseRepoFromUrl(detailJob.repositoryUrl || submittedUrl)
  const traceId = jobDetails?.observability?.traceId
  const traceAvailable = jobDetails?.observability?.traceAvailable === true
  const failureReason = jobDetails?.reliability?.failureReason
  const attempt = jobDetails?.reliability?.attempt
  const deadLettered = jobDetails?.reliability?.deadLettered
  const retryable = jobDetails?.reliability?.retryable
  const retryState = deriveRetryState(jobDetails)
  const facts = [
    ['Repository', repo?.fullName || detailJob.repositoryUrl || 'Unavailable'],
    ['Worker', jobDetails?.queue?.consumer || 'Unavailable'],
    ['Duration', duration ? formatDuration(duration) : 'In progress'],
    ['Attempts', <AttemptDots key="attempts" attempt={attempt} maxRetries={jobDetails?.reliability?.maxRetries} />],
    ['Retry state', retryState],
    ['Dead-lettered', typeof deadLettered === 'boolean' ? (deadLettered ? 'Yes' : 'No') : 'Unavailable'],
    ['Retryable', typeof retryable === 'boolean' ? (retryable ? 'Yes' : 'No') : 'Unavailable'],
    ['Trace ID', traceAvailable ? <span key="trace" className="mono">{traceId}</span> : 'Unavailable'],
  ]
  if (detailJob.status === 'FAILED') facts.push(['Failure reason', failureReason || 'Unavailable'])

  return (
    <Panel id="job-detail" className="sys-span-detail" layer="api" icon="trace" title="Job record" aside={<span className="sys-chip sys-chip-id mono" title={detailJob.id || job.jobId}>{detailJob.id || job.jobId}</span>}>
      <ol className="sys-timeline">
        {timeline.map((item) => (
          <li key={`${item.label}-${item.timestamp || item.note}`} className={`sys-timeline-item is-${item.tone}`}>
            <span className="sys-timeline-dot" aria-hidden="true" />
            <span className="sys-timeline-label">{item.label}</span>
            <span className="sys-timeline-time">{formatTime(item.timestamp) || item.note}</span>
          </li>
        ))}
      </ol>
      <dl className="sys-facts">
        {facts.map(([label, value]) => (
          <div key={label} className="sys-fact">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  )
}

// Prefer the system summary; fall back to the Prometheus counters.
function collectStats(summary, metrics) {
  const overview = metrics?.overview
  const jobs = summary?.jobs
  const pick = (key, fallbackKey) => (isNumber(jobs?.[key]) ? jobs[key] : overview?.[fallbackKey])
  const pending = summary?.queue?.pending
  const lag = summary?.queue?.lag
  const routes = metrics?.routeCounts || []
  return {
    submitted: pick('submitted', 'jobsSubmitted'),
    completed: pick('completed', 'jobsCompleted'),
    failed: pick('failed', 'jobsFailed'),
    retried: pick('retried', 'jobsRetried'),
    deadLettered: pick('deadLettered', 'jobsDeadLettered'),
    active: pick('active', 'jobsActive'),
    pending,
    lag,
    queued: isNumber(pending) && isNumber(lag) ? pending + lag : overview?.queueDepth,
    workersActive: summary?.workers?.active,
    workersConfigured: summary?.workers?.configured,
    consumers: summary?.queue?.consumers,
    stream: summary?.queue?.stream,
    successRate: summary?.reliability?.successRate ?? overview?.successRate,
    failureRate: summary?.reliability?.failureRate ?? overview?.failureRate,
    averageSeconds: overview?.averageProcessingSeconds,
    buckets: metrics?.durationBuckets || [],
    routes: routes.slice(0, 6),
    httpTotal: metrics ? routes.reduce((sum, route) => sum + route.count, 0) : undefined,
    observability: summary?.observability,
  }
}

function LiveMap({ stats, flowing }) {
  const nodes = [
    { id: 'api', layer: 'api', icon: 'server', name: 'API', value: <AnimatedNumber value={stats.httpTotal} />, caption: 'HTTP requests' },
    { id: 'stream', layer: 'queue', icon: 'queue', name: 'Redis stream', value: <AnimatedNumber value={stats.queued} />, caption: 'in stream', busy: stats.queued > 0 },
    {
      id: 'workers',
      layer: 'queue',
      icon: 'workers',
      name: 'Workers',
      value: isNumber(stats.workersActive) ? <><AnimatedNumber value={stats.workersActive} />/{stats.workersConfigured ?? '?'}</> : '—',
      caption: 'registered',
    },
    { id: 'analysis', layer: 'analysis', icon: 'analysis', name: 'Analysis', value: <AnimatedNumber value={stats.active} />, caption: 'running', busy: stats.active > 0 },
    { id: 'results', layer: 'data', icon: 'database', name: 'Results', value: <AnimatedNumber value={stats.completed} />, caption: 'completed' },
  ]
  return <SystemMap nodes={nodes} flowing={flowing} />
}

function OutcomesPanel({ stats }) {
  const segments = [
    { label: 'Completed', value: stats.completed, color: COLORS.completed },
    { label: 'Failed', value: stats.failed, color: COLORS.failed },
    { label: 'Running', value: stats.active, color: COLORS.running },
  ]
  const available = isNumber(stats.submitted)
  const summary = segments.map((segment) => `${segment.value ?? 'unknown'} ${segment.label.toLowerCase()}`).join(', ')
  return (
    <Panel layer="success" icon="check" title="Job outcomes" aside="since restart">
      {available ? (
        <div className="sys-outcomes">
          <Donut segments={segments.map((segment) => ({ ...segment, value: segment.value || 0 }))} total={stats.submitted} label={`Job outcomes: ${summary}, of ${stats.submitted} submitted`}>
            <strong><AnimatedNumber value={stats.submitted} /></strong>
            <span>submitted</span>
          </Donut>
          <Legend items={segments} />
        </div>
      ) : <p className="sys-empty">Job counts are unavailable</p>}
    </Panel>
  )
}

function ReliabilityPanel({ stats }) {
  return (
    <Panel layer="analysis" icon="shield" title="Reliability" aside="derived">
      <div className="sys-gauges">
        <RingGauge value={stats.successRate} label="Success rate" layer="success" />
        <RingGauge value={stats.failureRate} label="Failure rate" layer="danger" />
      </div>
      <div className="sys-stats">
        <StatTile layer="warning" icon="retry" label="Retried" value={stats.retried} />
        <StatTile layer="danger" icon="inbox" label="Dead-lettered" value={stats.deadLettered} />
        <StatTile layer="analysis" icon="gauge" label="Avg time" value={stats.averageSeconds} format={(n) => `${n.toFixed(2)} s`} />
      </div>
    </Panel>
  )
}

function WorkersPanel({ stats }) {
  return (
    <Panel layer="queue" icon="workers" title="Workers & queue" aside={stats.stream ? <span className="mono">{stats.stream}</span> : null}>
      <WorkerPool configured={stats.workersConfigured} active={stats.workersActive} busy={stats.active} />
      <QueueTube pending={stats.pending} lag={stats.lag} />
      <div className="sys-stats">
        <StatTile layer="queue" icon="inbox" label="Pending" value={stats.pending} />
        <StatTile layer="queue" icon="queue" label="Lag" value={stats.lag} />
        <StatTile layer="queue" icon="workers" label="Consumers" value={stats.consumers} />
      </div>
    </Panel>
  )
}

function ThroughputPanel({ stats }) {
  const items = [
    { label: 'Submitted', value: stats.submitted, layer: 'api' },
    { label: 'Completed', value: stats.completed, layer: 'success' },
    { label: 'Failed', value: stats.failed, layer: 'danger' },
    { label: 'Retried', value: stats.retried, layer: 'warning' },
    { label: 'Dead-lettered', value: stats.deadLettered, layer: 'observability' },
  ]
  const label = `Job throughput: ${items.map((item) => `${item.value ?? 'unknown'} ${item.label.toLowerCase()}`).join(', ')}`
  return (
    <Panel layer="api" icon="chart" title="Job throughput" aside="since restart">
      {isNumber(stats.submitted) ? <ColumnChart items={items} label={label} /> : <p className="sys-empty">Job counts are unavailable</p>}
    </Panel>
  )
}

function LatencyPanel({ buckets, available }) {
  const measured = buckets.reduce((sum, bucket) => sum + bucket.count, 0)
  const items = buckets.map((bucket) => ({ label: `≤${bucket.le}s`, value: bucket.count, layer: 'analysis' }))
  let body = <ColumnChart compact items={items} label={`Processing time histogram: ${measured} jobs measured`} />
  if (!available) body = <p className="sys-empty">Processing times are unavailable</p>
  else if (!buckets.length) body = <p className="sys-empty">No processing-time histogram was reported</p>
  return (
    <Panel layer="analysis" icon="gauge" title="Processing time" aside={available ? `${formatNumber(measured)} measured` : null}>
      {body}
    </Panel>
  )
}

function TrafficPanel({ routes, flags, available }) {
  const aside = flags ? (
    <span className="sys-flags">
      {[['Metrics', flags.metrics], ['Tracing', flags.tracing]].map(([label, on]) => (
        <span key={label} className={`sys-flag ${on ? 'is-on' : 'is-off'}`}>{label} {on ? 'on' : 'off'}</span>
      ))}
    </span>
  ) : null
  return (
    <Panel className="sys-span-traffic" layer="observability" icon="globe" title="HTTP traffic" aside={aside}>
      {available ? <RouteBars routes={routes} /> : <p className="sys-empty">HTTP request counts are unavailable</p>}
    </Panel>
  )
}

// Every figure on this page, where it comes from, and whether it is measured or derived.
const GLOSSARY = [
  ['Submitted, completed, failed, retried, dead-lettered', 'Measured. Prometheus counters kept inside the API process. They count since the process last started and reset to zero on every restart, including when the free instance wakes from sleep.'],
  ['Running', 'Measured. Jobs a worker is processing right now (the cortex_jobs_active gauge).'],
  ['Success rate and failure rate', 'Derived. Completed ÷ submitted and failed ÷ submitted since restart. Jobs still queued or running count as neither, so the two need not add up to 100%.'],
  ['Avg time', 'Derived. Total processing time ÷ number of measured jobs, from the processing-time histogram.'],
  ['Processing time', 'Measured. Each column counts jobs whose processing time fell in that bucket: at most the bucket’s upper bound and above the previous one.'],
  ['Workers and consumers', 'Live from Redis: consumers registered in the cortex-workers group, shown against the worker threads configured (WORKER_COUNT). Redis keeps a consumer’s entry after it stops, so this shows registration, not proof that a thread is running.'],
  ['Pending', 'Live from Redis: messages delivered to a worker but not yet acknowledged, meaning jobs in progress or left behind by a crash.'],
  ['Lag', 'Live from Redis: messages in the stream that no worker has received yet.'],
  ['HTTP traffic', 'Measured. Requests per method, route and status code since restart (cortex_http_requests_total). Only the routes the API instruments are counted, so job polling does not appear here.'],
  ['Current job', 'From this browser’s own job polling (GET /jobs/{id} and /jobs/{id}/details), not from the counters above.'],
]

function GlossaryPanel() {
  return (
    <Panel className="sys-span-glossary" layer="frontend" icon="layers" title="What these numbers mean">
      <dl className="sys-glossary">
        {GLOSSARY.map(([term, text]) => <div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}
      </dl>
    </Panel>
  )
}

export function SystemPage({ analysisJob }) {
  useDocumentTitle(pageTitle('System'))
  const { phase, job, analysis, statusMessage, jobDetails, submittedUrl } = analysisJob
  const [jobDetailOpen, setJobDetailOpen] = useState(true)
  // Metrics are polled only while this page is mounted (see useSystemMetrics).
  const { metricsState, systemState, refreshMetrics, refreshSystemSummary } = useSystemMetrics()

  // Refresh immediately when the current job changes state, as the single-page version did,
  // instead of waiting for the next 15 s interval.
  const activityKey = `${job?.jobId || ''}:${job?.status || ''}:${phase}`
  const lastActivityKey = useRef(activityKey)
  useEffect(() => {
    if (lastActivityKey.current === activityKey) return
    lastActivityKey.current = activityKey
    refreshMetrics()
    refreshSystemSummary()
  }, [activityKey, refreshMetrics, refreshSystemSummary])

  const stats = collectStats(systemState.data, metricsState.data)
  const online = Boolean(systemState.data) && !systemState.error
  const loading = !systemState.data && !metricsState.data && !systemState.error && !metricsState.error
  const metricsAvailable = Boolean(metricsState.data)
  const jobStatus = (job?.status || '').toUpperCase()
  const flowing = stats.active > 0 || stats.queued > 0 || phase === 'submitting' || jobStatus === 'QUEUED' || jobStatus === 'RUNNING'

  return (
    <div className="sys">
      <header className="sys-hero">
        <div className="sys-hero-head">
          <div>
            <h1>System</h1>
            <p>Live numbers from the API process and Redis, refreshed every 15 seconds. Counters reset whenever the server restarts.</p>
          </div>
          <LivePill online={online} updatedAt={systemState.lastUpdated} />
        </div>
        <LiveMap stats={stats} flowing={flowing} />
        {loading ? <p className="panel-note" role="status">Loading live data…</p> : null}
        {metricsState.error ? <p className="panel-note error">{metricsState.error}</p> : null}
        {systemState.error ? <p className="panel-note error">{systemState.error}</p> : null}
      </header>
      <CurrentJob phase={phase} job={job} analysis={analysis} statusMessage={statusMessage} jobDetails={jobDetails} expanded={jobDetailOpen} onToggle={() => setJobDetailOpen((current) => !current)} />
      <JobDetail job={job} jobDetails={jobDetails} submittedUrl={submittedUrl} expanded={jobDetailOpen} />
      <div className="sys-grid sys-grid-3">
        <OutcomesPanel stats={stats} />
        <ReliabilityPanel stats={stats} />
        <WorkersPanel stats={stats} />
      </div>
      <div className="sys-grid sys-grid-2">
        <ThroughputPanel stats={stats} />
        <LatencyPanel buckets={stats.buckets} available={metricsAvailable} />
      </div>
      <TrafficPanel routes={stats.routes} flags={stats.observability} available={metricsAvailable} />
      <GlossaryPanel />
    </div>
  )
}
