import { type UtilityProcess, utilityProcess } from 'electron'
import { join } from 'node:path'
import type { SpeechReply, SpeechRequest } from '@shared/speech'
import { CancelledError } from '../proc'

type Without<T, K extends string> = T extends unknown ? Omit<T, K> : never
interface Pending {
  owner: UtilityProcess
  resolve: (v: unknown) => void
  reject: (e: Error) => void
  progress?: (p: number) => void
}

let child: UtilityProcess | null = null
let nextId = 1
const pending = new Map<number, Pending>()

function worker(): UtilityProcess {
  if (child) return child
  const p = utilityProcess.fork(join(__dirname, 'speech.js'), [], { serviceName: 'RemakeVideo Ses', stdio: 'pipe' })
  let log = ''
  p.stderr?.on('data', (d: Buffer) => (log = (log + d.toString()).slice(-2000)))
  p.on('message', (m: SpeechReply) => {
    const job = pending.get(m.id)
    if (!job) return
    if ('progress' in m) return job.progress?.(m.progress)
    pending.delete(m.id)
    if (m.ok) job.resolve(m.value)
    else job.reject(new Error(m.error))
  })
  p.on('exit', (code) => {
    if (child === p) child = null
    for (const [id, job] of pending) {
      if (job.owner !== p) continue
      pending.delete(id)
      job.reject(new Error(`Ses motoru kapandı (kod ${code}). ${log.trim().split('\n').slice(-3).join(' ')}`))
    }
  })
  child = p
  return p
}

export function speech<T>(request: Without<SpeechRequest, 'id'>, signal: AbortSignal, progress?: (p: number) => void): Promise<T> {
  if (signal.aborted) return Promise.reject(new CancelledError())
  const id = nextId++
  return new Promise<T>((resolve, reject) => {
    // The models cannot be interrupted, so cancelling stops the whole process.
    const abort = (): void => {
      pending.delete(id)
      stopSpeech()
      reject(new CancelledError())
    }
    signal.addEventListener('abort', abort, { once: true })
    const end = (): void => signal.removeEventListener('abort', abort)
    const owner = worker()
    pending.set(id, {
      owner,
      resolve: (v) => (end(), resolve(v as T)),
      reject: (e) => (end(), reject(e)),
      progress
    })
    owner.postMessage({ id, ...request })
  })
}

export function stopSpeech(): void {
  const p = child
  child = null
  p?.kill()
}
