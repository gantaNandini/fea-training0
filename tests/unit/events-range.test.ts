import { describe, expect, it } from 'vitest'
import { fmtRange } from '@/lib/events'

describe('fmtRange', () => {
  it('writes a same-month range short', () => {
    expect(fmtRange('2027-01-14T04:00:00Z', '2027-01-18T12:00:00Z')).toBe('14\u201318 Jan 2027')
  })
  it('keeps both dates when the months differ', () => {
    expect(fmtRange('2027-01-30T04:00:00Z', '2027-02-02T12:00:00Z')).toBe('30 Jan 2027 \u2013 2 Feb 2027')
  })
  it('shows one date for a one-day event', () => {
    expect(fmtRange('2026-12-22T14:30:00Z', '2026-12-22T16:00:00Z')).toBe('22 Dec 2026')
  })
})
