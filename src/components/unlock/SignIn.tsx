import { useState, type FormEvent, type ReactNode } from 'react'
import { useToast } from '../ui/ToastProvider'
import { Field, SecretField } from './Field'

type Mode = 'start' | 'login' | 'register' | 'forgot'

interface SignInProps {
  title: ReactNode
  note: string
  isBusy: boolean
  onGoogle: () => void
  onEmail: (mode: 'login' | 'register', email: string, password: string) => void
  onReset: (email: string) => Promise<void>
  /** Mientras se escribe la contraseña, el fondo deja de mirar. */
  onSecret: (isTyping: boolean) => void
  /** Al pie del primer paso. */
  children: ReactNode
}

const HEADS: Record<Exclude<Mode, 'start'>, [title: string, note: ReactNode]> = {
  login: ['Hola de nuevo', 'Es la contraseña de tu cuenta. La maestra, la que abre la bóveda, va después.'],
  register: ['Crea tu cuenta', 'Sirve para llevar tu bóveda, ya cifrada, de un dispositivo a otro.'],
  forgot: ['Cambiar la contraseña', 'Te mandamos un correo para poner otra. La maestra no cambia: no la guardamos, así que tampoco podemos recuperarla.'],
}

/** Por dónde se entra: dos botones, y el formulario solo si hace falta. */
export function SignIn({ title, note, isBusy, onGoogle, onEmail, onReset, onSecret, children }: SignInProps) {
  const { showToast } = useToast()
  const [mode, setMode] = useState<Mode>('start')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [isSent, setIsSent] = useState(false)

  const go = (next: Mode) => {
    setMode(next)
    setIsSent(false)
    setAgain('')
    onSecret(false)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'forgot') {
      try {
        await onReset(email)
        setIsSent(true)
      } catch {
        // El motivo ya lo ha dicho quien manda el correo.
      }
      return
    }
    if (mode === 'register' && password !== again) return showToast('Las contraseñas no coinciden', 'error')
    onEmail(mode === 'register' ? 'register' : 'login', email, password)
  }

  if (mode === 'start') {
    return (
      <div className="unlock-step" key="start" data-mode="start">
        <h1 className="unlock-title">{title}</h1>
        <p className="unlock-note">{note}</p>
        <div className="unlock-ways">
          <button type="button" className="unlock-main" onClick={onGoogle} disabled={isBusy}>
            <GoogleMark />
            Continuar con Google
          </button>
          <button type="button" className="unlock-other" onClick={() => go('login')} disabled={isBusy}>
            Entrar con correo
          </button>
        </div>
        <p className="unlock-aside">
          ¿Primera vez?{' '}
          <button type="button" className="unlock-link" onClick={() => go('register')}>
            Crea tu cuenta
          </button>
        </p>
        {children}
      </div>
    )
  }

  const [heading, help] = HEADS[mode]
  return (
    <div className="unlock-step" key={mode} data-mode={mode}>
      <button type="button" className="unlock-back" onClick={() => go(mode === 'forgot' ? 'login' : 'start')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 5l-7 7 7 7" />
        </svg>
        Volver
      </button>
      <h1 className="unlock-title is-short">{heading}</h1>
      <p className="unlock-note">{help}</p>
      {isSent ? (
        <p className="unlock-sent" role="status">
          Correo enviado a <strong>{email}</strong>. Mira también en spam.
        </p>
      ) : (
        <form className="unlock-form" onSubmit={(event) => void submit(event)}>
          <Field label="Correo" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" inputMode="email" autoFocus={!email} required />
          {mode !== 'forgot' && (
            <SecretField label="Contraseña" value={password} onValue={setPassword} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} onFocus={() => onSecret(true)} onBlur={() => onSecret(false)} required />
          )}
          {mode === 'register' && (
            <SecretField label="Otra vez, para comprobarla" value={again} onValue={setAgain} autoComplete="new-password" onFocus={() => onSecret(true)} onBlur={() => onSecret(false)} required />
          )}
          <button type="submit" className="unlock-main" disabled={isBusy}>
            {isBusy ? 'Un momento…' : mode === 'login' ? 'Entrar' : mode === 'register' ? 'Crear cuenta' : 'Enviar correo'}
          </button>
        </form>
      )}
      <p className="unlock-aside">
        {mode === 'login' && (
          <button type="button" className="unlock-link" onClick={() => go('forgot')}>
            He olvidado la contraseña
          </button>
        )}
        {mode === 'register' && (
          <>
            ¿Ya tienes una?{' '}
            <button type="button" className="unlock-link" onClick={() => go('login')}>
              Entra
            </button>
          </>
        )}
      </p>
    </div>
  )
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335" />
    </svg>
  )
}
