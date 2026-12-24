import { createHash } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readFile, rename } from 'node:fs/promises'
import { once } from 'node:events'
import { join } from 'node:path'
import type { LessonOptions } from '@shared/options'
import { chime, RATE, wavHeader, wavSamples } from '@shared/pcm'
import type { SceneTiming } from '@shared/timeline'
import { ensureModel, VOICE } from '../models'
import { must } from '../proc'
import { speech } from './speech'

/** Removes markup a speech engine would read out loud. */
export const speakable = (s: string): string =>
  s
    .replace(/[*_`#$\\]/g, '')
    .replace(/\s*[–—]\s*/g, ', ')
    .replace(/\s*(?:→|=>|->)\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim()

export interface Clip {
  file: string
  seconds: number
}

/** Speaks one line, or returns the recording made earlier for the same line and voice. */
export async function narrate(line: string, o: Pick<LessonOptions, 'voice' | 'speed' | 'language'>, dir: string, signal: AbortSignal): Promise<Clip> {
  await mkdir(dir, { recursive: true })
  const text = speakable(line)
  const key = createHash('sha1').update(JSON.stringify([text, o.voice, o.speed, o.language])).digest('hex').slice(0, 20)
  const file = join(dir, `${key}.wav`)
  if (!existsSync(file)) {
    const partial = `${file}.part.wav`
    const [engine, name] = [o.voice.slice(0, o.voice.indexOf(':')), o.voice.slice(o.voice.indexOf(':') + 1)]
    if (engine === 'system') {
      // Read from standard input, so a line that starts with a minus sign is not taken for an option.
      await must('macOS sesi üretilemedi', '/usr/bin/say', ['-f', '-', '-v', name, '-r', String(Math.round(175 * o.speed)), '--file-format=WAVE', `--data-format=LEI16@${RATE}`, '-o', partial], { signal, input: text })
    } else {
      const model = await ensureModel(VOICE, signal)
      await speech<number>({ op: 'synth', model, text, language: o.language, speaker: Number(name) || 0, speed: o.speed, out: partial }, signal)
    }
    await rename(partial, file)
  }
  const { samples, rate } = wavSamples(await readFile(file))
  if (rate !== RATE) throw new Error(`Beklenmeyen ses hızı: ${rate}`)
  return { file, seconds: samples.length / RATE }
}

/** Writes the whole narration track, placing each clip at its moment in the lesson. */
export async function writeTrack(scenes: { timing: SceneTiming; clips: Clip[] }[], out: string): Promise<void> {
  const lengths = scenes.map((s) => Math.round(s.timing.duration * RATE))
  const file = createWriteStream(out)
  file.write(wavHeader(lengths.reduce((a, b) => a + b, 0)))
  for (const [i, { timing, clips }] of scenes.entries()) {
    const track = new Int16Array(lengths[i])
    const mix = (samples: Int16Array, at: number): void => {
      const from = Math.round(at * RATE)
      for (let k = 0; k < samples.length && from + k < track.length; k++) track[from + k] = Math.max(-32768, Math.min(32767, track[from + k] + samples[k]))
    }
    let next = 0
    for (const beat of timing.beats) {
      if (beat.kind === 'think') {
        mix(chime('ask'), beat.start)
        continue
      }
      if (beat.kind === 'reveal') mix(chime('answer'), beat.start - 0.15)
      mix(wavSamples(await readFile(clips[next++].file)).samples, beat.start)
    }
    if (!file.write(Buffer.from(track.buffer, track.byteOffset, track.byteLength))) await once(file, 'drain')
  }
  file.end()
  await once(file, 'close')
}
