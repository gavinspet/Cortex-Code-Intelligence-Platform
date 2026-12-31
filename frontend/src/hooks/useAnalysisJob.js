import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, fetchAnalysis, fetchJob, fetchJobDetails, submitRepository } from '../lib/api.js'
import { describeError, POLL_WINDOW_MINUTES } from '../lib/errors.js'
import { validateRepositoryUrl } from '../lib/format.js'

const POLL_INTERVAL_MS = 2000
// Automatic polling stops after this long; the user can resume it ("Check again").
const POLL_WINDOW_MS = POLL_WINDOW_MINUTES * 60 * 1000
// Consecutive network or 5xx failures tolerated while polling, retried with a growing delay.
const MAX_TRANSIENT_FAILURES = 3
const JOB_STATUSES = new Set(['QUEUED', 'RUNNING', 'COMPLETED', 'FAILED'])

const PROGRESS_COPY = {
  QUEUED: 'Queued. Waiting for a free worker…',
  RUNNING: 'A worker is cloning and analysing the repository…',
}

function fromException(error) {
  if (error instanceof ApiError) return { kind: error.kind, status: error.status, detail: error.message }
  return { kind: 'unexpected', detail: error?.message || String(error) }
}

// Classifies an unsuccessful JSON payload; the backend message is kept only as developer detail.
function fromPayload(payload, context) {
  const status = payload?.httpStatus
  const detail = payload?.message || `success=false (HTTP ${status})`
  if (context === 'submit' && status === 400) return { kind: 'rejected-url', status, detail }
  if (context === 'submit' && status === 429) return { kind: 'busy', status, detail }
  if (context === 'job' && status === 404) return { kind: 'job-not-found', status, detail }
  if (context === 'analysis' && status === 404) return { kind: 'analysis-missing', status, detail }
  if (status >= 500) return { kind: 'server', status, detail }
  return { kind: 'bad-response', status, detail }
}

const isTransient = (error) => error.kind === 'network' || error.kind === 'server'

/**
 * Owns the repository-analysis lifecycle: submit -> poll job -> fetch analysis.
 * Only one job is tracked at a time. `activeJobIdRef` identifies it; responses
 * that arrive for any other job (e.g. after the user opened a different
 * analysis link) are ignored so they cannot overwrite the current state.
 *
 * Failures end in phase 'error' with an `error` object ({ kind, ... }, see lib/errors.js).
 * Polling always ends: on COMPLETED/FAILED, on a 404, after repeated network errors, or after
 * POLL_WINDOW_MINUTES.
 */
export function useAnalysisJob() {
  const [submittedUrl, setSubmittedUrl] = useState('')
  const [phase, setPhase] = useState('idle')
  const [statusMessage, setStatusMessage] = useState('')
  const [error, setError] = useState(null)
  const [analysis, setAnalysis] = useState(null)
  const [job, setJob] = useState(null)
  const [jobDetails, setJobDetails] = useState(null)
  const pollTimeout = useRef(null)
  const pollGeneration = useRef(0)
  const activeJobIdRef = useRef(null)

  const isActive = (jobId) => activeJobIdRef.current === jobId

  const fail = useCallback((context, jobId, nextError) => {
    if (nextError.kind !== 'invalid-url') {
      // Developer diagnostics; the page shows a plain-language explanation instead.
      console.warn(`[cortex] ${context} failed${jobId ? ` for job ${jobId}` : ''}:`, nextError)
    }
    setPhase('error')
    setError(nextError)
    setStatusMessage(describeError(nextError).title)
  }, [])

  // Bumping the generation also invalidates any poll request already in flight,
  // so restarting polling (e.g. load() called twice) cannot leave a second loop running.
  const stopPolling = useCallback(() => {
    pollGeneration.current += 1
    if (pollTimeout.current) window.clearTimeout(pollTimeout.current)
    pollTimeout.current = null
  }, [])

  const refreshJobDetails = useCallback(async (jobId) => {
    if (!jobId) return null
    try {
      const payload = await fetchJobDetails(jobId)
      if (!isActive(jobId)) return null
      if (payload.success && payload.data && typeof payload.data === 'object') {
        setJobDetails(payload.data)
        return payload.data
      }
    } catch {
      // Keep last known job details rather than replacing them with synthetic placeholders.
    }
    return null
  }, [])

  useEffect(() => stopPolling, [stopPolling])

  const finishWithAnalysis = useCallback(async (jobId) => {
    const payload = await fetchAnalysis(jobId)
    if (!isActive(jobId)) return
    if (!payload.success) {
      fail('Loading the analysis', jobId, fromPayload(payload, 'analysis'))
      return
    }
    if (!payload.data || typeof payload.data !== 'object') {
      fail('Loading the analysis', jobId, { kind: 'bad-response', status: payload.httpStatus, detail: 'analysis response has no data object' })
      return
    }
    setAnalysis(payload.data)
    setPhase('done')
    setError(null)
    setStatusMessage('Analysis complete.')
    refreshJobDetails(jobId)
  }, [fail, refreshJobDetails])

  // The failure reason is only available from the job details endpoint.
  const describeFailedJob = useCallback(async (jobId) => {
    const details = await refreshJobDetails(jobId)
    const reliability = details?.reliability || null
    const failureReason = typeof reliability?.failureReason === 'string' ? reliability.failureReason : null
    return {
      kind: 'job-failed',
      failureReason,
      attempt: typeof reliability?.attempt === 'number' ? reliability.attempt : null,
      detail: `job status FAILED, reason ${failureReason || 'unavailable'}`,
    }
  }, [refreshJobDetails])

  const pollJob = useCallback(async (jobId) => {
    stopPolling()
    const generation = pollGeneration.current
    const isCurrent = () => generation === pollGeneration.current && isActive(jobId)
    const startedAt = Date.now()
    let transientFailures = 0

    const tick = async () => {
      if (!isCurrent()) return
      const handleFailure = (context, nextError) => {
        if (isTransient(nextError) && transientFailures < MAX_TRANSIENT_FAILURES) {
          transientFailures += 1
          console.warn(`[cortex] ${context} failed for job ${jobId}; retry ${transientFailures}/${MAX_TRANSIENT_FAILURES}:`, nextError)
          setStatusMessage('Connection problem. Retrying…')
          pollTimeout.current = window.setTimeout(tick, POLL_INTERVAL_MS * 2 ** transientFailures)
          return
        }
        fail(context, jobId, nextError)
      }
      try {
        const payload = await fetchJob(jobId)
        if (!isCurrent()) return
        if (!payload.success) {
          handleFailure('Polling the job', fromPayload(payload, 'job'))
          return
        }
        const status = typeof payload.data?.status === 'string' ? payload.data.status.toUpperCase() : ''
        if (!JOB_STATUSES.has(status)) {
          fail('Polling the job', jobId, { kind: 'bad-response', status: payload.httpStatus, detail: `unexpected job payload: ${JSON.stringify(payload.data)?.slice(0, 300)}` })
          return
        }
        transientFailures = 0
        // Keep the tracked ID even if a payload carries a different one; the route depends on it.
        setJob({ ...payload.data, jobId })
        if (status === 'COMPLETED') {
          await finishWithAnalysis(jobId)
          return
        }
        if (status === 'FAILED') {
          const failure = await describeFailedJob(jobId)
          if (isCurrent()) fail('The analysis job', jobId, failure)
          return
        }
        refreshJobDetails(jobId)
        if (Date.now() - startedAt > POLL_WINDOW_MS) {
          fail('Polling the job', jobId, { kind: 'poll-timeout', detail: `still ${status} after ${POLL_WINDOW_MINUTES} minutes` })
          return
        }
        setPhase('polling')
        setError(null)
        setStatusMessage(PROGRESS_COPY[status])
        pollTimeout.current = window.setTimeout(tick, POLL_INTERVAL_MS)
      } catch (caught) {
        if (!isCurrent()) return
        handleFailure('Polling the job', fromException(caught))
      }
    }
    await tick()
  }, [describeFailedJob, fail, finishWithAnalysis, refreshJobDetails, stopPolling])

  /**
   * Submits a repository and starts polling in the background.
   * Resolves to the new job ID once the backend accepts it, or null otherwise.
   */
  const submit = useCallback(async (rawUrl) => {
    const cleanUrl = (rawUrl || '').trim()
    const validation = validateRepositoryUrl(cleanUrl)
    if (!validation.isValid) {
      fail('Validating the URL', null, { kind: 'invalid-url', detail: validation.message })
      return null
    }
    stopPolling()
    activeJobIdRef.current = null
    setSubmittedUrl(cleanUrl)
    setPhase('submitting')
    setStatusMessage('Submitting the repository…')
    setError(null)
    setAnalysis(null)
    setJob(null)
    setJobDetails(null)
    try {
      const payload = await submitRepository(cleanUrl)
      if (!payload.success) {
        fail('Submitting the repository', null, fromPayload(payload, 'submit'))
        return null
      }
      const jobId = payload.data?.jobId
      if (typeof jobId !== 'string' || !jobId) {
        fail('Submitting the repository', null, { kind: 'bad-response', status: payload.httpStatus, detail: 'submit response has no jobId' })
        return null
      }
      activeJobIdRef.current = jobId
      setJob({ jobId, repositoryUrl: cleanUrl, status: payload.data.status || 'QUEUED', createdAt: payload.data.createdAt || new Date().toISOString(), startedAt: payload.data.startedAt, completedAt: payload.data.completedAt })
      setStatusMessage(PROGRESS_COPY.QUEUED)
      refreshJobDetails(jobId)
      pollJob(jobId)
      return jobId
    } catch (caught) {
      fail('Submitting the repository', null, fromException(caught))
      return null
    }
  }, [fail, pollJob, refreshJobDetails, stopPolling])

  /** Starts tracking an existing job, e.g. when an analysis link is opened directly. */
  const load = useCallback((jobId) => {
    stopPolling()
    activeJobIdRef.current = jobId
    setSubmittedUrl('')
    setPhase('polling')
    setStatusMessage('Loading the report…')
    setError(null)
    setAnalysis(null)
    setJob({ jobId })
    setJobDetails(null)
    refreshJobDetails(jobId)
    pollJob(jobId)
  }, [pollJob, refreshJobDetails, stopPolling])

  /** Re-checks the current job from the start, e.g. after a network error or a polling timeout. */
  const retry = useCallback(() => {
    if (activeJobIdRef.current) load(activeJobIdRef.current)
  }, [load])

  return { submittedUrl, phase, statusMessage, error, analysis, job, jobDetails, submit, load, retry }
}
