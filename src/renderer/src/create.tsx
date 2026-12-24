import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import { LANGUAGES, type LessonOptions, LEVELS, longestFor, MODES, modeOf, targetMinutes, THEMES } from '@shared/options'
import type { Source } from '@shared/project'
import { Connect } from './connect'
import { clock, span } from './format'
import { api, attempt, go, message, saveSettings, useApp } from './store'
import { Button, Choice, Select, Toggle } from './ui'
import { VoicePicker } from './voice'

const LINK = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+\/\S+$/

export function Create(): ReactNode {
  const saved = useApp((s) => s.settings.options)
  const claude = useApp((s) => s.claude)
  const first = useApp((s) => s.projects.length === 0)
  const [link, setLink] = useState('')
  const [source, setSource] = useState<Source | null>(null)
  const [looking, setLooking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [options, setOptions] = useState<LessonOptions>({ ...saved, note: '' })
  const [starting, setStarting] = useState(false)
  const latest = useRef('')

  const look = async (location: string): Promise<void> => {
    latest.current = location
    setProblem(null)
    setSource(null)
    if (!location) return setLooking(false)
    setLooking(true)
    try {
      const found = await api.inspect(location)
      if (latest.current === location) setSource(found)
    } catch (e) {
      if (latest.current === location) setProblem(message(e))
    }
    if (latest.current === location) setLooking(false)
  }

  useEffect(() => {
    const over = (e: DragEvent): void => e.preventDefault()
    const drop = (e: DragEvent): void => {
      e.preventDefault()
      const file = e.dataTransfer?.files[0]
      const text = file ? api.pathOf(file) : (e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || '').trim()
      if (!text) return
      setLink(text)
      void look(text)
    }
    addEventListener('dragover', over)
    addEventListener('drop', drop)
    return () => {
      removeEventListener('dragover', over)
      removeEventListener('drop', drop)
    }
  }, [])

  const change = (c: Partial<LessonOptions>): void => setOptions((o) => ({ ...o, ...c }))
  const start = async (): Promise<void> => {
    if (!source) return
    setStarting(true)
    await saveSettings({ options: { ...options, note: '' } })
    const id = await attempt(() => api.createProject(source, options))
    setStarting(false)
    if (id) go({ page: 'lesson', id })
  }
  const sample = async (): Promise<void> => {
    const id = await attempt(() => api.createSample())
    if (id) go({ page: 'lesson', id })
  }

  return (
    <section className="page narrow create">
      <h1>Yeni ders</h1>
      <form
        className="link"
        onSubmit={(e) => {
          e.preventDefault()
          void look(link.trim())
        }}
      >
        <input
          aria-label="Video bağlantısı"
          placeholder="YouTube bağlantısını yapıştır"
          value={link}
          autoFocus
          spellCheck={false}
          onChange={(e) => {
            const text = e.target.value
            setLink(text)
            if (LINK.test(text.trim()) || !text.trim()) void look(text.trim())
          }}
        />
        <Button
          icon="file"
          onClick={async () => {
            const file = await api.pickVideo()
            if (!file) return
            setLink(file)
            void look(file)
          }}
        >
          Dosya seç
        </Button>
      </form>
      {looking && <p className="muted" role="status"><span className="spin" /> Videoya bakılıyor…</p>}
      {problem && <p className="bad" role="alert">{problem}</p>}

      {!source && !looking && !problem && (
        <>
          {claude && !claude.ready && (
            <div className="card">
              <h2>Önce Claude’u bağla</h2>
              <p>Dersi Claude yazar: videoyu inceler, planı kurar, sahneleri ve soruları hazırlar.</p>
              <Connect />
            </div>
          )}
          {first && (
            <p className="muted">
              Sonucun nasıl göründüğünü merak ediyorsan{' '}
              <button type="button" className="link-button" onClick={() => void sample()}>
                dört dakikalık örnek dersi oluştur
              </button>
              . Claude gerekmez.
            </p>
          )}
        </>
      )}

      {source && (
        <>
          <div className="found">
            {source.thumbnail ? <img src={source.thumbnail} alt="" /> : <div className="noimage" />}
            <div>
              <h2>{source.title}</h2>
              <p>
                {source.channel && `${source.channel}, `}
                {clock(source.duration)}
              </p>
              {!source.captions && <p className="muted">Altyazısı yok. Konuşma bu Mac’te yazıya dökülecek, bu biraz zaman alır (ilk seferde 564 MB model indirilir).</p>}
            </div>
          </div>
          <Modes source={source} options={options} change={change} />
          <Details options={options} change={change} />
          {claude && !claude.ready && (
            <div className="card">
              <h2>Claude’u bağla</h2>
              <Connect />
            </div>
          )}
          <div className="row end">
            <Button kind="main" busy={starting} disabled={!claude?.ready} onClick={() => void start()}>
              Dersi oluştur
            </Button>
          </div>
        </>
      )}
    </section>
  )
}

/** Each mode shows how long the remade lesson is next to the original. */
function Modes({ source, options, change }: { source: Source; options: LessonOptions; change: (c: Partial<LessonOptions>) => void }): ReactNode {
  const original = source.duration / 60
  const lengthOf = (mode: LessonOptions['mode']): number => targetMinutes(mode, mode === options.mode ? options.minutes : null, original)
  const longest = Math.max(original, ...MODES.map((m) => lengthOf(m.id)))
  const mode = modeOf(options.mode)
  const most = longestFor(mode, original)
  return (
    <fieldset className="modes">
      <legend>Nasıl anlatılsın?</legend>
      <div className="original">
        <span>Orijinal video</span>
        <i style={{ '--w': original / longest } as CSSProperties} />
        <b>{span(original)}</b>
      </div>
      {MODES.map((m) => (
        <label key={m.id} className={m.id === options.mode ? 'on' : ''}>
          <input type="radio" name="mode" checked={m.id === options.mode} onChange={() => change({ mode: m.id, minutes: m.minutes })} />
          <span>
            {m.name}
            <small>{m.tagline}</small>
          </span>
          <i style={{ '--w': lengthOf(m.id) / longest } as CSSProperties} />
          <b>{span(lengthOf(m.id))}</b>
        </label>
      ))}
      {mode.range && most > mode.range[0] && (
        <label className="slider">
          <span>Süre</span>
          <input type="range" min={mode.range[0]} max={most} value={lengthOf(mode.id)} onChange={(e) => change({ minutes: Number(e.target.value) })} />
          <b>{lengthOf(mode.id)} dk</b>
        </label>
      )}
    </fieldset>
  )
}

function Details({ options, change }: { options: LessonOptions; change: (c: Partial<LessonOptions>) => void }): ReactNode {
  return (
    <>
      <label className="field">
        <span>Claude’a not (isteğe bağlı)</span>
        <textarea rows={2} placeholder="Örneğin: türev kısmını zaten biliyorum, integral örneklerine ağırlık ver." value={options.note} onChange={(e) => change({ note: e.target.value })} />
      </label>
      <details className="more">
        <summary>Seviye, dil, ses ve görünüm</summary>
        <div className="stack">
          <Choice label="Seviye" value={options.level} options={LEVELS} onChange={(level) => change({ level })} />
          <Select label="Anlatım dili" value={options.language} onChange={(language) => change({ language, ...(options.voice.startsWith('system:') ? { voice: 'neural:6' } : {}) })}>
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
          <VoicePicker options={options} change={change} />
          <Choice label="Görünüm" value={options.theme} options={THEMES} onChange={(theme) => change({ theme })} />
          <Choice
            label="Çözünürlük"
            value={options.height}
            options={[
              { id: 1080, name: '1080p' },
              { id: 720, name: '720p' }
            ]}
            onChange={(height) => change({ height })}
          />
          <Toggle label="Tahtayı ve slaytları da incele" hint="Claude videodan seçilen kareleri görür. Çizim ve formül geçen derslerde önemlidir." value={options.sourceFrames} onChange={(sourceFrames) => change({ sourceFrames })} />
          <Toggle label="Claude çizimleri kontrol etsin" hint="Her şema çizildikten sonra bir kez daha gözden geçirilir. Biraz daha uzun sürer." value={options.review} onChange={(review) => change({ review })} />
        </div>
      </details>
    </>
  )
}
