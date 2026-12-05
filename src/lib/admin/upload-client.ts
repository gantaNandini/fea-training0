'use client'

import { streamRef } from '@/lib/lesson-file'

const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv|avi)$/i
const isVideoFile = (f: File) => f.type.startsWith('video/') || VIDEO_EXT.test(f.name)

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
 * Browser-side upload of ANY file for a lesson. Videos for a video lesson go to Cloudflare Stream when
 * it is set up; everything else prefers direct-to-Blob-storage (no size or type limit, bypasses the
 * serverless body limit) and falls back to the server route for local development.
 */
export async function uploadLessonFile(
  file: File,
  onProgress?: (percent: number) => void,
  opts: { video?: boolean } = {},
): Promise<{ ref: string } | { error: string }> {
  if (opts.video && isVideoFile(file) && (await streamEnabled())) return uploadToStream(file, onProgress)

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
