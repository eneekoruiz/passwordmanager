import { useState, type FormEvent } from 'react'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import type { Identity, LocalCategory } from '../../../src/types'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { generateId } from '../../../src/utils/id'
import { identityMatchesEmail } from '../../../src/utils/identity'
import { folderList } from '../../../src/core/local'
import { SelectField, TextField, Toggle } from '../forms/fields'
import { Sheet } from '../ui/Sheet'

const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim())

export function NewIdentitySheet({ onClose, onCreated }: { onClose: () => void; onCreated: (identity: Identity) => void }) {
  const { identities, addIdentity } = useVault()
  const { showToast } = useToast()
  const [email, setEmail] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const existing = identities.find((identity) => identityMatchesEmail(identity, email))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (existing) return onCreated(existing)
    if (!isEmail(email)) return showToast('Escribe un correo completo, como ane@ejemplo.com.', 'error')
    setIsBusy(true)
    try {
      onCreated(await addIdentity(email.trim()))
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo crear la identidad.'), 'error')
      setIsBusy(false)
    }
  }

  return (
    <Sheet title="Nueva identidad" onClose={onClose} size="small">
      <form onSubmit={(event) => void submit(event)}>
        <p className="c2-text">Una identidad es un correo con el que te registras en sitios. Sus cuentas van juntas en el mismo tarjetero.</p>
        <TextField label="Correo" type="email" value={email} onChange={setEmail} placeholder="ane@ejemplo.com" autoFocus inputMode="email" note={existing ? 'Ya la tienes.' : undefined} />
        <div className="c2-buttons">
          <button type="submit" className="c2-main" disabled={!email.trim() || isBusy}>
            {existing ? 'Abrirla' : isBusy ? 'Creando…' : 'Crear identidad'}
          </button>
        </div>
      </form>
    </Sheet>
  )
}

export function NewFolderSheet({
  folders,
  parentId,
  onClose,
  onCreated,
}: {
  folders: LocalCategory[]
  parentId: string | null
  onClose: () => void
  onCreated: (folder: LocalCategory) => void
}) {
  const { saveLocalCategory } = useVault()
  const { showToast } = useToast()
  const [label, setLabel] = useState('')
  const [inside, setInside] = useState(parentId ?? '')
  const [isLocalOnly, setIsLocalOnly] = useState(false)
  const [isBusy, setIsBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const now = new Date().toISOString()
    const folder: LocalCategory = { id: `custom-${generateId()}`, label: label.trim(), type: 'SECURE_NOTE', custom: true, createdAt: now, updatedAt: now, parentId: inside || undefined, isLocalOnly }
    setIsBusy(true)
    try {
      await saveLocalCategory(folder)
      onCreated(folder)
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo crear la carpeta.'), 'error')
      setIsBusy(false)
    }
  }

  return (
    <Sheet title="Nueva carpeta" onClose={onClose} size="small">
      <form onSubmit={(event) => void submit(event)}>
        <TextField label="Nombre" value={label} onChange={setLabel} placeholder="Coche, Uni, Casa…" autoFocus />
        {folders.length > 0 && (
          <SelectField
            label="Dentro de"
            value={inside}
            onChange={setInside}
            options={[{ value: '', label: 'Ninguna, va suelta' }, ...folderList(folders).map(({ folder, depth }) => ({ value: folder.id, label: `${'\u2003'.repeat(depth)}${folder.label}` }))]}
          />
        )}
        <Toggle label="Solo en este dispositivo" note="La carpeta no se sube a la nube." isOn={isLocalOnly} onChange={setIsLocalOnly} />
        <div className="c2-buttons">
          <button type="submit" className="c2-main" disabled={!label.trim() || isBusy}>
            {isBusy ? 'Creando…' : 'Crear carpeta'}
          </button>
        </div>
      </form>
    </Sheet>
  )
}
