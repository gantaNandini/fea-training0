import Link from 'next/link'
import { CalendarDays, GraduationCap, PlayCircle } from 'lucide-react'
import { SectionHeader } from '@/components/shared/SectionHeader'
import { PlaceholderArt } from '@/components/shared/PlaceholderArt'
import { ButtonLink } from '@/components/ui/button'
import { getAllEvents, getUpcomingCourses } from '@/lib/data/events'
import { fmtRange, fmtTime, isUpcoming, kindLabel } from '@/lib/events'
import { pickFocusEvents } from '@/lib/focus-events'
import { recordingLinks } from '@/lib/event-recording'

/** Registration for the January workshop closes at the end of 12 Jan 2027 (India time). */
const REGISTRATION_CLOSES = new Date('2027-01-12T23:59:59+05:30').getTime()

/**
 * Home page: the recent and upcoming webinars and the workshop, side by side, each with its banner.
 * A finished webinar shows "Watch the recording". An upcoming one shows "Register now" and, when it has
 * a video, "Watch the preview". Finished events stay for 3 months, then they only live on the Events page.
 */
export async function FocusEvents() {
  const [events, courses] = await Promise.all([getAllEvents(), getUpcomingCourses()])
  const picked = pickFocusEvents(events)
  const soon = courses.slice(0, 2)
  if (picked.length === 0 && soon.length === 0) return null

  return (
    <section className="py-10 md:py-14" aria-labelledby="coming-up-heading" data-testid="coming-up">
      <div className="container-page">
        <SectionHeader
          id="coming-up-heading"
          title="Webinars and workshop"
          subtitle="Watch the recording of a finished webinar for free, or register for the next ones."
          linkHref="/events"
          linkLabel="All events"
        />
        {picked.length > 0 ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {picked.map((e) => {
              const upcoming = isUpcoming(e)
              const video = recordingLinks(e.recordingUrl)
              const registrable = upcoming && (e.kind === 'WEBINAR' || e.kind === 'WORKSHOP')
              const timed = e.kind === 'WEBINAR' && fmtTime(e.startsAt) !== '00:00'
              const when = `${fmtRange(e.startsAt, e.endsAt)}${timed ? ` \u00b7 ${fmtTime(e.startsAt)}${e.endsAt ? `\u2013${fmtTime(e.endsAt)}` : ''} IST` : ''}`
              const online = e.kind === 'WEBINAR' || /online/i.test(e.location ?? '')
              return (
                <article key={e.id} className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm">
                  <Link href={`/events/${e.id}`} className="relative block aspect-[16/9] bg-muted" aria-label={e.title}>
                    <PlaceholderArt src={e.image} alt={e.title} fill sizes="(min-width: 1024px) 400px, 100vw" className="object-cover object-top" />
                    <span className="absolute left-3 top-3 rounded-full bg-plum-700 px-3 py-1 text-xs font-semibold text-white">{kindLabel(e.kind)}</span>
                    <span className={`absolute right-3 top-3 max-w-[70%] rounded-full px-3 py-1 text-center text-xs font-semibold leading-tight text-white ${upcoming ? 'bg-emerald-600' : 'bg-slate-700'}`}>
                      {upcoming ? (e.kind === 'WORKSHOP' && Date.now() < REGISTRATION_CLOSES ? 'Registration open \u00b7 closes 12th Jan' : 'Upcoming') : video ? 'Recording available' : 'Completed'}
                    </span>
                  </Link>
                  <div className="flex flex-1 flex-col gap-3 p-5">
                    <h3 className="font-display text-lg font-bold leading-snug">
                      <Link href={`/events/${e.id}`} className="hover:text-link">{e.title}</Link>
                    </h3>
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {when}
                      {e.kind === 'WORKSHOP' && e.location ? ` \u00b7 ${e.location}` : online ? ' \u00b7 Online' : ''}
                    </p>
                    {e.summary ? <p className="line-clamp-3 text-sm">{e.summary}</p> : null}
                    <div className="mt-auto flex flex-wrap gap-2 pt-1">
                      {registrable ? <ButtonLink href={`/events/${e.id}#register`}>Register now</ButtonLink> : null}
                      {!upcoming && video ? (
                        <ButtonLink href={`/events/${e.id}#recording`}>
                          <PlayCircle className="h-4 w-4" aria-hidden="true" /> Watch the recording
                        </ButtonLink>
                      ) : null}
                      {upcoming && video ? (
                        <ButtonLink href={`/events/${e.id}#recording`} variant="outline">
                          <PlayCircle className="h-4 w-4" aria-hidden="true" /> Watch the preview
                        </ButtonLink>
                      ) : null}
                      {!registrable && !video ? <ButtonLink href={`/events/${e.id}`} variant="outline">View details</ButtonLink> : null}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        ) : null}
        {soon.length > 0 ? (
          <ul className="mt-6 divide-y divide-border rounded-xl border border-border bg-card">
            {soon.map((c) => (
              <li key={c.id}>
                <Link href={`/courses/${c.slug}`} className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-muted">
                  <GraduationCap className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="shrink-0 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-semibold">Upcoming course</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{c.title}</span>
                  <span className="shrink-0 rounded-md border border-border px-3 py-1.5 text-sm font-semibold">View course</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  )
}
