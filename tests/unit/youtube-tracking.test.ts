import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlayTracker, youtubeId } from '@/lib/video/youtube'
import { createWatchReporter } from '@/lib/video/watch-reporter'

describe('youtubeId', () => {
  it('reads the id from the usual YouTube links', () => {
    expect(youtubeId('https://youtu.be/4xrcVpA8dDs')).toBe('4xrcVpA8dDs')
    expect(youtubeId('https://youtu.be/4xrcVpA8dDs?si=abc123')).toBe('4xrcVpA8dDs')
    expect(youtubeId('https://www.youtube.com/watch?v=4xrcVpA8dDs&t=10s')).toBe('4xrcVpA8dDs')
    expect(youtubeId('https://www.youtube.com/embed/4xrcVpA8dDs')).toBe('4xrcVpA8dDs')
    expect(youtubeId('https://www.youtube-nocookie.com/embed/4xrcVpA8dDs?rel=0')).toBe('4xrcVpA8dDs')
    expect(youtubeId('https://m.youtube.com/watch?v=4xrcVpA8dDs')).toBe('4xrcVpA8dDs')
  })

  it('returns null for anything that is not a YouTube video', () => {
    expect(youtubeId('https://player.vimeo.com/video/123')).toBeNull()
    expect(youtubeId('https://evil.example/embed/4xrcVpA8dDs')).toBeNull()
    expect(youtubeId('https://www.youtube.com/watch?v=short')).toBeNull()
    expect(youtubeId('https://www.youtube.com/')).toBeNull()
    expect(youtubeId('not a url')).toBeNull()
    expect(youtubeId(null)).toBeNull()
  })
})

describe('PlayTracker', () => {
  it('counts normal playing, one tick at a time', () => {
    const t = new PlayTracker()
    for (const s of [10, 10.5, 11, 11.5, 12]) t.tick(s, true)
    expect(t.take()).toEqual([[10, 12]])
    expect(t.hasPending()).toBe(false)
  })

  it('does not count a jump forward (skipping ahead)', () => {
    const t = new PlayTracker()
    t.tick(10, true)
    t.tick(10.5, true)
    t.tick(300, true) // seeked far ahead
    t.tick(300.5, true)
    expect(t.take()).toEqual([
      [10, 11],
      [300, 301],
    ])
  })

  it('does not count time while paused, buffering or going backwards', () => {
    const t = new PlayTracker()
    t.tick(5, true)
    t.tick(6, false) // paused / buffering
    t.tick(6.5, false)
    t.tick(7, true) // first tick after the pause only sets the position
    expect(t.take()).toEqual([])
    t.tick(3, true) // seeked backwards
    t.tick(3.5, true)
    expect(t.take()).toEqual([[3, 4]])
  })

  it('joins touching pieces into one range and keeps separate pieces apart', () => {
    const t = new PlayTracker()
    t.tick(0, true)
    t.tick(1, true)
    t.tick(2, true)
    t.tick(50, true)
    t.tick(51, true)
    expect(t.take()).toEqual([
      [0, 2],
      [50, 51],
    ])
  })

  it('break() forgets the position so a resume does not bridge the gap', () => {
    const t = new PlayTracker()
    t.tick(10, true)
    t.break()
    t.tick(11, true)
    expect(t.take()).toEqual([])
  })

  it('restore() puts ranges back in front of newer ones', () => {
    const t = new PlayTracker()
    t.restore([[0, 5]])
    t.tick(20, true)
    t.tick(21, true)
    expect(t.take()).toEqual([
      [0, 5],
      [20, 21],
    ])
  })
})

describe('createWatchReporter', () => {
  afterEach(() => vi.unstubAllGlobals())

  const tracked = () => {
    const t = new PlayTracker()
    t.tick(0, true)
    t.tick(2, true)
    return t
  }

  it('posts the ranges with the duration and reports completion', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ videoCompleted: true }) })
    vi.stubGlobal('fetch', fetchMock)
    const onCompleted = vi.fn()
    const flush = createWatchReporter('lesson1', tracked(), { getDuration: () => 120.4, onCompleted })
    expect(await flush()).toBe(true)
    expect(onCompleted).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0] as [string, { body: string }]
    expect(url).toBe('/api/lessons/lesson1/watch')
    expect(JSON.parse(init.body)).toEqual({ ranges: [[0, 2]], duration: 120 })
  })

  it('does nothing when there is nothing new to send', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const flush = createWatchReporter('l', new PlayTracker(), { getDuration: () => 10 })
    expect(await flush()).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps the ranges for a retry when the server could not be reached or errored', async () => {
    const tracker = tracked()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')))
    const flush = createWatchReporter('l', tracker, { getDuration: () => 10 })
    await flush()
    expect(tracker.hasPending()).toBe(true)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false, status: 500 }))
    await flush()
    expect(tracker.hasPending()).toBe(true)
  })

  it('drops the ranges when the server rejects them as implausible (422)', async () => {
    const tracker = tracked()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 422 }))
    await createWatchReporter('l', tracker, { getDuration: () => 10 })()
    expect(tracker.hasPending()).toBe(false)
  })
})
