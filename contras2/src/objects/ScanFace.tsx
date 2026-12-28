import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { FileAttachment } from '../../../src/types'
import { usePicture, type Picture } from '../../../src/core/files/pictures'

interface ScanFaceProps {
  file: FileAttachment
  name: string
  note?: ReactNode
  /** Abierta: el nombre estorba, ya se ve la tarjeta. */
  isLit: boolean
  /** Lo que se ve mientras se descifra, o si no se puede. */
  children: ReactNode
}

/** Una tarjeta de verdad, escaneada, haciendo de cara de su tarjeta. */
export function ScanFace({ file, name, note, isLit, children }: ScanFaceProps) {
  const { picture } = usePicture(file)
  if (!picture) return <>{children}</>
  return (
    <div className="c2-face is-scan">
      <PictureCanvas picture={picture} isMasked={file.isMasked} />
      <span className="c2-sheen" aria-hidden="true" />
      <Label picture={picture} isAway={isLit}>
        <span className="c2-name">{name}</span>
        {note && <span className="c2-key">{note}</span>}
      </Label>
    </div>
  )
}

/** En la pila, lo que asoma es su propia parte de arriba, desenfocada, con el nombre encima. */
function Label({ picture, isAway, children }: { picture: Picture; isAway: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const context = canvas.current?.getContext('2d', { willReadFrequently: true })
    if (!canvas.current || !ref.current || !context) return
    const { width, height } = canvas.current
    context.imageSmoothingQuality = 'high'
    context.drawImage(picture, 0, 0, picture.width, picture.height * TOP, 0, 0, width, height)
    // La tinta, según lo clara que sea: negra sobre un DNI, blanca sobre una tarjeta oscura.
    const { data } = context.getImageData(0, 0, width, height)
    let sum = 0
    for (let i = 0; i < data.length; i += 4) sum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
    ref.current.classList.toggle('is-light', sum / (data.length / 4) > 138)
  }, [picture])
  return (
    <div ref={ref} className={`c2-scan-label${isAway ? ' is-away' : ''}`}>
      <canvas ref={canvas} width={16} height={5} aria-hidden="true" />
      <div className="c2-head">{children}</div>
    </div>
  )
}
const TOP = 0.32

/** Pinta la foto cubriendo su sitio. Tapada, de la parte de los números solo quedan manchas de color. */
export function PictureCanvas({ picture, isMasked, className = '' }: { picture: Picture; isMasked?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    let width = 0
    const draw = () => {
      if (!canvas.clientWidth || canvas.clientWidth === width) return
      width = canvas.clientWidth
      const scale = Math.min(window.devicePixelRatio || 1, 3)
      canvas.width = Math.round(canvas.clientWidth * scale)
      canvas.height = Math.round(canvas.clientHeight * scale)
      const context = canvas.getContext('2d')
      if (!context) return
      context.imageSmoothingQuality = 'high'
      cover(context, picture, canvas.width, canvas.height)
      if (isMasked) smudge(context, canvas)
    }
    draw()
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      canvas.width = 0
    }
  }, [picture, isMasked])
  return <canvas ref={ref} className={`c2-picture-canvas ${className}`} aria-hidden="true" />
}

function cover(context: CanvasRenderingContext2D, picture: Picture, width: number, height: number) {
  const scale = Math.max(width / picture.width, height / picture.height)
  const [w, h] = [picture.width * scale, picture.height * scale]
  context.drawImage(picture, (width - w) / 2, (height - h) / 2, w, h)
}

/** Los números empiezan más abajo de `MASK_FROM`: desde ahí ya no se lee nada. Antes, el borde se difumina. */
const MASK_FROM = 0.32
const MASK_EDGE = 0.12
function smudge(context: CanvasRenderingContext2D, canvas: HTMLCanvasElement) {
  const top = Math.round(canvas.height * (MASK_FROM - MASK_EDGE))
  const small = document.createElement('canvas')
  small.width = 14
  small.height = 6
  const tiny = small.getContext('2d')
  if (!tiny) return
  tiny.imageSmoothingQuality = 'high'
  tiny.drawImage(canvas, 0, top, canvas.width, canvas.height - top, 0, 0, small.width, small.height)
  const patch = document.createElement('canvas')
  patch.width = canvas.width
  patch.height = canvas.height - top
  const soft = patch.getContext('2d')
  if (!soft) return
  soft.imageSmoothingQuality = 'high'
  soft.drawImage(small, 0.5, 0.5, small.width - 1, small.height - 1, 0, 0, patch.width, patch.height)
  const edge = soft.createLinearGradient(0, 0, 0, canvas.height * MASK_EDGE)
  edge.addColorStop(0, 'transparent')
  edge.addColorStop(1, '#000')
  soft.globalCompositeOperation = 'destination-in'
  soft.fillStyle = edge
  soft.fillRect(0, 0, patch.width, patch.height)
  context.drawImage(patch, 0, top)
}
