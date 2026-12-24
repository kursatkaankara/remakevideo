import { type ReactNode, useState } from 'react'
import { api, attempt, message, refreshClaude, saveSettings, set, useApp } from './store'
import { Button, Choice, Icon } from './ui'

/** Connecting Claude: through the user's own Claude Code sign-in, or an API key. */
export function Connect(): ReactNode {
  const claude = useApp((s) => s.claude)
  const provider = useApp((s) => s.settings.provider)
  const [way, setWay] = useState<'account' | 'key'>(provider ?? 'account')
  const [reply, setReply] = useState<{ ok: boolean; text: string } | null>(null)
  const [testing, setTesting] = useState(false)
  if (!claude) return <p className="muted">Claude bağlantısı denetleniyor…</p>

  const test = async (): Promise<void> => {
    setTesting(true)
    setReply(null)
    try {
      setReply({ ok: true, text: await api.testClaude() })
    } catch (e) {
      setReply({ ok: false, text: message(e) })
    }
    setTesting(false)
  }

  return (
    <div className="connect">
      <Choice
        label="Bağlantı yolu"
        value={way}
        options={[
          { id: 'account', name: 'Claude hesabım' },
          { id: 'key', name: 'API anahtarı' }
        ]}
        onChange={setWay}
      />
      {way === 'account' ? <Account /> : <Key />}
      {claude.ready && provider === way && (
        <div className="row">
          <Button busy={testing} onClick={() => void test()}>
            Bağlantıyı dene
          </Button>
          {reply && (
            <p className={reply.ok ? 'good' : 'bad'} role="status">
              {reply.ok ? `Claude: “${reply.text}”` : reply.text}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function Step({ done, title, children }: { done: boolean; title: string; children?: ReactNode }): ReactNode {
  return (
    <li className={done ? 'done' : ''}>
      <span className="mark">{done && <Icon name="check" size={15} />}</span>
      <div>
        <h3>{title}</h3>
        {children}
      </div>
    </li>
  )
}

function Account(): ReactNode {
  const claude = useApp((s) => s.claude)!
  const provider = useApp((s) => s.settings.provider)
  const [busy, setBusy] = useState<'install' | 'signin' | 'terminal' | null>(null)
  const using = provider === 'account' && claude.signedIn

  const install = async (): Promise<void> => {
    setBusy('install')
    const status = await attempt(() => api.installClaude())
    if (status) set({ claude: status })
    setBusy(null)
  }
  const signIn = async (kind: 'claudeai' | 'console'): Promise<void> => {
    setBusy('signin')
    const status = await attempt(() => api.signIn(kind))
    if (status) set({ claude: status, settings: await api.settings() })
    setBusy((b) => (b === 'signin' ? null : b))
  }
  const terminal = async (): Promise<void> => {
    await api.cancelSignIn()
    await attempt(() => api.signInTerminal())
    set({ settings: await api.settings(), error: null })
    setBusy('terminal')
  }
  const cancel = async (): Promise<void> => {
    await api.cancelSignIn()
    set({ error: null })
    setBusy(null)
  }

  return (
    <>
      <ol className="steps">
        <Step done={!!claude.program} title={claude.program ? `Claude Code kurulu${claude.version ? ` (${claude.version})` : ''}` : 'Claude Code’u kur'}>
          {!claude.program && (
            <>
              <p>RemakeVideo, Claude’a Anthropic’in kendi programı Claude Code üzerinden bağlanır. Bu Mac’te henüz kurulu değil.</p>
              <Button kind="main" busy={busy === 'install'} onClick={() => void install()}>
                {busy === 'install' ? 'Kuruluyor…' : 'Claude Code’u kur'}
              </Button>
            </>
          )}
        </Step>
        <Step done={using} title={using ? `Giriş yapıldı${claude.account ? `: ${claude.account}` : ''}` : 'Claude hesabınla giriş yap'}>
          {claude.program && busy === 'signin' && (
            <>
              <p>Tarayıcında açılan sayfada izin ver, sonra buraya dön.</p>
              <div className="row">
                <Button onClick={() => void cancel()}>Vazgeç</Button>
                <Button kind="quiet" onClick={() => void terminal()}>
                  Sayfa senden kod istiyorsa Terminal’de tamamla
                </Button>
              </div>
            </>
          )}
          {claude.program && busy === 'terminal' && (
            <>
              <p>Terminal penceresindeki adımları tamamla.</p>
              <Button kind="main" onClick={() => void refreshClaude().then(() => setBusy(null))}>
                Tamamladım
              </Button>
            </>
          )}
          {claude.program && !busy && !using && claude.signedIn && (
            <>
              <p>Claude Code’da zaten bir hesap açık{claude.account ? `: ${claude.account}` : ''}.</p>
              <div className="row">
                <Button kind="main" onClick={() => void saveSettings({ provider: 'account' }).then(refreshClaude)}>
                  Bu hesabı kullan
                </Button>
                <Button kind="quiet" onClick={() => void signIn('claudeai')}>
                  Başka hesapla gir
                </Button>
              </div>
            </>
          )}
          {claude.program && !busy && !claude.signedIn && (
            <div className="row">
              <Button kind="main" onClick={() => void signIn('claudeai')}>
                Tarayıcıda giriş yap
              </Button>
              <Button kind="quiet" onClick={() => void signIn('console')}>
                Console hesabım var
              </Button>
            </div>
          )}
        </Step>
      </ol>
      <p className="muted">Bir kez giriş yapman yeterli. Şifren ve oturumun Claude Code’da kalır, RemakeVideo bunları görmez. Kullanım, Claude planının sınırlarından düşer.</p>
    </>
  )
}

function Key(): ReactNode {
  const claude = useApp((s) => s.claude)!
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async (value: string): Promise<void> => {
    setBusy(true)
    const status = await attempt(() => api.saveKey(value))
    if (status) {
      set({ claude: status, settings: await api.settings() })
      setKey('')
    }
    setBusy(false)
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        void save(key)
      }}
    >
      {claude.hasKey && (
        <div className="row">
          <p>Kayıtlı bir anahtar var.</p>
          <Button kind="quiet" onClick={() => void save('')}>
            Anahtarı sil
          </Button>
        </div>
      )}
      <label className="field">
        <span>{claude.hasKey ? 'Yeni anahtar' : 'API anahtarı'}</span>
        <input type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…" value={key} onChange={(e) => setKey(e.target.value)} />
      </label>
      <div className="row">
        <Button kind="main" type="submit" busy={busy} disabled={!key.trim()}>
          Kaydet
        </Button>
        <Button kind="quiet" onClick={() => void api.openLink('https://platform.claude.com/settings/keys')}>
          Anahtar oluştur
        </Button>
      </div>
      <p className="muted">Anahtar, macOS Anahtar Zinciri ile şifrelenip yalnızca bu Mac’te saklanır. Kullandıkça API hesabından ücretlendirilirsin.</p>
    </form>
  )
}
