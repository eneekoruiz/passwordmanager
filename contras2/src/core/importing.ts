import { POPULAR_SERVICES } from '../../../src/data/popularServices'
import type { Platform } from '../../../src/types'
import { generateId } from '../../../src/utils/id'
import { LOCAL_IDENTITY_EMAIL, createPlatform } from '../../../src/utils/identity'
import { getCanonicalPlatformName } from '../../../src/utils/platformUtils'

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
  const endRow = () => {
    row.push(cell.trim())
    if (row.some(Boolean)) rows.push(row)
    ;[row, cell] = [[], '']
  }
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (isQuoted) {
      if (char !== '"') cell += char
      else if (text[i + 1] === '"') {
        cell += '"'
        i += 1
      } else isQuoted = false
    } else if (char === '"' && !cell.trim()) isQuoted = true
    else if (char === delimiter) {
      row.push(cell.trim())
      cell = ''
    } else if (char === '\n') endRow()
    else if (char !== '\r') cell += char
  }
  endRow()
  return rows
}

function readTable(text: string): Row[] | null {
  const first = text.split(/\r?\n/, 1)[0]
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

function hostOf(url: string | undefined): string {
  if (!url) return ''
  try {
    return new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^(www|m|login|accounts?|auth|app)\./, '')
  } catch {
    return ''
  }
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
  const user = row.username || row.email || ''
  if (!row.password && !user) return null
  // Chrome pone el dominio como nombre: mejor «Netflix» que «www.netflix.com».
  const isDomain = !row.name || /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/.*)?$/i.test(row.name)
  const host = isDomain ? hostOf(row.name) || hostOf(row.url) : ''
  const label = host ? brandOf(host) : row.name || user
  const secret = codeSecret(row.code)
  const platform = createPlatform(getCanonicalPlatformName(label), {
    username: user,
    fullName: row.fullName || null,
    birthDate: row.birthDate || null,
    linkedPhone: row.phone || null,
    ...(row.notes ? { notes: row.notes } : {}),
    accessMethods: row.password ? [{ id: generateId(), type: 'PASSWORD', password: row.password }] : [],
    ...(secret ? { twoFactorAuths: [{ id: generateId(), type: 'TOTP', secret }] } : {}),
  })
  return { identityEmail: row.email || (user.includes('@') ? user : LOCAL_IDENTITY_EMAIL), platform }
}

export function readAccounts(text: string): Imported {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim()
  if (!clean) return { accounts: [], skipped: 0 }
  const rows = readTable(clean) ?? readBlocks(clean)
  const accounts = rows.map(toAccount).filter((account): account is ImportedAccount => account !== null)
  return { accounts, skipped: rows.length - accounts.length }
}

/** Dos cuentas iguales de verdad: mismo sitio, mismo usuario y misma contraseña. */
export const accountKey = (platform: Platform) =>
  [platform.name, platform.username, platform.accessMethods?.find((method) => method?.type === 'PASSWORD')?.password].map((value) => (value ?? '').toLowerCase().trim()).join('\n')
