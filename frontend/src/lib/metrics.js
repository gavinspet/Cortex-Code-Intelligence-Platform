function parseLabels(rawLabels) {
  const labels = {}
  if (!rawLabels) return labels
  const regex = /(\w+)="([^"]*)"/g
  let match = regex.exec(rawLabels)
  while (match) {
    labels[match[1]] = match[2]
    match = regex.exec(rawLabels)
  }
  return labels
}

export function parsePrometheusMetrics(text) {
  const lines = (text || '').split('\n').map((line) => line.trim()).filter(Boolean)
  const summary = { counters: {}, durationBuckets: [], routeCounts: [] }
  const routeMap = new Map()
  const bucketValues = []

  for (const line of lines) {
    if (line.startsWith('#')) continue
    const match = line.match(/^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{([^}]*)\})?\s+([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)$/)
    if (!match) continue
    const name = match[1]
    const labels = parseLabels(match[3])
    const value = Number.parseFloat(match[4])

    if (name === 'cortex_job_processing_duration_seconds_bucket') {
      bucketValues.push({ le: labels.le, value })
      continue
    }

    if (name === 'cortex_http_requests_total') {
      // One row per method, route and status code.
      const key = `${labels.method || 'GET'} ${labels.route || '/'} ${labels.status || ''}`
      const previousCount = routeMap.get(key)?.count || 0
      routeMap.set(key, { key, method: labels.method || 'GET', route: labels.route || '/', status: labels.status || '200', count: previousCount + value })
      continue
    }

    summary.counters[name] = value
  }
  summary.sampleCount = Object.keys(summary.counters).length + bucketValues.length + routeMap.size

  let previous = 0
  summary.durationBuckets = bucketValues
    .filter((bucket) => bucket.le && bucket.le !== '+Inf')
    .map((bucket) => {
      const delta = Math.max(0, bucket.value - previous)
      previous = bucket.value
      return { le: Number.parseFloat(bucket.le), cumulative: bucket.value, count: delta }
    })

  summary.routeCounts = Array.from(routeMap.values()).sort((a, b) => b.count - a.count)

  // A counter missing from the response stays null ("unavailable"), never a fabricated 0.
  const counter = (name) => (Number.isFinite(summary.counters[name]) ? summary.counters[name] : null)
  const jobsSubmitted = counter('cortex_jobs_submitted_total')
  const jobsCompleted = counter('cortex_jobs_completed_total')
  const jobsFailed = counter('cortex_jobs_failed_total')
  const jobsRetried = counter('cortex_jobs_retried_total')
  const jobsDeadLettered = counter('cortex_jobs_dead_lettered_total')
  const jobsActive = counter('cortex_jobs_active')
  const queueDepth = counter('cortex_jobs_queue_depth')
  const durationCount = counter('cortex_job_processing_duration_seconds_count')
  const durationSum = counter('cortex_job_processing_duration_seconds_sum')

  summary.overview = {
    jobsSubmitted,
    jobsCompleted,
    jobsFailed,
    jobsRetried,
    jobsDeadLettered,
    jobsActive,
    queueDepth,
    averageProcessingSeconds: durationCount > 0 && durationSum !== null ? durationSum / durationCount : null,
    successRate: jobsSubmitted > 0 && jobsCompleted !== null ? (jobsCompleted / jobsSubmitted) * 100 : null,
    failureRate: jobsSubmitted > 0 && jobsFailed !== null ? (jobsFailed / jobsSubmitted) * 100 : null,
  }

  return summary
}
