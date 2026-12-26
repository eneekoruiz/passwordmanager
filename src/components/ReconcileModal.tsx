import { useMemo, useState } from 'react'
import { useVault } from '../context/VaultContext'
import { readAccounts } from '../core/importing'
import {
  SOURCE_LABELS,
  entriesFromImported,
  entriesFromVault,
  formatReconcileReport,
  reconcile,
  type ReconcileEntry,
  type ReconcileReport,
  type SourceId,
} from '../core/reconcile'
import { useToast } from './ui/ToastProvider'

interface Loaded {
  entries: ReconcileEntry[]
  skipped: number
  fileName: string
}

const ISSUE_LABELS: Record<string, string> = {
  'conflicto-contraseña': 'contraseñas distintas entre gestores',
  'sin-contraseña': 'sin contraseña: probable passkey o entrar con otra cuenta',
  'totp-difiere': 'el segundo paso no coincide',
  'dominio-inferido': 'dominio inferido del nombre, revisar a mano',
}

function issueLabel(issue: string): string {
  if (ISSUE_LABELS[issue]) return ISSUE_LABELS[issue]
  if (issue.startsWith('duplicado-en-')) return `duplicada en ${SOURCE_LABELS[issue.slice(13) as SourceId]}`
  if (issue.startsWith('ausente-en-')) return `ausente en ${SOURCE_LABELS[issue.slice(11) as SourceId]}`
  return issue
}

/**
 * Compara Contraseñas de Apple y de Google contra esta bóveda, solo en este dispositivo.
 * Misma lógica compartida que Contras 2 (`src/core/reconcile.ts`): los CSV se leen en memoria,
 * no se enseñan, no se guardan y no se sincronizan; el informe no lleva contraseñas ni semillas.
 */
export function ReconcileModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { identities } = useVault()
  const { showToast } = useToast()
  const [loaded, setLoaded] = useState<Partial<Record<'apple' | 'google', Loaded>>>({})
  const [report, setReport] = useState<ReconcileReport | null>(null)
  const [onlyProblems, setOnlyProblems] = useState(true)
  const [maskUsernames, setMaskUsernames] = useState(true)

  const vaultEntries = useMemo(() => entriesFromVault(identities), [identities])
  const canCompare = Boolean(loaded.apple || loaded.google)

  if (!isOpen) return null

  const read = async (source: 'apple' | 'google', file: File | undefined) => {
    if (!file) return
    if (file.size > 5 * 1024 ** 2) return showToast('Ese archivo es demasiado grande para ser una exportación de contraseñas.', 'error')
    // El texto del CSV solo vive en esta variable: se parsea y se suelta, nunca se pinta ni se guarda.
    const text = await file.text()
    const { accounts, skipped } = readAccounts(text)
    if (accounts.length === 0) return showToast('Ahí no veo cuentas. ¿Es el CSV que exporta ese gestor?', 'error')
    setLoaded((before) => ({ ...before, [source]: { entries: entriesFromImported(accounts), skipped, fileName: file.name } }))
    setReport(null)
  }

  const compare = () => setReport(reconcile(loaded.apple?.entries ?? null, loaded.google?.entries ?? null, vaultEntries))

  const forget = () => {
    setLoaded({})
    setReport(null)
  }

  const download = () => {
    if (!report) return
    const blob = new Blob([formatReconcileReport(report, { maskUsernames })], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'reconciliacion-contrasenas.md'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const shown = report ? report.accounts.filter((account) => !onlyProblems || account.needsReview) : []

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/20 p-4 backdrop-blur-sm">
      <button type="button" className="fixed inset-0 cursor-default outline-none" onClick={onClose} aria-label="Cerrar modal" />
      <div className="relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col gap-4 overflow-y-auto rounded-2xl border border-black/5 bg-white/90 p-6 text-left shadow-[0_15px_50px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:bg-[#1c1c1e]/95">
        <header className="flex items-center justify-between border-b border-border-subtle pb-3">
          <h2 className="text-base font-semibold text-text-primary">Comparar con Apple y Google</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary" aria-label="Cerrar">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </header>

        <p className="text-xs leading-relaxed text-text-secondary">
          Exporta el CSV de Contraseñas de Apple y el del gestor de Google y elígelos aquí. La comparación se hace en este dispositivo, contra tu bóveda
          desbloqueada ({vaultEntries.length} {vaultEntries.length === 1 ? 'cuenta' : 'cuentas'}): nada se guarda, nada se sincroniza y el informe no lleva
          contraseñas.
        </p>

        {(['apple', 'google'] as const).map((source) => (
          <div key={source} className="space-y-1">
            <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-2xl border border-black/[0.06] bg-white px-4 text-xs font-semibold text-text-primary shadow-sm transition-all hover:bg-surface-hover dark:bg-white/5">
              <span className="truncate">{loaded[source] ? `Cambiar el CSV de ${SOURCE_LABELS[source]}` : `Elegir el CSV de ${SOURCE_LABELS[source]}`}</span>
              <span className="rounded-lg bg-surface px-2 py-1 text-[10px] font-bold text-text-secondary">.CSV</span>
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => void read(source, event.target.files?.[0])} />
            </label>
            {loaded[source] && (
              <p className="text-[11px] text-text-secondary" aria-live="polite">
                {SOURCE_LABELS[source]}: {loaded[source].entries.length} cuentas leídas de {loaded[source].fileName}
                {loaded[source].skipped > 0 ? `, ${loaded[source].skipped} filas no eran cuentas` : ''}.
              </p>
            )}
          </div>
        ))}

        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!canCompare} onClick={compare} className="rounded-lg bg-text-primary px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50">
            Comparar
          </button>
          {canCompare && (
            <button type="button" onClick={forget} className="rounded-lg px-4 py-2 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-hover">
              Olvidar los CSV cargados
            </button>
          )}
        </div>

        {report && (
          <>
            <div className="rounded-2xl border border-black/[0.06] bg-surface p-4" aria-live="polite">
              <p className="text-xs leading-relaxed text-text-primary">
                {report.summary.accounts} cuentas comparadas: {report.summary.matching} coinciden en todos, {report.summary.passwordConflicts} con conflicto de
                contraseña, {report.summary.missingSomewhere} ausentes en algún gestor, {report.summary.duplicated} duplicadas dentro de un gestor y{' '}
                {report.summary.withoutPassword} sin contraseña.
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
                Esto solo compara: no cambia ninguna contraseña ni borra nada. Las passkeys no viajan en los CSV, así que una cuenta sin contraseña puede estar
                perfectamente bien.
              </p>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-text-primary">
              <input type="checkbox" checked={onlyProblems} onChange={(event) => setOnlyProblems(event.target.checked)} className="h-4 w-4 accent-slate-950" />
              Solo para revisar ({report.summary.needsReview})
            </label>

            <div className="space-y-2">
              {shown.slice(0, 200).map((account, index) => (
                <div key={`${account.domain}-${account.username}-${index}`} className="rounded-2xl border border-black/[0.06] bg-surface p-3">
                  <p className="text-xs font-semibold text-text-primary">
                    {account.name}
                    {account.domain ? ` (${account.domain})` : ''} — {account.username || 'sin usuario'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-text-secondary">
                    {report.compared
                      .map((source: SourceId) => `${SOURCE_LABELS[source]}: ${account.sources[source].present ? (account.sources[source].count > 1 ? `${account.sources[source].count} entradas` : 'sí') : 'no'}`)
                      .join(' · ')}
                  </p>
                  <p className="mt-0.5 text-[11px] text-text-secondary">
                    Contraseña: {account.passwordStatus}. Segundo paso: {account.totpStatus}. Notas: {account.notesStatus}.
                    {account.issues.length > 0 && ` Revisar: ${account.issues.map(issueLabel).join('; ')}.`}
                  </p>
                </div>
              ))}
              {shown.length === 0 && <p className="text-xs text-text-secondary">Nada que revisar: todo coincide.</p>}
              {shown.length > 200 && <p className="text-[11px] text-text-secondary">Se enseñan las primeras 200; el informe descargado lleva todas.</p>}
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-text-primary">
              <input type="checkbox" checked={maskUsernames} onChange={(event) => setMaskUsernames(event.target.checked)} className="h-4 w-4 accent-slate-950" />
              Tapar los usuarios en el informe
            </label>
            <button type="button" onClick={download} className="self-start rounded-lg bg-text-primary px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90">
              Descargar el informe sin contraseñas
            </button>
          </>
        )}

        <p className="text-[11px] leading-relaxed text-text-secondary">
          Los CSV que exportan Apple y Google llevan tus contraseñas a la vista: bórralos en cuanto acabes, también de la papelera o de «Recientemente eliminado».
        </p>
      </div>
    </div>
  )
}
