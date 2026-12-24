import { shell } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ClaudeStatus } from '@shared/api'
import { dataDir } from '../paths'
import { run } from '../proc'
import { getKey, getSettings, hasKey, saveKey, saveSettings } from '../settings'
import { apiClient, apiProvider, translate } from './api'
import { cliEnv, cliProvider, explain, findClaude } from './cli'
import { ClaudeError, type Provider } from './types'

export async function claudeStatus(): Promise<ClaudeStatus> {
  const { provider } = getSettings()
  const program = await findClaude()
  let version: string | null = null
  let signedIn = false
  let account: string | null = null
  if (program) {
    const options = { env: cliEnv(program), cwd: dataDir('claude'), idleMs: 20_000 }
    const [v, s] = await Promise.all([run(program, ['--version'], options), run(program, ['auth', 'status'], options)])
    version = /[\d.]+/.exec(v.stdout)?.[0] ?? null
    try {
      const info = JSON.parse(s.stdout) as { loggedIn?: boolean; email?: string; subscriptionType?: string }
      signedIn = info.loggedIn === true
      account = [info.email, info.subscriptionType].filter(Boolean).join(' · ') || null
    } catch {
      signedIn = false
    }
  }
  return { program, version, signedIn, account, hasKey: hasKey(), ready: provider === 'key' ? hasKey() : provider === 'account' && signedIn }
}

/** Runs Anthropic's own installer, exactly as their documentation gives it. */
export async function installClaude(): Promise<ClaudeStatus> {
  const r = await run('/bin/bash', ['-c', 'set -o pipefail; curl -fsSL https://claude.ai/install.sh | bash'], { idleMs: 5 * 60_000 })
  if (r.code !== 0 || !(await findClaude())) throw new Error(`Claude Code kurulamadı. ${(r.stderr || r.stdout).trim().split('\n').slice(-2).join(' ')}`)
  return claudeStatus()
}

let signingIn: AbortController | null = null

/** Claude Code opens the browser and finishes the sign-in itself; this only waits for it. */
export async function signIn(kind: 'claudeai' | 'console'): Promise<ClaudeStatus> {
  const program = await findClaude()
  if (!program) throw new ClaudeError('missing', 'Önce Claude Code kurulmalı.')
  signingIn?.abort()
  signingIn = new AbortController()
  const r = await run(program, ['auth', 'login', `--${kind}`], { env: cliEnv(program), cwd: dataDir('claude'), signal: signingIn.signal })
  if (r.code !== 0) throw explain(r.stderr || r.stdout)
  saveSettings({ provider: 'account' })
  return claudeStatus()
}

export const cancelSignIn = (): void => signingIn?.abort()

/** For when the browser cannot return to the app: the same command in a Terminal window. */
export async function signInTerminal(): Promise<void> {
  const program = await findClaude()
  if (!program) throw new ClaudeError('missing', 'Önce Claude Code kurulmalı.')
  const script = join(dataDir('claude'), 'giris.command')
  await writeFile(script, `#!/bin/bash\nclear\n'${program.replace(/'/g, `'\\''`)}' auth login\necho\necho "Bitti. Bu pencereyi kapatıp RemakeVideo'ya dönebilirsin."\n`, { mode: 0o755 })
  saveSettings({ provider: 'account' })
  const problem = await shell.openPath(script)
  if (problem) throw new Error(problem)
}

export async function useKey(key: string): Promise<ClaudeStatus> {
  const clean = key.trim()
  if (!clean) {
    saveKey(null)
    if (getSettings().provider === 'key') saveSettings({ provider: null })
    return claudeStatus()
  }
  try {
    await apiClient(clean).models.list({ limit: 1 })
  } catch (e) {
    throw translate(e)
  }
  saveKey(clean)
  saveSettings({ provider: 'key' })
  return claudeStatus()
}

export function currentProvider(): Provider {
  const { provider, model } = getSettings()
  if (provider === 'account') return cliProvider(model)
  const key = provider === 'key' ? getKey() : null
  if (!key) throw new ClaudeError('auth', 'Önce Claude hesabını bağla.')
  return apiProvider(key, model)
}

/** One tiny real request: the only proof that the connection works. */
export async function testClaude(): Promise<string> {
  const { text } = await currentProvider().ask({
    system: 'Answer with one short, friendly sentence in Turkish.',
    content: [{ type: 'text', text: 'Bağlantıyı deniyorum. Hazır mısın?' }],
    effort: 'low',
    signal: AbortSignal.timeout(90_000)
  })
  return text.trim()
}
