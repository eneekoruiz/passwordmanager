/**
 * Geometría de la cartera. Todo es aritmética pura (sin DOM) para poder probarla
 * y para no medir cada tarjeta: con 200 cuentas solo se pintan las que se ven.
 */

/** Proporción de una tarjeta bancaria (ISO/IEC 7810 ID-1). */
export const CARD_RATIO = 85.6 / 53.98

export const PEEK_MIN = 62
export const PEEK_MAX = 104
/** Alto de la franja inferior donde se recogen las demás tarjetas al abrir una. */
export const PILE_HEIGHT = 64
/** Lo que tapa la barra de abajo. */
export const NAV_HEIGHT = 96
const PILE_STEP = 10
const PILE_CARDS = 4

export interface StackLayout {
  count: number
  cardHeight: number
  /** Alto de la cabecera que va antes de la primera tarjeta. */
  offset: number
  viewportHeight: number
}

/** Cuánto asoma cada tarjeta: con pocas se abren para llenar la pantalla. */
export function peekFor({ count, cardHeight, offset, viewportHeight }: StackLayout): number {
  if (count <= 1) return PEEK_MAX
  const free = viewportHeight - offset - cardHeight - NAV_HEIGHT - 12
  return Math.min(PEEK_MAX, Math.max(PEEK_MIN, Math.floor(free / (count - 1))))
}

export function cardTop(index: number, peek: number, offset: number): number {
  return offset + index * peek
}

export function contentHeight(layout: StackLayout, peek: number, bottomPadding = NAV_HEIGHT + 24): number {
  if (layout.count === 0) return layout.offset
  return cardTop(layout.count - 1, peek, layout.offset) + layout.cardHeight + bottomPadding
}

/** Rango [desde, hasta) de tarjetas que hay que pintar, con margen por arriba y por abajo. */
export function visibleRange(layout: StackLayout, peek: number, scrollTop: number, overscan = 360): [number, number] {
  const first = Math.floor((scrollTop - overscan - layout.offset - layout.cardHeight) / peek)
  const last = Math.ceil((scrollTop + layout.viewportHeight + overscan - layout.offset) / peek)
  return [Math.max(0, Math.min(layout.count, first)), Math.max(0, Math.min(layout.count, last))]
}

/**
 * Posición de una tarjeta que no es la abierta. Las más cercanas a la abierta asoman
 * escalonadas abajo; el resto espera fuera de la pantalla.
 */
export function pileTop(index: number, openIndex: number, layout: StackLayout, scrollTop: number): number {
  const floor = scrollTop + layout.viewportHeight
  const pile = pileIndices(openIndex, layout.count)
  const slot = pile.indexOf(index)
  if (slot === -1) return floor + 24
  return floor - PILE_HEIGHT + 10 + slot * PILE_STEP
}

/** Las (hasta) cuatro tarjetas vecinas de la abierta, en orden de pila. */
export function pileIndices(openIndex: number, count: number): number[] {
  const picked: number[] = []
  for (let step = 1; picked.length < PILE_CARDS && step < count; step += 1) {
    if (openIndex + step < count) picked.push(openIndex + step)
    if (picked.length < PILE_CARDS && openIndex - step >= 0) picked.push(openIndex - step)
  }
  return picked.sort((a, b) => a - b)
}
