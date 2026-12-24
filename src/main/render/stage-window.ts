import { BrowserWindow } from 'electron'
import type { StagePayload } from '../../stage/stage'
import { rendererFile } from '../paths'

const WIDTH = 1920
const HEIGHT = 1080

/** A hidden 1920×1080 page that draws scenes one exact moment at a time. */
export class StageWindow {
  private constructor(private readonly win: BrowserWindow) {}

  static async open(): Promise<StageWindow> {
    const win = new BrowserWindow({
      show: false,
      width: WIDTH,
      height: HEIGHT,
      minWidth: WIDTH,
      minHeight: HEIGHT,
      useContentSize: true,
      enableLargerThanScreen: true,
      webPreferences: { offscreen: { deviceScaleFactor: 1 }, backgroundThrottling: false, sandbox: true, contextIsolation: false }
    })
    // Without this the window is cut down to the size of the display.
    win.setContentSize(WIDTH, HEIGHT)
    win.webContents.setFrameRate(60)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    await win.loadFile(rendererFile('stage'))
    const size = (await win.webContents.executeJavaScript('innerWidth + "x" + innerHeight')) as string
    if (size !== `${WIDTH}x${HEIGHT}`) {
      win.destroy()
      throw new Error(`Çizim alanı beklenen boyutta açılamadı (${size}).`)
    }
    return new StageWindow(win)
  }

  private call<T>(expression: string): Promise<T> {
    return this.win.webContents.executeJavaScript(`window.stage.${expression}`) as Promise<T>
  }

  load(payload: StagePayload): Promise<void> {
    return this.call(`load(${JSON.stringify(payload)})`)
  }

  issues(): Promise<string[]> {
    return this.call('issues()')
  }

  async frameAt(seconds: number): Promise<Buffer> {
    await this.call(`seek(${seconds})`)
    return this.shot(94)
  }

  /** The finished scene, for review and for thumbnails. */
  async still(width = WIDTH): Promise<Buffer> {
    await this.call('settle()')
    return this.shot(85, width)
  }

  private async shot(quality: number, width = WIDTH): Promise<Buffer> {
    let image = await this.win.webContents.capturePage()
    if (image.getSize().width !== width) image = image.resize({ width, quality: 'best' })
    return image.toJPEG(quality)
  }

  close(): void {
    if (!this.win.isDestroyed()) this.win.destroy()
  }
}
