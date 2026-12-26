import { describe, expect, it } from 'vitest'
import type { Platform } from '../types'
import { readContent, slim } from './share'

const platform = {
  id: 'original',
  name: 'Ejemplo',
  username: 'ane@example.com',
  url: 'https://ejemplo.com',
  accessMethods: [
    { id: 'a', type: 'PASSWORD', password: 'secreta' },
    { id: 'b', type: 'SSO', providers: ['Google'] },
  ],
  notes: 'una nota',
  customFields: [{ id: 'c', key: 'PIN', value: '1234' }],
  twoFactorAuths: [{ id: 'd', type: 'TOTP', secret: 'JBSWY3DPEHPK3PXP' }],
  passwordHistory: [{ password: 'vieja', changedAt: '2026-01-01' }],
  apiKeys: [{ name: 'clave', key: 'no-debe-salir' }],
  attachments: [{ id: 'e', name: 'foto.jpg' }],
} as unknown as Platform

describe('compartir (misma lógica en las dos interfaces)', () => {
  it('por defecto solo sale lo justo para entrar', () => {
    const shared = slim(platform, { hasCodes: false, hasNotes: false })
    expect(shared.id).not.toBe('original')
    expect(shared.username).toBe('ane@example.com')
    expect(shared.url).toBe('https://ejemplo.com')
    expect(shared.notes).toBeUndefined()
    expect(shared.customFields).toBeUndefined()
    expect(shared.twoFactorAuths).toBeUndefined()
    expect(JSON.stringify(shared)).not.toContain('no-debe-salir')
    expect(JSON.stringify(shared)).not.toContain('vieja')
    expect(JSON.stringify(shared)).not.toContain('foto.jpg')
  })

  it('los extras solo salen si se piden', () => {
    const shared = slim(platform, { hasCodes: true, hasNotes: true, hasCustomFields: true })
    expect(shared.notes).toBe('una nota')
    expect(shared.customFields).toHaveLength(1)
    expect(shared.twoFactorAuths).toHaveLength(1)
  })

  it('ocultar la contraseña quita el método PASSWORD y deja el resto', () => {
    const shared = slim(platform, { hasCodes: false, hasNotes: false, hidePassword: true })
    expect(JSON.stringify(shared)).not.toContain('secreta')
    expect(shared.accessMethods).toHaveLength(1)
    expect(shared.accessMethods?.[0]?.type).toBe('SSO')
  })

  it('lee el contenido de un enlace de cualquiera de las dos interfaces', () => {
    const single = readContent({ type: 'single', senderEmail: 'ane@example.com', identityEmail: 'ane@example.com', data: { name: 'Ejemplo' } })
    expect(single.accounts).toHaveLength(1)
    expect(single.accounts[0].identityEmail).toBe('ane@example.com')
    const bundle = readContent({ type: 'bundle', senderEmail: 'ane@example.com', bundleName: 'Casa', data: [{ name: 'Uno' }, { name: 'Dos' }] })
    expect(bundle.name).toBe('Casa')
    expect(bundle.accounts).toHaveLength(2)
  })
})
