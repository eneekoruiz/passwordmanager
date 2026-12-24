import { describe, expect, it } from 'vitest'
import { BRAND_ALIASES, KNOWN_BRANDS, brandKey, cardInitial, cardSkin, contrast } from './brand'

const stops = (background: string) => background.match(/#[0-9a-f]{6}/g) ?? []

describe('color de las tarjetas', () => {
  it('reconoce la marca con mayúsculas, dominios y apellidos', () => {
    const amazon = cardSkin('Amazon').background
    expect(cardSkin('  AMAZON ').background).toBe(amazon)
    expect(cardSkin('amazon.es').background).toBe(amazon)
    expect(cardSkin('Amazon España').background).toBe(amazon)
    expect(cardSkin('Prime Video').background).not.toBe(amazon)
    expect(cardSkin('Disney+').background).toBe(cardSkin('Disney Plus').background)
  })

  it('da siempre el mismo color a una marca desconocida', () => {
    expect(cardSkin('Panadería Ogi Berri')).toEqual(cardSkin('panaderia ogi berri'))
  })

  it('mantiene legible el nombre en todas las marcas', () => {
    for (const name of [...KNOWN_BRANDS, 'Uno', 'Dos', 'Tres', 'Kutxabank', 'EHU', 'Renfe', 'Osakidetza']) {
      const skin = cardSkin(name)
      expect(contrast(skin.ink, stops(skin.background)[0]), name).toBeGreaterThanOrEqual(2.8)
    }
  })

  it('no tiene alias que apunten a la nada', () => {
    for (const target of Object.values(BRAND_ALIASES)) expect(KNOWN_BRANDS).toContain(target)
  })

  it('aguanta nombres raros', () => {
    expect(brandKey('¿?')).toBe('')
    expect(cardInitial('')).toBe('?')
    expect(cardInitial('ñoño')).toBe('Ñ')
    expect(cardSkin('').background).toContain('linear-gradient')
  })
})
