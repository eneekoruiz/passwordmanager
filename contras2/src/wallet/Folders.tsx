import type { LocalCategory } from '../../../src/types'
import { PlusIcon, TrashIcon } from '../ui/icons'
import { entryGlow, type Entry } from './entry'

interface FoldersProps {
  folders: LocalCategory[]
  contentsOf: (id: string) => Entry[]
  onOpen: (id: string) => void
  onCreate: () => void
  /** Dentro de una carpeta, también se puede borrar. */
  onDelete?: () => void
}

export function Folders({ folders, contentsOf, onOpen, onCreate, onDelete }: FoldersProps) {
  const sorted = [...folders].sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }))
  return (
    <div className="c2-folders" role="group" aria-label="Carpetas">
      {sorted.map((folder) => {
        const contents = contentsOf(folder.id)
        return (
          <button key={folder.id} type="button" className="c2-folder" onClick={() => onOpen(folder.id)}>
            <span className="c2-folder-shape" aria-hidden="true">
              {contents.slice(0, 3).map((entry) => (
                <i key={entry.id} style={{ background: entryGlow(entry) }} />
              ))}
            </span>
            <strong>{folder.label}</strong>
            <span>{contents.length}</span>
          </button>
        )
      })}
      <button type="button" className="c2-folder is-new" onClick={onCreate}>
        <span className="c2-folder-shape" aria-hidden="true">
          <PlusIcon />
        </span>
        <strong>{onDelete ? 'Subcarpeta' : 'Nueva carpeta'}</strong>
      </button>
      {onDelete && (
        <button type="button" className="c2-folder is-new" onClick={onDelete}>
          <span className="c2-folder-shape" aria-hidden="true">
            <TrashIcon />
          </span>
          <strong>Borrar carpeta</strong>
        </button>
      )}
    </div>
  )
}
