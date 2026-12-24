import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type LessonOptions, NEURAL_VOICES } from '@shared/options'
import { api, attempt } from './store'
import { Button, Select } from './ui'

type Voice = Pick<LessonOptions, 'voice' | 'speed' | 'language'>

export function VoicePicker({ options, change }: { options: Voice; change: (c: Partial<Voice>) => void }): ReactNode {
  const [system, setSystem] = useState<{ id: string; name: string }[]>([])
  const [busy, setBusy] = useState(false)
  const player = useRef<HTMLAudioElement | null>(null)
  useEffect(() => void api.systemVoices(options.language).then(setSystem), [options.language])
  useEffect(() => () => player.current?.pause(), [])
  const listen = async (): Promise<void> => {
    setBusy(true)
    player.current?.pause()
    const url = await attempt(() => api.previewVoice({ voice: options.voice, speed: options.speed, language: options.language }))
    setBusy(false)
    if (!url) return
    player.current = new Audio(url)
    await player.current.play()
  }
  return (
    <>
      <div className="row">
        <Select label="Anlatıcı" value={options.voice} onChange={(voice) => change({ voice })}>
          <optgroup label="Yerleşik sesler">
            {NEURAL_VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </optgroup>
          {system.length > 0 && (
            <optgroup label="macOS sesleri">
              {system.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </optgroup>
          )}
        </Select>
        <Button icon="sound" busy={busy} onClick={() => void listen()} title="İlk dinlemede 129 MB ses modeli indirilir">
          Dinle
        </Button>
      </div>
      <label className="slider">
        <span>Konuşma hızı</span>
        <input type="range" min={0.8} max={1.5} step={0.05} value={options.speed} onChange={(e) => change({ speed: Number(e.target.value) })} />
        <b>{options.speed.toLocaleString('tr', { minimumFractionDigits: 2 })}×</b>
      </label>
    </>
  )
}
