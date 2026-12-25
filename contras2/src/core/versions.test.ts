import { describe, expect, it } from 'vitest'
import type { DocumentVaultItem, FileAttachment, FinanceVaultItem } from '../../../src/types'
import { createLocalVaultItem, normalizeLocalVaultItem } from '../../../src/utils/vaultItem'
import { addPast, dropVersion, otherFiles, pastVersions, renew, restore, scanOf, spanText } from './versions'

const file = (id: string, extra: Partial<FileAttachment> = {}): FileAttachment => ({ id, name: id, size: 1, mimeType: 'image/jpeg', uploadedAt: '', chunks: 0, role: 'front', isScan: true, ...extra })
const dni = (fields: Partial<DocumentVaultItem> = {}) =>
  ({ ...createLocalVaultItem('DOCUMENT'), title: 'DNI', hasExpiry: true, expiryDate: '2026-12-20', validFrom: '2016-12-20', attachments: [file('viejo')], ...fields }) as DocumentVaultItem
const today = new Date(2026, 11, 24)

describe('renovar', () => {
  const renewed = renew(dni(), { attachments: [file('nuevo')], validFrom: '2026-12-24', expiry: '2036-12-24' }, today)

  it('pone el nuevo delante y guarda el de antes con su foto y sus fechas', () => {
    expect(renewed).toMatchObject({ expiryDate: '2036-12-24', validFrom: '2026-12-24', attachments: [{ id: 'nuevo' }] })
    const [old] = pastVersions(renewed)
    expect(old.attachments[0].id).toBe('viejo')
    expect(spanText(old)).toBe('20 dic 2016 – 20 dic 2026')
  })

  it('si llegó antes de caducar, el de antes acaba el día del cambio', () => {
    const [old] = pastVersions(renew(dni({ expiryDate: '2030-01-01' }), { attachments: [] }, today))
    expect(spanText(old)).toBe('20 dic 2016 – 24 dic 2026')
  })

  it('aguanta varias renovaciones, de la más reciente a la más antigua, y guardar en la bóveda', () => {
    const twice = normalizeLocalVaultItem(renew(renewed, { attachments: [file('otro')], expiry: '2046-01-01' }, new Date(2036, 0, 1))) as DocumentVaultItem
    expect(pastVersions(twice).map((version) => version.attachments[0].id)).toEqual(['nuevo', 'viejo'])
    expect(twice.attachments).toMatchObject([{ id: 'otro' }])
  })

  it('no archiva un documento vacío', () => {
    expect(renew(dni({ attachments: [], expiryDate: null, hasExpiry: false, validFrom: null }), { attachments: [file('nuevo')] }).pastVersions).toEqual([])
  })
})

describe('historial', () => {
  it('una antigua va detrás sin tocar la de ahora', () => {
    const item = addPast(dni(), { attachments: [file('familia-2009')], validFrom: '2009-05-01', expiry: '2014-05-01' }, null, today)
    expect(item).toMatchObject({ expiryDate: '2026-12-20', attachments: [{ id: 'viejo' }] })
    expect(pastVersions(item).map(spanText)).toEqual(['1 may 2009 – 1 may 2014'])
  })

  it('se puede volver a poner como la actual, sin perder ninguna', () => {
    const item = renew(dni(), { attachments: [file('nuevo')], expiry: '2036-12-24' }, today)
    const back = restore(item, pastVersions(item)[0].id, today)
    expect(back.attachments).toMatchObject([{ id: 'viejo' }])
    expect(back.expiryDate).toBe('2026-12-20')
    expect(pastVersions(back).map((version) => version.attachments[0].id)).toEqual(['nuevo'])
    expect(restore(item, 'no-existe')).toBe(item)
  })

  it('solo se borra la que se pide', () => {
    const item = renew(dni(), { attachments: [file('nuevo')] }, today)
    expect(dropVersion(item, pastVersions(item)[0].id).pastVersions).toEqual([])
    expect(dropVersion(item, 'otra').pastVersions).toHaveLength(1)
  })

  it('en las del banco guarda el número y la caducidad de la anterior', () => {
    const card = { ...createLocalVaultItem('FINANCE'), title: 'Kutxabank', cardNumber: '4111111111111111', expiry: '08/26', cvv: '123' } as FinanceVaultItem
    const next = renew(card, { attachments: [], cardNumber: '4000000000000002', expiry: '08/31' }, today)
    expect(next).toMatchObject({ cardNumber: '4000000000000002', expiry: '08/31', cvv: null })
    expect(pastVersions(next)[0]).toMatchObject({ cardNumber: '4111111111111111', until: new Date(2026, 7, 31) })
  })
})

it('separa la cara y el dorso escaneados del resto de archivos', () => {
  const files = [file('b', { role: 'back' }), file('f'), file('pdf', { mimeType: 'application/pdf', isScan: undefined, role: undefined }), file('suelta', { isScan: undefined })]
  expect(scanOf(files)).toMatchObject({ front: { id: 'f' }, back: { id: 'b' } })
  expect(otherFiles(files).map(({ id }) => id)).toEqual(['pdf', 'suelta'])
  expect(scanOf(undefined)).toEqual({ front: null, back: null })
})
