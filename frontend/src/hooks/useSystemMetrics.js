import { useCallback, useEffect, useState } from 'react'
import { ApiError, fetchMetricsText, fetchSystemSummary } from '../lib/api.js'
import { parsePrometheusMetrics } from '../lib/metrics.js'

const REFRESH_INTERVAL_MS = 15000

// Short, user-facing reason; full details go to the console for developers.
function describeFailure(source, error) {
  console.warn(`[cortex] ${source} request failed:`, error)
  if (error instanceof ApiError && error.kind === 'network') return 'the server could not be reached'
  if (error instanceof ApiError && error.status) return `the server answered HTTP ${error.status}`
  return 'the response was not in the expected format'
}

export function useSystemMetrics() {
  const [metricsState, setMetricsState] = useState({ data: null, error: '', lastUpdated: '' })
  const [systemState, setSystemState] = useState({ data: null, error: '', lastUpdated: '' })

  const refreshMetrics = useCallback(async () => {
    try {
      const text = await fetchMetricsText()
      const parsed = parsePrometheusMetrics(text)
      if (!parsed.sampleCount) throw new Error('metrics response contained no samples')
      setMetricsState({ data: parsed, error: '', lastUpdated: new Date().toISOString() })
    } catch (error) {
      const reason = describeFailure('Metrics', error)
      setMetricsState((current) => ({ data: current.data, error: `Metrics ${current.data ? 'could not be refreshed, so the values below may be out of date' : 'could not be loaded'}: ${reason}.`, lastUpdated: current.lastUpdated }))
    }
  }, [])

  const refreshSystemSummary = useCallback(async () => {
    try {
      const payload = await fetchSystemSummary()
      if (!payload.success || !payload.data || typeof payload.data !== 'object') {
        throw new Error(payload.message || 'system summary has no data object')
      }
      setSystemState({ data: payload.data, error: '', lastUpdated: new Date().toISOString() })
    } catch (error) {
      const reason = describeFailure('System summary', error)
      setSystemState((current) => ({ data: current.data, error: `The system summary ${current.data ? 'could not be refreshed, so the values below may be out of date' : 'could not be loaded'}: ${reason}.`, lastUpdated: current.lastUpdated }))
    }
  }, [])

  useEffect(() => {
    refreshMetrics()
    refreshSystemSummary()
    const timer = window.setInterval(() => {
      refreshMetrics()
      refreshSystemSummary()
    }, REFRESH_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [refreshMetrics, refreshSystemSummary])

  return { metricsState, systemState, refreshMetrics, refreshSystemSummary }
}
