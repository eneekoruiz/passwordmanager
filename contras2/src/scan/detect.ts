import { quadsFromLines } from './lines'

/*
 * Encuentra las tarjetas que hay en una foto. Todo pasa aquí, en el dispositivo, sin librerías ni servidores.
 *
 * Se separa la foto en fondo y no fondo de varias maneras (por color y por bordes, con varios umbrales), se saca un
 * cuadrilátero de cada mancha y se puntúa: si sus lados caen de verdad sobre bordes, si es rectangular y si tiene
 * proporción de tarjeta. Además se buscan por sus lados (ver `lines`). De los que se pisan se queda el mejor.
 */

export interface Point {
  x: number
  y: number
}
/** Arriba a la izquierda, arriba a la derecha, abajo a la derecha, abajo a la izquierda. */
export type Quad = [Point, Point, Point, Point]

export interface Pixels {
  data: Uint8ClampedArray
  width: number
  height: number
}

/** Lado largo de la foto reducida con la que se busca. */
export const SEARCH_SIZE = 480
const CARD = 85.6 / 53.98

// ---- Preparar la foto ---------------------------------------------------------------------------

/** Suaviza un poco (media de 3 × 3, dos veces) para que el grano y la veta de la mesa no cuenten como bordes. */
function soften({ data, width, height }: Pixels): Float32Array[] {
  return [0, 1, 2].map((channel) => {
    const plane = new Float32Array(width * height)
    for (let i = 0; i < plane.length; i += 1) plane[i] = data[i * 4 + channel]
    const half = new Float32Array(plane.length)
    for (let pass = 0; pass < 2; pass += 1) {
      for (let y = 0; y < height; y += 1) {
        const start = y * width
        const end = start + width - 1
        for (let i = start; i <= end; i += 1) half[i] = plane[i > start ? i - 1 : i] + plane[i] + plane[i < end ? i + 1 : i]
      }
      for (let y = 0; y < height; y += 1) {
        const [up, down] = [y > 0 ? -width : 0, y < height - 1 ? width : 0]
        for (let i = y * width; i < (y + 1) * width; i += 1) plane[i] = (half[i + up] + half[i] + half[i + down]) / 9
      }
    }
    return plane
  })
}

/** Cuánto cambia el color en cada punto, mirando el canal que más cambia. */
function slopes(planes: Float32Array[], width: number, height: number): Float32Array {
  const slope = new Float32Array(width * height)
  for (const plane of planes)
    for (let y = 1; y < height - 1; y += 1)
      for (let i = y * width + 1; i < (y + 1) * width - 1; i += 1) {
        const dx = plane[i + 1] - plane[i - 1]
        const dy = plane[i + width] - plane[i - width]
        const value = dx * dx + dy * dy
        if (value > slope[i]) slope[i] = value
      }
  for (let i = 0; i < slope.length; i += 1) slope[i] = Math.sqrt(slope[i])
  return slope
}

function percentile(values: Float32Array, part: number): number {
  const step = Math.max(1, Math.floor(values.length / 20_000))
  const sample: number[] = []
  for (let i = 0; i < values.length; i += step) sample.push(values[i])
  sample.sort((a, b) => a - b)
  return sample[Math.min(sample.length - 1, Math.floor(sample.length * part))]
}

// ---- Fondo y no fondo ------------------------------------------------------------------------------

/** Distancia de cada punto al color del fondo, que se aprende del borde de la foto (hasta cuatro colores). */
function backgroundDistance(planes: Float32Array[], width: number, height: number): Float32Array {
  const rim: number[] = []
  const depth = Math.max(2, Math.round(Math.min(width, height) * 0.03))
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) if (x < depth || y < depth || x >= width - depth || y >= height - depth) rim.push(y * width + x)
  const at = (i: number) => planes.map((plane) => plane[i])
  const apart = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

  // k-means con centros bien repartidos desde el principio.
  const centres = [at(rim[0])]
  while (centres.length < 4) {
    let far = rim[0]
    let best = -1
    for (const i of rim) {
      const near = Math.min(...centres.map((centre) => apart(at(i), centre)))
      if (near > best) [best, far] = [near, i]
    }
    centres.push(at(far))
  }
  let weights = centres.map(() => 1)
  for (let round = 0; round < 6; round += 1) {
    const sums = centres.map(() => [0, 0, 0, 0])
    for (const i of rim) {
      const color = at(i)
      const near = centres.reduce((best, centre, index) => (apart(color, centre) < apart(color, centres[best]) ? index : best), 0)
      color.forEach((value, channel) => (sums[near][channel] += value))
      sums[near][3] += 1
    }
    sums.forEach((sum, index) => {
      if (sum[3] > 0) centres[index] = [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]]
    })
    weights = sums.map((sum) => sum[3] / rim.length)
  }
  // Un color que apenas sale en el borde puede ser de una tarjeta que lo toca: no es fondo.
  const ground = centres.filter((_, index) => weights[index] > 0.08)

  const distance = new Float32Array(width * height)
  for (let i = 0; i < distance.length; i += 1) {
    let near = Infinity
    for (const centre of ground) near = Math.min(near, Math.hypot(planes[0][i] - centre[0], planes[1][i] - centre[1], planes[2][i] - centre[2]))
    distance[i] = near
  }
  return distance
}

/** Todo lo que no se alcanza desde el borde de la foto sin cruzar una frontera. */
function enclosed(isWall: (i: number) => boolean, width: number, height: number): Uint8Array {
  const outside = new Uint8Array(width * height)
  const stack: number[] = []
  const visit = (i: number) => {
    if (outside[i] || isWall(i)) return
    outside[i] = 1
    stack.push(i)
  }
  for (let x = 0; x < width; x += 1) [x, (height - 1) * width + x].forEach(visit)
  for (let y = 0; y < height; y += 1) [y * width, y * width + width - 1].forEach(visit)
  while (stack.length > 0) {
    const i = stack.pop()!
    const x = i % width
    if (x > 0) visit(i - 1)
    if (x < width - 1) visit(i + 1)
    if (i >= width) visit(i - width)
    if (i < width * (height - 1)) visit(i + width)
  }
  return outside.map((value) => 1 - value)
}

/** Quita (`isGrow` falso) o añade una capa de puntos alrededor de las manchas. */
function reshape(mask: Uint8Array, width: number, height: number, isGrow: boolean): Uint8Array {
  const next = new Uint8Array(mask.length)
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      const near = [mask[i], x > 0 ? mask[i - 1] : 0, x < width - 1 ? mask[i + 1] : 0, y > 0 ? mask[i - width] : 0, y < height - 1 ? mask[i + width] : 0]
      next[i] = (isGrow ? near.some(Boolean) : near.every(Boolean)) ? 1 : 0
    }
  return next
}

interface Blob {
  area: number
  /** Puntos del contorno: los extremos de cada fila y de cada columna. */
  rim: Point[]
}

function blobs(mask: Uint8Array, width: number): Blob[] {
  const seen = new Uint8Array(mask.length)
  const found: Blob[] = []
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || seen[start]) continue
    const stack = [start]
    seen[start] = 1
    const rows = new Map<number, [number, number]>()
    const columns = new Map<number, [number, number]>()
    let area = 0
    while (stack.length > 0) {
      const i = stack.pop()!
      const x = i % width
      const y = (i - x) / width
      area += 1
      const row = rows.get(y)
      if (!row) rows.set(y, [x, x])
      else if (x < row[0]) row[0] = x
      else if (x > row[1]) row[1] = x
      const column = columns.get(x)
      if (!column) columns.set(x, [y, y])
      else if (y < column[0]) column[0] = y
      else if (y > column[1]) column[1] = y
      for (const next of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (next < 0 || next >= mask.length || seen[next] || !mask[next]) continue
        seen[next] = 1
        stack.push(next)
      }
    }
    if (area < mask.length * 0.008) continue
    const rim: Point[] = []
    rows.forEach(([from, to], y) => rim.push({ x: from, y }, { x: to, y }))
    columns.forEach(([from, to], x) => rim.push({ x, y: from }, { x, y: to }))
    found.push({ area, rim })
  }
  return found
}

// ---- De la mancha al cuadrilátero --------------------------------------------------------------------

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
const span = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** Envolvente convexa (cadena monótona). */
function hull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const half = (list: Point[]) => {
    const line: Point[] = []
    for (const point of list) {
      while (line.length > 1 && cross(line[line.length - 2], line[line.length - 1], point) <= 0) line.pop()
      line.push(point)
    }
    return line.slice(0, -1)
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

export function areaOf(points: Point[]): number {
  let sum = 0
  points.forEach((point, index) => {
    const next = points[(index + 1) % points.length]
    sum += point.x * next.y - next.x * point.y
  })
  return Math.abs(sum) / 2
}

/** Los cuatro vértices de la envolvente que abarcan más área. */
function widestQuad(points: Point[]): Quad | null {
  const ring = hull(points)
  // Con veinte vértices sobra: se van quitando los que menos aportan.
  while (ring.length > 20) {
    let least = 0
    let size = Infinity
    ring.forEach((point, index) => {
      const area = Math.abs(cross(ring[(index + ring.length - 1) % ring.length], point, ring[(index + 1) % ring.length]))
      if (area < size) [size, least] = [area, index]
    })
    ring.splice(least, 1)
  }
  if (ring.length < 4) return null
  let best: Quad | null = null
  let most = 0
  const n = ring.length
  for (let a = 0; a < n - 3; a += 1)
    for (let b = a + 1; b < n - 2; b += 1)
      for (let c = b + 1; c < n - 1; c += 1)
        for (let d = c + 1; d < n; d += 1) {
          const quad: Quad = [ring[a], ring[b], ring[c], ring[d]]
          const area = areaOf(quad)
          if (area > most) [most, best] = [area, quad]
        }
  return best
}

/** Empieza por la esquina de arriba a la izquierda, sigue las agujas del reloj y deja el lado largo en horizontal. */
export function upright(quad: Quad): Quad {
  const centre = { x: quad.reduce((sum, { x }) => sum + x, 0) / 4, y: quad.reduce((sum, { y }) => sum + y, 0) / 4 }
  const turn = [...quad].sort((a, b) => Math.atan2(a.y - centre.y, a.x - centre.x) - Math.atan2(b.y - centre.y, b.x - centre.x))
  const first = turn.reduce((best, point, index) => (point.x + point.y < turn[best].x + turn[best].y ? index : best), 0)
  const [a, b, c, d] = [0, 1, 2, 3].map((step) => turn[(first + step) % 4])
  // De pie en la foto: se gira un cuarto de vuelta, como cuando se tumba para meterla en la cartera.
  return span(a, b) + span(c, d) >= span(b, c) + span(d, a) ? [a, b, c, d] : [d, a, b, c]
}

export function ratioOf(quad: Quad): number {
  const [a, b, c, d] = quad
  return (span(a, b) + span(c, d)) / (span(b, c) + span(d, a))
}

// ---- Afinar los lados -----------------------------------------------------------------------------------

interface Line {
  /** Un punto de la recta y su dirección. */
  p: Point
  d: Point
}

/** Recta que mejor pasa por los puntos, dejando fuera los que se salen. */
function fitLine(points: Point[]): Line | null {
  let kept = points
  let line: Line | null = null
  for (let round = 0; round < 3; round += 1) {
    if (kept.length < 4) return line
    const mx = kept.reduce((sum, point) => sum + point.x, 0) / kept.length
    const my = kept.reduce((sum, point) => sum + point.y, 0) / kept.length
    let [xx, xy, yy] = [0, 0, 0]
    for (const { x, y } of kept) {
      xx += (x - mx) ** 2
      xy += (x - mx) * (y - my)
      yy += (y - my) ** 2
    }
    const angle = 0.5 * Math.atan2(2 * xy, xx - yy)
    line = { p: { x: mx, y: my }, d: { x: Math.cos(angle), y: Math.sin(angle) } }
    const { p, d } = line
    const away = (point: Point) => Math.abs((point.x - p.x) * d.y - (point.y - p.y) * d.x)
    const limit = Math.max(0.8, 1.6 * (kept.reduce((sum, point) => sum + away(point), 0) / kept.length))
    kept = points.filter((point) => away(point) <= limit)
  }
  return line
}

function meet(a: Line, b: Line): Point | null {
  const det = a.d.x * b.d.y - a.d.y * b.d.x
  if (Math.abs(det) < 0.05) return null
  const t = ((b.p.x - a.p.x) * b.d.y - (b.p.y - a.p.y) * b.d.x) / det
  return { x: a.p.x + a.d.x * t, y: a.p.y + a.d.y * t }
}

/** A partir de cuánto un borde de esta foto es un borde claro. */
const strongEdge = (slope: Float32Array) => Math.max(10, percentile(slope, 0.8))

/**
 * Lleva cada lado al borde de la tarjeta. Se viene desde fuera y vale el primer borde claro: más adentro puede haber
 * otro más fuerte (una franja, una línea de texto), pero ese ya es de la tarjeta. Se mira solo el centro de cada lado:
 * las esquinas son redondas, así que la de verdad es donde se cruzarían los lados.
 */
function snap(quad: Quad, slope: Float32Array, strong: number, width: number, height: number, reach: number): { quad: Quad; support: number } | null {
  const lines: Line[] = []
  let hits = 0
  const tries = 26
  for (let side = 0; side < 4; side += 1) {
    const [a, b] = [quad[side], quad[(side + 1) % 4]]
    const long = span(a, b)
    if (long < 8) return null
    const outward = { x: (b.y - a.y) / long, y: -(b.x - a.x) / long }
    const points: Point[] = []
    for (let i = 0; i < tries; i += 1) {
      const t = 0.14 + (0.72 * i) / (tries - 1)
      const [x, y] = [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t]
      const values: number[] = []
      for (let step = reach; step >= -reach; step -= 0.5) {
        const [px, py] = [Math.round(x + outward.x * step), Math.round(y + outward.y * step)]
        values.push(px < 1 || py < 1 || px >= width - 1 || py >= height - 1 ? 0 : slope[py * width + px])
      }
      const best = Math.max(...values)
      if (best < strong * 0.5) continue
      if (best >= strong * 0.8) hits += 1
      const enough = Math.max(strong * 0.45, best * 0.42)
      let at = values.findIndex((value) => value >= enough)
      while (at < values.length - 1 && values[at + 1] >= values[at]) at += 1
      const step = reach - at * 0.5
      points.push({ x: x + outward.x * step, y: y + outward.y * step })
    }
    const line = points.length >= 6 ? fitLine(points) : null
    lines.push(line ?? { p: a, d: { x: (b.x - a.x) / long, y: (b.y - a.y) / long } })
  }
  const corners = lines.map((line, side) => meet(lines[(side + 3) % 4], line))
  if (corners.some((corner) => !corner)) return null
  return { quad: corners as Quad, support: hits / (tries * 4) }
}

function angles(quad: Quad): number[] {
  return quad.map((point, index) => {
    const [before, after] = [quad[(index + 3) % 4], quad[(index + 1) % 4]]
    const cos = ((before.x - point.x) * (after.x - point.x) + (before.y - point.y) * (after.y - point.y)) / (span(before, point) * span(after, point) || 1)
    return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI
  })
}

export interface Found {
  quad: Quad
  score: number
}

function judge(blob: Blob, slope: Float32Array, strong: number, width: number, height: number): Found | null {
  const rough = widestQuad(blob.rim)
  if (!rough) return null
  const area = areaOf(rough)
  // Una mancha en L o con mordiscos no es una tarjeta.
  const fill = blob.area / Math.max(1, areaOf(hull(blob.rim)))
  if (fill < 0.7 || area < width * height * 0.01 || area > width * height * 0.97) return null
  const snapped = snap(upright(rough), slope, strong, width, height, Math.max(3, Math.sqrt(area) * 0.04))
  return snapped && snapped.support > 0.42 ? rate(snapped.quad, snapped.support, fill, width, height) : null
}

/** Cuánto se parece a una tarjeta. `support` es la parte de sus lados que cae sobre un borde. */
function rate(rough: Quad, support: number, fill: number, width: number, height: number): Found | null {
  const quad = upright(rough)
  const margin = Math.min(width, height) * 0.06
  if (quad.some(({ x, y }) => x < -margin || y < -margin || x > width + margin || y > height + margin)) return null
  if (angles(quad).some((angle) => angle < 58 || angle > 122)) return null
  const ratio = ratioOf(quad)
  if (ratio < 1.12 || ratio > 2.15) return null
  const shape = 1 - Math.min(1, Math.abs(Math.log(ratio / CARD)) / 0.45)
  // Hecha desde arriba, las esquinas son casi rectas: una torcida suele ser un lado puesto en la sombra.
  const square = Math.max(0, 1 - Math.max(...angles(quad).map((angle) => Math.abs(angle - 90))) / 30)
  return { quad, score: support * 0.5 + shape * 0.2 + square * 0.22 + (fill - 0.7) * 0.27 }
}

// ---- Todo junto ------------------------------------------------------------------------------------------

const centreOf = (quad: Quad) => ({ x: quad.reduce((sum, { x }) => sum + x, 0) / 4, y: quad.reduce((sum, { y }) => sum + y, 0) / 4 })

function contains(quad: Quad, point: Point): boolean {
  const sides = quad.map((corner, index) => cross(corner, quad[(index + 1) % 4], point))
  return sides.every((side) => side >= 0) || sides.every((side) => side <= 0)
}

/** Las tarjetas de la foto, de arriba abajo y de izquierda a derecha. Las esquinas van en puntos de esa misma foto. */
export function findCards(pixels: Pixels): Quad[] {
  const { width, height } = pixels
  const planes = soften(pixels)
  const slope = slopes(planes, width, height)
  const strong = strongEdge(slope)
  const distance = backgroundDistance(planes, width, height)

  const found: Found[] = []
  const consider = (mask: Uint8Array) => {
    // Al abrir la mancha se sueltan las sombras y los hilos que unen dos tarjetas.
    let open = mask
    for (let i = 0; i < 2; i += 1) open = reshape(open, width, height, false)
    for (let i = 0; i < 2; i += 1) open = reshape(open, width, height, true)
    for (const blob of blobs(open, width)) {
      const card = judge(blob, slope, strong, width, height)
      if (card) found.push(card)
    }
  }

  const [quiet, busy] = [percentile(distance, 0.5), percentile(distance, 0.95)]
  for (const limit of new Set([18, 30, 46, Math.max(14, quiet + (busy - quiet) * 0.3)])) consider(enclosed((i) => distance[i] > limit, width, height))
  const edge = percentile(slope, 0.9)
  for (const limit of new Set([Math.max(6, edge * 0.45), Math.max(9, edge * 0.8), Math.max(14, edge * 1.3)])) consider(enclosed((i) => slope[i] > limit, width, height))

  for (const { quad, cover } of quadsFromLines(planes, width, height)) {
    const card = rate(quad, cover, 1, width, height)
    if (card) found.push(card)
  }

  // De las que se pisan, la mejor. Y nada dentro de otra: el chip o la foto del DNI no son tarjetas.
  const kept: Found[] = []
  for (const card of found.sort((a, b) => b.score - a.score)) {
    const clash = kept.find((other) => contains(other.quad, centreOf(card.quad)) || contains(card.quad, centreOf(other.quad)))
    if (!clash) kept.push(card)
    else if (areaOf(card.quad) > areaOf(clash.quad) * 1.6 && card.score > clash.score - 0.06 && !kept.some((other) => other !== clash && contains(card.quad, centreOf(other.quad)))) kept[kept.indexOf(clash)] = card
  }
  const tall = Math.max(1, ...kept.map(({ quad }) => Math.sqrt(areaOf(quad))))
  return kept
    .map(({ quad }) => quad)
    .sort((a, b) => Math.round(centreOf(a).y / (tall * 0.6)) - Math.round(centreOf(b).y / (tall * 0.6)) || centreOf(a).x - centreOf(b).x)
}

/** Con la foto más grande, ajusta las esquinas que se encontraron en la pequeña. */
export function refine(pixels: Pixels, quads: Quad[]): Quad[] {
  const { width, height } = pixels
  const slope = slopes(soften(pixels), width, height)
  const strong = strongEdge(slope)
  return quads.map((quad) => {
    const size = Math.sqrt(areaOf(quad))
    let best = quad
    // Primero con holgura, para saltar de la sombra al canto; luego fino.
    for (const reach of [0.03, 0.009]) {
      const snapped = snap(best, slope, strong, width, height, Math.max(3, size * reach))
      if (!snapped || snapped.support < 0.35) continue
      if (Math.max(...snapped.quad.map((corner, index) => span(corner, best[index]))) < size * 0.055) best = snapped.quad
    }
    return best
  })
}

/** Donde se empieza a ajustar a mano si no se ha encontrado ninguna. */
export function guess(width: number, height: number): Quad {
  const w = Math.min(width * 0.8, height * 0.8 * CARD)
  const h = w / CARD
  const [x, y] = [(width - w) / 2, (height - h) / 2]
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ]
}
