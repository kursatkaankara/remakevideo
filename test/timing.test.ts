import { describe, expect, it } from 'vitest'
import { cues, toSrt, toVtt } from '../src/shared/captions'
import { sceneSpeech } from '../src/shared/lesson'
import { targetMinutes } from '../src/shared/options'
import { chime, trimSilence, toPcm16, wavHeader, wavSamples } from '../src/shared/pcm'
import { FPS, layoutScene, planFrames } from '../src/shared/timeline'
import { everyScene } from './fixtures/scenes'

describe('timeline', () => {
  it.each(everyScene.map((s) => [s.id, s]))('covers every frame of %s exactly once', (_, scene) => {
    const timing = layoutScene(scene, sceneSpeech(scene).map((_, i) => 2.137 + i * 0.77))
    const plan = planFrames(timing)
    expect(plan[0].frame).toBe(0)
    let next = 0
    for (const p of plan) {
      expect(p.frame).toBe(next)
      next += p.hold
    }
    expect(next).toBe(Math.round(timing.duration * FPS))
    // Scene lengths are whole frames, so picture and sound cannot drift apart.
    expect(timing.duration * FPS).toBeCloseTo(next, 6)
  })
  it('gives quizzes silent thinking time before the answer', () => {
    const quiz = everyScene.find((s) => s.id === 'quiz')!
    const { beats } = layoutScene(quiz, [3, 4])
    expect(beats.map((b) => b.kind)).toEqual(['say', 'think', 'reveal'])
    expect(beats[1].end - beats[1].start).toBeCloseTo(6)
    expect(beats[2].start).toBe(beats[1].end)
  })
})

describe('captions', () => {
  it('splits long speech and keeps its time span', () => {
    const text = 'Bir cisim üzerine net kuvvet etkimedikçe hızını korur. Bu yüzden sabit hızla giden bir arabaya etkiyen net kuvvet sıfırdır. Motorun itmesi sürtünmeyi tam olarak dengeler.'
    const list = cues(text, 10, 22)
    expect(list.length).toBeGreaterThan(1)
    expect(list[0].start).toBe(10)
    expect(list.at(-1)!.end).toBeCloseTo(22)
    expect(list.map((c) => c.text.replace('\n', ' ')).join(' ')).toBe(text)
    for (const c of list) for (const row of c.text.split('\n')) expect(row.length).toBeLessThanOrEqual(60)
  })
  it('writes both formats', () => {
    const list = [{ start: 3661.5, end: 3662, text: 'a' }]
    expect(toSrt(list)).toBe('1\n01:01:01,500 --> 01:01:02,000\na\n')
    expect(toVtt(list)).toContain('01:01:01.500 --> 01:01:02.000')
  })
})

describe('audio', () => {
  it('round-trips WAV files', () => {
    const pcm = toPcm16(Float32Array.from([0, 0.5, -0.5, 1]))
    const { rate, samples } = wavSamples(Buffer.concat([wavHeader(4), pcm]))
    expect(rate).toBe(44100)
    expect(samples).toHaveLength(4)
    expect(samples[1]).toBeCloseTo(16384, -2)
  })
  it('trims silence but keeps the speech', () => {
    const s = new Float32Array(44100 * 3)
    s.fill(0.4, 44100, 88200)
    const out = trimSilence(s)
    expect(out.length).toBeGreaterThanOrEqual(44100)
    expect(out.length).toBeLessThan(44100 * 1.6)
  })
  it('has audible chimes', () => {
    expect(Math.max(...chime('ask'))).toBeGreaterThan(500)
  })
})

describe('lesson length', () => {
  it('follows the choice, but never stretches a short video far beyond itself', () => {
    expect(targetMinutes('quick', 5, 40)).toBe(5)
    expect(targetMinutes('quick', 5, 1)).toBe(3)
    expect(targetMinutes('full', null, 30)).toBe(24)
    expect(targetMinutes('compact', null, 30)).toBe(10)
  })
})
