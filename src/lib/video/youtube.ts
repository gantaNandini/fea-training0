/** Helpers for playing a YouTube video with watch tracking (the lock needs to know what was really watched). */

/** The 11-character video id from any YouTube link or embed URL, or null if it is not a YouTube link. */
export function youtubeId(ref: string | null | undefined): string | null {
  if (!ref) return null
  try {
    const u = new URL(ref)
    const host = u.hostname.replace(/^www\./, '')
    let id: string | null = null
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0] ?? null
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'm.youtube.com') {
      if (u.pathname === '/watch') id = u.searchParams.get('v')
      else {
        const m = /^\/(?:embed|shorts|live|v)\/([^/?]+)/.exec(u.pathname)
        id = m?.[1] ?? null
      }
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
  } catch {
    return null
  }
}

/**
 * Remembers which seconds were genuinely PLAYED. Call tick() on a regular timer with the player's current
 * time. Time that is skipped over (seeking forward) or spent paused is never counted, so the 90 % rule
 * means "watched", not "reached the end".
 */
export class PlayTracker {
  private last: number | null = null
  private pending: [number, number][] = []

  /** maxStep: the largest forward move (in seconds) between two ticks that still counts as normal playing. */
  constructor(private readonly maxStep = 3) {}

  tick(currentTime: number, playing: boolean): void {
    if (!playing || !Number.isFinite(currentTime)) {
      this.last = null
      return
    }
    const prev = this.last
    this.last = currentTime
    if (prev === null || currentTime <= prev || currentTime - prev > this.maxStep) return
    const a = Math.floor(prev)
    const b = Math.ceil(currentTime)
    if (b <= a) return
    const tail = this.pending[this.pending.length - 1]
    if (tail && a <= tail[1]) tail[1] = Math.max(tail[1], b)
    else this.pending.push([a, b])
  }

  /** Forget the last position (the viewer paused, seeked or the tab was hidden). */
  break(): void {
    this.last = null
  }

  hasPending(): boolean {
    return this.pending.length > 0
  }

  /** Returns the ranges collected so far and clears them. */
  take(): [number, number][] {
    const r = this.pending
    this.pending = []
    return r
  }

  /** Puts ranges back after a failed send so they are not lost. */
  restore(ranges: [number, number][]): void {
    this.pending = [...ranges, ...this.pending]
  }
}
