import Anthropic from '@anthropic-ai/sdk'
import { CancelledError } from '../proc'
import { type Answer, type Ask, ClaudeError, type ModelId, type Provider } from './types'

/** Model names and list prices in dollars per million tokens. */
const MODELS: Record<ModelId, { id: string; input: number; output: number }> = {
  opus: { id: 'claude-opus-5-6', input: 4, output: 20 },
  sonnet: { id: 'claude-sonnet-5-6', input: 2, output: 10 },
  haiku: { id: 'claude-haiku-5-5', input: 0.1, output: 0.5 },
  fable: { id: 'claude-fable-5-2', input: 8, output: 40 }
}

export function translate(e: unknown): Error {
  if (e instanceof Anthropic.APIUserAbortError) return new CancelledError()
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new ClaudeError('auth', 'API anahtarı geçersiz ya da yetkisiz. Ayarlardan kontrol et.')
  if (e instanceof Anthropic.RateLimitError) return new ClaudeError('limit', 'API hız sınırına ulaşıldı. Biraz bekleyip “Devam et” ile kaldığı yerden sürdür.')
  if (e instanceof Anthropic.APIConnectionError) return new ClaudeError('busy', 'Claude’a bağlanılamadı. İnternet bağlantını kontrol et.')
  if (e instanceof Anthropic.APIError) {
    if (/credit balance/i.test(e.message)) return new ClaudeError('credit', 'API hesabında kredi kalmamış. platform.claude.com üzerinden kredi ekleyebilirsin.')
    return new ClaudeError((e.status ?? 0) >= 500 ? 'busy' : 'other', `Claude API hatası: ${e.message.slice(0, 300)}`)
  }
  return e as Error
}

export const apiClient = (apiKey: string): Anthropic => new Anthropic({ apiKey, baseURL: process.env.REMAKEVIDEO_API_URL || undefined, maxRetries: 4 })

export const apiProvider = (apiKey: string, model: ModelId): Provider => {
  const client = apiClient(apiKey)
  const { id, input: inPrice, output: outPrice } = MODELS[model]
  return {
    async ask(o: Ask): Promise<Answer> {
      try {
        const stream = client.beta.messages.stream(
          {
            model: id,
            max_tokens: 64_000,
            // When a safety classifier declines, the API retries on another model by itself.
            // Haiku has no server-side fallback.
            ...(model === 'haiku' ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
            output_config: { effort: o.effort },
            system: [{ type: 'text', text: o.system, cache_control: { type: 'ephemeral' } }],
            messages: [
              {
                role: 'user',
                content: o.content.map((p) =>
                  p.type === 'text' ? { type: 'text' as const, text: p.text } : { type: 'image' as const, source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: p.jpeg.toString('base64') } }
                )
              }
            ]
          },
          { signal: o.signal }
        )
        let chars = 0
        stream.on('text', (delta) => o.onText?.((chars += delta.length)))
        const message = await stream.finalMessage()
        if (message.stop_reason === 'refusal') throw new ClaudeError('refused', 'Claude bu içeriği işlemeyi reddetti.')
        const text = message.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
        const u = message.usage
        const fresh = u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1
        return {
          text,
          usage: { input: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), output: u.output_tokens, usd: (fresh * inPrice + u.output_tokens * outPrice) / 1e6 }
        }
      } catch (e) {
        throw translate(e)
      }
    }
  }
}
