import { access, constants } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { dataDir } from '../paths'
import { run } from '../proc'
import { type Answer, type Ask, ClaudeError, type ModelId, type Provider } from './types'

/**
 * Talks to Claude through the Claude Code program installed on this Mac. The
 * program is used exactly as Anthropic publishes it and signs the user in
 * itself, so this app never sees or stores a Claude account credential.
 */
let found: string | null = null

export async function findClaude(): Promise<string | null> {
  if (found && (await runnable(found))) return found
  const home = homedir()
  const places = [
    process.env.REMAKEVIDEO_CLAUDE ?? '',
    join(home, '.local/bin/claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
    join(home, '.claude/local/claude'),
    join(home, '.npm-global/bin/claude'),
    join(home, '.volta/bin/claude'),
    join(home, '.bun/bin/claude')
  ]
  for (const p of places) if (p && (await runnable(p))) return (found = p)
  // Apps opened from Finder do not get the terminal's PATH, so ask the login shell.
  const shell = process.env.SHELL ?? '/bin/zsh'
  const r = await run(shell, ['-lic', 'command -v claude'], { idleMs: 8000 }).catch(() => null)
  const path = r?.stdout.trim().split('\n').pop() ?? ''
  if (path.startsWith('/') && (await runnable(path))) return (found = path)
  return null
}

const runnable = (p: string): Promise<boolean> =>
  access(p, constants.X_OK).then(
    () => true,
    () => false
  )

/** npm installs start with `#!/usr/bin/env node`, which needs node on PATH. */
export const cliEnv = (cli: string): NodeJS.ProcessEnv => ({
  ...process.env,
  PATH: [dirname(cli), '/opt/homebrew/bin', '/usr/local/bin', process.env.PATH ?? '/usr/bin:/bin'].join(delimiter)
})

interface StreamLine {
  type: string
  subtype?: string
  is_error?: boolean
  result?: string
  stop_reason?: string
  total_cost_usd?: number
  usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }
  event?: { type: string; delta?: { type: string; text?: string } }
}

export function explain(message: string): ClaudeError {
  const m = message.trim()
  if (/not logged in|\/login|login expired|login reached|authentication|invalid api key|oauth token/i.test(m)) return new ClaudeError('auth', 'Claude oturumu açık değil ya da süresi dolmuş. Ayarlardan yeniden bağlan.')
  if (/credit balance/i.test(m)) return new ClaudeError('credit', 'Claude hesabında kredi kalmamış.')
  if (/limit/i.test(m) && /(hit|reached|usage|rate)/i.test(m)) return new ClaudeError('limit', `Claude kullanım sınırına ulaşıldı. Sınır yenilenince “Devam et” ile kaldığı yerden sürer. (${m.slice(0, 160)})`)
  if (/overloaded|529|503|timed? ?out|connection|network|ECONN|fetch failed|no response/i.test(m)) return new ClaudeError('busy', `Claude’a şu anda ulaşılamıyor: ${m.slice(0, 200)}`)
  if (/unknown option/i.test(m)) return new ClaudeError('outdated', 'Claude Code sürümü eski. Terminalde “claude update” çalıştırıp tekrar dene.')
  return new ClaudeError('other', m.slice(0, 400) || 'Claude yanıt vermeden kapandı.')
}

export const cliProvider = (model: ModelId): Provider => ({
  async ask(o: Ask): Promise<Answer> {
    const cli = await findClaude()
    if (!cli) throw new ClaudeError('missing', 'Claude Code bu Mac’te bulunamadı. Ayarlardan bağlan.')
    const content = o.content.map((p) => (p.type === 'text' ? p : { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.jpeg.toString('base64') } }))
    const args = [
      '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--model', model, '--effort', o.effort,
      // A plain question and answer: no tools, no project files, no saved session.
      '--tools', '', '--system-prompt', o.system, '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence'
    ]
    if (model === 'opus' || model === 'fable') args.push('--fallback-model', 'sonnet')
    let chars = 0
    let final: StreamLine | null = null
    const r = await run(cli, args, {
      cwd: dataDir('claude'),
      env: { ...cliEnv(cli), CLAUDE_CODE_MAX_OUTPUT_TOKENS: '64000' },
      input: JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n',
      signal: o.signal,
      idleMs: 12 * 60_000,
      discard: true,
      onLine: (line) => {
        let m: StreamLine
        try {
          m = JSON.parse(line) as StreamLine
        } catch {
          return
        }
        if (m.type === 'result') final = m
        else if (m.type === 'stream_event' && m.event?.delta?.type === 'text_delta') o.onText?.((chars += m.event.delta.text?.length ?? 0))
      }
    })
    const result = final as StreamLine | null
    if (!result) throw explain(r.stderr || `Claude yanıt vermeden kapandı (kod ${r.code}).`)
    if (result.stop_reason === 'refusal') throw new ClaudeError('refused', 'Claude bu içeriği işlemeyi reddetti.')
    if (result.is_error || !result.result) throw explain(result.result || result.subtype || '')
    const u = result.usage ?? {}
    return {
      text: result.result,
      usage: { input: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), output: u.output_tokens ?? 0, usd: result.total_cost_usd ?? 0 }
    }
  }
})
