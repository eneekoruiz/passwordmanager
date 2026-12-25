import { describe, expect, it } from 'vitest'
import { PLATE, engrave, type Engraving, type Motif } from './engraving'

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
