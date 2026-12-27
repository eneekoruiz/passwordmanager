import { describe, expect, it } from 'vitest'
import { contours, distances, trace, type Grid } from './outline'

/** Un círculo con el borde suave, y si se quiere, con un agujero. */
function disc(size: number, radius: number, hole = 0): Grid {
  const data = new Float32Array(size * size)
  for (let i = 0; i < data.length; i += 1) {
    const reach = Math.hypot((i % size) - size / 2, Math.floor(i / size) - size / 2)
    data[i] = Math.min(1, Math.max(0, radius - reach + 0.5)) * (hole ? Math.min(1, Math.max(0, reach - hole + 0.5)) : 1)
  }
  return { width: size, height: size, data }
}

const loopsOf = (path: string) => path.split('M').slice(1).map((loop) => loop.slice(0, -1).split('L').map((point) => point.split(' ').map(Number)))
const area = (loop: number[][]) => loop.reduce((sum, [x, y], i) => sum + (x * loop[(i + 1) % loop.length][1] - loop[(i + 1) % loop.length][0] * y) / 2, 0)

describe('distancias', () => {
  it('mide desde el borde, fuera y dentro', () => {
    const { data } = distances(disc(80, 20))
    const at = (x: number, y: number) => data[y * 80 + x]
    expect(at(40, 40)).toBeCloseTo(-20, 0)
    expect(at(70, 40)).toBeCloseTo(10, 0)
    expect(at(10, 10)).toBeCloseTo(Math.hypot(30, 30) - 20, 0)
  })

  it('no se rompe sin forma, ni cuando lo llena todo', () => {
    for (const alpha of [0, 1]) {
      const { data } = distances({ width: 9, height: 5, data: new Float32Array(45).fill(alpha) })
      expect(data.every((value) => !Number.isNaN(value))).toBe(true)
    }
  })
})

describe('curvas de nivel', () => {
  it('salen a la distancia que se pide', () => {
    const lines = contours(distances(disc(90, 18)), [4, 12])
    expect(lines.length).toBeGreaterThan(200)
    for (let i = 0; i < lines.length; i += 2) {
      const reach = Math.hypot(lines[i] - 45, lines[i + 1] - 45) - 18
      expect(Math.min(Math.abs(reach - 4), Math.abs(reach - 12))).toBeLessThan(0.7)
    }
  })
})

describe('contorno', () => {
  it('cierra cada vuelta, y los agujeros giran al revés', () => {
    const loops = loopsOf(trace(disc(60, 24, 10), 0.5, 1))
    expect(loops).toHaveLength(2)
    const areas = loops.map(area).sort((a, b) => a - b)
    expect(areas[1]).toBeCloseTo(Math.PI * 24 ** 2, -2)
    expect(areas[0]).toBeCloseTo(-Math.PI * 10 ** 2, -1.5)
  })

  it('también si la forma toca el borde', () => {
    const [loop] = loopsOf(trace({ width: 10, height: 6, data: new Float32Array(60).fill(1) }, 0.5, 2))
    expect(Math.abs(area(loop))).toBeCloseTo(10 * 6 * 4, -1.7)
  })
})
