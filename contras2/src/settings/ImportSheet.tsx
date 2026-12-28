import { useMemo, useState } from 'react'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { classifyImport, readAccounts } from '../../../src/core/importing'
import { AreaField } from '../forms/fields'
import { Sheet } from '../ui/Sheet'

/** Trae cuentas de otro gestor o de una lista. Enseña lo que ha entendido antes de guardar nada. */
export default function ImportSheet({ onClose }: { onClose: () => void }) {
  const { identities, importMassiveAccounts } = useVault()
  const { showToast } = useToast()
  const [text, setText] = useState('')
  const [isBusy, setIsBusy] = useState(false)

  const existing = useMemo(() => identities.flatMap(({ platforms }) => platforms), [identities])
  const { fresh, repeated, conflicts, skipped } = useMemo(() => {
    const { accounts, skipped } = readAccounts(text)
    const { fresh, repeated, conflicts } = classifyImport(accounts, existing)
    return { fresh, repeated: repeated.length, conflicts, skipped }
  }, [text, existing])

  const read = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 5 * 1024 ** 2) return showToast('Ese archivo es demasiado grande para ser una lista de cuentas.', 'error')
    setText(await file.text())
  }
  const save = async () => {
    setIsBusy(true)
    try {
      await importMassiveAccounts(fresh)
      showToast(fresh.length === 1 ? 'Una cuenta guardada.' : `${fresh.length} cuentas guardadas.`, 'success')
      onClose()
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudieron guardar.'), 'error')
      setIsBusy(false)
    }
  }

  const names = [...new Set(fresh.map(({ platform }) => platform.name))]
  const conflictNames = [...new Set(conflicts.map(({ platform }) => platform.name))]
  const notes = [repeated > 0 && `${repeated} ya ${repeated === 1 ? 'la tenías' : 'las tenías'}`, skipped > 0 && `${skipped} ${skipped === 1 ? 'fila no es una cuenta' : 'filas no son cuentas'}`].filter(Boolean)

  return (
    <Sheet title="Traer cuentas" onClose={onClose}>
      <p className="c2-text">Pega una lista, o elige el archivo que te da otro gestor al exportar: Chrome, iCloud, Firefox, Bitwarden, 1Password…</p>
      <label className="c2-pick">
        Elegir el archivo
        <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" onChange={(event) => void read(event.target.files?.[0])} />
      </label>
      <AreaField label="O pégala aquí" value={text} onChange={setText} placeholder={'Netflix\nCorreo: ane@ejemplo.com\nContraseña: …'} isCode />
      {text.trim() && (
        <div className="c2-ask" aria-live="polite">
          <p>
            {fresh.length === 0
              ? conflicts.length > 0
                ? 'Ninguna cuenta nueva que guardar.'
                : repeated > 0
                  ? 'Ya las tienes todas.'
                  : 'Aquí no veo ninguna cuenta.'
              : `${fresh.length === 1 ? 'Una cuenta' : `${fresh.length} cuentas`}: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` y ${names.length - 4} más` : ''}.`}
          </p>
          {notes.length > 0 && <p className="c2-small">{notes.join(', ')}.</p>}
          {conflicts.length > 0 && (
            <p className="c2-small">
              {conflicts.length === 1 ? 'Una cuenta ya la tienes con otra contraseña' : `${conflicts.length} cuentas ya las tienes con otra contraseña`} (
              {conflictNames.slice(0, 4).join(', ')}
              {conflictNames.length > 4 ? ` y ${conflictNames.length - 4} más` : ''}): no se importan como duplicadas. Decide cuál es la buena con «Comparar con
              Apple y Google» y actualiza la que toque.
            </p>
          )}
        </div>
      )}
      <button type="button" className="c2-main" disabled={isBusy || fresh.length === 0} onClick={() => void save()}>
        {isBusy ? 'Guardando…' : 'Guardarlas'}
      </button>
      <p className="c2-small">El archivo que exporta otro gestor lleva tus contraseñas a la vista: bórralo en cuanto acabes.</p>
    </Sheet>
  )
}
