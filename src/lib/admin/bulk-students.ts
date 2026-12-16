/**
 * Reads a pasted list of students for "Add many students".
 * Each line may be just an email, or a name and an email in any order:
 *   murali@gmail.com
 *   Murali, murali@gmail.com
 *   3  David Garcia  david@gmail.com
 * Typing slips such as "name@ gmail.com" (a space after the @) are repaired.
 */

export interface ParsedStudent {
  email: string
  name: string | null
}

export interface ParseResult {
  students: ParsedStudent[]
  /** Lines that have no email address in them. */
  bad: string[]
}

const EMAIL_RE = /([A-Za-z0-9._%+'-]+)\s*@\s*([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/

export function parseStudentLines(text: string): ParseResult {
  const byEmail = new Map<string, ParsedStudent>()
  const bad: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    // a serial number at the start of the line ("13  name ...") is not part of the name
    const line = raw.replace(/^\s*\d+[\s.)\t,]+(?=\S)/, '').trim()
    if (!line) continue
    const m = EMAIL_RE.exec(line)
    if (!m) {
      bad.push(raw.trim().slice(0, 80))
      continue
    }
    const email = (m[1] + '@' + m[2]).toLowerCase()
    const rest = line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length)
    const name = rest.replace(/[,;|\t]+/g, ' ').replace(/\s+/g, ' ').replace(/^[-\s]+|[-\s]+$/g, '').slice(0, 100) || null
    const seen = byEmail.get(email)
    if (!seen) byEmail.set(email, { email, name })
    else if (!seen.name && name) seen.name = name
  }
  return { students: [...byEmail.values()], bad }
}

/** A readable name for a new account when the list has no name: "murali.june1984@x.com" -> "Murali June". */
export function deriveName(email: string): string {
  const local = email.split('@')[0] ?? ''
  const words = local
    .replace(/[._+-]+/g, ' ')
    .replace(/\d+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
  const name = words.join(' ').slice(0, 100)
  return name.length >= 2 ? name : 'Student'
}
