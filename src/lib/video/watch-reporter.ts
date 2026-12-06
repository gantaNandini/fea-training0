import { PlayTracker } from './youtube'

/**
 * Sends the played ranges of a lesson to /api/lessons/:id/watch. The server (not the browser) decides when the
 * video counts as watched (90 %).
 */
export function createWatchReporter(
  lessonId: string,
  tracker: PlayTracker,
  opts: { getDuration: () => number; onCompleted?: () => void },
) {
  let inFlight = false
  return async function flush(useBeacon = false): Promise<boolean> {
    if (!tracker.hasPending() || inFlight) return false
    const ranges = tracker.take()
    const body = JSON.stringify({ ranges, duration: Math.round(opts.getDuration() || 0) })
    if (useBeacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      navigator.sendBeacon(`/api/lessons/${lessonId}/watch`, new Blob([body], { type: 'application/json' }))
      return false
    }
    inFlight = true
    try {
      const res = await fetch(`/api/lessons/${lessonId}/watch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      })
      if (res.ok) {
        const j = (await res.json()) as { videoCompleted?: boolean }
        if (j.videoCompleted) {
          opts.onCompleted?.()
          return true
        }
      } else if (res.status !== 422) {
        tracker.restore(ranges)
      }
    } catch {
      tracker.restore(ranges)
    } finally {
      inFlight = false
    }
    return false
  }
}
