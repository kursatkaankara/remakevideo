import { join } from 'node:path'
import { type Card, createEmptyCard, fsrs, type Grade } from 'ts-fsrs'
import type { DueCard, Rating } from '@shared/api'
import type { Study } from '@shared/lesson'
import { projectDir } from './paths'
import { listProjects, loadProject, readJson, writeJson } from './projects'

/** Flashcards scheduled with FSRS: each comes back just before it would be forgotten. */
interface StoredCard {
  front: string
  back: string
  state: Card
}

const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: true })
const file = (projectId: string): string => join(projectDir(projectId), 'cards.json')

const revive = (c: Card): Card => ({ ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined })

async function cardsOf(projectId: string): Promise<StoredCard[]> {
  return ((await readJson<StoredCard[]>(file(projectId))) ?? []).map((c) => ({ ...c, state: revive(c.state) }))
}

/** Adds the cards of a finished lesson, keeping the history of cards already studied. */
export async function syncCards(projectId: string, study: Study): Promise<void> {
  const old = new Map((await cardsOf(projectId)).map((c) => [c.front, c]))
  await writeJson(file(projectId), study.flashcards.map((c) => ({ ...c, state: old.get(c.front)?.state ?? createEmptyCard(new Date()) })))
}

export async function dueCards(projectId: string | null): Promise<DueCard[]> {
  const now = Date.now()
  const projects = projectId ? [await loadProject(projectId)] : await listProjects()
  const out: (DueCard & { at: number })[] = []
  for (const p of projects) {
    if (!p || p.status !== 'done') continue
    ;(await cardsOf(p.id)).forEach((c, i) => {
      const at = c.state.due.getTime()
      if (at <= now) out.push({ id: `${p.id}/${i}`, projectId: p.id, lesson: p.title ?? p.source.title, front: c.front, back: c.back, at })
    })
  }
  return out.sort((a, b) => a.at - b.at)
}

const locate = (id: string): [string, number] => {
  const cut = id.lastIndexOf('/')
  return [id.slice(0, cut), Number(id.slice(cut + 1))]
}

function until(from: Date, to: Date): string {
  const min = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60_000))
  if (min < 60) return `${min} dk`
  if (min < 60 * 24) return `${Math.round(min / 60)} sa`
  const days = Math.round(min / 1440)
  return days < 60 ? `${days} gün` : `${Math.round(days / 30)} ay`
}

export async function cardIntervals(id: string): Promise<Record<Rating, string>> {
  const [projectId, i] = locate(id)
  const card = (await cardsOf(projectId))[i]
  if (!card) throw new Error('Kart bulunamadı.')
  const now = new Date()
  const next = scheduler.repeat(card.state, now)
  const of = (g: Rating): string => until(now, next[g as Grade].card.due)
  return { 1: of(1), 2: of(2), 3: of(3), 4: of(4) }
}

export async function rateCard(id: string, rating: Rating): Promise<void> {
  const [projectId, i] = locate(id)
  const cards = await cardsOf(projectId)
  if (!cards[i]) throw new Error('Kart bulunamadı.')
  cards[i].state = scheduler.next(cards[i].state, new Date(), rating as Grade).card
  await writeJson(file(projectId), cards)
}

export async function cardCounts(): Promise<Record<string, { due: number; total: number }>> {
  const now = Date.now()
  const out: Record<string, { due: number; total: number }> = {}
  for (const p of await listProjects()) {
    const cards = await cardsOf(p.id)
    if (cards.length) out[p.id] = { due: cards.filter((c) => c.state.due.getTime() <= now).length, total: cards.length }
  }
  return out
}
