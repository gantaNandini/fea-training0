'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { db } from '@/lib/db'
import { assertAdmin, errorResult, type ActionResult } from '@/lib/admin/guard'
import { dummySchedule } from '@/lib/elearning-schedule'

/**
 * Gives every course its own placeholder E-learning date (2nd and 4th Thursday-Friday of each month,
 * starting Feb 2027). A course that already has a date is skipped and a taken date is not used twice,
 * so it is safe to click twice. Every date can be edited or deleted afterwards in the list below the button.
 */
export async function addDummyElearningSchedule(): Promise<ActionResult<{ added: number }>> {
  try {
    await assertAdmin()
    const courses = await db.course.findMany({
      where: { status: { in: ['PUBLISHED', 'UPCOMING'] } },
      orderBy: { createdAt: 'asc' },
      select: { title: true },
    })
    if (courses.length === 0) return { ok: false, error: 'Add at least one course first. The dates use the course names.' }

    const slots = dummySchedule(2027, 2, 2028, 12)
    const existing = await db.event.findMany({ where: { kind: 'BATCH' }, select: { title: true, startsAt: true } })
    const haveTitle = new Set(existing.map((e) => e.title))
    const usedTime = new Set(existing.map((e) => e.startsAt.getTime()))

    const todo = courses.filter((c) => !haveTitle.has(c.title))
    const free = slots.filter((s) => !usedTime.has(s.startsAt.getTime()))
    const count = Math.min(todo.length, free.length)
    if (count === 0) return { ok: true, added: 0, message: 'Every course already has a date.' }

    const rows = []
    for (let i = 0; i < count; i++) {
      rows.push({
        kind: 'BATCH',
        title: todo[i].title,
        summary: 'Date to be confirmed.',
        startsAt: free[i].startsAt,
        endsAt: free[i].endsAt,
        location: 'Online',
        active: true,
      })
    }

    await db.event.createMany({ data: rows })
    revalidateTag('content')
    revalidateTag('events')
    revalidatePath('/upcoming-courses')
    revalidatePath('/admin/events')
    return { ok: true, added: rows.length, message: rows.length + ' dates added.' }
  } catch (e) {
    return errorResult(e)
  }
}
