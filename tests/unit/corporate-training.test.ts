import { describe, expect, it } from 'vitest'
import { DEFAULT_CONTENT, cleanImage, normalizeContent, parseStoredContent } from '@/lib/corporate-training'

describe('corporate training content', () => {
  it('shows the original content when nothing is saved or the data is broken', () => {
    expect(parseStoredContent(null)).toEqual(DEFAULT_CONTENT)
    expect(parseStoredContent('not json')).toEqual(DEFAULT_CONTENT)
    expect(normalizeContent(undefined)).toEqual(DEFAULT_CONTENT)
  })

  it('keeps edited text and lets the admin remove the main picture', () => {
    const c = normalizeContent({ heroTitle: '  New title ', mainImage: '', topics: [{ title: 'A', body: 'B', image: '/api/files/x.webp', alt: 'x' }] })
    expect(c.heroTitle).toBe('New title')
    expect(c.mainImage).toBe('')
    expect(c.topics).toEqual([{ title: 'A', body: 'B', image: '/api/files/x.webp', alt: 'x' }])
  })

  it('only accepts safe picture addresses', () => {
    expect(cleanImage('/images/a.jpg')).toBe('/images/a.jpg')
    expect(cleanImage('https://x.public.blob.vercel-storage.com/a.webp')).toBe('https://x.public.blob.vercel-storage.com/a.webp')
    expect(cleanImage('javascript:alert(1)')).toBe('')
    expect(cleanImage('//evil.example/a.jpg')).toBe('')
    expect(cleanImage('http://insecure.example/a.jpg')).toBe('')
    expect(cleanImage(42)).toBe('')
  })

  it('limits the number of topics and drops empty ones', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ title: 'T' + i, body: '', image: '', alt: '' }))
    expect(normalizeContent({ topics: many }).topics).toHaveLength(12)
    expect(normalizeContent({ topics: [{ title: '', body: '' }] }).topics).toHaveLength(0)
  })
})
