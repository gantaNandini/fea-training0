/**
 * Turns an instructor biography typed as plain text into simple blocks for display.
 * A line like **Technical Expertise** is a heading, lines starting with "- " are bullets,
 * a blank line separates paragraphs, and **word** inside a sentence is bold.
 * The result is rendered as React elements (never as raw HTML), so nothing typed here can inject markup.
 */
export type BioBlock =
  | { kind: 'paragraph'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'list'; items: string[] }

const HEADING = /^\*\*(.+?)\*\*:?$/
const BULLET = /^[-•]\s+(.*)$/

export function parseBio(raw: string | null | undefined): BioBlock[] {
  const blocks: BioBlock[] = []
  let items: string[] | null = null
  const flush = () => {
    if (items) blocks.push({ kind: 'list', items })
    items = null
  }
  for (const line of (raw ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const t = line.trim()
    if (!t) {
      flush()
      continue
    }
    const bullet = BULLET.exec(t)
    if (bullet) {
      if (!items) items = []
      items.push(bullet[1] ?? '')
      continue
    }
    flush()
    const heading = HEADING.exec(t)
    blocks.push(heading ? { kind: 'heading', text: (heading[1] ?? '').trim() } : { kind: 'paragraph', text: t })
  }
  flush()
  return blocks
}

/** Splits "a **b** c" into [{a}, {b, bold}, {c}]. */
export function splitBold(text: string): { text: string; bold: boolean }[] {
  return text
    .split(/\*\*(.+?)\*\*/g)
    .map((part, i) => ({ text: part, bold: i % 2 === 1 }))
    .filter((p) => p.text !== '')
}

/** True when a stored biography is HTML (older entries), so it is cleaned and shown as HTML instead. */
export const looksLikeHtml = (s: string): boolean => /<\/?(p|br|ul|ol|li|h[1-6]|strong|b|em|i|a|div|span)\b[^>]*>/i.test(s)

/** Plain one-line version (markers removed), used for the short preview. */
export const plainBio = (s: string): string => s.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
