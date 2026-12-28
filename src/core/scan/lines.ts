import type { Point, Quad } from './detect'

/*
 * La otra manera de encontrar tarjetas: por sus lados. Una tarjeta negra en una mesa negra no se separa por color,
 * pero deja cuatro bordes flojos que siguen rectos un buen trecho. Se buscan rectas (transformada de Hough), se parten
 * en tramos y se prueban de cuatro en cuatro.
 */

const ANGLES = 120
const STEP = 180 / ANGLES
const RHO = 2

interface Edge extends Point {
  /** Hacia dónde cambia el color, en grados de 0 a 180, y cuánto destaca de lo que tiene alrededor. */
  angle: number
  weight: number
}
interface Segment {
  p: Point
  /** Dirección, de largo uno. */
  d: Point
  from: number
  to: number
}
export interface LineQuad {
  quad: Quad
  /** Qué parte de sus lados se ve de verdad. */
  cover: number
}

/** Media de cada punto con sus vecinos, para saber qué es normal en esa zona de la foto. */
function around(values: Float32Array, width: number, height: number, radius: number): Float32Array {
  const pass = (from: Float32Array, long: number, lines: number, at: (line: number, i: number) => number) => {
    const to = new Float32Array(from.length)
    for (let line = 0; line < lines; line += 1) {
      let sum = 0
      for (let i = -radius; i <= radius; i += 1) sum += from[at(line, Math.min(long - 1, Math.max(0, i)))]
      for (let i = 0; i < long; i += 1) {
        to[at(line, i)] = sum / (radius * 2 + 1)
        sum += from[at(line, Math.min(long - 1, i + radius + 1))] - from[at(line, Math.max(0, i - radius))]
      }
    }
    return to
  }
  return pass(pass(values, width, height, (y, x) => y * width + x), height, width, (x, y) => y * width + x)
}

/** Los bordes, afinados a un punto de grosor y medidos según lo tranquila que es su zona. */
function edges(planes: Float32Array[], width: number, height: number): Edge[] {
  const size = new Float32Array(width * height)
  const [gx, gy] = [new Float32Array(size.length), new Float32Array(size.length)]
  for (const plane of planes)
    for (let y = 1; y < height - 1; y += 1)
      for (let x = 1; x < width - 1; x += 1) {
        const i = y * width + x
        const [dx, dy] = [plane[i + 1] - plane[i - 1], plane[i + width] - plane[i - width]]
        const value = Math.hypot(dx, dy)
        if (value > size[i]) [size[i], gx[i], gy[i]] = [value, dx, dy]
      }
  const usual = around(size, width, height, Math.round(Math.max(width, height) * 0.035))
  const found: Edge[] = []
  for (let y = 2; y < height - 2; y += 1)
    for (let x = 2; x < width - 2; x += 1) {
      const i = y * width + x
      const weight = size[i] / (usual[i] + 1.4)
      if (weight < 0.9) continue
      const [ux, uy] = [Math.round(gx[i] / size[i]), Math.round(gy[i] / size[i])]
      if (size[i] < size[i + ux + uy * width] || size[i] <= size[i - ux - uy * width]) continue
      found.push({ x, y, weight: Math.min(2.6, weight), angle: ((Math.atan2(gy[i], gx[i]) * 180) / Math.PI + 180) % 180 })
    }
  return found
}

const turnBetween = (a: number, b: number) => {
  const turn = Math.abs(a - b) % 180
  return Math.min(turn, 180 - turn)
}

function segments(points: Edge[], width: number, height: number): Segment[] {
  const long = Math.max(width, height)
  const reach = Math.ceil(Math.hypot(width, height) / RHO)
  const votes = new Float32Array(ANGLES * reach * 2)
  const trig = Array.from({ length: ANGLES }, (_, k) => [Math.cos((k * STEP * Math.PI) / 180), Math.sin((k * STEP * Math.PI) / 180)])
  for (const { x, y, angle, weight } of points) {
    const near = Math.round(angle / STEP)
    for (let by = -3; by <= 3; by += 1) {
      const k = (near + by + ANGLES) % ANGLES
      votes[k * reach * 2 + Math.round((x * trig[k][0] + y * trig[k][1]) / RHO) + reach] += weight
    }
  }

  const peaks: { k: number; rho: number; votes: number }[] = []
  for (let k = 0; k < ANGLES; k += 1)
    for (let rho = 3; rho < reach * 2 - 3; rho += 1) {
      const value = votes[k * reach * 2 + rho]
      if (value < long * 0.07) continue
      let isTop = true
      for (let dk = -3; dk <= 3 && isTop; dk += 1) {
        const other = k + dk
        // Al dar la vuelta (0° y 180°), la distancia cambia de signo.
        const [row, flip] = other < 0 ? [other + ANGLES, true] : other >= ANGLES ? [other - ANGLES, true] : [other, false]
        for (let dr = -2; dr <= 2; dr += 1) {
          if (dk === 0 && dr === 0) continue
          const at = flip ? 2 * reach - (rho + dr) : rho + dr
          if (at >= 0 && at < reach * 2 && votes[row * reach * 2 + at] > value) {
            isTop = false
            break
          }
        }
      }
      if (isTop) peaks.push({ k, rho: (rho - reach) * RHO, votes: value })
    }
  peaks.sort((a, b) => b.votes - a.votes)

  const found: Segment[] = []
  for (const { k, rho } of peaks.slice(0, 90)) {
    const [nx, ny] = trig[k]
    const close = points.filter((point) => Math.abs(point.x * nx + point.y * ny - rho) < 3 && turnBetween(point.angle, k * STEP) < 13)
    const along = close.map((point) => ({ point, t: point.x * -ny + point.y * nx })).sort((a, b) => a.t - b.t)
    let start = 0
    for (let i = 1; i <= along.length; i += 1) {
      if (i < along.length && along[i].t - along[i - 1].t < long * 0.035) continue
      const run = along.slice(start, i)
      start = i
      const [from, to] = [run[0].t, run[run.length - 1].t]
      if (to - from < long * 0.06 || run.length < (to - from) * 0.38) continue
      found.push(settle(run.map(({ point }) => point)))
    }
  }
  return found
}

/** La recta que mejor pasa por esos puntos. */
function settle(points: Edge[]): Segment {
  const total = points.reduce((sum, { weight }) => sum + weight, 0)
  const p = { x: points.reduce((sum, { x, weight }) => sum + x * weight, 0) / total, y: points.reduce((sum, { y, weight }) => sum + y * weight, 0) / total }
  let [xx, xy, yy] = [0, 0, 0]
  for (const { x, y, weight } of points) {
    xx += weight * (x - p.x) ** 2
    xy += weight * (x - p.x) * (y - p.y)
    yy += weight * (y - p.y) ** 2
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy)
  const d = { x: Math.cos(angle), y: Math.sin(angle) }
  const ts = points.map(({ x, y }) => (x - p.x) * d.x + (y - p.y) * d.y)
  return { p, d, from: Math.min(...ts), to: Math.max(...ts) }
}

const cut = (a: Segment, b: Segment): Point | null => {
  const det = a.d.x * b.d.y - a.d.y * b.d.x
  if (Math.abs(det) < 0.3) return null
  const t = ((b.p.x - a.p.x) * b.d.y - (b.p.y - a.p.y) * b.d.x) / det
  return { x: a.p.x + a.d.x * t, y: a.p.y + a.d.y * t }
}

/**
 * Qué parte del lado entre dos esquinas se ve, sumando todos los tramos que caen encima. Se descuenta lo que sigue de
 * largo al pasar la esquina: el lado de una tarjeta se acaba ahí, la veta de la madera no.
 */
function coverOf(all: Segment[], a: Point, b: Point): number {
  const long = Math.hypot(b.x - a.x, b.y - a.y)
  const d = { x: (b.x - a.x) / long, y: (b.y - a.y) / long }
  const spans: [number, number][] = []
  for (const { p, d: way, from, to } of all) {
    const [x, y] = [p.x - a.x, p.y - a.y]
    const away = x * d.y - y * d.x
    const lean = way.x * d.y - way.y * d.x
    if (Math.abs(away + lean * from) > 3 || Math.abs(away + lean * to) > 3) continue
    const at = x * d.x + y * d.y
    const run = way.x * d.x + way.y * d.y
    spans.push(run > 0 ? [at + run * from, at + run * to] : [at + run * to, at + run * from])
  }
  spans.sort((one, two) => one[0] - two[0])
  let [seen, over, reached] = [0, 0, -long * 0.25]
  for (const [from, to] of spans) {
    const start = Math.max(from, reached)
    if (to <= start) continue
    seen += Math.max(0, Math.min(to, long) - Math.max(start, 0))
    over += Math.max(0, Math.min(to, 0) - start) + Math.max(0, Math.min(to, long * 1.25) - Math.max(start, long))
    reached = to
  }
  return seen / long - Math.max(0, over / long - 0.03)
}

/** Cuadriláteros con pinta de tarjeta, del que más se ve al que menos. */
export function quadsFromLines(planes: Float32Array[], width: number, height: number): LineQuad[] {
  const all = segments(edges(planes, width, height), width, height)
  const least = Math.min(width, height) * 0.1

  const pairs: { a: Segment; b: Segment; gap: number; d: Point }[] = []
  for (let i = 0; i < all.length; i += 1)
    for (let j = i + 1; j < all.length; j += 1) {
      const [a, b] = [all[i], all[j]]
      if (Math.abs(a.d.x * b.d.y - a.d.y * b.d.x) > 0.21) continue
      const gap = Math.abs((b.p.x - a.p.x) * a.d.y - (b.p.y - a.p.y) * a.d.x)
      if (gap < least) continue
      const at = (t: number) => (b.p.x + b.d.x * t - a.p.x) * a.d.x + (b.p.y + b.d.y * t - a.p.y) * a.d.y
      const [from, to] = [Math.min(at(b.from), at(b.to)), Math.max(at(b.from), at(b.to))]
      const shared = Math.min(a.to, to) - Math.max(a.from, from)
      if (shared < Math.min(a.to - a.from, to - from) * 0.4) continue
      pairs.push({ a, b, gap, d: a.d })
    }

  const found: LineQuad[] = []
  for (let i = 0; i < pairs.length; i += 1)
    for (let j = i + 1; j < pairs.length; j += 1) {
      const [one, two] = [pairs[i], pairs[j]]
      if (Math.abs(one.d.x * two.d.x + one.d.y * two.d.y) > 0.34) continue
      const ratio = Math.max(one.gap, two.gap) / Math.min(one.gap, two.gap)
      if (ratio < 1.32 || ratio > 1.95) continue
      const corners = [cut(one.a, two.a), cut(one.a, two.b), cut(one.b, two.b), cut(one.b, two.a)]
      if (corners.some((corner) => !corner || corner.x < -8 || corner.y < -8 || corner.x > width + 8 || corner.y > height + 8)) continue
      const quad = corners as Quad
      let cover = 0
      for (let side = 0; side < 4 && cover >= 0; side += 1) {
        const seen = coverOf(all, quad[side], quad[(side + 1) % 4])
        // En cuanto falla un lado ya no hace falta mirar los demás.
        cover = seen < 0.4 ? -1 : cover + seen / 4
      }
      if (cover < 0.66) continue
      found.push({ quad, cover })
    }
  // Cada tarjeta sale repetida muchas veces, según qué tramos se junten: de las que casi coinciden, la que más se ve.
  const middle = (quad: Quad) => ({ x: (quad[0].x + quad[2].x) / 2, y: (quad[0].y + quad[2].y) / 2 })
  const kept: LineQuad[] = []
  for (const one of found.sort((a, b) => b.cover - a.cover)) {
    const centre = middle(one.quad)
    const size = Math.hypot(one.quad[0].x - one.quad[2].x, one.quad[0].y - one.quad[2].y)
    const isRepeated = kept.some(({ quad }) => Math.hypot(middle(quad).x - centre.x, middle(quad).y - centre.y) < size * 0.06 && Math.abs(Math.hypot(quad[0].x - quad[2].x, quad[0].y - quad[2].y) - size) < size * 0.1)
    if (!isRepeated) kept.push(one)
    if (kept.length === 80) break
  }
  return kept
}
