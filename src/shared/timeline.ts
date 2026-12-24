import type { Scene } from './lesson'

/** All times are in seconds from the start of the scene. */
export interface BeatTiming {
  kind: 'say' | 'think' | 'reveal'
  start: number
  speechEnd: number
  end: number
  show: { id: string; at: number }[]
  focus: string[]
}

export interface SceneTiming {
  duration: number
  beats: BeatTiming[]
}

export const FPS = 30
export const LEAD = 0.55
export const GAP = 0.35
export const TAIL = 0.6
export const FADE = 0.4
export const APPEAR = 0.7
export const FOCUS = 0.35

const quantize = (seconds: number): number => Math.round(seconds * FPS) / FPS

/** Items revealed by one sentence enter one after another while it is spoken. */
function stagger(ids: string[], start: number, speech: number): { id: string; at: number }[] {
  const step = ids.length > 1 ? Math.min(0.9, (speech * 0.6) / ids.length) : 0
  return ids.map((id, i) => ({ id, at: start + i * step }))
}

/**
 * Lays a scene out in time from the measured length of each narration clip.
 * `speech` holds one duration per entry of `sceneSpeech(scene)`.
 */
export function layoutScene(scene: Scene, speech: number[]): SceneTiming {
  const beats: BeatTiming[] = []
  let t = LEAD
  scene.beats.forEach((beat, i) => {
    const length = speech[i] ?? 0
    const start = quantize(t)
    const speechEnd = start + length
    const end = quantize(speechEnd + GAP + beat.pause)
    beats.push({ kind: 'say', start, speechEnd, end, show: stagger(beat.show, start, length), focus: beat.focus })
    t = end
  })
  if (scene.type === 'quiz') {
    const think = quantize(t + scene.think)
    beats.push({ kind: 'think', start: t, speechEnd: t, end: think, show: [], focus: [] })
    const length = speech[scene.beats.length] ?? 0
    const end = quantize(think + length + GAP + 0.8)
    beats.push({ kind: 'reveal', start: think, speechEnd: think + length, end, show: [], focus: [] })
    t = end
  }
  return { duration: quantize(t + TAIL), beats }
}

/** Moments when something on screen moves. Everything between them is a still. */
export function activeSpans(timing: SceneTiming): [number, number][] {
  const spans: [number, number][] = [
    [0, FADE],
    [timing.duration - FADE, timing.duration]
  ]
  for (const beat of timing.beats) {
    for (const s of beat.show) spans.push([s.at, s.at + APPEAR])
    // Focus changes both when a beat begins and when it hands over to the next.
    spans.push([beat.start, beat.start + FOCUS])
    if (beat.kind === 'think') {
      for (let s = beat.start; s < beat.end; s += 1) spans.push([s, Math.min(s + 0.3, beat.end)])
    }
    if (beat.kind === 'reveal') spans.push([beat.start, beat.start + APPEAR])
  }
  return spans
}

export interface FrameHold {
  /** Frame index within the scene. */
  frame: number
  /** For how many output frames this picture stays on screen. */
  hold: number
}

/** Which frames have to be captured, and how long each one is held. */
export function planFrames(timing: SceneTiming, fps = FPS): FrameHold[] {
  const total = Math.round(timing.duration * fps)
  const moving = new Uint8Array(total)
  for (const [from, to] of activeSpans(timing)) {
    const a = Math.max(0, Math.floor(from * fps))
    // One frame past the end so the settled picture is what gets held.
    const b = Math.min(total - 1, Math.ceil(to * fps) + 1)
    for (let f = a; f <= b; f++) moving[f] = 1
  }
  moving[0] = 1
  const out: FrameHold[] = []
  for (let f = 0; f < total; f++) {
    if (moving[f]) out.push({ frame: f, hold: 1 })
    else out[out.length - 1].hold++
  }
  return out
}
