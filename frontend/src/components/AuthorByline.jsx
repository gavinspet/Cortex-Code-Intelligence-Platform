import { PROFILE_LINKS } from '../lib/links.js'
import { BrandLogo } from './BrandIcons.jsx'
import { cn } from './ui.jsx'

// "Built by Kartick Kumar Ghosh · C++ backend engineer" with a GitHub icon link.
// Two non-breaking groups, so narrow screens wrap between name and role only.
export function AuthorByline({ className }) {
  return (
    <p className={cn('author-byline', className)}>
      <span className="author-byline-group">
        Built by{' '}
        <a className="author-byline-name" href={PROFILE_LINKS.linkedin} target="_blank" rel="noopener noreferrer">
          Kartick Kumar Ghosh<span className="sr-only"> on LinkedIn (opens in a new tab)</span>
        </a>
      </span>
      <span className="author-byline-group">
        <span className="author-byline-sep" aria-hidden="true">·</span>
        C++ backend engineer
        <a
          className="author-byline-icon"
          href={PROFILE_LINKS.github}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Kartick Kumar Ghosh on GitHub (opens in a new tab)"
          title="GitHub"
        >
          <BrandLogo id="github" />
        </a>
      </span>
    </p>
  )
}
