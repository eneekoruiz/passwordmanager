import { useEffect, useState } from 'react'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { LOCAL_IDENTITY_EMAIL, createIdentity, createPlatform } from '../../../src/utils/identity'
import { passwordOf, toWalletAccounts, type WalletAccount } from '../../../src/core/account'
import { Dial } from '../lock/Dial'
import { CopyIcon, EyeIcon, EyeOffIcon } from '../ui/icons'
import { accountEntry } from '../wallet/entry'
import { OpenableCard } from '../wallet/OpenableCard'
import { findLink, type Received, type Sealed } from '../../../src/core/share'

type State = { at: 'looking' } | { at: 'sealed'; link: Sealed } | { at: 'open'; content: Received } | { at: 'gone' } | { at: 'failed' }

interface SharedLinkProps {
  id: string
  linkKey: string
  onClose: () => void
}

/** Lo que ve quien recibe un enlace. No hace falta tener Contras ni haber entrado. */
export default function SharedLink({ id, linkKey, onClose }: SharedLinkProps) {
  const [state, setState] = useState<State>({ at: 'looking' })

  const open = async (link: Sealed) => {
    setState({ at: 'looking' })
    try {
      setState({ at: 'open', content: await link.open() })
    } catch {
      setState({ at: 'failed' })
    }
  }
  const latest = { open }
  useEffect(() => {
    let isGone = false
    findLink(id, linkKey).then(
      (link) => {
        if (isGone) return
        if (!link) setState({ at: 'gone' })
        // Uno de un solo uso no se gasta hasta que se toca el botón.
        else if (link.isOnce) setState({ at: 'sealed', link })
        else void latest.open(link)
      },
      () => !isGone && setState({ at: 'failed' }),
    )
    return () => {
      isGone = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, linkKey])

  if (state.at === 'open') return <Opened content={state.content} onClose={onClose} />

  const text = {
    looking: ['Abriendo…', 'Se descifra aquí, en tu dispositivo.'],
    sealed: ['Te han mandado algo', 'Solo se puede abrir una vez. Ábrelo cuando puedas copiarlo o guardarlo.'],
    gone: ['Este enlace ya no sirve', 'Ha caducado, lo han anulado o ya se abrió. Pide otro a quien te lo mandó.'],
    failed: ['No se ha podido abrir', 'Comprueba la conexión y que el enlace esté entero, sin cortar.'],
  }[state.at]
  return (
    <main className="c2-lock">
      <Dial turns={0} state={state.at === 'looking' ? 'busy' : 'idle'} />
      <div className="c2-lock-body" aria-live="polite">
        <h1 className="is-long">{text[0]}</h1>
        <p>{text[1]}</p>
        {state.at === 'sealed' && (
          <button type="button" className="c2-main" onClick={() => void open(state.link)}>
            Abrirlo
          </button>
        )}
        {state.at !== 'looking' && (
          <button type="button" className="c2-quiet" onClick={onClose}>
            Ir a Contras
          </button>
        )}
      </div>
    </main>
  )
}

/** Cada cuenta recibida, como si fuera de la cartera propia. */
function toAccounts({ accounts }: Received): WalletAccount[] {
  return accounts.flatMap(({ identityEmail, ...platform }) => {
    const email = identityEmail || (platform.username?.includes('@') ? platform.username : LOCAL_IDENTITY_EMAIL)
    return toWalletAccounts([{ ...createIdentity(email), platforms: [{ ...createPlatform(platform.name), ...platform }] }])
  })
}

function Opened({ content, onClose }: { content: Received; onClose: () => void }) {
  const [accounts] = useState(() => toAccounts(content))
  const [turned, setTurned] = useState<string | null>(null)
  const what = accounts.length === 1 ? `la cuenta de ${accounts[0].name}` : `${accounts.length} cuentas`
  return (
    <main className="c2-shared">
      <header>
        <h1>{content.sender ? 'Es para ti' : 'Te han mandado esto'}</h1>
        <p>{content.sender ? `${content.sender} te pasa ${what}.` : `Es ${what}.`} Al cerrar la página no queda nada guardado aquí.</p>
      </header>
      {accounts.map((account) => (
        <Card key={account.id} account={account} isTurned={turned === account.id} onTurn={() => setTurned(turned === account.id ? null : account.id)} />
      ))}
      <button type="button" className="c2-quiet" onClick={onClose}>
        Ir a mi Contras
      </button>
    </main>
  )
}

function Card({ account, isTurned, onTurn }: { account: WalletAccount; isTurned: boolean; onTurn: () => void }) {
  const { showToast } = useToast()
  const password = passwordOf(account.platform)
  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      showToast(`${label}: copiado.`, 'success')
    } catch {
      showToast('No se pudo copiar.', 'error')
    }
  }
  return (
    <section>
      <div className="c2-object">
        <OpenableCard entry={accountEntry(account)} isOpen isRevealed={isTurned} onPress={onTurn} onDismiss={() => {}} onCopy={(label, value) => void copy(label, value)} />
      </div>
      <div className="c2-actions">
        <button type="button" className="c2-main" aria-pressed={isTurned} onClick={onTurn}>
          {isTurned ? <EyeOffIcon /> : <EyeIcon />}
          {isTurned ? 'Ocultar' : 'Ver datos'}
        </button>
        {password && (
          <button type="button" className="c2-round" aria-label="Copiar la contraseña" title="Copiar la contraseña" onClick={() => void copy('Contraseña', password)}>
            <CopyIcon />
          </button>
        )}
      </div>
      {account.platform.notes && <p className="c2-text">{account.platform.notes}</p>}
    </section>
  )
}
