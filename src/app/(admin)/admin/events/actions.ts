'use server'

import { revalidatePath, revalidateTag } from 'next/cache'
import { db } from '@/lib/db'
import { assertAdmin, errorResult, type ActionResult } from '@/lib/admin/guard'
import { dummySchedule } from '@/lib/elearning-schedule'

/**
 * Adds placeholder E-learning dates (2nd and 4th Thursday-Friday, Feb to Dec 2027), using the
 * existing courses in turn. Safe to click twice: a date that already exists is not added again.
 * Every date can be edited or deleted afterwards in the list below the button.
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

    const slots = dummySchedule(2027, 2, 2027, 12)
    const existing = await db.event.findMany({
      where: { kind: 'BATCH', startsAt: { gte: slots[0].startsAt } },
      select: { title: true, startsAt: true },
    })
    const have = new Set(existing.map((e) => e.title + '|' + e.startsAt.getTime()))

    const rows: Array<{ kind: string; title: string; summary: string; startsAt: Date; endsAt: Date; location: string; active: boolean }> = []
    slots.forEach((slot, i) => {
      const title = courses[i % courses.length].title
      if (have.has(title + '|' + slot.startsAt.getTime())) return
      rows.push({ kind: 'BATCH', title, summary: 'Date to be confirmed.', startsAt: slot.startsAt, endsAt: slot.endsAt, location: 'Online', active: true })
    })
    if (rows.length === 0) return { ok: true, added: 0, message: 'These dates are already added.' }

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
