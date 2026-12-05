import { NextResponse } from 'next/server'
import { fail, unauthenticated } from '@/lib/api/http'
import { getFreshUser } from '@/lib/auth/guards'
import { createTusUpload, isStreamConfigured, nameFromTusMetadata, parseUploadLength, streamConfig } from '@/lib/stream'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** Is Cloudflare Stream set up? The admin editor asks this before choosing where a video goes. */
export async function GET() {
  const user = await getFreshUser()
  if (!user || user.role !== 'ADMIN') return NextResponse.json({ enabled: false }, { status: 403 })
  return NextResponse.json({ enabled: isStreamConfigured() })
}

/**
 * tus "creation" step for browser -> Cloudflare Stream uploads. The browser sends the usual tus
 * request here; the API token stays on the server, which asks Cloudflare for a one-time upload
 * address and passes it back in the Location header. The video file itself never touches this
 * server, so there is no size or time limit from the hosting. Admins only.
 */
export async function POST(req: Request) {
  const user = await getFreshUser()
  if (!user) return unauthenticated()
  if (user.role !== 'ADMIN') return fail('FORBIDDEN', 'Admins only.', 403)

  const cfg = streamConfig()
  if (!cfg) return fail('NOT_CONFIGURED', 'Cloudflare Stream is not configured.', 501)

  const length = parseUploadLength(req.headers.get('upload-length'))
  if (!length) return fail('VALIDATION_ERROR', 'Invalid or too large upload (maximum 30 GB).', 400)

  try {
    const { location, uid } = await createTusUpload(cfg, {
      length,
      name: nameFromTusMetadata(req.headers.get('upload-metadata')),
      creator: user.id,
    })
    return new NextResponse(null, {
      status: 201,
      headers: {
        Location: location,
        'stream-media-id': uid,
        'Tus-Resumable': '1.0.0',
        'Access-Control-Expose-Headers': 'Location, stream-media-id, Tus-Resumable',
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    return fail('UPSTREAM_ERROR', (e as Error).message || 'Could not start the upload.', 502)
  }
}
