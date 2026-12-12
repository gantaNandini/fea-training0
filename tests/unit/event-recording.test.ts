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
  it('plays a video file kept on this website', () => {
    const r = recordingLinks('/videos/webinar-2-promo.mp4')
    expect(r?.file).toBe('/videos/webinar-2-promo.mp4')
    expect(r?.embed).toBeNull()
  })
  it('does not accept odd local paths', () => {
    expect(recordingLinks('//evil.com/a.mp4')).toBeNull()
    expect(recordingLinks('/videos/../secret.mp4')).toBeNull()
    expect(recordingLinks('/videos/page.html')).toBeNull()
  })
  it('keeps any other web link as a plain link', () => {
    const r = recordingLinks('https://vimeo.com/123456')
    expect(r?.embed).toBeNull()
    expect(r?.file).toBeNull()
    expect(r?.href).toBe('https://vimeo.com/123456')
  })
  it('ignores empty or unsafe values', () => {
    expect(recordingLinks('')).toBeNull()
    expect(recordingLinks(null)).toBeNull()
    expect(recordingLinks('javascript:alert(1)')).toBeNull()
    expect(recordingLinks('not a link')).toBeNull()
  })
})
