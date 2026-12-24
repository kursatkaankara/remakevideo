/** Mono 16-bit PCM helpers. Everything the app speaks is 44.1 kHz mono. */
export const RATE = 44100

export function wavHeader(samples: number, rate = RATE): Buffer {
  const h = Buffer.alloc(44)
  h.write('RIFF', 0)
  h.writeUInt32LE(36 + samples * 2, 4)
  h.write('WAVEfmt ', 8)
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20)
  h.writeUInt16LE(1, 22)
  h.writeUInt32LE(rate, 24)
  h.writeUInt32LE(rate * 2, 28)
  h.writeUInt16LE(2, 32)
  h.writeUInt16LE(16, 34)
  h.write('data', 36)
  h.writeUInt32LE(samples * 2, 40)
  return h
}

/** Finds the sample data in a WAV file, skipping any extra chunks. */
export function wavSamples(file: Buffer): { rate: number; channels: number; samples: Int16Array } {
  if (file.toString('latin1', 0, 4) !== 'RIFF') throw new Error('WAV dosyası bekleniyordu')
  let rate = RATE
  let channels = 1
  for (let at = 12; at + 8 <= file.length; ) {
    const id = file.toString('latin1', at, at + 4)
    const size = file.readUInt32LE(at + 4)
    const body = at + 8
    if (id === 'fmt ') {
      channels = file.readUInt16LE(body + 2)
      rate = file.readUInt32LE(body + 4)
    }
    if (id === 'data') {
      const end = Math.min(file.length, body + size)
      const bytes = file.subarray(body, body + ((end - body) & ~1))
      const samples = new Int16Array(bytes.length / 2)
      for (let i = 0; i < samples.length; i++) samples[i] = bytes.readInt16LE(i * 2)
      return { rate, channels, samples }
    }
    at = body + size + (size & 1)
  }
  throw new Error('WAV dosyasında ses verisi yok')
}

/** Cuts leading and trailing silence, leaving a short natural margin. */
export function trimSilence(samples: Float32Array, rate = RATE, threshold = 0.008): Float32Array {
  const margin = Math.round(rate * 0.05)
  let a = 0
  let b = samples.length - 1
  while (a < b && Math.abs(samples[a]) < threshold) a++
  while (b > a && Math.abs(samples[b]) < threshold) b--
  if (b <= a) return samples
  return samples.subarray(Math.max(0, a - margin), Math.min(samples.length, b + margin))
}

/** Brings speech to one loudness, so every narrator sits equally well next to the cues. */
export function level(samples: Float32Array, rate = RATE, target = 0.079, ceiling = 0.89): Float32Array {
  const frame = Math.round(rate * 0.02)
  let sum = 0
  let count = 0
  let peak = 0
  for (let at = 0; at + frame <= samples.length; at += frame) {
    let power = 0
    for (let i = at; i < at + frame; i++) {
      power += samples[i] * samples[i]
      peak = Math.max(peak, Math.abs(samples[i]))
    }
    // Pauses do not count towards loudness.
    if (power / frame < 1e-4) continue
    sum += power
    count += frame
  }
  if (!count) return samples
  const gain = Math.min(target / Math.sqrt(sum / count), ceiling / peak)
  return samples.map((v) => v * gain)
}

export function toPcm16(samples: Float32Array): Buffer {
  const out = Buffer.alloc(samples.length * 2)
  for (let i = 0; i < samples.length; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), i * 2)
  return out
}

/** A soft two-note cue. Rising announces a question, resolving announces the answer. */
export function chime(kind: 'ask' | 'answer'): Int16Array {
  const notes = kind === 'ask' ? [523.25, 659.25] : [659.25, 783.99]
  const step = 0.13
  const length = Math.round(RATE * 0.75)
  const out = new Int16Array(length)
  notes.forEach((hz, n) => {
    const from = Math.round(n * step * RATE)
    for (let i = from; i < length; i++) {
      const t = (i - from) / RATE
      const envelope = Math.min(1, t / 0.008) * Math.exp(-t * 7)
      out[i] += Math.round(Math.sin(2 * Math.PI * hz * t) * envelope * 0.09 * 32767)
    }
  })
  return out
}
