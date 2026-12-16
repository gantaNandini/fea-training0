import { describe, expect, it, vi, beforeEach } from 'vitest'
import bcrypt from 'bcryptjs'
import { deriveName, parseStudentLines } from '@/lib/admin/bulk-students'

const h = vi.hoisted(() => ({
  users: new Map<string, { id: string; email: string; name: string | null; role: string; passwordHash: string | null }>(),
  enrolled: new Set<string>(),
  admin: { ok: true },
  seq: 0,
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock('@/lib/admin/guard', () => ({
  assertAdmin: async () => {
    if (!h.admin.ok) throw new Error('FORBIDDEN')
    return { id: 'admin1', role: 'ADMIN' }
  },
  errorResult: (e: unknown) =>
    e instanceof Error && e.message === 'FORBIDDEN'
      ? { ok: false as const, error: 'You are not allowed to do this.' }
      : { ok: false as const, error: 'Something went wrong. Please try again.' },
}))
vi.mock('@/lib/db', () => ({
  db: {
    course: { findMany: async (a: { where: { id: { in: string[] } } }) => a.where.id.in.filter((id) => id.startsWith('c')).map((id) => ({ id })) },
    user: {
      findMany: async (a: { where: { email: { in: string[] } } }) => [...h.users.values()].filter((u) => a.where.email.in.includes(u.email)),
      findUnique: async (a: { where: { email: string } }) => h.users.get(a.where.email) ?? null,
      create: async (a: { data: { email: string; name: string; role: string; passwordHash: string | null } }) => {
        const u = { id: 'u' + ++h.seq, email: a.data.email, name: a.data.name, role: a.data.role, passwordHash: a.data.passwordHash }
        h.users.set(u.email, u)
        return u
      },
    },
    enrollment: {
      createMany: async (a: { data: { userId: string; courseId: string }[] }) => {
        let count = 0
        for (const d of a.data) {
          const k = d.userId + ':' + d.courseId
          if (!h.enrolled.has(k)) { h.enrolled.add(k); count++ }
        }
        return { count }
      },
    },
    cartItem: { deleteMany: async () => ({ count: 0 }) },
  },
}))

import { bulkEnrolStudents } from '@/app/(admin)/admin/bulk-students-action'

describe('parseStudentLines', () => {
  it('reads emails, names and serial numbers from the real list', () => {
    const r = parseStudentLines(
      [
        '1\tMurali\tmurali.june1984@gmail.com\tComplete Course',
        'urmeet Singh  singhgurmeet133@gmail.com',
        ' vs_rect@yahoo.com',
        'Bhaskarpilla1986@ gmail.com',
        'Shravan_bhandari83@yahoo.co.in',
        'Chandrakant Sawant, Chandsun145@gmail.com',
      ].join('\n'),
    )
    expect(r.bad).toEqual([])
    expect(r.students.map((s) => s.email)).toEqual([
      'murali.june1984@gmail.com',
      'singhgurmeet133@gmail.com',
      'vs_rect@yahoo.com',
      'bhaskarpilla1986@gmail.com',
      'shravan_bhandari83@yahoo.co.in',
      'chandsun145@gmail.com',
    ])
    expect(r.students[1].name).toBe('urmeet Singh')
    expect(r.students[5].name).toBe('Chandrakant Sawant')
    expect(r.students[2].name).toBeNull()
  })

  it('keeps one entry per email and fills in a missing name', () => {
    const r = parseStudentLines('a@x.com\nA Person a@x.com\nA@X.COM')
    expect(r.students).toEqual([{ email: 'a@x.com', name: 'A Person' }])
  })

  it('reports lines without an email and ignores blank lines', () => {
    const r = parseStudentLines('\n   \nno email here\nok@x.com')
    expect(r.bad).toEqual(['no email here'])
    expect(r.students).toHaveLength(1)
  })

  it('makes a readable name from an email', () => {
    expect(deriveName('murali.june1984@gmail.com')).toBe('Murali June')
    expect(deriveName('nirav.npp@gmail.com')).toBe('Nirav Npp')
    expect(deriveName('1984@gmail.com')).toBe('Student')
  })
})

describe('bulkEnrolStudents', () => {
  beforeEach(() => {
    h.users.clear()
    h.enrolled.clear()
    h.admin.ok = true
    h.seq = 0
  })

  it('creates new accounts with the one password and enrols them in every chosen course', async () => {
    const res = await bulkEnrolStudents({ text: 'natraj, n@x.com\nrampradeep90@x.com', courseIds: ['c1', 'c2'], password: 'Shared@12345' })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.rows.map((r) => [r.email, r.status, r.enrolled])).toEqual([['n@x.com', 'created', 2], ['rampradeep90@x.com', 'created', 2]])
    const u = h.users.get('n@x.com')!
    expect(u.role).toBe('STUDENT')
    expect(u.name).toBe('natraj')
    expect(await bcrypt.compare('Shared@12345', u.passwordHash!)).toBe(true)
    expect(h.users.get('rampradeep90@x.com')!.name).toBe('Rampradeep')
  })

  it('never changes an existing account, it only enrols it', async () => {
    h.users.set('old@x.com', { id: 'uOld', email: 'old@x.com', name: 'Old Name', role: 'STUDENT', passwordHash: 'THEIR-OWN-HASH' })
    const res = await bulkEnrolStudents({ text: 'old@x.com', courseIds: ['c1'], password: '' })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.rows[0]).toMatchObject({ status: 'existing', enrolled: 1, alreadyEnrolled: 0, name: 'Old Name' })
    expect(h.users.get('old@x.com')!.passwordHash).toBe('THEIR-OWN-HASH')
  })

  it('is safe to run twice', async () => {
    const input = { text: 'a@x.com', courseIds: ['c1', 'c2'], password: 'Shared@12345' }
    await bulkEnrolStudents(input)
    const again = await bulkEnrolStudents(input)
    expect(again.ok).toBe(true)
    if (!again.ok) return
    expect(again.rows[0]).toMatchObject({ status: 'existing', enrolled: 0, alreadyEnrolled: 2 })
    expect(h.users.size).toBe(1)
  })

  it('makes one account when an email is listed twice', async () => {
    const res = await bulkEnrolStudents({ text: 'm@x.com\nMurali m@x.com', courseIds: ['c1'], password: 'Shared@12345' })
    expect(res.ok).toBe(true)
    expect(h.users.size).toBe(1)
  })

  it('refuses a short password only when a new account is needed', async () => {
    const bad = await bulkEnrolStudents({ text: 'new@x.com', courseIds: ['c1'], password: 'short' })
    expect(bad).toEqual({ ok: false, error: 'Password must be at least 8 characters' })
    expect(h.users.size).toBe(0)
  })

  it('refuses when no course is chosen, a course is unknown, the list is empty or too long', async () => {
    expect((await bulkEnrolStudents({ text: 'a@x.com', courseIds: [], password: 'Shared@12345' })).ok).toBe(false)
    expect((await bulkEnrolStudents({ text: 'a@x.com', courseIds: ['nope'], password: 'Shared@12345' })).ok).toBe(false)
    expect((await bulkEnrolStudents({ text: 'just words', courseIds: ['c1'], password: 'Shared@12345' })).ok).toBe(false)
    const many = Array.from({ length: 41 }, (_, i) => 's' + i + '@x.com').join('\n')
    expect((await bulkEnrolStudents({ text: many, courseIds: ['c1'], password: 'Shared@12345' })).ok).toBe(false)
    expect(h.users.size).toBe(0)
  })

  it('is for admins only', async () => {
    h.admin.ok = false
    const res = await bulkEnrolStudents({ text: 'a@x.com', courseIds: ['c1'], password: 'Shared@12345' })
    expect(res).toEqual({ ok: false, error: 'You are not allowed to do this.' })
    expect(h.users.size).toBe(0)
  })
})
