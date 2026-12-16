'use server'

import bcrypt from 'bcryptjs'
import { revalidatePath, revalidateTag } from 'next/cache'
import { db } from '@/lib/db'
import { assertAdmin, errorResult, type ActionResult } from '@/lib/admin/guard'
import { deriveName, parseStudentLines } from '@/lib/admin/bulk-students'
import { emailSchema, nameSchema, passwordSchema } from '@/lib/utils/validation'

export interface BulkStudentRow {
  email: string
  name: string
  status: 'created' | 'existing'
  /** courses the student was newly enrolled in just now */
  enrolled: number
  /** courses the student already had */
  alreadyEnrolled: number
  note?: string
}

const MAX_PER_BATCH = 40

/**
 * Admin only. Adds many students in one go: creates a STUDENT account for every email that has none
 * (all with the one password typed here) and enrols everybody in the chosen courses.
 * An email that already has an account keeps its own password, name and role; it is only enrolled.
 */
export async function bulkEnrolStudents(input: {
  text: string
  courseIds: string[]
  password: string
}): Promise<ActionResult<{ rows: BulkStudentRow[]; bad: string[] }>> {
  try {
    await assertAdmin()

    const courseIds = [...new Set((input.courseIds ?? []).filter(Boolean))]
    if (courseIds.length === 0) return { ok: false, error: 'Choose at least one course.' }
    const found = await db.course.findMany({ where: { id: { in: courseIds } }, select: { id: true } })
    if (found.length !== courseIds.length) {
      return { ok: false, error: 'One of the chosen courses was not found. Refresh the page and try again.' }
    }

    const parsed = parseStudentLines(input.text ?? '')
    const bad = [...parsed.bad]
    const students = parsed.students.filter((s) => {
      if (emailSchema.safeParse(s.email).success) return true
      bad.push(s.email)
      return false
    })
    if (students.length === 0) return { ok: false, error: 'Paste at least one valid email address.' }
    if (students.length > MAX_PER_BATCH) {
      return { ok: false, error: 'Please add at most ' + MAX_PER_BATCH + ' students at a time.' }
    }

    const existing = await db.user.findMany({
      where: { email: { in: students.map((s) => s.email) } },
      select: { id: true, email: true, name: true, role: true },
    })
    const byEmail = new Map(existing.map((u) => [u.email.toLowerCase(), u]))

    // The password is only needed (and only checked) when at least one new account has to be made.
    let passwordHash: string | null = null
    if (students.some((s) => !byEmail.has(s.email))) {
      const pw = passwordSchema.safeParse(input.password ?? '')
      if (!pw.success) return { ok: false, error: pw.error.issues[0].message }
      passwordHash = await bcrypt.hash(pw.data, 12)
    }

    const rows: BulkStudentRow[] = []
    for (const s of students) {
      let user = byEmail.get(s.email)
      let status: BulkStudentRow['status'] = 'existing'
      if (!user) {
        const asked = nameSchema.safeParse(s.name ?? deriveName(s.email))
        const name = asked.success ? asked.data : deriveName(s.email)
        try {
          user = await db.user.create({
            data: { name, email: s.email, passwordHash, role: 'STUDENT', emailVerified: new Date() },
            select: { id: true, email: true, name: true, role: true },
          })
          status = 'created'
        } catch (e) {
          // someone else created the same email a moment ago: use that account
          const again = await db.user.findUnique({
            where: { email: s.email },
            select: { id: true, email: true, name: true, role: true },
          })
          if (!again) throw e
          user = again
        }
      }
      const made = await db.enrollment.createMany({
        data: courseIds.map((courseId) => ({ userId: user.id, courseId })),
        skipDuplicates: true,
      })
      await db.cartItem.deleteMany({ where: { userId: user.id, courseId: { in: courseIds } } })
      rows.push({
        email: s.email,
        name: user.name ?? s.name ?? deriveName(s.email),
        status,
        enrolled: made.count,
        alreadyEnrolled: courseIds.length - made.count,
        note: user.role !== 'STUDENT' ? 'This account is ' + user.role + ', not a student.' : undefined,
      })
    }

    revalidateTag('courses')
    revalidatePath('/my-courses')
    revalidatePath('/admin/enrolments')

    const created = rows.filter((r) => r.status === 'created').length
    const enrolments = rows.reduce((n, r) => n + r.enrolled, 0)
    return {
      ok: true,
      message: created + ' new account(s), ' + (rows.length - created) + ' existing, ' + enrolments + ' enrolment(s) added.',
      rows,
      bad,
    }
  } catch (e) {
    return errorResult(e)
  }
}
