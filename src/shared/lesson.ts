import { z } from 'zod'

/**
 * A lesson is a list of chapters, a chapter is a list of scenes, and a scene is
 * one screen plus the narration "beats" that build it up. A beat reveals and
 * highlights elements by id exactly while its sentence is being spoken, which is
 * what keeps picture and voice in step (Mayer's temporal contiguity principle).
 */

const id = z.string().regex(/^[A-Za-z][\w-]*$/, 'ids must start with a letter and contain only letters, digits, _ and -')
const text = z.string().trim().min(1)

export const beatSchema = z.object({
  say: text.max(900),
  show: z.array(id).default([]),
  focus: z.array(id).default([]),
  /** Extra silence after the sentence, in seconds. */
  pause: z.number().min(0).max(6).default(0)
})

const base = { id, beats: z.array(beatSchema).min(1) }
const item = z.object({ id, text, detail: z.string().optional() })
/** Tolerates `var(--c2)`; any other colour falls back to the automatic one. */
const color = z.preprocess((v) => (typeof v === 'string' ? /c[1-5]/.exec(v)?.[0] : undefined), z.enum(['c1', 'c2', 'c3', 'c4', 'c5']).optional())

export const sceneSchemas = {
  title: z.object({ ...base, type: z.literal('title'), kicker: z.string().optional(), title: text, subtitle: z.string().optional() }),
  points: z.object({
    ...base,
    type: z.literal('points'),
    title: text,
    style: z.enum(['bullets', 'steps', 'goals']).default('bullets'),
    items: z.array(item).min(1).max(6)
  }),
  definition: z.object({
    ...base,
    type: z.literal('definition'),
    term: text,
    definition: text,
    example: z.string().optional(),
    nonexample: z.string().optional()
  }),
  math: z.object({
    ...base,
    type: z.literal('math'),
    title: text,
    lines: z.array(z.object({ id, tex: text, note: z.string().optional() })).min(1).max(7)
  }),
  worked: z.object({
    ...base,
    type: z.literal('worked'),
    title: text,
    problem: text,
    steps: z.array(z.object({ id, text, tex: z.string().optional() })).min(1).max(5),
    answer: z.string().optional()
  }),
  diagram: z.object({ ...base, type: z.literal('diagram'), title: text, svg: z.string().min(20) }),
  compare: z.object({
    ...base,
    type: z.literal('compare'),
    title: text,
    left: z.object({ heading: text, items: z.array(item).min(1).max(5) }),
    right: z.object({ heading: text, items: z.array(item).min(1).max(5) })
  }),
  analogy: z.object({
    ...base,
    type: z.literal('analogy'),
    title: text,
    familiar: text,
    concept: text,
    pairs: z.array(z.object({ id, familiar: text, concept: text })).min(1).max(5),
    limit: z.string().optional()
  }),
  table: z.object({
    ...base,
    type: z.literal('table'),
    title: text,
    columns: z.array(z.string()).min(2).max(6),
    rows: z.array(z.object({ id, cells: z.array(z.string()) })).min(1).max(8)
  }),
  flow: z.object({
    ...base,
    type: z.literal('flow'),
    title: text,
    layout: z.enum(['row', 'cycle']).default('row'),
    nodes: z.array(z.object({ id, label: text, detail: z.string().optional() })).min(2).max(7)
  }),
  plot: z.object({
    ...base,
    type: z.literal('plot'),
    title: text,
    x: z.object({ min: z.number(), max: z.number(), label: z.string().optional() }),
    y: z.object({ min: z.number(), max: z.number(), label: z.string().optional() }),
    curves: z.array(z.object({ id, expr: text, label: z.string().optional(), color })).max(4).default([]),
    points: z.array(z.object({ id, x: z.number(), y: z.number(), label: z.string().optional(), color })).max(8).default([]),
    guides: z
      .array(z.object({ id, axis: z.enum(['x', 'y']), at: z.number(), label: z.string().optional() }))
      .max(4)
      .default([])
  }),
  chart: z.object({
    ...base,
    type: z.literal('chart'),
    title: text,
    kind: z.enum(['bar', 'line']).default('bar'),
    unit: z.string().optional(),
    data: z.array(z.object({ id, label: text, value: z.number() })).min(2).max(10)
  }),
  code: z.object({
    ...base,
    type: z.literal('code'),
    title: text,
    language: z.string().default('plaintext'),
    code: text,
    marks: z.array(z.object({ id, from: z.number().int().min(1), to: z.number().int().min(1), note: z.string().optional() })).max(8).default([])
  }),
  timeline: z.object({
    ...base,
    type: z.literal('timeline'),
    title: text,
    events: z.array(z.object({ id, when: text, text })).min(2).max(6)
  }),
  frame: z.object({
    ...base,
    type: z.literal('frame'),
    title: text,
    frame: text,
    caption: z.string().optional(),
    marks: z
      .array(z.object({ id, x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0).max(1), h: z.number().min(0).max(1), label: z.string().optional() }))
      .max(5)
      .default([])
  }),
  misconception: z.object({
    ...base,
    type: z.literal('misconception'),
    title: text,
    wrong: text,
    right: text,
    why: text
  }),
  recap: z.object({ ...base, type: z.literal('recap'), title: text, center: text, nodes: z.array(item).min(2).max(6) }),
  quiz: z.object({
    ...base,
    type: z.literal('quiz'),
    question: text,
    options: z.array(z.object({ id, text })).min(2).max(4).optional(),
    /** Option id for a multiple-choice question, or the model answer for an open one. */
    answer: text,
    explanation: text,
    think: z.number().min(3).max(20).default(6),
    reveal: text.max(900)
  })
} as const

export type SceneType = keyof typeof sceneSchemas

const members = Object.values(sceneSchemas) as unknown as [
  (typeof sceneSchemas)['title'],
  ...(typeof sceneSchemas)[SceneType][]
]
export const sceneSchema = z.discriminatedUnion('type', members)

export type Beat = z.infer<typeof beatSchema>
export type SceneOf<T extends SceneType> = z.infer<(typeof sceneSchemas)[T]>
export type Scene = { [T in SceneType]: SceneOf<T> }[SceneType]

export const planSchema = z.object({
  title: text,
  subject: z.string().default(''),
  summary: text,
  objectives: z.array(z.string()).min(1).max(8),
  keyTerms: z.array(z.object({ term: text, meaning: text })).default([]),
  misconceptions: z.array(z.string()).default([]),
  corrections: z.array(z.object({ said: text, correct: text })).default([]),
  chapters: z
    .array(
      z.object({
        id,
        title: text,
        goal: text,
        minutes: z.number().positive(),
        ranges: z.array(z.object({ start: z.number().min(0), end: z.number().min(0) })).default([]),
        mustCover: z.array(z.string()).default([]),
        visuals: z.array(z.string()).default([]),
        frames: z.array(z.string()).default([]),
        retrieval: z.string().optional()
      })
    )
    .min(1)
})
export type Plan = z.infer<typeof planSchema>
export type PlanChapter = Plan['chapters'][number]

export const studySchema = z.object({
  notes: text,
  flashcards: z.array(z.object({ front: text, back: text })).min(1),
  questions: z
    .array(
      z.object({
        question: text,
        options: z.array(text).min(2).max(5),
        answer: z.number().int().min(0),
        explanation: text
      })
    )
    .default([])
})
export type Study = z.infer<typeof studySchema>

export interface Chapter {
  id: string
  title: string
  scenes: Scene[]
}

export interface Lesson {
  title: string
  summary: string
  objectives: string[]
  language: string
  chapters: Chapter[]
  corrections: Plan['corrections']
}

/** Every id a beat may show or focus in this scene. */
export function sceneIds(scene: Scene): string[] {
  switch (scene.type) {
    case 'title':
      return ['title', 'subtitle']
    case 'points':
      return scene.items.map((i) => i.id)
    case 'definition':
      return ['term', 'definition', 'example', 'nonexample']
    case 'math':
      return scene.lines.map((l) => l.id)
    case 'worked':
      return ['problem', ...scene.steps.map((s) => s.id), 'answer']
    case 'diagram':
      return [...scene.svg.matchAll(/\sid\s*=\s*["']([\w-]+)["']/g)].map((m) => m[1])
    case 'compare':
      return ['left', 'right', ...scene.left.items.map((i) => i.id), ...scene.right.items.map((i) => i.id)]
    case 'analogy':
      return [...scene.pairs.map((p) => p.id), 'limit']
    case 'table':
      return scene.rows.map((r) => r.id)
    case 'flow':
      return scene.nodes.map((n) => n.id)
    case 'plot':
      return [...scene.curves, ...scene.points, ...scene.guides].map((e) => e.id)
    case 'chart':
      return scene.data.map((d) => d.id)
    case 'code':
      return scene.marks.map((m) => m.id)
    case 'timeline':
      return scene.events.map((e) => e.id)
    case 'frame':
      return scene.marks.map((m) => m.id)
    case 'misconception':
      return ['wrong', 'right', 'why']
    case 'recap':
      return ['center', ...scene.nodes.map((n) => n.id)]
    case 'quiz':
      return (scene.options ?? []).map((o) => o.id)
  }
}

/** Everything the narrator says in a scene, in order. */
export function sceneSpeech(scene: Scene): string[] {
  const said = scene.beats.map((b) => b.say)
  return scene.type === 'quiz' ? [...said, scene.reveal] : said
}
