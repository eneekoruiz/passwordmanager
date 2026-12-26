import type { Identity, Platform, SortMode, TwoFactorConfig } from '../../../src/types'
import { accountDisplayName } from '../../../src/utils/account'
import { LOCAL_IDENTITY_EMAIL } from '../../../src/utils/identity'

/** Una cuenta con la identidad (correo) a la que pertenece: lo que representa una tarjeta. */
export interface WalletAccount {
  id: string
  identityId: string
  identityEmail: string
  platform: Platform
  name: string
  /** Correo real de la cuenta, o null si está en «sin correo». */
  email: string | null
  /** Lo que distingue dos tarjetas de la misma marca. */
  handle: string
}

export function toWalletAccounts(identities: Identity[]): WalletAccount[] {
  return identities.flatMap((identity) =>
    (identity.platforms ?? []).map((platform) => {
      const email = identity.email === LOCAL_IDENTITY_EMAIL ? null : identity.email
      return {
        id: platform.id,
        identityId: identity.id,
        identityEmail: identity.email,
        platform,
        name: accountDisplayName(platform),
        email,
        handle: platform.username?.trim() || email || '',
      }
    }),
  )
}

const time = (value?: string | null) => (value ? Date.parse(value) || 0 : 0)

export function sortAccounts(accounts: WalletAccount[], mode: SortMode): WalletAccount[] {
  const byName = (a: WalletAccount, b: WalletAccount) =>
    a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }) || a.handle.localeCompare(b.handle, 'es')
  const compare: Record<SortMode, (a: WalletAccount, b: WalletAccount) => number> = {
    'alpha-asc': byName,
    'alpha-desc': (a, b) => byName(b, a),
    'created-desc': (a, b) => time(b.platform.createdAt) - time(a.platform.createdAt) || byName(a, b),
    'created-asc': (a, b) => time(a.platform.createdAt) - time(b.platform.createdAt) || byName(a, b),
    'access-desc': (a, b) => time(b.platform.lastAccessedAt) - time(a.platform.lastAccessedAt) || byName(a, b),
    'usage-desc': (a, b) => (b.platform.accessCount ?? 0) - (a.platform.accessCount ?? 0) || byName(a, b),
  }
  return [...accounts].sort(compare[mode])
}

const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function searchAccounts(accounts: WalletAccount[], query: string): WalletAccount[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return accounts
  return accounts.filter((account) => {
    const text = fold([account.name, account.handle, account.email ?? '', ...(account.platform.tags ?? [])].join(' '))
    return words.every((word) => text.includes(word))
  })
}

export function passwordOf(platform: Platform): string {
  for (const method of platform.accessMethods ?? []) {
    if (method?.type === 'PASSWORD' && typeof method.password === 'string' && method.password.length > 0) return method.password
  }
  return ''
}

function twoFactorList(platform: Platform): TwoFactorConfig[] {
  const list = [...(platform.twoFactorAuths ?? [])]
  if (platform.twoFactorAuth && typeof platform.twoFactorAuth === 'object') list.push(platform.twoFactorAuth)
  return list.filter((item) => item && item.type !== 'NONE')
}

export function totpSecretOf(platform: Platform): string | null {
  return twoFactorList(platform).find((item) => item.type === 'TOTP' && item.secret?.trim())?.secret?.trim() ?? null
}

/** Cómo se entra cuando no hay contraseña guardada. */
export function accessLabel(platform: Platform): string {
  if (passwordOf(platform)) return ''
  for (const method of platform.accessMethods ?? []) {
    if (method?.type === 'SSO') {
      const providers = Array.isArray(method.providers) ? method.providers.filter(Boolean) : []
      return providers.length ? `Entras con ${providers.join(' o ')}` : 'Entras con otra cuenta'
    }
    if (method?.type === 'PASSKEY') return 'Entras con llave de acceso'
    if (method?.type === 'MAGIC_LINK') return 'Entras con un enlace al correo'
  }
  return 'Sin contraseña guardada'
}

export function twoFactorLabel(platform: Platform): string {
  const names: Record<TwoFactorConfig['type'], string> = {
    NONE: '',
    PIN: 'PIN',
    TOTP: 'App de códigos',
    SMS: 'SMS',
    EMAIL: 'Correo',
  }
  const labels = twoFactorList(platform).map((item) => item.authenticatorApp?.trim() || names[item.type])
  if (platform.hardwareKey) labels.push('Llave física')
  return Array.from(new Set(labels.filter(Boolean))).join(', ')
}
