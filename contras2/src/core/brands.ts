import { marks } from 'virtual:brand-marks'
import { ALIASES, BRANDS, type BrandColors } from './brandColors'
import { brandKey } from './brandKey'
import { contrast, luminance, mix } from './color'
import type { Logo } from './engraving'

/** Cómo es la tarjeta de una marca. */
export interface Skin {
  from: string
  to: string
  /** Color de las líneas del grabado. */
  line: string
  /** Texto legible encima. */
  ink: '#ffffff' | '#14171a'
}

/** Para lo que no se conoce: tonos de tarjeta de verdad, ninguno chillón. */
const FALLBACK: BrandColors[] = [
  ['#2f6f8f', '#1b465d'],
  ['#8a4b5e', '#5b2c3b'],
  ['#4a6b46', '#2d452b'],
  ['#6a5a94', '#42365f'],
  ['#a0642f', '#6d3f17'],
  ['#3d5f9c', '#243c69'],
  ['#2f7f76', '#1a4f49'],
  ['#8f4238', '#5c251f'],
  ['#59636e', '#363d45'],
  ['#7a6a2e', '#4e4218'],
]

/** «Google Drive», «Amazon España», «github.com»: si el nombre entero no es una marca, vale su primera palabra. */
function lookup<T>(name: string, table: Record<string, T>): T | undefined {
  const own = (key: string) => (Object.hasOwn(table, key) ? table[key] : undefined)
  const find = (text: string) => {
    const key = brandKey(text)
    return own(key) ?? own(ALIASES[key] ?? '')
  }
  return find(name) ?? find(name.trim().split(/[\s.\-_/]+/)[0] ?? '')
}

function hash(text: string): number {
  let value = 7
  for (const char of text) value = (value * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  return value
}

/** Una marca que solo trae un color: el negro puro se levanta un poco, para que se vea que es una tarjeta. */
function fromOneColor(hex: string): BrandColors {
  return luminance(hex) < 0.012 ? ['#2e3033', '#0c0d0e'] : [hex, null]
}

/** `found`: los colores que se han leído del icono de la web, para las marcas que la app no conoce. */
export function skinOf(name: string, found?: BrandColors): Skin {
  const mark = markOf(name)
  const colors = lookup(name, BRANDS) ?? (mark ? fromOneColor(mark.color) : (found ?? FALLBACK[hash(brandKey(name)) % FALLBACK.length]))
  return skinFrom(colors)
}

/** Lo que pide la norma (WCAG AA) para que un texto pequeño se lea. */
export const READABLE = 4.5
const INKS = [
  { ink: '#ffffff', away: '#000000', depth: 0.3 },
  { ink: '#14171a', away: '#ffffff', depth: 0.12 },
] as const

/** El color que hay de verdad detrás del texto de arriba y del de abajo (ver `.is-plastic`: la luz entra por la esquina). */
export const underText = ({ from, to }: Pick<Skin, 'from' | 'to'>) => ({ head: mix(from, '#ffffff', 0.07), foot: mix(from, to, 0.78) })

/** Mueve un color lo justo hacia el blanco o el negro hasta que cumpla. */
function until(color: string, away: string, isFine: (color: string) => boolean): { color: string; moved: number } {
  for (let moved = 0; moved < 1; moved += 0.02) {
    const next = mix(color, away, moved)
    if (isFine(next)) return { color: next, moved }
  }
  return { color: away, moved: 1 }
}

export function skinFrom([from, to, second]: BrandColors): Skin {
  // Texto blanco o negro: el que obligue a tocar menos los colores de la marca. A igualdad, blanco.
  const [white, black] = INKS.map(({ ink, away, depth }) => {
    const head = until(from, away, (color) => contrast(ink, underText({ from: color, to: color }).head) >= READABLE)
    const foot = until(to ?? mix(head.color, '#000000', depth), away, (color) => contrast(ink, underText({ from: head.color, to: color }).foot) >= READABLE)
    return { ink, from: head.color, to: foot.color, moved: head.moved + foot.moved }
  })
  const best = white.moved <= black.moved + 0.04 ? white : black
  const plain = best.ink === '#ffffff' ? mix(best.from, '#ffffff', 0.62) : mix(best.to, '#000000', 0.62)
  // El segundo color, solo si se distingue de la tarjeta.
  const line = second && contrast(second, best.to) >= 1.6 ? second : plain
  return { from: best.from, to: best.to, ink: best.ink, line }
}

/** El logotipo, si va dentro de la app. Así no hay que pedírselo a nadie ni decir qué webs usas. */
export function markOf(name: string): { color: string; path: string; logo: Logo } | null {
  const mark = lookup(name, marks)
  if (!mark) return null
  const [hex, path, colorful] = mark
  const logo = logos.get(mark) ?? (colorful ? { width: colorful[0], height: colorful[1], pieces: colorful[2].map(([color, piece]) => ({ color, path: piece })) } : plainLogo(path))
  logos.set(mark, logo)
  return { color: `#${hex.toLowerCase()}`, path, logo }
}

/** Siempre el mismo objeto para la misma marca: así su grabado se calcula una sola vez. */
const logos = new WeakMap<object, Logo>()

/** Un logotipo de un solo color, en 24 × 24. */
export const plainLogo = (path: string): Logo => ({ width: 24, height: 24, pieces: [{ path }] })

export function initialOf(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?'
}
