import { describe, expect, it } from 'vitest'
import type { LocalCategory, LocalVaultItem, WifiVaultItem } from '../../../src/types'
import { createLocalVaultItem } from '../../../src/utils/vaultItem'
import { cardNetwork, deadlineOf, deadlineText, folderList, folderTree, groupDigits, moneyText, needsAttention, parseDay, searchLocal, wifiCode } from './local'

const make = (type: LocalVaultItem['type'], fields: object) => ({ ...createLocalVaultItem(type), ...fields }) as LocalVaultItem
const now = new Date(2026, 11, 24, 18, 30)

describe('fechas', () => {
  it('entiende días enteros y el mes de una tarjeta', () => {
    expect(parseDay('2031-10-14')).toEqual(new Date(2031, 9, 14))
    expect(parseDay('02/28')).toEqual(new Date(2028, 1, 29))
    expect(parseDay('2/2027')).toEqual(new Date(2027, 1, 28))
    for (const wrong of ['', null, undefined, '2031-02-30', '13/27', 'mañana']) expect(parseDay(wrong)).toBeNull()
  })

  it('cuenta los días desde hoy, no desde esta hora', () => {
    const dni = make('DOCUMENT', { hasExpiry: true, expiryDate: '2026-12-25' })
    expect(deadlineOf(dni, now)).toMatchObject({ days: 1, state: 'soon' })
    expect(deadlineText(dni, deadlineOf(dni, now)!)).toBe('Caduca mañana')
    expect(deadlineOf(make('DOCUMENT', { hasExpiry: false, expiryDate: '2020-01-01' }), now)).toBeNull()
  })

  it('avisa de un DNI caducado, pero no de una garantía que ya acabó', () => {
    expect(needsAttention(make('DOCUMENT', { hasExpiry: true, expiryDate: '2025-03-03' }), now)).toBe(true)
    expect(needsAttention(make('INVOICE', { warrantyExpiry: '2025-03-03' }), now)).toBe(false)
    expect(needsAttention(make('INVOICE', { warrantyExpiry: '2027-01-10' }), now)).toBe(true)
    expect(needsAttention(make('SECURE_NOTE', {}), now)).toBe(false)
  })
})

describe('tarjetas del banco', () => {
  it('agrupa el número y sabe de qué red es', () => {
    expect(groupDigits('4111 1111 1111 1111')).toEqual(['4111', '1111', '1111', '1111'])
    expect(groupDigits('378282246310005')).toEqual(['3782', '822463', '10005'])
    expect(cardNetwork('4111111111111111')).toBe('Visa')
    expect(cardNetwork('5555 5555 5555 4444')).toBe('Mastercard')
    expect(cardNetwork('2223003122003222')).toBe('Mastercard')
    expect(cardNetwork('378282246310005')).toBe('American Express')
    expect(cardNetwork('')).toBeNull()
  })
})

describe('Wi-Fi', () => {
  const net = (fields: object) => make('WIFI', fields) as WifiVaultItem
  it('escapa lo que rompería el QR', () => {
    expect(wifiCode(net({ ssid: 'Casa;2', password: 'a:b"c\\d,e' }))).toBe('WIFI:T:WPA;S:Casa\\;2;P:a\\:b\\"c\\\\d\\,e;;')
    expect(wifiCode(net({ ssid: 'Bar', securityType: 'OPEN' }))).toBe('WIFI:T:nopass;S:Bar;;')
  })
})

describe('dinero', () => {
  it('admite coma, punto y lo que no es un número', () => {
    expect(moneyText('1.249,90', 'EUR').replace(/\s/g, ' ')).toBe('1249,90 €')
    expect(moneyText('42.5').replace(/\s/g, ' ')).toBe('42,50 €')
    expect(moneyText('gratis', 'EUR')).toBe('gratis')
    expect(moneyText('12', '??')).toBe('12 ??')
    expect(moneyText('')).toBe('')
  })
})

describe('carpetas y búsqueda', () => {
  const folder = (id: string, parentId?: string): LocalCategory => ({ id, label: id, type: 'SECURE_NOTE', parentId })
  const folders = [folder('casa'), folder('luz', 'casa'), folder('2025', 'luz'), folder('coche'), folder('suelta', 'ya-no-existe')]

  it('incluye lo que cuelga de una carpeta', () => {
    expect(folderTree(folders, 'casa')).toEqual(new Set(['casa', 'luz', '2025']))
  })

  it('las lista en su sitio y no pierde las huérfanas', () => {
    expect(folderList(folders).map(({ folder, depth }) => `${depth}${folder.id}`)).toEqual(['0casa', '1luz', '22025', '0coche', '0suelta'])
  })

  it('encuentra por contenido visible, no por secretos', () => {
    const items = [make('SECURE_NOTE', { title: 'Alarma', markdown: 'La caja está en el armario' }), make('WIFI', { ssid: 'Casa', password: 'armario' })]
    expect(searchLocal(items, 'ARMARIO').map((item) => item.type)).toEqual(['SECURE_NOTE'])
    expect(searchLocal(items, 'wi-fi')).toHaveLength(1)
  })
})
