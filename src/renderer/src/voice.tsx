import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { ElevenVoice } from '@shared/api'
import { type LessonOptions, languageOf, NEURAL_VOICES } from '@shared/options'
import { api, attempt, message, saveSettings, set, useApp } from './store'
import { Button, Select } from './ui'

type Voice = Pick<LessonOptions, 'voice' | 'speed' | 'language'>

export function VoicePicker({ options, change }: { options: Voice; change: (c: Partial<Voice>) => void }): ReactNode {
  const [system, setSystem] = useState<{ id: string; name: string }[]>([])
  const [eleven, setEleven] = useState<{ voices: ElevenVoice[]; problem: string | null } | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const player = useRef<HTMLAudioElement | null>(null)
  useEffect(() => void api.systemVoices(options.language).then(setSystem), [options.language])
  useEffect(() => {
    let current = true
    api.elevenVoices(options.language).then(
      (voices) => current && setEleven({ voices, problem: null }),
      (e) => current && setEleven({ voices: [], problem: message(e) })
    )
    return () => void (current = false)
  }, [options.language])
  useEffect(() => () => player.current?.pause(), [])
  const online = options.voice.startsWith('eleven:')
  const listen = async (): Promise<void> => {
    setBusy(true)
    player.current?.pause()
    setFailure(null)
    const preview = (): Promise<string> => api.previewVoice({ voice: options.voice, speed: options.speed, language: options.language })
    const url = online ? await preview().catch((e) => void setFailure(message(e))) : await attempt(preview)
    setBusy(false)
    if (!url) return
    player.current = new Audio(url)
    await player.current.play()
  }
  const group = (label: string, voices: { id: string; name: string }[] = []): ReactNode =>
    voices.length > 0 && (
      <optgroup label={label}>
        {voices.map((v) => (
          <option key={v.id} value={v.id}>
            {v.name}
          </option>
        ))}
      </optgroup>
    )
  const missing = online && !eleven?.voices.some((v) => v.id === options.voice)
  return (
    <>
      <div className="row">
        <Select label="Anlatıcı" value={options.voice} onChange={(voice) => (setFailure(null), change({ voice }))}>
          {missing && <option value={options.voice}>{eleven ? 'ElevenLabs sesi (listede yok)' : 'ElevenLabs sesi'}</option>}
          {group(`ElevenLabs, ${languageOf(options.language).name}`, eleven?.voices.filter((v) => v.native))}
          {group('ElevenLabs, diğer sesler', eleven?.voices.filter((v) => !v.native))}
          {group('Yerleşik sesler', NEURAL_VOICES)}
          {group('macOS sesleri', system)}
        </Select>
        <Button icon="sound" busy={busy} onClick={() => void listen()} title={online ? 'İlk dinleme ElevenLabs kredisi harcar' : 'İlk dinlemede 129 MB ses modeli indirilir'}>
          Dinle
        </Button>
      </div>
      {(failure ?? eleven?.problem) && (
        <p className="bad" role="alert">
          {failure ?? eleven?.problem}
        </p>
      )}
      <label className="slider">
        <span>Konuşma hızı</span>
        <input type="range" min={0.8} max={1.5} step={0.05} value={options.speed} onChange={(e) => change({ speed: Number(e.target.value) })} />
        <b>{options.speed.toLocaleString('tr', { minimumFractionDigits: 2 })}×</b>
      </label>
    </>
  )
}

/** Connecting ElevenLabs, and choosing the narrator new lessons start with. */
export function ElevenLabs(): ReactNode {
  const { options, elevenLabs: saved } = useApp((s) => s.settings)
  const [round, setRound] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async (value: string): Promise<void> => {
    setBusy(true)
    setProblem(null)
    try {
      set({ settings: await api.saveElevenKey(value) })
      setKey('')
      setRound((n) => n + 1)
    } catch (e) {
      setProblem(message(e))
    }
    setBusy(false)
  }
  return (
    <>
      <form
        className="stack connect"
        onSubmit={(e) => {
          e.preventDefault()
          void save(key.trim())
        }}
      >
        {saved && (
          <div className="row">
            <p>ElevenLabs bağlı.</p>
            <Button kind="quiet" onClick={() => void save('')}>
              Anahtarı sil
            </Button>
          </div>
        )}
        <label className="field">
          <span>{saved ? 'Yeni ElevenLabs anahtarı' : 'ElevenLabs API anahtarı'}</span>
          <input type="password" autoComplete="off" spellCheck={false} placeholder="sk_…" value={key} onChange={(e) => setKey(e.target.value)} />
        </label>
        <div className="row">
          <Button kind="main" type="submit" busy={busy} disabled={!key.trim()}>
            Kaydet
          </Button>
          <Button kind="quiet" onClick={() => void api.openLink('https://elevenlabs.io/app/settings/api-keys')}>
            Anahtar oluştur
          </Button>
          <Button kind="quiet" onClick={() => void api.openLink('https://elevenlabs.io/app/voice-library')}>
            Ses ekle
          </Button>
        </div>
        {problem && (
          <p className="bad" role="alert">
            {problem}
          </p>
        )}
        <p className="muted">Anahtarda “Text to Speech” ve “Voices” izinleri açık olmalı. macOS Anahtar Zinciri ile şifrelenip yalnızca bu Mac’te saklanır. Anlatım metni ElevenLabs’e gönderilir ve karakter başına kredi harcar.</p>
      </form>
      {saved && (
        <>
          <h3>Yeni derslerin anlatıcısı</h3>
          <VoicePicker key={round} options={options} change={(c) => void saveSettings({ options: { ...options, ...c } })} />
        </>
      )}
    </>
  )
}
