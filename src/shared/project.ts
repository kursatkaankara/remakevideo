import type { Lesson, SceneType, Study } from './lesson'
import type { LessonOptions } from './options'

export type StepId = 'source' | 'transcript' | 'frames' | 'plan' | 'write' | 'voice' | 'render' | 'study' | 'finish'

export const STEPS: { id: StepId; label: string }[] = [
  { id: 'source', label: 'Videoyu bul' },
  { id: 'transcript', label: 'Konuşmayı yazıya dök' },
  { id: 'frames', label: 'Tahta ve slaytları incele' },
  { id: 'plan', label: 'Ders planını kur' },
  { id: 'write', label: 'Sahneleri yaz ve çiz' },
  { id: 'voice', label: 'Seslendir' },
  { id: 'render', label: 'Videoyu çiz' },
  { id: 'study', label: 'Notları ve kartları hazırla' },
  { id: 'finish', label: 'Birleştir' }
]

export interface StepState {
  id: StepId
  state: 'waiting' | 'running' | 'done' | 'skipped'
  fraction: number
  detail: string
}

export interface Source {
  kind: 'url' | 'file'
  /** Web address or absolute file path. */
  location: string
  title: string
  channel: string
  duration: number
  thumbnail: string | null
  /** Whether usable captions exist; without them the audio is transcribed on this Mac. */
  captions: boolean
}

export type ProjectStatus = 'queued' | 'running' | 'stopped' | 'failed' | 'done'

export interface Project {
  id: string
  createdAt: number
  status: ProjectStatus
  error: string | null
  source: Source
  options: LessonOptions
  /** Title of the remade lesson once it is planned. */
  title: string | null
  duration: number | null
  usage: { input: number; output: number; usd: number }
  billed: boolean
  steps: StepState[]
}

export interface QuizStop {
  sceneId: string
  question: string
  options: { id: string; text: string }[] | null
  answer: string
  explanation: string
  /** When the silent thinking time begins and when the answer is revealed. */
  askAt: number
  revealAt: number
}

export interface Published {
  lesson: Lesson
  study: Study
  duration: number
  chapters: { id: string; title: string; start: number; end: number }[]
  scenes: { id: string; chapter: number; type: SceneType; label: string; start: number; end: number }[]
  quizzes: QuizStop[]
}
