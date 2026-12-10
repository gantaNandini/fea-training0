import type { Metadata } from 'next'
import Link from 'next/link'
import { Clock } from 'lucide-react'
import { PageHero } from '@/components/shared/PageHero'
import { PlaceholderArt } from '@/components/shared/PlaceholderArt'
import { getAllEvents, getUpcomingCourses, type UpcomingCourseDTO } from '@/lib/data/events'
import { fmtRange, isUpcoming, type EventDTO } from '@/lib/events'
import { buildMetadata } from '@/lib/utils/seo'
import { messages } from '@/lib/messages'

export const metadata: Metadata = buildMetadata({
  title: 'E-learning',
  description: 'Upcoming e-learning sessions and new e-learning courses.',
  path: '/upcoming-courses',
})

const levelLabel = {
  BEGINNER: messages.course.levelBeginner,
  INTERMEDIATE: messages.course.levelIntermediate,
  ADVANCED: messages.course.levelAdvanced,
} as const

/** Day, month and year of a date in India time, for the date tile. */
function tileParts(iso: string) {
  const d = new Date(iso)
  const opts = { timeZone: 'Asia/Kolkata' } as const
  return {
    day: d.toLocaleDateString('en-GB', { ...opts, day: 'numeric' }),
    month: d.toLocaleDateString('en-GB', { ...opts, month: 'short' }),
    year: d.toLocaleDateString('en-GB', { ...opts, year: 'numeric' }),
  }
}

function SessionTile({ e }: { e: EventDTO }) {
  const t = tileParts(e.startsAt)
  return (
    <article className="reveal flex min-h-[9.5rem] overflow-hidden border border-border bg-card">
      <div className="flex w-28 shrink-0 flex-col items-center justify-center bg-plum-900 px-2 py-4 text-white" aria-hidden="true">
        <span className="font-display text-5xl font-bold leading-none">{t.day}</span>
        <span className="mt-2 text-xl font-semibold">{t.month}</span>
        <span className="text-sm">{t.year}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="flex-1 px-4 pt-3 font-display text-base font-medium leading-snug">
          <Link href={'/events/' + e.id} className="hover:text-link">
            <span className="sr-only">{fmtRange(e.startsAt, e.endsAt) + ': '}</span>
            {e.title}
          </Link>
        </h3>
        <p className="bg-slate-500 px-4 py-2 text-sm font-medium text-white">E-learning</p>
      </div>
    </article>
  )
}

function CourseCard({ c }: { c: UpcomingCourseDTO }) {
  return (
    <article className="reveal card-lift flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div className="relative aspect-[16/9] bg-muted">
        <PlaceholderArt
          src={c.thumbnail}
          alt={c.title}
          fill
          sizes="(min-width: 1024px) 400px, 100vw"
          className="object-cover"
        />
        <span className="absolute left-3 top-3 rounded-full bg-amber-500 px-3 py-1 text-xs font-semibold text-white">
          Coming soon
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <h3 className="font-display text-lg font-bold leading-snug">
          <Link href={'/courses/' + c.slug} className="hover:text-link">
            {c.title}
          </Link>
        </h3>
        <p className="text-sm text-muted-foreground">
          {levelLabel[c.level]}
          {c.durationHours ? (
            <span className="ml-3 inline-flex items-center gap-1">
              <Clock className="h-4 w-4" aria-hidden="true" />
              {c.durationHours} hrs
            </span>
          ) : null}
        </p>
        <p className="line-clamp-3 text-sm">{c.shortDescription}</p>
        <Link
          href={'/courses/' + c.slug}
          className="mt-auto inline-flex min-h-11 items-center font-semibold text-link underline-offset-4 hover:underline"
        >
          View details
        </Link>
      </div>
    </article>
  )
}

export default async function UpcomingCoursesPage() {
  const [allCourses, events] = await Promise.all([getUpcomingCourses(), getAllEvents()])
  // Cards are shown only for courses that have their own picture. The dated sessions above list every course.
  const courses = allCourses.filter((c) => Boolean(c.thumbnail))
  const sessions = events.filter((e) => e.kind === 'BATCH' && isUpcoming(e))

  return (
    <>
      <PageHero title="E-learning" subtitle="Upcoming e-learning sessions and new courses." />
      <div className="container-page space-y-12 py-10 md:py-14">
        {sessions.length > 0 ? (
          <section aria-labelledby="sessions-heading">
            <h2 id="sessions-heading" className="mb-6 text-2xl">Upcoming sessions</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {sessions.map((e) => (
                <SessionTile key={e.id} e={e} />
              ))}
            </div>
          </section>
        ) : null}
        {courses.length > 0 ? (
          <section aria-labelledby="courses-heading">
            {sessions.length > 0 ? <h2 id="courses-heading" className="mb-6 text-2xl">Courses coming soon</h2> : null}
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {courses.map((c) => (
                <CourseCard key={c.id} c={c} />
              ))}
            </div>
          </section>
        ) : null}
        {sessions.length === 0 && courses.length === 0 ? (
          <p className="text-muted-foreground">No e-learning sessions are scheduled at the moment. Check back soon.</p>
        ) : null}
      </div>
    </>
  )
}
