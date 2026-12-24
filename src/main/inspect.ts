import { stat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import type { Source } from '@shared/project'
import { getSettings } from './settings'
import { probe } from './source/frames'
import { fetchInfo } from './source/ytdlp'

/** Drops the playlist part so a link copied from inside a list still means one video. */
export function cleanUrl(text: string): string {
  const raw = text.trim()
  const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  if (/(^|\.)youtube\.com$/.test(url.hostname) && url.searchParams.has('v')) return `https://www.youtube.com/watch?v=${url.searchParams.get('v')}`
  return url.href
}

/** Reads what a link or a local file contains, without downloading it. */
export async function inspect(location: string): Promise<Source> {
  if (location.startsWith('/')) {
    if (!(await stat(location).catch(() => null))?.isFile()) throw new Error('Dosya bulunamadı.')
    const { seconds, audio } = await probe(location)
    if (!seconds || !audio) throw new Error('Bu dosyada okunabilen bir ses yok. Bir video ya da ses dosyası seç.')
    return {
      kind: 'file',
      location,
      title: basename(location, extname(location)),
      channel: 'Bu Mac’teki dosya',
      duration: seconds,
      thumbnail: null,
      captions: false
    }
  }
  let url: string
  try {
    url = cleanUrl(location)
  } catch {
    throw new Error('Bu bir video bağlantısına benzemiyor.')
  }
  const info = await fetchInfo(url, { signal: AbortSignal.timeout(120_000), cookiesFrom: getSettings().cookiesFrom })
  if (!info.duration) throw new Error('Bu bağlantıda bir video bulunamadı.')
  return { kind: 'url', location: url, title: info.title, channel: info.channel, duration: info.duration, thumbnail: info.thumbnail, captions: info.captions !== null }
}
