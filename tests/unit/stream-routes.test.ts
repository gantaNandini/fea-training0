import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPublicKey, createVerify, generateKeyPairSync } from 'crypto'

const UID = 'aabbccddeeff00112233445566778899'
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = Buffer.from(JSON.stringify(privateKey.export({ format: 'jwk' }))).toString('base64')

const state = vi.hoisted(() => ({
  user: null as null | { id: string; role: string },
  access: null as null | Record<string, unknown>,
  lockError: null as null | Error,
}))

vi.mock('@/lib/auth/guards', () => ({ getFreshUser: async () => state.user }))
vi.mock('@/lib/data/progress', () => ({
  getLessonAccess: async () => state.access,
  touchEnrollment: async () => undefined,
}))
vi.mock('@/lib/progress-service', () => ({
  assertLessonAccess: async () => {
    if (state.lockError) throw state.lockError
  },
}))
vi.mock('@/lib/storage', () => ({ storage: { getSignedUrl: (k: string) => `signed:${k}` } }))

import { ApiError } from '@/lib/api/http'
import { GET as urlGET } from '@/app/api/courses/[slug]/lessons/[lessonId]/url/route'
import { GET as flagGET, POST as tusPOST } from '@/app/api/admin/upload/stream/route'
import { GET as statusGET } from '@/app/api/admin/upload/stream/status/route'

const ctx = { params: Promise.resolve({ slug: 'c', lessonId: 'l1' }) }
const lessonReq = () => new Request('http://x/api/courses/c/lessons/l1/url')
const setEnv = () => {
  process.env.CF_ACCOUNT_ID = 'acc1'
  process.env.CF_STREAM_API_TOKEN = 'secret-api-token'
  process.env.CF_STREAM_SIGNING_KEY_ID = 'kid1'
  process.env.CF_STREAM_SIGNING_KEY_JWK = jwk
  process.env.CF_STREAM_CUSTOMER_CODE = 'abc123'
}
const clearEnv = () => {
  for (const k of ['CF_ACCOUNT_ID', 'CF_STREAM_API_TOKEN', 'CF_STREAM_SIGNING_KEY_ID', 'CF_STREAM_SIGNING_KEY_JWK', 'CF_STREAM_CUSTOMER_CODE']) delete process.env[k]
}

const calls: { url: string; init?: RequestInit }[] = []
beforeEach(() => {
  setEnv()
  calls.length = 0
  state.user = null
  state.access = null
  state.lockError = null
})
afterEach(() => {
  clearEnv()
  vi.unstubAllGlobals()
})

describe('student playback of a Stream video', () => {
  const streamLesson = (over: Record<string, unknown> = {}) => ({
    allowed: true, enrolled: true, isFreePreview: false, courseId: 'c1', lessonId: 'l1', type: 'VIDEO', videoUrl: `cfstream:${UID}`, ...over,
  })

  it('gives an enrolled student a signed HLS address for that video only', async () => {
    state.user = { id: 'u1', role: 'STUDENT' }
    state.access = streamLesson()
    const res = await urlGET(lessonReq(), ctx)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { playback: { kind: string; src: string }; expiresAt: number }
    expect(body.playback.kind).toBe('hls')
    const m = body.playback.src.match(/^https:\/\/customer-abc123\.cloudflarestream\.com\/([^/]+)\/manifest\/video\.m3u8$/)
    expect(m).not.toBeNull()
    const [h, p, sig] = m![1]!.split('.')
    expect(JSON.parse(Buffer.from(p!, 'base64url').toString())).toMatchObject({ sub: UID, kid: 'kid1' })
    expect(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(createPublicKey(privateKey), Buffer.from(sig!, 'base64url'))).toBe(true)
    expect(body.expiresAt).toBeGreaterThan(Date.now() / 1000)
    expect(body.playback.src).not.toContain(`/${UID}/`)
  })

  it('gives nothing to someone who is logged out, or not enrolled', async () => {
    expect((await urlGET(lessonReq(), ctx)).status).toBe(401)
    state.user = { id: 'u1', role: 'STUDENT' }
    state.access = streamLesson({ allowed: false, enrolled: false })
    const res = await urlGET(lessonReq(), ctx)
    expect(res.status).toBe(403)
    expect(JSON.stringify(await res.json())).not.toContain('manifest')
  })

  it('gives no address for a locked lesson (previous video or quiz not done)', async () => {
    state.user = { id: 'u1', role: 'STUDENT' }
    state.access = streamLesson()
    state.lockError = new ApiError(403, 'LESSON_LOCKED', 'Finish the previous lesson first.')
    const res = await urlGET(lessonReq(), ctx)
    expect(res.status).toBe(403)
    expect(JSON.stringify(await res.json())).not.toContain('manifest')
  })

  it('says the video service is not set up (and sends no address) when the keys are missing', async () => {
    clearEnv()
    state.user = { id: 'u1', role: 'STUDENT' }
    state.access = streamLesson()
    const res = await urlGET(lessonReq(), ctx)
    expect(res.status).toBe(503)
  })

  it('keeps playing older YouTube links and Blob files as before', async () => {
    state.user = { id: 'u1', role: 'STUDENT' }
    state.access = streamLesson({ videoUrl: 'https://youtu.be/abcdefghijk' })
    const yt = (await (await urlGET(lessonReq(), ctx)).json()) as { playback: { kind: string } }
    expect(yt.playback.kind).toBe('embed')
    state.access = streamLesson({ videoUrl: 'https://abc.public.blob.vercel-storage.com/lessons/a.mp4' })
    const blob = (await (await urlGET(lessonReq(), ctx)).json()) as { playback: { kind: string } }
    expect(blob.playback.kind).toBe('file')
  })
})

describe('admin upload to Stream', () => {
  const fakeCloudflare = (init: { status?: number; headers?: Record<string, string> } = {}) =>
    vi.stubGlobal('fetch', async (url: string, opts?: RequestInit) => {
      calls.push({ url: String(url), init: opts })
      return new Response(null, {
        status: init.status ?? 201,
        headers: init.headers ?? { location: 'https://upload.cloudflarestream.com/one-time', 'stream-media-id': UID },
      })
    })
  const tusReq = (headers: Record<string, string>) => new Request('http://x/api/admin/upload/stream', { method: 'POST', headers })

  it('only admins can see whether it is on, and only admins can start an upload', async () => {
    expect((await flagGET()).status).toBe(403)
    state.user = { id: 's', role: 'STUDENT' }
    expect((await flagGET()).status).toBe(403)
    expect((await tusPOST(tusReq({ 'upload-length': '100' }))).status).toBe(403)
    state.user = null
    expect((await tusPOST(tusReq({ 'upload-length': '100' }))).status).toBe(401)
    state.user = { id: 'a', role: 'ADMIN' }
    expect(await (await flagGET()).json()).toEqual({ enabled: true })
  })

  it('starts a tus upload at Cloudflare with the token kept on the server and signed-only playback forced', async () => {
    state.user = { id: 'admin1', role: 'ADMIN' }
    fakeCloudflare()
    const res = await tusPOST(
      tusReq({ 'upload-length': '734003200', 'upload-metadata': `name ${Buffer.from('Intro.mp4').toString('base64')},allowedorigins ZXZpbA==` }),
    )
    expect(res.status).toBe(201)
    expect(res.headers.get('location')).toBe('https://upload.cloudflarestream.com/one-time')
    expect(res.headers.get('stream-media-id')).toBe(UID)
    const call = calls[0]!
    expect(call.url).toBe('https://api.cloudflare.com/client/v4/accounts/acc1/stream?direct_user=true')
    const h = call.init!.headers as Record<string, string>
    expect(h.Authorization).toBe('Bearer secret-api-token')
    expect(h['Upload-Length']).toBe('734003200')
    expect(h['Upload-Metadata'].split(',')).toContain('requiresignedurls')
    expect(h['Upload-Metadata']).not.toContain('allowedorigins')
    expect(JSON.stringify([...res.headers.entries()])).not.toContain('secret-api-token')
  })

  it('refuses a missing, zero or over-30 GB size before calling Cloudflare', async () => {
    state.user = { id: 'a', role: 'ADMIN' }
    fakeCloudflare()
    for (const len of [undefined, '0', 'x', String(31 * 1024 * 1024 * 1024 * 3)]) {
      const res = await tusPOST(tusReq(len === undefined ? {} : { 'upload-length': len }))
      expect(res.status).toBe(400)
    }
    expect(calls.length).toBe(0)
  })

  it('reports a clear error when Cloudflare rejects the request, and when Stream is not set up', async () => {
    state.user = { id: 'a', role: 'ADMIN' }
    fakeCloudflare({ status: 403, headers: {} })
    const bad = await tusPOST(tusReq({ 'upload-length': '100' }))
    expect(bad.status).toBe(502)
    expect(JSON.stringify(await bad.json())).not.toContain('secret-api-token')
    clearEnv()
    expect((await tusPOST(tusReq({ 'upload-length': '100' }))).status).toBe(501)
    expect(await (await flagGET()).json()).toEqual({ enabled: false })
  })
})

describe('upload status', () => {
  const videoJson = (over: Record<string, unknown>) =>
    vi.stubGlobal('fetch', async (url: string, opts?: RequestInit) => {
      calls.push({ url: String(url), init: opts })
      return Response.json({ result: { readyToStream: true, duration: 600.2, status: { state: 'ready' }, requireSignedURLs: true, ...over } })
    })
  const statusReq = (uid: string) => new Request(`http://x/api/admin/upload/stream/status?uid=${uid}`)

  it('is admin only and rejects malformed ids', async () => {
    expect((await statusGET(statusReq(UID))).status).toBe(403)
    state.user = { id: 'a', role: 'ADMIN' }
    expect((await statusGET(statusReq('../../x'))).status).toBe(400)
  })

  it('returns ready and the length in seconds', async () => {
    state.user = { id: 'a', role: 'ADMIN' }
    videoJson({})
    const body = (await (await statusGET(statusReq(UID))).json()) as { ready: boolean; durationSeconds: number }
    expect(body).toMatchObject({ ready: true, durationSeconds: 600 })
    expect(calls.length).toBe(1)
  })

  it('switches signed-only playback on if Cloudflare did not apply it', async () => {
    state.user = { id: 'a', role: 'ADMIN' }
    videoJson({ requireSignedURLs: false })
    await statusGET(statusReq(UID))
    const fix = calls.find((c) => c.init?.method === 'POST')!
    expect(fix.url).toBe(`https://api.cloudflare.com/client/v4/accounts/acc1/stream/${UID}`)
    expect(JSON.parse(String(fix.init!.body))).toEqual({ uid: UID, requireSignedURLs: true })
  })
})
