import { useRef, useState, type FormEvent } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useVault } from '../../../src/context/VaultContext'
import { TextField } from '../forms/fields'
import { Sheet } from '../ui/Sheet'

/** Antes de enseñar algo secreto, si no hay cara ni huella, se pide la contraseña maestra. */
export function PasswordPrompt() {
  const { isPromptingMasterPassword, resolveMasterPasswordPrompt } = useVault()
  return <AnimatePresence>{isPromptingMasterPassword && <Prompt onDone={resolveMasterPasswordPrompt} />}</AnimatePresence>
}

function Prompt({ onDone }: { onDone: (isAllowed: boolean) => void }) {
  const { verifyCurrentMasterPassword } = useVault()
  const [password, setPassword] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [isWrong, setIsWrong] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setIsBusy(true)
    await new Promise((resolve) => window.setTimeout(resolve, 40))
    const isRight = await verifyCurrentMasterPassword(password).catch(() => false)
    if (isRight) return onDone(true)
    setIsBusy(false)
    setIsWrong(true)
    form.current?.querySelector('input')?.select()
  }

  return (
    <Sheet title="Confirma que eres tú" onClose={() => onDone(false)} size="small">
      <form ref={form} onSubmit={(event) => void submit(event)}>
        <TextField
          label="Contraseña maestra"
          type="password"
          value={password}
          onChange={(value) => {
            setPassword(value)
            setIsWrong(false)
          }}
          autoFocus
          note={isWrong ? <span className="c2-strength is-bad">No es esa. Prueba otra vez.</span> : undefined}
        />
        <div className="c2-buttons">
          <button type="submit" className="c2-main" disabled={isBusy || !password}>
            {isBusy ? 'Comprobando…' : 'Continuar'}
          </button>
        </div>
      </form>
    </Sheet>
  )
}
