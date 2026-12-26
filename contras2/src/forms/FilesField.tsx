import { useRef, useState } from 'react'
import { useToast } from '../../../src/components/ui/ToastProvider'
import type { FileAttachment } from '../../../src/types'
import { usePicture } from '../../../src/core/files/pictures'
import { saveFile } from '../../../src/core/files/store'
import type { DraftFiles } from '../../../src/core/files/useDraftFiles'
import { PictureCanvas } from '../objects/ScanFace'
import { SideScanner } from '../scan/SideScanner'
import { ClipIcon, CloseIcon, PlusIcon, ScanIcon } from '../ui/icons'
import { fileSize, fileTitle, useFileViewer } from '../wallet/Files'

const LIMIT_MB = 20

interface FilesFieldProps {
  files: FileAttachment[]
  onChange: (files: FileAttachment[]) => void
  draft: DraftFiles
  /** Si es una tarjeta, se puede escanear por delante y por detrás. */
  card?: { name: string; isMasked: boolean }
}

export function FilesField({ files, onChange, draft, card }: FilesFieldProps) {
  const { showToast } = useToast()
  const { open, busyId, viewer } = useFileViewer()
  const input = useRef<HTMLInputElement>(null)
  const [side, setSide] = useState<'front' | 'back' | null>(null)

  const add = (file: FileAttachment) => {
    draft.add(file)
    // Una cara nueva sustituye a la que hubiera.
    const old = file.role && files.find((other) => other.role === file.role)
    if (old) draft.remove(old)
    onChange([...files.filter((other) => other !== old), file])
  }

  const pick = async (file: File | undefined) => {
    if (!file) return
    if (file.size > LIMIT_MB * 1024 ** 2) return showToast(`${file.name} pesa más de ${LIMIT_MB} MB.`, 'error')
    try {
      add(await saveFile(file, { name: file.name }))
    } catch {
      showToast(`No se pudo guardar ${file.name}.`, 'error')
    }
    if (input.current) input.current.value = ''
  }

  const remove = (file: FileAttachment) => {
    draft.remove(file)
    onChange(files.filter((other) => other !== file))
  }
  const sideOf = (role: 'front' | 'back') => (card && files.find((file) => file.isScan && file.role === role)) || null
  const [front, back] = [sideOf('front'), sideOf('back')]

  return (
    <div className="c2-files">
      {card && (
        <div className="c2-sides">
          <Side title="Por delante" file={front} onScan={() => setSide('front')} onRemove={remove} />
          <Side title="Por detrás" file={back} onScan={() => setSide('back')} onRemove={remove} />
        </div>
      )}
      {files
        .filter((file) => file !== front && file !== back)
        .map((file) => (
          <div key={file.id} className="c2-file">
            <ClipIcon />
            <button type="button" onClick={() => void open(file)} disabled={busyId !== null}>
              {busyId === file.id ? 'Abriendo…' : fileTitle(file)}
              <small>{fileSize(file.size)}</small>
            </button>
            <button type="button" className="c2-tool" onClick={() => remove(file)} aria-label={`Quitar ${fileTitle(file)}`}>
              <CloseIcon />
            </button>
          </div>
        ))}
      <div className="c2-chips">
        <button type="button" className="is-new" onClick={() => input.current?.click()}>
          <PlusIcon />
          Adjuntar archivo
        </button>
      </div>
      <input ref={input} type="file" hidden onChange={(event) => void pick(event.target.files?.[0])} />
      {viewer}
      {side && card && (
        <SideScanner
          role={side}
          name={card.name}
          isMasked={card.isMasked}
          onClose={() => setSide(null)}
          onDone={(file) => {
            setSide(null)
            add(file)
          }}
        />
      )}
    </div>
  )
}

/** El hueco de una cara: se toca para escanearla, y después enseña cómo ha quedado. */
function Side({ title, file, onScan, onRemove }: { title: string; file: FileAttachment | null; onScan: () => void; onRemove: (file: FileAttachment) => void }) {
  const { picture } = usePicture(file)
  return (
    <div>
      <button type="button" className={file ? 'is-done' : undefined} onClick={onScan} aria-label={`${file ? 'Repetir' : 'Escanear'} ${title.toLowerCase()}`}>
        {picture ? <PictureCanvas picture={picture} /> : <ScanIcon />}
      </button>
      <span>
        {title}
        {file && (
          <button type="button" onClick={() => onRemove(file)}>
            Quitar
          </button>
        )}
      </span>
    </div>
  )
}
