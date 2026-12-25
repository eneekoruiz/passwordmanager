import { describe, expect, it } from 'vitest'
import type { Platform } from '../types'
import { createPlatform, normalizeIdentityRecord } from './identity'

const load = (platform: object): Platform =>
  normalizeIdentityRecord({ id: 'i', email: 'ane@example.com', createdAt: '', updatedAt: '', platforms: [platform] }).platforms[0]

describe('abrir una identidad guardada', () => {
  it('conserva etiquetas, archivos, verificación y uso de cada cuenta', () => {
    const extras = {
      tags: ['compras'],
      attachments: [{ id: 'f', name: 'garantia.pdf', size: 1, mimeType: 'application/pdf', uploadedAt: '', chunks: 1 }],
      accessCount: 9,
      lastAccessedAt: '2026-01-02',
      lastVerifiedAt: '2026-01-01',
      lastVerifiedDate: '2026-01-01',
      lastUpdatedDate: '2025-12-01',
      isLocalOnly: true,
    }
    expect(load({ ...createPlatform('Amazon', { username: 'ane' }), ...extras })).toMatchObject(extras)
  })

  it('no arrastra la contraseña en claro del formato antiguo', () => {
    const migrated = load({ id: 'p', name: 'Amazon', authMethod: 'PASSWORD', password: 'vieja-clave-1' })
    expect(migrated).not.toHaveProperty('password')
    expect(migrated.accessMethods).toMatchObject([{ type: 'PASSWORD', password: 'vieja-clave-1' }])
  })
})
