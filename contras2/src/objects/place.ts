import { BOX, FIELD, type Logo, type Placed } from '../core/engraving'
import { distances } from '../core/outline'

/** Cuánto tapa el logotipo cada punto de un lienzo, de 0 a 1. */
function coverOf(logo: Logo, width: number, height: number, transform: [number, number, number, number, number, number]): Float32Array {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.setTransform(...transform)
  for (const { path } of logo.pieces) context.fill(new Path2D(path))
  const { data } = context.getImageData(0, 0, width, height)
  return Float32Array.from({ length: width * height }, (_, i) => data[i * 4 + 3] / 255)
}

function cached<T>(make: (logo: Logo) => T): (logo: Logo) => T {
  const known = new WeakMap<Logo, { value: T }>()
  return (logo) => {
    const { value } = known.get(logo) ?? { value: make(logo) }
    known.set(logo, { value })
    return value
  }
}

/** Lo que ocupa de verdad: muchos logotipos no llenan su caja. */
const boundsOf = cached((logo) => {
  const side = 72
  const fit = side / Math.max(logo.width, logo.height)
  let [left, top, right, bottom] = [side, side, 0, 0]
  coverOf(logo, side, side, [fit, 0, 0, fit, 0, 0]).forEach((cover, i) => {
    if (cover < 0.2) return
    left = Math.min(left, i % side)
    right = Math.max(right, (i % side) + 1)
    top = Math.min(top, Math.floor(i / side))
    bottom = Math.max(bottom, Math.floor(i / side) + 1)
  })
  return { left: left / fit, top: top / fit, right: right / fit, bottom: bottom / fit }
})

/** «Zara», «Uber»: el logotipo es la palabra entera, y en pequeño no se lee. */
export function isWord(logo: Logo): boolean {
  const { left, top, right, bottom } = boundsOf(logo)
  const letters = logo.pieces.reduce((sum, { path }) => sum + (path.match(/m/gi)?.length ?? 0), 0)
  return letters > 3 && right - left > (bottom - top) * 1.8
}

let count = 0

/** Coloca el logotipo en su hueco de la plancha y mide a qué distancia le queda todo lo demás. */
export const place = cached((logo): Placed & { id: number } => {
  const { left, top, right, bottom } = boundsOf(logo)
  const scale = Math.min(BOX.width / (right - left), BOX.height / (bottom - top))
  const x = BOX.right - right * scale
  const y = BOX.middle - ((top + bottom) / 2) * scale
  const { step, margin, width, height } = FIELD
  const zoom = scale / step
  const data = coverOf(logo, width, height, [zoom, 0, 0, zoom, (x + margin) / step + 0.5, (y + margin) / step + 0.5])
  return { id: (count += 1), logo, x, y, scale, away: distances({ width, height, data }) }
})
