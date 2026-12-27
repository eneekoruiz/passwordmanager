/**
 * El grabado de las tarjetas: guilloché, las líneas finas de los billetes y los pasaportes.
 * Sale solo del texto que se le da, así que una cuenta tiene siempre el suyo y no hay dos iguales.
 * Si la marca tiene logotipo, el dibujo es el logotipo, y las líneas son las ondas que salen de él.
 */
import { contours, type Grid } from './outline'

/** Medidas de la plancha. Al pintar se escala al tamaño de cada tarjeta. */
export const PLATE = { width: 340, height: 214.4 }

export type Motif = 'account' | 'waves' | 'document' | 'seal'

interface Lines {
  /** Cada trazo, como x0, y0, x1, y1… */
  paths: Float32Array[]
  /** Tramos sueltos, de cuatro en cuatro números. */
  segments?: Float32Array
  alpha: number
  weight: number
}
/** Un hueco redondo, para que un motivo no se pise con el de debajo. */
interface Hole {
  hole: [x: number, y: number, radius: number]
}
/** Un logotipo en trazos: sus medidas y sus piezas, cada una con su color si tiene varios. */
export interface Logo {
  width: number
  height: number
  pieces: readonly { path: string; color?: string }[]
}
/** El logotipo ya colocado en la plancha, y a qué distancia de él queda cada punto (ver `FIELD`). */
export interface Placed {
  logo: Logo
  x: number
  y: number
  scale: number
  away: Grid
}
/** El logotipo, relleno de líneas. */
interface Stamp {
  stamp: Omit<Placed, 'away'>
  paths: Float32Array[]
  weight: number
}
export type Engraving = (Lines | Hole | Stamp)[]

/** Dónde cabe el logotipo: a la derecha, entre los textos de arriba y los de abajo. */
export const BOX = { right: 324, middle: 130, width: 152, height: 134 }
/** La rejilla de distancias sobra un poco por cada lado, para que las líneas lleguen hasta el borde. */
export const FIELD = { step: 2, margin: 8, width: 179, height: 117 }

const TAU = Math.PI * 2
const { width: W, height: H } = PLATE

export function seedOf(text: string): number {
  let value = 2166136261
  for (const char of text) value = Math.imul(value ^ (char.codePointAt(0) ?? 0), 16777619)
  return value >>> 0
}

/** Azar repetible (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function trace(steps: number, point: (t: number) => [number, number]): Float32Array {
  const path = new Float32Array((steps + 1) * 2)
  for (let i = 0; i <= steps; i += 1) {
    const [x, y] = point(i / steps)
    path[i * 2] = x
    path[i * 2 + 1] = y
  }
  return path
}

const many = (count: number, make: (index: number) => Float32Array) => Array.from({ length: count }, (_, index) => make(index))

/** Un anillo de líneas que se trenzan entre dos contornos de pétalos. */
function ring(options: { x: number; y: number; outer: number; inner: number; petals: number; bloom: number; twists: number; count: number; phase: number }) {
  const { x, y, outer, inner, petals, bloom, twists, count, phase } = options
  return many(count, (index) =>
    trace(Math.max(200, twists * 13), (t) => {
      const angle = t * TAU
      const from = inner * (1 + bloom * 0.7 * Math.cos(petals * angle + 0.6))
      const to = outer * (1 + bloom * Math.cos(petals * angle))
      const radius = from + (to - from) * (0.5 + 0.5 * Math.sin(twists * angle + phase + (index / count) * TAU))
      return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)]
    }),
  )
}

function rosette(x: number, y: number, radius: number, petals: number, braid: number, phase: number): Engraving {
  const at = (outer: number, inner: number, bloom: number, twists: number, count: number, turn: number) =>
    ring({ x, y, outer: radius * outer, inner: radius * inner, petals, bloom, twists, count, phase: phase * turn })
  return [
    { hole: [x, y, radius * 0.97] },
    { paths: at(0.99, 0.75, 0.035, petals * braid, 6, 1), alpha: 0.95, weight: 0.55 },
    { paths: at(0.77, 0.45, 0.05, petals * 2, 14, 2), alpha: 0.85, weight: 0.5 },
    { paths: at(0.47, 0.17, 0.08, petals, 18, 3), alpha: 0.9, weight: 0.5 },
  ]
}

/** Una cinta que cruza la tarjeta, trenzada entre dos ondas. */
function ribbon(options: { y: number; half: number; sway: number; turns: [number, number]; twists: number; count: number; phase: number }): Lines {
  const { y, half, sway, turns, twists, count, phase } = options
  return {
    alpha: 0.9,
    weight: 0.5,
    paths: many(count, (index) =>
      trace(twists * 26, (t) => {
        const from = y - half + sway * Math.sin(turns[0] * t * TAU + phase)
        const to = y + half - sway * Math.sin(turns[1] * t * TAU + phase * 1.7)
        return [t * W, from + (to - from) * (0.5 + 0.5 * Math.sin(twists * t * TAU + (index / count) * TAU))]
      }),
    ),
  }
}

/** El fondo: líneas paralelas que ondulan. */
function ground(random: () => number, phase: number, alpha: number): Lines {
  const gap = 3.3 + random() * 1.1
  const swell = 5 + random() * 8
  const tilt = (random() - 0.5) * 120
  const [slow, quick] = [0.5 + random() * 0.9, 1.6 + random() * 1.4]
  const margin = swell * 2 + Math.abs(tilt) / 2
  return {
    alpha,
    weight: 0.5,
    paths: many(Math.ceil((H + margin * 2) / gap), (index) => {
      const y = -margin + index * gap
      const v = (y / H) * TAU
      return trace(56, (t) => {
        const u = t * TAU
        return [t * W, y + tilt * (t - 0.5) + swell * Math.sin(slow * u + v * 0.9 + phase) + swell * 0.5 * Math.sin(quick * u - v * 1.3 + phase * 2)]
      })
    }),
  }
}

function account(random: () => number): Engraving {
  const between = (from: number, to: number) => from + (to - from) * random()
  const whole = (from: number, to: number) => Math.floor(between(from, to + 1))
  const phase = between(0, TAU)
  const plate: Engraving = [ground(random, phase, 0.42)]
  const kind = whole(0, 4)
  if (kind === 0 || kind === 3) {
    plate.push(...rosette(W * between(0.7, 0.92), H * between(0.6, 0.98), H * between(0.6, 0.84), whole(5, 12), whole(3, 5), phase))
  }
  if (kind === 1) {
    // Tan grande que solo se ven sus arcos.
    plate.push(...rosette(W * between(0.98, 1.12), H * between(0.95, 1.2), H * between(1.15, 1.4), whole(9, 16), whole(3, 4), phase))
  }
  if (kind === 2 || kind === 3) {
    plate.push(
      ribbon({
        y: H * between(0.52, 0.68),
        half: H * between(0.13, 0.21),
        sway: H * between(0.08, 0.15),
        turns: [between(0.8, 1.6), between(0.8, 1.6)],
        twists: whole(5, 9),
        count: 20,
        phase,
      }),
    )
  }
  if (kind === 4) {
    const petals = whole(6, 10)
    plate.push(...rosette(W * between(0.62, 0.7), H * between(0.72, 0.86), H * between(0.4, 0.48), petals, 4, phase))
    plate.push(...rosette(W * between(0.92, 1), H * between(0.42, 0.56), H * between(0.46, 0.56), petals, 4, phase + 1))
  }
  return plate
}

/** Para las redes: círculos que salen de una esquina, como la señal. */
function waves(random: () => number): Engraving {
  const [x, y] = [W * (0.8 + random() * 0.16), H * (0.98 + random() * 0.14)]
  const petals = 3 + Math.floor(random() * 4)
  const phase = random() * TAU
  return [
    {
      alpha: 0.95,
      weight: 0.55,
      paths: many(58, (index) => {
        const radius = 7 + index * (3.6 + (index % 7 === 0 ? 0 : 0.35))
        const ripple = Math.min(7, index * 0.12)
        return trace(150, (t) => {
          const angle = Math.PI + t * Math.PI
          const reach = radius + ripple * Math.sin(petals * 4 * angle + phase + index * 0.22)
          return [x + reach * Math.cos(angle) * 1.02, y + reach * Math.sin(angle)]
        })
      }),
    },
  ]
}

/** Para los documentos: fondo de dos tramas cruzadas y un óvalo donde iría la foto. */
function document(random: () => number): Engraving {
  const phase = random() * TAU
  const [x, y] = [W * 0.83, H * 0.55]
  return [
    ground(random, phase, 0.5),
    ground(random, phase + 2, 0.32),
    { hole: [x, y, H * 0.3] },
    ...rosette(x, y, H * 0.33, 14 + Math.floor(random() * 6), 3, phase).slice(1, 3),
  ]
}

/** Para las licencias: un sello apretado, como el de un certificado. */
function seal(random: () => number): Engraving {
  const phase = random() * TAU
  const [x, y] = [W * 0.82, H * 0.6]
  const petals = 10 + Math.floor(random() * 5)
  const at = (outer: number, inner: number, bloom: number, twists: number, count: number, alpha: number): Lines => ({
    paths: ring({ x, y, outer: H * outer, inner: H * inner, petals, bloom, twists, count, phase }),
    alpha,
    weight: 0.45,
  })
  return [ground(random, phase, 0.34), { hole: [x, y, H * 0.47] }, at(0.48, 0.36, 0.04, petals * 5, 5, 0.75), at(0.37, 0.2, 0.05, petals * 2, 12, 0.7)]
}

const MOTIFS = { account, waves, document, seal }

export function engrave(seed: string, motif: Motif = 'account'): Engraving {
  return MOTIFS[motif](randomFrom(seedOf(`${motif}:${seed}`)))
}

/** La marca, como una piedra en la arena: su logotipo y las ondas que salen de él. Cada cuenta, con las suyas. */
export function engraveBrand(seed: string, { away, ...stamp }: Placed): Engraving {
  const random = randomFrom(seedOf(`brand:${seed}`))
  const { step, margin } = FIELD
  const turns = [random() * TAU, random() * TAU]
  const [lean, rise] = [0.018 + random() * 0.012, 0.026 + random() * 0.016]
  // Pegadas al logotipo lo siguen al milímetro; según se alejan, cada una va más a su aire.
  const field = away.data.map((distance, i) => {
    const [x, y] = [(i % away.width) * step, Math.floor(i / away.width) * step]
    const free = Math.min(1, Math.max(0, (distance * step - 7) / 80))
    return distance * step + free * (9 * Math.sin(x * lean + y * 0.021 + turns[0]) + 6 * Math.sin(x * 0.011 - y * rise + turns[1]))
  })
  const gap = 2.9 + random() * 0.5
  const segments = contours({ ...away, data: field }, Array.from({ length: 120 }, (_, index) => 4 + index * gap))
  const [slant, bend] = [-0.5 + random() * 0.42, random() * TAU]
  const [cos, sin] = [Math.cos(slant), Math.sin(slant)]
  const [x0, y0] = [BOX.right - BOX.width / 2, BOX.middle]
  return [
    { alpha: 0.52, weight: 0.6, paths: [], segments: segments.map((value) => value * step - margin) },
    {
      stamp,
      weight: 1.7,
      paths: many(80, (index) =>
        trace(24, (t) => {
          const u = (t - 0.5) * 230
          const v = (index - 40) * 2.65 + 4 * Math.sin(u * 0.028 + bend)
          return [x0 + u * cos - v * sin, y0 + u * sin + v * cos]
        }),
      ),
    },
  ]
}

// ---- La cerradura --------------------------------------------------------------------------------

/** Los anillos de la cerradura, en un cuadrado de lado 1. */
export function dialRings(): Lines[] {
  const at = (outer: number, inner: number, petals: number, bloom: number, twists: number, count: number, weight = 0.0016): Lines => ({
    paths: ring({ x: 0.5, y: 0.5, outer: outer / 2, inner: inner / 2, petals, bloom, twists, count, phase: petals }),
    alpha: 1,
    weight,
  })
  return [at(0.97, 0.78, 24, 0.015, 96, 6), at(0.76, 0.56, 16, 0.03, 32, 14), at(0.545, 0.36, 12, 0.05, 24, 12), at(0.345, 0.2, 8, 0.07, 8, 16)]
}

export function drawRing(context: CanvasRenderingContext2D, { paths, alpha, weight }: Lines, ink: Ink, size: number) {
  context.save()
  context.scale(size, size)
  context.globalAlpha = alpha
  context.strokeStyle = ink
  context.lineWidth = weight
  context.beginPath()
  for (const path of paths) {
    context.moveTo(path[0], path[1])
    for (let i = 2; i < path.length; i += 2) context.lineTo(path[i], path[i + 1])
  }
  context.stroke()
  context.restore()
}

// ---- Pintar ----------------------------------------------------------------------------------------

type Ink = string | CanvasGradient

interface PaintOptions {
  scale: number
  /** Las líneas se retiran de donde va el texto de arriba. */
  fade: boolean
  /** Lo que ocupa el texto de abajo, para que el dibujo le deje su hueco. */
  reserve: number
  /** Los logotipos de varios colores, con los suyos. */
  isColorful: boolean
}

const shapes = new Map<string, Path2D>()

function shapeOf(path: string): Path2D {
  const shape = shapes.get(path) ?? new Path2D(path)
  shapes.set(path, shape)
  return shape
}

export function paint(context: CanvasRenderingContext2D, engraving: Engraving, ink: Ink, { scale, fade, reserve, isColorful }: PaintOptions) {
  context.save()
  context.scale(scale, scale)
  context.strokeStyle = ink
  context.lineJoin = 'round'
  let isFaded = !fade
  for (const layer of engraving) {
    if ('stamp' in layer) {
      // El logotipo va entero: solo se apagan las líneas de alrededor.
      if (!isFaded) clear(context, true)
      isFaded = true
      press(context, layer, ink, isColorful)
      continue
    }
    context.beginPath()
    if ('hole' in layer) {
      context.save()
      context.globalCompositeOperation = 'destination-out'
      context.arc(...layer.hole, 0, TAU)
      context.fill()
      context.restore()
      continue
    }
    draw(context, layer.paths)
    const { segments = [] } = layer
    for (let i = 0; i < segments.length; i += 4) {
      context.moveTo(segments[i], segments[i + 1])
      context.lineTo(segments[i + 2], segments[i + 3])
    }
    context.globalAlpha = layer.alpha
    context.lineWidth = layer.weight
    context.stroke()
  }
  if (!isFaded) clear(context, false)
  if (reserve > 0) leaveRoom(context, reserve, scale)
  context.restore()
}

function draw(context: CanvasRenderingContext2D, paths: readonly Float32Array[]) {
  for (const path of paths) {
    context.moveTo(path[0], path[1])
    for (let i = 2; i < path.length; i += 2) context.lineTo(path[i], path[i + 1])
  }
}

function press(context: CanvasRenderingContext2D, { stamp, paths, weight }: Stamp, ink: Ink, isColorful: boolean) {
  const { logo, x, y, scale } = stamp
  // El brillo del metal pasa por encima sin comerse los colores de la marca.
  context.globalAlpha = isColorful ? 0.95 : 0.42
  for (const { path, color } of logo.pieces) {
    const shape = shapeOf(path)
    context.strokeStyle = (isColorful && color) || ink
    context.save()
    context.translate(x, y)
    context.scale(scale, scale)
    context.lineWidth = 0.9 / scale
    context.stroke(shape)
    context.clip(shape)
    context.scale(1 / scale, 1 / scale)
    context.translate(-x, -y)
    context.lineWidth = weight
    context.beginPath()
    draw(context, paths)
    context.stroke()
    context.restore()
  }
}

/** Apaga las líneas por arriba y por la izquierda, que es donde se lee. */
function clear(context: CanvasRenderingContext2D, isBrand: boolean) {
  context.globalAlpha = 1
  context.globalCompositeOperation = 'destination-in'
  const across = isBrand ? context.createLinearGradient(0, H * 0.7, W * 0.62, H * 0.5) : context.createLinearGradient(0, H * 0.7, W * 0.8, H * 0.35)
  across.addColorStop(0, isBrand ? 'rgba(0,0,0,.36)' : 'rgba(0,0,0,.28)')
  across.addColorStop(1, '#000')
  context.fillStyle = across
  context.fillRect(0, 0, W, H)
  const down = context.createLinearGradient(0, 0, 0, H * 0.42)
  down.addColorStop(0, 'rgba(0,0,0,.42)')
  down.addColorStop(0.45, 'rgba(0,0,0,.5)')
  down.addColorStop(1, '#000')
  context.fillStyle = down
  context.fillRect(0, 0, W, H)
  context.globalCompositeOperation = 'source-over'
}

/** Borra con los bordes suaves lo que cae debajo del texto. Es la sombra de un rectángulo que se queda fuera: Safari no difumina de otra forma. */
function leaveRoom(context: CanvasRenderingContext2D, width: number, scale: number) {
  context.save()
  context.globalAlpha = 1
  context.globalCompositeOperation = 'destination-out'
  context.shadowColor = '#000'
  context.shadowBlur = 9 * scale
  context.shadowOffsetX = W * 2 * scale
  context.fillRect(8 - W * 2, H - 36, width + 16, 25)
  context.restore()
}
