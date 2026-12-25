import { describe, expect, it } from 'vitest'
import { createIdentity, createPlatform } from '../../../src/utils/identity'
import { accessLabel, passwordOf, searchAccounts, sortAccounts, toWalletAccounts, totpSecretOf, twoFactorLabel } from './account'

const identity = {
  ...createIdentity('ane@example.com'),
  platforms: [
    createPlatform('Spotify', { username: 'ane.music', accessCount: 2 }),
    createPlatform('Amazon', { accessCount: 9 }),
    createPlatform('Ángel Store', { accessCount: 1 }),
  ],
}
const local = { ...createIdentity(), platforms: [createPlatform('Router')] }
const accounts = toWalletAccounts([identity, local])

describe('cuentas de la cartera', () => {
  it('usa el usuario como distintivo y, si no hay, el correo', () => {
    expect(accounts.map((a) => a.handle)).toEqual(['ane.music', 'ane@example.com', 'ane@example.com', ''])
    expect(accounts[3].email).toBeNull()
  })

  it('ordena por nombre sin tropezar con las tildes, y por uso', () => {
    expect(sortAccounts(accounts, 'alpha-asc').map((a) => a.name)).toEqual(['Amazon', 'Ángel Store', 'Router', 'Spotify'])
    expect(sortAccounts(accounts, 'usage-desc')[0].name).toBe('Amazon')
  })

  it('busca por nombre, usuario y correo, sin tildes', () => {
    expect(searchAccounts(accounts, 'angel').map((a) => a.name)).toEqual(['Ángel Store'])
    expect(searchAccounts(accounts, 'spoti music')).toHaveLength(1)
    expect(searchAccounts(accounts, 'example')).toHaveLength(3)
    expect(searchAccounts(accounts, '  ')).toHaveLength(4)
  })

  it('explica cómo se entra sin contraseña', () => {
    const sso = createPlatform('Figma', { accessMethods: [{ id: '1', type: 'SSO', providers: ['Google'], email: null }] })
    expect(passwordOf(sso)).toBe('')
    expect(accessLabel(sso)).toBe('Entras con Google')
    expect(accessLabel(createPlatform('Nada'))).toBe('Sin contraseña guardada')
    const withPassword = createPlatform('Con', { accessMethods: [{ id: '1', type: 'PASSWORD', password: 'x1' }] })
    expect(accessLabel(withPassword)).toBe('')
    expect(passwordOf(withPassword)).toBe('x1')
  })

  it('encuentra el código 2FA venga en el campo nuevo o en el antiguo', () => {
    const totp = { id: 't', type: 'TOTP' as const, secret: ' JBSWY3DPEHPK3PXP ' }
    expect(totpSecretOf(createPlatform('A', { twoFactorAuths: [totp] }))).toBe('JBSWY3DPEHPK3PXP')
    expect(totpSecretOf({ ...createPlatform('B'), twoFactorAuths: [], twoFactorAuth: totp })).toBe('JBSWY3DPEHPK3PXP')
    expect(totpSecretOf(createPlatform('C'))).toBeNull()
    expect(twoFactorLabel(createPlatform('A', { twoFactorAuths: [totp], hardwareKey: true }))).toBe('App de códigos, Llave física')
  })
})
