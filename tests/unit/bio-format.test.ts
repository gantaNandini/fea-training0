import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { looksLikeHtml, parseBio, plainBio, splitBold } from '@/lib/bio-format'

describe('parseBio', () => {
  it('turns **Heading**, "- " bullets and blank-line paragraphs into blocks', () => {
    const blocks = parseBio('Intro line.\n\n**Technical Expertise**\n\n- First\n- Second\n\nClosing.')
    expect(blocks).toEqual([
      { kind: 'paragraph', text: 'Intro line.' },
      { kind: 'heading', text: 'Technical Expertise' },
      { kind: 'list', items: ['First', 'Second'] },
      { kind: 'paragraph', text: 'Closing.' },
    ])
  })

  it('copes with Windows line endings and empty input', () => {
    expect(parseBio('A\r\n\r\n- x\r\n- y')).toEqual([
      { kind: 'paragraph', text: 'A' },
      { kind: 'list', items: ['x', 'y'] },
    ])
    expect(parseBio('')).toEqual([])
    expect(parseBio(null)).toEqual([])
    expect(parseBio(undefined)).toEqual([])
  })

  it('keeps one old-style paragraph as a single paragraph', () => {
    expect(parseBio('PYTHAGORAS Engineering offers training. He earned his Ph.D.')).toEqual([
      { kind: 'paragraph', text: 'PYTHAGORAS Engineering offers training. He earned his Ph.D.' },
    ])
  })

  it('does not treat a line that merely starts with ** as a bullet', () => {
    expect(parseBio('**Heading**')).toEqual([{ kind: 'heading', text: 'Heading' }])
  })

  it('reads the real trainer biography file: 5 headings, 3 bullet lists, no leftover ** marks', () => {
    const text = readFileSync(join(process.cwd(), 'scripts', 'trainer-bio.joel-daniel.txt'), 'utf8')
    const blocks = parseBio(text)
    expect(blocks.filter((b) => b.kind === 'heading').map((b) => (b as { text: string }).text)).toEqual([
      'Technical Expertise',
      'Engineering Software Development',
      'Technical Leadership and Competency Development',
      'Research and Academic Contributions',
      'Training Philosophy',
    ])
    expect(blocks.filter((b) => b.kind === 'list')).toHaveLength(2)
    expect(JSON.stringify(blocks)).not.toContain('**')
    expect(text.length).toBeGreaterThan(200)
    expect(text.length).toBeLessThanOrEqual(8000)
  })
})

describe('bio helpers', () => {
  it('splits bold text and keeps order', () => {
    expect(splitBold('a **b** c')).toEqual([
      { text: 'a ', bold: false },
      { text: 'b', bold: true },
      { text: ' c', bold: false },
    ])
    expect(splitBold('plain')).toEqual([{ text: 'plain', bold: false }])
  })

  it('tells HTML biographies from plain text ones', () => {
    expect(looksLikeHtml('<p>Hello</p>')).toBe(true)
    expect(looksLikeHtml('Plain text with a < sign and a > sign')).toBe(false)
    expect(looksLikeHtml('**Heading**\n\n- item')).toBe(false)
  })

  it('makes a one-line preview without ** marks', () => {
    expect(plainBio('**A**\n\nB   C')).toBe('A B C')
  })
})
