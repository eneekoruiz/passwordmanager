import { useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import type { LocalVaultItem } from '../../../src/types'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { localName } from '../../../src/core/local'
import { dropVersion, otherFiles, pastVersions, picturesOf, restore, shortSpan, spanText, type Renewable, type Version } from '../../../src/core/versions'
import { deleteFile } from '../../../src/core/files/store'
import { useFileAccess } from '../../../src/core/files/useFiles'
import { LocalFront } from '../objects/LocalObject'
import { ExpandIcon, HistoryIcon, PlusIcon, TrashIcon } from '../ui/icons'
import { Confirm, Sheet } from '../ui/Sheet'
import { FileRows } from './Files'
import { ShowCard } from './ShowCard'

/** La tarjeta tal y como era: con su foto, o con el dibujo si no se guardó ninguna. */
const asItWas = (item: Renewable, version: Version) =>
  ({
    ...item,
    attachments: version.attachments,
    pastVersions: [],
    ...(item.type === 'PAPERWORK' ? { period: version.period } : item.type === 'FINANCE' ? { expiry: version.expiry, cardNumber: version.cardNumber ?? '' } : { hasExpiry: Boolean(version.expiry), expiryDate: version.expiry }),
  }) as LocalVaultItem

/** Todos los que ha habido, con las fechas en que se tuvo cada uno. */
export function Versions({ item, onAdd }: { item: Renewable; onAdd: () => void }) {
  const versions = pastVersions(item)
  const [open, setOpen] = useState<string | null>(null)
  const shown = versions.find((version) => version.id === open)
  return (
    <section className="c2-rows">
      <h2>{versions.length > 0 ? 'Los de antes' : 'Historial'}</h2>
      <div className="c2-versions">
        {versions.map((version) => (
          <button key={version.id} type="button" className="c2-version" onClick={() => setOpen(version.id)} aria-label={`${localName(item)}, ${spanText(version)}`}>
            <span className="c2-object">
              <LocalFront item={asItWas(item, version)} isLit={false} />
            </span>
            <span>{shortSpan(version)}</span>
          </button>
        ))}
        <button type="button" className="c2-version is-new" onClick={onAdd}>
          <span className="c2-object">
            <PlusIcon />
          </span>
          <span>{versions.length > 0 ? 'Añadir otro antiguo' : 'Añadir uno antiguo'}</span>
        </button>
      </div>
      <AnimatePresence>{shown && <VersionSheet key={shown.id} item={item} version={shown} onClose={() => setOpen(null)} />}</AnimatePresence>
    </section>
  )
}

function VersionSheet({ item, version, onClose }: { item: Renewable; version: Version; onClose: () => void }) {
  const { saveLocalItem } = useVault()
  const access = useFileAccess()
  const { showToast } = useToast()
  const [isShowing, setIsShowing] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const pictures = picturesOf(version.attachments)
  const span = spanText(version)

  const save = async (next: LocalVaultItem, done: string) => {
    setIsBusy(true)
    try {
      await saveLocalItem(next)
      showToast(done, 'success')
      onClose()
      return true
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo guardar.'), 'error')
      setIsBusy(false)
      return false
    }
  }

  return (
    <Sheet title={span} onClose={onClose}>
      <button type="button" className="c2-version is-large" onClick={() => setIsShowing(true)} disabled={pictures.length === 0} aria-label="Ver la imagen en grande">
        <span className="c2-object">
          <LocalFront item={asItWas(item, version)} isLit />
        </span>
      </button>
      <div className="c2-buttons">
        {pictures.length > 0 && (
          <button type="button" className="c2-main" onClick={() => setIsShowing(true)}>
            <ExpandIcon />
            Enseñar
          </button>
        )}
        <button type="button" className="c2-plain is-lined" disabled={isBusy} onClick={() => void save(restore(item, version.id), 'Vuelve a ser la actual. La otra está en el historial.')}>
          <HistoryIcon />
          Volver a ponerla como la actual
        </button>
        <button type="button" className="c2-plain is-danger" disabled={isBusy} onClick={() => setIsDeleting(true)}>
          <TrashIcon />
          Borrar del historial
        </button>
      </div>
      {otherFiles(version.attachments).length > 0 && (
        <section className="c2-rows">
          <h2>Archivos</h2>
          <FileRows files={otherFiles(version.attachments)} />
        </section>
      )}
      <AnimatePresence>
        {isShowing && <ShowCard name={localName(item)} pictures={pictures} note={span} onClose={() => setIsShowing(false)} />}
        {isDeleting && (
          <Confirm
            title="¿Borrarla del historial?"
            text={`${localName(item)}, ${span}. Se borra con sus fotos y no se puede deshacer.`}
            action="Borrar"
            isDanger
            isBusy={isBusy}
            onCancel={() => setIsDeleting(false)}
            onConfirm={async () => {
              const files = version.attachments
              // Primero sale de la bóveda; si luego falla borrar el archivo, solo queda uno cifrado que ya nadie puede abrir.
              if (await save(dropVersion(item, version.id), 'Borrada del historial.')) void Promise.allSettled(files.map((file) => deleteFile(file, access)))
            }}
          />
        )}
      </AnimatePresence>
    </Sheet>
  )
}
