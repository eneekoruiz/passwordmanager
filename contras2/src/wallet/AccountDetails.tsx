import { useState } from 'react'
import { getPlatformUrl, openExternalUrl } from '../../../src/utils/platformUtils'
import { formatRelativeTime } from '../../../src/utils/time'
import { twoFactorLabel, passwordOf, type WalletAccount } from '../../../src/core/account'
import { dayText } from '../../../src/core/local'
import { problemText, type Review } from '../../../src/core/review'
import { CopyIcon, OpenIcon, ShareIcon } from '../ui/icons'
import { FileRows } from './Files'
import { CopyRow, RevealButton, RoundButton, Row, Rows, Warning, type Copy } from './rows'

interface AccountDetailsProps {
  account: WalletAccount
  review: Review
  isRevealed: boolean
  seconds: number
  onToggle: () => void
  onCopy: Copy
  onCopyPassword: () => Promise<boolean>
  onEdit: () => void
  onShare: () => void
  /** Cambia algo suelto de la cuenta, sin pasar por el formulario. */
  onChange: (changes: Partial<WalletAccount['platform']>, message: string) => void
}

export function AccountDetails({ account, review, isRevealed, seconds, onToggle, onCopy, onCopyPassword, onEdit, onShare, onChange }: AccountDetailsProps) {
  const { platform, email } = account
  const username = platform.username?.trim()
  const hasPassword = Boolean(passwordOf(platform))
  const url = getPlatformUrl(account.name)
  const problems = review.problems.get(account.id) ?? []
  const isUnchecked = review.unchecked.has(account.id)
  const [isTrying, setIsTrying] = useState(false)

  const custom = platform.customFields ?? []
  const pins = [...(platform.twoFactorAuths ?? []), ...(platform.twoFactorAuth && typeof platform.twoFactorAuth === 'object' ? [platform.twoFactorAuth] : [])].filter(
    (item, index, all) => item?.type === 'PIN' && item.pin && all.findIndex((other) => other?.id === item.id) === index,
  )
  const secrets = [
    ...pins.map((item) => ({ label: 'PIN', value: item.pin })),
    { label: 'Códigos de emergencia', value: platform.recoveryCodes },
    ...(platform.apiKeys ?? []).map((key) => ({ label: key.nombre || 'Clave API', value: key.valor })),
    ...custom.filter((field) => field.protected).map((field) => ({ label: field.key, value: field.value })),
  ].filter((row) => row.value?.trim())

  const ignore = () =>
    onChange(
      problems[0] === 'exposed' ? { ignoreExposedPasswordWarning: true } : { ignoreWeakPasswordWarning: true },
      'No volveré a avisarte de esta contraseña.',
    )

  const tryIt = async () => {
    if (!(await onCopyPassword())) return
    openExternalUrl(account.name)
    setIsTrying(true)
  }

  const dates = [
    platform.createdAt && `Guardada el ${dayText(new Date(platform.createdAt))}`,
    platform.lastAccessedAt && `usada ${formatRelativeTime(platform.lastAccessedAt)}`,
    !isUnchecked && hasPassword && platform.checkedAt && `comprobada el ${dayText(new Date(platform.checkedAt))}`,
  ].filter(Boolean)

  return (
    <>
      <div className="c2-actions">
        <RevealButton label="Ver datos" isRevealed={isRevealed} seconds={seconds} onToggle={onToggle} />
        <RoundButton label="Copiar contraseña" onClick={() => void onCopyPassword()} isDisabled={!hasPassword}>
          <CopyIcon />
        </RoundButton>
        <RoundButton label="Abrir la web" onClick={() => openExternalUrl(account.name)} isDisabled={!url}>
          <OpenIcon />
        </RoundButton>
        <RoundButton label="Compartir" onClick={onShare}>
          <ShareIcon />
        </RoundButton>
      </div>

      {problems.length > 0 && (
        <Warning
          actions={[
            { label: 'Cambiarla', onSelect: onEdit },
            { label: 'No avisar más', onSelect: ignore },
          ]}
        >
          {problems.map((problem) => problemText(problem, account, review.twins.get(account.id))).join(' ')}
        </Warning>
      )}

      {isTrying && (
        <div className="c2-ask">
          <p>¿Has podido entrar?</p>
          <button
            type="button"
            onClick={() => {
              const now = new Date().toISOString()
              setIsTrying(false)
              onChange({ checkedAt: now, lastVerifiedAt: now, lastVerifiedDate: now }, 'Apuntado: funciona.')
            }}
          >
            Sí, funciona
          </button>
          <button type="button" onClick={onEdit}>
            No, cambiarla
          </button>
        </div>
      )}

      <Rows>
        <CopyRow label="Correo" value={email} onCopy={onCopy} />
        <CopyRow label="Usuario" value={username !== email ? username : ''} onCopy={onCopy} />
        <CopyRow label="Teléfono" value={platform.linkedPhone} onCopy={onCopy} />
        <CopyRow label="Titular" value={platform.fullName} onCopy={onCopy} />
        {twoFactorLabel(platform) && <Row label="Segundo paso">{twoFactorLabel(platform)}</Row>}
        {custom
          .filter((field) => !field.protected)
          .map((field) => (
            <CopyRow key={field.id} label={field.key} value={field.value} onCopy={onCopy} />
          ))}
        {secrets.map((row, index) => (
          <CopyRow key={`${row.label}-${index}`} label={row.label} value={row.value} onCopy={onCopy} isCode isMasked={!isRevealed} />
        ))}
      </Rows>

      {platform.notes?.trim() && (
        <Rows title="Notas">
          <p className="c2-text">{platform.notes}</p>
        </Rows>
      )}

      {(platform.attachments?.length ?? 0) > 0 && (
        <Rows title="Archivos">
          <FileRows files={platform.attachments!} />
        </Rows>
      )}

      {isRevealed && (platform.passwordHistory?.length ?? 0) > 0 && (
        <Rows title="Contraseñas de antes">
          {[...platform.passwordHistory!].reverse().map((entry) => (
            <CopyRow key={entry.id} label={`Hasta el ${dayText(new Date(entry.changedAt))}`} value={entry.password} onCopy={onCopy} isCode />
          ))}
        </Rows>
      )}

      {(platform.tags?.length ?? 0) > 0 && (
        <p className="c2-tags">
          {platform.tags!.map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </p>
      )}

      <p className="c2-small">
        {dates.join(', ')}
        {dates.length > 0 && '.'}
        {isUnchecked && !isTrying && url && (
          <>
            {' '}
            No has comprobado que esta contraseña funcione.{' '}
            <button type="button" onClick={() => void tryIt()}>
              Probarla ahora
            </button>
          </>
        )}
      </p>
    </>
  )
}

