import { durationBetween, formatDuration, parseRepoFromUrl } from '../lib/format.js'
import { AnalysisReport } from '../components/AnalysisReport.jsx'
import { ErrorPanel, LoadingSkeleton, PageHeader, StatusBadge } from '../components/ui.jsx'
import { pageTitle, useDocumentTitle } from '../hooks/useDocumentTitle.js'

export function AnalysisPage({ jobId, analysisJob, onReanalyse }) {
  const { job, phase, statusMessage, error, analysis, submittedUrl, retry } = analysisJob
  const isCurrentJob = job?.jobId === jobId
  const repositoryUrl = submittedUrl || job?.repositoryUrl
  const repo = parseRepoFromUrl(repositoryUrl)
  // Same condition as the page heading: name the repository once this job's URL is known.
  useDocumentTitle(pageTitle('Report', isCurrentJob ? repo?.fullName : null))
  const isLoading = !isCurrentJob || phase === 'submitting' || phase === 'polling'
  const hasError = isCurrentJob && phase === 'error'
  // The loading panel and error panel carry the status; the header only names the job.
  const duration = isCurrentJob ? durationBetween(job?.createdAt, job?.completedAt) : null

  return (
    <>
      <PageHeader
        eyebrow="Analysis report"
        title={isCurrentJob && repo ? repo.fullName : 'Repository analysis'}
      >
        <p className="page-meta">
          {isCurrentJob && job?.status ? <StatusBadge status={job.status} /> : null}
          <span>Job <span className="mono">{jobId}</span></span>
          {duration !== null ? <span>Duration {formatDuration(duration)}</span> : null}
          <a className="text-link" href="#/system">Processing details</a>
        </p>
      </PageHeader>
      {hasError ? (
        <ErrorPanel error={error} onRetry={retry} onReanalyse={repositoryUrl ? () => onReanalyse(repositoryUrl) : undefined} />
      ) : null}
      {isLoading ? <LoadingSkeleton phase={phase} message={isCurrentJob ? statusMessage : null} /> : null}
      {isCurrentJob && analysis ? <AnalysisReport key={jobId} analysis={analysis} submittedUrl={repositoryUrl} /> : null}
    </>
  )
}
