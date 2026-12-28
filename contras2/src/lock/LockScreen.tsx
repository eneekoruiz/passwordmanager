import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { UnlockScreen } from '../../../src/components/UnlockScreen'
import { SignIn as Steps } from '../../../src/components/unlock/SignIn'
import '../../../src/components/unlock/unlock.css'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { BackIcon, ChevronIcon, FaceIcon, KeyIcon } from '../ui/icons'
import { Deck } from './Deck'
import { Dial } from './Dial'

/** Lo primero que se ve. Crear la bóveda y recuperarla siguen siendo las pantallas de la v1, con la ropa de esta. */
export function LockScreen() {
  const { cloudUserEmail, cloudVaultExists } = useVault()
  const [showOthers, setShowOthers] = useState(false)

  if (cloudUserEmail !== null && (showOthers || cloudVaultExists === false)) {
    return (
      <div className="c2-lock is-long">
        {cloudVaultExists !== false && (
          <button type="button" className="c2-back" onClick={() => setShowOthers(false)}>
            <BackIcon />
            Volver
          </button>
        )}
        <div className="c2-legacy">
          <UnlockScreen />
        </div>
      </div>
    )
  }
  if (cloudUserEmail === null) return <SignIn />
  if (cloudVaultExists === null) {
    return (
      <Frame state="busy" turns={0} title="Buscando tu cartera…" note={cloudUserEmail}>
        <span />
      </Frame>
    )
  }
  return <Unlock onOthers={() => setShowOthers(true)} />
}

function Frame({ state, turns, title, note, children }: { state: 'idle' | 'busy' | 'wrong'; turns: number; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="c2-lock">
      <Dial turns={turns} state={state} />
      <div className="c2-lock-body">
        <h1>{title}</h1>
        {note && <p>{note}</p>}
        {children}
      </div>
    </div>
  )
}

const isCancelled = (error: unknown) => /cancel|not allowed|timed out|abort/i.test(error instanceof Error ? `${error.name} ${error.message}` : String(error))

function Unlock({ onOthers }: { onOthers: () => void }) {
  const vault = useVault()
  const { cloudUserEmail, biometricRegistered, unlockWithBiometricSensor } = vault
  const { showToast } = useToast()
  const [password, setPassword] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'wrong'>('idle')
  const input = useRef<HTMLInputElement>(null)
  const hasKey = vault.hardwareKeyAvailable && vault.hardwareKeyRegistered

  const withSensor = async (unlock: () => Promise<void>, isAutomatic = false) => {
    setState('busy')
    try {
      await unlock()
    } catch (error) {
      setState('idle')
      if (!isAutomatic && !isCancelled(error)) showToast(getFriendlyErrorMessage(error, 'No te ha reconocido. Entra con la contraseña maestra.'), 'error')
    }
  }

  // Con cara o huella puestas, se piden nada más llegar, como en la v1.
  const hasAsked = useRef(false)
  useEffect(() => {
    if (!biometricRegistered || hasAsked.current) return
    hasAsked.current = true
    if (navigator.maxTouchPoints > 0) void withSensor(unlockWithBiometricSensor, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biometricRegistered])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!password) return input.current?.focus()
    setState('busy')
    // Derivar la clave ocupa el hilo: antes hay que dejar que el dial empiece a girar.
    await new Promise((resolve) => window.setTimeout(resolve, 60))
    try {
      await vault.unlockOrRestoreVault(password)
      setPassword('')
    } catch (error) {
      setState('wrong')
      showToast(getFriendlyErrorMessage(error, 'Esa no es la contraseña maestra.'), 'error')
      window.setTimeout(() => {
        setState('idle')
        input.current?.select()
      }, 500)
    }
  }

  return (
    <Frame state={state} turns={password.length} title="Contras" note={cloudUserEmail}>
      <form className="c2-lock-field" onSubmit={(event) => void submit(event)}>
        <input
          ref={input}
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Contraseña maestra"
          aria-label="Contraseña maestra"
          autoComplete="current-password"
          enterKeyHint="go"
          autoFocus={!biometricRegistered || navigator.maxTouchPoints === 0}
          disabled={state === 'busy'}
        />
        <button type="submit" aria-label="Abrir la cartera" disabled={state === 'busy' || !password}>
          <ChevronIcon />
        </button>
      </form>
      <div className="c2-lock-ways">
        {biometricRegistered && (
          <button type="button" className="c2-pill" onClick={() => void withSensor(unlockWithBiometricSensor)} disabled={state === 'busy'}>
            <FaceIcon />
            Cara o huella
          </button>
        )}
        {hasKey && (
          <button type="button" className="c2-pill" onClick={() => void withSensor(vault.unlockWithHardwareKeySensor)} disabled={state === 'busy'}>
            <KeyIcon />
            Llave física
          </button>
        )}
      </div>
      <button type="button" className="c2-quiet" onClick={onOthers}>
        No me acuerdo, o no es mi cuenta
      </button>
    </Frame>
  )
}

/** Las mismas puertas que la v1; detrás, la baraja en vez del texto cifrado. */
function SignIn() {
  const vault = useVault()
  const { showToast } = useToast()
  const [isBusy, setIsBusy] = useState(false)
  const [isTypingSecret, setIsTypingSecret] = useState(false)

  const run = async (work: Promise<void>, failed: string) => {
    setIsBusy(true)
    try {
      await work
    } catch (error) {
      if (!isCancelled(error)) showToast(getFriendlyErrorMessage(error, failed), 'error')
      throw error
    } finally {
      setIsBusy(false)
    }
  }
  const quietly = (work: Promise<void>, failed: string) => void run(work, failed).catch(() => {})

  return (
    <div className="c2-door">
      <Deck isTurned={isTypingSecret} isBusy={isBusy} />
      <div className="c2-legacy c2-door-body">
        <Steps
          title="Una cartera para tus contraseñas."
          note="Cada cuenta es una tarjeta. Se cifran en tu dispositivo y solo las abres tú."
          isBusy={isBusy}
          // El navegador solo deja abrir la ventana de Google si es lo primero que hace el toque.
          onGoogle={() => quietly(vault.loginWithGoogleCloud(), 'No se pudo entrar con Google.')}
          onEmail={(mode, email, password) =>
            mode === 'login'
              ? quietly(vault.loginWithEmailAndPassword(email, password), 'No se pudo entrar.')
              : quietly(vault.registerWithEmailAndPassword(email, password), 'No se pudo crear la cuenta.')
          }
          onReset={(email) => run(vault.sendCloudPasswordResetEmail(email), 'No se pudo enviar el correo.')}
          onSecret={setIsTypingSecret}
        >
          <p className="unlock-aside">
            ¿Solo quieres verla?{' '}
            <a className="unlock-link" href="/demo/">
              Abre la demo
            </a>
          </p>
        </Steps>
      </div>
    </div>
  )
}
