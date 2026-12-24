import { app, safeStorage } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Settings } from '@shared/api'
import { DEFAULT_OPTIONS } from '@shared/options'

interface Stored extends Settings {
  /** API key encrypted with a key that macOS keeps in the Keychain. */
  secret: string | null
}

const file = (): string => join(app.getPath('userData'), 'settings.json')
const initial = (): Stored => ({ provider: null, model: 'opus', cookiesFrom: '', options: DEFAULT_OPTIONS, secret: null })

let cache: Stored | null = null

function stored(): Stored {
  if (cache) return cache
  const base = initial()
  try {
    const saved = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Stored>
    cache = { ...base, ...saved, options: { ...base.options, ...saved.options } }
  } catch {
    cache = base
  }
  return cache
}

function store(change: Partial<Stored>): void {
  cache = { ...stored(), ...change }
  const partial = `${file()}.tmp`
  writeFileSync(partial, JSON.stringify(cache, null, 1), { mode: 0o600 })
  renameSync(partial, file())
}

export function getSettings(): Settings {
  const { provider, model, cookiesFrom, options } = stored()
  return { provider, model, cookiesFrom, options }
}

export function saveSettings(change: Partial<Settings>): Settings {
  const { provider, model, cookiesFrom, options } = { ...getSettings(), ...change }
  store({ provider, model, cookiesFrom, options })
  return getSettings()
}

export const hasKey = (): boolean => stored().secret !== null

export function getKey(): string | null {
  const { secret } = stored()
  return secret ? safeStorage.decryptString(Buffer.from(secret, 'base64')) : null
}

export function saveKey(key: string | null): void {
  if (key && !safeStorage.isEncryptionAvailable()) throw new Error('macOS Anahtar Zinciri kullanılamıyor, anahtar güvenle saklanamadı.')
  store({ secret: key ? safeStorage.encryptString(key).toString('base64') : null })
}
