import { app, type BrowserWindow } from 'electron'
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Published } from '@shared/project'
import { installClaude } from './claude/account'
import { exportFile } from './exports'
import { onProject } from './jobs'
import { bundledYtDlp, ffmpegPath } from './paths'
import { paths } from './pipeline/produce'
import { must } from './proc'
import { readJson } from './projects'
import { createSample } from './sample'
import { fetchCaptions, fetchInfo, fetchMedia } from './source/ytdlp'
import { checkUpdate, installUpdate } from './update'
import { previewVoice, systemVoices } from './voices'

/** Tries a real link. Sites often refuse data centres, so the outcome is only reported. */
async function tryLink(url: string, dir: string): Promise<string> {
  try {
    const o = { signal: AbortSignal.timeout(180_000), cookiesFrom: '' }
    const info = await fetchInfo(url, o)
    const captions = await fetchCaptions(info, dir, o)
    const video = await fetchMedia(info, 'video', dir, o, () => {})
    return `${info.title}, ${info.duration} s, altyazı: ${captions?.format ?? 'yok'}, video: ${(await stat(video)).size} bayt`
  } catch (e) {
    return String(e)
  }
}

/**
 * Release check, started with REMAKEVIDEO_SMOKE=<folder>: makes the sample
 * lesson with the packaged programs and writes what came out into the folder.
 * REMAKEVIDEO_SMOKE=update instead installs whatever the update feed offers.
 */
export async function smoke(dir: string, openWindow: () => BrowserWindow): Promise<void> {
  if (dir === 'update') {
    // The restarted app inherits the environment and must not update again.
    delete process.env.REMAKEVIDEO_SMOKE
    try {
      console.log('[update]', await checkUpdate())
      let shown = ''
      await installUpdate((text) => {
        if (text !== shown) console.log('[update]', (shown = text))
      })
    } catch (e) {
      console.error('[update]', e)
      app.exit(1)
    }
    return
  }
  await mkdir(dir, { recursive: true })
  const started = Date.now()
  try {
    const say = (s: string): void => console.log(`[smoke ${((Date.now() - started) / 1000).toFixed(0)}s] ${s}`)
    say((await must('ffmpeg', ffmpegPath(), ['-version'])).stdout.split('\n')[0])
    say(`yt-dlp ${(await must('yt-dlp', bundledYtDlp(), ['--version'])).stdout.trim()}`)
    if (process.platform === 'darwin') {
      const [turkish, english] = [await systemVoices('tr'), await systemVoices('en')]
      say(`macOS sesleri: ${turkish.map((v) => v.name).join(', ') || 'Türkçe yok'}; İngilizce ${english.length}`)
      await previewVoice({ voice: (turkish[0] ?? english[0]).id, speed: 1.1, language: 'tr' })
    }
    let shown = ''
    const finished = new Promise<string>((resolve, reject) =>
      onProject((p) => {
        const step = p.steps.find((s) => s.state === 'running')
        const line = step ? `${step.id} ${Math.round(step.fraction * 10) * 10}%` : p.status
        if (line !== shown) say((shown = line))
        if (p.status === 'done') resolve(p.id)
        if (p.status === 'failed' || p.status === 'stopped') reject(new Error(p.error ?? p.status))
      })
    )
    const id = await Promise.all([finished, createSample(Number(process.env.REMAKEVIDEO_SMOKE_CHAPTERS) || undefined)]).then(([done]) => done)
    const at = paths(id)
    await copyFile(at.video, join(dir, 'ornek.mp4'))
    await copyFile(at.poster, join(dir, 'ornek.jpg'))
    await exportFile(id, 'notes', join(dir, 'notlar.pdf'))
    await exportFile(id, 'cards', join(dir, 'kartlar.txt'))
    await exportFile(id, 'captions', join(dir, 'altyazi.srt'))
    const win = openWindow()
    await new Promise<void>((done) => win.webContents.once('did-finish-load', () => done()))
    await new Promise((done) => setTimeout(done, 4000))
    await writeFile(join(dir, 'pencere.png'), (await win.webContents.capturePage()).toPNG())
    // Needs the open internet and other people's servers, so it never fails the build.
    const link = process.env.REMAKEVIDEO_SMOKE_LINK
    if (link) {
      const [video, claude] = await Promise.all([
        tryLink(link, join(app.getPath('temp'), 'remakevideo-link')),
        installClaude().then((c) => `Claude Code ${c.version} kuruldu, oturum: ${c.signedIn ? 'açık' : 'yok'}`, String)
      ])
      say(`bağlantı: ${video}`)
      say(claude)
      await writeFile(join(dir, 'internet.txt'), `${video}\n${claude}\n`)
    }
    const published = (await readJson<Published>(at.published))!
    const result = { ok: true, version: app.getVersion(), arch: process.arch, seconds: published.duration, scenes: published.scenes.length, bytes: (await stat(at.video)).size, took: (Date.now() - started) / 1000 }
    await writeFile(join(dir, 'result.json'), JSON.stringify(result))
    say(JSON.stringify(result))
    app.exit(0)
  } catch (e) {
    console.error('[smoke]', e)
    await writeFile(join(dir, 'result.json'), JSON.stringify({ ok: false, error: String(e) }))
    app.exit(1)
  }
}
