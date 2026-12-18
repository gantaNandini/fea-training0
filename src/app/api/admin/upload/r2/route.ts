import { randomBytes } from 'crypto'
import { NextResponse } from 'next/server'
import { fail, unauthenticated } from '@/lib/api/http'
import { getFreshUser } from '@/lib/auth/guards'
import { r2Ref } from '@/lib/lesson-file'
import { R2_MAX_BYTES, R2_UPLOAD_TTL_SECONDS, buildFileKey, buildVideoKey, isR2Configured, playableExtension, r2Config, signedObjectUrl } from '@/lib/r2'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Is the R2 video bucket set up? The admin editor asks this before choosing where a video goes. */
export async function GET() {
  const user = await getFreshUser()
  if (!user || user.role !== 'ADMIN') return NextResponse.json({ enabled: false }, { status: 403 })
  return NextResponse.json({ enabled: isR2Configured() })
}

/**
 * Step 1 of a browser -> R2 upload. The browser tells us the file name and size; we check them and
 * return a short-lived signed address. The browser then sends the file straight to that address, so
 * the video never passes through this server (no size or time limit from the hosting). Admins only.
 */
export async function POST(req: Request) {
  const user = await getFreshUser()
  if (!user) return unauthenticated()
  if (user.role !== 'ADMIN') return fail('FORBIDDEN', 'Admins only.', 403)

  const cfg = r2Config()
  if (!cfg) return fail('NOT_CONFIGURED', 'Video storage (R2) is not configured.', 501)

  let body: { name?: unknown; size?: unknown; type?: unknown; kind?: unknown }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return fail('VALIDATION_ERROR', 'Invalid request.', 400)
  }
  const name = typeof body.name === 'string' ? body.name : ''
  const size = typeof body.size === 'number' ? body.size : Number.NaN
  const isFile = body.kind === 'file'
  const ext = isFile ? 'file' : playableExtension(name)
  if (!ext) {
    return fail('BAD_TYPE', 'Please upload an MP4 (H.264) video, or an MP3 / M4A audio file. Other formats such as MKV or AVI do not play in browsers: convert them to MP4 first.', 415)
  }
  if (!Number.isInteger(size) || size <= 0 || size > R2_MAX_BYTES) {
    return fail('FILE_TOO_LARGE', 'The file is empty or larger than 5 GB.', 413)
  }

  const rand = randomBytes(4).toString('hex')
  const key = isFile ? buildFileKey(name, rand) : buildVideoKey(name, ext, rand)
  const uploadUrl = signedObjectUrl(cfg, 'PUT', key, R2_UPLOAD_TTL_SECONDS)
  return NextResponse.json({ ref: r2Ref(key), uploadUrl }, { headers: { 'Cache-Control': 'no-store' } })
}
