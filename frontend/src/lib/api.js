const getApiUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL
  if (envUrl) return envUrl
  if (typeof window !== 'undefined' && window.location.hostname.includes('vercel.app')) {
    return 'https://cortex-code-intelligence-platform.onrender.com'
  }
  return 'http://localhost:8080'
}

export const API = getApiUrl()

const jobPath = (jobId) => encodeURIComponent(jobId)

// The production backend runs on Render's free tier, which sleeps when idle; the first request after
// that can take 10–50 s. Once any request has been pending this long the UI shows a "waking up" notice.
export const SLOW_REQUEST_MS = 3000

let pendingRequests = 0
let serverWaking = false
const wakingListeners = new Set()

function setServerWaking(next) {
  if (serverWaking === next) return
  serverWaking = next
  wakingListeners.forEach((listener) => listener())
}

export function subscribeServerWaking(listener) {
  wakingListeners.add(listener)
  return () => wakingListeners.delete(listener)
}

export const isServerWaking = () => serverWaking

/**
 * Thrown when a request cannot produce a usable payload.
 * kind: 'network' (no response at all), 'server' (HTTP 5xx without a JSON body),
 * 'bad-response' (a response that is not the JSON object the client expects).
 */
export class ApiError extends Error {
  constructor(kind, message, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
  }
}

// Every API call (including reading its body) goes through here. The notice turns on when any request
// passes SLOW_REQUEST_MS and stays on until no request is pending, so overlapping requests cannot hide it
// while one is still waiting. It turns off as soon as the last request settles, successfully or not.
async function request(path, read, init) {
  pendingRequests += 1
  const slowTimer = window.setTimeout(() => setServerWaking(true), SLOW_REQUEST_MS)
  try {
    let response
    try {
      response = await fetch(`${API}${path}`, init)
    } catch (error) {
      throw new ApiError('network', `Could not reach ${API}${path}: ${error?.message || 'network error'}`)
    }
    return await read(response)
  } finally {
    window.clearTimeout(slowTimer)
    pendingRequests -= 1
    if (pendingRequests === 0) setServerWaking(false)
  }
}

// Returns the JSON object with a non-enumerable `httpStatus`, so callers can tell 400/404/429 apart.
async function readJson(response) {
  let payload = null
  try {
    payload = await response.json()
  } catch {
    // Handled below: a proxy error page or an empty body is not JSON.
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    const kind = response.status >= 500 ? 'server' : 'bad-response'
    throw new ApiError(kind, `HTTP ${response.status} from ${response.url || 'the API'} did not contain a JSON object`, response.status)
  }
  Object.defineProperty(payload, 'httpStatus', { value: response.status })
  return payload
}

async function readText(response) {
  if (!response.ok) throw new ApiError(response.status >= 500 ? 'server' : 'bad-response', `HTTP ${response.status} from ${response.url || 'the API'}`, response.status)
  return response.text()
}

let warmUpRequest = null

/** Wakes a sleeping backend early. Sent at most once per page load; failures are ignored. */
export function warmUpServer() {
  warmUpRequest ??= request('/health', () => undefined, { cache: 'no-store' }).catch(() => {})
  return warmUpRequest
}

export function submitRepository(repositoryUrl) {
  return request('/repositories', readJson, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repositoryUrl }),
  })
}

export function fetchJob(jobId) {
  return request(`/jobs/${jobPath(jobId)}`, readJson)
}

export function fetchJobDetails(jobId) {
  return request(`/jobs/${jobPath(jobId)}/details`, readJson)
}

export function fetchAnalysis(jobId) {
  return request(`/analysis/${jobPath(jobId)}`, readJson)
}

export function fetchMetricsText() {
  return request('/metrics', readText)
}

export function fetchSystemSummary() {
  return request('/system/summary', readJson)
}
