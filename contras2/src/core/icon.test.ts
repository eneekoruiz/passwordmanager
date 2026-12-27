import { describe, expect, it } from 'vitest'
import { contrast } from './color'
import { ICON_SIDE, readIcon } from './icon'

type Paint = (x: number, y: number) => readonly [r: number, g: number, b: number, a?: number] | null

/** Un icono de mentira: `paint` da el color de cada punto, con el centro en 0, 0 y el borde en ±1. */
function icon(paint: Paint) {
  const pixels = new Uint8ClampedArray(ICON_SIDE * ICON_SIDE * 4)
  for (let i = 0; i < ICON_SIDE * ICON_SIDE; i += 1) {
    const [r, g, b, a = 255] = paint(((i % ICON_SIDE) / ICON_SIDE) * 2 - 1, (Math.floor(i / ICON_SIDE) / ICON_SIDE) * 2 - 1) ?? [0, 0, 0, 0]
    pixels.set([r, g, b, a], i * 4)
  }
  return pixels
}

const loops = (path = '') => path.split('M').length - 1
const isBar = (x: number, y: number) => Math.abs(x) < 0.5 && Math.abs(y) < 0.16
const near = (color: string, r: number, g: number, b: number) => [r, g, b].every((value, i) => Math.abs(parseInt(color.slice(1 + i * 2, 3 + i * 2), 16) - value) < 12)

describe('icono de una web', () => {
  it('de un cuadrado de color saca la tarjeta de ese color y el dibujo de dentro', () => {
    const read = readIcon(icon((x, y) => (isBar(x, y) ? [255, 255, 255] : [0, 68, 129])))!
    expect(near(read.colors[0], 0, 68, 129)).toBe(true)
    expect(loops(read.logo.pieces[0].path)).toBe(1)
    expect(read.mark).toBe(read.logo.pieces[0].path)
  })

  it('un fondo blanco no es un color: manda el del dibujo', () => {
    for (const ground of [[255, 255, 255], null] as const) {
      const read = readIcon(icon((x, y) => (isBar(x, y) ? [135, 27, 118] : ground)))!
      expect(near(read.colors[0], 135, 27, 118)).toBe(true)
      expect(loops(read.logo.pieces[0].path)).toBe(1)
    }
  })

  it('entiende las chapas redondas y guarda el segundo color para el grabado', () => {
    const read = readIcon(icon((x, y) => (Math.hypot(x, y) > 0.95 ? null : isBar(x, y) ? [255, 170, 0] : [30, 34, 60])))!
    expect(near(read.colors[0], 30, 34, 60)).toBe(true)
    expect(near(read.colors[2]!, 255, 170, 0)).toBe(true)
    expect(loops(read.logo.pieces[0].path)).toBe(1)
  })

  it('una chapa lisa se queda con su silueta', () => {
    const read = readIcon(icon((x, y) => (Math.hypot(x, y) > 0.8 ? null : [220, 30, 40])))!
    expect(near(read.colors[0], 220, 30, 40)).toBe(true)
    expect(loops(read.logo.pieces[0].path)).toBe(1)
  })

  it('en un cuadrado lleno, el dibujo puede llegar hasta los lados', () => {
    const read = readIcon(icon((x, y) => (Math.hypot(x, y) < 1 ? [255, 108, 55] : [255, 255, 255])))!
    expect(near(read.colors[0], 255, 108, 55)).toBe(true)
    expect(read.logo.pieces[0].path.length).toBeGreaterThan(1500)
  })

  it('lo que tiene muchos colores se dibuja con todos ellos', () => {
    const inks = [[230, 40, 40], [40, 160, 60], [40, 90, 220], [250, 200, 20], [120, 30, 160]] as const
    const wheel = readIcon(icon((x, y) => (Math.hypot(x, y) > 0.9 ? null : inks[Math.floor(((Math.atan2(y, x) + Math.PI) / (Math.PI * 2)) * 4.999)])))!
    expect(wheel.mark).toBeNull()
    expect(wheel.logo.pieces).toHaveLength(5)
    for (const { color } of wheel.logo.pieces) expect(contrast(color!, wheel.colors[0])).toBeGreaterThan(1.3)
  })

  it('en una chapa, el color del fondo no se dibuja: es el de la tarjeta', () => {
    const inks = [[255, 255, 255], [255, 204, 51], [101, 188, 70]] as const
    const read = readIcon(icon((x, y) => (Math.hypot(x, y) > 0.95 ? null : Math.abs(x) < 0.5 && Math.abs(y) < 0.45 ? inks[Math.floor((y + 0.45) / 0.301)] : [222, 88, 51])))!
    expect(near(read.colors[0], 222, 88, 51)).toBe(true)
    expect(read.logo.pieces).toHaveLength(3)
  })

  it('un icono vacío o liso no vale', () => {
    expect(readIcon(icon(() => null))).toBeNull()
    expect(readIcon(icon(() => [20, 120, 200]))).toBeNull()
  })
})
