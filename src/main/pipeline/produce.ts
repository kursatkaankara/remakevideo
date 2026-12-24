import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { appendFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { type Cue, cues, toSrt, toVtt } from '@shared/captions'
import { type Lesson, type Plan, planSchema, type Scene, sceneSpeech, type Study, studySchema } from '@shared/lesson'
import { languageOf, type LessonOptions, targetMinutes } from '@shared/options'
import type { Project, Published, QuizStop, StepId } from '@shared/project'
import { layoutScene, type SceneTiming } from '@shared/timeline'
import { type Clip, narrate, writeTrack } from '../audio/narrate'
import { speech, stopSpeech } from '../audio/speech'
import { parseAnswer } from '../claude/json'
import { ClaudeError, type Effort, type Part, type Provider } from '../claude/types'
import { ensureModel, hasModel, VAD, VOICE, WHISPER } from '../models'
import { ffmpegPath, projectDir } from '../paths'
import { CancelledError, must, pool } from '../proc'
import { readJson, writeJson } from '../projects'
import { StagePool } from '../render/pool'
import { assemble, renderScene } from '../render/video'
import { extractStills, type Still } from '../source/frames'
import { paragraphs, parseJson3, parseVtt, type Segment, transcriptText } from '../source/transcript'
import { fetchCaptions, fetchInfo, fetchMedia, type VideoInfo } from '../source/ytdlp'
import { fixSystem, planRequest, planSystem, reviseRequest, studyRequest, studySystem } from './prompts'
import { type AskJson, inspect, stillParts, writeChapter } from './write'

/** Bump when the drawing or encoding changes so cached clips are not reused. */
const RENDER_VERSION = 1

export interface Job {
  project: Project
  provider: Provider
  cookiesFrom: string
  signal: AbortSignal
  step: (id: StepId, change: { state?: 'running' | 'done' | 'skipped'; fraction?: number; detail?: string }) => void
  /** Called when the project record itself changed and should be saved. */
  save: () => Promise<void>
}

export const paths = (id: string) => {
  const dir = projectDir(id)
  return {
    dir,
    media: join(dir, 'media'),
    frames: join(dir, 'frames'),
    chapters: join(dir, 'chapters'),
    audio: join(dir, 'audio'),
    clips: join(dir, 'clips'),
    transcript: join(dir, 'transcript.json'),
    plan: join(dir, 'plan.json'),
    study: join(dir, 'study.json'),
    published: join(dir, 'published.json'),
    video: join(dir, 'video.mp4'),
    poster: join(dir, 'poster.jpg'),
    srt: join(dir, 'captions.srt'),
    vtt: join(dir, 'captions.vtt'),
    log: join(dir, 'log.txt')
  }
}

const minutes = (s: number): string => (s >= 60 ? `${Math.floor(s / 60)} dk ${Math.round(s % 60)} sn` : `${Math.round(s)} sn`)

const sleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), reject(new CancelledError())), { once: true })
  })

/** Asks for JSON, counting usage and riding out short outages and malformed answers. */
function asker(job: Job, log: (s: string) => void): AskJson {
  return async (system: string, content: Part[], effort: Effort, onText?: (chars: number) => void) => {
    for (let attempt = 0; ; attempt++) {
      try {
        const { text, usage } = await job.provider.ask({ system, content, effort, signal: job.signal, onText })
        const total = job.project.usage
        total.input += usage.input
        total.output += usage.output
        total.usd += usage.usd
        await job.save()
        return parseAnswer(text)
      } catch (e) {
        const temporary = e instanceof ClaudeError ? e.kind === 'busy' : e instanceof SyntaxError || /JSON/.test((e as Error).message)
        if (job.signal.aborted || !temporary || attempt >= 2) throw e
        log(`yeniden deneniyor: ${(e as Error).message}`)
        await sleep(3000 * (attempt + 1) ** 2, job.signal)
      }
    }
  }
}

export async function produce(job: Job): Promise<void> {
  const { project, step } = job
  const { options } = project
  const at = paths(project.id)
  await mkdir(at.chapters, { recursive: true })
  const log = (s: string): void => void appendFile(at.log, `${new Date().toISOString()} ${s}\n`)
  const ask = asker(job, log)
  const stages = new StagePool(Math.max(1, Math.min(4, Math.floor(availableParallelism() / 3))))
  try {
    const material = await gather(job, log)
    const plan = await makePlan(job, ask, material)
    const chapters = await writeAll(job, ask, plan, material, stages, log)
    const lesson: Lesson = {
      title: plan.title,
      summary: plan.summary,
      objectives: plan.objectives,
      language: options.language,
      corrections: plan.corrections,
      chapters
    }
    // Claude writes the study pack while this Mac is busy speaking and drawing.
    const study = makeStudy(job, ask, plan, lesson)
    study.catch(() => undefined)
    const scenes = await voiceAll(job, lesson)
    const clips = await renderAll(job, lesson, scenes, stages)
    await publish(job, lesson, scenes, clips, await study)
    step('finish', { state: 'done', fraction: 1 })
  } finally {
    stages.close()
    stopSpeech()
  }
}

interface Material {
  segments: Segment[]
  stills: Still[]
  description: string
}

async function gather(job: Job, log: (s: string) => void): Promise<Material> {
  const { project, signal, step } = job
  const { source, options } = project
  const at = paths(project.id)
  const yt = { signal, cookiesFrom: job.cookiesFrom }
  const infoFile = join(at.dir, 'source.json')

  step('source', { state: 'running' })
  let info: VideoInfo | null = null
  if (source.kind === 'url') {
    info = await readJson<VideoInfo>(infoFile)
    if (!info) {
      info = await fetchInfo(source.location, yt)
      await writeJson(infoFile, info)
    }
  } else if (!existsSync(source.location) && !existsSync(at.transcript)) throw new Error('Video dosyası yerinde değil. Taşınmış ya da silinmiş olabilir.')
  step('source', { state: 'done', fraction: 1, detail: source.title })

  const transcript = async (): Promise<Segment[]> => {
    const cached = await readJson<Segment[]>(at.transcript)
    if (cached) return cached
    step('transcript', { state: 'running', detail: 'Altyazılar alınıyor' })
    let segments: Segment[] = []
    if (info?.captions) {
      try {
        const file = await fetchCaptions(info, at.media, yt)
        if (file) segments = (file.format === 'json3' ? parseJson3 : parseVtt)(await readFile(file.file, 'utf8'))
      } catch (e) {
        if (signal.aborted) throw e
        log(`altyazı alınamadı, ses yazıya dökülecek: ${(e as Error).message}`)
      }
    }
    if (segments.reduce((n, s) => n + s.text.length, 0) < 200) segments = await listen(job, info)
    segments = paragraphs(segments)
    if (segments.reduce((n, s) => n + s.text.length, 0) < 120) throw new Error('Bu videoda yeniden anlatılacak kadar konuşma bulunamadı.')
    await writeJson(at.transcript, segments)
    return segments
  }

  const stills = async (): Promise<Still[]> => {
    if (!options.sourceFrames) {
      step('frames', { state: 'skipped' })
      return []
    }
    const cached = await readJson<Still[]>(join(at.frames, 'frames.json'))
    if (cached) return cached
    step('frames', { state: 'running', detail: 'Görüntü indiriliyor' })
    try {
      const file = info ? await fetchMedia(info, 'video', at.media, yt, (f) => step('frames', { fraction: f * 0.7 })) : source.location
      step('frames', { detail: 'Tahta ve slaytlar seçiliyor', fraction: 0.7 })
      const max = options.mode === 'quick' ? 24 : Math.min(60, Math.round(14 + source.duration / 60))
      const found = await extractStills(file, at.frames, source.duration, max, signal, (f) => step('frames', { fraction: 0.7 + f * 0.3 }))
      if (info) await rm(file, { force: true })
      return found
    } catch (e) {
      if (signal.aborted) throw e
      // The transcript alone is enough to teach from; pictures are a bonus.
      log(`görüntü kullanılamadı: ${(e as Error).message}`)
      step('frames', { state: 'skipped', detail: 'Görüntü alınamadı, yalnızca konuşma kullanılıyor' })
      return []
    }
  }

  const [segments, pictures] = await Promise.all([
    transcript().then((s) => (step('transcript', { state: 'done', fraction: 1, detail: `${s.reduce((n, x) => n + x.text.split(' ').length, 0).toLocaleString('tr')} kelime` }), s)),
    stills().then((s) => (s.length && step('frames', { state: 'done', fraction: 1, detail: `${s.length} kare` }), s))
  ])
  return { segments, stills: pictures, description: info?.description ?? '' }
}

/** Speech recognition on this Mac, for videos without captions. */
async function listen(job: Job, info: VideoInfo | null): Promise<Segment[]> {
  const { signal, step, project } = job
  const at = paths(project.id)
  await mkdir(at.media, { recursive: true })
  if (!hasModel(WHISPER)) step('transcript', { detail: `Konuşma tanıma modeli indiriliyor (${WHISPER.megabytes} MB, tek seferlik)` })
  const model = await ensureModel(WHISPER, signal, (f) => step('transcript', { fraction: f * 0.3 }))
  const vad = join(await ensureModel(VAD, signal), VAD.probe)
  let source = project.source.location
  if (info) {
    step('transcript', { detail: 'Ses indiriliyor', fraction: 0.3 })
    source = await fetchMedia(info, 'audio', at.media, { signal, cookiesFrom: job.cookiesFrom }, (f) => step('transcript', { fraction: 0.3 + f * 0.1 }))
  }
  const wav = join(at.media, 'speech.wav')
  await must('Ses ayrıştırılamadı', ffmpegPath(), ['-v', 'error', '-y', '-i', source, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav], { signal })
  step('transcript', { detail: 'Konuşma dinleniyor', fraction: 0.4 })
  const heard = await speech<Segment[]>({ op: 'transcribe', model, vad, wav, language: info?.language?.split('-')[0] ?? null }, signal, (f) => step('transcript', { fraction: 0.4 + f * 0.6 }))
  await rm(wav, { force: true })
  return heard
}

async function makePlan(job: Job, ask: AskJson, m: Material): Promise<Plan> {
  const { project, step } = job
  const at = paths(project.id)
  const cached = await readJson<Plan>(at.plan)
  if (cached) {
    step('plan', { state: 'done', fraction: 1, detail: cached.title })
    return cached
  }
  step('plan', { state: 'running', detail: 'Claude dersi inceliyor' })
  const sourceMinutes = project.source.duration / 60
  const target = targetMinutes(project.options.mode, project.options.minutes, sourceMinutes)
  const request = planRequest(project.options, { ...project.source, minutes: sourceMinutes, description: m.description }, target, transcriptText(m.segments))
  const parts: Part[] = [...(await stillParts(at.frames, m.stills)), { type: 'text', text: request }]
  let plan: Plan | null = null
  let complaint = ''
  for (let attempt = 0; attempt < 2 && !plan; attempt++) {
    const answer = await ask(planSystem, complaint ? [...parts, { type: 'text', text: complaint }] : parts, 'high', (n) => step('plan', { fraction: Math.min(0.95, n / 7000) }))
    const parsed = planSchema.safeParse(answer)
    if (parsed.success) plan = parsed.data
    else complaint = `An earlier attempt was rejected: ${parsed.error.issues.slice(0, 6).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}.`
  }
  if (!plan) throw new Error(`Ders planı kurulamadı. ${complaint}`)
  // Chapter lengths are rescaled so they add up to exactly what was asked for.
  const sum = plan.chapters.reduce((n, c) => n + c.minutes, 0)
  plan.chapters.forEach((c, i) => {
    c.id = `c${i + 1}`
    c.minutes = Math.round((c.minutes / sum) * target * 10) / 10
  })
  await writeJson(at.plan, plan)
  project.title = plan.title
  await job.save()
  step('plan', { state: 'done', fraction: 1, detail: `${plan.chapters.length} bölüm` })
  return plan
}

/** How much narration fits in a chapter once pauses, quizzes and transitions are paid for. */
export const budgetFor = (o: LessonOptions, chapterMinutes: number): number => Math.round(chapterMinutes * 60 * languageOf(o.language).rate * o.speed * 0.8)

async function writeAll(job: Job, ask: AskJson, plan: Plan, m: Material, stages: StagePool, log: (s: string) => void): Promise<Lesson['chapters']> {
  const { project, step } = job
  const at = paths(project.id)
  const shares = plan.chapters.map(() => 0)
  const update = (): void => step('write', { fraction: shares.reduce((a, b) => a + b, 0) / shares.length, detail: `${shares.filter((s) => s >= 1).length}/${shares.length} bölüm hazır` })
  step('write', { state: 'running' })
  update()
  const context = { ask, stages, options: project.options, plan, ...m, framesDir: at.frames, framesUrl: `media://project/${project.id}/frames/`, log }
  const chapters = await pool(plan.chapters, 3, async (chapter, i) => {
    const file = join(at.chapters, `${chapter.id}.json`)
    let scenes = await readJson<Scene[]>(file)
    if (!scenes) {
      const budget = budgetFor(project.options, chapter.minutes)
      scenes = await writeChapter(context, chapter, budget, (n) => {
        shares[i] = Math.min(0.75, (n / (budget * 3.2)) * 0.75)
        update()
      })
      scenes.forEach((s, k) => (s.id = `${chapter.id}-s${k + 1}`))
      await writeJson(file, scenes)
    }
    shares[i] = 1
    update()
    return { id: chapter.id, title: chapter.title, scenes }
  })
  step('write', { state: 'done', fraction: 1, detail: `${chapters.reduce((n, c) => n + c.scenes.length, 0)} sahne` })
  return chapters
}

async function makeStudy(job: Job, ask: AskJson, plan: Plan, lesson: Lesson): Promise<Study> {
  const { project, step } = job
  const at = paths(project.id)
  let study = await readJson<Study>(at.study)
  if (!study) {
    step('study', { state: 'running' })
    const script = lesson.chapters.map((c) => `## ${c.title}\n${c.scenes.flatMap((s) => (s.type === 'quiz' ? [`Soru: ${s.question}`, s.explanation] : sceneSpeech(s))).join(' ')}`).join('\n\n')
    const total = plan.chapters.reduce((n, c) => n + c.minutes, 0)
    const cards = Math.max(8, Math.min(40, Math.round(total * 1.5)))
    const answer = await ask(studySystem, [{ type: 'text', text: studyRequest(project.options, plan, script, cards, Math.max(5, Math.min(15, Math.round(cards / 2)))) }], 'medium', (n) => step('study', { fraction: Math.min(0.95, n / 9000) }))
    study = studySchema.parse(answer)
    study.questions = study.questions.filter((q) => q.answer < q.options.length)
    await writeJson(at.study, study)
  }
  step('study', { state: 'done', fraction: 1, detail: `${study.flashcards.length} kart, ${study.questions.length} soru` })
  return study
}

interface TimedScene {
  scene: Scene
  chapter: number
  timing: SceneTiming
  clips: Clip[]
}

async function voiceAll(job: Job, lesson: Lesson): Promise<TimedScene[]> {
  const { project, signal, step } = job
  const at = paths(project.id)
  step('voice', { state: 'running' })
  if (project.options.voice.startsWith('neural:') && !hasModel(VOICE)) {
    step('voice', { detail: `Anlatıcı sesi indiriliyor (${VOICE.megabytes} MB, tek seferlik)` })
    await ensureModel(VOICE, signal, (f) => step('voice', { fraction: f * 0.5 }))
  }
  const all = lesson.chapters.flatMap((c, chapter) => c.scenes.map((scene) => ({ scene, chapter })))
  const total = all.reduce((n, s) => n + sceneSpeech(s.scene).length, 0)
  let done = 0
  const out: TimedScene[] = []
  for (const { scene, chapter } of all) {
    const clips: Clip[] = []
    for (const line of sceneSpeech(scene)) {
      clips.push(await narrate(line, project.options, at.audio, signal))
      step('voice', { fraction: ++done / total, detail: `${done}/${total} cümle grubu` })
    }
    out.push({ scene, chapter, clips, timing: layoutScene(scene, clips.map((c) => c.seconds)) })
  }
  step('voice', { state: 'done', fraction: 1, detail: minutes(out.reduce((n, s) => n + s.timing.duration, 0)) })
  return out
}

async function renderAll(job: Job, lesson: Lesson, scenes: TimedScene[], stages: StagePool): Promise<string[]> {
  const { project, signal, step } = job
  const { options } = project
  const at = paths(project.id)
  await mkdir(at.clips, { recursive: true })
  step('render', { state: 'running', detail: `0/${scenes.length} sahne` })
  let done = 0
  const clips = await pool(scenes, stages.size, async ({ scene, chapter, timing }) => {
    const payload = {
      scene,
      timing,
      theme: options.theme,
      language: options.language,
      chapter: { index: chapter, count: lesson.chapters.length, title: lesson.chapters[chapter].title },
      frames: `media://project/${project.id}/frames/`
    }
    const key = createHash('sha1').update(JSON.stringify([RENDER_VERSION, options.height, payload])).digest('hex').slice(0, 20)
    const file = join(at.clips, `${key}.mp4`)
    if (!existsSync(file)) await stages.use((w) => renderScene(w, payload, options.height, file, signal))
    step('render', { fraction: ++done / scenes.length, detail: `${done}/${scenes.length} sahne` })
    return file
  })
  const first = scenes[0].scene
  await stages.use(async (w) => {
    await w.load({ scene: first, timing: null, theme: options.theme, language: options.language, chapter: { index: 0, count: lesson.chapters.length, title: lesson.title }, frames: `media://project/${project.id}/frames/` })
    await writeFile(at.poster, await w.still(960))
  })
  step('render', { state: 'done', fraction: 1 })
  return clips
}

async function publish(job: Job, lesson: Lesson, scenes: TimedScene[], clips: string[], study: Study): Promise<void> {
  const { project, signal, step } = job
  const at = paths(project.id)
  step('finish', { state: 'running', detail: 'Ses ve görüntü birleştiriliyor' })
  const list: Cue[] = []
  const marks: Published['scenes'] = []
  const quizzes: QuizStop[] = []
  let t = 0
  for (const { scene, chapter, timing } of scenes) {
    const lines = sceneSpeech(scene)
    let next = 0
    for (const beat of timing.beats) if (beat.kind !== 'think') list.push(...cues(lines[next++], t + beat.start, t + beat.speechEnd))
    if (scene.type === 'quiz') {
      const think = timing.beats.find((b) => b.kind === 'think')!
      quizzes.push({ sceneId: scene.id, question: scene.question, options: scene.options ?? null, answer: scene.answer, explanation: scene.explanation, askAt: t + think.start, revealAt: t + think.end })
    }
    marks.push({ id: scene.id, chapter, type: scene.type, label: labelOf(scene), start: t, end: t + timing.duration })
    t += timing.duration
  }
  const chapters = lesson.chapters.map((c, i) => {
    const own = marks.filter((m) => m.chapter === i)
    return { id: c.id, title: c.title, start: own[0].start, end: own.at(-1)!.end }
  })
  const track = join(at.dir, 'narration.wav')
  await Promise.all([writeFile(at.srt, toSrt(list)), writeFile(at.vtt, toVtt(list)), writeTrack(scenes, track)])
  await assemble({ clips, audio: track, captions: at.srt, chapters, title: lesson.title, language: lesson.language, out: at.video, signal })
  await rm(track, { force: true })
  const published: Published = { lesson, study, duration: t, chapters, scenes: marks, quizzes }
  await writeJson(at.published, published)
  project.title = lesson.title
  project.duration = t
  // Clips of scenes that were since rewritten are no longer needed.
  const keep = new Set(clips)
  for (const f of await readdir(at.clips)) if (!keep.has(join(at.clips, f))) await rm(join(at.clips, f), { recursive: true, force: true })
}

export function labelOf(scene: Scene): string {
  if (scene.type === 'quiz') return scene.question
  if (scene.type === 'definition') return scene.term
  return scene.title
}

/** Rewrites one scene as the learner asked; the next run renders only that scene again. */
export async function reviseScene(job: Job, sceneId: string, wish: string): Promise<void> {
  const { project } = job
  const at = paths(project.id)
  const file = join(at.chapters, `${sceneId.split('-')[0]}.json`)
  const scenes = await readJson<Scene[]>(file)
  const index = scenes?.findIndex((s) => s.id === sceneId) ?? -1
  if (!scenes || index < 0) throw new Error('Sahne bulunamadı.')
  const log = (s: string): void => void appendFile(at.log, `${new Date().toISOString()} ${s}\n`)
  const ask = asker(job, log)
  const stages = new StagePool(1)
  try {
    const context = { stages, options: project.options, framesUrl: `media://project/${project.id}/frames/` }
    let request = reviseRequest(project.options.language, scenes[index], wish)
    for (let attempt = 0; attempt < 3; attempt++) {
      const answer = (await ask(fixSystem, [{ type: 'text', text: request }], 'medium')) as { scenes?: unknown[] }
      const raw = answer.scenes?.[0]
      const draft = await inspect(context, raw)
      if (draft.scene && !draft.problems.length) {
        scenes[index] = { ...draft.scene, id: sceneId }
        await writeJson(file, scenes)
        return
      }
      request = `${reviseRequest(project.options.language, scenes[index], wish)}\n\nYour earlier version had these problems, avoid them: ${draft.problems.join(' ')}\n${JSON.stringify(raw)}`
    }
    throw new Error('Sahne istediğin gibi yeniden yazılamadı. İsteğini biraz daha açık yazıp tekrar dene.')
  } finally {
    stages.close()
  }
}
