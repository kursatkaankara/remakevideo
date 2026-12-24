export interface Segment {
  start: number
  end: number
  text: string
}

interface Json3 {
  events?: { tStartMs?: number; dDurationMs?: number; aAppend?: number; segs?: { utf8?: string }[] }[]
}

const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** YouTube's own caption format. */
export function parseJson3(source: string): Segment[] {
  const out: Segment[] = []
  for (const e of (JSON.parse(source) as Json3).events ?? []) {
    const text = tidy((e.segs ?? []).map((s) => s.utf8 ?? '').join(''))
    if (!text || e.aAppend) continue
    const start = (e.tStartMs ?? 0) / 1000
    out.push({ start, end: start + (e.dDurationMs ?? 0) / 1000, text })
  }
  return out
}

const seconds = (stamp: string): number =>
  stamp
    .replace(',', '.')
    .split(':')
    .reduce((total, part) => total * 60 + Number(part), 0)

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&quot;': '"', '&#39;': "'" }

/** WebVTT and SRT, including rolling captions that repeat the previous line. */
export function parseVtt(source: string): Segment[] {
  const out: Segment[] = []
  let shown: string[] = []
  for (const block of source.replace(/\r/g, '').split(/\n\n+/)) {
    const rows = block.split('\n')
    const at = rows.findIndex((r) => r.includes('-->'))
    if (at < 0) continue
    const [from, to] = rows[at].split('-->').map((s) => seconds(s.trim().split(/\s/)[0]))
    const text = rows
      .slice(at + 1)
      .map((r) => tidy(r.replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|nbsp|quot|#39);/g, (m) => ENTITIES[m])))
      .filter(Boolean)
    const fresh = text.filter((r) => !shown.includes(r))
    if (text.length) shown = text
    if (fresh.length && Number.isFinite(from) && Number.isFinite(to)) out.push({ start: from, end: to, text: fresh.join(' ') })
  }
  return out
}

/** Merges caption lines into paragraphs of roughly `size` seconds, cut at sentence ends when possible. */
export function paragraphs(segments: Segment[], size = 25): Segment[] {
  const out: Segment[] = []
  for (const s of segments) {
    const last = out.at(-1)
    const long = last && s.start - last.start >= size && (/[.?!…]$/.test(last.text) || s.start - last.start >= size * 1.6)
    if (last && !long && s.start - last.end < 6) {
      last.text += ' ' + s.text
      last.end = Math.max(last.end, s.end)
    } else out.push({ ...s })
  }
  return out
}

export const transcriptText = (segments: Segment[]): string => segments.map((s) => `[${Math.round(s.start)}] ${s.text}`).join('\n')

/** The parts of the transcript that overlap the given source ranges, with a little context. */
export function excerpt(segments: Segment[], ranges: { start: number; end: number }[]): Segment[] {
  if (!ranges.length) return segments
  return segments.filter((s) => ranges.some((r) => s.end >= r.start - 5 && s.start <= r.end + 5))
}
