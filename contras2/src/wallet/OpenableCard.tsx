import { memo, useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { animate, motion, useReducedMotion } from 'framer-motion'
import { followMotion } from '../hooks/motion'
import type { OnCopy } from '../objects/LocalObject'
import { EntryBack, EntryFront, canTurn, entryLabel, type Entry } from './entry'

const TURN = { type: 'spring', stiffness: 190, damping: 24 } as const
const TURN_MS = 800

interface OpenableCardProps {
  entry: Entry
  isOpen: boolean
  isRevealed: boolean
  onPress: () => void
  onDismiss: () => void
  onCopy: OnCopy
}

/** Una tarjeta de la pila. Abierta se inclina con el dedo, refleja la luz, se da la vuelta y se baja para cerrarla. */
export const OpenableCard = memo(function OpenableCard({ entry, isOpen, isRevealed, onPress, onDismiss, onCopy }: OpenableCardProps) {
  // La cara de atrás (con los secretos) solo existe en el DOM mientras se ve y lo que tarda en girar.
  const [isTurning, setIsTurning] = useState(false)
  useEffect(() => {
    if (isRevealed) {
      setIsTurning(true)
      return
    }
    const timer = window.setTimeout(() => setIsTurning(false), TURN_MS)
    return () => window.clearTimeout(timer)
  }, [isRevealed])
  const showBack = isRevealed || isTurning
  const turns = canTurn(entry)

  return (
    <Draggable isEnabled={isOpen} onDismiss={onDismiss}>
      <Tilt isEnabled={isOpen}>
        <motion.div className={`c2-flip${isOpen || showBack ? ' is-3d' : ''}`} initial={false} animate={{ rotateY: isRevealed ? 180 : 0 }} transition={TURN}>
          <div className="c2-side" inert={isRevealed}>
            <EntryFront entry={entry} isLit={isOpen} />
            <button
              type="button"
              className="c2-cover"
              onClick={onPress}
              disabled={isOpen && !turns}
              aria-label={isOpen ? `Ver datos de ${entryLabel(entry)}` : entryLabel(entry)}
            />
          </div>
          {showBack && (
            <div
              className="c2-side is-back"
              inert={!isRevealed}
              // Para darle la vuelta con el teclado está el botón «Ocultar».
              onClick={(event) => {
                if (!(event.target as Element).closest('button')) onPress()
              }}
            >
              <EntryBack entry={entry} onCopy={onCopy} />
            </div>
          )}
        </motion.div>
      </Tilt>
    </Draggable>
  )
})

const LEAN = 9

/** La tarjeta se inclina hacia donde está el dedo o el ratón, y la luz corre por el grabado. */
function Tilt({ isEnabled, children }: { isEnabled: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const still = useReducedMotion()

  const light = useCallback((x: number, y: number) => {
    ref.current?.style.setProperty('--lx', x.toFixed(3))
    ref.current?.style.setProperty('--ly', y.toFixed(3))
  }, [])

  // Al abrirla, un destello la cruza una vez.
  useEffect(() => {
    if (!isEnabled) return
    if (still) return light(0.3, 0.25)
    const flash = animate(-0.4, 0.74, { duration: 1.15, delay: 0.12, ease: [0.3, 0.1, 0.3, 1], onUpdate: (value) => light(value, 0.15 + value * 0.5) })
    return () => {
      flash.stop()
      light(0.2, 0.2)
    }
  }, [isEnabled, still, light])

  // Y luego sigue los movimientos del móvil, menos mientras hay un dedo encima.
  const isTouched = useRef(false)
  useEffect(() => {
    if (!isEnabled || still) return
    let stop = () => {}
    const timer = window.setTimeout(() => {
      stop = followMotion((x, y) => {
        if (!isTouched.current) light(x, y)
      })
    }, 1300)
    return () => {
      window.clearTimeout(timer)
      stop()
    }
  }, [isEnabled, still, light])

  const lean = (event: PointerEvent) => {
    const node = ref.current
    if (!isEnabled || still || !node) return
    isTouched.current = true
    const box = node.getBoundingClientRect()
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
    const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))
    light(x, y)
    node.style.transform = `rotateX(${((0.5 - y) * LEAN).toFixed(2)}deg) rotateY(${((x - 0.5) * LEAN).toFixed(2)}deg)`
  }
  const rest = () => {
    isTouched.current = false
    if (ref.current) ref.current.style.transform = ''
  }

  return (
    <div ref={ref} className={`c2-tilt${isEnabled ? ' is-3d' : ''}`} onPointerMove={lean} onPointerDown={lean} onPointerUp={rest} onPointerLeave={rest} onPointerCancel={rest}>
      {children}
    </div>
  )
}

/** La tarjeta abierta se puede bajar con el dedo para devolverla a la cartera. */
function Draggable({ isEnabled, onDismiss, children }: { isEnabled: boolean; onDismiss: () => void; children: ReactNode }) {
  const dragged = useRef(false)
  return (
    <motion.div
      className="c2-drag"
      drag={isEnabled ? 'y' : false}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.08, bottom: 0.55 }}
      dragMomentum={false}
      onDragStart={() => {
        dragged.current = true
      }}
      onDragEnd={(_, info) => {
        window.setTimeout(() => {
          dragged.current = false
        }, 0)
        if (info.offset.y > 90 || info.velocity.y > 700) onDismiss()
      }}
      onClickCapture={(event) => {
        // Soltar después de arrastrar no cuenta como toque.
        if (dragged.current) event.stopPropagation()
      }}
    >
      {children}
    </motion.div>
  )
}
