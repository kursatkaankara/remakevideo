import { net } from 'electron'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { once } from 'node:events'
import { dataDir } from './paths'
import { CancelledError, must } from './proc'

const RELEASES = 'https://github.com/k2-fsa/sherpa-onnx/releases/download'

export interface Model {
  id: string
  url: string
  sha256: string
  megabytes: number
  /** A file that exists once the model is ready to use. */
  probe: string
}

export const VOICE: Model = {
  id: 'voice-supertonic-3',
  url: `${RELEASES}/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2`,
  sha256: '82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427',
  megabytes: 129,
  probe: 'vocoder.int8.onnx'
}
export const WHISPER: Model = {
  id: 'whisper-turbo',
  url: `${RELEASES}/asr-models/sherpa-onnx-whisper-turbo.tar.bz2`,
  sha256: 'b11acbbcd660b44a8e0df33724feb5aaa709cf65668f2823d59f656312544f22',
  megabytes: 564,
  probe: 'turbo-decoder.int8.onnx'
}
export const VAD: Model = {
  id: 'silero-vad',
  url: `${RELEASES}/asr-models/silero_vad.onnx`,
  sha256: '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6',
  megabytes: 1,
  probe: 'silero_vad.onnx'
}

export const modelDir = (m: Model): string => join(dataDir('models'), m.id)
export const hasModel = (m: Model): boolean => existsSync(join(modelDir(m), m.probe))

const running = new Map<string, Promise<string>>()

/** Returns the model's folder, downloading and verifying it on first use. */
export function ensureModel(m: Model, signal: AbortSignal, progress?: (fraction: number) => void): Promise<string> {
  if (hasModel(m)) return Promise.resolve(modelDir(m))
  let job = running.get(m.id)
  if (!job) {
    job = download(m, signal, progress).finally(() => running.delete(m.id))
    running.set(m.id, job)
  }
  return job
}

async function download(m: Model, signal: AbortSignal, progress?: (fraction: number) => void): Promise<string> {
  const target = modelDir(m)
  const work = `${target}.part`
  await rm(work, { recursive: true, force: true })
  await mkdir(work, { recursive: true })
  try {
    const archive = join(work, m.url.split('/').pop()!)
    const response = await net.fetch(m.url, { signal })
    if (!response.ok || !response.body) throw new Error(`Model indirilemedi (HTTP ${response.status})`)
    const size = Number(response.headers.get('content-length')) || m.megabytes * 1e6
    const hash = createHash('sha256')
    const file = createWriteStream(archive)
    let got = 0
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      hash.update(chunk)
      got += chunk.length
      progress?.(Math.min(1, got / size))
      if (!file.write(chunk)) await once(file, 'drain')
    }
    file.end()
    await once(file, 'close')
    if (hash.digest('hex') !== m.sha256) throw new Error('İndirilen model dosyası bozuk çıktı. Lütfen tekrar dene.')

    let ready = work
    if (archive.endsWith('.tar.bz2')) {
      await must('Model açılamadı', 'tar', ['xjf', archive, '-C', work], { signal })
      await rm(archive)
      const inner = (await readdir(work)).find((n) => !n.startsWith('.'))
      if (!inner) throw new Error('Model arşivi boş')
      ready = join(work, inner)
    }
    await rm(target, { recursive: true, force: true })
    await rename(ready, target)
    return target
  } catch (e) {
    if (signal.aborted) throw new CancelledError()
    throw e
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}
