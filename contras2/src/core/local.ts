import type { DocumentTemplateType, LocalCategory, LocalVaultItem, LocalVaultItemType, SortMode, WifiVaultItem } from '../../../src/types'
import { createLocalVaultItem, vaultItemDisplayName } from '../../../src/utils/vaultItem'

/** Los tipos de la v1 y uno más: las claves de API, que se guardan como licencias con esta etiqueta. */
export type Kind = LocalVaultItemType | 'API_KEY'
const API_TAG = 'clave-api'

export const kindOf = (item: LocalVaultItem): Kind => (item.type === 'SOFTWARE_LICENSE' && item.tags?.includes(API_TAG) ? 'API_KEY' : item.type)

export function createKind(kind: Kind): LocalVaultItem {
  return kind === 'API_KEY' ? { ...createLocalVaultItem('SOFTWARE_LICENSE'), tags: [API_TAG] } : createLocalVaultItem(kind)
}

/** Cómo se llama cada cosa, en singular y como se dice hablando. */
export const KINDS: Record<Kind, { one: string; many: string; hint: string }> = {
  SECURE_NOTE: { one: 'Nota', many: 'Notas', hint: 'Texto libre' },
  WIFI: { one: 'Wi-Fi', many: 'Wi-Fi', hint: 'Con QR para invitados' },
  FINANCE: { one: 'Tarjeta', many: 'Tarjetas', hint: 'Del banco, con su PIN' },
  DOCUMENT: { one: 'Documento', many: 'Documentos', hint: 'DNI, pasaporte, carné' },
  INVOICE: { one: 'Ticket', many: 'Tickets', hint: 'Facturas y garantías' },
  PAPERWORK: { one: 'Trámite', many: 'Trámites', hint: 'Papeles por periodos' },
  API_KEY: { one: 'Clave de API', many: 'Claves de API', hint: 'Y tokens de desarrollo' },
  SOFTWARE_LICENSE: { one: 'Licencia', many: 'Licencias', hint: 'Claves de programas' },
}
export const KIND_ORDER = Object.keys(KINDS) as Kind[]

export const DOCUMENT_NAMES: Record<DocumentTemplateType, string> = {
  DNI: 'DNI',
  PASSPORT: 'Pasaporte',
  DRIVING_LICENSE: 'Carné de conducir',
  CUSTOM: 'Otro documento',
}

export const localName = (item: LocalVaultItem) => (item.type === 'SOFTWARE_LICENSE' && !item.softwareName.trim() && kindOf(item) === 'API_KEY' ? KINDS.API_KEY.one : vaultItemDisplayName(item))

/** Lo que se guarda bajo llave en cada cosa: solo eso hace que se le pueda dar la vuelta. */
export function hasSecret(item: LocalVaultItem): boolean {
  if (item.type === 'WIFI') return Boolean(item.ssid)
  if (item.type === 'FINANCE') return Boolean(item.cardNumber || item.pin || item.cvv)
  return item.type === 'SOFTWARE_LICENSE' && Boolean(item.licenseKey)
}

// ---- Fechas ----------------------------------------------------------------------------------

export interface Deadline {
  date: Date
  /** Días que faltan. Negativo si ya ha pasado. */
  days: number
  state: 'past' | 'soon' | 'fine'
}

const SOON_DAYS = 60

/** «2031-10-14», o «10/31» en las tarjetas del banco, que valen hasta el último día del mes. */
export function parseDay(text: string | null | undefined): Date | null {
  const day = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text?.trim() ?? '')
  if (day) return validDay(+day[1], +day[2], +day[3])
  const month = /^(\d{1,2})\s*[/-]\s*(\d{4}|\d{2})$/.exec(text?.trim() ?? '')
  if (!month || +month[1] < 1 || +month[1] > 12) return null
  const year = month[2].length === 2 ? 2000 + +month[2] : +month[2]
  return new Date(year, +month[1], 0)
}

function validDay(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month - 1, day)
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

export function deadlineOf(item: LocalVaultItem, now = new Date()): Deadline | null {
  const text =
    item.type === 'DOCUMENT' ? (item.hasExpiry ? item.expiryDate : null) : item.type === 'FINANCE' ? item.expiry : item.type === 'INVOICE' ? item.warrantyExpiry : null
  const date = parseDay(text)
  if (!date) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const days = Math.round((date.getTime() - today.getTime()) / 86_400_000)
  return { date, days, state: days < 0 ? 'past' : days <= SOON_DAYS ? 'soon' : 'fine' }
}

const DAY = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
export const dayText = (date: Date) => DAY.format(date).replace('.', '')

/** «Caduca en 12 días», «Caducó el 3 mar 2025», «Garantía hasta el 14 oct 2027». */
export function deadlineText(item: LocalVaultItem, deadline: Deadline): string {
  const { days, date, state } = deadline
  const isWarranty = item.type === 'INVOICE'
  if (state === 'past') return isWarranty ? `La garantía acabó el ${dayText(date)}` : `Caducó el ${dayText(date)}`
  const when = days === 0 ? 'hoy' : days === 1 ? 'mañana' : state === 'soon' ? `en ${days} días` : `el ${dayText(date)}`
  if (isWarranty) return state === 'soon' ? `La garantía acaba ${when}` : `Garantía hasta ${when}`
  return `Caduca ${when}`
}

/** Un ticket fuera de garantía no es un problema; un DNI caducado sí. */
export function needsAttention(item: LocalVaultItem, now?: Date): boolean {
  const deadline = deadlineOf(item, now)
  return Boolean(deadline && (item.type === 'INVOICE' ? deadline.state === 'soon' : deadline.state !== 'fine'))
}

// ---- Tarjetas del banco ----------------------------------------------------------------------

const digitsOf = (number: string) => number.replace(/\D/g, '')

/** En bloques de cuatro, menos las American Express, que van 4-6-5. */
export function groupDigits(number: string): string[] {
  const digits = digitsOf(number)
  if (/^3[47]/.test(digits)) return [digits.slice(0, 4), digits.slice(4, 10), digits.slice(10)].filter(Boolean)
  return digits.match(/.{1,4}/g) ?? []
}

export const lastDigits = (number: string) => digitsOf(number).slice(-4)

/** La red a la que pertenece, por sus primeras cifras. El nombre es el de su logotipo. */
export function cardNetwork(number: string): string | null {
  const digits = digitsOf(number)
  if (/^4/.test(digits)) return 'Visa'
  if (/^(5[1-5]|2(22[1-9]|2[3-9]|[3-6]|7[01]|720))/.test(digits)) return 'Mastercard'
  if (/^3[47]/.test(digits)) return 'American Express'
  return null
}

// ---- Wi-Fi -----------------------------------------------------------------------------------

/** El texto del QR con el que un móvil se conecta solo. */
export function wifiCode({ ssid, password, securityType }: WifiVaultItem): string {
  const safe = (text: string) => text.replace(/([\\;,:"])/g, '\\$1')
  const open = securityType === 'OPEN' || !password
  return `WIFI:T:${open ? 'nopass' : securityType === 'WEP' ? 'WEP' : 'WPA'};S:${safe(ssid)};${open ? '' : `P:${safe(password)};`};`
}

// ---- Dinero ----------------------------------------------------------------------------------

export function moneyText(amount?: string, currency?: string): string {
  const text = amount?.trim() ?? ''
  if (!text) return ''
  const plain = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text
  const value = Number(plain)
  if (!Number.isFinite(value)) return text
  try {
    return new Intl.NumberFormat('es-ES', { style: 'currency', currency: (currency || 'EUR').toUpperCase() }).format(value)
  } catch {
    return `${text} ${currency}`
  }
}

// ---- Carpetas --------------------------------------------------------------------------------

/** Lo de esa carpeta y lo de las que cuelgan de ella. */
export function folderTree(folders: LocalCategory[], id: string): Set<string> {
  const ids = new Set([id])
  for (let size = 0; size !== ids.size; ) {
    size = ids.size
    for (const folder of folders) if (folder.parentId && ids.has(folder.parentId)) ids.add(folder.id)
  }
  return ids
}

/** Para elegir dónde va algo: todas, cada una debajo de la suya. */
export function folderList(folders: LocalCategory[], parentId: string | null = null, depth = 0): { folder: LocalCategory; depth: number }[] {
  const known = new Set(folders.map((folder) => folder.id))
  return folders
    .filter((folder) => (folder.parentId && known.has(folder.parentId) ? folder.parentId : null) === parentId)
    .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }))
    .flatMap((folder) => [{ folder, depth }, ...folderList(folders, folder.id, depth + 1)])
}

// ---- Orden y búsqueda ------------------------------------------------------------------------

const time = (value?: string | null) => (value ? Date.parse(value) || 0 : 0)

export function sortLocal(items: LocalVaultItem[], mode: SortMode): LocalVaultItem[] {
  const byName = (a: LocalVaultItem, b: LocalVaultItem) => localName(a).localeCompare(localName(b), 'es', { sensitivity: 'base' })
  const compare: Record<SortMode, (a: LocalVaultItem, b: LocalVaultItem) => number> = {
    'alpha-asc': byName,
    'alpha-desc': (a, b) => byName(b, a),
    'created-desc': (a, b) => time(b.createdAt) - time(a.createdAt) || byName(a, b),
    'created-asc': (a, b) => time(a.createdAt) - time(b.createdAt) || byName(a, b),
    'access-desc': (a, b) => time(b.lastAccessedAt) - time(a.lastAccessedAt) || byName(a, b),
    'usage-desc': (a, b) => (b.accessCount ?? 0) - (a.accessCount ?? 0) || byName(a, b),
  }
  return [...items].sort(compare[mode])
}

const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Busca en el nombre, el tipo y lo que se lee sin destapar nada. */
export function searchLocal(items: LocalVaultItem[], query: string): LocalVaultItem[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return items
  return items.filter((item) => {
    const extra = item.type === 'SECURE_NOTE' ? item.markdown : item.type === 'INVOICE' ? item.vendor : item.type === 'PAPERWORK' ? item.period : ''
    const text = fold([localName(item), item.title, KINDS[kindOf(item)].one, extra ?? '', ...(item.tags ?? [])].join(' '))
    return words.every((word) => text.includes(word))
  })
}
