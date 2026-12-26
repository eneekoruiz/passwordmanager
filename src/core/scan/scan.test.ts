import { describe, expect, it } from 'vitest'
import { findCards, guess, ratioOf, refine, upright, type Pixels, type Point, type Quad } from './detect'
import { brighten, flatten, sizeFor } from './warp'

/** Azar repetible. */
function dice(seed: number) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

type Rgb = [number, number, number]
interface Scene {
  size: [number, number]
  table: (x: number, y: number, random: () => number) => Rgb
  cards: { at: Point; width: number; turn: number; lean?: number; color: Rgb }[]
  noise?: number
}

/** Dibuja una mesa con tarjetas: esquinas redondas, algo impreso dentro, sombra y grano. */
function photo({ size: [width, height], table, cards, noise = 5 }: Scene): { pixels: Pixels; quads: Quad[] } {
  const random = dice(7)
  const data = new Uint8ClampedArray(width * height * 4)
  const shapes = cards.map(({ at, width: w, turn, lean = 0, color }) => {
    const h = w / (85.6 / 53.98)
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    // `lean`: la foto no está hecha justo desde arriba.
    const place = (x: number, y: number): Point => {
      const scale = 1 / (1 + (lean * y) / h)
      return { x: at.x + (x * cos - y * sin) * scale, y: at.y + (x * sin + y * cos) * scale }
    }
    const inverse = (px: number, py: number): Point => {
      const [rx, ry] = [(px - at.x) * cos + (py - at.y) * sin, -(px - at.x) * sin + (py - at.y) * cos]
      const y = ry / (1 - (lean * ry) / h)
      return { x: rx * (1 + (lean * y) / h), y }
    }
    return { w, h, color, inverse, quad: upright([place(-w / 2, -h / 2), place(w / 2, -h / 2), place(w / 2, h / 2), place(-w / 2, h / 2)]) }
  })
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      let color = table(x, y, random)
      for (const { w, h, color: own, inverse } of shapes) {
        const { x: cx, y: cy } = inverse(x + 0.5, y + 0.5)
        const [dx, dy, r] = [Math.abs(cx) - w / 2, Math.abs(cy) - h / 2, w * 0.037]
        const outside = Math.hypot(Math.max(0, dx + r), Math.max(0, dy + r)) - r
        if (outside <= 0) {
          // Una banda de color, líneas de texto y un recuadro de foto.
          const isText = cy > -h * 0.1 && cx > -w * 0.1 && Math.floor((cy + h) / (h * 0.09)) % 2 === 0
          const isPicture = Math.abs(cx + w * 0.32) < w * 0.1 && Math.abs(cy) < h * 0.25
          color = isPicture ? [90, 70, 60] : isText ? (own.map((value) => value * 0.45) as Rgb) : cy < -h * 0.34 ? (own.map((value) => value * 0.8) as Rgb) : own
        } else if (outside < w * 0.02 && cy > 0) color = color.map((value) => value * (0.72 + (0.28 * outside) / (w * 0.02))) as Rgb
      }
      const i = (y * width + x) * 4
      const grain = (random() - 0.5) * noise * 2
      for (let channel = 0; channel < 3; channel += 1) data[i + channel] = color[channel] + grain
      data[i + 3] = 255
    }
  return { pixels: { data, width, height }, quads: shapes.map(({ quad }) => quad) }
}

const wood = (x: number, y: number): Rgb => {
  const grain = Math.sin(y * 0.35 + Math.sin(x * 0.02) * 4) * 9 + Math.sin(y * 0.07 + x * 0.004) * 12
  return [146 + grain, 104 + grain * 0.8, 70 + grain * 0.6]
}
const plain =
  (r: number, g: number, b: number) =>
  (x: number): Rgb => [r + x * 0.03, g + x * 0.03, b + x * 0.03]

/** Lo que se desvía la peor esquina, en proporción al ancho de la tarjeta. */
function miss(found: Quad, real: Quad): number {
  const width = Math.hypot(real[1].x - real[0].x, real[1].y - real[0].y)
  const worst = (turn: number) => Math.max(...real.map((corner, index) => Math.hypot(corner.x - found[(index + turn) % 4].x, corner.y - found[(index + turn) % 4].y)))
  return Math.min(worst(0), worst(2)) / width
}

function expectAll(scene: Scene, limit = 0.02) {
  const { pixels, quads } = photo(scene)
  const found = findCards(pixels)
  expect(found, 'tarjetas encontradas').toHaveLength(quads.length)
  for (const quad of quads) expect(Math.min(...found.map((other) => miss(other, quad)))).toBeLessThan(limit)
}

// Detectar tarjetas es cálculo pesado: con la máquina cargada pasa de los 5 s por defecto.
describe('encontrar tarjetas', { timeout: 30_000 }, () => {
  it('una, torcida, en una mesa de madera', () => {
    expectAll({ size: [360, 480], table: wood, cards: [{ at: { x: 180, y: 240 }, width: 270, turn: 0.12, color: [226, 232, 238] }] })
  })

  it('una de pie y con la foto hecha de lado', () => {
    expectAll({ size: [360, 480], table: plain(60, 62, 66), cards: [{ at: { x: 180, y: 240 }, width: 300, turn: Math.PI / 2 + 0.08, lean: 0.12, color: [214, 60, 52] }] })
  })

  it('una blanca en una mesa clara', () => {
    expectAll({ size: [480, 360], table: plain(172, 166, 158), cards: [{ at: { x: 240, y: 180 }, width: 300, turn: -0.06, color: [250, 250, 248] }] })
  })

  it('una oscura en una mesa oscura', () => {
    expectAll({ size: [480, 360], table: plain(38, 36, 36), noise: 3, cards: [{ at: { x: 230, y: 185 }, width: 290, turn: 0.2, color: [16, 38, 84] }] })
  })

  it('una casi del color de la mesa: se encuentra por sus lados', () => {
    expectAll({ size: [480, 360], table: plain(206, 203, 198), noise: 4, cards: [{ at: { x: 240, y: 180 }, width: 280, turn: 0.14, color: [190, 194, 199] }] }, 0.03)
    expectAll({ size: [480, 360], table: plain(34, 34, 36), noise: 2, cards: [{ at: { x: 230, y: 185 }, width: 290, turn: -0.1, color: [20, 20, 22] }] }, 0.03)
  })

  it('seis a la vez, cada una de un color y a su aire', () => {
    const colors: Rgb[] = [[230, 235, 240], [200, 40, 46], [20, 60, 140], [245, 200, 60], [30, 30, 34], [120, 190, 150]]
    const cards = colors.map((color, index) => ({ at: { x: 125 + (index % 2) * 190, y: 85 + Math.floor(index / 2) * 150 }, width: 150, turn: [0.05, -0.12, 0.2, 0.02, -0.07, 0.13][index], color }))
    expectAll({ size: [440, 480], table: wood, cards }, 0.03)
  })

  it('no se inventa ninguna donde no hay', () => {
    expect(findCards(photo({ size: [480, 360], table: wood, cards: [] }).pixels)).toEqual([])
    expect(findCards(photo({ size: [480, 360], table: plain(200, 200, 200), cards: [] }).pixels)).toEqual([])
  })

  it('en la foto grande afina más', () => {
    const { pixels, quads } = photo({ size: [1200, 900], table: wood, cards: [{ at: { x: 600, y: 450 }, width: 800, turn: 0.1, color: [226, 232, 238] }] })
    const rough = quads[0].map(({ x, y }, index) => ({ x: x + [5, -4, 3, -5][index], y: y + [-4, 4, 5, -3][index] })) as Quad
    expect(miss(refine(pixels, [rough])[0], quads[0])).toBeLessThan(0.004)
  })
})

describe('recortar', () => {
  it('deja la tarjeta recta y sin fondo', () => {
    const { pixels, quads } = photo({ size: [600, 500], table: plain(20, 20, 20), noise: 0, cards: [{ at: { x: 300, y: 250 }, width: 400, turn: 0.3, lean: 0.1, color: [240, 90, 60] }] })
    const { width, height } = sizeFor(quads[0])
    expect(width / height).toBeCloseTo(85.6 / 53.98, 2)
    const flat = flatten(pixels, quads[0], 300, 189)
    // Sin contar las esquinas, que son redondas, no queda nada de la mesa.
    for (const [x, y] of [[30, 2], [270, 2], [2, 95], [297, 95], [150, 187], [150, 95]]) {
      const i = (y * 300 + x) * 4
      expect(flat.data[i], `${x},${y}`).toBeGreaterThan(80)
    }
  })

  it('respeta la forma de lo que no es una tarjeta', () => {
    const page: Quad = [{ x: 0, y: 0 }, { x: 142, y: 0 }, { x: 142, y: 100 }, { x: 0, y: 100 }]
    expect(ratioOf(page)).toBeCloseTo(1.42)
    expect(sizeFor(page).width / sizeFor(page).height).toBeCloseTo(1.42, 2)
  })

  it('aclara una foto oscura y no toca una buena', () => {
    const make = (values: number[]): Pixels => ({ data: Uint8ClampedArray.from({ length: 4000 }, (_, i) => (i % 4 === 3 ? 255 : values[Math.floor(i / 4) % values.length])), width: 100, height: 10 })
    expect(Math.max(...brighten(make([20, 60, 150])).data.filter((_, i) => i % 4 !== 3))).toBeGreaterThan(215)
    const fine = make([0, 120, 252])
    expect(brighten(fine).data).toEqual(fine.data)
  })
})

it('sin nada que encontrar, propone un marco en el centro', () => {
  const quad = guess(1000, 1400)
  expect(ratioOf(quad)).toBeCloseTo(85.6 / 53.98, 2)
  expect(quad[0].x).toBeGreaterThan(0)
})
