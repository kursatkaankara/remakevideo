import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { markdown } from '@shared/markdown'
import { THEMES } from '@shared/options'
import { type Project, type Published, STEPS } from '@shared/project'
import { clock, overall } from './format'
import { Player, type PlayerHandle } from './player'
import { Review } from './review'
import { SelfTest } from './selftest'
import { api, attempt, useApp } from './store'
import { Bar, Button, Choice, Icon, Popover, Rich } from './ui'
import { VoicePicker } from './voice'

export function LessonPage({ id }: { id: string }): ReactNode {
  const project = useApp((s) => s.projects.find((p) => p.id === id))
  const [published, setPublished] = useState<Published | null>(null)
  const [version, setVersion] = useState(0)
  const status = project?.status
  useEffect(() => {
    void api.published(id).then((p) => {
      setPublished(p)
      setVersion(Date.now())
    })
  }, [id, status])
  if (!project) return null
  return published ? <Ready project={project} published={published} version={version} /> : <Making project={project} />
}

/** What is happening while the lesson is being made. */
function Making({ project }: { project: Project }): ReactNode {
  const running = project.status === 'running' || project.status === 'queued'
  return (
    <section className="page narrow making">
      <h1>{project.title ?? project.source.title}</h1>
      <p className="muted">{project.status === 'queued' ? 'Sırada bekliyor.' : running ? 'Hazırlanıyor. Pencereyi kapatabilirsin, bitince haber verilir.' : project.status === 'stopped' ? 'Durduruldu. Tamamlanan adımlar saklandı.' : 'Bir adım tamamlanamadı.'}</p>
      <Bar value={overall(project)} />
      {project.error && (
        <p className="bad" role="alert">
          {project.error}
        </p>
      )}
      <Steps project={project} />
      <div className="row">
        {running ? (
          <Button onClick={() => void attempt(() => api.stop(project.id))}>Durdur</Button>
        ) : (
          <Button kind="main" onClick={() => void attempt(() => api.resume(project.id))}>
            Devam et
          </Button>
        )}
        {!running && (
          <Button kind="quiet" onClick={() => void attempt(() => api.remove(project.id))}>
            Sil
          </Button>
        )}
        <Cost project={project} />
      </div>
    </section>
  )
}

const Cost = ({ project }: { project: Project }): ReactNode =>
  project.billed && project.usage.usd > 0 ? <p className="muted">Claude API maliyeti: yaklaşık {project.usage.usd.toLocaleString('tr', { style: 'currency', currency: 'USD' })}</p> : null

const Steps = ({ project }: { project: Project }): ReactNode => (
  <ol className="steps">
    {project.steps.map((s) => {
      const state = s.state === 'running' && project.status !== 'running' ? 'waiting' : s.state
      return (
        <li key={s.id} className={state}>
          <span className="mark">{state === 'done' ? <Icon name="check" size={15} /> : state === 'running' ? <span className="spin" /> : null}</span>
          <div>
            <h3>{STEPS.find((x) => x.id === s.id)?.label}</h3>
            {s.detail && state !== 'waiting' && <p>{s.detail}</p>}
            {state === 'running' && s.fraction > 0 && <Bar value={s.fraction} />}
          </div>
        </li>
      )
    })}
  </ol>
)

type Tab = 'watch' | 'notes' | 'test' | 'cards'

function Ready({ project, published, version }: { project: Project; published: Published; version: number }): ReactNode {
  const [tab, setTab] = useState<Tab>('watch')
  const due = useApp((s) => s.counts[project.id]?.due ?? 0)
  const { lesson, study } = published
  const notes = useMemo(() => markdown(study.notes), [study.notes])
  const working = project.status === 'running' || project.status === 'queued'
  const current = project.steps.find((s) => s.state === 'running')
  const tabs: { id: Tab; name: string; count?: number }[] = [
    { id: 'watch', name: 'Ders' },
    { id: 'notes', name: 'Notlar' },
    { id: 'test', name: 'Kendini sına' },
    { id: 'cards', name: 'Kartlar', count: due }
  ]
  return (
    <section className="page lesson">
      <header>
        <h1>{lesson.title}</h1>
        <div className="row">
          <Look project={project} disabled={working} />
          <Popover label="Dışa aktar">
            {(close) => (
              <div className="menu">
                {(
                  [
                    ['video', 'Video (MP4)'],
                    ['notes', 'Notlar (PDF)'],
                    ['cards', 'Kartlar (Anki)'],
                    ['captions', 'Altyazı (SRT)']
                  ] as const
                ).map(([what, name]) => (
                  <button
                    type="button"
                    key={what}
                    onClick={() => {
                      close()
                      void attempt(() => api.exportFile(project.id, what))
                    }}
                  >
                    {name}
                  </button>
                ))}
                <hr />
                <button type="button" onClick={() => (close(), void api.reveal(project.id))}>
                  Finder’da göster
                </button>
                {project.source.kind === 'url' && (
                  <button type="button" onClick={() => (close(), void api.openLink(project.source.location))}>
                    Orijinal videoyu aç
                  </button>
                )}
                <button type="button" className="bad" onClick={() => (close(), void attempt(() => api.remove(project.id)))}>
                  Dersi sil…
                </button>
              </div>
            )}
          </Popover>
        </div>
      </header>
      {working && (
        <div className="strip" role="status">
          <p>{current ? `Ders güncelleniyor: ${STEPS.find((s) => s.id === current.id)?.label.toLocaleLowerCase('tr')}${current.detail ? `, ${current.detail}` : ''}` : 'Güncelleme sırada bekliyor'}</p>
          <Button onClick={() => void api.stop(project.id)}>Durdur</Button>
        </div>
      )}
      {!working && project.status !== 'done' && (
        <div className="strip bad" role="alert">
          <p>{project.error ?? 'Son güncelleme yarıda kaldı. Aşağıda dersin önceki hâli duruyor.'}</p>
          <Button onClick={() => void attempt(() => api.resume(project.id))}>Devam et</Button>
        </div>
      )}
      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button type="button" role="tab" key={t.id} aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.name}
            {!!t.count && <em>{t.count}</em>}
          </button>
        ))}
      </div>
      <div hidden={tab !== 'watch'}>
        <Watch project={project} published={published} version={version} active={tab === 'watch'} working={working} onFinish={() => setTab('test')} />
      </div>
      {tab === 'notes' && (
        <div className="notes narrow">
          {lesson.corrections.length > 0 && (
            <div className="card">
              <h2>Orijinal videodaki hatalar</h2>
              {lesson.corrections.map((c) => (
                <p key={c.said}>
                  <s>{c.said}</s> {c.correct}
                </p>
              ))}
            </div>
          )}
          <article dangerouslySetInnerHTML={{ __html: notes }} />
        </div>
      )}
      {tab === 'test' && <SelfTest questions={study.questions} onCards={() => setTab('cards')} />}
      {tab === 'cards' && (
        <div className="narrow">
          <Review projectId={project.id} />
        </div>
      )}
    </section>
  )
}

/** Changing the voice or theme redraws the lesson without asking Claude again. */
function Look({ project, disabled }: { project: Project; disabled: boolean }): ReactNode {
  const { voice, speed, theme, language } = project.options
  const [draft, setDraft] = useState({ voice, speed, theme, language })
  const changed = draft.voice !== voice || draft.speed !== speed || draft.theme !== theme
  return (
    <Popover label="Ses ve görünüm" wide>
      {(close) => (
        <div className="stack">
          <VoicePicker options={draft} change={(c) => setDraft({ ...draft, ...c })} />
          <Choice label="Görünüm" value={draft.theme} options={THEMES} onChange={(t) => setDraft({ ...draft, theme: t })} />
          <Button
            kind="main"
            disabled={!changed || disabled}
            onClick={() => {
              close()
              void attempt(() => api.restyle(project.id, { voice: draft.voice, speed: draft.speed, theme: draft.theme }))
            }}
          >
            Yeniden çiz
          </Button>
          <p className="muted">Metin aynı kalır, Claude kullanılmaz.</p>
        </div>
      )}
    </Popover>
  )
}

const WISHES = ['Daha basit anlat', 'Farklı bir örnek ver', 'Şemayla göster', 'Daha derine in']

function Watch({ project, published, version, active, working, onFinish }: { project: Project; published: Published; version: number; active: boolean; working: boolean; onFinish: () => void }): ReactNode {
  const player = useRef<PlayerHandle>(null)
  const list = useRef<HTMLDivElement>(null)
  const [now, setNow] = useState(0)
  const [wish, setWish] = useState('')
  const [asking, setAsking] = useState(false)
  const ready = useApp((s) => s.claude?.ready ?? false)
  const scene = published.scenes.findLast((s) => s.start <= now + 0.05) ?? published.scenes[0]
  useEffect(() => {
    // Only the list itself scrolls; scrollIntoView would also move the page.
    const box = list.current
    const row = box?.querySelector<HTMLElement>('[aria-current]')
    if (box && row) box.scrollTo({ top: row.offsetTop - box.clientHeight / 2, behavior: 'smooth' })
  }, [scene.id])
  const send = (text: string): void => {
    if (!text.trim()) return
    setAsking(false)
    setWish('')
    void attempt(() => api.revise(project.id, scene.id, text.trim()))
  }
  return (
    <div className="watch">
      <div>
        <Player ref={player} key={version} src={`media://project/${project.id}/`} version={version} published={published} theme={project.options.theme} active={active} onTime={setNow} onFinish={onFinish} />
        <div className="scene-tools">
          <p>
            <span className="muted">Bu sahne:</span> <b><Rich text={scene.label} /></b>
          </p>
          {!asking && (
            <Button
              icon="pen"
              disabled={working || !ready}
              title={ready ? undefined : 'Önce Ayarlar’dan Claude’u bağla'}
              onClick={() => {
                player.current?.pause()
                setAsking(true)
              }}
            >
              Bu sahneyi yeniden yazdır
            </Button>
          )}
        </div>
        {asking && (
          <form
            className="wish"
            onSubmit={(e) => {
              e.preventDefault()
              send(wish)
            }}
          >
            <div className="row">
              {WISHES.map((w) => (
                <Button key={w} onClick={() => send(w)}>
                  {w}
                </Button>
              ))}
            </div>
            <div className="row">
              <input aria-label="Nasıl değişsin?" placeholder="Ya da kendi isteğini yaz" value={wish} autoFocus onChange={(e) => setWish(e.target.value)} />
              <Button kind="main" type="submit" disabled={!wish.trim()}>
                Gönder
              </Button>
              <Button kind="quiet" onClick={() => setAsking(false)}>
                Vazgeç
              </Button>
            </div>
          </form>
        )}
      </div>
      <div className="outline" ref={list}>
        {published.chapters.map((c, i) => (
          <div key={c.id}>
            <h3>{c.title}</h3>
            {published.scenes
              .filter((s) => s.chapter === i)
              .map((s) => (
                <button type="button" key={s.id} aria-current={s.id === scene.id || undefined} className={s.type === 'quiz' ? 'quiz' : ''} onClick={() => player.current?.seek(s.start)}>
                  {s.type === 'quiz' && <Icon name="question" size={16} />}
                  <Rich text={s.label} />
                  <time>{clock(s.start)}</time>
                </button>
              ))}
          </div>
        ))}
      </div>
    </div>
  )
}
