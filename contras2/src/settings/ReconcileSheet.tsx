import { useMemo, useState } from 'react'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import { readAccounts } from '../../../src/core/importing'
import {
  SOURCE_LABELS,
  entriesFromImported,
  entriesFromVault,
  formatReconcileReport,
  reconcile,
  type ReconcileEntry,
  type ReconcileReport,
  type SourceId,
} from '../../../src/core/reconcile'
import { Chips, Toggle } from '../forms/fields'
import { Sheet } from '../ui/Sheet'
import { downloadBlob } from '../ui/download'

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

/**
 * Compara Contraseñas de Apple y de Google contra esta bóveda, solo en este dispositivo.
 * Los CSV se leen en memoria, no se enseñan, no se guardan y no se sincronizan; el informe
 * que sale de aquí no lleva contraseñas ni semillas del segundo paso.
 */
export default function ReconcileSheet({ onClose }: { onClose: () => void }) {
  const { identities } = useVault()
  const { showToast } = useToast()
  const [loaded, setLoaded] = useState<Partial<Record<'apple' | 'google', Loaded>>>({})
  const [report, setReport] = useState<ReconcileReport | null>(null)
  const [onlyProblems, setOnlyProblems] = useState(true)
  const [maskUsernames, setMaskUsernames] = useState(true)

  const vaultEntries = useMemo(() => entriesFromVault(identities), [identities])
  const canCompare = Boolean(loaded.apple || loaded.google)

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

  const compare = () => {
    setReport(reconcile(loaded.apple?.entries ?? null, loaded.google?.entries ?? null, vaultEntries))
  }

  const forget = () => {
    setLoaded({})
    setReport(null)
  }

  const download = () => {
    if (!report) return
    const text = formatReconcileReport(report, { maskUsernames })
    downloadBlob(new Blob([text], { type: 'text/markdown;charset=utf-8' }), 'reconciliacion-contrasenas.md')
  }

  const shown = report ? report.accounts.filter((account) => !onlyProblems || account.needsReview) : []

  return (
    <Sheet title="Comparar con Apple y Google" onClose={onClose}>
      <p className="c2-text">
        Exporta el CSV de Contraseñas de Apple y el del gestor de Google y elígelos aquí. La comparación se hace en este dispositivo, contra tu bóveda
        desbloqueada ({vaultEntries.length} {vaultEntries.length === 1 ? 'cuenta' : 'cuentas'}): nada se guarda, nada se sincroniza y el informe no lleva
        contraseñas.
      </p>

      {(['apple', 'google'] as const).map((source) => (
        <div key={source}>
          <label className="c2-pick">
            {loaded[source] ? `Cambiar el CSV de ${SOURCE_LABELS[source]}` : `Elegir el CSV de ${SOURCE_LABELS[source]}`}
            <input type="file" accept=".csv,text/csv" onChange={(event) => void read(source, event.target.files?.[0])} />
          </label>
          {loaded[source] && (
            <p className="c2-small" aria-live="polite">
              {SOURCE_LABELS[source]}: {loaded[source].entries.length} cuentas leídas de {loaded[source].fileName}
              {loaded[source].skipped > 0 ? `, ${loaded[source].skipped} filas no eran cuentas` : ''}.
            </p>
          )}
        </div>
      ))}

      <button type="button" className="c2-main" disabled={!canCompare} onClick={compare}>
        Comparar
      </button>
      {canCompare && (
        <button type="button" className="c2-pill" onClick={forget}>
          Olvidar los CSV cargados
        </button>
      )}

      {report && (
        <>
          <div className="c2-ask" aria-live="polite">
            <p>
              {report.summary.accounts} cuentas comparadas: {report.summary.matching} coinciden en todos, {report.summary.passwordConflicts} con conflicto de
              contraseña, {report.summary.missingSomewhere} ausentes en algún gestor, {report.summary.duplicated} duplicadas dentro de un gestor y{' '}
              {report.summary.withoutPassword} sin contraseña.
            </p>
            <p className="c2-small">
              Esto solo compara: no cambia ninguna contraseña ni borra nada. Las passkeys no viajan en los CSV, así que una cuenta sin contraseña puede estar
              perfectamente bien.
            </p>
          </div>

          <Chips<'problems' | 'all'>
            label="Qué enseñar"
            options={[
              { value: 'problems', label: `Solo para revisar (${report.summary.needsReview})` },
              { value: 'all', label: 'Todas' },
            ]}
            isOn={(value) => (value === 'problems') === onlyProblems}
            onPress={(value) => setOnlyProblems(value === 'problems')}
          />

          <div className="c2-group">
            {shown.slice(0, 200).map((account, index) => (
              <div key={`${account.domain}-${account.username}-${index}`} className="c2-ask">
                <p>
                  <strong>{account.name}</strong>
                  {account.domain ? ` (${account.domain})` : ''} — {account.username || 'sin usuario'}
                </p>
                <p className="c2-small">
                  {report.compared
                    .map(
                      (source: SourceId) =>
                        `${SOURCE_LABELS[source]}: ${account.sources[source].present ? (account.sources[source].count > 1 ? `${account.sources[source].count} entradas` : 'sí') : 'no'}`,
                    )
                    .join(' · ')}
                </p>
                <p className="c2-small">
                  Contraseña: {account.passwordStatus}. Segundo paso: {account.totpStatus}. Notas: {account.notesStatus}.
                  {account.issues.length > 0 &&
                    ` Revisar: ${account.issues
                      .map((issue) => ISSUE_LABELS[issue] ?? (issue.startsWith('duplicado-en-') ? `duplicada en ${SOURCE_LABELS[issue.slice(13) as SourceId]}` : issue.startsWith('ausente-en-') ? `ausente en ${SOURCE_LABELS[issue.slice(11) as SourceId]}` : issue))
                      .join('; ')}.`}
                </p>
              </div>
            ))}
            {shown.length === 0 && <p className="c2-text">Nada que revisar: todo coincide.</p>}
            {shown.length > 200 && <p className="c2-small">Se enseñan las primeras 200; el informe descargado lleva todas.</p>}
          </div>

          <Toggle
            label="Tapar los usuarios en el informe"
            note="Dominio y usuario ya dicen mucho de tus cuentas."
            isOn={maskUsernames}
            onChange={setMaskUsernames}
          />
          <button type="button" className="c2-main" onClick={download}>
            Descargar el informe sin contraseñas
          </button>
        </>
      )}

      <p className="c2-small">
        Los CSV que exportan Apple y Google llevan tus contraseñas a la vista: bórralos en cuanto acabes, también de la papelera o de «Recientemente
        eliminado».
      </p>
    </Sheet>
  )
}
