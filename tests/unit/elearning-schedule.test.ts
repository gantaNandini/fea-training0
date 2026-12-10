import { describe, expect, it } from 'vitest'
import { dummySchedule, nthThursday, istMidnight } from '@/lib/elearning-schedule'
import { fmtDate } from '@/lib/events'

describe('elearning dummy schedule', () => {
  it('finds the 2nd and 4th Thursday of Feb 2027', () => {
    expect(nthThursday(2027, 2, 2)).toBe(11)
    expect(nthThursday(2027, 2, 4)).toBe(25)
  })

  it('makes 22 slots from Feb to Dec 2027', () => {
    expect(dummySchedule(2027, 2, 2027, 12)).toHaveLength(22)
  })

  it('every slot is Thursday to Friday in India time', () => {
    for (const s of dummySchedule(2027, 2, 2027, 12)) {
      const start = new Date(s.startsAt.getTime() + 330 * 60 * 1000)
      expect(start.getUTCDay()).toBe(4)
      expect(s.endsAt.getTime() - s.startsAt.getTime()).toBe(24 * 3600 * 1000)
    }
  })

  it('shows the right calendar day on the website (India time)', () => {
    const first = dummySchedule(2027, 2, 2027, 12)[0]
    expect(fmtDate(first.startsAt.toISOString())).toBe('11 Feb 2027')
    expect(fmtDate(first.endsAt.toISOString())).toBe('12 Feb 2027')
  })

  it('rolls over the year', () => {
    const s = dummySchedule(2027, 12, 2028, 1)
    expect(s).toHaveLength(4)
    expect(s[0].startsAt.getTime()).toBe(istMidnight(2027, 12, 9).getTime())
  })
})
