'use client'

import * as React from 'react'
import { CheckCircle2, Maximize, Minimize, Pause, Play, PlayCircle, Volume2, VolumeX } from 'lucide-react'
import { PlayTracker } from '@/lib/video/youtube'
import { createWatchReporter } from '@/lib/video/watch-reporter'

/* Minimal typing for the parts of the YouTube IFrame Player API that we use. */
interface YTPlayer {
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  getVolume(): number
  setVolume(volume: number): void
  isMuted(): boolean
  mute(): void
  unMute(): void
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

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/**
 * A YouTube lesson video that the course lock can trust:
 *  - nothing from YouTube is loaded until the student presses Play (so no title / Share bar before that),
 *  - it uses YouTube's privacy-enhanced player, shows no suggestions from other channels, and asks YouTube
 *    not to draw its own control bar (controls=0, a documented player setting). The Play / Pause, progress,
 *    volume and fullscreen buttons are our own and sit BELOW the video, never on top of it,
 *  - the seconds that are really played are counted (skipping ahead does not count) and reported to the server,
 *  - at the end a "video finished" message appears BELOW the player (nothing is placed over the video itself,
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
  const [ready, setReady] = React.useState(false)
  const [playing, setPlaying] = React.useState(false)
  const [time, setTime] = React.useState(0)
  const [duration, setDuration] = React.useState(0)
  const [scrub, setScrub] = React.useState<number | null>(null)
  const [muted, setMuted] = React.useState(false)
  const [volume, setVolume] = React.useState(100)
  const [isFs, setIsFs] = React.useState(false)
  const [canFs, setCanFs] = React.useState(false)
  const mount = React.useRef<HTMLDivElement | null>(null)
  const shell = React.useRef<HTMLDivElement | null>(null)
  const playerRef = React.useRef<YTPlayer | null>(null)
  const done = React.useRef(onCompleted)
  done.current = onCompleted

  React.useEffect(() => setCompleted(!!alreadyCompleted), [alreadyCompleted, lessonId])

  React.useEffect(() => {
    setCanFs(typeof document !== 'undefined' && !!document.fullscreenEnabled)
    const onFs = () => setIsFs(document.fullscreenElement === shell.current)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  React.useEffect(() => {
    if (phase !== 'playing') return
    const host = mount.current
    if (!host) return
    let cancelled = false
    let player: YTPlayer | null = null
    let timer: number | undefined
    let sendTimer: number | undefined
    let uiTimer: number | undefined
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
    setReady(false)
    setPlaying(false)
    setTime(0)
    setDuration(0)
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
            controls: 0, // our own Play / Pause / progress / volume / fullscreen buttons sit below the video
            disablekb: 1, // the keyboard shortcuts of the YouTube player are off; our own buttons work with the keyboard
            fs: 0,
            rel: 0, // no suggestions from other channels
            modestbranding: 1,
            playsinline: 1,
            iv_load_policy: 3, // no pop-up notes on the video
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              playerRef.current = e.target
              setReady(true)
              setDuration(e.target.getDuration() || 0)
              setMuted(e.target.isMuted())
              setVolume(e.target.getVolume())
              e.target.playVideo()
            },
            onStateChange: (e) => {
              setPlaying(e.data === STATE.PLAYING || e.data === STATE.BUFFERING)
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
        // four times a second: keep the progress bar and the clock up to date
        uiTimer = window.setInterval(() => {
          if (!player || typeof player.getCurrentTime !== 'function') return
          setTime(player.getCurrentTime())
          const d = player.getDuration()
          if (d) setDuration(d)
        }, 250)
        if (track) {
          // every half second: if it is playing, count the time that passed
          timer = window.setInterval(() => {
            if (!player || typeof player.getPlayerState !== 'function') return
            const isPlaying = player.getPlayerState() === STATE.PLAYING
            tracker.tick(player.getCurrentTime(), isPlaying)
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
      window.clearInterval(uiTimer)
      document.removeEventListener('visibilitychange', onHide)
      if (track) void flush(true)
      playerRef.current = null
      try {
        player?.destroy()
      } catch {
        /* already gone */
      }
      host.replaceChildren()
    }
  }, [phase, videoId, lessonId, track])

  const togglePlay = () => {
    const p = playerRef.current
    if (!p) return
    if (playing) p.pauseVideo()
    else p.playVideo()
  }

  const commitSeek = () => {
    const p = playerRef.current
    if (p && scrub !== null) {
      p.seekTo(scrub, true)
      setTime(scrub)
    }
    setScrub(null)
  }

  const toggleMute = () => {
    const p = playerRef.current
    if (!p) return
    if (p.isMuted()) {
      p.unMute()
      setMuted(false)
    } else {
      p.mute()
      setMuted(true)
    }
  }

  const changeVolume = (v: number) => {
    const p = playerRef.current
    if (!p) return
    p.setVolume(v)
    setVolume(v)
    if (v > 0 && p.isMuted()) {
      p.unMute()
      setMuted(false)
    }
  }

  const toggleFullscreen = () => {
    const el = shell.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void el.requestFullscreen?.()
  }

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

  const shown = scrub ?? time
  const barMax = Math.max(duration, 1)

  return (
    <div className="space-y-3">
      <div ref={shell} className={isFs ? 'flex h-full w-full flex-col justify-center bg-black' : 'overflow-hidden rounded-lg bg-slate-900'}>
        <div className={isFs ? 'relative min-h-0 w-full flex-1 bg-black' : 'relative aspect-video w-full bg-black'}>
          <div ref={mount} className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full" />
          {problem ? (
            <p role="alert" className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white">
              {problem}
            </p>
          ) : null}
        </div>
        {/* Our own controls, BELOW the video (never on top of it) */}
        <div data-testid="video-controls" className="flex items-center gap-3 px-3 py-2 text-white">
          <button
            type="button"
            onClick={togglePlay}
            disabled={!ready}
            aria-label={playing ? 'Pause' : 'Play'}
            className="rounded p-1.5 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40"
          >
            {playing ? <Pause className="h-5 w-5" aria-hidden="true" /> : <Play className="h-5 w-5" aria-hidden="true" />}
          </button>
          <span className="w-24 shrink-0 text-xs tabular-nums text-slate-200">
            {clock(shown)} / {clock(duration)}
          </span>
          <input
            type="range"
            min={0}
            max={barMax}
            step={1}
            value={Math.min(shown, barMax)}
            disabled={!ready || duration <= 0}
            onChange={(e) => setScrub(Number(e.target.value))}
            onPointerUp={commitSeek}
            onKeyUp={commitSeek}
            onBlur={commitSeek}
            aria-label="Video progress"
            aria-valuetext={`${clock(shown)} of ${clock(duration)}`}
            className="h-1.5 min-w-0 flex-1 cursor-pointer accent-red-500 disabled:cursor-not-allowed"
          />
          <button
            type="button"
            onClick={toggleMute}
            disabled={!ready}
            aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
            className="rounded p-1.5 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40"
          >
            {muted || volume === 0 ? <VolumeX className="h-5 w-5" aria-hidden="true" /> : <Volume2 className="h-5 w-5" aria-hidden="true" />}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={muted ? 0 : volume}
            disabled={!ready}
            onChange={(e) => changeVolume(Number(e.target.value))}
            aria-label="Volume"
            className="hidden h-1.5 w-20 cursor-pointer accent-white sm:block"
          />
          {canFs ? (
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFs ? 'Exit full screen' : 'Full screen'}
              className="rounded p-1.5 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            >
              {isFs ? <Minimize className="h-5 w-5" aria-hidden="true" /> : <Maximize className="h-5 w-5" aria-hidden="true" />}
            </button>
          ) : null}
        </div>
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