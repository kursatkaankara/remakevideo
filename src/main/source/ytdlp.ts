import { chmod, mkdir, readFile, readdir, stat, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { bundledYtDlp, dataDir, ffmpegPath } from '../paths'
import { CancelledError, run } from '../proc'
import { probe } from './frames'

/**
 * YouTube changes often enough that a frozen downloader stops working within
 * weeks. The bundled copy is therefore only a starting point: a working copy
 * lives in the data folder and updates itself from the official releases.
 */
const REFRESH_MS = 3 * 24 * 3600_000

async function program(): Promise<string> {
  const source = bundledYtDlp()
  if (source === 'yt-dlp') return source // development machine without vendor files
  const copy = join(dataDir('bin'), 'yt-dlp')
  const exists = await stat(copy).catch(() => null)
  if (!exists) {
    await writeFile(copy, await readFile(source))
    await chmod(copy, 0o755)
    await utimes(copy, new Date(0), new Date(0))
  }
  return copy
}

async function refresh(cmd: string, signal: AbortSignal, force = false): Promise<boolean> {
  if (cmd === 'yt-dlp') return false
  const age = Date.now() - (await stat(cmd)).mtimeMs
  if (!force && age < REFRESH_MS) return false
  const r = await run(cmd, ['-U'], { signal, idleMs: 90_000 }).catch((e: unknown) => {
    if (e instanceof CancelledError) throw e
    return null
  })
  if (r?.code === 0) await utimes(cmd, new Date(), new Date())
  return r?.code === 0
}

/** YouTube needs a JavaScript engine; Electron itself can act as one. */
async function runtime(): Promise<string> {
  const file = join(dataDir('bin'), 'node')
  await writeFile(file, `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec '${process.execPath.replace(/'/g, `'\\''`)}' "$@"\n`, { mode: 0o755 })
  return file
}

export interface YtOptions {
  signal: AbortSignal
  /** Browser whose YouTube session may be used, e.g. `safari`. */
  cookiesFrom: string
  onLine?: (line: string) => void
}

function explain(stderr: string): Error {
  const line = stderr.split('\n').filter((l) => /^ERROR/i.test(l)).pop() ?? stderr.trim().split('\n').pop() ?? ''
  if (/not a bot|sign in to confirm/i.test(line)) return new Error('YouTube bu bağlantıdan robot olmadığını doğrulamanı istiyor. Ayarlar → Video kaynağı bölümünden, YouTube’da oturum açtığın tarayıcıyı seç ve tekrar dene.')
  if (/private video|members-only|age/i.test(line) && /sign in|join|confirm/i.test(line)) return new Error('Bu video oturum istiyor. Ayarlar → Video kaynağı bölümünden YouTube’da oturum açtığın tarayıcıyı seç.')
  if (/unavailable|removed|does not exist|404/i.test(line)) return new Error('Video bulunamadı ya da yayından kaldırılmış.')
  if (/unsupported url|not a valid url/i.test(line)) return new Error('Bu bağlantı tanınmadı. Tek bir videonun adresini yapıştır.')
  if (/getaddrinfo|resolve|network|timed out|unable to connect/i.test(line)) return new Error('Video sitesine bağlanılamadı. İnternet bağlantını kontrol et.')
  return new Error(`Video alınamadı: ${line.replace(/^ERROR:\s*/, '').slice(0, 300)}`)
}

async function ytdlp(args: string[], o: YtOptions): Promise<string> {
  const cmd = await program()
  const fresh = await refresh(cmd, o.signal)
  const common = ['--no-playlist', '--no-warnings', '--no-colors', '--js-runtimes', `node:${await runtime()}`, '--ffmpeg-location', ffmpegPath(), ...(o.cookiesFrom ? ['--cookies-from-browser', o.cookiesFrom] : [])]
  const attempt = (): ReturnType<typeof run> => run(cmd, [...common, ...args], { signal: o.signal, onLine: o.onLine, idleMs: 180_000 })
  let r = await attempt()
  if (r.code !== 0 && !fresh && (await refresh(cmd, o.signal, true))) r = await attempt()
  if (r.code !== 0) throw explain(r.stderr)
  return r.stdout
}

export interface VideoInfo {
  id: string
  url: string
  title: string
  channel: string
  duration: number
  thumbnail: string | null
  description: string
  language: string | null
  captions: { lang: string; auto: boolean } | null
}

interface RawInfo {
  id?: string
  webpage_url?: string
  url?: string
  title?: string
  channel?: string
  uploader?: string
  duration?: number
  thumbnail?: string
  description?: string
  language?: string | null
  is_live?: boolean
  _type?: string
  subtitles?: Record<string, unknown>
  automatic_captions?: Record<string, unknown>
}

/** Human captions in the spoken language first, then the original automatic ones. */
export function pickCaptions(info: Pick<RawInfo, 'language' | 'subtitles' | 'automatic_captions'>): VideoInfo['captions'] {
  const base = (l: string): string => l.split('-')[0].toLowerCase()
  const manual = Object.keys(info.subtitles ?? {}).filter((l) => l !== 'live_chat')
  const auto = Object.keys(info.automatic_captions ?? {})
  const original = auto.find((l) => l.endsWith('-orig'))
  const spoken = info.language ?? original?.replace(/-orig$/, '') ?? null
  const match = spoken ? manual.find((l) => base(l) === base(spoken)) : undefined
  if (match) return { lang: match, auto: false }
  if (original) return { lang: original, auto: true }
  if (spoken) {
    const same = auto.find((l) => l === spoken) ?? auto.find((l) => base(l) === base(spoken))
    if (same) return { lang: same, auto: true }
  }
  // A translation still carries the content when nothing exists in the original language.
  return manual.length ? { lang: manual[0], auto: false } : null
}

/** Looked up once for the preview and again when the lesson starts a moment later. */
const recent = new Map<string, { at: number; info: VideoInfo }>()

export async function fetchInfo(url: string, o: YtOptions): Promise<VideoInfo> {
  const known = recent.get(url)
  if (known && Date.now() - known.at < 30 * 60_000) return known.info
  const raw = JSON.parse(await ytdlp(['--dump-single-json', '--', url], o)) as RawInfo
  if (raw._type === 'playlist') throw new Error('Bu bir oynatma listesi. Listeden tek bir videonun bağlantısını yapıştır.')
  if (raw.is_live) throw new Error('Canlı yayınlar bitmeden yeniden oluşturulamaz.')
  const info: VideoInfo = {
    id: raw.id ?? '',
    url: raw.webpage_url ?? url,
    title: raw.title ?? 'Adsız video',
    channel: raw.channel ?? raw.uploader ?? '',
    duration: raw.duration ?? 0,
    thumbnail: raw.thumbnail ?? null,
    description: raw.description ?? '',
    language: raw.language ?? null,
    captions: pickCaptions(raw)
  }
  // Plain links to a media file carry no length; reading the file's header tells it.
  if (!info.duration && raw.url) info.duration = (await probe(raw.url, o.signal)).seconds
  recent.set(url, { at: Date.now(), info })
  return info
}

export async function fetchCaptions(info: VideoInfo, dir: string, o: YtOptions): Promise<{ file: string; format: string } | null> {
  if (!info.captions) return null
  const { lang, auto } = info.captions
  await mkdir(dir, { recursive: true })
  const literal = lang.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  await ytdlp(['--skip-download', auto ? '--write-auto-subs' : '--write-subs', '--sub-langs', literal, '--sub-format', 'json3/vtt/srt/best', '-o', join(dir, 'captions.%(ext)s'), '--', info.url], o)
  const name = (await readdir(dir)).find((f) => f.startsWith('captions.') && /\.(json3|vtt|srt)$/.test(f))
  return name ? { file: join(dir, name), format: name.split('.').pop()! } : null
}

/** Downloads one stream: `video` for stills (at most 720p) or `audio` for transcription. */
export async function fetchMedia(info: VideoInfo, kind: 'video' | 'audio', dir: string, o: YtOptions, progress: (f: number) => void): Promise<string> {
  await mkdir(dir, { recursive: true })
  // The bundled ffmpeg cannot decode AV1.
  const format = kind === 'video' ? 'bv*[height<=720][vcodec^=avc1]/bv*[height<=720][vcodec!^=av01]/b[height<=720][vcodec!^=av01]/bv*[vcodec!^=av01]/b' : 'ba[ext=m4a]/ba/b'
  await ytdlp(['-f', format, '--newline', '--progress', '--progress-template', 'download:@%(progress._percent)s', '-o', join(dir, `${kind}.%(ext)s`), '--', info.url], {
    ...o,
    onLine: (line) => {
      const m = /^@\s*([\d.]+)/.exec(line)
      if (m) progress(Math.min(1, Number(m[1]) / 100))
    }
  })
  const name = (await readdir(dir)).find((f) => f.startsWith(`${kind}.`) && !f.endsWith('.part'))
  if (!name) throw new Error('Video indirildi ama dosya bulunamadı.')
  return join(dir, name)
}
