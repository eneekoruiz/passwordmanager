import { describe, expect, it } from 'vitest'
import type { Platform } from '../../../src/types'
import { createEmptyAccount } from '../../../src/utils/account'
import { passwordOf } from './account'
import { finishAccount, missingIn, withTwoFactorList } from './editing'

const account = (password: string, extra: Partial<Platform> = {}): Platform => ({
  ...createEmptyAccount(),
  name: 'Amazon',
  username: 'ane',
  accessMethods: password ? [{ id: 'm', type: 'PASSWORD', password }] : [],
  ...extra,
})
const checked = { lastVerifiedAt: '2026-01-01', lastVerifiedDate: '2026-01-01' }

describe('guardar una cuenta', () => {
  it('al cambiar la contraseña guarda la de antes y deja la nueva sin comprobar', () => {
    const before = account('vieja', { ...checked, exposedBreachCount: 7, ignoreExposedPasswordWarning: true })
    const after = finishAccount({ ...before, accessMethods: [{ id: 'm', type: 'PASSWORD', password: 'nueva' }] }, before, { isChecked: false, breaches: 0 })
    expect(passwordOf(after)).toBe('nueva')
    expect(after.passwordHistory).toMatchObject([{ password: 'vieja' }])
    expect(after).toMatchObject({ exposedBreachCount: 0, ignoreExposedPasswordWarning: false, lastVerifiedAt: undefined })
  })

  it('si la contraseña no cambia, no toca ni el historial ni la comprobación', () => {
    const before = account('misma', { ...checked, exposedBreachCount: 2 })
    const after = finishAccount({ ...before, notes: 'hola' }, before, { isChecked: false, breaches: null })
    expect(after).toMatchObject({ ...checked, exposedBreachCount: 2, notes: 'hola' })
    expect(after.passwordHistory).toBeUndefined()
  })

  it('quitar la contraseña tampoco la pierde', () => {
    const before = account('vieja')
    const after = finishAccount({ ...before, accessMethods: [{ id: 'k', type: 'PASSKEY' }] }, before, { isChecked: true, breaches: null })
    expect(after.passwordHistory).toMatchObject([{ password: 'vieja' }])
    expect(after.lastVerifiedAt).toBeUndefined()
  })

  it('conserva lo que el formulario no enseña', () => {
    const before = account('x', { isLocalOnly: true, tags: ['compras'], accessCount: 4, attachments: [{ id: 'f', name: 'a.pdf', size: 1, mimeType: '', uploadedAt: '', chunks: 1 }] })
    expect(finishAccount({ ...before }, before, { isChecked: false, breaches: null })).toMatchObject({ isLocalOnly: true, tags: ['compras'], accessCount: 4, attachments: [{ id: 'f' }] })
  })

  it('no pierde el segundo paso por correo', () => {
    const draft = account('x', { twoFactorAuths: [{ id: '1', type: 'EMAIL', phone: ' ane@example.com ' }, { id: '2', type: 'PIN', pin: '1234' }, { id: '3', type: 'TOTP', secret: '' }] })
    const after = finishAccount(draft, null, { isChecked: false, breaches: null })
    expect(after.twoFactorAuths).toMatchObject([{ type: 'EMAIL', phone: 'ane@example.com' }, { type: 'PIN', pin: '1234' }])
  })
})

describe('antes de guardar', () => {
  it('pide nombre y una forma de entrar', () => {
    expect(missingIn(account('x', { name: ' ' }))).toMatch(/web/)
    expect(missingIn(account(''))).toMatch(/contraseña/)
    expect(missingIn(account('x'))).toBeNull()
    expect(missingIn(account('', { linkedPhone: '600' }))).toBeNull()
    expect(missingIn({ ...account(''), accessMethods: [{ id: 's', type: 'SSO', providers: [], email: null }] })).toMatch(/contraseña/)
  })

  it('pasa a la lista el segundo paso de las cuentas antiguas', () => {
    expect(withTwoFactorList(account('x', { twoFactorAuth: 'JBSWY3DP' })).twoFactorAuths).toMatchObject([{ type: 'TOTP', secret: 'JBSWY3DP' }])
    expect(withTwoFactorList(account('x', { twoFactorAuth: { id: 'n', type: 'NONE' } })).twoFactorAuths).toEqual([])
  })
})
