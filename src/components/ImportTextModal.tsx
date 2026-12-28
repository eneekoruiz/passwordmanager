import { useEffect, useMemo, useState } from 'react'
import { useVault } from '../context/VaultContext'
import { classifyImport, readAccounts } from '../core/importing'
import type { Platform } from '../types'
import { getFriendlyErrorMessage } from '../utils/errors'

interface ImportTextModalProps {
  isOpen: boolean
  onClose: () => void
  onImport: (parsedRows: Array<{ identityEmail: string; platform: Platform }>) => Promise<unknown>
}

/**
 * Trae cuentas de otro gestor o de una lista. Misma lógica compartida que Contras 2
 * (`src/core/importing.ts`): CSV de Apple/Google/Chrome/Firefox/Bitwarden/1Password, tabla TSV
 * o fichas pegadas, con vista previa y clasificación nuevas/repetidas/conflictos antes de guardar.
 */
export function ImportTextModal({ isOpen, onClose, onImport }: ImportTextModalProps) {
  const { identities } = useVault()
  const [text, setText] = useState('')
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // Scrubbing: limpiar el texto sensible al desmontar.
  useEffect(() => {
    return () => {
      setText('')
    }
  }, [])

  const existing = useMemo(() => identities.flatMap(({ platforms }) => platforms), [identities])
  const { fresh, repeated, conflicts, skipped } = useMemo(() => {
    const { accounts, skipped } = readAccounts(text)
    const { fresh, repeated, conflicts } = classifyImport(accounts, existing)
    return { fresh, repeated: repeated.length, conflicts, skipped }
  }, [text, existing])

  if (!isOpen) return null

  const handleProcess = async () => {
    setError(null)
    setSuccess(null)
    if (fresh.length === 0) {
      setError(conflicts.length > 0 ? 'Ninguna cuenta nueva que guardar: las que hay ya las tienes con otra contraseña.' : 'No se encontraron cuentas nuevas para importar.')
      return
    }
    setLoading(true)
    try {
      await onImport(fresh)
      setSuccess(`Importación completada con éxito. Se importaron ${fresh.length} cuentas.`)
      setText('')
      setTimeout(() => {
        onClose()
        setSuccess(null)
      }, 1500)
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'Error al procesar el texto. Verifica el formato.'))
    } finally {
      setLoading(false)
    }
  }

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setSuccess(null)
    if (file.size > 5 * 1024 ** 2) {
      setError('Ese archivo es demasiado grande para ser una lista de cuentas.')
      return
    }
    try {
      setText(await file.text())
      setSelectedFileName(file.name)
    } catch (err) {
      setError(getFriendlyErrorMessage(err, 'No se pudo leer el archivo.'))
    }
  }

  const names = [...new Set(fresh.map(({ platform }) => platform.name))]
  const conflictNames = [...new Set(conflicts.map(({ platform }) => platform.name))]
  const notes = [
    repeated > 0 && `${repeated} ya ${repeated === 1 ? 'la tenías' : 'las tenías'}`,
    skipped > 0 && `${skipped} ${skipped === 1 ? 'fila no es una cuenta' : 'filas no son cuentas'}`,
  ].filter(Boolean)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4">
      <button type="button" className="fixed inset-0 cursor-default outline-none animate-fade-in" onClick={onClose} aria-label="Cerrar modal" />

      <div className="relative z-10 flex max-h-[88vh] w-full max-w-xl flex-col gap-4 overflow-y-auto rounded-2xl border border-black/5 bg-white/80 p-6 text-left shadow-[0_15px_50px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:bg-[#1c1c1e]/95">
        <header className="flex items-center justify-between border-b border-border-subtle pb-3">
          <h2 className="text-base font-semibold text-text-primary">Traer cuentas de otro sitio</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary" aria-label="Cerrar">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </header>

        <p className="text-xs leading-relaxed text-text-secondary">
          Pega una lista, o elige el archivo que te da otro gestor al exportar: Apple, Google, Chrome, Firefox, Bitwarden, 1Password… También vale una tabla de
          Google Docs u Hojas de cálculo. Antes de guardar nada verás lo que se ha entendido.
        </p>

        <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-2xl border border-black/[0.06] bg-white px-4 text-xs font-semibold text-text-primary shadow-sm transition-all hover:-translate-y-0.5 hover:bg-surface-hover dark:bg-white/5">
          <span className="truncate">{selectedFileName ?? 'Elegir el archivo'}</span>
          <span className="rounded-lg bg-surface px-2 py-1 text-[10px] font-bold text-text-secondary">CSV · TSV · TXT</span>
          <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" className="sr-only" onChange={(event) => void handleFileUpload(event.target.files?.[0])} />
        </label>

        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          disabled={loading}
          placeholder={'Netflix\nCorreo: ane@ejemplo.com\nContraseña: …'}
          className="min-h-[180px] w-full resize-y rounded-lg border border-border-subtle bg-surface p-3 font-mono text-base text-text-primary outline-none transition-colors placeholder:text-text-tertiary focus:border-border"
        />

        {text.trim() && (
          <div className="rounded-2xl border border-black/[0.06] bg-surface p-4" aria-live="polite">
            <p className="text-xs leading-relaxed text-text-primary">
              {fresh.length === 0
                ? conflicts.length > 0
                  ? 'Ninguna cuenta nueva que guardar.'
                  : repeated > 0
                    ? 'Ya las tienes todas.'
                    : 'Aquí no veo ninguna cuenta.'
                : `${fresh.length === 1 ? 'Una cuenta' : `${fresh.length} cuentas`}: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` y ${names.length - 4} más` : ''}.`}
            </p>
            {notes.length > 0 && <p className="mt-1 text-[11px] text-text-secondary">{notes.join(', ')}.</p>}
            {conflicts.length > 0 && (
              <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
                {conflicts.length === 1 ? 'Una cuenta ya la tienes con otra contraseña' : `${conflicts.length} cuentas ya las tienes con otra contraseña`} (
                {conflictNames.slice(0, 4).join(', ')}
                {conflictNames.length > 4 ? ` y ${conflictNames.length - 4} más` : ''}): no se importan como duplicadas. Decide cuál es la buena con «Comparar con
                Apple y Google» y actualiza la que toque.
              </p>
            )}
          </div>
        )}

        {error && (
          <p className="text-xs font-medium text-red-600" role="alert">
            {error}
          </p>
        )}
        {success && (
          <p className="text-xs font-medium text-green-600" role="alert">
            {success}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
          <button type="button" onClick={onClose} disabled={loading} className="rounded-lg px-4 py-2 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-hover">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void handleProcess()}
            disabled={loading || fresh.length === 0}
            className="rounded-lg bg-text-primary px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {loading ? 'Guardando…' : 'Guardarlas'}
          </button>
        </div>

        <p className="text-[11px] leading-relaxed text-text-secondary">El archivo que exporta otro gestor lleva tus contraseñas a la vista: bórralo en cuanto acabes.</p>
      </div>
    </div>
  )
}
