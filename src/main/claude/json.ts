import { type Scene, type SceneType, sceneIds, sceneSchema, sceneSchemas } from '@shared/lesson'
import { compileExpr } from '@shared/expr'
import { formulas, texError } from '@shared/rich'

/** Pulls the JSON object out of a model answer and undoes common escaping slips. */
export function parseAnswer(answer: string): unknown {
  const from = answer.indexOf('{')
  const to = answer.lastIndexOf('}')
  if (from < 0 || to <= from) throw new Error('The answer contains no JSON object.')
  const body = answer.slice(from, to + 1)
  let value: unknown
  try {
    value = JSON.parse(body)
  } catch {
    // `\sqrt` or `\(` written with a single backslash is not legal JSON.
    value = JSON.parse(body.replace(/\\(\\|["/bfnrt]|u[0-9a-fA-F]{4})|\\/g, (m) => (m.length > 1 ? m : '\\\\')))
  }
  return restoreTex(value, '')
}

const LOST: Record<string, string> = { '\f': '\\f', '\b': '\\b', '\t': '\\t', '\r': '\\r', '\v': '\\v' }
const NEWLINE_COMMANDS = /\n(?=(?:eq|abla|otin|ot|eg|parallel|leq|geq|mid|rightarrow|Rightarrow|earrow|u|i|e)(?![a-z]))/g

/** `"\frac"` parses to a form feed plus "rac"; inside formulas that is never intended. */
const unescapeTex = (s: string): string => s.replace(/[\f\v\t\r]|[\b]/g, (c) => LOST[c]).replace(NEWLINE_COMMANDS, '\\n')

function restoreTex(value: unknown, key: string): unknown {
  if (typeof value === 'string') {
    if (key === 'tex') return unescapeTex(value)
    if (key === 'code' || key === 'svg') return value
    return value.replace(/\$[^$]+\$/g, unescapeTex)
  }
  if (Array.isArray(value)) return value.map((v) => restoreTex(v, key))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, restoreTex(v, k)]))
  return value
}

/** Leaves only inert drawing markup; the stage page also forbids scripts. */
export function cleanSvg(svg: string): string {
  const start = svg.indexOf('<svg')
  let s = start > 0 ? svg.slice(start) : svg
  s = s
    .replace(/<(script|style|foreignObject|image|iframe|audio|video|animate\w*|set)\b[\s\S]*?(?:<\/\1\s*>|\/>)/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*(?!["']#)("[^"]*"|'[^']*')/gi, '')
  return s.replace(/<svg\b([^>]*)>/, (_, attrs: string) => {
    const kept = attrs.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '')
    return `<svg${/viewBox/i.test(kept) ? kept : `${kept} viewBox='0 0 1600 760'`}>`
  })
}

const TYPES = Object.keys(sceneSchemas).join(', ')

export interface Checked {
  scene: Scene | null
  problems: string[]
}

/** Checks one scene as far as possible without drawing it. */
export function checkScene(raw: unknown): Checked {
  const type = (raw as { type?: SceneType } | null)?.type
  if (!type || !(type in sceneSchemas)) return { scene: null, problems: [`"type" must be one of: ${TYPES}.`] }
  const parsed = sceneSchema.safeParse(raw)
  if (!parsed.success) return { scene: null, problems: parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || 'scene'}: ${i.message}.`) }
  const scene = parsed.data as Scene
  const problems: string[] = []

  if (scene.type === 'diagram') {
    scene.svg = cleanSvg(scene.svg)
    if (!scene.svg.startsWith('<svg') || !scene.svg.trimEnd().endsWith('</svg>')) problems.push('"svg" must be one complete <svg>…</svg> element.')
  }
  if (scene.type === 'plot') {
    if (scene.x.min >= scene.x.max || scene.y.min >= scene.y.max) problems.push('Axis "min" must be below "max".')
    for (const c of scene.curves) {
      try {
        compileExpr(c.expr)
      } catch (e) {
        problems.push(`Curve ${c.id}: ${(e as Error).message}.`)
      }
    }
  }
  if (scene.type === 'quiz' && scene.options && !scene.options.some((o) => o.id === scene.answer)) problems.push('"answer" must be the id of one of the options.')
  if (scene.type === 'code') {
    const count = scene.code.trimEnd().split('\n').length
    for (const m of scene.marks) if (m.to < m.from || m.to > count) problems.push(`Mark ${m.id} covers lines ${m.from}-${m.to}, but the code has ${count} lines.`)
  }

  eachString(scene, (s, key) => {
    if (key === 'svg' || key === 'code' || key === 'expr' || key === 'say' || key === 'reveal') return
    for (const f of key === 'tex' ? [s] : formulas(s)) {
      const error = texError(f)
      if (error) problems.push(`Invalid LaTeX "${f}": ${error}`)
    }
  })

  const known = new Set(sceneIds(scene))
  const missing = new Set(scene.beats.flatMap((b) => [...b.show, ...b.focus]).filter((id) => !known.has(id)))
  if (missing.size) problems.push(`Beats refer to ids that do not exist in the scene: ${[...missing].join(', ')}. Existing ids: ${[...known].join(', ') || 'none'}.`)
  return { scene, problems }
}

/** Last resort once repairs are used up: drop dangling references so the scene still plays. */
export function dropUnknownIds(scene: Scene): Scene {
  const known = new Set(sceneIds(scene))
  for (const b of scene.beats) {
    b.show = b.show.filter((id) => known.has(id))
    b.focus = b.focus.filter((id) => known.has(id))
  }
  return scene
}

function eachString(value: unknown, fn: (s: string, key: string) => void, key = ''): void {
  if (typeof value === 'string') fn(value, key)
  else if (Array.isArray(value)) for (const v of value) eachString(v, fn, key)
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) eachString(v, fn, k)
}
