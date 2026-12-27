/**
 * Lee el icono de una web como si fuera el logotipo de una marca: separa el dibujo del fondo, lo pasa a trazos
 * y decide de qué color es la tarjeta.
 */
import type { BrandColors } from './brandColors'
import { contrast } from './color'
import type { Logo } from './engraving'
import { trace, type Grid } from './outline'

/** El icono se lee a este tamaño, en puntos por lado. */
export const ICON_SIDE = 128

export interface Icon {
  /** El dibujo: de un trazo o, si así no se entiende, de uno por color. */
  logo: Logo
  /** El mismo dibujo para la cabecera, si en pequeño y de un solo color se reconoce. */
  mark: string | null
  colors: BrandColors
}

type Rgb = readonly [number, number, number]
interface Cluster {
  color: Rgb
  share: number
}

const apart = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const vividness = (color: Rgb) => (Math.max(...color) - Math.min(...color)) / 255
const lightness = (color: Rgb) => (color[0] * 0.299 + color[1] * 0.587 + color[2] * 0.114) / 255
const hex = (color: Rgb) => `#${color.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`

/** Los colores que más pesan, de más a menos. `weigh` dice cuánto cuenta cada punto. */
function clustersOf(pixels: Uint8ClampedArray, weigh: (index: number) => number): Cluster[] {
  const buckets = new Map<number, [r: number, g: number, b: number, weight: number]>()
  let total = 0
  for (let i = 0; i < pixels.length / 4; i += 1) {
    const weight = weigh(i)
    if (weight <= 0) continue
    const [r, g, b] = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]]
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const bucket = buckets.get(key) ?? [0, 0, 0, 0]
    bucket[0] += r * weight
    bucket[1] += g * weight
    bucket[2] += b * weight
    bucket[3] += weight
    buckets.set(key, bucket)
    total += weight
  }
  const groups: { sum: [number, number, number]; weight: number; color: Rgb }[] = []
  for (const [r, g, b, weight] of [...buckets.values()].sort((x, y) => y[3] - x[3])) {
    const color: Rgb = [r / weight, g / weight, b / weight]
    const group = groups.find((other) => apart(other.color, color) < 52)
    if (!group) groups.push({ sum: [r, g, b], weight, color })
    else {
      group.sum = [group.sum[0] + r, group.sum[1] + g, group.sum[2] + b]
      group.weight += weight
    }
  }
  return groups.map(({ sum, weight }) => ({ color: sum.map((value) => value / weight) as unknown as Rgb, share: weight / total })).sort((a, b) => b.share - a.share)
}

/** `pixels`: los de un cuadrado de `ICON_SIDE`, en RGBA. Devuelve `null` si no hay nada que dibujar. */
export function readIcon(pixels: Uint8ClampedArray): Icon | null {
  const side = ICON_SIDE
  const alpha = (i: number) => pixels[i * 4 + 3] / 255
  const isSolid = (x: number, y: number) => x >= 0 && y >= 0 && x < side && y < side && alpha(y * side + x) > 0.5
  const isDeep = (i: number, depth: number) => {
    const [x, y] = [i % side, Math.floor(i / side)]
    return isSolid(x - depth, y) && isSolid(x + depth, y) && isSolid(x, y - depth) && isSolid(x, y + depth)
  }
  let solid = 0
  let [left, top, right, bottom] = [side, side, 0, 0]
  for (let i = 0; i < side * side; i += 1) {
    const [x, y] = [i % side, Math.floor(i / side)]
    if (!isSolid(x, y)) continue
    solid += 1
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  if (solid < side * side * 0.02) return null

  // Si la figura es maciza, lo que manda en su borde es el fondo, y el dibujo va dentro. En un cuadrado
  // lleno se miran las esquinas, porque el dibujo puede llegar a los lados.
  const isFull = solid > side * side * 0.97
  const fill = solid / ((right - left + 1) * (bottom - top + 1))
  const isCorner = (i: number) => Math.min(i % side, side - 1 - (i % side)) + Math.min(Math.floor(i / side), side - 1 - Math.floor(i / side)) < 14
  const [rim] = isFull ? clustersOf(pixels, (i) => (isCorner(i) ? 1 : 0)) : clustersOf(pixels, (i) => (isDeep(i, 2) && !isDeep(i, 7) ? 1 : 0))
  const [most] = clustersOf(pixels, alpha)
  const base = fill > 0.5 && rim !== undefined && rim.share > 0.6 ? rim : null
  const outline = Float32Array.from({ length: side * side }, (_, i) => alpha(i))
  const inside = (color: Rgb, depth: number) =>
    outline.map((_, i) => (isDeep(i, depth) ? Math.min(1, Math.max(0, (apart([pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]], color) - 26) / 70)) : 0))
  const amount = (mask: Float32Array) => mask.reduce((sum, value) => sum + value, 0) / solid
  let mask = base ? inside(base.color, isFull ? 1 : 3) : outline
  // Si la figura es maciza y casi toda de un color, ese color es el fondo aunque el borde sea de otro.
  if (!base && fill > 0.7 && most.share > 0.4 && most.share < 0.8) {
    const detail = inside(most.color, 0)
    if (amount(detail) > 0.05) mask = detail
  }
  const isBlank = base !== null && amount(mask) < 0.012
  if (isBlank) {
    if (isFull) return null
    mask = outline
  }
  const inks = isBlank ? [rim] : clustersOf(pixels, (i) => (mask[i] > 0.6 ? mask[i] : 0))
  const layers = isBlank ? [] : flatColors(pixels, mask, base?.color)
  if (layers.length > 2) return inColors(pixels, mask, layers, base?.color ?? (mask === outline ? null : most.color))

  const ground = base && lightness(base.color) < 0.86 ? base.color : null
  const vivid = inks.filter(({ color, share }) => share > 0.09 && vividness(color) > 0.24)
  const card = ground ?? vivid[0]?.color ?? (inks[0] && lightness(inks[0].color) < 0.86 ? inks[0].color : ([70, 78, 88] as const))
  const second = vivid.find(({ color }) => apart(color, card) > 110 && vividness(color) > 0.34)
  const path = trace(fitted(mask, frameOf(mask)), 0.5, 24 / side)
  if (!path) return null
  return {
    logo: { width: 24, height: 24, pieces: [{ path }] },
    mark: path.split('M').length <= 26 ? path : null,
    colors: [hex(card), null, second && hex(second.color)],
  }
}

/**
 * Los colores de verdad del dibujo. En un icono pequeño los bordes son mezclas de dos colores, que no cuentan:
 * se reconocen porque nunca hay dos puntos seguidos iguales y porque están en la línea que une a otros dos.
 */
function flatColors(pixels: Uint8ClampedArray, mask: Float32Array, ground?: Rgb): Cluster[] {
  const colorAt = (i: number): Rgb => [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]]
  const isFlat = (i: number) => [-2, 2, -2 * ICON_SIDE, 2 * ICON_SIDE].every((step) => mask[i + step] > 0.6 && apart(colorAt(i), colorAt(i + step)) < 24)
  const found = clustersOf(pixels, (i) => (mask[i] > 0.6 && isFlat(i) ? 1 : 0)).filter(({ share }) => share > 0.05)
  const all = [...found.map(({ color }) => color), ...(ground ? [ground] : [])]
  const isBlend = (color: Rgb) =>
    all.some((a) => all.some((b) => a !== b && a !== color && b !== color && apart(a, color) + apart(color, b) < apart(a, b) * 1.03))
  return found.filter(({ color }) => !isBlend(color))
}

const PAPER: BrandColors = ['#ffffff', '#e8ebef']

/** Un logotipo de varios colores: cada uno con su trazo, sobre una tarjeta en la que se distingan todos. */
function inColors(pixels: Uint8ClampedArray, mask: Float32Array, layers: readonly Cluster[], ground: Rgb | null): Icon | null {
  const palette = layers.slice(0, 6).map(({ color }) => color)
  const nearest = mask.map((value, i) => {
    if (value < 0.5) return -1
    const color: Rgb = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]]
    return palette.reduce((best, other, index) => (apart(other, color) < apart(palette[best], color) ? index : best), 0)
  })
  const frame = frameOf(mask)
  const pieces = palette.flatMap((color, index) => {
    const path = trace(fitted(softened(nearest.map((value) => (value === index ? 1 : 0))), frame), 0.5, 24 / ICON_SIDE)
    return path ? [{ path, color: hex(color) }] : []
  })
  if (!pieces.length) return null

  const main = palette.find((color) => vividness(color) > 0.24) ?? palette[0]
  const dark: BrandColors = [hex(main.map((value) => value * 0.3 + 12) as unknown as Rgb), null]
  const worst = ([color]: BrandColors) => Math.min(...pieces.map((piece) => contrast(piece.color, color)))
  const card: BrandColors = ground && lightness(ground) < 0.86 ? [hex(ground), null] : worst(dark) > Math.min(1.9, worst(PAPER)) ? dark : PAPER
  return { logo: { width: 24, height: 24, pieces }, mark: null, colors: card }
}

/** Suaviza los escalones de un recorte hecho punto a punto. */
function softened(mask: Float32Array): Float32Array {
  const side = ICON_SIDE
  return mask.map((_, i) => {
    let sum = 0
    for (const dy of [-side, 0, side]) for (const dx of [-1, 0, 1]) sum += mask[i + dy + dx] ?? 0
    return sum / 9
  })
}

type Frame = readonly [left: number, top: number, span: number]

/** El cuadrado que ocupa el dibujo: muchos iconos dejan medio dedo de aire alrededor. */
function frameOf(mask: Float32Array): Frame {
  const side = ICON_SIDE
  let [left, top, right, bottom] = [side, side, 0, 0]
  mask.forEach((value, i) => {
    if (value < 0.5) return
    left = Math.min(left, i % side)
    right = Math.max(right, i % side)
    top = Math.min(top, Math.floor(i / side))
    bottom = Math.max(bottom, Math.floor(i / side))
  })
  const span = Math.max(right - left, bottom - top) + 2
  return [(left + right) / 2 - span / 2, (top + bottom) / 2 - span / 2, span]
}

/** Amplía ese cuadrado hasta que llene la rejilla. */
function fitted(mask: Float32Array, [x0, y0, span]: Frame): Grid {
  const side = ICON_SIDE
  const zoom = span / side
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= side || y >= side ? 0 : mask[y * side + x])
  const data = mask.map((_, i) => {
    const [x, y] = [x0 + (i % side) * zoom, y0 + Math.floor(i / side) * zoom]
    const [cx, cy] = [Math.floor(x), Math.floor(y)]
    const [u, v] = [x - cx, y - cy]
    return (at(cx, cy) * (1 - u) + at(cx + 1, cy) * u) * (1 - v) + (at(cx, cy + 1) * (1 - u) + at(cx + 1, cy + 1) * u) * v
  })
  return { width: side, height: side, data }
}
