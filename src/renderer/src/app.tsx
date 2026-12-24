import type { ReactNode } from 'react'
import { Create } from './create'
import { overall } from './format'
import { LessonPage } from './lesson'
import { Review } from './review'
import { SettingsPage } from './settings'
import { api, attempt, go, type Route, set, useApp } from './store'
import { Bar, Button, Icon } from './ui'

export function App(): ReactNode {
  const ready = useApp((s) => s.ready)
  const route = useApp((s) => s.route)
  const error = useApp((s) => s.error)
  if (!ready) return null
  return (
    <div className="shell">
      <Sidebar route={route} />
      <main>
        <UpdateStrip />
        {error && (
          <div className="strip bad" role="alert">
            <p>{error}</p>
            <button type="button" className="icon-button" aria-label="Kapat" onClick={() => set({ error: null })}>
              <Icon name="cross" />
            </button>
          </div>
        )}
        {route.page === 'new' && <Create />}
        {route.page === 'review' && (
          <section className="page narrow">
            <h1>Bugünkü tekrar</h1>
            <Review projectId={null} />
          </section>
        )}
        {route.page === 'settings' && <SettingsPage />}
        {route.page === 'lesson' && <LessonPage key={route.id} id={route.id} />}
      </main>
    </div>
  )
}

function Sidebar({ route }: { route: Route }): ReactNode {
  const projects = useApp((s) => s.projects)
  const counts = useApp((s) => s.counts)
  const claude = useApp((s) => s.claude)
  const due = Object.values(counts).reduce((n, c) => n + c.due, 0)
  return (
    <nav className="sidebar">
      <button type="button" className={route.page === 'new' ? 'on' : ''} onClick={() => go({ page: 'new' })}>
        <Icon name="plus" />
        Yeni ders
      </button>
      <button type="button" className={route.page === 'review' ? 'on' : ''} onClick={() => go({ page: 'review' })}>
        <Icon name="cards" />
        Bugünkü tekrar
        {due > 0 && <em>{due}</em>}
      </button>
      <h2>Derslerim</h2>
      <div className="lessons">
        {projects.length === 0 && <p>Oluşturduğun dersler burada durur.</p>}
        {projects.map((p) => (
          <button type="button" key={p.id} className={route.page === 'lesson' && route.id === p.id ? 'on' : ''} onClick={() => go({ page: 'lesson', id: p.id })}>
            <span>
              {p.title ?? p.source.title}
              {(p.status === 'running' || p.status === 'queued') && <Bar value={overall(p)} />}
              {p.status === 'failed' && <small className="bad">Tamamlanamadı</small>}
              {p.status === 'stopped' && <small>Durduruldu</small>}
            </span>
          </button>
        ))}
      </div>
      <button type="button" className={route.page === 'settings' ? 'on' : ''} onClick={() => go({ page: 'settings' })}>
        <Icon name="gear" />
        Ayarlar
        {claude && !claude.ready && <i className="dot" title="Claude bağlı değil" />}
      </button>
    </nav>
  )
}

function UpdateStrip(): ReactNode {
  const update = useApp((s) => s.update)
  const notice = useApp((s) => s.notice)
  const working = useApp((s) => s.projects.some((p) => p.status === 'running'))
  if (!update) return null
  return (
    <div className="strip">
      <p>{notice ? notice.text : `Yeni sürüm hazır: ${update.version}`}</p>
      {notice ? (
        <Bar value={notice.fraction} />
      ) : (
        <>
          <Button kind="quiet" onClick={() => void api.openLink(update.page)}>
            Neler değişti?
          </Button>
          <Button disabled={working} title={working ? 'Ders bitince güncelleyebilirsin' : undefined} onClick={() => void attempt(() => api.installUpdate()).then(() => set({ notice: null }))}>
            Güncelle ve yeniden aç
          </Button>
        </>
      )}
    </div>
  )
}
