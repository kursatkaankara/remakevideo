import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'
import { listVoices, speak } from '../src/main/audio/eleven'
import { level } from '../src/shared/pcm'

let server: Server
let replies: { status: number; body: unknown }[]
let seen: { url: string; key: unknown; body: any }[]

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', () => {
      seen.push({ url: req.url!, key: req.headers['xi-api-key'], body: body && JSON.parse(body) })
      const r = replies.length > 1 ? replies.shift()! : replies[0]
      res.writeHead(r.status).end(Buffer.isBuffer(r.body) ? r.body : JSON.stringify(r.body))
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  process.env.REMAKEVIDEO_ELEVEN_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.REMAKEVIDEO_ELEVEN_WAIT = '1'
})
afterAll(() => server.close())
beforeEach(() => (seen = []))

const say = (signal = new AbortController().signal) => speak('sk_test', 'abc', 'Türev [bir] orandır.', 'tr', signal)
const failure = (code: string, status = code) => ({ detail: { type: 'x', code, status, message: 'm' } })

it('lists every page of voices, the lesson’s language first', async () => {
  replies = [
    { status: 200, body: { voices: [{ voice_id: 'a', name: 'Alice', labels: { language: 'en' } }, { voice_id: 'b', labels: null }], has_more: true, next_page_token: 'n 1' } },
    { status: 200, body: { voices: [{ voice_id: 'c', name: 'Can ', labels: { language: 'tr' } }], has_more: false, next_page_token: null } }
  ]
  expect(await listVoices('sk_test', 'tr')).toEqual([
    { id: 'eleven:c', name: 'Can', native: true },
    { id: 'eleven:a', name: 'Alice', native: false },
    { id: 'eleven:b', name: 'b', native: false }
  ])
  expect(seen.map((s) => s.url)).toEqual(['/v2/voices?page_size=100', '/v2/voices?page_size=100&next_page_token=n+1'])
  expect(seen[0].key).toBe('sk_test')
})

it('asks for speech in the lesson’s language and waits out a busy service', async () => {
  replies = [
    { status: 429, body: failure('system_busy') },
    { status: 503, body: 'x' },
    { status: 200, body: Buffer.from('mp3') }
  ]
  expect((await say()).toString()).toBe('mp3')
  expect(seen).toHaveLength(3)
  expect(seen[0].url).toBe('/v1/text-to-speech/abc?output_format=mp3_44100_128')
  expect(seen[0].body).toEqual({ text: 'Türev  bir  orandır.', model_id: 'eleven_v4', language_code: 'tr' })
})

it.each([
  [401, failure('invalid_api_key'), /anahtarı geçersiz/],
  [401, failure('missing_permissions'), /izinleri yetersiz/],
  [401, failure('quota_exceeded'), /kredin yetmiyor/],
  [402, failure('insufficient_credits'), /kredin yetmiyor/],
  [402, failure('paid_plan_required'), /ücretsiz ElevenLabs planında/],
  [403, failure('subscription_required'), /planında kullanılamıyor/],
  [404, failure('voice_not_found'), /artık yok/],
  [422, { detail: [{ msg: 'bad' }] }, /422/]
])('explains a %i reply at once', async (status, body, text) => {
  replies = [{ status, body }]
  await expect(say()).rejects.toThrow(text)
  expect(seen).toHaveLength(1)
})

it('gives up on a service that stays busy, and at once when stopped', async () => {
  replies = [{ status: 429, body: failure('concurrent_limit_exceeded') }]
  await expect(say()).rejects.toThrow(/çok yoğun/)
  expect(seen).toHaveLength(5)
  await expect(say(AbortSignal.abort())).rejects.toThrow('İptal edildi')
})

it('levels speech without clipping it', () => {
  const tone = (size: number): Float32Array => Float32Array.from({ length: 44100 }, (_, i) => (i < 22050 ? size * Math.sin(i / 20) : 0))
  const loud = (s: Float32Array): number => Math.sqrt(s.subarray(0, 22050).reduce((n, v) => n + v * v, 0) / 22050)
  expect(loud(level(tone(0.05)))).toBeCloseTo(0.079, 2)
  expect(loud(level(tone(0.5)))).toBeCloseTo(0.079, 2)
  const spiky = tone(0.05)
  spiky[1000] = 0.9
  expect(Math.max(...level(spiky))).toBeLessThanOrEqual(0.9)
  expect(level(new Float32Array(2000))).toEqual(new Float32Array(2000))
})
