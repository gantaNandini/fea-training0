import { youtubeId } from '@/lib/video/youtube'

/**
 * The video of an event. Before the event it is a short promo; after the webinar it is the recording.
 * The admin pastes ONE link:
 *  - a YouTube link (public or unlisted): `embed` is set and the page shows the YouTube player;
 *  - a video file kept on this website, like /videos/webinar-2.mp4: `file` is set and the page plays it directly;
 *  - any other web link: `href` only, shown as a "Watch" button.
 * Anything else gives null.
 */
export function recordingLinks(url: string | null | undefined): { embed: string | null; file: string | null; href: string } | null {
  const raw = (url ?? '').trim()
  if (!raw) return null
  if (/^\/(?!\/)[A-Za-z0-9/_.-]+\.(mp4|m4v|webm)$/i.test(raw) && !raw.includes('..')) return { embed: null, file: raw, href: raw }
  let href: string
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    href = u.toString()
  } catch {
    return null
  }
  const id = youtubeId(href)
  return { embed: id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1` : null, file: null, href }
}
