import { describe, expect, it } from 'vitest'
import { ankiFile } from '../src/main/exports'
import { cleanUrl } from '../src/main/inspect'
import { chooseMoments } from '../src/main/source/frames'
import { excerpt, paragraphs, parseJson3, parseVtt } from '../src/main/source/transcript'
import { pickCaptions } from '../src/main/source/ytdlp'
import { newer } from '../src/main/update'
import { compileExpr } from '../src/shared/expr'
import { markdown } from '../src/shared/markdown'
import { rich } from '../src/shared/rich'

describe('links', () => {
  it('keeps only the video of a YouTube link', () => {
    expect(cleanUrl('youtube.com/watch?v=abc123&list=PL1&index=4')).toBe('https://www.youtube.com/watch?v=abc123')
    expect(cleanUrl(' https://youtu.be/abc123?si=x ')).toBe('https://youtu.be/abc123?si=x')
    expect(() => cleanUrl('bu bir bağlantı değil')).toThrow()
  })
})

describe('captions of a video', () => {
  it('prefers human captions in the spoken language', () => {
    expect(pickCaptions({ language: 'tr', subtitles: { en: 1, tr: 1 }, automatic_captions: { 'tr-orig': 1 } })).toEqual({ lang: 'tr', auto: false })
  })
  it('uses the original automatic captions before any translation', () => {
    expect(pickCaptions({ language: null, subtitles: {}, automatic_captions: { en: 1, tr: 1, 'tr-orig': 1 } })).toEqual({ lang: 'tr-orig', auto: true })
  })
  it('ignores live chat and reports when there is nothing', () => {
    expect(pickCaptions({ language: 'tr', subtitles: { live_chat: 1 }, automatic_captions: {} })).toBeNull()
  })
  it('reads YouTube captions without the rolling duplicates', () => {
    const events = [{ tStartMs: 0, dDurationMs: 2000, segs: [{ utf8: 'merhaba' }, { utf8: ' dünya' }] }, { tStartMs: 1000, aAppend: 1, segs: [{ utf8: '\n' }] }]
    expect(parseJson3(JSON.stringify({ events }))).toEqual([{ start: 0, end: 2, text: 'merhaba dünya' }])
  })
  it('reads VTT with tags and repeated lines', () => {
    const vtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000 align:start\n<c>bir</c> &amp; iki\n\n00:00:02.000 --> 00:00:03.000\nbir & iki\nüç\n'
    expect(parseVtt(vtt)).toEqual([{ start: 1, end: 2, text: 'bir & iki' }, { start: 2, end: 3, text: 'üç' }])
  })
  it('groups lines into paragraphs and cuts excerpts', () => {
    const lines = Array.from({ length: 60 }, (_, i) => ({ start: i * 2, end: i * 2 + 2, text: `cümle ${i}.` }))
    const list = paragraphs(lines)
    expect(list.length).toBeGreaterThan(3)
    expect(list.map((p) => p.text).join(' ')).toBe(lines.map((l) => l.text).join(' '))
    expect(excerpt(list, [{ start: 60, end: 61 }]).length).toBeLessThan(list.length)
  })
})

describe('chooseMoments', () => {
  const slide = (seed: number, noise = 0): Uint8Array => Uint8Array.from({ length: 64 * 36 }, (_, i) => ((i * seed) % 7 < 2 ? 20 : 235) + (noise ? (i * 13) % noise : 0))
  it('takes each slide once, at its last moment', () => {
    const samples = [3, 3, 3, 5, 5, 5, 11, 11].map((s) => slide(s))
    expect(chooseMoments(samples, 1, 10)).toEqual([2, 5, 7])
  })
  it('returns to the same slide without taking it twice', () => {
    expect(chooseMoments([3, 3, 5, 5, 3, 3].map((s) => slide(s)), 1, 10)).toEqual([1, 3])
  })
  it('respects the limit', () => {
    expect(chooseMoments(Array.from({ length: 50 }, (_, i) => slide(i + 2)), 1, 6).length).toBeLessThanOrEqual(6)
  })
})

describe('plot expressions', () => {
  it.each([
    ['x^2', 3, 9],
    ['-x^2', 3, -9],
    ['2*sin(pi/2)+e^0', 0, 3],
    ['sqrt(abs(x))/2', -16, 2],
    ['2x(x+1)', 2, 12]
  ])('%s at %d', (source, x, y) => expect(compileExpr(source)(x)).toBeCloseTo(y))
  it('runs nothing but arithmetic', () => {
    for (const bad of ['alert(1)', 'x.constructor', 'x;y', '', '(x']) expect(() => compileExpr(bad)).toThrow()
  })
})

describe('text', () => {
  it('escapes HTML in every rich text', () => {
    expect(rich('<img src=x onerror=1> **a**')).toBe('&lt;img src=x onerror=1&gt; <strong>a</strong>')
    expect(markdown('<script>x</script>')).not.toContain('<script')
  })
  it('renders formulas in notes, also inside tables', () => {
    expect(markdown('| a |\n|---|\n| $x_1 \\cdot y_1$ |').match(/class="katex"/g)).toHaveLength(1)
  })
  it('writes cards that Anki understands', () => {
    const file = ankiFile({ notes: 'n', questions: [], flashcards: [{ front: 'a < b\t**k**', back: '$x^2$' }] }, 'Bir ders')
    expect(file.split('\n')[3]).toBe('a &lt; b <b>k</b>\t\\(x^2\\)\tRemakeVideo::Bir_ders')
  })
})

it('compares versions by number', () => {
  expect(newer('v1.0.10', '1.0.9')).toBe(true)
  expect(newer('1.0.9', '1.0.9')).toBe(false)
  expect(newer('1.0.9', '1.1.0')).toBe(false)
})
