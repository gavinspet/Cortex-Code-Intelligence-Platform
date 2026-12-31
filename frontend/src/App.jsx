import { useCallback, useEffect, useMemo, useState } from 'react'
import { validateRepositoryUrl } from './lib/format.js'
import { PROFILE_LINKS, PROJECT_LINKS } from './lib/links.js'
import { useAnalysisJob } from './hooks/useAnalysisJob.js'
import { navigate, parseHash, useHashRoute } from './hooks/useHashRoute.js'
import { useTheme } from './hooks/useTheme.js'
import { pageTitle, useDocumentTitle } from './hooks/useDocumentTitle.js'
import { NavBar } from './components/NavBar.jsx'
import { PageHeader } from './components/ui.jsx'
import { BrandLogo, CortexMark } from './components/BrandIcons.jsx'
import { AuthorByline } from './components/AuthorByline.jsx'
import { ServerWakeBanner } from './components/ServerWakeBanner.jsx'
import { EXAMPLE_REPOSITORY, HomePage } from './pages/Home.jsx'
import { AnalysisPage } from './pages/Analysis.jsx'
import { ArchitecturePage } from './pages/Architecture.jsx'
import { SystemPage } from './pages/System.jsx'

// Contact details (formerly the Contact page). LinkedIn and GitHub live in the author byline.
const FOOTER_CONTACTS = [
  { id: 'email', label: 'kartick.ghosh.dev@gmail.com', href: PROFILE_LINKS.email },
  { id: 'github', label: 'Found a bug? Open an issue', href: PROJECT_LINKS.issues },
]

function FooterContactLink({ id, label, href }) {
  const external = !href.startsWith('mailto:')
  return (
    <a className="footer-contact-link" href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      <BrandLogo id={id} />
      {label}
      {external ? <span className="sr-only"> (opens in a new tab)</span> : null}
    </a>
  )
}

function Footer() {
  return (
    <footer id="site-footer" className="footer-shell" tabIndex={-1}>
      <div className="footer-brand">
        <CortexMark size={32} />
        <div><p className="footer-title">Cortex</p><p className="footer-copy">Asynchronous analysis of public repositories.</p></div>
      </div>
      <div className="footer-links"><a href={PROJECT_LINKS.repo} target="_blank" rel="noopener noreferrer">Source</a><a href={PROJECT_LINKS.health} target="_blank" rel="noopener noreferrer">Health</a><a href={PROJECT_LINKS.metrics} target="_blank" rel="noopener noreferrer">Metrics</a></div>
      <section className="footer-contact" aria-labelledby="footer-contact-title">
        <h2 id="footer-contact-title" className="footer-contact-title">Contact</h2>
        <ul className="footer-contact-list">
          {FOOTER_CONTACTS.map((contact) => <li key={contact.href}><FooterContactLink {...contact} /></li>)}
        </ul>
      </section>
      <AuthorByline className="footer-byline" />
    </footer>
  )
}

function NotFoundPage() {
  useDocumentTitle(pageTitle('Not found'))
  return (
    <PageHeader title="Page not found" description="The page you requested does not exist.">
      <p><a className="text-link" href="#/">Go to the home page</a></p>
    </PageHeader>
  )
}

export default function App() {
  const route = useHashRoute()
  const [theme, setTheme] = useTheme()
  const [url, setUrl] = useState(EXAMPLE_REPOSITORY)
  const urlValidation = useMemo(() => validateRepositoryUrl(url), [url])
  const analysisJob = useAnalysisJob()
  const { job, phase, submit, load } = analysisJob

  // Opening #/analysis/{jobId} directly (refresh, bookmark, shared link) starts tracking that job.
  const routeJobId = route.name === 'analysis' ? route.jobId : null
  useEffect(() => {
    if (routeJobId && routeJobId !== job?.jobId && phase !== 'submitting') load(routeJobId)
  }, [routeJobId, job?.jobId, phase, load])

  const submitUrl = useCallback(async (repositoryUrl) => {
    const jobId = await submit(repositoryUrl)
    // Only redirect if the user is still on Home when the job is accepted.
    if (jobId && parseHash(window.location.hash).name === 'home') navigate(`/analysis/${jobId}`)
  }, [submit])

  // "Analyse again" from a report: back to Home with the URL filled in, so submission errors show next to the form.
  const reanalyse = useCallback((repositoryUrl) => {
    setUrl(repositoryUrl)
    navigate('/')
    submitUrl(repositoryUrl)
  }, [submitUrl])

  const handleSubmit = useCallback((event) => {
    event.preventDefault()
    submitUrl(url)
  }, [submitUrl, url])

  // Old #/contact links land on Home and bring the footer (contact details) into view.
  useEffect(() => {
    if (!route.scrollTo) return
    const target = document.getElementById(route.scrollTo)
    if (!target) return
    target.scrollIntoView({ block: 'end' })
    target.focus({ preventScroll: true })
  }, [route])

  let page
  switch (route.name) {
    case 'home':
      page = <HomePage url={url} setUrl={setUrl} validation={urlValidation} onSubmit={handleSubmit} onRetrySubmit={() => submitUrl(url)} analysisJob={analysisJob} />
      break
    case 'analysis':
      page = <AnalysisPage jobId={route.jobId} analysisJob={analysisJob} onReanalyse={reanalyse} />
      break
    case 'architecture':
      page = <ArchitecturePage />
      break
    case 'system':
      page = <SystemPage analysisJob={analysisJob} />
      break
    default:
      page = <NotFoundPage />
  }

  return (
    <div className="app-shell">
      <NavBar routeName={route.name} theme={theme} onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
        <ServerWakeBanner />
      </NavBar>
      <main className="page-shell" role="main">
        {page}
      </main>
      <Footer />
    </div>
  )
}
