import { useSyncExternalStore } from 'react'
import { isServerWaking, subscribeServerWaking } from '../lib/api.js'

export const SERVER_WAKE_MESSAGE = 'Waking up the server — free hosting sleeps when idle, this takes a few seconds.'

// The live region stays mounted (empty when idle) so screen readers announce the message when it appears.
export function ServerWakeBanner() {
  const waking = useSyncExternalStore(subscribeServerWaking, isServerWaking)
  return (
    <div className="server-wake" role="status">
      {waking ? (
        <p className="server-wake-banner">
          <span className="server-wake-dot" aria-hidden="true" />
          {SERVER_WAKE_MESSAGE}
        </p>
      ) : null}
    </div>
  )
}
