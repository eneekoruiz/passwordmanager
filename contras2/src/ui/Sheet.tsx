import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion, useDragControls } from 'framer-motion'
import { CloseIcon } from './icons'

const RISE = { type: 'spring', stiffness: 330, damping: 36 } as const

interface SheetProps {
  title: string
  /** Para quien no ve el título en grande. Por defecto, el título. */
  label?: string
  onClose: () => void
  children: ReactNode
  /** Junto al título, a la izquierda: volver atrás, por ejemplo. */
  lead?: ReactNode
  size?: 'small' | 'medium'
}

/** Una hoja que sube desde abajo; en pantallas anchas, una ventana centrada. Se monta dentro de AnimatePresence. */
export function Sheet({ title, label = title, onClose, children, lead, size = 'medium' }: SheetProps) {
  const ref = useRef<HTMLDivElement>(null)
  const controls = useDragControls()
  const latest = useRef(onClose)
  latest.current = onClose

  useEffect(() => {
    const before = document.activeElement
    const sheet = ref.current
    if (sheet && !sheet.contains(document.activeElement)) sheet.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isOnTop(sheet)) {
        event.stopImmediatePropagation()
        latest.current()
      }
      if (event.key === 'Tab' && sheet && isOnTop(sheet)) keepInside(event, sheet)
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      // El cursor vuelve a donde estaba, salvo que lo siguiente que se ha abierto ya lo tenga.
      const now = document.activeElement
      if (before instanceof HTMLElement && (!now || now === document.body || sheet?.contains(now))) before.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div className="c2-sheet-root">
      <motion.div className="c2-veil" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
      <motion.div
        ref={ref}
        className={`c2-sheet is-${size}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={RISE}
        drag="y"
        dragListener={false}
        dragControls={controls}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.02, bottom: 0.7 }}
        dragMomentum={false}
        onDragEnd={(_, info) => {
          if (info.offset.y > 110 || info.velocity.y > 650) onClose()
        }}
      >
        <header className="c2-sheet-head" onPointerDown={(event) => controls.start(event)}>
          {lead}
          <h2>{title}</h2>
          <button type="button" className="c2-round is-small" onClick={onClose} aria-label="Cerrar">
            <CloseIcon />
          </button>
        </header>
        <div className="c2-sheet-body">{children}</div>
      </motion.div>
    </div>,
    document.body,
  )
}

function isOnTop(node: HTMLElement | null): boolean {
  const all = document.querySelectorAll('[aria-modal="true"]')
  return all.length > 0 && all[all.length - 1] === node
}

function keepInside(event: KeyboardEvent, sheet: HTMLElement) {
  const items = sheet.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select, textarea, a[href]')
  if (items.length === 0) return
  const [first, last] = [items[0], items[items.length - 1]]
  if (event.shiftKey && (document.activeElement === first || document.activeElement === sheet)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

interface ConfirmProps {
  title: string
  text: string
  action: string
  cancel?: string
  isDanger?: boolean
  isBusy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function Confirm({ title, text, action, cancel = 'Cancelar', isDanger, isBusy, onConfirm, onCancel }: ConfirmProps) {
  return (
    <Sheet title={title} onClose={onCancel} size="small">
      <p className="c2-text">{text}</p>
      <div className="c2-buttons">
        <button type="button" className={`c2-main${isDanger ? ' is-danger' : ''}`} onClick={onConfirm} disabled={isBusy}>
          {isBusy ? 'Un momento…' : action}
        </button>
        <button type="button" className="c2-plain" onClick={onCancel}>
          {cancel}
        </button>
      </div>
    </Sheet>
  )
}
