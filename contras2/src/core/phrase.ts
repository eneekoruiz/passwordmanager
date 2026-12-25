import { secureRandomInt } from '../../../src/utils/random'

const CONSONANTS = ['b', 'c', 'd', 'f', 'g', 'j', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'z', 'ch', 'tr', 'br', 'cl', 'pl']
const VOWELS = ['a', 'e', 'i', 'o', 'u']
const any = (list: string[]) => list[secureRandomInt(list.length)]

/**
 * Una contraseña que se puede leer en voz alta: «Rimola-tazepo-cunedi-42». Las palabras son inventadas,
 * no salen de una lista: cada una suma unos 20 bits, así que cuatro ya no hay quien las adivine.
 */
export function makePhrase(words: number): string {
  const made = Array.from({ length: words }, () => Array.from({ length: 3 }, () => any(CONSONANTS) + any(VOWELS)).join(''))
  const [first, ...rest] = made
  return [first.charAt(0).toUpperCase() + first.slice(1), ...rest, secureRandomInt(90) + 10].join('-')
}
