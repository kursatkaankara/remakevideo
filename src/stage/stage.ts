import 'katex/dist/katex.min.css'
import '@fontsource-variable/atkinson-hyperlegible-next/index.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght-italic.css'
import '@fontsource-variable/atkinson-hyperlegible-mono/index.css'
import './stage.css'
import { labelsOf } from '@shared/labels'
import { type Scene, sceneIds } from '@shared/lesson'
import { APPEAR, FADE, FOCUS, layoutScene, type SceneTiming } from '@shared/timeline'
import { sceneHtml } from './scenes'

export interface StagePayload {
  scene: Scene
  /** Measured timing, or null to show the finished scene only. */
  timing: SceneTiming | null
  theme: string
  language: string
  chapter: { index: number; count: number; title: string }
  /** Prefix for original-video frames, e.g. `media://id/frames/`. */
  frames: string
}

interface Tracked {
  id: string
  el: HTMLElement | SVGElement
  svg: boolean
  revealAt: number
  /** Outline shapes that are drawn rather than faded in. */
  strokes: { el: SVGGeometryElement; length: number; marker: boolean }[]
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))
const easeOut = (v: number): number => 1 - (1 - clamp01(v)) ** 3

const DRAWING_COLORS = ['--ink', '--muted', '--line', '--surface', '--bg', '--on', '--c1', '--c2', '--c3', '--c4', '--c5']

let scene: Scene
let timing: SceneTiming
let tracked: Tracked[] = []
let lines: { el: HTMLElement; marks: string[] }[] = []

async function load(p: StagePayload): Promise<void> {
  scene = p.scene
  timing = p.timing ?? layoutScene(scene, scene.beats.map(() => 2).concat(2))
  document.documentElement.dataset.theme = p.theme
  document.documentElement.lang = p.language
  document.documentElement.dir = p.language === 'ar' ? 'rtl' : 'ltr'
  $('where').textContent = p.chapter.title
  $('track').innerHTML = Array.from({ length: p.chapter.count }, (_, i) => `<i class="${i < p.chapter.index ? 'past' : i === p.chapter.index ? 'now' : ''}"></i>`).join('')

  const content = $('content')
  content.className = scene.type
  content.style.zoom = '1'
  $('area').style.opacity = '1'
  content.innerHTML = sceneHtml(scene, { labels: labelsOf(p.language), frame: (name) => p.frames + name + '.jpg' })
  await document.fonts.ready
  await Promise.all([...content.querySelectorAll('img')].map((img) => img.decode().catch(() => undefined)))
  fit()
  track()
  settle()
}

/** Picks the largest scale at which the scene still fits on screen. */
function fit(): void {
  const area = $('area')
  const content = $('content')
  const fixed = scene.type === 'diagram' || scene.type === 'plot' || scene.type === 'chart' || scene.type === 'frame' || scene.type === 'flow' && scene.layout === 'cycle'
  for (let zoom = fixed ? 1 : 1.2; zoom >= 0.6; zoom -= 0.04) {
    content.style.zoom = String(zoom)
    if (!overflows(area, content)) return
  }
}

const overflows = (area: HTMLElement, content: HTMLElement): boolean => {
  const a = area.getBoundingClientRect()
  const c = content.getBoundingClientRect()
  return c.height > a.height + 1 || c.width > a.width + 1 || content.scrollWidth > content.clientWidth + 2
}

function track(): void {
  const content = $('content')
  const used = new Set(scene.beats.flatMap((b) => [...b.show, ...b.focus]))
  const revealAt = new Map<string, number>()
  for (const beat of timing.beats) for (const s of beat.show) if (!revealAt.has(s.id)) revealAt.set(s.id, s.at)
  tracked = []
  for (const id of used) {
    const el = content.querySelector<HTMLElement | SVGElement>(`[data-id="${id}"], .s-diagram [id="${id}"]`)
    if (!el) continue
    const svg = el instanceof SVGElement
    const strokes: Tracked['strokes'] = []
    if (svg) {
      for (const shape of [el, ...el.querySelectorAll('*')]) {
        if (!(shape instanceof SVGGeometryElement)) continue
        const css = getComputedStyle(shape)
        if (css.fill !== 'none' || css.stroke === 'none' || css.strokeDasharray !== 'none') continue
        const length = shape.getTotalLength()
        if (length > 0) strokes.push({ el: shape, length, marker: css.markerEnd !== 'none' })
      }
    }
    // Anything the narration only points at, but never introduces, is there from the start.
    tracked.push({ id, el, svg, revealAt: revealAt.get(id) ?? -10, strokes })
  }
  lines = [...content.querySelectorAll<HTMLElement>('.ln')].map((el) => ({ el, marks: (el.dataset.marks ?? '').split(' ').filter(Boolean) }))
}

/** How strongly each id is highlighted at time t, and how far the rest recedes. */
function focusAt(t: number): { of: (id: string) => number; dim: number } {
  let i = -1
  while (i + 1 < timing.beats.length && timing.beats[i + 1].start <= t) i++
  const now = i >= 0 ? timing.beats[i].focus : []
  const before = i >= 1 ? timing.beats[i - 1].focus : []
  const k = i >= 0 ? easeOut((t - timing.beats[i].start) / FOCUS) : 1
  const mix = (a: boolean, b: boolean): number => (a ? 1 - k : 0) + (b ? k : 0)
  return { of: (id) => mix(before.includes(id), now.includes(id)), dim: mix(before.length > 0, now.length > 0) }
}

function paint(t: number, focus: ReturnType<typeof focusAt>): void {
  const strength = tracked.map((e) => focus.of(e.id))
  tracked.forEach((e, i) => {
    const p = easeOut((t - e.revealAt) / APPEAR)
    // A part counts as focused when it contains, or sits inside, a focused part.
    let f = strength[i]
    tracked.forEach((o, j) => {
      if (i !== j && strength[j] > f && (e.el.contains(o.el) || o.el.contains(e.el))) f = strength[j]
    })
    const dim = 1 - 0.62 * focus.dim * (1 - f)
    e.el.style.opacity = String((e.strokes.length ? clamp01(p * 3) : p) * dim)
    e.el.style.setProperty('--f', strength[i].toFixed(3))
    if (!e.svg) e.el.style.translate = p < 1 ? `0 ${((1 - p) * 18).toFixed(2)}px` : ''
    for (const s of e.strokes) {
      s.el.style.strokeDasharray = p < 1 ? `${s.length * p} ${s.length}` : ''
      if (s.marker) s.el.style.markerEnd = p < 0.92 ? 'none' : ''
    }
  })
  for (const l of lines) {
    const f = Math.max(0, ...l.marks.map(focus.of))
    l.el.style.setProperty('--f', f.toFixed(3))
    l.el.style.opacity = String(1 - 0.6 * focus.dim * (1 - f))
  }
}

function paintQuiz(t: number): void {
  const root = $('content').querySelector<HTMLElement>('.s-quiz')
  if (!root) return
  const think = timing.beats.find((b) => b.kind === 'think')
  const reveal = timing.beats.find((b) => b.kind === 'reveal')
  if (!think || !reveal) return
  const elapsed = Math.max(0, t - think.start)
  const total = think.end - think.start
  // The countdown moves once a second instead of sliding, so it does not pull the eye.
  const whole = Math.floor(elapsed)
  const ring = clamp01((whole + easeOut((elapsed - whole) / 0.3)) / total)
  const r = easeOut((t - reveal.start) / APPEAR)
  root.style.setProperty('--think', t >= think.start ? String(1 - r) : '0')
  root.style.setProperty('--ring', String(elapsed > 0 ? ring : 0))
  root.style.setProperty('--r', String(r))
}

const painted = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))

async function seek(t: number): Promise<void> {
  paint(t, focusAt(t))
  paintQuiz(t)
  $('area').style.opacity = String(Math.min(easeOut(t / FADE), clamp01((timing.duration - t) / FADE)))
  await painted()
}

/** Shows the scene as it looks once everything has been said. */
function settle(): void {
  paint(1e6, { of: () => 0, dim: 0 })
  paintQuiz(1e6)
  $('area').style.opacity = '1'
}

/** Layout problems a viewer would notice, phrased for the model that wrote the scene. */
function issues(): string[] {
  const out: string[] = []
  const area = $('area')
  const content = $('content')
  if (overflows(area, content)) out.push('The content does not fit on the screen even at the smallest readable size. Shorten the text or split the scene.')
  else if (Number(content.style.zoom) < 0.72) out.push('There is so much content that it had to be shrunk to be hard to read. Shorten the text or split the scene.')
  const known = new Set(sceneIds(scene))
  for (const id of new Set(scene.beats.flatMap((b) => [...b.show, ...b.focus]))) if (!known.has(id)) out.push(`A beat refers to id "${id}", which does not exist in the scene.`)
  if (content.querySelector('.katex-error')) out.push('A formula has invalid LaTeX.')
  for (const img of content.querySelectorAll('img')) if (!img.naturalWidth) out.push('The original-video frame named in "frame" does not exist.')

  const svg = content.querySelector<SVGSVGElement>('.s-diagram svg')
  if (svg && scene.type === 'diagram') {
    const unknown = [...scene.svg.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]).filter((v) => !DRAWING_COLORS.includes(v))
    if (unknown.length) out.push(`Unknown colour variables: ${[...new Set(unknown)].join(', ')}. Use only ${DRAWING_COLORS.join(', ')}.`)
    const box = svg.getBoundingClientRect()
    const scale = box.width / (svg.viewBox.baseVal.width || 1600)
    const texts = [...svg.querySelectorAll('text')].filter((t) => t.textContent?.trim()).map((t) => ({ t: t.textContent!.trim().slice(0, 40), r: t.getBoundingClientRect(), size: parseFloat(getComputedStyle(t).fontSize) }))
    for (const { t, r, size } of texts) {
      if (r.left < box.left - 2 || r.right > box.right + 2 || r.top < box.top - 2 || r.bottom > box.bottom + 2) out.push(`Text "${t}" runs outside the drawing by up to ${Math.round(Math.max(box.left - r.left, r.right - box.right, box.top - r.top, r.bottom - box.bottom) / scale)} units.`)
      if (size < 24) out.push(`Text "${t}" is ${Math.round(size)}px, too small to read; use at least 26.`)
    }
    for (let i = 0; i < texts.length; i++)
      for (let j = i + 1; j < texts.length; j++) {
        const [a, b] = [texts[i].r, texts[j].r]
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (w > 4 && h > 0 && w * h > 0.12 * Math.min(a.width * a.height, b.width * b.height)) out.push(`Texts "${texts[i].t}" and "${texts[j].t}" overlap.`)
      }
  }
  return out
}

declare global {
  interface Window {
    stage: { load: typeof load; seek: typeof seek; settle: () => Promise<void>; issues: typeof issues }
  }
}
window.stage = {
  load,
  seek,
  settle: async () => {
    settle()
    await painted()
  },
  issues
}
