import { describe, expect, it } from 'vitest'
import { parseIstInput, toIstInput } from '@/lib/ist'

describe('India time in the admin date boxes', () => {
  it('reads 8:00 PM as 8:00 PM India time (14:30 UTC)', () => {
    expect(parseIstInput('2026-12-22T20:00')?.toISOString()).toBe('2026-12-22T14:30:00.000Z')
  })
  it('shows a stored moment back in India time', () => {
    expect(toIstInput(new Date('2026-12-22T14:30:00.000Z'))).toBe('2026-12-22T20:00')
  })
  it('keeps midnight as 00:00 and the same day', () => {
    expect(toIstInput(parseIstInput('2027-01-14T00:00') as Date)).toBe('2027-01-14T00:00')
  })
  it('round-trips any value', () => {
    for (const v of ['2026-12-06T20:00', '2026-12-31T23:59', '2027-03-01T05:30']) expect(toIstInput(parseIstInput(v) as Date)).toBe(v)
  })
  it('rejects nonsense', () => {
    expect(parseIstInput('soon')).toBeNull()
  })
})
