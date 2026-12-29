import { POPULAR_SERVICES } from '../data/popularServices'
import type { Platform } from '../types'
import { generateId } from '../utils/id'
import { LOCAL_IDENTITY_EMAIL, createPlatform } from '../utils/identity'
import { getCanonicalPlatformName } from '../utils/platformUtils'

/*
 * Lee lo que exportan otros gestores (Chrome, iCloud, Firefox, Bitwarden, 1Password…) y también una tabla o una
 * lista pegada a mano.
 */

export interface ImportedAccount {
  identityEmail: string
  platform: Platform
}
export interface Imported {
  accounts: ImportedAccount[]
  /** Filas que no son cuentas: tarjetas, notas, líneas sueltas. */
  skipped: number
}

const FIELDS = {
  name: ['name', 'title', 'titulo', 'platform', 'plataforma', 'service', 'servicio', 'sitio', 'app', 'cuenta'],
  url: ['url', 'uri', 'urls', 'website', 'web', 'loginuri', 'hostname'],
  username: ['username', 'usuario', 'user', 'loginusername', 'nombredeusuario', 'login'],
  email: ['email', 'correo', 'mail', 'identityemail', 'correoelectronico'],
  password: ['password', 'contrasena', 'loginpassword', 'clave'],
  notes: ['note', 'notes', 'notas', 'nota', 'extra', 'comments'],
  code: ['otpauth', 'logintotp', 'totp', 'otp', '2fa', '2faapp', 'twofactor', 'twofactorauth', 'onetimepassword'],
  fullName: ['fullname', 'nombrecompleto', 'titular', 'nameonaccount', 'nombre'],
  phone: ['phone', 'telefono', 'linkedphone', 'movil'],
  birthDate: ['birthdate', 'fechanacimiento', 'fechadenacimiento', 'nacimiento'],
  type: ['type', 'tipo'],
  verifiedAt: ['verifiedat', 'checkedat', 'comprobadael', 'verificadael', 'lastverifiedat'],
} as const
type Field = keyof typeof FIELDS
type Row = Partial<Record<Field, string>>

const plain = (label: string) => label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
const fieldOf = (label: string) => (Object.keys(FIELDS) as Field[]).find((field) => (FIELDS[field] as readonly string[]).includes(plain(label)))

/** Una tabla con comillas de las de verdad: dentro puede haber comas, comillas dobles y saltos de línea. */
export function parseTable(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let isQuoted = false
  // Una celda entre comillas se conserva tal cual: una contraseña puede llevar espacios extremos.
  // Sin comillas, los espacios de alrededor son formato de la tabla y se recortan como siempre.
  let wasQuoted = false
  let afterQuote = false
  const endCell = () => {
    row.push(wasQuoted ? cell : cell.trim())
    cell = ''
    wasQuoted = false
    afterQuote = false
  }
  const endRow = () => {
    endCell()
    if (row.some(Boolean)) rows.push(row)
    row = []
  }
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (isQuoted) {
      if (char !== '"') cell += char
      else if (text[i + 1] === '"') {
        cell += '"'
        i += 1
      } else {
        isQuoted = false
        afterQuote = true
      }
    } else if (char === '"' && !cell.trim() && !afterQuote) {
      isQuoted = true
      wasQuoted = true
      cell = ''
    } else if (char === delimiter) endCell()
    else if (char === '\n') endRow()
    else if (char !== '\r' && !(afterQuote && /\s/.test(char))) cell += char
  }
  endRow()
  return rows
}

function readTable(text: string): Row[] | null {
  const first = text.split(/\r?\n/).find((line) => line.trim()) ?? ''
  const delimiter = ['\t', ',', ';'].map((mark) => ({ mark, count: first.split(mark).length })).sort((a, b) => b.count - a.count)[0]
  if (delimiter.count < 2) return null
  const rows = parseTable(text, delimiter.mark)
  const header = rows[0].map(fieldOf)
  if (header.filter(Boolean).length > 1 && (header.includes('password') || header.includes('name'))) {
    return rows.slice(1).map((cells) => {
      const row: Row = {}
      header.forEach((field, index) => {
        if (field && cells[index] && !row[field]) row[field] = cells[index]
      })
      return row
    })
  }
  // Una frase con comas no es una tabla.
  if (delimiter.mark !== '\t' && rows.some((cells) => cells.length < 3)) return null
  // Sin cabecera: el orden de la tabla de la v1, o servicio, usuario y contraseña.
  const order: Field[] = rows.some((cells) => cells.length > 4) ? ['username', 'birthDate', 'fullName', 'email', 'phone', 'code', 'password', 'name'] : rows.some((cells) => cells.length > 2) ? ['name', 'username', 'password', 'notes'] : ['name', 'password']
  return rows.map((cells) => Object.fromEntries(order.map((field, index) => [field, cells[index] ?? ''])))
}

/** Fichas separadas por una línea en blanco, con «Usuario: …» en cada renglón. */
function readBlocks(text: string): Row[] {
  return text.split(/\n\s*\n/).flatMap((block) => {
    const row: Row = {}
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean)
    for (const line of lines) {
      const [, label, value] = /^([^:=]{1,30})[:=]\s*(.+)$/.exec(line) ?? []
      const field = label && fieldOf(label)
      if (field) row[field] = value.trim()
    }
    if (Object.keys(row).length === 0) return []
    // El primer renglón suelto suele ser el nombre del sitio.
    if (!row.name && lines[0] && !/[:=]/.test(lines[0])) row.name = lines[0]
    return [row]
  })
}

export function hostOf(url: string | undefined): string {
  if (!url) return ''
  try {
    return new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^(www|m|login|accounts?|auth|app)\./, '')
  } catch {
    return ''
  }
}

/** Sufijos de dos niveles habituales: `tienda.example.co.uk` es de `example.co.uk`, no de `co.uk`. */
const SECOND_LEVEL_SUFFIXES = new Set([
  'ac.uk', 'co.uk', 'gov.uk', 'org.uk', 'com.es', 'edu.es', 'gob.es', 'org.es', 'com.mx', 'com.ar', 'com.co',
  'com.br', 'com.pt', 'com.au', 'co.nz', 'co.jp', 'com.tr', 'co.in', 'com.cn', 'com.tw', 'co.kr', 'com.pl',
])

/** El dominio registrable de un host: `login.cuentas.example.com` -> `example.com`. */
export function registrableDomain(host: string): string {
  const parts = host.toLowerCase().split('.').filter(Boolean)
  if (parts.length <= 2) return parts.join('.')
  return SECOND_LEVEL_SUFFIXES.has(parts.slice(-2).join('.')) ? parts.slice(-3).join('.') : parts.slice(-2).join('.')
}

/** El dominio registrable de una URL o un host suelto, o '' si no se puede sacar. */
export function domainOf(url: string | undefined): string {
  const host = hostOf(url?.trim())
  // Sin punto no hay dominio: «Netflix» a secas es un nombre, no una dirección.
  return host.includes('.') ? registrableDomain(host) : ''
}

/** De un dominio al nombre de la marca: el del catálogo si está, o «Panaderia» de `panaderia.example`. */
function brandOf(host: string): string {
  const known = POPULAR_SERVICES.find(({ domain }) => {
    const own = domain.split('/')[0]
    return host === own || host.endsWith(`.${own}`)
  })
  if (known) return known.name
  const parts = host.split('.')
  const label = parts.length > 2 && parts[parts.length - 2].length <= 3 ? parts[parts.length - 3] : parts[parts.length - 2]
  return label ? label[0].toUpperCase() + label.slice(1) : host
}

/** La clave del segundo paso, venga suelta o dentro de un enlace `otpauth://`. */
export function codeSecret(value: string | undefined): string | null {
  if (!value) return null
  const secret = /[?&]secret=([^&]+)/i.exec(value)?.[1] ?? value
  const clean = secret.replace(/[\s-]/g, '').replace(/=+$/, '').toUpperCase()
  return /^[A-Z2-7]{16,}$/.test(clean) ? clean : null
}

function toAccount(row: Row): ImportedAccount | null {
  if (row.type && !/^(login|acceso|cuenta|account|password)$/i.test(row.type)) return null
  const user = (row.username || row.email || '').trim()
  if (!row.password && !user) return null
  // Chrome pone el dominio como nombre: mejor «Netflix» que «www.netflix.com».
  const isDomain = !row.name || /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/.*)?$/i.test(row.name)
  const host = isDomain ? hostOf(row.name) || hostOf(row.url) : ''
  const label = host ? brandOf(host) : row.name?.trim() || user
  // La dirección se guarda: sin ella, emparejar luego contra Apple/Google es adivinar desde el nombre.
  const url = row.url?.trim() || (isDomain && host ? row.name?.trim() : '')
  const secret = codeSecret(row.code)
  const when = row.verifiedAt ? Date.parse(row.verifiedAt) : NaN
  const verifiedAt = !Number.isNaN(when) && when <= Date.now() + 86_400_000 ? new Date(when).toISOString() : undefined
  const platform = createPlatform(getCanonicalPlatformName(label), {
    ...(url ? { url } : {}),
    username: user,
    fullName: row.fullName || null,
    birthDate: row.birthDate || null,
    linkedPhone: row.phone || null,
    ...(row.notes ? { notes: row.notes } : {}),
    accessMethods: row.password ? [{ id: generateId(), type: 'PASSWORD', password: row.password }] : [],
    ...(verifiedAt && row.password ? { checkedAt: verifiedAt, lastVerifiedAt: verifiedAt, lastVerifiedDate: verifiedAt } : {}),
    ...(secret ? { twoFactorAuths: [{ id: generateId(), type: 'TOTP', secret }] } : {}),
  })
  return { identityEmail: row.email?.trim() || (user.includes('@') ? user : LOCAL_IDENTITY_EMAIL), platform }
}

export function readAccounts(text: string): Imported {
  // Sin recortar el texto entero: la última celda podría ser una contraseña con espacios extremos.
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!clean.trim()) return { accounts: [], skipped: 0 }
  const rows = readTable(clean) ?? readBlocks(clean)
  const accounts = rows.map(toAccount).filter((account): account is ImportedAccount => account !== null)
  return { accounts, skipped: rows.length - accounts.length }
}

/** La contraseña guardada, tal cual: ni mayúsculas ni espacios se tocan al comparar. */
export const storedPassword = (platform: Platform): string =>
  platform.accessMethods?.find((method) => method?.type === 'PASSWORD')?.password ?? ''

const foldLabel = (value: string | undefined) =>
  (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ')

/**
 * Dos cuentas iguales de verdad: mismo sitio, mismo usuario y misma contraseña EXACTA.
 * Antes la contraseña también pasaba por minúsculas y una variante solo en mayúsculas se descartaba
 * como repetida, que puede ser justo la buena.
 */
export const accountKey = (platform: Platform) =>
  [foldLabel(platform.name), foldLabel(platform.username), storedPassword(platform)].join('\n')

/** ¿Es la misma cuenta, aunque la contraseña difiera? Mismo usuario y mismo dominio, o mismo nombre si falta la URL. */
export function isSameAccount(one: Platform, other: Platform): boolean {
  if (foldLabel(one.username) !== foldLabel(other.username)) return false
  const [domainOne, domainOther] = [domainOf(one.url), domainOf(other.url)]
  if (domainOne && domainOther) return domainOne === domainOther
  return foldLabel(one.name) === foldLabel(other.name)
}

export interface ImportClassification {
  /** Cuentas nuevas de verdad: son las únicas que se guardan. */
  fresh: ImportedAccount[]
  /** Ya estaban, con la contraseña exacta, en la bóveda o antes en el propio archivo. */
  repeated: ImportedAccount[]
  /**
   * La misma cuenta con otra contraseña: una actualización pendiente de decidir.
   * No se importan en silencio como duplicadas ni se descartan como repetidas.
   */
  conflicts: ImportedAccount[]
}

export function classifyImport(incoming: ImportedAccount[], existing: Platform[]): ImportClassification {
  const pool = [...existing]
  const result: ImportClassification = { fresh: [], repeated: [], conflicts: [] }
  for (const account of incoming) {
    const matches = pool.filter((platform) => isSameAccount(platform, account.platform))
    if (matches.some((platform) => storedPassword(platform) === storedPassword(account.platform))) result.repeated.push(account)
    else if (matches.length > 0) result.conflicts.push(account)
    else {
      result.fresh.push(account)
      pool.push(account.platform)
    }
  }
  return result
}
