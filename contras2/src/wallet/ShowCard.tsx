import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { useToast } from '../../../src/components/ui/ToastProvider'
import type { FileAttachment } from '../../../src/types'
import { openFile } from '../../../src/core/files/store'
import { usePicture, type Picture } from '../../../src/core/files/pictures'
import { useFileAccess } from '../../../src/core/files/useFiles'
import { CloseIcon, ShareIcon, ThemeIcon, TurnIcon } from '../ui/icons'
import { savePicture } from './Files'

const KEY = 'contras2.showOn'

interface ShowCardProps {
  name: string
  /** La cara, el dorso y lo que haya, en orden. */
  pictures: FileAttachment[]
  /** De cuándo es: «Del 3 mar 2016 al…». */
  note?: string
  onClose: () => void
}

/** Para enseñársela a alguien: la imagen de verdad, a toda pantalla, sobre blanco o sobre negro. */
export function ShowCard({ name, pictures, note, onClose }: ShowCardProps) {
  const access = useFileAccess()
  const { showToast } = useToast()
  const [index, setIndex] = useState(0)
  const [isWhite, setIsWhite] = useState(() => window.localStorage.getItem(KEY) !== 'black')
  const file = pictures[Math.min(index, pictures.length - 1)]
  const { picture, problem } = usePicture(file)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    ref.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  // Que no se apague la pantalla mientras la miran.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let isGone = false
    void navigator.wakeLock?.request('screen').then(
      (held) => (isGone ? void held.release() : (lock = held)),
      () => {},
    )
    return () => {
      isGone = true
      void lock?.release().catch(() => {})
    }
  }, [])

  const share = async () => {
    try {
      await savePicture(await openFile(file, access), `${name}.jpg`)
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'No se pudo compartir la imagen.', 'error')
    }
  }

  return createPortal(
    <motion.div
      ref={ref}
      className={`c2-stage-show ${isWhite ? 'is-white' : 'is-black'}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${name}, para enseñar`}
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      <header>
        <button type="button" className="c2-round" onClick={onClose} aria-label="Cerrar">
          <CloseIcon />
        </button>
        <span>
          <button
            type="button"
            className="c2-round"
            onClick={() => {
              window.localStorage.setItem(KEY, isWhite ? 'black' : 'white')
              setIsWhite(!isWhite)
            }}
            aria-label={isWhite ? 'Poner el fondo negro' : 'Poner el fondo blanco'}
          >
            <ThemeIcon />
          </button>
          <button type="button" className="c2-round" onClick={() => void share()} aria-label="Compartir o guardar la imagen" disabled={!picture}>
            <ShareIcon />
          </button>
        </span>
      </header>
      {picture ? <Big picture={picture} isScan={Boolean(file.isScan)} label={`${name}, ${index === 0 ? 'por delante' : 'por detrás'}`} onTap={() => setIndex((index + 1) % pictures.length)} /> : <p className="c2-stage-text">{problem ?? 'Descifrando…'}</p>}
      <footer>
        {pictures.length > 1 && (
          <button type="button" className="c2-pill" onClick={() => setIndex((index + 1) % pictures.length)}>
            <TurnIcon />
            {pictures.length === 2 ? 'Dar la vuelta' : `${index + 1} de ${pictures.length}`}
          </button>
        )}
        <p>
          <strong>{name}</strong>
          {note && <span>{note}</span>}
        </p>
      </footer>
    </motion.div>,
    document.body,
  )
}

/** Lo más grande que quepa: en un móvil de pie, tumbada. */
function Big({ picture, isScan, label, onTap }: { picture: Picture; isScan: boolean; label: string; onTap: () => void }) {
  const frame = useRef<HTMLButtonElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState<{ width: number; height: number; isTurned: boolean } | null>(null)
  const ratio = picture.width / picture.height

  useLayoutEffect(() => {
    const node = frame.current
    if (!node) return
    const measure = () => {
      const fit = (w: number, h: number) => Math.min(w, h * ratio)
      const [w, h] = [node.clientWidth, node.clientHeight]
      const isTurned = fit(h, w) > fit(w, h) * 1.15
      const width = isTurned ? fit(h, w) : fit(w, h)
      setSize({ width, height: width / ratio, isTurned })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [ratio])

  useLayoutEffect(() => {
    const node = canvas.current
    if (!node || !size) return
    const scale = Math.min(window.devicePixelRatio || 1, 3)
    node.width = Math.min(picture.width, Math.round(size.width * scale))
    node.height = Math.round(node.width / ratio)
    const context = node.getContext('2d')
    if (!context) return
    context.imageSmoothingQuality = 'high'
    context.drawImage(picture, 0, 0, node.width, node.height)
  }, [picture, size, ratio])

  return (
    <button ref={frame} type="button" className="c2-big" onClick={onTap} aria-label={label}>
      {size && <canvas ref={canvas} style={{ width: size.width, height: size.height, borderRadius: isScan ? size.width * 0.037 : 0, transform: size.isTurned ? 'rotate(90deg)' : undefined }} />}
    </button>
  )
}
