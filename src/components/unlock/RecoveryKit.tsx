import { Field } from './Field'

const PROMISES = {
  masterPassword: 'Mi contraseña maestra no se puede recuperar.',
  seedSaved: 'He guardado la frase en un sitio seguro.',
  totalLoss: 'Si pierdo las dos cosas, pierdo mis contraseñas para siempre.',
}
export type Promises = Record<keyof typeof PROMISES, boolean>

interface RecoveryKitProps {
  words: string[]
  isSaved: boolean
  isChecking: boolean
  asked: number[]
  answers: Record<number, string>
  promises: Promises
  onCopy: () => void
  onDownload: () => void
  onChecking: (isChecking: boolean) => void
  onAnswer: (index: number, word: string) => void
  onPromise: (key: keyof Promises, isMade: boolean) => void
}

/** La frase que recupera la bóveda: se guarda y se comprueba antes de crearla. */
export function RecoveryKit({ words, isSaved, isChecking, asked, answers, promises, onCopy, onDownload, onChecking, onAnswer, onPromise }: RecoveryKitProps) {
  return (
    <section className="unlock-kit">
      <h2>{isChecking ? 'Comprobemos que la tienes' : 'Tu frase de recuperación'}</h2>
      {isChecking ? (
        <>
          {asked.map((index) => (
            <Field key={index} label={`Palabra número ${index + 1}`} value={answers[index] ?? ''} onChange={(event) => onAnswer(index, event.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} />
          ))}
          <div className="unlock-promises">
            {(Object.keys(PROMISES) as (keyof Promises)[]).map((key) => (
              <label key={key}>
                <input type="checkbox" checked={promises[key]} onChange={(event) => onPromise(key, event.target.checked)} />
                {PROMISES[key]}
              </label>
            ))}
          </div>
          <button type="button" className="unlock-link" onClick={() => onChecking(false)}>
            Volver a ver la frase
          </button>
        </>
      ) : (
        <>
          <p>Si olvidas la contraseña maestra, es la única forma de recuperar la bóveda. Guárdala fuera de este dispositivo.</p>
          <ol>
            {words.map((word, index) => (
              <li key={`${word}-${index}`}>{word}</li>
            ))}
          </ol>
          <div className="unlock-pair">
            <button type="button" className="unlock-other" onClick={onCopy}>
              {isSaved ? 'Copiada' : 'Copiar'}
            </button>
            <button type="button" className="unlock-other" onClick={onDownload}>
              Descargar
            </button>
          </div>
          <button type="button" className="unlock-main" disabled={!isSaved} onClick={() => onChecking(true)}>
            Ya la he guardado
          </button>
        </>
      )}
    </section>
  )
}
