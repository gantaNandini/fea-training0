'use client'

import * as React from 'react'

/**
 * Plays an HLS stream (Cloudflare Stream) in a normal <video> element. Using a real <video> keeps the
 * lesson watch tracking (90 % rule, quiz lock) working, which an <iframe> player would not allow.
 * hls.js (loaded only when needed) does the playing; the browser's own HLS is the fallback.
 */
export function HlsVideo({
  src,
  videoRef,
  title,
}: {
  src: string
  videoRef: React.RefObject<HTMLVideoElement | null>
  title: string
}) {
  const [problem, setProblem] = React.useState<string | null>(null)

  React.useEffect(() => {
    const video = videoRef.current
    if (!video) return
    setProblem(null)
    let hls: { destroy: () => void } | null = null
    let native = false
    let cancelled = false
    const notReady = 'This video is not available yet. If it was just uploaded it may still be processing. Please try again in a few minutes.'
    const onNativeError = () => setProblem(notReady)

    // hls.js first (same behaviour in every browser); the browser's own HLS only if hls.js can not run (older iPhones)
    void import('hls.js').then(({ default: Hls }) => {
      if (cancelled) return
      if (Hls.isSupported()) {
        const instance = new Hls()
        hls = instance
        let retries = 0
        instance.on(Hls.Events.ERROR, (_e, data) => {
          if (!data.fatal) return
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && retries < 2) {
            retries += 1
            instance.startLoad()
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && retries < 2) {
            retries += 1
            instance.recoverMediaError()
          } else {
            setProblem(notReady)
          }
        })
        instance.loadSource(src)
        instance.attachMedia(video)
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        native = true
        video.addEventListener('error', onNativeError)
        video.src = src
      } else {
        setProblem('This browser cannot play this video. Please use a recent version of Chrome, Edge, Firefox or Safari.')
      }
    })

    return () => {
      cancelled = true
      hls?.destroy()
      if (native) {
        video.removeEventListener('error', onNativeError)
        video.removeAttribute('src')
        video.load()
      }
    }
  }, [src, videoRef])

  return (
    <div className="space-y-2">
      <video
        ref={videoRef}
        title={title}
        controls
        controlsList="nodownload"
        playsInline
        className="aspect-video w-full rounded-lg bg-black"
      />
      {problem ? (
        <p role="alert" className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          {problem}
        </p>
      ) : null}
    </div>
  )
}
