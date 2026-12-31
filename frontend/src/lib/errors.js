// User-facing explanations for analysis errors. The hook (useAnalysisJob) classifies a failure into an
// error object { kind, status?, detail?, failureReason?, attempt? }; this module turns it into copy.
// `detail` holds the raw backend/developer message and is logged, never shown as the explanation.

export const POLL_WINDOW_MINUTES = 10

// Reasons come from the worker's dead-letter record (GET /jobs/{id}/details → reliability.failureReason).
const FAILURE_REASONS = {
  clone_non_retryable_failure: {
    title: 'The repository could not be cloned',
    message: 'Git reported that the repository does not exist or needs credentials. Cortex can only analyse public repositories, so check that the URL is correct and the repository is public.',
    retry: false,
  },
  invalid_repository_url: {
    title: 'The repository URL was rejected',
    message: 'The worker rejected this repository URL, so the job was stopped without retrying.',
    retry: false,
  },
  clone_file_size_limit: {
    title: 'The repository contains a file that is too large',
    message: 'A file in this repository is larger than the clone size limit, so the clone was stopped.',
    retry: false,
  },
}

function failedJobCopy(error) {
  const known = FAILURE_REASONS[error.failureReason]
  if (known) return { ...known, actions: known.retry ? ['reanalyse', 'home'] : ['home'] }
  if (error.failureReason === 'max_retry_exceeded') {
    const attempts = typeof error.attempt === 'number' ? `${error.attempt} attempts` : 'several attempts'
    return {
      title: `The analysis failed after ${attempts}`,
      message: 'Every attempt ended in an error, so the job was stopped. This is often temporary, for example a slow clone or a network problem with the Git host. You can start a new analysis.',
      actions: ['reanalyse', 'home'],
    }
  }
  return {
    title: 'The analysis failed',
    message: 'The job ended in a failed state on the server. Starting a new analysis may work; if it keeps failing, the repository may be too large or not supported.',
    actions: ['reanalyse', 'home'],
  }
}

export function describeError(error) {
  if (!error) return null
  switch (error.kind) {
    case 'invalid-url':
      return { tone: 'danger', title: 'Check the repository URL', message: error.detail, actions: [] }
    case 'rejected-url':
      return {
        tone: 'danger',
        title: 'Repository URL not accepted',
        message: 'The API only accepts public repository URLs such as https://github.com/owner/repository or https://gitlab.com/group/project.',
        actions: [],
      }
    case 'busy':
      return {
        tone: 'warning',
        title: 'Cortex is busy',
        message: 'The analysis queue is full right now, so new jobs are not being accepted. Try again in a minute.',
        actions: ['retry'],
      }
    case 'network':
      return {
        tone: 'danger',
        title: 'Cannot reach the Cortex server',
        message: 'The request did not get a response. The server may be restarting or your connection may have dropped. Try again in a few seconds.',
        actions: ['retry'],
      }
    case 'server':
      return {
        tone: 'danger',
        title: 'The server had a problem',
        message: `The API returned an error${error.status ? ` (HTTP ${error.status})` : ''}. Try again in a moment.`,
        actions: ['retry'],
      }
    case 'job-not-found':
      return {
        tone: 'neutral',
        title: 'Report not found',
        message: 'There is no analysis job with this ID. The link may be incomplete, or the report was cleared when the server restarted, because reports are not stored permanently.',
        actions: ['home'],
      }
    case 'analysis-missing':
      return {
        tone: 'neutral',
        title: 'Results are no longer available',
        message: 'The job finished, but its results could not be loaded. They may have been cleared when the server restarted.',
        actions: ['reanalyse', 'home'],
      }
    case 'poll-timeout':
      return {
        tone: 'warning',
        title: 'Still running',
        message: `This analysis has been running for more than ${POLL_WINDOW_MINUTES} minutes, so automatic updates have stopped. The job may still finish.`,
        actions: ['retry'],
      }
    case 'job-failed':
      return { tone: 'danger', ...failedJobCopy(error) }
    default:
      return {
        tone: 'danger',
        title: 'Unexpected response from the server',
        message: 'The API returned data this page does not recognise, so it stopped instead of showing something wrong. Try again; if it keeps happening, please open an issue.',
        actions: ['retry', 'issue'],
      }
  }
}
