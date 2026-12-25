import type { DocumentVaultItem, FileAttachment, FinanceVaultItem, LocalVaultItem, PaperworkVaultItem } from '../../../src/types'
import { generateId } from '../../../src/utils/id'
import { dayText, parseDay } from './local'

/*
 * El historial. Cuando se renueva un DNI, el de antes no se borra: pasa a `pastVersions` con su foto y sus fechas.
 */

/** Lo que se renueva: documentos, tarjetas del banco y trámites de cada año. */
export type Renewable = DocumentVaultItem | FinanceVaultItem | PaperworkVaultItem

export const isRenewable = (item: LocalVaultItem): item is Renewable => item.type === 'DOCUMENT' || item.type === 'FINANCE' || item.type === 'PAPERWORK'

/** Lo que cambia de una versión a otra. */
export interface Edition {
  attachments: FileAttachment[]
  validFrom?: string | null
  /** El día que caduca; en las tarjetas del banco, «MM/AA». */
  expiry?: string | null
  period?: string
  cardNumber?: string
}

export interface Version extends Edition {
  id: string
  /** Desde cuándo y hasta cuándo se tuvo, si se sabe. */
  from: Date | null
  until: Date | null
}

export function currentEdition(item: Renewable): Edition {
  const attachments = item.attachments ?? []
  if (item.type === 'PAPERWORK') return { attachments, period: item.period }
  if (item.type === 'FINANCE') return { attachments, validFrom: item.validFrom, expiry: item.expiry, cardNumber: item.cardNumber }
  return { attachments, validFrom: item.validFrom, expiry: item.hasExpiry ? item.expiryDate : null }
}

const dayOf = (iso: string): Date | null => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/** Las de antes, de la más reciente a la más antigua. */
export function pastVersions(item: Renewable): Version[] {
  return (item.pastVersions ?? [])
    .map((version): Version => {
      if ('period' in version) return { ...version, from: null, until: dayOf(version.replacedAt) }
      const [expires, replaced] = [parseDay(version.expiryDate), dayOf(version.replacedAt)]
      // Se dejó de usar al caducar o al llegar la nueva: lo que pasara antes.
      const until = expires && replaced ? (expires < replaced ? expires : replaced) : (expires ?? replaced)
      return { ...version, expiry: version.expiryDate, from: parseDay(version.validFrom), until }
    })
    .sort((a, b) => (b.until?.getTime() ?? 0) - (a.until?.getTime() ?? 0))
}

/** «3 mar 2016 – 14 oct 2021». */
export function spanText({ from, until, period }: Pick<Version, 'from' | 'until' | 'period'>): string {
  if (period) return period
  if (from && until) return `${dayText(from)} – ${dayText(until)}`
  if (until) return `Hasta el ${dayText(until)}`
  return from ? `Desde el ${dayText(from)}` : 'Sin fecha'
}

const monthText = (date: Date) => date.toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }).replace('.', '')

/** Lo mismo, para debajo de una miniatura: «mar 2016 – oct 2021». */
export function shortSpan(version: Pick<Version, 'from' | 'until' | 'period'>): string {
  const { from, until, period } = version
  if (period || (!from && !until)) return spanText(version)
  if (from && until) return `${monthText(from)} – ${monthText(until)}`
  return until ? `Hasta ${monthText(until)}` : `Desde ${monthText(from!)}`
}

function asPast(item: Renewable, edition: Edition, replacedAt: string) {
  const base = { id: `archived-${generateId()}`, attachments: edition.attachments, replacedAt }
  if (item.type === 'PAPERWORK') return { ...base, period: edition.period ?? '' }
  return { ...base, expiryDate: edition.expiry ?? null, validFrom: edition.validFrom ?? null, ...(edition.cardNumber ? { cardNumber: edition.cardNumber } : {}) }
}

function asCurrent(item: Renewable, edition: Edition): Partial<LocalVaultItem> {
  const { attachments } = edition
  if (item.type === 'PAPERWORK') return { attachments, period: edition.period ?? '' } as Partial<PaperworkVaultItem>
  const validFrom = edition.validFrom ?? null
  if (item.type === 'FINANCE') return { attachments, validFrom, expiry: edition.expiry ?? null, cardNumber: edition.cardNumber ?? '', cvv: null } as Partial<FinanceVaultItem>
  return { attachments, validFrom, hasExpiry: Boolean(edition.expiry), expiryDate: edition.expiry ?? null } as Partial<DocumentVaultItem>
}

const isBlank = ({ attachments, expiry, period, cardNumber, validFrom }: Edition) => attachments.length === 0 && !expiry && !period && !cardNumber && !validFrom

/** Entra la nueva y la de ahora pasa al historial. Si no había nada guardado, no se archiva un hueco. */
export function renew<T extends Renewable>(item: T, next: Edition, now = new Date()): T {
  const old = currentEdition(item)
  const past = item.pastVersions ?? []
  return { ...item, ...asCurrent(item, next), pastVersions: isBlank(old) ? past : [asPast(item, old, now.toISOString()), ...past] } as T
}

/** Una antigua que aparece ahora en un cajón: va al historial y la de ahora ni se toca. */
export function addPast<T extends Renewable>(item: T, edition: Edition, until: string | null, now = new Date()): T {
  const end = parseDay(until) ?? parseDay(edition.expiry)
  return { ...item, pastVersions: [...(item.pastVersions ?? []), asPast(item, edition, (end && end < now ? end : now).toISOString())] } as T
}

/** Vuelve a poner una antigua como la de ahora, y la de ahora ocupa su sitio. */
export function restore<T extends Renewable>(item: T, id: string, now = new Date()): T {
  const version = pastVersions(item).find((other) => other.id === id)
  if (!version) return item
  return renew({ ...item, pastVersions: item.pastVersions?.filter((other) => other.id !== id) } as T, version, now)
}

export function dropVersion<T extends Renewable>(item: T, id: string): T {
  return { ...item, pastVersions: item.pastVersions?.filter((other) => other.id !== id) } as T
}

// ---- Las fotos de una tarjeta escaneada ------------------------------------------------------------

export interface Scan {
  front: FileAttachment | null
  back: FileAttachment | null
}

const isPicture = (file: FileAttachment) => file.mimeType.startsWith('image/') && file.mimeType !== 'image/svg+xml'

/** La cara y el dorso escaneados, si los hay. */
export function scanOf(files: FileAttachment[] | undefined): Scan {
  const scans = (files ?? []).filter((file) => file.isScan && isPicture(file))
  return { front: scans.find((file) => file.role === 'front') ?? null, back: scans.find((file) => file.role === 'back') ?? null }
}

/** Todo lo que se puede enseñar en grande, también lo que se adjuntó sin escanear. */
export function picturesOf(files: FileAttachment[] | undefined): FileAttachment[] {
  const order = { front: 0, main: 0, back: 1 }
  const rank = (file: FileAttachment) => (file.role ? order[file.role] : 2)
  return (files ?? []).filter(isPicture).sort((a, b) => rank(a) - rank(b))
}

/** El resto de archivos: los que no son la cara ni el dorso. */
export const otherFiles = (files: FileAttachment[] | undefined) => (files ?? []).filter((file) => !(file.isScan && (file.role === 'front' || file.role === 'back')))
