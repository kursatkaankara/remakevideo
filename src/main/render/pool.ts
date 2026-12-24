import { StageWindow } from './stage-window'

/** Lends out drawing windows, creating them on demand up to a limit. */
export class StagePool {
  private idle: StageWindow[] = []
  private waiting: ((w: StageWindow) => void)[] = []
  private open = 0

  constructor(readonly size: number) {}

  async use<T>(fn: (w: StageWindow) => Promise<T>): Promise<T> {
    const w = await this.take()
    try {
      return await fn(w)
    } finally {
      const next = this.waiting.shift()
      if (next) next(w)
      else this.idle.push(w)
    }
  }

  private async take(): Promise<StageWindow> {
    const free = this.idle.pop()
    if (free) return free
    if (this.open < this.size) {
      this.open++
      try {
        return await StageWindow.open()
      } catch (e) {
        this.open--
        throw e
      }
    }
    return new Promise((resolve) => this.waiting.push(resolve))
  }

  close(): void {
    for (const w of this.idle) w.close()
    this.idle = []
    this.open = 0
  }
}
