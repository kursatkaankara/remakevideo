export interface Cue {
  start: number
  end: number
  text: string
}

const LINE = 42

/** Splits a spoken line into subtitle-sized pieces timed by their length. */
export function cues(text: string, start: number, end: number): Cue[] {
  const pieces: string[] = []
  let current = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = current ? `${current} ${word}` : word
    if (next.length > LINE * 2 || (current.length > LINE && /[.?!…:;]$/.test(current))) {
      pieces.push(current)
      current = word
    } else current = next
  }
  if (current) pieces.push(current)
  const total = pieces.reduce((n, p) => n + p.length, 0) || 1
  let at = start
  return pieces.map((p) => {
    const from = at
    at += ((end - start) * p.length) / total
    return { start: from, end: at, text: wrap(p) }
  })
}

/** Two balanced lines read faster than one long and one short. */
function wrap(s: string): string {
  if (s.length <= LINE) return s
  let best = -1
  for (let i = s.indexOf(' '); i > 0; i = s.indexOf(' ', i + 1)) if (best < 0 || Math.abs(i - s.length / 2) < Math.abs(best - s.length / 2)) best = i
  return best < 0 ? s : `${s.slice(0, best)}\n${s.slice(best + 1)}`
}

function stamp(t: number, comma: boolean): string {
  const ms = Math.round(t * 1000)
  const p = (v: number, n = 2): string => String(v).padStart(n, '0')
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${comma ? ',' : '.'}${p(ms % 1000, 3)}`
}

export const toSrt = (list: Cue[]): string => list.map((c, i) => `${i + 1}\n${stamp(c.start, true)} --> ${stamp(c.end, true)}\n${c.text}\n`).join('\n')
export const toVtt = (list: Cue[]): string => 'WEBVTT\n\n' + list.map((c) => `${stamp(c.start, false)} --> ${stamp(c.end, false)}\n${c.text}\n`).join('\n')
