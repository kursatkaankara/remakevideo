import { app, safeStorage } from 'electron'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Settings } from '@shared/api'
import { DEFAULT_OPTIONS } from '@shared/options'

interface Stored extends Omit<Settings, 'elevenLabs'> {
  /** API key encrypted with a key that macOS keeps in the Keychain. */
  secret: string | null
  /** The ElevenLabs key, encrypted the same way. */
  elevenSecret: string | null
}

const file = (): string => join(app.getPath('userData'), 'settings.json')
const initial = (): Stored => ({ provider: null, model: 'opus', cookiesFrom: '', options: DEFAULT_OPTIONS, secret: null, elevenSecret: null })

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
  const { provider, model, cookiesFrom, options, elevenSecret } = stored()
  return { provider, model, cookiesFrom, options, elevenLabs: elevenSecret !== null }
}

export function saveSettings(change: Partial<Settings>): Settings {
  const { provider, model, cookiesFrom, options } = { ...getSettings(), ...change }
  store({ provider, model, cookiesFrom, options })
  return getSettings()
}

export const hasKey = (): boolean => stored().secret !== null

const open = (secret: string | null): string | null => (secret ? safeStorage.decryptString(Buffer.from(secret, 'base64')) : null)

function seal(key: string | null): string | null {
  if (key && !safeStorage.isEncryptionAvailable()) throw new Error('macOS Anahtar Zinciri kullanılamıyor, anahtar güvenle saklanamadı.')
  return key ? safeStorage.encryptString(key).toString('base64') : null
}

export const getKey = (): string | null => open(stored().secret)
export const saveKey = (key: string | null): void => store({ secret: seal(key) })

export const getElevenKey = (): string | null => open(stored().elevenSecret)
export const storeElevenKey = (key: string | null): void => store({ elevenSecret: seal(key) })
