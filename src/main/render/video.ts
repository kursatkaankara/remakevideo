import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { FPS, planFrames } from '@shared/timeline'
import type { StagePayload } from '../../stage/stage'
import { ffmpegPath } from '../paths'
import { CancelledError, must } from '../proc'
import type { StageWindow } from './stage-window'

const quote = (path: string): string => `'${path.replace(/'/g, `'\\''`)}'`

/**
 * Renders one scene to a silent H.264 clip. Only frames on which something
 * moves are captured; stills are held by duration, which makes a talking
 * minute cost a few seconds of rendering instead of 1800 screenshots.
 */
export async function renderScene(stage: StageWindow, payload: StagePayload & { timing: NonNullable<StagePayload['timing']> }, height: number, out: string, signal: AbortSignal): Promise<void> {
  const work = `${out}.frames`
  await rm(work, { recursive: true, force: true })
  await mkdir(work, { recursive: true })
  try {
    await stage.load(payload)
    const plan = planFrames(payload.timing)
    const list = ['ffconcat version 1.0']
    for (const { frame, hold } of plan) {
      if (signal.aborted) throw new CancelledError()
      const file = join(work, `${String(frame).padStart(6, '0')}.jpg`)
      await writeFile(file, await stage.frameAt(frame / FPS))
      list.push(`file ${quote(file)}`, `option framerate ${FPS}`, `duration ${(hold / FPS).toFixed(6)}`)
    }
    const total = plan.reduce((n, p) => n + p.hold, 0)
    const listFile = join(work, 'list.txt')
    await writeFile(listFile, list.join('\n') + '\n')
    const partial = `${out}.part.mp4`
    await must('Sahne kodlanamadı', ffmpegPath(), [
      '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listFile,
      '-vf', `fps=${FPS},scale=-2:${height}:flags=lanczos:in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709,tpad=stop_mode=clone:stop=${FPS * 2}`,
      '-frames:v', String(total),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-tune', 'animation', '-g', String(FPS * 4),
      '-video_track_timescale', '30000',
      partial
    ], { signal })
    await rename(partial, out)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

export interface ChapterMark {
  title: string
  start: number
  end: number
}

const meta = (s: string): string => s.replace(/([=;#\\\n])/g, '\\$1')

/** Joins the scene clips, the narration and the captions into the final MP4. */
export async function assemble(o: { clips: string[]; audio: string; captions: string; chapters: ChapterMark[]; title: string; language: string; out: string; signal: AbortSignal }): Promise<void> {
  const dir = dirname(o.out)
  const list = join(dir, 'clips.txt')
  const metadata = join(dir, 'chapters.txt')
  await writeFile(list, 'ffconcat version 1.0\n' + o.clips.map((c) => `file ${quote(c)}`).join('\n') + '\n')
  await writeFile(
    metadata,
    `;FFMETADATA1\ntitle=${meta(o.title)}\n` +
      o.chapters.map((c) => `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${Math.round(c.start * 1000)}\nEND=${Math.round(c.end * 1000)}\ntitle=${meta(c.title)}\n`).join('')
  )
  const partial = `${o.out}.part.mp4`
  await must('Video birleştirilemedi', ffmpegPath(), [
    '-v', 'error', '-y',
    '-f', 'concat', '-safe', '0', '-i', list,
    '-i', o.audio, '-i', o.captions, '-i', metadata,
    '-map', '0:v', '-map', '1:a', '-map', '2:s', '-map_metadata', '3', '-map_chapters', '3',
    '-c:v', 'copy',
    '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '160k',
    '-c:s', 'mov_text', '-metadata:s:s:0', `language=${ISO3[o.language] ?? 'und'}`, '-disposition:s:0', '0',
    '-movflags', '+faststart', partial
  ], { signal: o.signal })
  await rename(partial, o.out)
  await Promise.all([rm(list, { force: true }), rm(metadata, { force: true })])
}

const ISO3: Record<string, string> = { tr: 'tur', en: 'eng', de: 'deu', fr: 'fra', es: 'spa', it: 'ita', pt: 'por', nl: 'nld', pl: 'pol', ru: 'rus', uk: 'ukr', ar: 'ara' }
