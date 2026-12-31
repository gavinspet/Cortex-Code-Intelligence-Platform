// Mirrors backend/include/utils/UrlValidator.h so users get a specific message before submitting.
// The backend remains the authority; anything it still rejects is reported as a 400.
const MAX_URL_LENGTH = 512
const MAX_SEGMENT_LENGTH = 100
const MAX_GITLAB_SEGMENTS = 20
const GITHUB_HOSTS = ['github.com', 'www.github.com']
const EXAMPLE_URL = 'https://github.com/owner/repository'

const isValidSegment = (segment) =>
  segment.length > 0 && segment.length <= MAX_SEGMENT_LENGTH && !segment.startsWith('-') && /^[A-Za-z0-9._-]+$/.test(segment) && !/^\.+$/.test(segment)

const isValidGitHubOwner = (owner) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(owner)

export function validateRepositoryUrl(rawUrl) {
  const invalid = (message) => ({ isValid: false, message })
  const value = (rawUrl || '').trim()
  if (!value) return invalid('Enter a repository URL to continue.')
  if (value.length > MAX_URL_LENGTH) return invalid('That URL is too long for a repository URL.')
  if (/[^\x21-\x7e]/.test(value)) return invalid('Remove spaces and non-ASCII characters from the URL.')

  const scheme = value.slice(0, 8).toLowerCase()
  if (scheme !== 'https://') {
    if (value.slice(0, 7).toLowerCase() === 'http://') return invalid('Use https:// instead of http://.')
    return invalid(`Use a full URL, for example ${EXAMPLE_URL}.`)
  }

  const rest = value.slice(8)
  const slash = rest.indexOf('/')
  const host = (slash === -1 ? rest : rest.slice(0, slash)).toLowerCase()
  if (host.includes('@') || host.includes(':')) return invalid('Remove the username, password or port from the URL.')
  const isGitHub = GITHUB_HOSTS.includes(host)
  if (!isGitHub && host !== 'gitlab.com') return invalid('Cortex supports public repositories on github.com and gitlab.com.')

  let path = slash === -1 ? '' : rest.slice(slash + 1)
  if (/[?#]/.test(path)) return invalid('Remove the query string or #fragment from the URL.')
  if (path.endsWith('/')) path = path.slice(0, -1)
  if (path.length > 4 && path.endsWith('.git')) path = path.slice(0, -4)
  const segments = path.split('/')
  if (segments.length < 2 || segments.some((segment) => segment === '')) {
    return invalid(isGitHub ? `Include the owner and repository name, for example ${EXAMPLE_URL}.` : 'Include the group and project name, for example https://gitlab.com/group/project.')
  }
  if (!segments.every(isValidSegment)) return invalid('The repository path contains characters that are not allowed.')
  if (isGitHub) {
    if (segments.length !== 2) return invalid(`Use the repository's main URL, for example ${EXAMPLE_URL}, without /tree/… or other sub-pages.`)
    if (!isValidGitHubOwner(segments[0])) return invalid('That is not a valid GitHub owner name.')
  } else if (segments.length > MAX_GITLAB_SEGMENTS) {
    return invalid('GitLab paths can have at most 20 groups and subgroups.')
  }

  return { isValid: true, message: '' }
}

export function parseRepoFromUrl(rawUrl) {
  if (!rawUrl) return null
  try {
    const url = new URL(rawUrl)
    const parts = url.pathname.replace(/\.git$/, '').split('/').filter(Boolean)
    if (parts.length >= 2) {
      return {
        owner: parts[0],
        name: parts[1],
        fullName: `${parts[0]}/${parts[1]}`,
        githubLink: `${url.protocol}//${url.host}/${parts[0]}/${parts[1]}`,
      }
    }
  } catch {
    return null
  }
  return null
}

export function formatNumber(value, fallback = 'Unavailable') {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : fallback
}

export function formatPercent(value, digits = 0) {
  if (typeof value !== 'number' || Number.isNaN(value)) return 'Unavailable'
  return `${value.toFixed(digits)}%`
}

export function formatDate(value) {
  if (!value) return 'Unavailable'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unavailable' : date.toLocaleString()
}

export function durationBetween(startValue, endValue) {
  if (!startValue || !endValue) return null
  const start = new Date(startValue).getTime()
  const end = new Date(endValue).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null
  return end - start
}

export function formatDuration(durationMs) {
  if (typeof durationMs !== 'number' || Number.isNaN(durationMs) || durationMs < 0) return 'Unavailable'
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`
  const seconds = durationMs / 1000
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)} s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ${Math.round(seconds % 60)}s`
}
