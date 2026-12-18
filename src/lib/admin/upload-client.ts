'use client'

import { streamRef } from '@/lib/lesson-file'

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi)$/i
const isVideoFile = (f: File) => f.type.startsWith('video/') || VIDEO_EXT.test(f.name)

const MEDIA_EXT = /\.(mp4|mov|m4v|webm|mkv|avi|mp3|wav|m4a|ogg|aac)$/i
const isMediaFile = (f: File) => isVideoFile(f) || f.type.startsWith('audio/') || MEDIA_EXT.test(f.name)

async function r2Enabled(): Promise<boolean> {
  try {
    const r = await fetch('/api/admin/upload/r2', { cache: 'no-store' })
    return r.ok && ((await r.json()) as { enabled?: boolean }).enabled === true
  } catch {
    return false
  }
}

/** Length of a video / audio file in seconds, read by the browser itself (null when it can not tell). */
function readDurationSeconds(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const el = document.createElement(file.type.startsWith('audio/') ? 'audio' : 'video')
    const done = (v: number | null) => {
      URL.revokeObjectURL(url)
      resolve(v)
    }
    el.preload = 'metadata'
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration) : null)
    el.onerror = () => done(null)
    setTimeout(() => done(null), 15_000)
    el.src = url
  })
}

/** Straight browser -> R2 upload with a short-lived signed address from our server. Any size up to 5 GB. */
async function uploadToR2(file: File, onProgress?: (percent: number) => void, kind: 'video' | 'file' = 'video'): Promise<{ ref: string; durationSeconds: number | null } | { error: string }> {
  let start: Response
  try {
    start = await fetch('/api/admin/upload/r2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: file.name, size: file.size, type: file.type, kind }),
    })
  } catch {
    return { error: 'Network error. Please try again.' }
  }
  const info = (await start.json().catch(() => ({}))) as { ref?: string; uploadUrl?: string; error?: { message?: string } }
  if (!start.ok || !info.ref || !info.uploadUrl) return { error: info.error?.message ?? 'Could not start the upload.' }

  const duration = kind === 'video' ? readDurationSeconds(file) : Promise.resolve(null)
  const uploadUrl = info.uploadUrl
  const sent = await new Promise<string | null>((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', uploadUrl)
    xhr.setRequestHeader('Content-Type', file.type || (kind === 'video' ? 'video/mp4' : 'application/octet-stream'))
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300 ? null : `Upload was refused (${xhr.status}). Check the R2 keys in Vercel and the CORS rule on the bucket.`)
    xhr.onerror = () => resolve('The upload was blocked. The bucket needs a CORS rule that allows this website (ask the developer).')
    xhr.send(file)
  })
  if (sent) return { error: sent }
  return { ref: info.ref, durationSeconds: await duration }
}

async function streamEnabled(): Promise<boolean> {
  try {
    const r = await fetch('/api/admin/upload/stream', { cache: 'no-store' })
    return r.ok && ((await r.json()) as { enabled?: boolean }).enabled === true
  } catch {
    return false
  }
}

/** Resumable (tus) upload straight to Cloudflare Stream. Works for any size (up to 30 GB). */
async function uploadToStream(file: File, onProgress?: (percent: number) => void): Promise<{ ref: string } | { error: string }> {
  const { Upload } = await import('tus-js-client')
  return new Promise((resolve) => {
    let uid: string | null = null
    const up = new Upload(file, {
      endpoint: '/api/admin/upload/stream',
      chunkSize: 50 * 1024 * 1024, // Cloudflare: at least 5 MB, a multiple of 256 KiB, the same for the whole upload
      retryDelays: [0, 3000, 5000, 10000, 20000],
      metadata: { name: file.name },
      removeFingerprintOnSuccess: true,
      onError: (e) => resolve({ error: e.message || 'Upload failed.' }),
      onProgress: (sent, total) => onProgress?.(total ? Math.round((sent / total) * 100) : 0),
      onAfterResponse: (_req, res) => {
        const id = res.getHeader('stream-media-id')
        if (id) uid = id
      },
      onSuccess: () => resolve(uid ? { ref: streamRef(uid) } : { error: 'The upload finished but no video id came back. Please upload again.' }),
    })
    up.start()
  })
}

/** After an upload, waits until Cloudflare has finished encoding. Gives the video length when known. */
export async function waitForStreamReady(
  ref: string,
  opts: { intervalMs?: number; maxMinutes?: number } = {},
): Promise<{ durationSeconds: number | null } | { error: string }> {
  const uid = ref.replace(/^cfstream:/, '')
  const deadline = Date.now() + (opts.maxMinutes ?? 30) * 60_000
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`/api/admin/upload/stream/status?uid=${encodeURIComponent(uid)}`, { cache: 'no-store' })
      const j = (await r.json().catch(() => ({}))) as { ready?: boolean; durationSeconds?: number | null; error?: string | null }
      if (r.ok && j.error) return { error: j.error }
      if (r.ok && j.ready) return { durationSeconds: j.durationSeconds ?? null }
    } catch {
      /* try again */
    }
    await new Promise((res) => setTimeout(res, opts.intervalMs ?? 6000))
  }
  return { error: 'The video is still processing. Check again in a few minutes.' }
}

/**
 * Browser-side upload of ANY file for a lesson. Videos for a video lesson go to the private R2 bucket when it
 * is set up (else Cloudflare Stream when that is set up); everything else prefers direct-to-Blob-storage (no size or type limit, bypasses the
 * serverless body limit) and falls back to the server route for local development.
 */
export async function uploadLessonFile(
  file: File,
  onProgress?: (percent: number) => void,
  opts: { video?: boolean; private?: boolean } = {},
): Promise<{ ref: string; durationSeconds?: number | null } | { error: string }> {
  const useR2 = await r2Enabled()
  if (opts.video && isMediaFile(file) && useR2) return uploadToR2(file, onProgress)
  if (opts.video && isVideoFile(file) && (await streamEnabled())) return uploadToStream(file, onProgress)
  // lesson documents (PowerPoint, PDF, Word, Excel, ZIP...) go to the same private R2 bucket as the videos
  if (opts.private && useR2) return uploadToR2(file, onProgress, 'file')

  let blobEnabled = false
  try {
    const r = await fetch('/api/admin/upload/blob', { cache: 'no-store' })
    blobEnabled = r.ok && ((await r.json()) as { enabled?: boolean }).enabled === true
  } catch {
    /* fall back to server upload */
  }

  if (blobEnabled) {
    try {
      const { upload } = await import('@vercel/blob/client')
      const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-120) || 'file'
      const blob = await upload(`lessons/${safe}`, file, {
        access: 'public',
        handleUploadUrl: '/api/admin/upload/blob',
        multipart: file.size > 20 * 1024 * 1024,
        onUploadProgress: (p: { percentage: number }) => onProgress?.(Math.round(p.percentage)),
      })
      return { ref: blob.url }
    } catch (e) {
      return { error: (e as Error).message || 'Upload failed.' }
    }
  }

  // server upload (local dev, or hosts without Blob). Serverless hosts cap this at roughly 4.5 MB.
  if (file.size > 4 * 1024 * 1024 && typeof window !== 'undefined' && window.location.hostname !== 'localhost') {
    return { error: 'This file is larger than 4 MB and file storage is not enabled yet. Ask the developer to enable Blob storage (BLOB_READ_WRITE_TOKEN).' }
  }
  const form = new FormData()
  form.append('file', file)
  form.append('kind', 'file')
  try {
    const res = await fetch('/api/admin/upload', { method: 'POST', body: form })
    const body = (await res.json().catch(() => ({}))) as { key?: string; error?: { message?: string } }
    if (res.ok && body.key) return { ref: body.key }
    return { error: body.error?.message ?? 'Upload failed.' }
  } catch {
    return { error: 'Network error during upload.' }
  }
}
