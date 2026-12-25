import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { UnlockScreen } from '../../../src/components/UnlockScreen'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { BackIcon, ChevronIcon, FaceIcon, KeyIcon } from '../ui/icons'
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

type Mode = 'login' | 'register' | 'forgot'

function SignIn() {
  const vault = useVault()
  const { showToast } = useToast()
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [isBusy, setIsBusy] = useState(false)

  const run = async (work: Promise<void>, failed: string) => {
    setIsBusy(true)
    try {
      await work
      return true
    } catch (error) {
      if (!isCancelled(error)) showToast(getFriendlyErrorMessage(error, failed), 'error')
      return false
    } finally {
      setIsBusy(false)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'login') return void run(vault.loginWithEmailAndPassword(email, password), 'No se pudo entrar.')
    if (mode === 'register') {
      if (password !== again) return showToast('Las dos contraseñas no coinciden.', 'error')
      return void run(vault.registerWithEmailAndPassword(email, password), 'No se pudo crear la cuenta.')
    }
    if (await run(vault.sendCloudPasswordResetEmail(email), 'No se pudo enviar el correo.')) {
      showToast('Correo enviado. Mira también en spam.', 'success')
      setMode('login')
    }
  }

  const titles: Record<Mode, [title: string, note: string]> = {
    login: ['Contras', 'Entra en tu cuenta para traer tu cartera a este dispositivo.'],
    register: ['Crea tu cuenta', 'Es para llevar la cartera, cifrada, de un dispositivo a otro.'],
    forgot: ['Cambiar la contraseña', 'Te mandamos un correo para poner otra. La contraseña maestra no cambia.'],
  }

  return (
    <Frame state={isBusy ? 'busy' : 'idle'} turns={email.length + password.length} title={titles[mode][0]} note={titles[mode][1]}>
      {mode === 'login' && (
        // El navegador solo deja abrir la ventana de Google si es lo primero que hace el toque.
        <button type="button" className="c2-main" onClick={() => void run(vault.loginWithGoogleCloud(), 'No se pudo entrar con Google.')} disabled={isBusy}>
          Entrar con Google
        </button>
      )}
      <form className="c2-lock-form" onSubmit={(event) => void submit(event)}>
        <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Correo" aria-label="Correo" autoComplete="email" required />
        {mode !== 'forgot' && (
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Contraseña de la cuenta"
            aria-label="Contraseña de la cuenta"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            required
          />
        )}
        {mode === 'register' && (
          <input type="password" value={again} onChange={(event) => setAgain(event.target.value)} placeholder="Otra vez" aria-label="Repite la contraseña" autoComplete="new-password" required />
        )}
        <button type="submit" className={mode === 'login' ? 'c2-plain is-lined' : 'c2-main'} disabled={isBusy}>
          {isBusy ? 'Un momento…' : mode === 'login' ? 'Entrar con el correo' : mode === 'register' ? 'Crear cuenta' : 'Enviar correo'}
        </button>
      </form>
      <div className="c2-lock-links">
        {mode === 'login' ? (
          <>
            <button type="button" className="c2-quiet" onClick={() => setMode('register')}>
              Crear una cuenta
            </button>
            <button type="button" className="c2-quiet" onClick={() => setMode('forgot')}>
              He olvidado la contraseña
            </button>
          </>
        ) : (
          <button type="button" className="c2-quiet" onClick={() => setMode('login')}>
            Ya tengo cuenta
          </button>
        )}
      </div>
    </Frame>
  )
}
