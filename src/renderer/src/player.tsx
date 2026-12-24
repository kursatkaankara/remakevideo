import { type CSSProperties, type ReactNode, type Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Published, QuizStop } from '@shared/project'
import { clock } from './format'
import { Button, Icon, Rich } from './ui'

export interface PlayerHandle {
  seek: (t: number) => void
  pause: () => void
}

interface Props {
  src: string
  version: number
  published: Published
  theme: string
  active: boolean
  onTime: (t: number) => void
  onFinish: () => void
  ref: Ref<PlayerHandle>
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2]
const remembered = (key: string, fallback: string): string => localStorage.getItem(key) ?? fallback

/** Plays the lesson and stops at each question until the learner has answered. */
export function Player({ src, version, published, theme, active, onTime, onFinish, ref }: Props): ReactNode {
  const video = useRef<HTMLVideoElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const last = useRef(0)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [ended, setEnded] = useState(false)
  const [quiz, setQuiz] = useState<QuizStop | null>(null)
  const [stops, setStops] = useState(remembered('stops', '1') === '1')
  const [captions, setCaptions] = useState(remembered('captions', '0') === '1')
  const [speed, setSpeed] = useState(Number(remembered('speed', '1')))
  const { duration, chapters, quizzes } = published

  const seek = useCallback((t: number) => {
    const v = video.current
    if (!v) return
    setQuiz(null)
    setEnded(false)
    v.currentTime = t
    last.current = t
    setTime(t)
  }, [])
  const play = useCallback(() => void video.current?.play().catch(() => undefined), [])
  const toggle = useCallback(() => {
    const v = video.current
    if (!v || quiz) return
    if (v.paused) play()
    else v.pause()
  }, [play, quiz])

  useImperativeHandle(ref, () => ({ seek: (t) => (seek(t), play()), pause: () => video.current?.pause() }), [seek, play])
  useEffect(() => onTime(time), [onTime, time])
  useEffect(() => {
    if (!active) video.current?.pause()
  }, [active])
  useEffect(() => {
    if (video.current) video.current.playbackRate = speed
    localStorage.setItem('speed', String(speed))
  }, [speed])
  useEffect(() => localStorage.setItem('stops', stops ? '1' : '0'), [stops])
  useEffect(() => {
    const track = video.current?.textTracks[0]
    if (track) track.mode = captions ? 'showing' : 'hidden'
    localStorage.setItem('captions', captions ? '1' : '0')
  }, [captions])

  // The clock is read every frame so the pause lands exactly when the question is out.
  useEffect(() => {
    if (!playing) return
    let id = 0
    const tick = (): void => {
      const v = video.current
      if (v) {
        const t = v.currentTime
        const due = stops ? quizzes.find((q) => last.current < q.askAt && t >= q.askAt && t < q.revealAt) : undefined
        if (due) {
          v.pause()
          setQuiz(due)
        }
        if (due || Math.abs(t - last.current) > 0.2) setTime(t)
        if (due || t >= last.current + 0.2 || t < last.current) last.current = t
      }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, stops, quizzes])

  useEffect(() => {
    if (!active) return
    const key = (e: KeyboardEvent): void => {
      const v = video.current
      if (!v || e.metaKey || e.ctrlKey || (e.target as HTMLElement).matches('input:not([type=range]), textarea, select, button')) return
      if (e.key === ' ') toggle()
      else if (e.key === 'ArrowLeft') seek(Math.max(0, v.currentTime - 5))
      else if (e.key === 'ArrowRight') seek(Math.min(duration - 0.1, v.currentTime + 5))
      else if (e.key === 'f') void full()
      else if (e.key === 'c') setCaptions((c) => !c)
      else if (e.key === 'Escape' && document.fullscreenElement) void document.exitFullscreen()
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [active, toggle, seek, duration])

  const full = async (): Promise<void> => {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await frame.current?.requestFullscreen()
  }

  return (
    <div className="player" ref={frame} data-theme={theme}>
      <div className="screen">
        <video
          ref={video}
          src={`${src}video.mp4?v=${version}`}
          poster={`${src}poster.jpg?v=${version}`}
          crossOrigin="anonymous"
          preload="metadata"
          onClick={toggle}
          onPlay={() => (setPlaying(true), setEnded(false))}
          onPause={() => setPlaying(false)}
          onSeeked={(e) => setTime(e.currentTarget.currentTime)}
          onEnded={() => (setPlaying(false), setEnded(true))}
          onLoadedMetadata={(e) => {
            e.currentTarget.playbackRate = speed
            e.currentTarget.textTracks[0].mode = captions ? 'showing' : 'hidden'
          }}
        >
          <track kind="captions" src={`${src}captions.vtt?v=${version}`} />
        </video>
        {!playing && !quiz && !ended && (
          <button type="button" className="big-play" aria-label="Oynat" onClick={toggle}>
            <Icon name="play" size={34} />
          </button>
        )}
        {quiz && (
          <Question
            key={quiz.sceneId}
            quiz={quiz}
            onExplain={() => {
              seek(quiz.revealAt)
              play()
            }}
            onSkip={() => {
              seek(published.scenes.find((s) => s.id === quiz.sceneId)!.end)
              play()
            }}
          />
        )}
        {ended && (
          <div className="overlay">
            <h2>Ders bitti. Şimdi ne kadarı kaldı, bak.</h2>
            <div className="row">
              <Button kind="main" onClick={onFinish}>
                Kendini sına
              </Button>
              <Button onClick={() => (seek(0), play())}>Baştan izle</Button>
            </div>
          </div>
        )}
      </div>
      <div
        className="controls"
        onClick={(e) => {
          // After a mouse click the space bar should play or pause, not press the same button again.
          if (e.detail > 0 && document.activeElement instanceof HTMLElement && document.activeElement.matches('button, [type=checkbox]')) document.activeElement.blur()
        }}
      >
        <div className="scrub">
          {chapters.map((c) => (
            <span key={c.id} title={c.title} style={{ flexGrow: c.end - c.start }}>
              <i style={{ width: `${Math.min(1, Math.max(0, (time - c.start) / (c.end - c.start))) * 100}%` }} />
            </span>
          ))}
          {quizzes.map((q) => (
            <b key={q.sceneId} style={{ left: `${(q.askAt / duration) * 100}%` } as CSSProperties} />
          ))}
          <input type="range" aria-label="Konum" aria-valuetext={clock(time)} min={0} max={duration} step={0.1} value={time} onChange={(e) => seek(Number(e.target.value))} />
        </div>
        <div className="buttons">
          <button type="button" className="icon-button" aria-label={playing ? 'Duraklat' : 'Oynat'} onClick={toggle}>
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <button type="button" className="icon-button" aria-label="10 saniye geri" onClick={() => seek(Math.max(0, time - 10))}>
            <Icon name="back" />
          </button>
          <span className="time">
            {clock(time)} / {clock(duration)}
          </span>
          <label className="stops">
            <input type="checkbox" role="switch" checked={stops} onChange={(e) => setStops(e.target.checked)} />
            Sorularda dur
          </label>
          <select aria-label="Oynatma hızı" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s.toLocaleString('tr')}×
              </option>
            ))}
          </select>
          <button type="button" className="icon-button" aria-label="Altyazı" aria-pressed={captions} onClick={() => setCaptions(!captions)}>
            <Icon name="captions" />
          </button>
          <button type="button" className="icon-button" aria-label="Tam ekran" onClick={() => void full()}>
            <Icon name="full" />
          </button>
        </div>
      </div>
    </div>
  )
}

function Question({ quiz, onExplain, onSkip }: { quiz: QuizStop; onExplain: () => void; onSkip: () => void }): ReactNode {
  const [picked, setPicked] = useState<string | null>(null)
  const [own, setOwn] = useState('')
  const answered = picked !== null
  const right = quiz.options ? picked === quiz.answer : null
  return (
    <div className="overlay question">
      <Rich as="h2" text={quiz.question} />
      {quiz.options ? (
        <div className="answers">
          {quiz.options.map((o, i) => (
            <button type="button" key={o.id} disabled={answered} className={!answered ? '' : o.id === quiz.answer ? 'right' : o.id === picked ? 'wrong' : 'rest'} onClick={() => setPicked(o.id)}>
              <i>{'ABCD'[i]}</i>
              <Rich text={o.text} />
            </button>
          ))}
        </div>
      ) : (
        <textarea rows={3} aria-label="Cevabın" placeholder="Cevabını kendi cümlelerinle yaz ya da sesli söyle" value={own} readOnly={answered} onChange={(e) => setOwn(e.target.value)} />
      )}
      {answered ? (
        <div className="verdict" role="status">
          <p>
            {right === null ? <Rich as="span" className="model" text={quiz.answer} /> : <b className={right ? 'good' : 'bad'}>{right ? 'Doğru.' : 'Yanlış.'}</b>} <Rich text={quiz.explanation} />
          </p>
          <div className="row">
            <Button kind="main" autoFocus onClick={onExplain}>
              Açıklamayı dinle
            </Button>
            <Button onClick={onSkip}>Devam et</Button>
          </div>
        </div>
      ) : (
        !quiz.options && (
          <Button kind="main" onClick={() => setPicked('')}>
            Cevabı göster
          </Button>
        )
      )}
    </div>
  )
}
