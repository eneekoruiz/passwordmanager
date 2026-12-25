import { useState } from 'react'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { totpSecretOf, type WalletAccount } from '../core/account'
import { Chips, Toggle } from '../forms/fields'
import { AccountFront } from '../objects/AccountCard'
import { CopyIcon, ShareIcon } from '../ui/icons'
import { Sheet } from '../ui/Sheet'
import { LIFETIMES, createLink, type Lifetime } from './links'

interface ShareSheetProps {
  name: string
  accounts: WalletAccount[]
  /** Una identidad entera, y no una cuenta suelta. */
  isBundle: boolean
  onClose: () => void
}

export default function ShareSheet({ name, accounts, isBundle, onClose }: ShareSheetProps) {
  const { showToast } = useToast()
  const [chosen, setChosen] = useState(() => new Set(accounts.map(({ id }) => id)))
  const [lifetime, setLifetime] = useState<Lifetime>('day')
  const [hasCodes, setHasCodes] = useState(false)
  const [hasNotes, setHasNotes] = useState(false)
  const [link, setLink] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const picked = accounts.filter(({ id }) => chosen.has(id))
  const text = `${isBundle ? `${picked.length} cuentas` : `Mi cuenta de ${name}`}, por Contras`

  const create = async () => {
    setIsBusy(true)
    try {
      setLink(await createLink(name, picked, isBundle, lifetime, { hasCodes, hasNotes }))
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo crear el enlace.'), 'error')
    }
    setIsBusy(false)
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link!)
      showToast('Enlace copiado.', 'success')
    } catch {
      showToast('No se pudo copiar.', 'error')
    }
  }
  const send = () => navigator.share({ title: 'Contras', text, url: link! }).catch((error: Error) => error.name !== 'AbortError' && void copy())

  if (link) {
    return (
      <Sheet title="Enlace listo" onClose={onClose}>
        <p className="c2-text">
          Quien lo tenga puede entrar en {isBundle ? 'esas cuentas' : name}: mándaselo solo a esa persona.
          {lifetime === 'once' ? ' En cuanto lo abra una vez, deja de servir.' : ''}
        </p>
        <p className="c2-link">{link}</p>
        <div className="c2-buttons">
          {typeof navigator.share === 'function' && (
            <button type="button" className="c2-main" onClick={() => void send()}>
              <ShareIcon />
              Enviar
            </button>
          )}
          <button type="button" className={typeof navigator.share === 'function' ? 'c2-plain is-lined' : 'c2-main'} onClick={() => void copy()}>
            <CopyIcon />
            Copiar el enlace
          </button>
        </div>
        <p className="c2-small">La llave va dentro del enlace y no se guarda en ningún sitio más. Puedes anularlo cuando quieras en «Enlaces que has mandado».</p>
      </Sheet>
    )
  }

  return (
    <Sheet title={isBundle ? 'Compartir la identidad' : `Compartir ${name}`} onClose={onClose}>
      {!isBundle && (
        <div className="c2-share-card">
          <div className="c2-object">
            <AccountFront account={accounts[0]} isLit />
          </div>
        </div>
      )}
      <p className="c2-text">Un enlace con lo justo para entrar: el usuario y la contraseña.</p>
      {isBundle && (
        <Chips
          label={`Cuentas (${picked.length} de ${accounts.length})`}
          options={accounts.map((account) => ({ value: account.id, label: account.name }))}
          isOn={(id) => chosen.has(id)}
          onPress={(id) =>
            setChosen((all) => {
              const next = new Set(all)
              if (!next.delete(id)) next.add(id)
              return next
            })
          }
        />
      )}
      <Chips label="Hasta cuándo sirve" options={LIFETIMES} isOn={(value) => lifetime === value} onPress={setLifetime} />
      {accounts.some(({ platform }) => totpSecretOf(platform)) && (
        <Toggle label="Incluir los códigos del segundo paso" note="Podrá generarlos siempre, no solo mientras dure el enlace." isOn={hasCodes} onChange={setHasCodes} />
      )}
      {accounts.some(({ platform }) => platform.notes?.trim()) && <Toggle label="Incluir las notas" isOn={hasNotes} onChange={setHasNotes} />}
      <button type="button" className="c2-main" disabled={isBusy || picked.length === 0} onClick={() => void create()}>
        {isBusy ? 'Cifrando…' : 'Crear el enlace'}
      </button>
    </Sheet>
  )
}
