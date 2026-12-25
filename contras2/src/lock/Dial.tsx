import { useEffect, useRef, type CSSProperties } from 'react'
import { dialRings, drawRing } from '../core/engraving'
import { followMotion } from '../hooks/motion'

const RINGS = dialRings()
/** Hacia dónde y cuánto gira cada anillo con cada letra. */
const STEPS = [13, -21, 34, -55]

/**
 * La cerradura: una roseta de billete partida en anillos, como el dial de una caja fuerte.
 * Cada letra de la contraseña la gira un poco, sin decir cuál es. El brillo es de holograma: se queda donde está la
 * luz mientras los anillos dan vueltas por debajo.
 */
export function Dial({ turns, state }: { turns: number; state: 'idle' | 'busy' | 'wrong' }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => followMotion((x, y) => ref.current?.style.setProperty('--tilt', `${Math.round((x + y - 0.9) * 150)}deg`)), [])
  return (
    <div ref={ref} className={`c2-dial is-${state}`} style={{ '--turns': turns } as CSSProperties} aria-hidden="true">
      {RINGS.map((_, index) => (
        <span key={index} style={{ transform: `rotate(${turns * STEPS[index]}deg)` }}>
          <Ring index={index} />
        </span>
      ))}
      <i />
    </div>
  )
}

function Ring({ index }: { index: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const draw = () => {
      const size = Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 3))
      const context = canvas.getContext('2d')
      if (!size || !context) return
      canvas.width = canvas.height = size
      drawRing(context, RINGS[index], getComputedStyle(canvas).color, size)
    }
    draw()
    // Cambia de tinta con el tema.
    const observer = new MutationObserver(draw)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [index])
  return <canvas ref={ref} />
}
