import { describe, expect, it } from 'vitest'
import { PEEK_MAX, PEEK_MIN, cardTop, contentHeight, peekFor, pileIndices, pileTop, visibleRange, type StackLayout } from './stack'

const layout = (count: number): StackLayout => ({ count, cardHeight: 220, offset: 150, viewportHeight: 800 })

describe('cartera', () => {
  it('abre la pila con pocas tarjetas y la aprieta con muchas', () => {
    expect(peekFor(layout(3))).toBe(PEEK_MAX)
    expect(peekFor(layout(200))).toBe(PEEK_MIN)
  })

  it('siempre deja la última tarjeta entera dentro del contenido', () => {
    const l = layout(40)
    const peek = peekFor(l)
    expect(contentHeight(l, peek)).toBeGreaterThanOrEqual(cardTop(39, peek, l.offset) + l.cardHeight)
  })

  it('pinta solo las tarjetas cercanas a la pantalla, sin huecos', () => {
    const l = layout(200)
    const peek = peekFor(l)
    for (const scrollTop of [0, 1234, 5000, contentHeight(l, peek) - l.viewportHeight]) {
      const [from, to] = visibleRange(l, peek, scrollTop)
      expect(to - from).toBeLessThan(40)
      for (let i = 0; i < l.count; i += 1) {
        const top = cardTop(i, peek, l.offset)
        const onScreen = top + l.cardHeight > scrollTop && top < scrollTop + l.viewportHeight
        if (onScreen) expect(i >= from && i < to).toBe(true)
      }
    }
  })

  it('recoge abajo a las vecinas de la abierta, también en los extremos', () => {
    expect(pileIndices(10, 200)).toEqual([8, 9, 11, 12])
    expect(pileIndices(0, 200)).toEqual([1, 2, 3, 4])
    expect(pileIndices(199, 200)).toEqual([195, 196, 197, 198])
    expect(pileIndices(0, 1)).toEqual([])
    expect(pileIndices(1, 3)).toEqual([0, 2])
  })

  it('manda fuera de la pantalla a las que no caben en la pila', () => {
    const l = layout(200)
    expect(pileTop(9, 10, l, 500)).toBeLessThan(500 + l.viewportHeight)
    expect(pileTop(100, 10, l, 500)).toBeGreaterThan(500 + l.viewportHeight)
  })
})
