import { ApiError, fail, forbidden, ok, unauthenticated } from '@/lib/api/http'
import { getFreshUser } from '@/lib/auth/guards'
import { getLessonAccess, touchEnrollment } from '@/lib/data/progress'
import { assertLessonAccess } from '@/lib/progress-service'
import { videoProvider } from '@/lib/video'
import { storage } from '@/lib/storage'
import { isPlaceholder } from '@/lib/placeholder'
import { displayFileName, fileKindOf, isHostedFile, isStreamRef, r2KeyOf, streamUidOf } from '@/lib/lesson-file'
import { R2_PLAYBACK_TTL_SECONDS, presignUrl, r2Config, signedObjectUrl } from '@/lib/r2'
import { manifestUrl, resolveStreamHost, signStreamToken, streamConfig } from '@/lib/stream'

export const dynamic = 'force-dynamic'

/**
 * REQ-280C / REQ-181: 401 unauthenticated, 403 not enrolled and not a free preview, 200 with
 * short-lived playback/file URLs otherwise. Raw videoUrl/fileUrl never leave the server.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string; lessonId: string }> }) {
  const user = await getFreshUser()
  if (!user) return unauthenticated()
  const { slug, lessonId } = await ctx.params

  const access = await getLessonAccess(user.id, slug, lessonId)
  if (!access) return fail('NOT_FOUND', 'Lesson not found.', 404)
  if (!access.allowed) return forbidden('Enrol in this course to watch this lesson.')

  // sequential lock: the video/file of a locked lesson is never handed out
  if (access.enrolled && !access.isFreePreview) {
    try {
      await assertLessonAccess({ id: user.id, role: user.role }, lessonId)
    } catch (e) {
      if (e instanceof ApiError) return fail(e.code, e.message, e.status)
      throw e
    }
  }

  if (access.enrolled) await touchEnrollment(user.id, access.courseId, access.lessonId)

  const expiresAt = Math.floor(Date.now() / 1000) + 300
  if (access.type === 'VIDEO') {
    // a video in Cloudflare Stream: the address is signed here, only after the checks above passed
    if (isStreamRef(access.videoUrl)) {
      const uid = streamUidOf(access.videoUrl)
      const cfg = streamConfig()
      if (!uid || !cfg) return fail('NOT_CONFIGURED', 'Video playback is not set up yet. Please try again later.', 503)
      const { token, exp } = signStreamToken(uid, { keyId: cfg.keyId, signingKey: cfg.signingKey, ttlSeconds: cfg.tokenTtlSeconds })
      const host = await resolveStreamHost(cfg, uid)
      return ok({ type: 'VIDEO', playback: { kind: 'hls', src: manifestUrl(host, token) }, expiresAt: exp })
    }
    // a video in the private R2 bucket: the address is signed here, only after the checks above passed
    const r2Key = r2KeyOf(access.videoUrl)
    if (r2Key) {
      const cfg = r2Config()
      if (!cfg) return fail('NOT_CONFIGURED', 'Video playback is not set up yet. Please try again later.', 503)
      return ok({
        type: 'VIDEO',
        playback: { kind: 'file', src: signedObjectUrl(cfg, 'GET', r2Key, R2_PLAYBACK_TTL_SECONDS), media: fileKindOf(r2Key) === 'audio' ? 'audio' : 'video' },
        fileName: displayFileName(access.videoUrl as string),
        expiresAt: Math.floor(Date.now() / 1000) + R2_PLAYBACK_TTL_SECONDS,
      })
    }
    // an uploaded video/audio file (not a YouTube/Vimeo link)
    if (isHostedFile(access.videoUrl)) {
      const ref = access.videoUrl as string
      return ok({
        type: 'VIDEO',
        playback: { kind: 'file', src: storage.getSignedUrl(ref), media: fileKindOf(ref) === 'audio' ? 'audio' : 'video' },
        fileName: displayFileName(ref),
        expiresAt,
      })
    }
    const playback = videoProvider.getPlayback(access.videoUrl, { lessonId, userId: user.id })
    return ok({ type: 'VIDEO', playback: { kind: playback.kind, src: playback.src }, expiresAt: playback.expiresAt })
  }
  if (access.type === 'DOCUMENT') {
    const key = access.fileUrl
    // a document in the private R2 bucket: the address is signed here, only after the checks above passed
    const docKey = r2KeyOf(key)
    if (docKey) {
      const cfg = r2Config()
      if (!cfg) return fail('NOT_CONFIGURED', 'File download is not set up yet. Please try again later.', 503)
      const kind = fileKindOf(docKey)
      const name = displayFileName(key as string)
      const needsDownload = kind === 'other'
      const fileUrl = presignUrl({
        method: 'GET',
        host: cfg.host,
        path: `/${cfg.bucket}/${docKey}`,
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
        expiresSeconds: R2_PLAYBACK_TTL_SECONDS,
        extraQuery: needsDownload ? { 'response-content-disposition': `attachment; filename="${name.replace(/[^A-Za-z0-9._-]+/g, '_')}"` } : undefined,
      })
      return ok({ type: 'DOCUMENT', fileUrl, fileKind: kind, fileName: name, expiresAt: Math.floor(Date.now() / 1000) + R2_PLAYBACK_TTL_SECONDS })
    }
    const fileUrl = key && !isPlaceholder(key) ? storage.getSignedUrl(key) : null
    return ok({ type: 'DOCUMENT', fileUrl, fileKind: key ? fileKindOf(key) : 'other', fileName: key ? displayFileName(key) : null, expiresAt })
  }
  return ok({ type: 'QUIZ', expiresAt })
}
