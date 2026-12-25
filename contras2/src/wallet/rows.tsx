import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertIcon, CheckIcon, CopyIcon, EyeIcon, EyeOffIcon } from '../ui/icons'

export type Copy = (label: string, value: string) => Promise<boolean>

export function Rows({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="c2-rows">
      {title && <h2>{title}</h2>}
      {children}
    </section>
  )
}

export function Row({ label, children, icon }: { label: string; children: ReactNode; icon?: ReactNode }) {
  return (
    <div className="c2-row">
      <span className="c2-row-label">{label}</span>
      <span className="c2-row-value">{children}</span>
      {icon && <span className="c2-row-icon">{icon}</span>}
    </div>
  )
}

/** Toda la fila copia. */
export function CopyRow({ label, value, onCopy, isCode, isMasked }: { label: string; value?: string | null; onCopy: Copy; isCode?: boolean; isMasked?: boolean }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  if (!value?.trim()) return null
  if (isMasked) return <Row label={label}>••••••••</Row>
  return (
    <button
      type="button"
      className="c2-row"
      aria-label={`Copiar ${label.toLowerCase()}`}
      onClick={async () => {
        if (!(await onCopy(label, value))) return
        setCopied(true)
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setCopied(false), 1500)
      }}
    >
      <span className="c2-row-label">{label}</span>
      <span className={`c2-row-value${isCode ? ' is-code' : ''}`}>{breakAfterAt(value)}</span>
      <span className={`c2-row-icon${copied ? ' is-done' : ''}`}>{copied ? <CheckIcon /> : <CopyIcon />}</span>
    </button>
  )
}

/** Un correo que no cabe se parte por la arroba, no por la mitad de una palabra. */
export function breakAfterAt(value: string): ReactNode {
  const at = value.indexOf('@')
  if (at < 1) return value
  return (
    <>
      {value.slice(0, at + 1)}
      <wbr />
      {value.slice(at + 1)}
    </>
  )
}

export function Warning({ children, actions }: { children: ReactNode; actions?: { label: string; onSelect: () => void }[] }) {
  return (
    <div className="c2-warning">
      <AlertIcon />
      <p>{children}</p>
      {actions && actions.length > 0 && (
        <div>
          {actions.map((action) => (
            <button key={action.label} type="button" onClick={action.onSelect}>
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** El botón grande que destapa lo secreto. Destapado, se vacía mientras queda tiempo. */
export function RevealButton({ label, isRevealed, seconds, onToggle }: { label: string; isRevealed: boolean; seconds: number; onToggle: () => void }) {
  return (
    <button type="button" className="c2-main" onClick={onToggle}>
      {isRevealed && <span className="c2-main-time" style={{ animationDuration: `${seconds}s` }} aria-hidden="true" />}
      {isRevealed ? <EyeOffIcon /> : <EyeIcon />}
      {isRevealed ? 'Ocultar' : label}
    </button>
  )
}

export function RoundButton({ label, onClick, children, isDisabled }: { label: string; onClick: () => void; children: ReactNode; isDisabled?: boolean }) {
  return (
    <button type="button" className="c2-round" onClick={onClick} disabled={isDisabled} aria-label={label} title={label}>
      {children}
    </button>
  )
}
