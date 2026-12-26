import { useId, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react'
import { generateSecurePasswordWithOptions } from '../../../src/utils/security'
import { makePhrase } from '../../../src/core/phrase'
import { CheckIcon, DiceIcon, DownIcon, EyeIcon, EyeOffIcon, RenewIcon } from '../ui/icons'

interface TextFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: 'text' | 'email' | 'tel' | 'date' | 'password'
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode']
  autoFocus?: boolean
  /** Debajo del campo: una aclaración o un aviso. */
  note?: ReactNode
  children?: ReactNode
  isCode?: boolean
}

export function TextField({ label, value, onChange, placeholder, type = 'text', inputMode, autoFocus, note, children, isCode }: TextFieldProps) {
  const id = useId()
  return (
    <div className="c2-field">
      <label htmlFor={id}>{label}</label>
      <div>
        <input
          id={id}
          className={isCode ? 'is-code' : undefined}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          inputMode={inputMode}
          autoFocus={autoFocus}
          autoComplete="off"
          autoCapitalize={type === 'text' && !isCode ? undefined : 'none'}
          autoCorrect="off"
          spellCheck={false}
          // Para que el gestor de contraseñas del navegador no se ofrezca a guardar lo que ya se guarda aquí.
          data-1p-ignore=""
          data-lpignore="true"
        />
        {children}
      </div>
      {note && <p>{note}</p>}
    </div>
  )
}

/** Un texto largo: crece con lo que se escribe. */
export function AreaField({ label, value, onChange, placeholder, note, rows = 2, isCode, isPaper }: Omit<TextFieldProps, 'type' | 'children'> & { rows?: number; isPaper?: boolean }) {
  const id = useId()
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const area = ref.current
    if (!area) return
    area.style.height = 'auto'
    area.style.height = `${area.scrollHeight}px`
  }, [value])
  return (
    <div className={`c2-field${isPaper ? ' is-paper' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <div>
        <textarea
          ref={ref}
          id={id}
          className={isCode ? 'is-code' : undefined}
          rows={rows}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          spellCheck={!isCode}
        />
      </div>
      {note && <p>{note}</p>}
    </div>
  )
}

export function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  const id = useId()
  return (
    <div className="c2-field">
      <label htmlFor={id}>{label}</label>
      <div>
        <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <DownIcon />
      </div>
    </div>
  )
}

export function Toggle({ label, note, isOn, onChange }: { label: string; note?: ReactNode; isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={isOn} className="c2-toggle" onClick={() => onChange(!isOn)}>
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      <i aria-hidden="true" />
    </button>
  )
}

/** Fichas para elegir una o varias. */
export function Chips<T extends string>({ label, options, isOn, onPress, children }: { label: string; options: readonly { value: T; label: string }[]; isOn: (value: T) => boolean; onPress: (value: T) => void; children?: ReactNode }) {
  return (
    <div className="c2-field">
      <span className="c2-field-label">{label}</span>
      <div className="c2-chips" role="group" aria-label={label}>
        {options.map((option) => (
          <button key={option.value} type="button" aria-pressed={isOn(option.value)} onClick={() => onPress(option.value)}>
            {isOn(option.value) && <CheckIcon />}
            {option.label}
          </button>
        ))}
        {children}
      </div>
    </div>
  )
}

export function FormSection({ title, note, children, action }: { title?: string; note?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <section className="c2-form-section">
      {title && (
        <header>
          <h3>{title}</h3>
          {action}
        </header>
      )}
      {note && <p className="c2-form-note">{note}</p>}
      {children}
    </section>
  )
}

/** Algo secreto: tapado hasta que se pide verlo. */
export function SecretField({ label, value, onChange, note, placeholder, canGenerate, inputMode }: Omit<TextFieldProps, 'type'> & { canGenerate?: boolean }) {
  const [isVisible, setIsVisible] = useState(false)
  const [isMaking, setIsMaking] = useState(false)
  return (
    <>
      <TextField label={label} value={value} onChange={onChange} type={isVisible ? 'text' : 'password'} placeholder={placeholder} note={note} inputMode={inputMode} isCode>
        {canGenerate && (
          <button
            type="button"
            className={value ? 'c2-tool' : 'c2-tool is-text'}
            aria-expanded={isMaking}
            aria-label="Generar una contraseña"
            title="Generar una contraseña"
            onClick={() => {
              setIsMaking((value) => !value)
              setIsVisible(true)
            }}
          >
            {value ? <DiceIcon /> : 'Generar'}
          </button>
        )}
        <button type="button" className="c2-tool" aria-pressed={isVisible} aria-label={isVisible ? 'Ocultar' : 'Mostrar'} onClick={() => setIsVisible((shown) => !shown)}>
          {isVisible ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </TextField>
      {isMaking && <Generator hasValue={Boolean(value)} onMake={onChange} />}
    </>
  )
}

function Generator({ hasValue, onMake }: { hasValue: boolean; onMake: (password: string) => void }) {
  const [isPhrase, setIsPhrase] = useState(false)
  const [length, setLength] = useState(18)
  const [words, setWords] = useState(4)
  const [parts, setParts] = useState({ uppercase: true, numbers: true, symbols: true })

  const make = (next: { isPhrase?: boolean; length?: number; words?: number; parts?: typeof parts } = {}) => {
    const options = { isPhrase, length, words, parts, ...next }
    onMake(options.isPhrase ? makePhrase(options.words) : generateSecurePasswordWithOptions(options.length, options.parts))
  }

  // Al abrirlo con el campo vacío ya propone una.
  const isFirst = useRef(true)
  useLayoutEffect(() => {
    if (isFirst.current && !hasValue) make()
    isFirst.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="c2-generator">
      <div className="c2-chips" role="group" aria-label="Tipo de contraseña">
        {[false, true].map((phrase) => (
          <button
            key={String(phrase)}
            type="button"
            aria-pressed={isPhrase === phrase}
            onClick={() => {
              setIsPhrase(phrase)
              make({ isPhrase: phrase })
            }}
          >
            {phrase ? 'Se puede leer' : 'Al azar'}
          </button>
        ))}
        <button type="button" className="is-main" onClick={() => make()}>
          <RenewIcon />
          Otra
        </button>
      </div>
      <label className="c2-slider">
        <span>{isPhrase ? `${words} palabras` : `${length} caracteres`}</span>
        <input
          type="range"
          min={isPhrase ? 3 : 8}
          max={isPhrase ? 7 : 48}
          value={isPhrase ? words : length}
          onChange={(event) => {
            const value = Number(event.target.value)
            if (isPhrase) setWords(value)
            else setLength(value)
            make(isPhrase ? { words: value } : { length: value })
          }}
        />
      </label>
      {!isPhrase && (
        <div className="c2-chips" role="group" aria-label="Qué lleva">
          {(
            [
              ['uppercase', 'Mayúsculas'],
              ['numbers', 'Números'],
              ['symbols', 'Símbolos'],
            ] as const
          ).map(([part, label]) => (
            <button
              key={part}
              type="button"
              aria-pressed={parts[part]}
              onClick={() => {
                const next = { ...parts, [part]: !parts[part] }
                setParts(next)
                make({ parts: next })
              }}
            >
              {parts[part] && <CheckIcon />}
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
