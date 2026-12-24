import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Plan, PlanChapter, Scene } from '@shared/lesson'
import { sceneSpeech } from '@shared/lesson'
import type { LessonOptions } from '@shared/options'
import { checkScene, type Checked, dropUnknownIds } from '../claude/json'
import type { Effort, Part } from '../claude/types'
import type { StagePool } from '../render/pool'
import type { Still } from '../source/frames'
import { excerpt, type Segment, transcriptText } from '../source/transcript'
import { fixRequest, fixSystem, lengthRequest, time, writeRequest, writeSystem } from './prompts'

export type AskJson = (system: string, content: Part[], effort: Effort, onText?: (chars: number) => void) => Promise<unknown>

export interface WriteContext {
  ask: AskJson
  stages: StagePool
  options: LessonOptions
  plan: Plan
  segments: Segment[]
  stills: Still[]
  framesDir: string
  /** Address prefix under which the drawing page finds original frames. */
  framesUrl: string
  log: (line: string) => void
}

export const spoken = (scenes: Scene[]): number => scenes.reduce((n, s) => n + sceneSpeech(s).join('').length, 0)

export async function stillParts(dir: string, stills: Still[]): Promise<Part[]> {
  const parts: Part[] = []
  for (const s of stills) {
    parts.push({ type: 'text', text: `${s.name} at ${time(s.at)}:` }, { type: 'image', jpeg: await readFile(join(dir, 'small', `${s.name}.jpg`)) })
  }
  return parts
}

const listOf = (answer: unknown): unknown[] => {
  const scenes = (answer as { scenes?: unknown }).scenes
  if (!Array.isArray(scenes)) throw new Error('The answer has no "scenes" list.')
  return scenes
}

const idOf = (raw: unknown): string => String((raw as { id?: unknown } | null)?.id ?? '')

interface Draft extends Checked {
  raw: unknown
}

/** Structural checks first, then the scene is actually drawn and inspected. */
export async function inspect(c: Pick<WriteContext, 'stages' | 'options' | 'framesUrl'>, raw: unknown): Promise<Draft> {
  const checked = checkScene(raw)
  if (!checked.scene || checked.problems.length) return { raw, ...checked }
  const { scene } = checked
  const problems = await c.stages.use(async (w) => {
    await w.load({ scene, timing: null, theme: c.options.theme, language: c.options.language, chapter: { index: 0, count: 1, title: '' }, frames: c.framesUrl })
    return w.issues()
  })
  return { raw, scene, problems }
}

/** Keeps whichever version is better, so a repair can never make a scene worse. */
function merge(drafts: Draft[], fixes: Draft[]): Draft[] {
  return drafts.map((d) => {
    const f = fixes.find((x) => idOf(x.raw) === idOf(d.raw))
    if (!f?.scene) return d
    return !d.scene || f.problems.length <= d.problems.length ? f : d
  })
}

const VISUAL = new Set<Scene['type']>(['diagram', 'plot', 'frame', 'flow', 'table', 'math', 'code'])

export async function writeChapter(c: WriteContext, chapter: PlanChapter, budget: number, onText: (chars: number) => void): Promise<Scene[]> {
  const inRange = (s: Still): boolean => chapter.ranges.some((r) => s.at >= r.start - 5 && s.at <= r.end + 10)
  const wanted = c.stills.filter((s) => chapter.frames.includes(s.name))
  const stills = [...new Set([...wanted, ...c.stills.filter(inRange)])].slice(0, 8).sort((a, b) => a.at - b.at)
  const request = writeRequest(c.options, c.plan, chapter, budget, transcriptText(excerpt(c.segments, chapter.ranges)))
  let raws = listOf(await c.ask(writeSystem, [...(await stillParts(c.framesDir, stills)), { type: 'text', text: request }], 'medium', onText))
  raws = raws.map((r, i) => (r && typeof r === 'object' ? { ...r, id: `s${i + 1}` } : r))

  let drafts = await Promise.all(raws.map((r) => inspect(c, r)))

  // The learner picked the length, so a chapter that misses it by a lot is reworked once.
  const good = drafts.flatMap((d) => (d.scene ? [d.scene] : []))
  const now = spoken(good)
  if (good.length === drafts.length && (now > budget * 1.35 || now < budget * 0.55)) {
    c.log(`${chapter.id}: ${now} karakter, hedef ${budget}; uzunluk ayarlanıyor`)
    const again = listOf(await c.ask(fixSystem, [{ type: 'text', text: lengthRequest(c.options.language, good, now, budget) }], 'medium'))
    const next = await Promise.all(again.map((r, i) => inspect(c, r && typeof r === 'object' ? { ...r, id: `s${i + 1}` } : r)))
    const length = spoken(next.flatMap((d) => (d.scene ? [d.scene] : [])))
    if (next.length >= 2 && Math.abs(length - budget) < Math.abs(now - budget)) drafts = next
  }

  for (let round = 0; round < 2; round++) {
    const broken = drafts.filter((d) => d.problems.length)
    if (!broken.length) break
    c.log(`${chapter.id}: ${broken.map((d) => `${idOf(d.raw)} (${d.problems[0]})`).join(' · ')}`)
    const answer = await c.ask(fixSystem, [{ type: 'text', text: fixRequest(c.options.language, broken.map((d) => ({ scene: d.raw, problems: d.problems }))) }], 'medium')
    drafts = merge(drafts, await Promise.all(listOf(answer).map((r) => inspect(c, r))))
  }

  if (c.options.review) drafts = await review(c, drafts)

  const scenes = drafts.flatMap((d) => (d.scene ? [dropUnknownIds(d.scene)] : []))
  if (!scenes.length) throw new Error(`“${chapter.title}” bölümü için kullanılabilir sahne üretilemedi.`)
  return scenes
}

/** Shows Claude its own drawings: overlaps and wrong pictures are obvious to the eye but not in code. */
async function review(c: WriteContext, drafts: Draft[]): Promise<Draft[]> {
  const seen = drafts.filter((d) => d.scene && VISUAL.has(d.scene.type))
  if (!seen.length) return drafts
  const parts: Part[] = []
  for (const d of seen) {
    const scene = d.scene!
    const jpeg = await c.stages.use(async (w) => {
      await w.load({ scene, timing: null, theme: c.options.theme, language: c.options.language, chapter: { index: 0, count: 1, title: '' }, frames: c.framesUrl })
      return w.still(1280)
    })
    parts.push({ type: 'text', text: `Finished picture of scene ${scene.id}:` }, { type: 'image', jpeg })
  }
  parts.push({ type: 'text', text: fixRequest(c.options.language, seen.map((d) => ({ scene: d.scene, problems: d.problems }))) })
  const fixes = await Promise.all(listOf(await c.ask(fixSystem, parts, 'medium')).map((r) => inspect(c, r)))
  if (fixes.length) c.log(`görsel kontrol: ${fixes.map((f) => idOf(f.raw)).join(', ')} düzeltildi`)
  return merge(drafts, fixes)
}
