import { app, BrowserWindow, dialog } from 'electron'
import { copyFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Study } from '@shared/lesson'
import { escapeHtml } from '@shared/rich'
import type { Published } from '@shared/project'
import { paths } from './pipeline/produce'
import { rendererFile } from './paths'
import { loadProject, readJson } from './projects'

const safeName = (s: string): string => s.replace(/[/\\:*?"<>|\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Ders'

/** A text file that Anki imports directly; formulas become MathJax. */
export function ankiFile(study: Study, lesson: string): string {
  const cell = (s: string): string =>
    escapeHtml(s.replace(/[\t\n]+/g, ' '))
      .replace(/\$([^$]+)\$/g, '\\($1\\)')
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  const tag = safeName(lesson).replace(/\s+/g, '_')
  return ['#separator:tab', '#html:true', '#tags column:3', ...study.flashcards.map((c) => `${cell(c.front)}\t${cell(c.back)}\tRemakeVideo::${tag}`)].join('\n') + '\n'
}

async function notesPdf(title: string, study: Study): Promise<Buffer> {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: false } })
  try {
    await win.loadFile(rendererFile('print'))
    await win.webContents.executeJavaScript(`window.fill(${JSON.stringify({ title, notes: study.notes })})`)
    return await win.webContents.printToPDF({ pageSize: 'A4', margins: { top: 0.8, bottom: 0.8, left: 0.85, right: 0.85 }, printBackground: true })
  } finally {
    win.destroy()
  }
}

export async function exportFile(id: string, what: 'video' | 'notes' | 'cards' | 'captions', target?: string): Promise<string | null> {
  const project = await loadProject(id)
  const at = paths(id)
  const published = await readJson<Published>(at.published)
  if (!project || !published) throw new Error('Ders henüz tamamlanmadı.')
  const title = published.lesson.title
  const kind = {
    video: { suffix: '', ext: 'mp4', name: 'Video' },
    notes: { suffix: ' - Notlar', ext: 'pdf', name: 'PDF' },
    cards: { suffix: ' - Anki kartları', ext: 'txt', name: 'Anki metin dosyası' },
    captions: { suffix: '', ext: 'srt', name: 'Altyazı' }
  }[what]
  let file = target ?? null
  if (!file) {
    const choice = await dialog.showSaveDialog({ defaultPath: join(app.getPath('downloads'), `${safeName(title)}${kind.suffix}.${kind.ext}`), filters: [{ name: kind.name, extensions: [kind.ext] }] })
    if (choice.canceled || !choice.filePath) return null
    file = choice.filePath
  }
  if (what === 'video') await copyFile(at.video, file)
  else if (what === 'captions') await copyFile(at.srt, file)
  else if (what === 'cards') await writeFile(file, ankiFile(published.study, title))
  else await writeFile(file, await notesPdf(title, published.study))
  return file
}
