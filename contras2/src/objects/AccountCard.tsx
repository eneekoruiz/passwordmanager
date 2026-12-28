import { memo, useMemo } from 'react'
import { PLATE } from '../core/engraving'
import { hasExposedPassword, hasWeakPassword } from '../../../src/utils/security'
import { accessLabel, passwordOf, totpSecretOf, twoFactorLabel, type WalletAccount } from '../../../src/core/account'
import { useTotp } from '../hooks/useTotp'
import { AlertIcon, KeyIcon, ShieldIcon } from '../ui/icons'
import { useBrand } from './brand'
import { BrandMark } from './BrandMark'
import { Engraved, Glint, widthOf } from './Engraved'
import { Secret } from './Secret'

export const seedFor = (account: Pick<WalletAccount, 'name' | 'handle'>) => `${account.name.trim().toLowerCase()} ${account.handle.toLowerCase()}`

/** Lo que ocupa cada aviso del pie, con su hueco. */
const BADGE = 25

export function useSkin(name: string) {
  const { skin, logo } = useBrand(name)
  return useMemo(() => ({ line: skin.line, logo, style: { '--from': skin.from, '--to': skin.to, color: skin.ink } as React.CSSProperties }), [skin, logo])
}

export const AccountFront = memo(function AccountFront({ account, isLit }: { account: WalletAccount; isLit: boolean }) {
  const { line, logo, style } = useSkin(account.name)
  const { platform, email, handle } = account
  const seed = seedFor(account)
  const access = accessLabel(platform)
  const holder = access || (email && email !== handle ? email : platform.fullName)
  const badges = [
    (hasExposedPassword(platform) || hasWeakPassword(platform)) && <AlertIcon key="danger" />,
    platform.accessMethods?.some((method) => method?.type === 'PASSKEY') && <KeyIcon key="passkey" />,
    twoFactorLabel(platform) && <ShieldIcon key="second" />,
  ].filter(Boolean)
  const reserve = Math.min(PLATE.width * 0.9, widthOf(holder ?? '') + badges.length * BADGE)

  return (
    <div className="c2-face is-plastic" style={style}>
      {logo !== undefined && <Engraved seed={seed} logo={logo} ink={line} reserve={reserve} />}
      {isLit && logo !== undefined && <Glint seed={seed} logo={logo} reserve={reserve} />}
      <span className="c2-sheen" aria-hidden="true" />
      <div className="c2-head">
        <BrandMark name={account.name} />
        <span className="c2-name">{account.name}</span>
        <span className="c2-key">{handle}</span>
      </div>
      <div className="c2-foot is-together">
        {holder && <span className="c2-holder">{holder}</span>}
        {badges.length > 0 && <span className="c2-badges">{badges}</span>}
      </div>
    </div>
  )
})

export function AccountBack({ account, onCopy }: { account: WalletAccount; onCopy: (label: string, value: string) => void }) {
  const { line, logo, style } = useSkin(account.name)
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
      {logo !== undefined && <Engraved seed={seedFor(account)} logo={logo} ink={line} className="is-behind" />}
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
