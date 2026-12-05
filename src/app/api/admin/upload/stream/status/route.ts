import { NextResponse } from 'next/server'
import { getFreshUser } from '@/lib/auth/guards'
import { getVideoInfo, requireSignedUrls, streamConfig } from '@/lib/stream'
import { streamUidOf, streamRef } from '@/lib/lesson-file'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Processing status of an uploaded video (admins only). Cloudflare needs a few minutes to encode
 * a video after the upload finishes; the editor polls this, then fills in the lesson length.
 * It also makes sure the video can only be played with a signed address.
 */
export async function GET(req: Request) {
  const user = await getFreshUser()
  if (!user || user.role !== 'ADMIN') return NextResponse.json({ error: 'Admins only.' }, { status: 403 })
  const cfg = streamConfig()
  if (!cfg) return NextResponse.json({ error: 'Cloudflare Stream is not configured.' }, { status: 501 })

  const uid = streamUidOf(streamRef(new URL(req.url).searchParams.get('uid') ?? ''))
  if (!uid) return NextResponse.json({ error: 'Invalid video id.' }, { status: 400 })

  try {
    const info = await getVideoInfo(cfg, uid)
    if (!info.requireSignedURLs) await requireSignedUrls(cfg, uid)
    return NextResponse.json(
      { state: info.state, ready: info.ready, durationSeconds: info.durationSeconds, error: info.state === 'error' ? info.errorText ?? 'Processing failed.' : null },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 })
  }
}
