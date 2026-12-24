/** Everything the user can choose when making a lesson, shared by UI and pipeline. */

export type ModeId = 'quick' | 'compact' | 'full' | 'scratch' | 'exam'

export interface Mode {
  id: ModeId
  name: string
  tagline: string
  /** Default length in minutes, or null when it follows the source. */
  minutes: number | null
  range: [number, number] | null
  brief: string
}

export const MODES: Mode[] = [
  {
    id: 'quick',
    name: 'Hızlı tekrar',
    tagline: 'Konuyu zaten gördün; en önemli fikirleri hatırlat ve kendini yokla.',
    minutes: 5,
    range: [3, 15],
    brief:
      'QUICK REVIEW. The learner has already met this topic once and wants it refreshed fast. Keep only the ideas that everything else depends on. Prefer retrieval over re-telling: ask first, then confirm. Skip history, anecdotes and minor cases. One representative example at most per idea.'
  },
  {
    id: 'compact',
    name: 'Özlü ders',
    tagline: 'Dolgusuz, tam anlaşılır bir ders. Orijinalin yaklaşık üçte biri.',
    minutes: null,
    range: null,
    brief:
      'COMPACT LESSON. A complete first-time lesson with every concept needed to understand the topic, but without repetition, small talk, or tangents. Each concept gets an explanation, one concrete example and one check.'
  },
  {
    id: 'full',
    name: 'Tam yeniden anlatım',
    tagline: 'Videodaki her şey, baştan ve daha iyi bir sırayla anlatılır.',
    minutes: null,
    range: null,
    brief:
      'FULL REMAKE. Rebuild the entire video. Every concept, every worked example, every definition, derivation and caveat in the source must appear; only filler, repetition and off-topic talk may go. Improve the order, the explanations and the visuals. Never compress a worked example into a statement of its result.'
  },
  {
    id: 'scratch',
    name: 'Sıfırdan anlat',
    tagline: 'Ön bilgi varsaymaz; benzetmelerle ve küçük adımlarla ilerler.',
    minutes: null,
    range: null,
    brief:
      'FROM SCRATCH. Assume the learner lacks the prerequisites. Open each concept with something familiar, build in small steps, define every term the moment it appears, and use analogy scenes (saying where the analogy breaks down). Cut advanced side cases rather than rushing them.'
  },
  {
    id: 'exam',
    name: 'Sınav provası',
    tagline: 'Soru çözerek öğretir: önce sen dene, sonra çözümü adım adım gör.',
    minutes: 12,
    range: [5, 40],
    brief:
      'EXAM REHEARSAL. Teach through problems. Almost every idea is introduced by a quiz scene the learner attempts first, followed by a worked solution that explains why each step is taken and which wrong answer is tempting. Mix question types and interleave topics; go from easy to exam-level. Base the questions on the source material but use new numbers and situations.'
  }
]

export const modeOf = (id: ModeId): Mode => MODES.find((m) => m.id === id) ?? MODES[0]

/** The longest length worth offering: a short video cannot fill a long lesson. */
export const longestFor = (mode: Mode, sourceMinutes: number): number => Math.min(mode.range?.[1] ?? 180, Math.max(3, Math.round(sourceMinutes * 1.5)))

/** Target length for the remade lesson given the source length, in minutes. */
export function targetMinutes(mode: ModeId, chosen: number | null, sourceMinutes: number): number {
  const m = modeOf(mode)
  if (m.minutes !== null) return Math.min(chosen ?? m.minutes, longestFor(m, sourceMinutes))
  const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
  if (mode === 'compact') return Math.round(clamp(sourceMinutes / 3, 4, 40))
  if (mode === 'scratch') return Math.round(clamp(sourceMinutes * 0.7, 6, 90))
  return Math.round(clamp(sourceMinutes * 0.8, 4, 180))
}

export type Level = 'beginner' | 'intermediate' | 'advanced'
export const LEVELS: { id: Level; name: string; brief: string }[] = [
  { id: 'beginner', name: 'Başlangıç', brief: 'a beginner: everyday words first, technical term second' },
  { id: 'intermediate', name: 'Orta', brief: 'an intermediate learner who knows the basics of the field' },
  { id: 'advanced', name: 'İleri', brief: 'an advanced learner: precise language, edge cases and connections matter' }
]

/** Languages the offline narrator speaks. `rate` is characters per second at speed 1. */
export const LANGUAGES: { id: string; name: string; english: string; rate: number }[] = [
  { id: 'tr', name: 'Türkçe', english: 'Turkish', rate: 12 },
  { id: 'en', name: 'İngilizce', english: 'English', rate: 14 },
  { id: 'de', name: 'Almanca', english: 'German', rate: 13 },
  { id: 'fr', name: 'Fransızca', english: 'French', rate: 14 },
  { id: 'es', name: 'İspanyolca', english: 'Spanish', rate: 14 },
  { id: 'it', name: 'İtalyanca', english: 'Italian', rate: 14 },
  { id: 'pt', name: 'Portekizce', english: 'Portuguese', rate: 14 },
  { id: 'nl', name: 'Felemenkçe', english: 'Dutch', rate: 13 },
  { id: 'pl', name: 'Lehçe', english: 'Polish', rate: 13 },
  { id: 'ru', name: 'Rusça', english: 'Russian', rate: 12 },
  { id: 'uk', name: 'Ukraynaca', english: 'Ukrainian', rate: 12 },
  { id: 'ar', name: 'Arapça', english: 'Arabic', rate: 11 }
]
export const languageOf = (id: string): (typeof LANGUAGES)[number] => LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0]

export type ThemeId = 'board' | 'paper'
export const THEMES: { id: ThemeId; name: string }[] = [
  { id: 'board', name: 'Kara tahta' },
  { id: 'paper', name: 'Defter' }
]

export interface LessonOptions {
  mode: ModeId
  minutes: number | null
  level: Level
  language: string
  /** `neural:<0-9>` for the built-in narrator, `system:<name>` for a macOS voice or `eleven:<id>` for one from ElevenLabs. */
  voice: string
  speed: number
  theme: ThemeId
  height: 1080 | 720
  sourceFrames: boolean
  review: boolean
  note: string
}

export const DEFAULT_OPTIONS: LessonOptions = {
  mode: 'quick',
  minutes: 5,
  level: 'intermediate',
  language: 'tr',
  voice: 'neural:6',
  speed: 1.1,
  theme: 'board',
  height: 1080,
  sourceFrames: true,
  review: true,
  note: ''
}

export const NEURAL_VOICES: { id: string; name: string }[] = [
  { id: 'neural:5', name: 'Erkek 1' },
  { id: 'neural:6', name: 'Erkek 2' },
  { id: 'neural:7', name: 'Erkek 3' },
  { id: 'neural:8', name: 'Erkek 4' },
  { id: 'neural:9', name: 'Erkek 5' },
  { id: 'neural:0', name: 'Kadın 1' },
  { id: 'neural:1', name: 'Kadın 2' },
  { id: 'neural:2', name: 'Kadın 3' },
  { id: 'neural:3', name: 'Kadın 4' },
  { id: 'neural:4', name: 'Kadın 5' }
]
