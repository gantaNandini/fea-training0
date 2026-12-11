import { describe, expect, it } from 'vitest'
import { recordingLinks } from '@/lib/event-recording'

describe('recordingLinks', () => {
  it('turns a YouTube link into a privacy-friendly embed', () => {
    const r = recordingLinks('https://youtu.be/dQw4w9WgXcQ')
    expect(r?.embed).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1')
    expect(r?.href).toContain('youtu.be')
  })
  it('accepts a watch link', () => {
    expect(recordingLinks('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.embed).toContain('/embed/dQw4w9WgXcQ')
  })
  it('keeps any other web link as a plain link', () => {
    const r = recordingLinks('https://vimeo.com/123456')
    expect(r?.embed).toBeNull()
    expect(r?.href).toBe('https://vimeo.com/123456')
  })
  it('ignores empty or unsafe values', () => {
    expect(recordingLinks('')).toBeNull()
    expect(recordingLinks(null)).toBeNull()
    expect(recordingLinks('javascript:alert(1)')).toBeNull()
    expect(recordingLinks('not a link')).toBeNull()
  })
})
