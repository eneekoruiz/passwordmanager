import { useMemo, useRef } from 'react'
import type { FileAttachment } from '../../../src/types'
import { bringHome, deleteFile } from './store'
import { useFileAccess } from './useFiles'

/**
 * Los archivos mientras se edita algo. Los que se quitan no se borran hasta guardar, y los que se añaden
 * se borran si al final no se guarda: salir sin guardar deja todo como estaba.
 */
export function useDraftFiles() {
  const access = useFileAccess()
  const added = useRef<FileAttachment[]>([])
  const removed = useRef<FileAttachment[]>([])

  return useMemo(() => {
    const discard = (files: FileAttachment[]) => void Promise.allSettled(files.map((file) => deleteFile(file, access)))
    return {
      add: (file: FileAttachment) => void added.current.push(file),
      remove: (file: FileAttachment) => void removed.current.push(file),
      /** Lo que se va a guardar. Si es «solo en este dispositivo», antes salen de la nube. */
      settle: (files: FileAttachment[], isLocalOnly: boolean) => (isLocalOnly ? bringHome(files, access) : Promise.resolve(files)),
      saved: () => discard(removed.current),
      cancelled: () => discard(added.current),
      discard,
    }
  }, [access])
}

export type DraftFiles = ReturnType<typeof useDraftFiles>
