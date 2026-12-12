/**
 * The date-time boxes in Admin mean INDIA time (IST, UTC+05:30), whatever time zone the server runs in.
 * Without this, "8:00 PM" typed in Admin was saved as 8:00 PM UTC and shown on the site as 1:30 AM the next day.
 */
const IST = 'Asia/Kolkata'
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/

/** "2026-12-22T20:00" (a datetime-local value) -> the real moment, read as India time. Other formats are read as they are. */
export function parseIstInput(s: string): Date | null {
  const v = s.trim()
  const m = LOCAL.exec(v)
  const d = m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? '00'}+05:30`) : new Date(v)
  return Number.isNaN(d.getTime()) ? null : d
}

/** A moment -> the value a datetime-local box shows, in India time. */
export function toIstInput(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: IST, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  )
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}
