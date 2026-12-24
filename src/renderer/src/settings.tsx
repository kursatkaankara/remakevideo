import { type ReactNode, useEffect, useState } from 'react'
import type { ModelChoice } from '@shared/api'
import { Connect } from './connect'
import { api, saveSettings, set, useApp } from './store'
import { Button, Select } from './ui'
import { ElevenLabs } from './voice'

const MODELS: { id: ModelChoice; name: string }[] = [
  { id: 'opus', name: 'Opus (önerilen)' },
  { id: 'fable', name: 'Fable (en yetenekli, daha yavaş ve pahalı)' },
  { id: 'sonnet', name: 'Sonnet (daha hızlı ve ucuz)' },
  { id: 'haiku', name: 'Haiku (en hızlı, anlatım zayıflar)' }
]

export function SettingsPage(): ReactNode {
  const settings = useApp((s) => s.settings)
  const update = useApp((s) => s.update)
  const [version, setVersion] = useState('')
  const [checked, setChecked] = useState<'no' | 'busy' | 'yes'>('no')
  useEffect(() => void api.version().then(setVersion), [])
  return (
    <section className="page narrow settings">
      <h1>Ayarlar</h1>
      <h2>Claude</h2>
      <Connect />
      <Select label="Dersi yazan model" value={settings.model} onChange={(v) => void saveSettings({ model: v as ModelChoice })}>
        {MODELS.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </Select>

      <h2>Seslendirme</h2>
      <ElevenLabs />

      <h2>Video kaynağı</h2>
      <p className="muted">YouTube bazen robot olmadığını doğrulamanı ister ya da video oturum gerektirir. O zaman, YouTube’da oturum açtığın tarayıcıyı seç.</p>
      <Select label="Oturumu kullanılacak tarayıcı" value={settings.cookiesFrom} onChange={(v) => void saveSettings({ cookiesFrom: v })}>
        <option value="">Kullanma</option>
        <option value="safari">Safari</option>
        <option value="chrome">Chrome</option>
        <option value="firefox">Firefox</option>
        <option value="edge">Edge</option>
        <option value="brave">Brave</option>
      </Select>
      {settings.cookiesFrom === 'safari' && <p className="muted">Safari için Sistem Ayarları → Gizlilik ve Güvenlik → Tam Disk Erişimi bölümünde RemakeVideo’ya izin vermen gerekir.</p>}

      <h2>Uygulama</h2>
      <div className="row">
        <p>Sürüm {version}</p>
        <Button
          busy={checked === 'busy'}
          onClick={async () => {
            setChecked('busy')
            set({ update: await api.checkUpdate() })
            setChecked('yes')
          }}
        >
          Güncellemeleri denetle
        </Button>
        {checked === 'yes' && !update && <p className="muted">En yeni sürümü kullanıyorsun.</p>}
      </div>
    </section>
  )
}
