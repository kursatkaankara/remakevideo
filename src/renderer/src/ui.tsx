import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef, useState } from 'react'
import { rich } from '@shared/rich'

const ICONS = {
  plus: 'M12 5v14M5 12h14',
  cards: 'M8 4h11v13M5 8h11v12H5z',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M8 5v14M16 5v14',
  back: 'M4 5v5h5M4.6 10A8 8 0 1 1 4 14',
  forward: 'M20 5v5h-5M19.4 10A8 8 0 1 0 20 14',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  captions: 'M4 6h16v12H4zM7.5 13h4M14 13h2.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  cross: 'M6 6l12 12M18 6L6 18',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  sound: 'M4 10v4h4l5 4V6l-5 4zM16.5 9a4 4 0 0 1 0 6',
  pen: 'M5 19l1-4L16.5 4.5l3 3L9 18z',
  question: 'M9 9a3 3 0 1 1 4 2.8c-.7.3-1 .8-1 1.7M12 17h.01'
} as const
export type IconName = keyof typeof ICONS
const FILLED: IconName[] = ['play']

export const Icon = ({ name, size = 18 }: { name: IconName; size?: number }): ReactNode => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill={FILLED.includes(name) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={name === 'more' ? 3.4 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
)

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  kind?: 'main' | 'plain' | 'quiet'
  icon?: IconName
  busy?: boolean
}
export function Button({ kind = 'plain', icon, busy, children, className = '', disabled, ...rest }: ButtonProps): ReactNode {
  return (
    <button type="button" className={`button ${kind} ${className}`} disabled={disabled || busy} {...rest}>
      {busy ? <span className="spin" /> : icon && <Icon name={icon} />}
      {children}
    </button>
  )
}

/** Shows text that may hold **bold**, `code` and $formulas$. */
export const Rich = ({ text, as: Tag = 'span', className }: { text: string; as?: 'span' | 'p' | 'div' | 'h2' | 'h3'; className?: string }): ReactNode => (
  <Tag className={className} dangerouslySetInnerHTML={{ __html: rich(text) }} />
)

export function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }): ReactNode {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map((o) => (
          <label key={o.id} className={o.id === value ? 'on' : ''}>
            <input type="radio" name={label} checked={o.id === value} onChange={() => onChange(o.id)} />
            {o.name}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export const Select = ({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }): ReactNode => (
  <label className="field">
    <span>{label}</span>
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {children}
    </select>
  </label>
)

export const Toggle = ({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }): ReactNode => (
  <label className="toggle">
    <input type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.target.checked)} />
    <span>
      {label}
      {hint && <small>{hint}</small>}
    </span>
  </label>
)

export const Bar = ({ value }: { value: number | null }): ReactNode => (
  <div className={`bar ${value === null ? 'unknown' : ''}`} role="progressbar" aria-valuenow={value === null ? undefined : Math.round(value * 100)}>
    <i style={{ width: `${(value ?? 0.3) * 100}%` }} />
  </div>
)

/** A small panel that opens under its button and closes on an outside click or Escape. */
export function Popover({ label, icon, children, wide }: { label: string; icon?: IconName; wide?: boolean; children: (close: () => void) => ReactNode }): ReactNode {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent): void => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    addEventListener('pointerdown', away)
    addEventListener('keydown', esc)
    return () => {
      removeEventListener('pointerdown', away)
      removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div className="popover" ref={box}>
      <Button icon={icon} aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
      </Button>
      {open && <div className={`panel ${wide ? 'wide' : ''}`}>{children(() => setOpen(false))}</div>}
    </div>
  )
}
