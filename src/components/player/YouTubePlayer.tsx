'use client'

import * as React from 'react'
import { CheckCircle2, PlayCircle } from 'lucide-react'
import { PlayTracker } from '@/lib/video/youtube'
import { createWatchReporter } from '@/lib/video/watch-reporter'

/* Minimal typing for the parts of the YouTube IFrame Player API that we use. */
interface YTPlayer {
  playVideo(): void
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  destroy(): void
}
interface YTApi {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string
      host?: string
      width?: string
      height?: string
      playerVars?: Record<string, string | number>
      events?: {
        onReady?: (e: { target: YTPlayer }) => void
        onStateChange?: (e: { data: number; target: YTPlayer }) => void
      }
    },
  ) => YTPlayer
}
declare global {
  interface Window {
    YT?: YTApi
    onYouTubeIframeAPIReady?: () => void
  }
}

const STATE = { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3 } as const

let apiPromise: Promise<YTApi> | null = null
function loadYouTubeApi(): Promise<YTApi> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'))
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (apiPromise) return apiPromise
  apiPromise = new Promise<YTApi>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previous?.()
      if (window.YT?.Player) resolve(window.YT)
      else reject(new Error('YouTube player did not start'))
    }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    s.async = true
    s.onerror = () => {
      apiPromise = null
      reject(new Error('YouTube could not be reached'))
    }
    document.head.appendChild(s)
  })
  return apiPromise
}

type Phase = 'cover' | 'playing'

/**
 * A YouTube lesson video that the course lock can trust:
 *  - nothing from YouTube is loaded until the student presses Play (so no title / Share bar before that),
 *  - it uses YouTube's privacy-enhanced player and shows no suggestions from other channels,
 *  - the seconds that are really played are counted (skipping ahead does not count) and reported to the server,
 *  - at the end a "video finished" message appears BELOW the player (YouTube's own end screen is left untouched,
 *    as YouTube's policies require).
 */
export function YouTubePlayer({
  videoId,
  title,
  lessonId,
  track,
  alreadyCompleted,
  onCompleted,
}: {
  videoId: string
  title: string
  lessonId: string
  /** false for staff previews and the like: play only, report nothing */
  track: boolean
  alreadyCompleted?: boolean
  onCompleted?: () => void
}) {
  const [phase, setPhase] = React.useState<Phase>('cover')
  const [finished, setFinished] = React.useState(false)
  const [completed, setCompleted] = React.useState(!!alreadyCompleted)
  const [problem, setProblem] = React.useState<string | null>(null)
  const mount = React.useRef<HTMLDivElement | null>(null)
  const done = React.useRef(onCompleted)
  done.current = onCompleted

  React.useEffect(() => setCompleted(!!alreadyCompleted), [alreadyCompleted, lessonId])

  React.useEffect(() => {
    if (phase !== 'playing') return
    const host = mount.current
    if (!host) return
    let cancelled = false
    let player: YTPlayer | null = null
    let timer: number | undefined
    let sendTimer: number | undefined
    const tracker = new PlayTracker(3)
    const flush = createWatchReporter(lessonId, tracker, {
      getDuration: () => player?.getDuration() ?? 0,
      onCompleted: () => {
        setCompleted(true)
        done.current?.()
      },
    })
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        tracker.break()
        void flush(true)
      }
    }

    setProblem(null)
    setFinished(false)
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return
        const target = document.createElement('div')
        host.appendChild(target)
        player = new YT.Player(target, {
          videoId,
          host: 'https://www.youtube-nocookie.com',
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 1,
            rel: 0, // no suggestions from other channels
            modestbranding: 1,
            playsinline: 1,
            iv_load_policy: 3, // no pop-up notes on the video
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => e.target.playVideo(),
            onStateChange: (e) => {
              if (e.data === STATE.PLAYING) {
                setFinished(false)
              } else if (e.data === STATE.PAUSED) {
                tracker.tick(e.target.getCurrentTime(), true) // count up to the moment of the pause
                tracker.break()
                if (track) void flush()
              } else if (e.data === STATE.ENDED) {
                tracker.tick(e.target.getCurrentTime(), true)
                tracker.break()
                if (track) {
                  void flush().then(() => {
                    if (!cancelled) setFinished(true)
                  })
                } else setFinished(true)
              }
            },
          },
        })
        if (track) {
          // every half second: if it is playing, count the time that passed
          timer = window.setInterval(() => {
            if (!player) return
            const playing = player.getPlayerState() === STATE.PLAYING
            tracker.tick(player.getCurrentTime(), playing)
          }, 500)
          sendTimer = window.setInterval(() => void flush(), 15000)
          document.addEventListener('visibilitychange', onHide)
        }
      })
      .catch(() => {
        if (!cancelled) setProblem('The video could not be loaded. Check your internet connection and try again.')
      })

    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.clearInterval(sendTimer)
      document.removeEventListener('visibilitychange', onHide)
      if (track) void flush(true)
      try {
        player?.destroy()
      } catch {
        /* already gone */
      }
      host.replaceChildren()
    }
  }, [phase, videoId, lessonId, track])

  if (phase === 'cover') {
    return (
      <button
        type="button"
        data-testid="video-cover"
        onClick={() => setPhase('playing')}
        aria-label={`Play video: ${title}`}
        className="group flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-lg bg-slate-900 p-6 text-center text-white"
      >
        <PlayCircle className="h-20 w-20 text-white/90 transition-transform group-hover:scale-105" aria-hidden="true" />
        <span className="font-display text-lg font-bold">{title}</span>
        <span className="text-sm text-slate-300">{completed ? 'Watch again' : 'Press to play'}</span>
      </button>
    )
  }

  return (
    <div className="space-y-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
        <div ref={mount} className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full" />
        {problem ? (
          <p role="alert" className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white">
            {problem}
          </p>
        ) : null}
      </div>
      {finished ? (
        <p
          data-testid="video-finished"
          role="status"
          className="flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-sm"
        >
          <CheckCircle2 className={`mt-0.5 h-5 w-5 shrink-0 ${completed ? 'text-emerald-600' : 'text-muted-foreground'}`} aria-hidden="true" />
          {completed || !track
            ? 'Video complete. Use the buttons below to continue.'
            : 'Video finished, but some parts were skipped. Watch the whole video to unlock the next step.'}
        </p>
      ) : null}
    </div>
  )
}
