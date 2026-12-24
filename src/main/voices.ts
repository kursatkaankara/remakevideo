import { createHash } from 'node:crypto'
import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { languageOf, type LessonOptions } from '@shared/options'
import { narrate } from './audio/narrate'
import { dataDir } from './paths'
import { run } from './proc'

const SAMPLE: Record<string, string> = {
  tr: 'Merhaba! Bugün birlikte yeni bir konu öğreneceğiz. Önce kısa bir soruyla başlayalım.',
  en: 'Hello! Today we are going to learn something new. Let us start with a short question.',
  de: 'Hallo! Heute lernen wir etwas Neues. Beginnen wir mit einer kurzen Frage.',
  fr: 'Bonjour ! Aujourd’hui, nous allons apprendre quelque chose de nouveau.',
  es: '¡Hola! Hoy vamos a aprender algo nuevo. Empecemos con una pregunta corta.'
}

/** Voices installed in macOS, best quality first. */
export async function systemVoices(language: string): Promise<{ id: string; name: string }[]> {
  if (process.platform !== 'darwin') return []
  const { stdout } = await run('/usr/bin/say', ['-v', '?'])
  return stdout
    .split('\n')
    .flatMap((line) => {
      const m = /^(.+?)\s{2,}([a-z]{2,3})[_-]\S+\s+#/.exec(line) ?? /^(.+\))\s+([a-z]{2,3})[_-]\S+\s+#/.exec(line)
      return m && m[2] === language ? [m[1].trim()] : []
    })
    .sort((a, b) => Number(/premium|enhanced/i.test(b)) - Number(/premium|enhanced/i.test(a)))
    .map((name) => ({ id: `system:${name}`, name }))
}

export async function previewVoice(o: Pick<LessonOptions, 'voice' | 'speed' | 'language'>): Promise<string> {
  const text = SAMPLE[o.language] ?? `${languageOf(o.language).english}. ${SAMPLE.en}`
  const { file } = await narrate(text, o, dataDir('preview', 'cache'), new AbortController().signal)
  const name = `${createHash('sha1').update(file).digest('hex').slice(0, 12)}.wav`
  await copyFile(file, join(dataDir('preview'), name))
  return `media://preview/${name}`
}
