/**
 * Cloudflare R2 video storage (server side only: it reads secrets from the environment).
 *
 * Flow: the admin's browser uploads the video straight to the R2 bucket with a short-lived signed
 * address (PUT), so the file never passes through this server. The lesson keeps `r2:<key>`. When an
 * enrolled student opens the lesson, the server signs a short-lived download address (GET) and the
 * browser plays it in a normal video player. The bucket stays private: a copied address stops
 * working after it expires. No extra npm package is needed (the signing is done with Node crypto).
 */
import { createHash, createHmac } from 'crypto'

export const R2_MAX_BYTES = 5 * 1024 * 1024 * 1024 - 1 // one signed upload can carry at most 5 GB
export const R2_UPLOAD_TTL_SECONDS = 6 * 60 * 60
export const R2_PLAYBACK_TTL_SECONDS = 4 * 60 * 60

export interface R2Config {
  accountId: string
  accessKeyId: string
  secretAccessKey: string
  bucket: string
  /** e.g. `<account id>.r2.cloudflarestorage.com` (a jurisdiction such as `eu` is added when set) */
  host: string
}

export function r2Config(env: NodeJS.ProcessEnv = process.env): R2Config | null {
  const accountId = env.R2_ACCOUNT_ID?.trim()
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim()
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim()
  const bucket = env.R2_BUCKET?.trim()
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null
  if (!/^[a-f0-9]{32}$/i.test(accountId) || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) return null
  const jurisdiction = (env.R2_JURISDICTION ?? '').trim().toLowerCase()
  const host = `${accountId.toLowerCase()}${/^(eu|fedramp)$/.test(jurisdiction) ? `.${jurisdiction}` : ''}.r2.cloudflarestorage.com`
  return { accountId, accessKeyId, secretAccessKey, bucket, host }
}

export const isR2Configured = (): boolean => r2Config() !== null

const sha256hex = (s: string): string => createHash('sha256').update(s).digest('hex')
const hmac = (key: Buffer | string, s: string): Buffer => createHmac('sha256', key).update(s).digest()
const rfc3986 = (s: string): string => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
const encodePath = (p: string): string => p.split('/').map(rfc3986).join('/')

/** AWS Signature V4 "query string" signing (what R2's S3 API expects). Returns a complete https address. */
export function presignUrl(opts: {
  method: 'GET' | 'PUT'
  host: string
  path: string // starts with "/", not yet encoded
  accessKeyId: string
  secretAccessKey: string
  expiresSeconds: number
  region?: string
  service?: string
  now?: Date
  extraQuery?: Record<string, string>
}): string {
  const region = opts.region ?? 'auto'
  const service = opts.service ?? 's3'
  const iso = (opts.now ?? new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const day = iso.slice(0, 8)
  const scope = `${day}/${region}/${service}/aws4_request`
  const query: Record<string, string> = {
    ...(opts.extraQuery ?? {}),
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${opts.accessKeyId}/${scope}`,
    'X-Amz-Date': iso,
    'X-Amz-Expires': String(Math.max(1, Math.min(604800, Math.round(opts.expiresSeconds)))),
    'X-Amz-SignedHeaders': 'host',
  }
  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${rfc3986(k)}=${rfc3986(query[k] as string)}`)
    .join('&')
  const canonicalPath = encodePath(opts.path)
  const canonicalRequest = [opts.method, canonicalPath, canonicalQuery, `host:${opts.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n')
  const stringToSign = ['AWS4-HMAC-SHA256', iso, scope, sha256hex(canonicalRequest)].join('\n')
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${opts.secretAccessKey}`, day), region), service), 'aws4_request')
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex')
  return `https://${opts.host}${canonicalPath}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

export function signedObjectUrl(cfg: R2Config, method: 'GET' | 'PUT', key: string, expiresSeconds: number, now?: Date): string {
  return presignUrl({
    method,
    host: cfg.host,
    path: `/${cfg.bucket}/${key}`,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    expiresSeconds,
    now,
  })
}

/** Video / audio types a browser can play without conversion (mkv and avi are not among them). */
const PLAYABLE = new Set(['mp4', 'm4v', 'mov', 'webm', 'mp3', 'm4a', 'wav', 'ogg', 'aac'])

export const playableExtension = (name: string): string | null => {
  const ext = (name.split('.').pop() ?? '').toLowerCase()
  return name.includes('.') && PLAYABLE.has(ext) ? ext : null
}

/** Documents of any type (PowerPoint, PDF, Word, Excel, ZIP, CAD...): `files/<time>-<random>-<safe name>.<ext>`. */
export function buildFileKey(name: string, rand: string, now: number = Date.now()): string {
  const dot = name.lastIndexOf('.')
  const rawExt = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) : ''
  const base = (dot > 0 ? name.slice(0, dot) : name).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file'
  return `files/${now}-${rand}-${base}${rawExt ? `.${rawExt}` : ''}`
}

/** `videos/<time>-<random>-<safe name>.<ext>`: only plain characters are kept from the file name. */
export function buildVideoKey(name: string, ext: string, rand: string, now: number = Date.now()): string {
  const base = name.replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'lesson-video'
  return `videos/${now}-${rand}-${base}.${ext}`
}
