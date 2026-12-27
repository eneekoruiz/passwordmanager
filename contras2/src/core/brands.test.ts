import { describe, expect, it } from 'vitest'
import { marks } from 'virtual:brand-marks'
import { ALIASES, BRANDS } from './brandColors'
import { contrast } from './color'
import { READABLE, initialOf, markOf, skinFrom, skinOf, underText } from './brands'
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

  it('se lee en todas las marcas, también en las que traen su color del logotipo o de su web', () => {
    const skins = [...Object.keys(BRANDS), ...Object.keys(marks), 'Panadería Ogi Berri', 'Gimnasio', 'Ayuntamiento'].map((name) => [name, skinOf(name)] as const)
    for (const color of ['#ffee00', '#ff7a00', '#00c2a8', '#7f7f7f', '#ffffff', '#000000']) skins.push([color, skinFrom([color, color])])
    for (const [name, skin] of skins) {
      const { head, foot } = underText(skin)
      expect(contrast(skin.ink, head), `${name} arriba`).toBeGreaterThanOrEqual(READABLE)
      expect(contrast(skin.ink, foot), `${name} abajo`).toBeGreaterThanOrEqual(READABLE)
    }
  })

  it('escribe las claves como las busca', () => {
    for (const key of [...Object.keys(BRANDS), ...Object.keys(ALIASES), ...Object.keys(marks)]) expect(brandKey(key)).toBe(key)
    for (const target of Object.values(ALIASES)) expect(BRANDS).toHaveProperty(target)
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
