import { ratioOf, type Pixels, type Point, type Quad } from './detect'

/** Ancho de una tarjeta a 300 puntos por pulgada: se lee hasta la letra pequeña. */
export const SCAN_WIDTH = 1012
const CARD = 85.6 / 53.98

/** Si se parece a una tarjeta, medidas de tarjeta. Si no (una página de pasaporte), las suyas. */
export function sizeFor(quad: Quad): { width: number; height: number } {
  const ratio = ratioOf(quad)
  return { width: SCAN_WIDTH, height: Math.round(SCAN_WIDTH / (Math.abs(ratio / CARD - 1) < 0.1 ? CARD : Math.min(2.2, Math.max(1, ratio)))) }
}

/** La transformación que lleva el rectángulo de salida (0–1) al cuadrilátero de la foto. */
function homography([a, b, c, d]: Quad): (u: number, v: number) => Point {
  const [dx1, dx2, sx] = [b.x - c.x, d.x - c.x, a.x - b.x + c.x - d.x]
  const [dy1, dy2, sy] = [b.y - c.y, d.y - c.y, a.y - b.y + c.y - d.y]
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9
  const g = (sx * dy2 - dx2 * sy) / det
  const h = (dx1 * sy - sx * dy1) / det
  return (u, v) => {
    const w = g * u + h * v + 1
    return { x: ((b.x - a.x + g * b.x) * u + (d.x - a.x + h * d.x) * v + a.x) / w, y: ((b.y - a.y + g * b.y) * u + (d.y - a.y + h * d.y) * v + a.y) / w }
  }
}

/** Recorta la tarjeta y la endereza. */
export function flatten(source: Pixels, quad: Quad, width: number, height: number): Pixels {
  const { data, width: sw, height: sh } = source
  const out = new Uint8ClampedArray(width * height * 4)
  const at = homography(quad)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const point = at((x + 0.5) / width, (y + 0.5) / height)
      const px = Math.min(sw - 1.001, Math.max(0, point.x - 0.5))
      const py = Math.min(sh - 1.001, Math.max(0, point.y - 0.5))
      const [x0, y0] = [px | 0, py | 0]
      const [fx, fy] = [px - x0, py - y0]
      const i = (y0 * sw + x0) * 4
      const below = i + (y0 < sh - 1 ? sw * 4 : 0)
      const right = x0 < sw - 1 ? 4 : 0
      const to = (y * width + x) * 4
      for (let channel = 0; channel < 3; channel += 1) {
        const top = data[i + channel] * (1 - fx) + data[i + right + channel] * fx
        const bottom = data[below + channel] * (1 - fx) + data[below + right + channel] * fx
        out[to + channel] = top * (1 - fy) + bottom * fy
      }
      out[to + 3] = 255
    }
  return { data: out, width, height }
}

/** Una foto con poca luz sale gris: estira la luz hasta donde da la foto, sin cambiar los colores. */
export function brighten({ data, width, height }: Pixels): Pixels {
  const counts = new Uint32Array(256)
  for (let i = 0; i < data.length; i += 16) counts[Math.round(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114)] += 1
  const total = data.length / 16
  const level = (part: number) => {
    let sum = 0
    for (let value = 0; value < 256; value += 1) {
      sum += counts[value]
      if (sum >= total * part) return value
    }
    return 255
  }
  const [low, high] = [Math.min(40, level(0.005)), Math.max(150, level(0.985))]
  const gain = Math.min(1.7, 250 / Math.max(1, high - low))
  if (gain < 1.04 && low < 6) return { data, width, height }
  const curve = Uint8ClampedArray.from({ length: 256 }, (_, value) => (value - low) * gain)
  const out = new Uint8ClampedArray(data)
  for (let i = 0; i < out.length; i += 4) for (let channel = 0; channel < 3; channel += 1) out[i + channel] = curve[data[i + channel]]
  return { data: out, width, height }
}
