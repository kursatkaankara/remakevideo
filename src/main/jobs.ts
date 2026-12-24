import { Notification, powerSaveBlocker } from 'electron'
import { appendFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import type { LessonOptions } from '@shared/options'
import { type Project, type Published, type Source, type StepState, STEPS } from '@shared/project'
import { syncCards } from './cards'
import { currentProvider } from './claude/account'
import type { Provider } from './claude/types'
import { type Job, paths, produce, reviseScene } from './pipeline/produce'
import { CancelledError } from './proc'
import { deleteProject, listProjects, loadProject, readJson, saveProject } from './projects'
import { getSettings } from './settings'

type Task = { project: Project; before?: (job: Job) => Promise<void>; needsClaude: boolean }

const queue: Task[] = []
let active: { id: string; stop: AbortController; finished: Promise<void> } | null = null
let emit: (p: Project) => void = () => undefined

export const onProject = (fn: typeof emit): void => void (emit = fn)

const freshSteps = (): StepState[] => STEPS.map((s) => ({ id: s.id, state: 'waiting', fraction: 0, detail: '' }))

export async function createProject(source: Source, options: LessonOptions): Promise<string> {
  const project: Project = {
    id: randomUUID().slice(0, 8),
    createdAt: Date.now(),
    status: 'queued',
    error: null,
    source,
    options,
    title: null,
    duration: null,
    usage: { input: 0, output: 0, usd: 0 },
    billed: getSettings().provider === 'key',
    steps: freshSteps()
  }
  await enqueue({ project, needsClaude: true })
  return project.id
}

/** Queues a project whose script already exists on disk, so it only needs voice and pictures. */
export const enqueueReady = (project: Project): Promise<void> => enqueue({ project, needsClaude: false })

async function enqueue(task: Task): Promise<void> {
  if (active?.id === task.project.id || queue.some((t) => t.project.id === task.project.id)) return
  Object.assign(task.project, { status: 'queued', error: null, steps: freshSteps() })
  await saveProject(task.project)
  emit(task.project)
  queue.push(task)
  void pump()
}

async function known(id: string): Promise<Project> {
  const p = await loadProject(id)
  if (!p) throw new Error('Ders bulunamadı.')
  return p
}

export async function resume(id: string): Promise<void> {
  const project = await known(id)
  project.billed = getSettings().provider === 'key'
  await enqueue({ project, needsClaude: true })
}

export async function restyle(id: string, change: Partial<LessonOptions>): Promise<void> {
  const project = await known(id)
  const { voice, speed, theme, height } = { ...project.options, ...change }
  Object.assign(project.options, { voice, speed, theme, height })
  await enqueue({ project, needsClaude: false })
}

export async function revise(id: string, sceneId: string, wish: string): Promise<void> {
  await enqueue({ project: await known(id), needsClaude: true, before: (job) => reviseScene(job, sceneId, wish) })
}

export async function stop(id: string): Promise<void> {
  const at = queue.findIndex((t) => t.project.id === id)
  if (at >= 0) {
    const [{ project }] = queue.splice(at, 1)
    project.status = 'stopped'
    await saveProject(project)
    emit(project)
  }
  if (active?.id === id) {
    active.stop.abort()
    await active.finished
  }
}

export async function remove(id: string): Promise<void> {
  await stop(id)
  await deleteProject(id)
}

/** Lessons that were in progress when the app closed can be continued by hand. */
export async function recover(): Promise<void> {
  for (const p of await listProjects()) {
    if (p.status !== 'running' && p.status !== 'queued') continue
    p.status = 'stopped'
    await saveProject(p)
  }
}

export const busy = (): boolean => active !== null

export async function shutdown(): Promise<void> {
  queue.length = 0
  active?.stop.abort()
  await active?.finished
}

const noClaude: Provider = {
  ask: () => Promise.reject(new Error('Bu ders için Claude gerekiyor. Ayarlardan Claude hesabını bağla ve “Devam et” düğmesine bas.'))
}

function pump(): void {
  if (active) return
  const task = queue.shift()
  if (!task) return
  const stopper = new AbortController()
  const finished = work(task, stopper).finally(() => {
    active = null
    pump()
  })
  active = { id: task.project.id, stop: stopper, finished }
}

async function work({ project, before, needsClaude }: Task, stopper: AbortController): Promise<void> {
  const awake = powerSaveBlocker.start('prevent-app-suspension')
  let last = 0
  let timer: NodeJS.Timeout | undefined
  const tell = (): void => {
    clearTimeout(timer)
    const wait = 120 - (Date.now() - last)
    const send = (): void => {
      last = Date.now()
      emit(project)
    }
    if (wait <= 0) send()
    else timer = setTimeout(send, wait)
  }
  project.status = 'running'
  await saveProject(project)
  tell()
  try {
    let provider = noClaude
    try {
      provider = currentProvider()
    } catch (e) {
      if (needsClaude) throw e
    }
    const job: Job = {
      project,
      provider,
      cookiesFrom: getSettings().cookiesFrom,
      signal: stopper.signal,
      save: () => saveProject(project),
      step: (id, change) => {
        const s = project.steps.find((x) => x.id === id)!
        Object.assign(s, change)
        tell()
      }
    }
    if (before) {
      job.step('write', { state: 'running', detail: 'Sahne yeniden yazılıyor' })
      await before(job)
    }
    await produce(job)
    const published = await readJson<Published>(paths(project.id).published)
    if (published) await syncCards(project.id, published.study)
    project.status = 'done'
    if (Notification.isSupported()) new Notification({ title: 'Dersin hazır', body: project.title ?? project.source.title }).show()
  } catch (e) {
    if (e instanceof CancelledError || stopper.signal.aborted) project.status = 'stopped'
    else {
      project.status = 'failed'
      project.error = (e as Error).message
      await appendFile(paths(project.id).log, `${new Date().toISOString()} HATA ${(e as Error).stack ?? e}\n`).catch(() => undefined)
    }
  } finally {
    clearTimeout(timer)
    powerSaveBlocker.stop(awake)
    await saveProject(project)
    emit(project)
  }
}
