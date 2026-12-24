import { app, BrowserWindow, dialog, ipcMain, Menu, type MenuItemConstructorOptions, nativeTheme, shell } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Api, ApiName, Events } from '@shared/api'
import { cardCounts, cardIntervals, dueCards, rateCard } from './cards'
import { cancelSignIn, claudeStatus, installClaude, signIn, signInTerminal, testClaude, useKey } from './claude/account'
import { exportFile } from './exports'
import { inspect } from './inspect'
import { busy, createProject, onProject, recover, remove, restyle, resume, revise, shutdown, stop } from './jobs'
import { declareMedia, serveMedia } from './media'
import { rendererFile } from './paths'
import { paths } from './pipeline/produce'
import { listProjects, readJson } from './projects'
import { createSample } from './sample'
import { getSettings, saveSettings } from './settings'
import { smoke } from './smoke'
import { checkUpdate, installUpdate } from './update'
import { elevenVoices, previewVoice, saveElevenKey, systemVoices } from './voices'

type Handlers = { [K in ApiName]: (...args: Parameters<Api[K]>) => ReturnType<Api[K]> | Promise<ReturnType<Api[K]>> }

let main: BrowserWindow | null = null

function send<E extends keyof Events>(event: E, payload: Events[E]): void {
  if (main && !main.isDestroyed()) main.webContents.send('event', event, payload)
}
const notice = (text: string, fraction: number | null): void => send('notice', { text, fraction })

const handlers: Handlers = {
  settings: getSettings,
  saveSettings,
  claudeStatus,
  installClaude,
  signIn: async (kind) => {
    const status = await signIn(kind)
    main?.show()
    return status
  },
  cancelSignIn,
  signInTerminal,
  saveKey: useKey,
  testClaude,

  inspect,
  pickVideo: async () => {
    const r = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Video ve ses', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'mp3', 'm4a', 'wav'] }] })
    return r.filePaths[0] ?? null
  },
  createProject,
  createSample: () => createSample(),
  projects: listProjects,
  resume,
  stop,
  remove: async (id) => {
    const r = await dialog.showMessageBox({ type: 'warning', message: 'Bu ders silinsin mi?', detail: 'Video, notlar ve kartların tekrar geçmişi de silinir.', buttons: ['Sil', 'Vazgeç'], defaultId: 1, cancelId: 1 })
    if (r.response !== 0) return false
    await remove(id)
    send('removed', id)
    return true
  },
  published: (id) => readJson(paths(id).published),
  revise,
  restyle,

  exportFile: (id, what) => exportFile(id, what),
  reveal: (id) => shell.showItemInFolder(existsSync(paths(id).video) ? paths(id).video : paths(id).dir),

  dueCards,
  cardIntervals,
  rateCard,
  cardCounts,

  systemVoices,
  elevenVoices,
  saveElevenKey,
  previewVoice,

  version: () => app.getVersion(),
  checkUpdate,
  installUpdate: () => installUpdate(notice),
  openLink: (url) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url)
  }
}

function openWindow(): BrowserWindow {
  main = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    show: false,
    title: 'RemakeVideo',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#14201c' : '#f7f8f5',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true }
  })
  main.once('ready-to-show', () => main?.show())
  main.on('closed', () => (main = null))
  main.webContents.setWindowOpenHandler(({ url }) => {
    handlers.openLink(url)
    return { action: 'deny' }
  })
  main.webContents.on('will-navigate', (e) => e.preventDefault())
  const dev = process.env.ELECTRON_RENDERER_URL
  if (dev && !app.isPackaged) void main.loadURL(`${dev}/renderer/index.html`)
  else void main.loadFile(rendererFile('renderer'))
  return main
}

function menu(): Menu {
  const go = (page: string) => () => {
    if (!main) openWindow()
    main?.webContents.send('event', 'go', page)
  }
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'RemakeVideo',
      submenu: [
        { role: 'about', label: 'RemakeVideo Hakkında' },
        { type: 'separator' },
        { label: 'Ayarlar…', accelerator: 'Cmd+,', click: go('settings') },
        { type: 'separator' },
        { role: 'hide', label: 'RemakeVideo’yu Gizle' },
        { role: 'hideOthers', label: 'Diğerlerini Gizle' },
        { role: 'unhide', label: 'Tümünü Göster' },
        { type: 'separator' },
        { role: 'quit', label: 'RemakeVideo’dan Çık' }
      ]
    },
    { label: 'Dosya', submenu: [{ label: 'Yeni ders', accelerator: 'Cmd+N', click: go('new') }, { type: 'separator' }, { role: 'close', label: 'Pencereyi Kapat' }] },
    {
      label: 'Düzen',
      submenu: [
        { role: 'undo', label: 'Geri Al' },
        { role: 'redo', label: 'Yinele' },
        { type: 'separator' },
        { role: 'cut', label: 'Kes' },
        { role: 'copy', label: 'Kopyala' },
        { role: 'paste', label: 'Yapıştır' },
        { role: 'selectAll', label: 'Tümünü Seç' }
      ]
    },
    { label: 'Görüntü', submenu: [{ role: 'zoomIn', label: 'Büyüt' }, { role: 'zoomOut', label: 'Küçült' }, { role: 'resetZoom', label: 'Gerçek Boyut' }, { type: 'separator' }, { role: 'togglefullscreen', label: 'Tam Ekran' }] },
    { label: 'Pencere', role: 'windowMenu' }
  ]
  return Menu.buildFromTemplate(template)
}

const smokeDir = process.env.REMAKEVIDEO_SMOKE
if (process.env.REMAKEVIDEO_DATA) app.setPath('userData', process.env.REMAKEVIDEO_DATA)

declareMedia()
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (!main) openWindow()
    main?.show()
  })
  app.on('activate', () => {
    if (!main && app.isReady() && !smokeDir) openWindow()
  })
  // On a Mac the app keeps working in the Dock after its window is closed.
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !smokeDir) app.quit()
  })
  let leaving = false
  app.on('before-quit', (e) => {
    if (leaving || !busy()) return
    e.preventDefault()
    leaving = true
    void shutdown().finally(() => app.quit())
  })

  void app.whenReady().then(async () => {
    serveMedia()
    onProject((p) => send('project', p))
    ipcMain.handle('api', async (event, name: ApiName, args: unknown[]) => {
      // Only the app's own window may call in; drawing windows have no business here.
      if (event.sender !== main?.webContents || !Object.hasOwn(handlers, name)) return { error: 'İzin yok.' }
      try {
        return { value: await (handlers[name] as (...a: unknown[]) => unknown)(...args) }
      } catch (e) {
        return { error: (e as Error).message }
      }
    })
    await recover()
    Menu.setApplicationMenu(menu())
    if (smokeDir) return smoke(smokeDir, openWindow)
    openWindow()
  })
}
