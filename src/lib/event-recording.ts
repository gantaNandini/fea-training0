import { youtubeId } from '@/lib/video/youtube'

/**
 * A finished webinar can keep its recording. The admin pastes a link (a YouTube link, public or unlisted).
 * `embed` is set when the link is a YouTube video (shown in a player on the page); `href` is any other web link
 * (shown as a "Watch the recording" button). Anything that is not a web link gives null.
 */
export function recordingLinks(url: string | null | undefined): { embed: string | null; href: string } | null {
  const raw = (url ?? '').trim()
  if (!raw) return null
  let href: string
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    href = u.toString()
  } catch {
    return null
  }
  const id = youtubeId(href)
  return { embed: id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1` : null, href }
}
