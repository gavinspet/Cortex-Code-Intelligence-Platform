import { API } from './api.js'

export const PROFILE_LINKS = {
  github: 'https://github.com/gavinspet',
  linkedin: 'https://www.linkedin.com/in/kartick-kumar-ghosh/',
  email: 'mailto:kartick.ghosh.dev@gmail.com',
}

export const PROJECT_LINKS = {
  repo: 'https://github.com/gavinspet/Cortex-Code-Intelligence-Platform',
  issues: 'https://github.com/gavinspet/Cortex-Code-Intelligence-Platform/issues',
  health: `${API}/health`,
  metrics: `${API}/metrics`,
}

// Example repository for the Home page "Try example" button and default input.
// TEMPORARY: switch back to PROJECT_LINKS.repo (Cortex itself) once the backend's
// detector analyzes Cortex's own repository correctly.
export const EXAMPLE_REPO_URL = 'https://github.com/gabime/spdlog'
