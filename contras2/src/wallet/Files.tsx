import { useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import type { FileAttachment } from '../../../src/types'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { openFile } from '../files/store'
import { useFileAccess } from '../files/useFiles'
import { ClipIcon } from '../ui/icons'
import { ShowCard } from './ShowCard'

const ROLES = { front: 'Por delante', back: 'Por detrás', main: 'Página principal' }

export const fileTitle = (file: FileAttachment) => (file.role ? ROLES[file.role] : file.name)
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const [value, unit] = bytes < 1024 ** 2 ? [bytes / 1024, 'KB'] : [bytes / 1024 ** 2, 'MB']
  return `${value.toLocaleString('es-ES', { maximumFractionDigits: 1 })} ${unit}`
}
const isPicture = (type: string) => type.startsWith('image/') && type !== 'image/svg+xml'

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Con el menú de compartir del móvil si lo hay; si no, se descarga. */
export async function savePicture(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] })
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
    }
  }
  download(blob, name)
}

/** Las imágenes se ven aquí mismo; lo demás se descarga ya descifrado. */
export function useFileViewer() {
  const access = useFileAccess()
  const { showToast } = useToast()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [shown, setShown] = useState<FileAttachment | null>(null)

  const open = async (file: FileAttachment) => {
    if (isPicture(file.mimeType)) return setShown(file)
    setBusyId(file.id)
    try {
      download(await openFile(file, access), file.name)
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo abrir el archivo. Comprueba la conexión.'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const viewer = <AnimatePresence>{shown && <ShowCard name={shown.name} pictures={[shown]} onClose={() => setShown(null)} />}</AnimatePresence>
  return { open, busyId, viewer }
}

export function FileRows({ files }: { files: FileAttachment[] }) {
  const { open, busyId, viewer } = useFileViewer()
  return (
    <>
      {files.map((file) => (
        <button key={file.id} type="button" className="c2-row" onClick={() => void open(file)} disabled={busyId !== null}>
          <span className="c2-row-label">{busyId === file.id ? 'Abriendo…' : fileSize(file.size)}</span>
          <span className="c2-row-value">{fileTitle(file)}</span>
          <span className="c2-row-icon">
            <ClipIcon />
          </span>
        </button>
      ))}
      {viewer}
    </>
  )
}
