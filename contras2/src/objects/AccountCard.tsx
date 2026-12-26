import { memo, useMemo } from 'react'
import { hasExposedPassword, hasWeakPassword } from '../../../src/utils/security'
import { accessLabel, passwordOf, totpSecretOf, twoFactorLabel, type WalletAccount } from '../../../src/core/account'
import { skinOf } from '../core/brands'
import { useTotp } from '../hooks/useTotp'
import { AlertIcon, KeyIcon, ShieldIcon } from '../ui/icons'
import { BrandMark } from './BrandMark'
import { Engraved, Glint } from './Engraved'
import { Secret } from './Secret'

export const seedFor = (account: Pick<WalletAccount, 'name' | 'handle'>) => `${account.name.trim().toLowerCase()} ${account.handle.toLowerCase()}`

function useSkin(name: string) {
  return useMemo(() => {
    const { from, to, line, ink } = skinOf(name)
    return { line, style: { '--from': from, '--to': to, color: ink } as React.CSSProperties }
  }, [name])
}

export const AccountFront = memo(function AccountFront({ account, isLit }: { account: WalletAccount; isLit: boolean }) {
  const { line, style } = useSkin(account.name)
  const { platform, email, handle } = account
  const seed = seedFor(account)
  const access = accessLabel(platform)
  const holder = access || (email && email !== handle ? email : platform.fullName)
  const twoFactor = twoFactorLabel(platform)
  const inDanger = hasExposedPassword(platform) || hasWeakPassword(platform)

  return (
    <div className="c2-face is-plastic" style={style}>
      <Engraved seed={seed} ink={line} />
      {isLit && <Glint seed={seed} />}
      <span className="c2-sheen" aria-hidden="true" />
      <div className="c2-head">
        <BrandMark name={account.name} />
        <span className="c2-name">{account.name}</span>
        <span className="c2-key">{handle}</span>
      </div>
      <div className="c2-foot">
        <span className="c2-holder">{holder}</span>
        <span className="c2-badges">
          {inDanger && <AlertIcon />}
          {platform.accessMethods?.some((method) => method?.type === 'PASSKEY') && <KeyIcon />}
          {twoFactor && <ShieldIcon />}
        </span>
      </div>
    </div>
  )
})

export function AccountBack({ account, onCopy }: { account: WalletAccount; onCopy: (label: string, value: string) => void }) {
  const { line, style } = useSkin(account.name)
  const { platform, email } = account
  const password = passwordOf(platform)
  const totp = useTotp(totpSecretOf(platform))
  const username = platform.username?.trim()
  const fields = [
    { label: 'Correo', value: email ?? '' },
    { label: 'Usuario', value: username && username !== email ? username : '' },
    { label: 'Teléfono', value: platform.linkedPhone ?? '' },
  ]
    .filter((field) => field.value)
    .slice(0, 2)

  return (
    <div className="c2-face is-plastic" style={style}>
      <Engraved seed={seedFor(account)} ink={line} />
      <span className="c2-stripe" aria-hidden="true" />
      <div className="c2-signature">
        {password ? (
          <button type="button" className="c2-panel" onClick={() => onCopy('Contraseña', password)} aria-label="Copiar contraseña">
            <Secret value={password} />
          </button>
        ) : (
          <p className="c2-panel is-plain">{accessLabel(platform)}</p>
        )}
        {totp && (
          <button type="button" className="c2-code" onClick={() => onCopy('Código', totp.code)} aria-label="Copiar código de verificación">
            <span>
              {totp.code.slice(0, 3)} {totp.code.slice(3)}
            </span>
            <span className="c2-code-time" style={{ transform: `scaleX(${totp.secondsLeft / 30})` }} />
          </button>
        )}
      </div>
      <div className="c2-print">
        {fields.map((field) => (
          <button key={field.label} type="button" onClick={() => onCopy(field.label, field.value)} aria-label={`Copiar ${field.label.toLowerCase()}`}>
            <span>{field.label}</span>
            <strong>{field.value}</strong>
          </button>
        ))}
      </div>
      <span className="c2-hologram" aria-hidden="true" />
    </div>
  )
}
