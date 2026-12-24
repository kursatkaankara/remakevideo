import { app, net } from 'electron'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, constants, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import type { Update } from '@shared/api'
import { must } from './proc'

const FEED = process.env.REMAKEVIDEO_FEED ?? 'https://api.github.com/repos/kursatkaankara/remakevideo/releases/latest'

interface Release {
  tag_name: string
  body?: string
  html_url: string
  assets: { name: string; browser_download_url: string; digest?: string | null }[]
}

export function newer(a: string, b: string): boolean {
  const parts = (v: string): number[] => v.replace(/^v/, '').split('.').map(Number)
  const [x, y] = [parts(a), parts(b)]
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}

async function latest(): Promise<Release | null> {
  const r = await net.fetch(FEED, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15_000) })
  return r.ok ? ((await r.json()) as Release) : null
}

export async function checkUpdate(): Promise<Update | null> {
  if (!app.isPackaged) return null
  const release = await latest().catch(() => null)
  if (!release || !newer(release.tag_name, app.getVersion())) return null
  return { version: release.tag_name.replace(/^v/, ''), notes: release.body ?? '', page: release.html_url }
}

/**
 * Replaces the app with the newest release. The download must match the SHA-256
 * that GitHub publishes for it and carry an intact code signature.
 */
export async function installUpdate(progress: (text: string, fraction: number | null) => void): Promise<void> {
  if (process.platform !== 'darwin') throw new Error('Güncelleme yalnızca macOS’ta kurulabilir.')
  const release = await latest()
  const asset = release?.assets.find((a) => a.name.endsWith(`-${process.arch}.zip`))
  const digest = asset?.digest?.replace(/^sha256:/, '')
  if (!release || !asset || !digest) throw new Error('Güncelleme dosyası bulunamadı.')

  const bundle = resolve(process.execPath, '../../..')
  const parent = dirname(bundle)
  const movable = bundle.endsWith('.app') && !bundle.startsWith('/Volumes/') && !bundle.includes('/AppTranslocation/')
  if (!movable || !(await access(parent, constants.W_OK).then(() => true, () => false))) throw new Error('Uygulama bulunduğu yerde güncellenemiyor. RemakeVideo’yu Uygulamalar klasörüne taşıyıp oradan aç.')

  const response = await net.fetch(asset.browser_download_url)
  if (!response.ok || !response.body) throw new Error(`Güncelleme indirilemedi (HTTP ${response.status}).`)
  const size = Number(response.headers.get('content-length')) || 0
  const chunks: Uint8Array[] = []
  let got = 0
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    chunks.push(chunk)
    got += chunk.length
    progress('Yeni sürüm indiriliyor', size ? got / size : null)
  }
  const data = Buffer.concat(chunks)
  if (createHash('sha256').update(data).digest('hex') !== digest) throw new Error('İndirilen güncelleme doğrulanamadı.')

  progress('Yeni sürüm hazırlanıyor', null)
  const work = await mkdtemp(join(app.getPath('temp'), 'remakevideo-update-'))
  const zip = join(work, 'app.zip')
  await writeFile(zip, data)
  await must('Güncelleme açılamadı', '/usr/bin/ditto', ['-x', '-k', zip, join(work, 'new')])
  const name = (await readdir(join(work, 'new'))).find((n) => n.endsWith('.app'))
  if (!name) throw new Error('Güncelleme paketi boş.')
  const fresh = join(work, 'new', name)
  await must('Güncelleme imzası geçersiz', '/usr/bin/codesign', ['--verify', '--deep', '--strict', fresh])

  // The swap happens after this process has quit; if it fails the old app is put back.
  const script = `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.2; done
mv "$1" "$2/old.app" && { ditto "$3" "$1" || { rm -rf "$1"; mv "$2/old.app" "$1"; }; }
open "$1"
rm -rf "$2"`
  spawn('/bin/bash', ['-c', script, 'update', bundle, work, fresh], { detached: true, stdio: 'ignore' }).unref()
  app.quit()
}
