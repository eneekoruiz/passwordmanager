import { useState, type InputHTMLAttributes, type ReactNode } from 'react'

type FieldProps = { label: string; children?: ReactNode } & InputHTMLAttributes<HTMLInputElement>

/** Un campo con el nombre dentro, que se aparta al escribir. */
export function Field({ label, children, ...input }: FieldProps) {
  return (
    <div className="unlock-field-box">
      <label>
        <span>{label}</span>
        <input {...input} placeholder=" " />
      </label>
      {children}
    </div>
  )
}

/** Lo mismo para una contraseña, con el ojo para verla. */
export function SecretField({ onValue, ...input }: Omit<FieldProps, 'type' | 'children' | 'onChange'> & { onValue: (value: string) => void }) {
  const [isVisible, setIsVisible] = useState(false)
  return (
    <Field {...input} type={isVisible ? 'text' : 'password'} onChange={(event) => onValue(event.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false}>
      <button type="button" className="unlock-eye" onClick={() => setIsVisible((now) => !now)} aria-label={isVisible ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
          <circle cx="12" cy="12" r="3" />
          {isVisible && <path d="M4 20 20 4" />}
        </svg>
      </button>
    </Field>
  )
}
