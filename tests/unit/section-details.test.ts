import { describe, expect, it } from 'vitest'
import { sectionInput } from '@/lib/admin/course-schema'

describe('section description and topics', () => {
  it('keeps the description and the topics in order', () => {
    const r = sectionInput.parse({ title: 'Module 20', description: '  A full assessment.  ', topics: [' Introduction ', 'Crack Geometry'], lessons: [] })
    expect(r.description).toBe('A full assessment.')
    expect(r.topics).toEqual(['Introduction', 'Crack Geometry'])
  })

  it('works when nothing is filled in (old courses)', () => {
    const r = sectionInput.parse({ title: 'Section 1', lessons: [] })
    expect(r.description).toBeNull()
    expect(r.topics).toEqual([])
  })

  it('turns an empty description into null', () => {
    expect(sectionInput.parse({ title: 'S', description: '   ', topics: [], lessons: [] }).description).toBeNull()
  })

  it('rejects a description that is too long', () => {
    expect(sectionInput.safeParse({ title: 'S', description: 'x'.repeat(3001), topics: [], lessons: [] }).success).toBe(false)
  })
})
