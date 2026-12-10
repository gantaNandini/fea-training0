import Link from 'next/link'
import { Card, PageHeader } from '@/components/admin/ui'
import { RecordManager } from '@/components/admin/RecordManager'
import { DummyScheduleButton } from '@/components/admin/DummyScheduleButton'
import { listRecords } from '@/lib/admin/records.server'

export const metadata = { title: 'Events and course batches' }

export default async function EventsAdminPage() {
  const records = await listRecords('event')
  return (
    <>
      <PageHeader
        title="Events and course batches"
        actions={<Link href="/admin/events/registrations" className="rounded-md bg-adm-accent px-3 py-2 text-sm font-semibold text-white">View registrations</Link>}
      />
      <Card title="Add events (conferences, workshops, webinars) and E-learning dates">
        <p className="mb-4 max-w-2xl text-sm text-slate-600">
          Items with type <strong>Course batch</strong> appear on the <em>E-learning</em> page as dated sessions; everything else appears under <em>Events</em>.
          Past events move to the “Past events” list automatically. Courses with status <strong>Upcoming</strong> also appear on the E-learning page as cards.
        </p>
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-3">
          <DummyScheduleButton />
          <span className="text-xs text-slate-600">Gives every course its own date: the 2nd and 4th Thursday and Friday of each month, from Feb 2027. You can edit or delete any date below.</span>
        </div>
        <RecordManager model="event" records={records} />
      </Card>
    </>
  )
}
