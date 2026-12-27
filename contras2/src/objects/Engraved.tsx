import { memo, useLayoutEffect, useRef } from 'react'
import { PLATE, engrave, engraveBrand, paint, type Engraving, type Logo, type Motif } from '../core/engraving'
import { place } from './place'

// ---- Las planchas ya calculadas ------------------------------------------------------------
const KEEP = 60
const plates = new Map<string, Engraving>()

function plateFor(seed: string, motif: Motif, logo: Logo | null): Engraving {
  const placed = logo && place(logo)
  const key = `${placed?.id ?? motif}:${seed}`
  const plate = plates.get(key) ?? (placed ? engraveBrand(seed, placed) : engrave(seed, motif))
  plates.delete(key)
  plates.set(key, plate)
  if (plates.size > KEEP) plates.delete(plates.keys().next().value!)
  return plate
}

// ---- El turno de pintar ----------------------------------------------------------------------
// Cada grabado son unos milisegundos: se reparten entre fotogramas para que nada dé tirones.
const BUDGET_MS = 7
const queue = new Set<() => void>()
let frame = 0

function work() {
  const start = performance.now()
  for (const job of queue) {
    queue.delete(job)
    job()
    if (performance.now() - start > BUDGET_MS) break
  }
  frame = queue.size > 0 ? requestAnimationFrame(work) : 0
}

function schedule(job: () => void): () => void {
  queue.add(job)
  frame ||= requestAnimationFrame(work)
  return () => queue.delete(job)
}

/** Los colores del brillo: los de una lámina metálica al girarla. */
const FOIL = ['#ffffff', '#fff1c4', '#ffd3e6', '#cfe6ff', '#d6ffe9', '#ffffff']

interface EngravedProps {
  seed: string
  motif?: Motif
  /** El logotipo que se graba. Con `undefined` se espera a saber cuál es. */
  logo?: Logo | null
  /** Lo que ocupa el texto de abajo, para que el dibujo no lo pise (ver `widthOf`). */
  reserve?: number
  /** Un color, o dos para la impresión en arcoíris de los documentos. */
  ink: string | readonly string[]
  fade?: boolean
  className?: string
}

let ruler: CanvasRenderingContext2D | null = null

/** Lo que ocupa un texto de pie de tarjeta, en las medidas de la plancha. */
export function widthOf(text: string): number {
  ruler ??= document.createElement('canvas').getContext('2d')
  if (!ruler || !text) return 0
  ruler.font = `520 ${(PLATE.width * 0.041).toFixed(1)}px 'Mona Sans', sans-serif`
  return ruler.measureText(text).width
}

export const Engraved = memo(function Engraved({ seed, motif = 'account', logo = null, reserve = 0, ink, fade = true, className = '' }: EngravedProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const colors = typeof ink === 'string' ? ink : ink.join(' ')

  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    let width = 0
    canvas.classList.remove('is-ready')
    let cancel = () => {}
    const draw = () => {
      // En pantallas normales se pinta al doble y se encoge: unas líneas tan finas, a su tamaño, hacen aguas.
      const scale = (width * Math.min(Math.max(window.devicePixelRatio || 1, 2), 3)) / PLATE.width
      canvas.width = Math.round(PLATE.width * scale)
      canvas.height = Math.round(PLATE.height * scale)
      const context = canvas.getContext('2d')
      if (!context) return
      const stops = colors.split(' ')
      let fill: string | CanvasGradient = stops[0]
      if (stops.length > 1) {
        fill = context.createLinearGradient(0, 0, PLATE.width, PLATE.height * 0.6)
        stops.forEach((color, index) => (fill as CanvasGradient).addColorStop(index / (stops.length - 1), color))
      }
      paint(context, plateFor(seed, motif, logo), fill, { scale, fade, reserve, isColorful: stops.length === 1 })
      canvas.classList.add('is-ready')
    }
    const observer = new ResizeObserver(() => {
      if (!canvas.clientWidth || canvas.clientWidth === width) return
      width = canvas.clientWidth
      cancel()
      cancel = schedule(draw)
    })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      cancel()
      // Safari tarda en devolver la memoria de un canvas si no se vacía a mano.
      canvas.width = 0
    }
  }, [seed, motif, logo, reserve, colors, fade])

  return <canvas ref={ref} className={`c2-engraved ${className}`} aria-hidden="true" />
})

/** Las mismas líneas en metal: solo se ven donde les da la luz (ver `.c2-glint`). */
export function Glint(props: Pick<EngravedProps, 'seed' | 'motif' | 'logo' | 'reserve' | 'fade'>) {
  return <Engraved {...props} ink={FOIL} className="c2-glint" />
}
