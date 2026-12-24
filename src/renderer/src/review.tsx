import { type ReactNode, useCallback, useEffect, useState } from 'react'
import type { DueCard, Rating } from '@shared/api'
import { api, go, refreshCounts, useApp } from './store'
import { Button, Rich } from './ui'

const RATINGS: { id: Rating; name: string }[] = [
  { id: 1, name: 'Hatırlayamadım' },
  { id: 2, name: 'Zorlandım' },
  { id: 3, name: 'Hatırladım' },
  { id: 4, name: 'Çok kolaydı' }
]

/** Spaced repetition: say the answer first, then look, then rate how it went. */
export function Review({ projectId }: { projectId: string | null }): ReactNode {
  const [queue, setQueue] = useState<DueCard[] | null>(null)
  const [open, setOpen] = useState(false)
  const [next, setNext] = useState<Record<Rating, string> | null>(null)
  const [done, setDone] = useState(0)
  const total = useApp((s) => (projectId ? (s.counts[projectId]?.total ?? 0) : Object.values(s.counts).reduce((n, c) => n + c.total, 0)))
  const card = queue?.[0]

  const load = useCallback(async () => setQueue(await api.dueCards(projectId)), [projectId])
  useEffect(() => void load(), [load])
  useEffect(() => {
    setOpen(false)
    setNext(null)
    if (card) void api.cardIntervals(card.id).then(setNext)
  }, [card])

  const rate = useCallback(
    async (rating: Rating) => {
      if (!card) return
      await api.rateCard(card.id, rating)
      setDone((n) => n + 1)
      // A forgotten card comes back at the end of this session.
      setQueue((q) => (rating === 1 ? [...q!.slice(1), { ...card }] : q!.slice(1)))
      void refreshCounts()
    },
    [card]
  )

  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (!card || (e.target as HTMLElement).matches('input, textarea, select')) return
      if (!open && e.key === ' ') {
        e.preventDefault()
        setOpen(true)
      } else if (open && '1234'.includes(e.key)) void rate(Number(e.key) as Rating)
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [card, open, rate])

  if (!queue) return null
  if (!card)
    return (
      <div className="empty">
        <h2>{done ? 'Bu tur bitti.' : total ? 'Şu an bekleyen kart yok.' : 'Henüz kartın yok.'}</h2>
        <p>{total ? 'Kartlar unutmaya yaklaştığın gün yeniden karşına çıkar.' : 'Bir ders oluşturduğunda önemli noktaları için kartlar hazırlanır.'}</p>
        {!total && (
          <Button kind="main" onClick={() => go({ page: 'new' })}>
            Ders oluştur
          </Button>
        )}
      </div>
    )
  return (
    <div className="review">
      <p className="muted">
        {!projectId && `${card.lesson}, `}
        {queue.length} kart kaldı
      </p>
      <div className="flash">
        <Rich as="h2" text={card.front} />
        {open && <Rich as="p" text={card.back} />}
      </div>
      {open ? (
        <div className="rate">
          {RATINGS.map((r) => (
            <button type="button" key={r.id} className={`r${r.id}`} onClick={() => void rate(r.id)}>
              {r.name}
              <small>{next?.[r.id]}</small>
            </button>
          ))}
        </div>
      ) : (
        <div className="row">
          <Button kind="main" onClick={() => setOpen(true)}>
            Cevabı göster
          </Button>
          <p className="muted">Önce kendin söyle, sonra bak.</p>
        </div>
      )}
    </div>
  )
}
