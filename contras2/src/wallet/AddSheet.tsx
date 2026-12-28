import type { ReactNode } from 'react'
import type { LocalVaultItem } from '../../../src/types'
import { KINDS, KIND_ORDER, createKind, type Kind } from '../../../src/core/local'
import { LocalFront } from '../objects/LocalObject'
import { CameraIcon, FolderIcon, PasteIcon } from '../ui/icons'
import { Sheet } from '../ui/Sheet'

interface AddSheetProps {
  onClose: () => void
  onAccount: () => void
  onIdentity: () => void
  onItem: (kind: Kind) => void
  onScan: () => void
  onFolder: () => void
  onImport: () => void
}

/** Un ejemplar de cada cosa, para enseñarla en pequeño. */
const SAMPLES = Object.fromEntries(
  KIND_ORDER.map((kind) => [kind, { ...createKind(kind), id: `muestra-${kind}`, documentTemplate: 'DNI', ssid: 'muestra', cardNumber: '' } as unknown as LocalVaultItem]),
) as Record<Kind, LocalVaultItem>

export function AddSheet({ onClose, onAccount, onIdentity, onItem, onScan, onFolder, onImport }: AddSheetProps) {
  return (
    <Sheet title="¿Qué quieres guardar?" onClose={onClose}>
      <div className="c2-choices">
        <Choice label="Cuenta" hint="De una web o una app" onSelect={onAccount}>
          <span className="c2-mini-account" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </Choice>
        <Choice label="Identidad" hint="Un correo tuyo" onSelect={onIdentity}>
          <span className="c2-mini-pocket" aria-hidden="true">
            <i />
            <i />
            <b />
          </span>
        </Choice>
        <Choice label="Escanear" hint="Una tarjeta o varias" onSelect={onScan}>
          <span className="c2-mini-scan" aria-hidden="true">
            <i />
            <CameraIcon />
          </span>
        </Choice>
        {KIND_ORDER.map((kind) => (
          <Choice key={kind} label={KINDS[kind].one} hint={KINDS[kind].hint} onSelect={() => onItem(kind)}>
            <span className="c2-object" aria-hidden="true">
              <LocalFront item={SAMPLES[kind]} isLit={false} />
            </span>
          </Choice>
        ))}
      </div>
      <div className="c2-links">
        <button type="button" onClick={onFolder}>
          <FolderIcon />
          Nueva carpeta
        </button>
        <button type="button" onClick={onImport}>
          <PasteIcon />
          Pegar una lista de cuentas
        </button>
      </div>
    </Sheet>
  )
}

function Choice({ label, hint, onSelect, children }: { label: string; hint: string; onSelect: () => void; children: ReactNode }) {
  return (
    <button type="button" className="c2-choice" onClick={onSelect}>
      <span className="c2-choice-art">{children}</span>
      <strong>{label}</strong>
      <span>{hint}</span>
    </button>
  )
}
