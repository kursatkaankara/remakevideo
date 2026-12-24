import { net } from 'electron'
import { setTimeout as sleep } from 'node:timers/promises'
import type { ElevenVoice } from '@shared/api'
import { CancelledError } from '../proc'

/** ElevenLabs text-to-speech, used with the key the user saved in the settings. */
export const ELEVEN_MODEL = 'eleven_v4'

interface ApiVoice {
  voice_id: string
  name?: string
  labels?: { language?: string } | null
}

/** Turns an error reply into something the user can act on. */
export function elevenError(status: number, body: string): Error {
  let detail: { code?: string; status?: string; message?: string } = {}
  try {
    const parsed = (JSON.parse(body) as { detail?: unknown }).detail
    detail = typeof parsed === 'string' ? { message: parsed } : ((parsed as typeof detail) ?? {})
  } catch {
    // Not JSON; the status code has to do.
  }
  const code = `${detail.code ?? ''} ${detail.status ?? ''}`
  if (status === 402 || /quota_exceeded|insufficient_credits/.test(code)) {
    if (/paid_plan_required/.test(code)) return new Error('Bu ses ücretsiz ElevenLabs planında kullanılamıyor. Başka bir anlatıcı seç.')
    return new Error('ElevenLabs kredin yetmiyor. Kredi ekledikten sonra “Devam et” ile sürdürebilir ya da başka bir anlatıcı seçebilirsin.')
  }
  if (/permission/.test(code)) return new Error('ElevenLabs anahtarının izinleri yetersiz. Anahtarda “Text to Speech” ve “Voices” izinlerini aç.')
  if (/subscription_required|feature_not_available|voice_access_denied/.test(code)) return new Error('Bu ses ElevenLabs planında kullanılamıyor. Başka bir anlatıcı seç.')
  if (/voice_not_found|invalid_voice_id/.test(code)) return new Error('Seçtiğin ses ElevenLabs hesabında artık yok. Başka bir anlatıcı seç.')
  if (status === 401) return new Error('ElevenLabs anahtarı geçersiz. Ayarlardan kontrol et.')
  if (status === 429 || status >= 500) return new Error('ElevenLabs şu anda çok yoğun. Biraz bekleyip tekrar dene.')
  return new Error(`ElevenLabs hatası (${status}): ${(detail.message ?? body).slice(0, 300)}`)
}

async function request(key: string, path: string, init: { method?: string; body?: string }, tries: number, signal: AbortSignal): Promise<Buffer> {
  const base = process.env.REMAKEVIDEO_ELEVEN_URL || 'https://api.elevenlabs.io'
  for (let attempt = 1; ; attempt++) {
    let problem: Error
    try {
      const reply = await net.fetch(base + path, {
        ...init,
        headers: { 'xi-api-key': key, ...(init.body ? { 'content-type': 'application/json' } : {}) },
        signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)])
      })
      const data = Buffer.from(await reply.arrayBuffer())
      if (reply.ok) return data
      problem = elevenError(reply.status, data.toString())
      // Only a busy service is worth another try.
      if (reply.status !== 429 && reply.status < 500) attempt = tries
    } catch {
      problem = new Error('ElevenLabs’e bağlanılamadı. İnternet bağlantını kontrol et.')
    }
    if (signal.aborted) throw new CancelledError()
    if (attempt >= tries) throw problem
    await sleep(Number(process.env.REMAKEVIDEO_ELEVEN_WAIT ?? 1000) * 2 ** (attempt - 1), undefined, { signal }).catch(() => {
      throw new CancelledError()
    })
  }
}

/** The voices in the user's account; those native to the lesson's language come first. */
export async function listVoices(key: string, language: string): Promise<ElevenVoice[]> {
  const found: ElevenVoice[] = []
  let token = ''
  do {
    const query = new URLSearchParams({ page_size: '100', ...(token ? { next_page_token: token } : {}) })
    const page = JSON.parse((await request(key, `/v2/voices?${query}`, {}, 2, new AbortController().signal)).toString()) as { voices: ApiVoice[]; has_more: boolean; next_page_token: string | null }
    for (const v of page.voices) found.push({ id: `eleven:${v.voice_id}`, name: v.name?.trim() || v.voice_id, native: v.labels?.language === language })
    token = page.has_more ? (page.next_page_token ?? '') : ''
  } while (token)
  return found.sort((a, b) => Number(b.native) - Number(a.native))
}

/** Speaks one passage and returns it as MP3, the best format every plan may use. */
export async function speak(key: string, voice: string, text: string, language: string, signal: AbortSignal): Promise<Buffer> {
  // The neighbouring sentences are left out on purpose: sent as context, they made short lines come out garbled.
  // The model would take words in square brackets for stage directions.
  const body = JSON.stringify({ text: text.replace(/[[\]]/g, ' '), model_id: ELEVEN_MODEL, language_code: language })
  return request(key, `/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, { method: 'POST', body }, 5, signal)
}
