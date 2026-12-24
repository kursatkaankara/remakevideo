import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ffmpegPath } from '../paths'
import { must, pool, run } from '../proc'

export interface Still {
  name: string
  at: number
}

/** Length and streams of a media file or address, read from its header. */
export async function probe(input: string, signal?: AbortSignal): Promise<{ seconds: number; audio: boolean; video: boolean }> {
  const { stderr } = await run(ffmpegPath(), ['-hide_banner', '-i', input], { signal, idleMs: 60_000 })
  const m = /Duration:\s*(\d+):(\d+):([\d.]+)/.exec(stderr)
  return { seconds: m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0, audio: /Stream .*Audio:/.test(stderr), video: /Stream .*Video:/.test(stderr) }
}

const W = 64
const H = 36
const SIZE = W * H

/** Share of the picture that changed; a line of new text counts, compression noise does not. */
function difference(a: Uint8Array, b: Uint8Array): number {
  let changed = 0
  for (let i = 0; i < SIZE; i++) if (Math.abs(a[i] - b[i]) > 14) changed++
  return changed / SIZE
}

/**
 * Chooses the moments worth looking at. A board or slide is most complete just
 * before it is replaced, so the last sample before each change is kept, plus an
 * occasional one while a drawing grows. Near-duplicates are dropped. What counts
 * as a change is measured against how much the picture moves anyway, so a
 * lecturer walking about in the frame does not look like new material.
 */
export function chooseMoments(samples: Uint8Array[], step: number, max: number): number[] {
  if (!samples.length) return []
  const steps = samples.slice(1).map((s, i) => difference(samples[i], s))
  const usual = [...steps].sort((a, b) => a - b)[Math.floor(steps.length / 2)] ?? 0
  const cut = Math.max(0.025, usual * 3)
  const fresh = Math.max(0.012, usual * 1.5)
  const picked: { i: number; novelty: number }[] = []
  let lastTime = 0
  const consider = (i: number): void => {
    const recent = picked.slice(-4)
    const novelty = recent.length ? Math.min(...recent.map((p) => difference(samples[p.i], samples[i]))) : 1
    if (novelty < fresh) return
    picked.push({ i, novelty })
    lastTime = i * step
  }
  for (let i = 0; i < samples.length; i++) {
    const end = i === samples.length - 1
    if (end || steps[i] > cut) consider(i)
    else if (i * step - lastTime > 45) consider(i)
  }
  if (picked.length <= max) return picked.map((p) => p.i * step)
  // Too many: keep the most novel one in each equal slice of the video.
  const slots = new Map<number, { i: number; novelty: number }>()
  for (const p of picked) {
    const slot = Math.min(max - 1, Math.floor((p.i / samples.length) * max))
    const held = slots.get(slot)
    if (!held || p.novelty > held.novelty) slots.set(slot, p)
  }
  return [...slots.values()].map((p) => p.i * step).sort((a, b) => a - b)
}

export async function extractStills(video: string, dir: string, duration: number, max: number, signal: AbortSignal, progress: (f: number) => void): Promise<Still[]> {
  await rm(dir, { recursive: true, force: true })
  await mkdir(join(dir, 'small'), { recursive: true })
  const step = Math.max(1, duration / 900)
  const raw = join(dir, 'samples.gray')
  // Decoding key frames only makes an hour of video a matter of seconds.
  await must('Video karelere ayrılamadı', ffmpegPath(), ['-v', 'error', '-y', '-skip_frame', 'nokey', '-i', video, '-an', '-vf', `fps=1/${step.toFixed(4)},scale=${W}:${H},format=gray`, '-f', 'rawvideo', raw], { signal })
  const data = await readFile(raw)
  await rm(raw)
  const samples = Array.from({ length: Math.floor(data.length / SIZE) }, (_, i) => data.subarray(i * SIZE, (i + 1) * SIZE))
  const moments = chooseMoments(samples, step, max).map((t) => Math.min(t, Math.max(0, duration - 0.5)))
  let done = 0
  const stills = await pool(moments, 4, async (at, i) => {
    const name = `f${String(i + 1).padStart(3, '0')}`
    await must('Kare alınamadı', ffmpegPath(), [
      '-v', 'error', '-y', '-ss', at.toFixed(2), '-i', video, '-an',
      '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=-2:720', '-q:v', '3', join(dir, `${name}.jpg`),
      '-map', '0:v:0', '-frames:v', '1', '-vf', 'scale=960:-2', '-q:v', '5', join(dir, 'small', `${name}.jpg`)
    ], { signal })
    progress(++done / moments.length)
    return (await stat(join(dir, `${name}.jpg`)).catch(() => null)) ? { name, at: Math.round(at) } : null
  })
  const kept = stills.filter((s): s is Still => s !== null)
  await writeFile(join(dir, 'frames.json'), JSON.stringify(kept))
  return kept
}
