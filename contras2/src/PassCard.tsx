import { memo, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { accessLabel, passwordOf, totpSecretOf, type WalletAccount } from './account'
import { cardInitial, cardSkin, type CardSkin } from './brand'
import { CardLogo } from './CardLogo'
import { useTotp } from './useTotp'

const FLIP = { type: 'spring', stiffness: 210, damping: 26 } as const
const FLIP_MS = 700

interface PassCardProps {
  account: WalletAccount
  isOpen: boolean
  isRevealed: boolean
  onPress: () => void
  onCopy: (label: string, value: string) => void
}

export const PassCard = memo(function PassCard({ account, isOpen, isRevealed, onPress, onCopy }: PassCardProps) {
  const skin = useMemo(() => cardSkin(account.name), [account.name])
  // La cara de atrás (con los secretos) solo existe en el DOM mientras se ve y lo que tarda en girar.
  const [isTurning, setIsTurning] = useState(false)
  useEffect(() => {
    if (isRevealed) {
      setIsTurning(true)
      return
    }
    const timer = window.setTimeout(() => setIsTurning(false), FLIP_MS)
    return () => window.clearTimeout(timer)
  }, [isRevealed])
  const showBack = isRevealed || isTurning

  return (
    <motion.div
      className={`c2-flip${isOpen || showBack ? ' is-3d' : ''}`}
      initial={false}
      animate={{ rotateY: isRevealed ? 180 : 0 }}
      transition={FLIP}
    >
      <CardFront account={account} skin={skin} isOpen={isOpen} isHidden={isRevealed} onPress={onPress} />
      {showBack && <CardBack account={account} skin={skin} isActive={isRevealed} onPress={onPress} onCopy={onCopy} />}
    </motion.div>
  )
})

function CardFront({
  account,
  skin,
  isOpen,
  isHidden,
  onPress,
}: {
  account: WalletAccount
  skin: CardSkin
  isOpen: boolean
  isHidden: boolean
  onPress: () => void
}) {
  const label = accessLabel(account.platform)
  const secondLine = account.email && account.email !== account.handle ? account.email : account.platform.fullName

  return (
    <div className="c2-face c2-front" style={{ background: skin.background, color: skin.ink }} inert={isHidden}>
      <span className="c2-mark" style={skin.mark} aria-hidden="true">
        {cardInitial(account.name)}
      </span>
      <div className="c2-head">
        <CardLogo name={account.name} />
        <span className="c2-name">{account.name}</span>
        <span className="c2-handle">{account.handle}</span>
      </div>
      <div className="c2-foot">
        {label ? <p className="c2-access">{label}</p> : <p className="c2-dots" aria-hidden="true">•••• •••• ••••</p>}
        {secondLine && <p className="c2-holder">{secondLine}</p>}
      </div>
      <button
        type="button"
        className="c2-cover"
        onClick={onPress}
        aria-label={isOpen ? `Ver datos de ${account.name}` : `Abrir ${account.name}${account.handle ? `, ${account.handle}` : ''}`}
      />
    </div>
  )
}

function CardBack({
  account,
  skin,
  isActive,
  onPress,
  onCopy,
}: {
  account: WalletAccount
  skin: CardSkin
  isActive: boolean
  onPress: () => void
  onCopy: (label: string, value: string) => void
}) {
  const password = passwordOf(account.platform)
  const totp = useTotp(totpSecretOf(account.platform))
  const username = account.platform.username?.trim()
  const fields = [
    { label: 'Correo', value: account.email ?? '' },
    { label: 'Usuario', value: username && username !== account.email ? username : '' },
    { label: 'Teléfono', value: account.platform.linkedPhone ?? '' },
  ]
    .filter((field) => field.value)
    .slice(0, 2)

  return (
    <div className="c2-face c2-back" style={{ background: skin.background, color: skin.ink }} inert={!isActive}>
      <button type="button" className="c2-stripe" onClick={onPress} aria-label="Dar la vuelta a la tarjeta" />
      <div className="c2-sign">
        {password ? (
          <button type="button" className="c2-signature" onClick={() => onCopy('Contraseña', password)} aria-label="Copiar contraseña">
            <Password value={password} />
          </button>
        ) : (
          <p className="c2-signature is-empty">{accessLabel(account.platform)}</p>
        )}
        {totp && (
          <button type="button" className="c2-code" onClick={() => onCopy('Código', totp.code)} aria-label="Copiar código de verificación">
            {totp.code.slice(0, 3)} {totp.code.slice(3)}
            <span className="c2-code-time" style={{ transform: `scaleX(${totp.secondsLeft / 30})` }} />
          </button>
        )}
      </div>
      <div className="c2-fields">
        {fields.map((field) => (
          <button key={field.label} type="button" className="c2-field" onClick={() => onCopy(field.label, field.value)}>
            <span>{field.label}</span>
            <strong>{field.value}</strong>
          </button>
        ))}
      </div>
    </div>
  )
}

/** Cifras y símbolos en otro color: así no se confunden 0/O ni 1/l al teclearla a mano. */
function Password({ value }: { value: string }) {
  const size = value.length <= 18 ? 'is-short' : value.length <= 42 ? 'is-medium' : 'is-long'
  const parts = value.match(/\p{L}+|\p{N}+|[^\p{L}\p{N}]+/gu) ?? [value]
  return (
    <span className={`c2-password ${size}`}>
      {parts.map((part, index) => (
        <span key={index} className={/^\p{N}/u.test(part) ? 'is-digit' : /^\p{L}/u.test(part) ? undefined : 'is-symbol'}>
          {part}
        </span>
      ))}
    </span>
  )
}
