import { writeFileSync, readFileSync } from 'node:fs'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { toPcm16, trimSilence, wavHeader, wavSamples } from '@shared/pcm'
import type { SpeechReply, SpeechRequest } from '@shared/speech'
import sherpa from 'sherpa-onnx-node'

/**
 * Runs the offline speech models in a separate process: text-to-speech for the
 * narration, and speech-to-text for videos that come without captions.
 */
const threads = Math.max(2, Math.min(6, Math.floor(cpus().length / 2)))
let tts: { dir: string; engine: InstanceType<typeof sherpa.OfflineTts> } | null = null

function voice(dir: string): InstanceType<typeof sherpa.OfflineTts> {
  if (tts?.dir === dir) return tts.engine
  const f = (name: string): string => join(dir, name)
  const engine = new sherpa.OfflineTts({
    model: {
      supertonic: {
        durationPredictor: f('duration_predictor.int8.onnx'),
        textEncoder: f('text_encoder.int8.onnx'),
        vectorEstimator: f('vector_estimator.int8.onnx'),
        vocoder: f('vocoder.int8.onnx'),
        ttsJson: f('tts.json'),
        unicodeIndexer: f('unicode_indexer.bin'),
        voiceStyle: f('voice.bin')
      },
      numThreads: threads,
      provider: 'cpu'
    },
    maxNumSentences: 1
  })
  tts = { dir, engine }
  return engine
}

function synthesize(r: Extract<SpeechRequest, { op: 'synth' }>): number {
  const audio = voice(r.model).generate({
    text: r.text,
    enableExternalBuffer: false,
    generationConfig: { sid: r.speaker, speed: r.speed, numSteps: 8, extra: { lang: r.language } }
  })
  if (!audio.samples.length) throw new Error('Ses üretilemedi')
  const pcm = toPcm16(trimSilence(audio.samples, audio.sampleRate))
  writeFileSync(r.out, Buffer.concat([wavHeader(pcm.length / 2, audio.sampleRate), pcm]))
  return pcm.length / 2 / audio.sampleRate
}

function transcribe(r: Extract<SpeechRequest, { op: 'transcribe' }>, progress: (p: number) => void): { start: number; end: number; text: string }[] {
  const f = (name: string): string => join(r.model, name)
  const { samples, rate } = wavSamples(readFileSync(r.wav))
  const recognizer = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      whisper: { encoder: f('turbo-encoder.int8.onnx'), decoder: f('turbo-decoder.int8.onnx'), language: r.language ?? '', task: 'transcribe', tailPaddings: 300 },
      tokens: f('turbo-tokens.txt'),
      numThreads: threads,
      provider: 'cpu'
    }
  })
  // Whisper reads at most 30 s at a time, so speech is first cut at its pauses.
  const vad = new sherpa.Vad(
    { sileroVad: { model: r.vad, threshold: 0.4, minSpeechDuration: 0.25, minSilenceDuration: 0.4, maxSpeechDuration: 24, windowSize: 512 }, sampleRate: 16000, numThreads: 1, provider: 'cpu' },
    60
  )
  const segments: { start: number; end: number; text: string }[] = []
  const drain = (): void => {
    while (!vad.isEmpty()) {
      const part = vad.front(false)
      vad.pop()
      const stream = recognizer.createStream()
      stream.acceptWaveform({ sampleRate: 16000, samples: part.samples })
      recognizer.decode(stream)
      const text = recognizer.getResult(stream).text.trim()
      const start = part.start / 16000
      if (text) segments.push({ start, end: start + part.samples.length / 16000, text })
      progress(part.start / samples.length)
    }
  }
  const window = new Float32Array(512)
  for (let at = 0; at + 512 <= samples.length; at += 512) {
    for (let i = 0; i < 512; i++) window[i] = samples[at + i] / 32768
    vad.acceptWaveform(window)
    if (!vad.isEmpty()) drain()
  }
  vad.flush()
  drain()
  if (rate !== 16000) throw new Error('16 kHz ses bekleniyordu')
  return segments
}

process.parentPort.on('message', ({ data }: { data: SpeechRequest }) => {
  const reply = (m: SpeechReply): void => process.parentPort.postMessage(m)
  try {
    if (data.op === 'synth') reply({ id: data.id, ok: true, value: synthesize(data) })
    else reply({ id: data.id, ok: true, value: transcribe(data, (p) => reply({ id: data.id, progress: p })) })
  } catch (e) {
    reply({ id: data.id, ok: false, error: (e as Error).message })
  }
})
