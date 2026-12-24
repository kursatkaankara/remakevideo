import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

export class CancelledError extends Error {
  constructor() {
    super('İptal edildi')
  }
}

export interface RunOptions {
  signal?: AbortSignal
  cwd?: string
  env?: NodeJS.ProcessEnv
  /** Called for each line; stdout is still collected unless `discard` is set. */
  onLine?: (line: string) => void
  onErrLine?: (line: string) => void
  discard?: boolean
  input?: string | Buffer
  /** Kill the process after this many milliseconds without any output. */
  idleMs?: number
}

export interface RunResult {
  code: number
  stdout: string
  stderr: string
}

/** Runs a program to completion. Rejects only when it cannot start or is cancelled. */
export function run(cmd: string, args: string[], o: RunOptions = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (o.signal?.aborted) return reject(new CancelledError())
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let idle: NodeJS.Timeout | undefined
    let timedOut = false
    const touch = (): void => {
      if (!o.idleMs) return
      clearTimeout(idle)
      idle = setTimeout(() => {
        timedOut = true
        child.kill('SIGKILL')
      }, o.idleMs)
    }
    const abort = (): void => void child.kill('SIGTERM')
    o.signal?.addEventListener('abort', abort, { once: true })
    touch()

    createInterface({ input: child.stdout }).on('line', (line) => {
      touch()
      if (!o.discard) stdout += line + '\n'
      o.onLine?.(line)
    })
    createInterface({ input: child.stderr }).on('line', (line) => {
      touch()
      stderr = (stderr + line + '\n').slice(-20_000)
      o.onErrLine?.(line)
    })
    // A child that exits early closes its stdin; that is reported by its exit code.
    child.stdin.on('error', () => undefined)
    child.stdin.end(o.input)

    const done = (): void => {
      clearTimeout(idle)
      o.signal?.removeEventListener('abort', abort)
    }
    child.on('error', (e) => {
      done()
      reject(e)
    })
    child.on('close', (code) => {
      done()
      if (o.signal?.aborted) return reject(new CancelledError())
      if (timedOut) return resolve({ code: -1, stdout, stderr: `${stderr}\nzaman aşımı: ${Math.round((o.idleMs ?? 0) / 1000)} sn yanıt yok` })
      resolve({ code: code ?? -1, stdout, stderr })
    })
  })
}

/** Like `run`, but a non-zero exit is an error carrying the last lines of stderr. */
export async function must(what: string, cmd: string, args: string[], o: RunOptions = {}): Promise<RunResult> {
  const r = await run(cmd, args, o)
  if (r.code !== 0) throw new Error(`${what} (kod ${r.code}): ${r.stderr.trim().split('\n').slice(-6).join('\n')}`)
  return r
}

/** Runs `fn` over the items with at most `limit` in flight, keeping order. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  let failed = false
  const worker = async (): Promise<void> => {
    while (next < items.length && !failed) {
      const i = next++
      try {
        out[i] = await fn(items[i], i)
      } catch (e) {
        failed = true
        throw e
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}
