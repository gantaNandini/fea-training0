import type { EventDTO } from '@/lib/events'

const DAY = 24 * 3600 * 1000

/**
 * The webinars and workshops shown on the home page. Upcoming ones come first (soonest first), then the most recent
 * finished ones fill the rest. A finished one stays for 3 months and then lives only on the Events page.
 * Returned in date order (oldest first), so a finished webinar sits before the next ones.
 */
export function pickFocusEvents(events: EventDTO[], now = Date.now(), max = 3, recentDays = 90): EventDTO[] {
  const own = events.filter((e) => e.kind === 'WEBINAR' || e.kind === 'WORKSHOP')
  const endOf = (e: EventDTO) => new Date(e.endsAt ?? e.startsAt).getTime()
  const startOf = (e: EventDTO) => new Date(e.startsAt).getTime()
  const upcoming = own.filter((e) => endOf(e) + DAY > now).sort((a, b) => startOf(a) - startOf(b))
  const recent = own
    .filter((e) => endOf(e) + DAY <= now && endOf(e) + recentDays * DAY >= now)
    .sort((a, b) => startOf(b) - startOf(a))
  const chosen = [...upcoming.slice(0, max), ...recent].slice(0, max)
  return chosen.sort((a, b) => startOf(a) - startOf(b))
}
