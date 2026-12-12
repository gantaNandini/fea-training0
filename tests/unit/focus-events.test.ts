import { describe, expect, it } from 'vitest'
import { pickFocusEvents } from '@/lib/focus-events'
import type { EventDTO } from '@/lib/events'

const ev = (id: string, kind: string, start: string, end: string | null = null): EventDTO => ({
  id, kind, title: id, summary: null, description: null, startsAt: start, endsAt: end, location: null, link: null,
  documentUrl: null, recordingUrl: null, image: null, seatLimit: null,
})
const NOW = new Date('2026-12-12T04:00:00Z').getTime()

describe('pickFocusEvents', () => {
  const w1 = ev('w1', 'WEBINAR', '2026-12-06T14:30:00Z', '2026-12-06T16:00:00Z')
  const w2 = ev('w2', 'WEBINAR', '2026-12-22T14:30:00Z', '2026-12-22T16:00:00Z')
  const ws = ev('ws', 'WORKSHOP', '2027-01-13T18:30:00Z', '2027-01-17T18:30:00Z')
  it('shows the finished webinar, the next webinar and the workshop in date order', () => {
    expect(pickFocusEvents([ws, w2, w1], NOW).map((e) => e.id)).toEqual(['w1', 'w2', 'ws'])
  })
  it('drops a finished event after 3 months', () => {
    const old = ev('old', 'WEBINAR', '2026-08-01T14:30:00Z', '2026-08-01T16:00:00Z')
    expect(pickFocusEvents([old, w2, ws], NOW).map((e) => e.id)).toEqual(['w2', 'ws'])
  })
  it('ignores course batches and conferences', () => {
    expect(pickFocusEvents([ev('b', 'BATCH', '2027-02-04T00:00:00Z'), ev('c', 'CONFERENCE', '2027-02-04T00:00:00Z'), w2], NOW).map((e) => e.id)).toEqual(['w2'])
  })
  it('keeps upcoming ones ahead of finished ones when there are many', () => {
    const w3 = ev('w3', 'WEBINAR', '2027-02-01T14:30:00Z')
    expect(pickFocusEvents([w1, w2, ws, w3], NOW).map((e) => e.id)).toEqual(['w2', 'ws', 'w3'])
  })
})
