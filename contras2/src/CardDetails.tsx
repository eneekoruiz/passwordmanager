import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import { hasExposedPassword, hasWeakPassword } from '../../src/utils/security'
import { formatRelativeTime } from '../../src/utils/time'
import { passwordOf, twoFactorLabel, type WalletAccount } from './account'
import { AlertIcon, CheckIcon, CopyIcon, EyeIcon, EyeOffIcon, GlobeIcon } from './icons'

interface CardDetailsProps {
  account: WalletAccount
  isRevealed: boolean
  secondsLeft: number
  onToggle: () => void
  onCopyPassword: () => void
  onOpenWeb: (() => void) | null
  onCopy: (label: string, value: string) => Promise<boolean>
}

export function CardDetails({ account, isRevealed, secondsLeft, onToggle, onCopyPassword, onOpenWeb, onCopy }: CardDetailsProps) {
  const { platform } = account
  const username = platform.username?.trim()
  const alerts = [
    hasExposedPassword(platform) && 'Esta contraseña ha salido en una filtración. Cámbiala cuanto antes.',
    !hasExposedPassword(platform) && hasWeakPassword(platform) && 'La contraseña es débil. Conviene cambiarla.',
  ].filter(Boolean) as string[]

  const plain = [
    { label: 'Correo', value: account.email },
    { label: 'Usuario', value: username && username !== account.email ? username : null },
    { label: 'Teléfono', value: platform.linkedPhone },
    { label: 'Titular', value: platform.fullName },
    ...(platform.customFields ?? []).filter((field) => !field.protected).map((field) => ({ label: field.key, value: field.value })),
  ].filter((row): row is { label: string; value: string } => Boolean(row.value?.trim()))

  const secret = [
    { label: 'Códigos de emergencia', value: platform.recoveryCodes },
    ...(platform.apiKeys ?? []).map((key) => ({ label: key.nombre || 'Clave API', value: key.valor })),
    ...(platform.customFields ?? []).filter((field) => field.protected).map((field) => ({ label: field.key, value: field.value })),
  ].filter((row): row is { label: string; value: string } => Boolean(row.value?.trim()))

  const twoFactor = twoFactorLabel(platform)
  const lastUsed = platform.lastAccessedAt ? formatRelativeTime(platform.lastAccessedAt) : ''

  return (
    <motion.div
      className="c2-details"
      initial={{ opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0, transition: { delay: 0.08, duration: 0.28, ease: [0.16, 1, 0.3, 1] } }}
      exit={{ opacity: 0, y: 28, transition: { duration: 0.14 } }}
    >
      <div className="c2-actions">
        <button type="button" className="c2-action is-main" onClick={onToggle}>
          {isRevealed ? <EyeOffIcon /> : <EyeIcon />}
          <span>{isRevealed ? `Ocultar (${secondsLeft})` : 'Ver datos'}</span>
        </button>
        <button type="button" className="c2-action" onClick={onCopyPassword} disabled={!passwordOf(platform)}>
          <CopyIcon />
          <span>Copiar clave</span>
        </button>
        <button type="button" className="c2-action" onClick={onOpenWeb ?? undefined} disabled={!onOpenWeb}>
          <GlobeIcon />
          <span>Abrir web</span>
        </button>
      </div>

      {alerts.map((text) => (
        <p key={text} className="c2-alert">
          <AlertIcon />
          {text}
        </p>
      ))}

      {(plain.length > 0 || twoFactor) && (
        <Group>
          {plain.map((row) => (
            <CopyRow key={row.label} {...row} onCopy={onCopy} />
          ))}
          {twoFactor && <Row label="Segundo paso" value={twoFactor} />}
        </Group>
      )}

      {secret.length > 0 && (
        <Group>
          {secret.map((row) =>
            isRevealed ? (
              <CopyRow key={row.label} {...row} onCopy={onCopy} mono />
            ) : (
              <Row key={row.label} label={row.label} value="••••••••" />
            ),
          )}
        </Group>
      )}

      {platform.notes?.trim() && (
        <Group>
          <div className="c2-row is-block">
            <span className="c2-row-label">Notas</span>
            <span className="c2-row-note">{platform.notes}</span>
          </div>
        </Group>
      )}

      {lastUsed && <p className="c2-last">Usada {lastUsed.charAt(0).toLowerCase() + lastUsed.slice(1)}</p>}
    </motion.div>
  )
}

function Group({ children }: { children: ReactNode }) {
  return <div className="c2-group">{children}</div>
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="c2-row">
      <span className="c2-row-label">{label}</span>
      <span className="c2-row-value">{value}</span>
    </div>
  )
}

function CopyRow({ label, value, onCopy, mono }: { label: string; value: string; onCopy: CardDetailsProps['onCopy']; mono?: boolean }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | null>(null)
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current)
  }, [])

  return (
    <button
      type="button"
      className="c2-row is-copy"
      aria-label={`Copiar ${label.toLowerCase()}`}
      onClick={async () => {
        if (!(await onCopy(label, value))) return
        setCopied(true)
        if (timer.current !== null) window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setCopied(false), 1500)
      }}
    >
      <span className="c2-row-label">{label}</span>
      <span className={`c2-row-value${mono ? ' is-mono' : ''}`}>{breakAfterAt(value)}</span>
      <span className={`c2-row-icon${copied ? ' is-done' : ''}`}>{copied ? <CheckIcon /> : <CopyIcon />}</span>
    </button>
  )
}

/** Un correo que no cabe se parte por la arroba, no por la mitad de una palabra. */
function breakAfterAt(value: string): ReactNode {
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
