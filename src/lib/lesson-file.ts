/** Shared (server + client) helpers for lesson files of any type. */

export type FileKind = 'video' | 'audio' | 'pdf' | 'image' | 'text' | 'other'

const VIDEO = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv'])
const AUDIO = new Set(['mp3', 'wav', 'm4a', 'ogg', 'aac', 'flac'])
const IMAGE = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif'])

export function extensionOf(ref: string): string {
  const clean = ref.split('?')[0]?.split('#')[0] ?? ''
  const last = clean.split('/').pop() ?? ''
  return last.includes('.') ? (last.split('.').pop() ?? '').toLowerCase() : ''
}

export function fileKindOf(ref: string | null | undefined): FileKind {
  if (!ref) return 'other'
  const ext = extensionOf(ref)
  if (VIDEO.has(ext)) return 'video'
  if (AUDIO.has(ext)) return 'audio'
  if (ext === 'pdf') return 'pdf'
  if (IMAGE.has(ext)) return 'image'
  if (ext === 'txt') return 'text'
  return 'other'
}

/** A file we host ourselves (local `docs/…` key or a Vercel Blob URL), as opposed to a YouTube/Vimeo link. */
export function isHostedFile(ref: string | null | undefined): boolean {
  if (!ref) return false
  if (ref.startsWith('docs/')) return true
  try {
    return new URL(ref).hostname.endsWith('.public.blob.vercel-storage.com')
  } catch {
    return false
  }
}

/**
 * A video stored in Cloudflare Stream. The lesson keeps only `cfstream:<32-hex video id>`;
 * the playable address is created on the server for each enrolled student (see lib/stream.ts).
 */
export const STREAM_PREFIX = 'cfstream:'
const STREAM_UID = /^[a-f0-9]{32}$/i

export const streamRef = (uid: string): string => `${STREAM_PREFIX}${uid}`

export function streamUidOf(ref: string | null | undefined): string | null {
  if (!ref || !ref.startsWith(STREAM_PREFIX)) return null
  const uid = ref.slice(STREAM_PREFIX.length).trim()
  return STREAM_UID.test(uid) ? uid.toLowerCase() : null
}

export const isStreamRef = (ref: string | null | undefined): boolean => streamUidOf(ref) !== null

/**
 * A video or document kept in the private R2 bucket. The lesson keeps only `r2:videos/<name>` or `r2:files/<name>`; the playable
 * address is created on the server for each enrolled student (see lib/r2.ts).
 */
export const R2_PREFIX = 'r2:'
const R2_KEY = /^(videos|files)\/[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/

export const r2Ref = (key: string): string => `${R2_PREFIX}${key}`

export function r2KeyOf(ref: string | null | undefined): string | null {
  if (!ref || !ref.startsWith(R2_PREFIX)) return null
  const key = ref.slice(R2_PREFIX.length)
  return R2_KEY.test(key) && !key.includes('..') ? key : null
}

export const isR2Ref = (ref: string | null | undefined): boolean => r2KeyOf(ref) !== null

export function displayFileName(ref: string): string {
  if (isStreamRef(ref)) return 'Cloudflare Stream video'
  if (isR2Ref(ref)) return (r2KeyOf(ref) as string).replace(/^(videos|files)\/\d+-[a-f0-9]+-/, '')
  const last = decodeURIComponent((ref.split('?')[0] ?? '').split('/').pop() ?? ref)
  // strip the random suffix Blob appends: name-AbC123xyz.ext -> name.ext
  return last.replace(/-[A-Za-z0-9]{20,}(\.[a-z0-9]+)?$/, '$1')
}
