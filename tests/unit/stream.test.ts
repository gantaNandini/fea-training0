import { describe, expect, it } from 'vitest'
import { createPublicKey, createVerify, generateKeyPairSync } from 'crypto'
import {
  buildUploadMetadata,
  hostFromCustomerCode,
  hostFromPlaybackUrl,
  manifestUrl,
  nameFromTusMetadata,
  parseSigningKey,
  parseUploadLength,
  parseVideoDetails,
  signStreamToken,
  streamConfig,
  STREAM_MAX_BYTES,
} from '@/lib/stream'
import { isStreamRef, streamRef, streamUidOf, displayFileName, isHostedFile } from '@/lib/lesson-file'

const UID = '0123456789abcdef0123456789abcdef'
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwkJson = JSON.stringify({ ...privateKey.export({ format: 'jwk' }), kid: 'abc', alg: 'RS256', use: 'sig' })
const pemText = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()

const decode = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'))

describe('Cloudflare Stream references', () => {
  it('round-trips a video id and rejects anything that is not a 32-hex id', () => {
    expect(streamUidOf(streamRef(UID))).toBe(UID)
    expect(isStreamRef(streamRef(UID))).toBe(true)
    expect(streamUidOf(`cfstream:${UID.toUpperCase()}`)).toBe(UID)
    for (const bad of [null, undefined, '', 'cfstream:', 'cfstream:abc', 'cfstream:../../etc', `cfstream:${UID}x`, UID, 'https://youtu.be/xyz']) {
      expect(isStreamRef(bad)).toBe(false)
    }
  })

  it('is not treated as a Blob/local file, and has a friendly display name', () => {
    expect(isHostedFile(streamRef(UID))).toBe(false)
    expect(displayFileName(streamRef(UID))).toBe('Cloudflare Stream video')
  })
})

describe('signing token', () => {
  it('produces a valid RS256 JWT that names the video, the key and an expiry', () => {
    const { token, exp } = signStreamToken(UID, { keyId: 'key123', signingKey: privateKey, ttlSeconds: 3600, now: 1_000_000 })
    const [h, p, sig] = token.split('.')
    expect(decode(h!)).toEqual({ alg: 'RS256', kid: 'key123' })
    expect(decode(p!)).toEqual({ sub: UID, kid: 'key123', exp: 1_003_600 })
    expect(exp).toBe(1_003_600)
    const ok = createVerify('RSA-SHA256').update(`${h}.${p}`).verify(createPublicKey(privateKey), Buffer.from(sig!, 'base64url'))
    expect(ok).toBe(true)
  })

  it('does not verify against a different key', () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
    const { token } = signStreamToken(UID, { keyId: 'k', signingKey: privateKey, ttlSeconds: 60 })
    const [h, p, sig] = token.split('.')
    expect(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(createPublicKey(other), Buffer.from(sig!, 'base64url'))).toBe(false)
  })

  it('builds the manifest address with the token in place of the video id', () => {
    expect(manifestUrl('https://customer-abc.cloudflarestream.com', 'T.O.K')).toBe('https://customer-abc.cloudflarestream.com/T.O.K/manifest/video.m3u8')
  })
})

describe('signing key and configuration', () => {
  it('reads the key as base64 JWK (what Cloudflare returns), raw JSON, base64 PEM or raw PEM', () => {
    for (const env of [
      { jwk: Buffer.from(jwkJson).toString('base64') },
      { jwk: jwkJson },
      { pem: Buffer.from(pemText).toString('base64') },
      { pem: pemText },
    ]) {
      const key = parseSigningKey(env)
      expect(key).not.toBeNull()
      const { token } = signStreamToken(UID, { keyId: 'k', signingKey: key!, ttlSeconds: 60 })
      const [h, p, sig] = token.split('.')
      expect(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(createPublicKey(privateKey), Buffer.from(sig!, 'base64url'))).toBe(true)
    }
    expect(parseSigningKey({})).toBeNull()
  })

  const base = {
    CF_ACCOUNT_ID: 'acc',
    CF_STREAM_API_TOKEN: 'tok',
    CF_STREAM_SIGNING_KEY_ID: 'kid',
    CF_STREAM_SIGNING_KEY_JWK: Buffer.from(jwkJson).toString('base64'),
  } as unknown as NodeJS.ProcessEnv

  it('is configured only when every required value is present and the key is readable', () => {
    expect(streamConfig(base)).not.toBeNull()
    expect(streamConfig({ ...base, CF_ACCOUNT_ID: '' } as NodeJS.ProcessEnv)).toBeNull()
    expect(streamConfig({ ...base, CF_STREAM_API_TOKEN: undefined } as NodeJS.ProcessEnv)).toBeNull()
    expect(streamConfig({ ...base, CF_STREAM_SIGNING_KEY_ID: ' ' } as NodeJS.ProcessEnv)).toBeNull()
    expect(streamConfig({ ...base, CF_STREAM_SIGNING_KEY_JWK: 'not-a-key' } as NodeJS.ProcessEnv)).toBeNull()
    expect(streamConfig({ ...base, CF_STREAM_SIGNING_KEY_JWK: undefined } as NodeJS.ProcessEnv)).toBeNull()
  })

  it('token lifetime defaults to 4 hours and accepts 10 minutes to 24 hours', () => {
    expect(streamConfig(base)!.tokenTtlSeconds).toBe(4 * 3600)
    expect(streamConfig({ ...base, CF_STREAM_TOKEN_TTL_MINUTES: '120' } as unknown as NodeJS.ProcessEnv)!.tokenTtlSeconds).toBe(7200)
    expect(streamConfig({ ...base, CF_STREAM_TOKEN_TTL_MINUTES: '1' } as unknown as NodeJS.ProcessEnv)!.tokenTtlSeconds).toBe(4 * 3600)
    expect(streamConfig({ ...base, CF_STREAM_TOKEN_TTL_MINUTES: '99999' } as unknown as NodeJS.ProcessEnv)!.tokenTtlSeconds).toBe(4 * 3600)
  })
})

describe('playback host', () => {
  it('accepts only https cloudflarestream.com hosts', () => {
    expect(hostFromPlaybackUrl('https://customer-abc123.cloudflarestream.com/uid/manifest/video.m3u8')).toBe('https://customer-abc123.cloudflarestream.com')
    expect(hostFromPlaybackUrl('http://customer-abc.cloudflarestream.com/x')).toBeNull()
    expect(hostFromPlaybackUrl('https://evil.example.com/x')).toBeNull()
    expect(hostFromPlaybackUrl('https://cloudflarestream.com.evil.io/x')).toBeNull()
    expect(hostFromPlaybackUrl('nonsense')).toBeNull()
    expect(hostFromPlaybackUrl(undefined)).toBeNull()
  })

  it('builds the host from CF_STREAM_CUSTOMER_CODE in any of the usual spellings', () => {
    const want = 'https://customer-abc123.cloudflarestream.com'
    expect(hostFromCustomerCode('abc123')).toBe(want)
    expect(hostFromCustomerCode('customer-abc123')).toBe(want)
    expect(hostFromCustomerCode('customer-abc123.cloudflarestream.com')).toBe(want)
    expect(hostFromCustomerCode('https://customer-ABC123.cloudflarestream.com/')).toBe(want)
    expect(hostFromCustomerCode('')).toBeNull()
    expect(hostFromCustomerCode('a/b')).toBeNull()
    expect(hostFromCustomerCode(undefined)).toBeNull()
  })
})

describe('upload request checks', () => {
  it('accepts a sane Upload-Length and rejects everything else', () => {
    expect(parseUploadLength('1048576')).toBe(1048576)
    expect(parseUploadLength(String(STREAM_MAX_BYTES))).toBe(STREAM_MAX_BYTES)
    for (const bad of [null, undefined, '', '0', '-5', '1.5', 'abc', String(STREAM_MAX_BYTES + 1), '99999999999999999999']) {
      expect(parseUploadLength(bad)).toBeNull()
    }
  })

  it('always asks for signed-only playback, whatever the browser sent', () => {
    const meta = buildUploadMetadata('Lesson 1.mp4')
    expect(meta.split(',')).toContain('requiresignedurls')
    expect(meta.startsWith(`name ${Buffer.from('Lesson 1.mp4').toString('base64')}`)).toBe(true)
  })

  it('cleans the file name (no commas, new lines or non-ASCII breaking the header) and caps its length', () => {
    const meta = buildUploadMetadata('a,b\r\nc é.mp4' + 'x'.repeat(300))
    expect(meta.split(',').length).toBe(2)
    const name = Buffer.from(meta.split(',')[0]!.split(' ')[1]!, 'base64').toString()
    expect(name).not.toMatch(/[\r\n,]/)
    expect(name.length).toBeLessThanOrEqual(120)
    expect(Buffer.from(buildUploadMetadata('').split(',')[0]!.split(' ')[1]!, 'base64').toString()).toBe('lesson-video')
  })

  it('reads the file name from the browser tus metadata', () => {
    const header = `filetype ${Buffer.from('video/mp4').toString('base64')},name ${Buffer.from('My lesson.mp4').toString('base64')}`
    expect(nameFromTusMetadata(header)).toBe('My lesson.mp4')
    expect(nameFromTusMetadata('')).toBe('')
    expect(nameFromTusMetadata(null)).toBe('')
  })
})

describe('video details from Cloudflare', () => {
  it('reads state, length and protection', () => {
    const info = parseVideoDetails({
      result: {
        readyToStream: true,
        duration: 1234.6,
        requireSignedURLs: true,
        status: { state: 'ready' },
        playback: { hls: 'https://customer-zzz.cloudflarestream.com/u/manifest/video.m3u8' },
      },
    })
    expect(info).toEqual({ state: 'ready', ready: true, durationSeconds: 1235, requireSignedURLs: true, playbackHost: 'https://customer-zzz.cloudflarestream.com', errorText: null })
  })

  it('treats a video still being processed (duration -1) as not ready and without a length', () => {
    const info = parseVideoDetails({ result: { readyToStream: false, duration: -1, requireSignedURLs: false, status: { state: 'inprogress' } } })
    expect(info.ready).toBe(false)
    expect(info.durationSeconds).toBeNull()
    expect(info.requireSignedURLs).toBe(false)
  })

  it('reports the failure text and survives an empty answer', () => {
    expect(parseVideoDetails({ result: { status: { state: 'error', errorReasonText: 'Unsupported codec' } } }).errorText).toBe('Unsupported codec')
    expect(parseVideoDetails(null).state).toBe('unknown')
  })
})
