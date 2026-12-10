'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { btn } from './ui'
import { addDummyElearningSchedule } from '@/app/(admin)/admin/events/actions'

/** One click adds the placeholder E-learning dates. Each one can be edited or deleted in the list below. */
export function DummyScheduleButton() {
  const router = useRouter()
  const [busy, setBusy] = React.useState(false)

  async function run() {
    if (!window.confirm('Give every course its own placeholder date (2nd and 4th Thursday and Friday, from Feb 2027)?')) return
    setBusy(true)
    const res = await addDummyElearningSchedule()
    setBusy(false)
    if (res.ok) {
      toast.success(res.message ?? 'Done.')
      router.refresh()
    } else toast.error(res.error)
  }

  return (
    <button type="button" className={btn('outline', 'sm')} onClick={run} disabled={busy}>
      {busy ? 'Adding dates...' : 'Add placeholder E-learning dates'}
    </button>
  )
}
