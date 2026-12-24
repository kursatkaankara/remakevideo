import { app } from 'electron'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const ensure = (dir: string): string => {
  mkdirSync(dir, { recursive: true })
  return dir
}

export const dataDir = (...parts: string[]): string => ensure(join(app.getPath('userData'), ...parts))
export const projectsDir = (): string => dataDir('projects')
export const projectDir = (id: string): string => join(projectsDir(), id)

/** Programs shipped inside the app; on a dev machine they come from vendor/ or PATH. */
function bundled(name: string): string {
  const candidates = app.isPackaged
    ? [join(process.resourcesPath, 'bin', name)]
    : [join(app.getAppPath(), 'vendor', `${process.platform}-${process.arch}`, name)]
  return candidates.find((p) => existsSync(p)) ?? name
}

export const ffmpegPath = (): string => bundled('ffmpeg')
export const bundledYtDlp = (): string => bundled('yt-dlp')
export const rendererFile = (page: 'renderer' | 'stage' | 'print'): string => join(__dirname, '..', 'renderer', page, 'index.html')
