/**
 * Cloudflare Stream helpers (server side only: they read secrets from the environment).
 *
 * Flow: the admin's browser uploads the video straight to Cloudflare (tus, resumable). The lesson
 * stores `cfstream:<video id>`. When an enrolled student opens the lesson, the server signs a
 * short-lived token with the signing key and returns the HLS address that contains that token.
 * Videos are created with "require signed URLs", so a copied address stops working after it expires.
 */
import { createPrivateKey, createSign, type JsonWebKey as CryptoJwk, type KeyObject } from 'crypto'

const API = 'https://api.cloudflare.com/client/v4'
export const STREAM_MAX_BYTES = 30 * 1024 * 1024 * 1024 // Cloudflare Stream limit per video (30 GB)
export const DEFAULT_TOKEN_TTL_SECONDS = 4 * 60 * 60

export interface StreamConfig {
  accountId: string
  apiToken: string
  keyId: string
  signingKey: KeyObject
  tokenTtlSeconds: number
}

const b64url = (input: Buffer | string): string => Buffer.from(input).toString('base64url')

/** Cloudflare returns the key as base64 text (jwk or pem); raw JSON / raw PEM text is accepted too. */
export function parseSigningKey(env: { jwk?: string; pem?: string }): KeyObject | null {
  const jwk = env.jwk?.trim()
  if (jwk) {
    const text = jwk.startsWith('{') ? jwk : Buffer.from(jwk, 'base64').toString('utf8')
    return createPrivateKey({ key: JSON.parse(text) as CryptoJwk, format: 'jwk' })
  }
  const pem = env.pem?.trim()
  if (pem) {
    const text = pem.startsWith('-----') ? pem : Buffer.from(pem, 'base64').toString('utf8')
    return createPrivateKey(text)
  }
  return null
}

export function streamConfig(env: NodeJS.ProcessEnv = process.env): StreamConfig | null {
  const accountId = env.CF_ACCOUNT_ID?.trim()
  const apiToken = env.CF_STREAM_API_TOKEN?.trim()
  const keyId = env.CF_STREAM_SIGNING_KEY_ID?.trim()
  if (!accountId || !apiToken || !keyId) return null
  let signingKey: KeyObject | null = null
  try {
    signingKey = parseSigningKey({ jwk: env.CF_STREAM_SIGNING_KEY_JWK, pem: env.CF_STREAM_SIGNING_KEY_PEM })
  } catch {
    return null
  }
  if (!signingKey) return null
  const minutes = Number(env.CF_STREAM_TOKEN_TTL_MINUTES)
  const tokenTtlSeconds =
    Number.isFinite(minutes) && minutes >= 10 && minutes <= 1440 ? Math.round(minutes * 60) : DEFAULT_TOKEN_TTL_SECONDS
  return { accountId, apiToken, keyId, signingKey, tokenTtlSeconds }
}

export const isStreamConfigured = (): boolean => streamConfig() !== null

/** RS256 token that replaces the video id in the playback address. */
export function signStreamToken(
  uid: string,
  opts: { keyId: string; signingKey: KeyObject; ttlSeconds: number; now?: number },
): { token: string; exp: number } {
  const now = opts.now ?? Math.floor(Date.now() / 1000)
  const exp = now + opts.ttlSeconds
  const header = b64url(JSON.stringify({ alg: 'RS256', kid: opts.keyId }))
  const payload = b64url(JSON.stringify({ sub: uid, kid: opts.keyId, exp }))
  const signature = createSign('RSA-SHA256').update(`${header}.${payload}`).sign(opts.signingKey)
  return { token: `${header}.${payload}.${b64url(signature)}`, exp }
}

export const manifestUrl = (host: string, token: string): string => `${host}/${token}/manifest/video.m3u8`

/** `https://customer-xxxx.cloudflarestream.com` from a playback address, or null when it is not one. */
export function hostFromPlaybackUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && u.hostname.endsWith('.cloudflarestream.com') ? u.origin : null
  } catch {
    return null
  }
}

/** Optional CF_STREAM_CUSTOMER_CODE: the "xxxx" of customer-xxxx.cloudflarestream.com (or the full host name). */
export function hostFromCustomerCode(code: string | undefined): string | null {
  const c = (code ?? '').trim().replace(/^https?:\/\//, '').replace(/\.cloudflarestream\.com.*$/, '').replace(/^customer-/, '')
  return /^[a-z0-9]+$/i.test(c) ? `https://customer-${c.toLowerCase()}.cloudflarestream.com` : null
}

/** tus `Upload-Metadata` built by the server, so the browser can not switch off protection. */
export function buildUploadMetadata(name: string): string {
  const safe = name.replace(/[\r\n,]+/g, ' ').replace(/[^\x20-\x7E]+/g, '_').trim().slice(0, 120) || 'lesson-video'
  return `name ${Buffer.from(safe).toString('base64')},requiresignedurls`
}

/** Validates the tus `Upload-Length` header (bytes). Returns null when it is not acceptable. */
export function parseUploadLength(v: string | null | undefined): number | null {
  if (!v || !/^\d{1,15}$/.test(v)) return null
  const n = Number(v)
  return n > 0 && n <= STREAM_MAX_BYTES ? n : null
}

/** The `name` the browser sent in its tus `Upload-Metadata` header (base64 value), if any. */
export function nameFromTusMetadata(header: string | null | undefined): string {
  for (const pair of (header ?? '').split(',')) {
    const [key, value] = pair.trim().split(' ')
    if (key === 'name' && value) {
      try {
        return Buffer.from(value, 'base64').toString('utf8')
      } catch {
        return ''
      }
    }
  }
  return ''
}

export interface StreamVideoInfo {
  state: string
  ready: boolean
  durationSeconds: number | null
  requireSignedURLs: boolean
  playbackHost: string | null
  errorText: string | null
}

export function parseVideoDetails(json: unknown): StreamVideoInfo {
  const r = ((json as { result?: Record<string, unknown> } | null)?.result ?? {}) as Record<string, unknown>
  const status = (r.status ?? {}) as { state?: string; errorReasonText?: string }
  const duration = typeof r.duration === 'number' && r.duration > 0 ? Math.round(r.duration) : null
  const playback = (r.playback ?? {}) as { hls?: string }
  return {
    state: status.state ?? 'unknown',
    ready: r.readyToStream === true,
    durationSeconds: duration,
    requireSignedURLs: r.requireSignedURLs === true,
    playbackHost: hostFromPlaybackUrl(playback.hls),
    errorText: status.errorReasonText || null,
  }
}

async function cf(cfg: Pick<StreamConfig, 'accountId' | 'apiToken'>, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}/accounts/${cfg.accountId}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${cfg.apiToken}`, ...(init.headers ?? {}) },
    cache: 'no-store',
  })
}

/** Asks Cloudflare for a one-time tus upload address (the browser then uploads straight to it). */
export async function createTusUpload(
  cfg: StreamConfig,
  opts: { length: number; name: string; creator: string },
): Promise<{ location: string; uid: string }> {
  const res = await cf(cfg, '/stream?direct_user=true', {
    method: 'POST',
    headers: {
      'Tus-Resumable': '1.0.0',
      'Upload-Length': String(opts.length),
      'Upload-Metadata': buildUploadMetadata(opts.name),
      'Upload-Creator': opts.creator.slice(0, 64),
    },
  })
  const location = res.headers.get('location')
  const uid = res.headers.get('stream-media-id')
  if (!res.ok || !location || !uid) {
    throw new Error(`Cloudflare did not accept the upload (${res.status}). Check CF_ACCOUNT_ID and the API token (Stream: Edit).`)
  }
  return { location, uid }
}

export async function getVideoInfo(cfg: Pick<StreamConfig, 'accountId' | 'apiToken'>, uid: string): Promise<StreamVideoInfo> {
  const res = await cf(cfg, `/stream/${uid}`)
  if (!res.ok) throw new Error(`Cloudflare could not find this video (${res.status}).`)
  return parseVideoDetails(await res.json())
}

/** Makes sure only signed addresses can play this video (also set at upload time; this is the safety net). */
export async function requireSignedUrls(cfg: Pick<StreamConfig, 'accountId' | 'apiToken'>, uid: string): Promise<void> {
  await cf(cfg, `/stream/${uid}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid, requireSignedURLs: true }),
  })
}

let cachedHost: string | null = null

/** Where playback addresses live: CF_STREAM_CUSTOMER_CODE if set, else learned once from Cloudflare. */
export async function resolveStreamHost(cfg: StreamConfig, uid: string): Promise<string> {
  const fromEnv = hostFromCustomerCode(process.env.CF_STREAM_CUSTOMER_CODE)
  if (fromEnv) return fromEnv
  if (cachedHost) return cachedHost
  try {
    const info = await getVideoInfo(cfg, uid)
    if (info.playbackHost) {
      cachedHost = info.playbackHost
      return cachedHost
    }
  } catch {
    /* fall through to the legacy shared host */
  }
  return 'https://videodelivery.net'
}
