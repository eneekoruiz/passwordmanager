import type { Identity, LocalVaultItem, Platform, TwoFactorConfig } from '../types'
import { POPULAR_SERVICES } from '../data/popularServices'

const CSV_HEADERS = [
  'Platform',
  'Login URL',
  'Username',
  'Password',
  '2FA App',
  '2FA Setup Key',
  'Notes',
  'Recovery Codes',
  'Extra Details',
] as const

function csvEscape(value: unknown): string {
  // Sin trim(): una contraseña puede llevar espacios extremos, y entre comillas sobreviven al reimportar.
  const text = value == null ? '' : String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
  if (/[",\r\n]/.test(text) || /^\s|\s$/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

function platformUrl(platform: Platform): string {
  if (platform.url?.trim()) return platform.url.trim()
  const service = POPULAR_SERVICES.find(
    (item) => item.name.toLowerCase() === platform.name.trim().toLowerCase(),
  )
  return service ? `https://${service.domain}` : ''
}

function passwordFor(platform: Platform): string {
  return platform.accessMethods.find((method) => method.type === 'PASSWORD')?.password ?? ''
}

function totpFor(platform: Platform): { app: string; secret: string } {
  // La lista manda: importar desde Apple deja el TOTP en twoFactorAuths, no en el campo antiguo.
  const listed = (platform.twoFactorAuths ?? []).find((item) => item?.type === 'TOTP' && item.secret)
  if (listed) return { app: listed.authenticatorApp ?? '', secret: listed.secret ?? '' }
  const value = platform.twoFactorAuth
  if (!value) return { app: '', secret: '' }
  if (typeof value === 'string') return { app: '', secret: value }
  const config = value as TwoFactorConfig
  return config.type === 'TOTP'
    ? { app: config.authenticatorApp ?? '', secret: config.secret ?? '' }
    : { app: '', secret: '' }
}

function extraFor(platform: Platform, identityEmail: string): string {
  const parts: string[] = []
  if (platform.fullName) parts.push(`Nombre completo: ${platform.fullName}`)
  if (platform.birthDate) parts.push(`Fecha de nacimiento: ${platform.birthDate}`)
  if (platform.accountCreatedAt) parts.push(`Fecha de creacion de cuenta: ${platform.accountCreatedAt}`)
  if (platform.linkedPhone) parts.push(`Telefono: ${platform.linkedPhone}`)
  if (platform.hardwareKey) parts.push('Llave fisica: activada')
  for (const method of platform.accessMethods) {
    if (method.type === 'SSO') parts.push(`SSO ${method.providers.join(', ')}: ${method.email ?? identityEmail}`)
    if (method.type === 'PASSKEY') parts.push('Passkey: activada')
    if (method.type === 'MAGIC_LINK') parts.push(`Magic Link: ${method.email ?? identityEmail}`)
  }
  if (platform.apiKeys?.length) {
    parts.push(
      `API Keys:\n${platform.apiKeys
        .map((key) => `${key.nombre || 'Sin nombre'}: ${key.valor}${key.descripcion ? ` (${key.descripcion})` : ''}`)
        .join('\n')}`,
    )
  }
  return parts.join('\n\n')
}

export function buildPlaintextCsv(identities: Identity[]): string {
  const rows = identities.flatMap((identity) =>
    identity.platforms.map((platform) => {
      const totp = totpFor(platform)
      return [
        platform.name,
        platformUrl(platform),
        platform.username || identity.email,
        passwordFor(platform),
        totp.app,
        totp.secret,
        platform.notes ?? '',
        platform.recoveryCodes ?? '',
        extraFor(platform, identity.email),
      ]
    }),
  )
  return [CSV_HEADERS.join(','), ...rows.map((row) => row.map(csvEscape).join(','))].join('\r\n')
}


export function buildAgentVaultJson(identities: Identity[]): Record<string, Record<string, string>> {
  const store: Record<string, Record<string, string>> = {}

  for (const identity of identities) {
    for (const platform of identity.platforms) {
      const pName = platform.name.trim().toLowerCase()
      // 1. Process explicit apiKeys
      if (platform.apiKeys && platform.apiKeys.length > 0) {
        if (!store[pName]) store[pName] = {}
        for (const k of platform.apiKeys) {
          const keyProp = k.nombre.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'api_key'
          store[pName][keyProp] = k.valor
        }
      }
      // 2. If it's a known developer service with password acting as token/key:
      const devServices = ['neon', 'openai', 'anthropic', 'github', 'vercel', 'huggingface', 'figma', 'supabase', 'aws', 'stripe']
      if (devServices.includes(pName)) {
        const pwd = passwordFor(platform)
        if (pwd && (!store[pName] || Object.keys(store[pName]).length === 0)) {
          if (!store[pName]) store[pName] = {}
          const keyField = (pName === 'github' || pName === 'vercel' || pName === 'figma') ? 'token' : 'api_key'
          store[pName][keyField] = pwd
        }
      }
    }
  }

  return store
}

export function downloadAgentVaultFile(store: Record<string, Record<string, string>>): void {
  const content = JSON.stringify(store, null, 2)
  downloadPlaintextFile(content, 'agent-credentials.json', 'application/json')
}

export function buildPlaintextJson(identities: Identity[], localItems: LocalVaultItem[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      format: 'contras-plaintext-export-v1',
      warning: 'PLAINTEXT_EXPORT_UNENCRYPTED',
      identities,
      localItems,
    },
    null,
    2,
  )
}

export function downloadPlaintextFile(content: string, filename: string, type: string): void {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export async function downloadPlaintextZip(identities: Identity[], localItems: LocalVaultItem[]): Promise<void> {
  const JSZip = (await import('jszip')).default
  const zip = new JSZip()
  const dateStr = new Date().toISOString().slice(0, 10)
  const root = zip.folder(`Contras_Export_${dateStr}`)
  if (!root) throw new Error('Could not create ZIP folder')

  for (const identity of identities) {
    const idFolder = root.folder(identity.email)
    if (!idFolder) continue
    
    idFolder.file('_identity_info.json', JSON.stringify({
      id: identity.id,
      email: identity.email,
      createdAt: identity.createdAt,
      updatedAt: identity.updatedAt
    }, null, 2))

    for (const platform of identity.platforms) {
      const safeName = platform.name.replace(/[^a-z0-9]/gi, '_').toLowerCase()
      const fileName = `${safeName}.json`
      idFolder.file(fileName, JSON.stringify(platform, null, 2))
    }
  }

  if (localItems.length > 0) {
    root.file('_local_settings.json', JSON.stringify(localItems, null, 2))
  }

  const content = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(content)
  const a = document.createElement('a')
  a.href = url
  a.download = `Contras_Export_${dateStr}.zip`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
