import { useEffect, useState } from 'react'
import type { FileAttachment } from '../../../src/types'
import { openFile, type Access } from './store'
import { useFileAccess } from './useFiles'

export type Picture = HTMLCanvasElement | ImageBitmap

const KEEP = 24
const MAX_SIDE = 1600
/** Fotos ya descifradas, solo en memoria y solo mientras la cartera está abierta. */
const opened = new Map<string, Promise<Picture>>()

export function forgetPictures() {
  opened.clear()
}

/** Se decodifica sin pasar por una URL: la política de seguridad de la app no deja cargar imágenes de `blob:`. */
export async function decode(blob: Blob, maxSide: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('No se pudo preparar la foto.')
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

function load(file: FileAttachment, access: Access): Promise<Picture> {
  const known = opened.get(file.id)
  if (known) {
    opened.delete(file.id)
    opened.set(file.id, known)
    return known
  }
  const picture = openFile(file, access).then((blob) => decode(blob, MAX_SIDE))
  opened.set(file.id, picture)
  picture.catch(() => opened.delete(file.id))
  if (opened.size > KEEP) opened.delete(opened.keys().next().value!)
  return picture
}

export function usePicture(file: FileAttachment | null | undefined): { picture: Picture | null; problem: string | null } {
  const access = useFileAccess()
  const [state, setState] = useState<{ id: string; picture: Picture | null; problem: string | null } | null>(null)
  useEffect(() => {
    if (!file) return
    let isGone = false
    load(file, access).then(
      (picture) => !isGone && setState({ id: file.id, picture, problem: null }),
      (error: unknown) => !isGone && setState({ id: file.id, picture: null, problem: error instanceof Error ? error.message : 'No se pudo abrir la imagen.' }),
    )
    return () => {
      isGone = true
    }
  }, [file, access])
  return state && state.id === file?.id ? state : { picture: null, problem: null }
}
