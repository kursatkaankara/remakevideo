import type { LessonOptions } from './options'
import type { Project, Published, Source } from './project'

/** The contract between the window and the app. Every call is `invoke(name, ...args)`. */

export type ModelChoice = 'opus' | 'sonnet' | 'haiku' | 'fable'
export type ClaudeProvider = 'account' | 'key'

export interface Settings {
  provider: ClaudeProvider | null
  model: ModelChoice
  /** Browser whose YouTube session the downloader may use, or ''. */
  cookiesFrom: string
  /** Whether an ElevenLabs key is saved. Changed only by `saveElevenKey`. */
  readonly elevenLabs: boolean
  options: LessonOptions
}

export interface ClaudeStatus {
  /** Path of the Claude Code program, when installed. */
  program: string | null
  version: string | null
  signedIn: boolean
  account: string | null
  hasKey: boolean
  /** True when lessons can be made right now with the chosen provider. */
  ready: boolean
}

export interface ElevenVoice {
  id: string
  name: string
  /** True when the voice's own language is the lesson's language. */
  native: boolean
}

export interface DueCard {
  id: string
  projectId: string
  lesson: string
  front: string
  back: string
}

export interface Update {
  version: string
  notes: string
  page: string
}

export type Rating = 1 | 2 | 3 | 4

export interface Api {
  settings: () => Settings
  saveSettings: (change: Partial<Settings>) => Settings
  claudeStatus: () => ClaudeStatus
  installClaude: () => ClaudeStatus
  signIn: (kind: 'claudeai' | 'console') => ClaudeStatus
  cancelSignIn: () => void
  signInTerminal: () => void
  saveKey: (key: string) => ClaudeStatus
  testClaude: () => string

  inspect: (location: string) => Source
  pickVideo: () => string | null
  createProject: (source: Source, options: LessonOptions) => string
  createSample: () => string
  projects: () => Project[]
  resume: (id: string) => void
  stop: (id: string) => void
  remove: (id: string) => boolean
  published: (id: string) => Published | null
  revise: (id: string, sceneId: string, wish: string) => void
  restyle: (id: string, change: Partial<LessonOptions>) => void

  exportFile: (id: string, what: 'video' | 'notes' | 'cards' | 'captions') => string | null
  reveal: (id: string) => void

  dueCards: (projectId: string | null) => DueCard[]
  /** Next intervals for each rating, for the buttons. */
  cardIntervals: (id: string) => Record<Rating, string>
  rateCard: (id: string, rating: Rating) => void
  cardCounts: () => Record<string, { due: number; total: number }>

  systemVoices: (language: string) => { id: string; name: string }[]
  /** Voices in the user's ElevenLabs account; none when no key is saved. */
  elevenVoices: (language: string) => ElevenVoice[]
  /** Checks and stores the ElevenLabs key; an empty one removes it. */
  saveElevenKey: (key: string) => Settings
  previewVoice: (options: Pick<LessonOptions, 'voice' | 'speed' | 'language'>) => string

  version: () => string
  checkUpdate: () => Update | null
  installUpdate: () => void
  openLink: (url: string) => void
}

export interface Events {
  project: Project
  removed: string
  notice: { text: string; fraction: number | null }
  /** A menu command asks for a page. */
  go: 'new' | 'settings'
}

export type ApiName = keyof Api

/** What the preload script exposes: every method, made asynchronous. */
export type Bridge = {
  [K in ApiName]: (...args: Parameters<Api[K]>) => Promise<ReturnType<Api[K]>>
} & {
  on: <E extends keyof Events>(event: E, fn: (payload: Events[E]) => void) => () => void
  pathOf: (file: File) => string
}
