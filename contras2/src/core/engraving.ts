/**
 * El grabado de las tarjetas: guilloché, las líneas finas de los billetes y los pasaportes.
 * Sale solo del texto que se le da, así que una cuenta tiene siempre el suyo y no hay dos iguales.
 */

/** Medidas de la plancha. Al pintar se escala al tamaño de cada tarjeta. */
export const PLATE = { width: 340, height: 214.4 }

export type Motif = 'account' | 'waves' | 'document' | 'seal'

interface Lines {
  /** Cada trazo, como x0, y0, x1, y1… */
  paths: Float32Array[]
  alpha: number
  weight: number
}
/** Un hueco redondo, para que un motivo no se pise con el de debajo. */
interface Hole {
  hole: [x: number, y: number, radius: number]
}
export type Engraving = (Lines | Hole)[]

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

/** Pinta la plancha. Con `fade`, las líneas se retiran de donde va el texto. */
export function paint(context: CanvasRenderingContext2D, engraving: Engraving, ink: Ink, scale: number, fade: boolean) {
  context.save()
  context.scale(scale, scale)
  context.strokeStyle = ink
  context.lineJoin = 'round'
  for (const layer of engraving) {
    context.beginPath()
    if ('hole' in layer) {
      context.save()
      context.globalCompositeOperation = 'destination-out'
      context.arc(...layer.hole, 0, TAU)
      context.fill()
      context.restore()
      continue
    }
    for (const path of layer.paths) {
      context.moveTo(path[0], path[1])
      for (let i = 2; i < path.length; i += 2) context.lineTo(path[i], path[i + 1])
    }
    context.globalAlpha = layer.alpha
    context.lineWidth = layer.weight
    context.stroke()
  }
  if (fade) {
    context.globalAlpha = 1
    context.globalCompositeOperation = 'destination-in'
    const across = context.createLinearGradient(0, H * 0.7, W * 0.8, H * 0.35)
    across.addColorStop(0, 'rgba(0,0,0,.28)')
    across.addColorStop(1, '#000')
    context.fillStyle = across
    context.fillRect(0, 0, W, H)
    const down = context.createLinearGradient(0, 0, 0, H * 0.42)
    down.addColorStop(0, 'rgba(0,0,0,.42)')
    down.addColorStop(0.45, 'rgba(0,0,0,.5)')
    down.addColorStop(1, '#000')
    context.fillStyle = down
    context.fillRect(0, 0, W, H)
  }
  context.restore()
}
