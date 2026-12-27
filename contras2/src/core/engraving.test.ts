import { describe, expect, it } from 'vitest'
import { BOX, FIELD, PLATE, engrave, engraveBrand, type Engraving, type Motif, type Placed } from './engraving'
import { distances } from './outline'

const paths = (engraving: Engraving) => engraving.flatMap((layer) => ('paths' in layer ? layer.paths : []))
const same = (a: Engraving, b: Engraving) => JSON.stringify(paths(a).map((path) => Array.from(path))) === JSON.stringify(paths(b).map((path) => Array.from(path)))

describe('grabado', () => {
  it('es siempre el mismo para la misma cuenta', () => {
    expect(same(engrave('Amazon ane@example.com'), engrave('Amazon ane@example.com'))).toBe(true)
  })

  it('distingue dos cuentas de la misma marca', () => {
    expect(same(engrave('Amazon ane@example.com'), engrave('Amazon ane@estudio.example'))).toBe(false)
  })

  it('no pasa de lo que un móvil pinta sin dar tirones, y no deja números rotos', () => {
    for (const motif of ['account', 'waves', 'document', 'seal'] as Motif[]) {
      for (let seed = 0; seed < 60; seed += 1) {
        const all = paths(engrave(`cuenta ${seed}`, motif))
        const points = all.reduce((sum, path) => sum + path.length / 2, 0)
        expect(points).toBeLessThan(26_000)
        expect(all.every((path) => path.every(Number.isFinite))).toBe(true)
        // Algo tiene que caer dentro de la tarjeta.
        expect(all.some((path) => path.some((value, index) => index % 2 === 0 && value > 0 && value < PLATE.width))).toBe(true)
      }
    }
  })
})

/** Una marca cuyo logotipo es un círculo de 60 en el centro de su hueco. */
function round(): Placed {
  const { step, margin, width, height } = FIELD
  const center = [BOX.right - BOX.width / 2, BOX.middle]
  const data = new Float32Array(width * height)
  for (let i = 0; i < data.length; i += 1) {
    const reach = Math.hypot((i % width) * step - margin - center[0], Math.floor(i / width) * step - margin - center[1])
    data[i] = Math.min(1, Math.max(0, (60 - reach) / step + 0.5))
  }
  return { logo: { width: 24, height: 24, pieces: [{ path: 'M0 0' }] }, x: 0, y: 0, scale: 1, away: distances({ width, height, data }) }
}

const ripples = (engraving: Engraving) => engraving.flatMap((layer) => ('segments' in layer && layer.segments ? [...layer.segments] : []))

describe('grabado de una marca', () => {
  it('las ondas salen del logotipo, sin pisarlo, y llenan la tarjeta', () => {
    const lines = ripples(engraveBrand('Spotify ane', round()))
    expect(lines.length / 4).toBeGreaterThan(2_000)
    expect(lines.length / 4).toBeLessThan(26_000)
    const points = lines.filter((_, i) => i % 2 === 0).map((x, i) => [x, lines[i * 2 + 1]])
    expect(points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true)
    expect(Math.min(...points.map(([x, y]) => Math.hypot(x - BOX.right + BOX.width / 2, y - BOX.middle)))).toBeGreaterThan(62)
    expect(Math.min(...points.map(([x]) => x))).toBeLessThanOrEqual(0)
    expect(Math.max(...points.map(([, y]) => y))).toBeGreaterThanOrEqual(PLATE.height)
  })

  it('dos cuentas de la misma marca no llevan las mismas', () => {
    const [a, b] = ['ane', 'jon'].map((who) => ripples(engraveBrand(`Spotify ${who}`, round())))
    expect(a).toEqual(ripples(engraveBrand('Spotify ane', round())))
    expect(a).not.toEqual(b)
  })
})
