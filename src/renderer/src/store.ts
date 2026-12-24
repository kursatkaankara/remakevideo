import type { Bridge, ClaudeStatus, Events, Settings, Update } from '@shared/api'
import type { Project } from '@shared/project'
import { useSyncExternalStore } from 'react'

declare global {
  interface Window {
    api: Bridge
  }
}
export const api = window.api

export type Route = { page: 'new' } | { page: 'review' } | { page: 'settings' } | { page: 'lesson'; id: string }

interface State {
  ready: boolean
  route: Route
  settings: Settings
  claude: ClaudeStatus | null
  projects: Project[]
  counts: Record<string, { due: number; total: number }>
  notice: Events['notice'] | null
  update: Update | null
  error: string | null
}

let state = { ready: false, route: { page: 'new' }, claude: null, projects: [], counts: {}, notice: null, update: null, error: null } as unknown as State
const listeners = new Set<() => void>()

export function set(change: Partial<State>): void {
  state = { ...state, ...change }
  for (const fn of listeners) fn()
}
export const get = (): State => state

export function useApp<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(
    (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    () => pick(state)
  )
}

export const go = (route: Route): void => set({ route, error: null })

export const message = (e: unknown): string => (e instanceof Error ? e.message : String(e))

/** Runs something the user asked for and shows its error, if any, at the top of the window. */
export async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> {
  set({ error: null })
  try {
    return await fn()
  } catch (e) {
    set({ error: message(e) })
    return undefined
  }
}

export const refreshCounts = async (): Promise<void> => set({ counts: await api.cardCounts() })
export const refreshClaude = async (): Promise<void> => set({ claude: await api.claudeStatus() })
export async function saveSettings(change: Partial<Settings>): Promise<void> {
  set({ settings: await api.saveSettings(change) })
}

export async function start(): Promise<void> {
  api.on('project', (p) => {
    const known = state.projects.some((x) => x.id === p.id)
    const before = state.projects.find((x) => x.id === p.id)?.status
    set({ projects: known ? state.projects.map((x) => (x.id === p.id ? p : x)) : [p, ...state.projects] })
    if (p.status === 'done' && before !== 'done') void refreshCounts()
  })
  api.on('removed', (id) => {
    const here = state.route.page === 'lesson' && state.route.id === id
    set({ projects: state.projects.filter((p) => p.id !== id), route: here ? { page: 'new' } : state.route })
    void refreshCounts()
  })
  api.on('notice', (notice) => set({ notice }))
  api.on('go', (page) => go({ page }))
  const [settings, projects, counts] = await Promise.all([api.settings(), api.projects(), api.cardCounts()])
  set({ settings, projects, counts, ready: true })
  void refreshClaude()
  const look = (): void => void api.checkUpdate().then((update) => update && set({ update }))
  look()
  setInterval(look, 6 * 3600_000)
}
