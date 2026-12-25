import { describe, expect, it } from 'vitest'
import { marks } from 'virtual:brand-marks'
import { BRAND_ALIASES, KNOWN_BRANDS, contrast, initialOf, markOf, skinOf } from './brands'
import { brandKey } from './brandKey'

describe('color de las tarjetas', () => {
  it('reconoce la marca con mayúsculas, dominios y apellidos', () => {
    const amazon = skinOf('Amazon')
    expect(skinOf('  AMAZON ')).toEqual(amazon)
    expect(skinOf('amazon.es')).toEqual(amazon)
    expect(skinOf('Amazon España')).toEqual(amazon)
    expect(skinOf('Prime Video')).not.toEqual(amazon)
    expect(skinOf('Disney+')).toEqual(skinOf('Disney Plus'))
  })

  it('da siempre el mismo color a una marca desconocida', () => {
    expect(skinOf('Panadería Ogi Berri')).toEqual(skinOf('panaderia ogi berri'))
    expect(skinOf('constructor')).toHaveProperty('from')
  })

  it('mantiene legible el nombre en todas las marcas, también en las que traen su color del logotipo', () => {
    for (const name of [...KNOWN_BRANDS, ...Object.keys(marks), 'Panadería Ogi Berri', 'Gimnasio', 'Ayuntamiento']) {
      const skin = skinOf(name)
      expect(contrast(skin.ink, skin.from), `${name} arriba`).toBeGreaterThanOrEqual(2.8)
      expect(contrast(skin.ink, skin.to), `${name} abajo`).toBeGreaterThanOrEqual(2.8)
    }
  })

  it('escribe las claves como las busca', () => {
    for (const key of [...KNOWN_BRANDS, ...Object.keys(BRAND_ALIASES), ...Object.keys(marks)]) expect(brandKey(key)).toBe(key)
    for (const target of Object.values(BRAND_ALIASES)) expect(KNOWN_BRANDS).toContain(target)
  })
})

describe('logotipos', () => {
  it('trae los de las webs más comunes', () => {
    for (const name of ['Netflix', 'Spotify', 'GitHub', 'Google Drive', 'Twitter', 'Booking', 'paypal.com']) {
      expect(markOf(name)?.path, name).toMatch(/^M/i)
    }
    expect(markOf('Panadería Ogi Berri')).toBeNull()
  })

  it('y si no lo hay, la inicial', () => {
    expect(initialOf('  ñam')).toBe('Ñ')
    expect(initialOf('')).toBe('?')
  })
})
