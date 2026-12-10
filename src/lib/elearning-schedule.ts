/**
 * Placeholder dates for the E-learning page: the 2nd and 4th Thursday of every month,
 * each running Thursday to Friday. All dates are midnight in India time (IST).
 */
const IST_OFFSET_MS = 330 * 60 * 1000

/** Midnight (India time) of a calendar day, as a Date. */
export function istMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day) - IST_OFFSET_MS)
}

/** Day of the month (1-31) of the nth Thursday (n starts at 1) of a month (month 1-12). */
export function nthThursday(year: number, month: number, n: number): number {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay() // 0 = Sunday
  const firstThursday = 1 + ((4 - firstWeekday + 7) % 7)
  return firstThursday + (n - 1) * 7
}

export interface ScheduleSlot {
  startsAt: Date
  endsAt: Date
}

/** Every 2nd and 4th Thursday-to-Friday between two months (both included), oldest first. */
export function dummySchedule(fromYear: number, fromMonth: number, toYear: number, toMonth: number): ScheduleSlot[] {
  const slots: ScheduleSlot[] = []
  let y = fromYear
  let m = fromMonth
  while (y < toYear || (y === toYear && m <= toMonth)) {
    for (const n of [2, 4]) {
      const d = nthThursday(y, m, n)
      slots.push({ startsAt: istMidnight(y, m, d), endsAt: istMidnight(y, m, d + 1) })
    }
    m += 1
    if (m > 12) {
      m = 1
      y += 1
    }
  }
  return slots
}
