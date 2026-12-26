import { POPULAR_SERVICES } from '../../../src/data/popularServices'
import type { Identity, Platform } from '../../../src/types'
import { LOCAL_IDENTITY_EMAIL } from '../../../src/utils/identity'
import { getCanonicalPlatformName } from '../../../src/utils/platformUtils'
import { codeSecret, domainOf, storedPassword, type ImportedAccount } from './importing'

/*
 * Reconciliación local y de solo lectura entre Contraseñas de Apple, Contraseñas de Google y esta bóveda.
 *
 * Recibe entradas ya parseadas (los CSV se leen en el dispositivo y nunca se guardan ni se sincronizan),
 * las empareja por dominio registrable + usuario y devuelve un informe SIN contraseñas ni semillas TOTP:
 * solo presencia, coincidencia o conflicto, duplicados y booleanos de TOTP/notas. Nada de lo que entra
 * aquí se persiste; las contraseñas solo se comparan en memoria, de forma exacta.
 */

export type SourceId = 'apple' | 'google' | 'contras'

export const SOURCE_LABELS: Record<SourceId, string> = {
  apple: 'Apple',
  google: 'Google',
  contras: 'Contras',
}

/** Una entrada ya parseada de un gestor. La contraseña y la semilla solo viven en memoria durante la comparación. */
export interface ReconcileEntry {
  name: string
  username: string
  url?: string
  /** Exacta, sin recortar. '' o ausente: fila sin contraseña (probable passkey o entrar con otra cuenta). */
  password?: string
  notes?: string
  /** Semilla TOTP si el gestor la exporta. Nunca sale en el informe. */
  totpSecret?: string | null
}

export interface SourceState {
  present: boolean
  /** Cuántas entradas de este gestor caen en la misma cuenta. Más de una: duplicado dentro del gestor. */
  count: number
  hasPassword: boolean
  hasTotp: boolean
  hasNotes: boolean
}

export type PasswordStatus = 'coincide' | 'conflicto' | 'solo-en-uno' | 'sin-contraseña'
export type DetailStatus = 'coincide' | 'difiere' | 'solo-en-uno' | 'ninguno'

export interface ReconciledAccount {
  /** Dominio registrable emparejado, o '' si solo se pudo emparejar por nombre. */
  domain: string
  name: string
  username: string
  /** 'alta' si el dominio viene de una URL en todas las entradas; 'baja' si hubo que inferirlo del nombre. */
  confidence: 'alta' | 'baja'
  /** Confianza baja, conflicto, duplicado o ausencia: una persona tiene que mirarlo antes de tocar nada. */
  needsReview: boolean
  sources: Record<SourceId, SourceState>
  /** Gestores comparados en los que esta cuenta no está. */
  missingFrom: SourceId[]
  passwordStatus: PasswordStatus
  totpStatus: DetailStatus
  notesStatus: DetailStatus
  /** Códigos de problema, sin ningún secreto: 'conflicto-contraseña', 'duplicado-en-apple', … */
  issues: string[]
}

export interface ReconcileSummary {
  accounts: number
  /** Misma contraseña exacta en todos los gestores comparados donde está. */
  matching: number
  passwordConflicts: number
  /** No están en todos los gestores comparados. */
  missingSomewhere: number
  /** Con duplicados dentro de algún gestor. */
  duplicated: number
  /** Sin contraseña en ningún gestor: probable passkey o entrar con Apple/Google. */
  withoutPassword: number
  needsReview: number
}

export interface ReconcileReport {
  /** Gestores que entraron en la comparación. Un CSV no cargado no cuenta como ausencia. */
  compared: SourceId[]
  summary: ReconcileSummary
  accounts: ReconciledAccount[]
}

const fold = (value: string | undefined) =>
  (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ')

/** El dominio del catálogo para un nombre conocido («Netflix» -> netflix.com), o '' si no está. */
function catalogDomain(name: string): string {
  const wanted = fold(getCanonicalPlatformName(name.trim()))
  const known = POPULAR_SERVICES.find(
    (service) => fold(service.name) === wanted || (service.aliases ?? []).some((alias) => fold(alias) === wanted),
  )
  return known ? domainOf(known.domain) : ''
}

interface Placed {
  source: SourceId
  entry: ReconcileEntry
  domain: string
  /** El dominio vino de una URL (o de un nombre que es un dominio), no de inferirlo del nombre. */
  domainIsCertain: boolean
}

function place(source: SourceId, entry: ReconcileEntry): Placed {
  const fromUrl = domainOf(entry.url) || domainOf(entry.name)
  if (fromUrl) return { source, entry, domain: fromUrl, domainIsCertain: true }
  return { source, entry, domain: catalogDomain(entry.name), domainIsCertain: false }
}

const emptyState = (): SourceState => ({ present: false, count: 0, hasPassword: false, hasTotp: false, hasNotes: false })

function detailStatus(valuesBySource: Map<SourceId, Set<string>>): DetailStatus {
  const distinct = new Set([...valuesBySource.values()].flatMap((values) => [...values]))
  if (distinct.size === 0) return 'ninguno'
  if (distinct.size > 1) return 'difiere'
  return valuesBySource.size > 1 ? 'coincide' : 'solo-en-uno'
}

/**
 * Compara los tres gestores. `apple`/`google` a null significa «ese CSV no se cargó» y no genera ausencias.
 * La comparación de contraseñas es exacta: mayúsculas y espacios extremos cuentan.
 */
export function reconcile(
  apple: ReconcileEntry[] | null,
  google: ReconcileEntry[] | null,
  contras: ReconcileEntry[],
): ReconcileReport {
  const compared: SourceId[] = [
    ...(apple ? (['apple'] as SourceId[]) : []),
    ...(google ? (['google'] as SourceId[]) : []),
    'contras',
  ]
  const placed = [
    ...(apple ?? []).map((entry) => place('apple', entry)),
    ...(google ?? []).map((entry) => place('google', entry)),
    ...contras.map((entry) => place('contras', entry)),
  ]

  const groups = new Map<string, Placed[]>()
  for (const item of placed) {
    // Sin dominio ni de catálogo, la clave es el nombre: empareja, pero con confianza baja.
    const site = item.domain || `nombre:${fold(item.entry.name)}`
    const key = `${site}\n${fold(item.entry.username)}`
    groups.set(key, [...(groups.get(key) ?? []), item])
  }

  const accounts: ReconciledAccount[] = [...groups.values()].map((group) => {
    const sources: Record<SourceId, SourceState> = { apple: emptyState(), google: emptyState(), contras: emptyState() }
    const passwords = new Map<SourceId, Set<string>>()
    const totps = new Map<SourceId, Set<string>>()
    const notes = new Map<SourceId, Set<string>>()
    const add = (map: Map<SourceId, Set<string>>, source: SourceId, value: string) =>
      map.set(source, new Set([...(map.get(source) ?? []), value]))

    for (const { source, entry } of group) {
      const state = sources[source]
      state.present = true
      state.count += 1
      if (entry.password) {
        state.hasPassword = true
        add(passwords, source, entry.password)
      }
      const secret = codeSecret(entry.totpSecret ?? undefined)
      if (secret) {
        state.hasTotp = true
        add(totps, source, secret)
      }
      if (entry.notes?.trim()) {
        state.hasNotes = true
        add(notes, source, entry.notes.trim())
      }
    }

    const distinctPasswords = new Set([...passwords.values()].flatMap((values) => [...values]))
    const passwordStatus: PasswordStatus =
      distinctPasswords.size === 0
        ? 'sin-contraseña'
        : distinctPasswords.size > 1
          ? 'conflicto'
          : passwords.size > 1
            ? 'coincide'
            : 'solo-en-uno'
    const missingFrom = compared.filter((source) => !sources[source].present)
    const confidence = group.every((item) => item.domainIsCertain) ? 'alta' : 'baja'

    const issues: string[] = []
    if (passwordStatus === 'conflicto') issues.push('conflicto-contraseña')
    if (passwordStatus === 'sin-contraseña') issues.push('sin-contraseña')
    for (const source of compared) {
      if (sources[source].count > 1) issues.push(`duplicado-en-${source}`)
      if (!sources[source].present) issues.push(`ausente-en-${source}`)
    }
    if (detailStatus(totps) === 'difiere') issues.push('totp-difiere')
    if (confidence === 'baja') issues.push('dominio-inferido')

    const first = group[0].entry
    return {
      domain: group.find((item) => item.domain)?.domain ?? '',
      name: first.name.trim() || group.find((item) => item.domain)?.domain || 'Sin nombre',
      username: first.username.trim(),
      confidence,
      needsReview: issues.length > 0,
      sources,
      missingFrom,
      passwordStatus,
      totpStatus: detailStatus(totps),
      notesStatus: detailStatus(notes),
      issues,
    }
  })

  accounts.sort(
    (a, b) =>
      Number(b.needsReview) - Number(a.needsReview) ||
      a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }) ||
      a.username.localeCompare(b.username, 'es'),
  )

  return {
    compared,
    summary: {
      accounts: accounts.length,
      matching: accounts.filter(
        (account) =>
          account.passwordStatus === 'coincide' &&
          account.missingFrom.length === 0 &&
          compared.every((source) => account.sources[source].hasPassword),
      ).length,
      passwordConflicts: accounts.filter((account) => account.passwordStatus === 'conflicto').length,
      missingSomewhere: accounts.filter((account) => account.missingFrom.length > 0).length,
      duplicated: accounts.filter((account) => compared.some((source) => account.sources[source].count > 1)).length,
      withoutPassword: accounts.filter((account) => account.passwordStatus === 'sin-contraseña').length,
      needsReview: accounts.filter((account) => account.needsReview).length,
    },
    accounts,
  }
}

function totpSecretOf(platform: Platform): string | null {
  const listed = (platform.twoFactorAuths ?? []).find((item) => item?.type === 'TOTP' && item.secret)
  if (listed?.secret) return listed.secret
  const legacy = platform.twoFactorAuth
  if (typeof legacy === 'string') return legacy
  return legacy?.type === 'TOTP' ? (legacy.secret ?? null) : null
}

function entryOf(platform: Platform, identityEmail: string): ReconcileEntry {
  return {
    name: platform.name,
    username: platform.username?.trim() || (identityEmail === LOCAL_IDENTITY_EMAIL ? '' : identityEmail),
    url: platform.url,
    password: storedPassword(platform),
    notes: platform.notes,
    totpSecret: totpSecretOf(platform),
  }
}

/** Las entradas de esta bóveda, ya descifradas en memoria. No se guarda nada. */
export function entriesFromVault(identities: Identity[]): ReconcileEntry[] {
  return identities.flatMap((identity) => identity.platforms.map((platform) => entryOf(platform, identity.email)))
}

/** Las entradas de un CSV de Apple/Google ya parseado por el importador. */
export function entriesFromImported(accounts: ImportedAccount[]): ReconcileEntry[] {
  return accounts.map(({ identityEmail, platform }) => entryOf(platform, identityEmail))
}

const maskUsername = (username: string) => {
  if (!username) return '(sin usuario)'
  const [local, domain] = username.split('@')
  const shown = local.slice(0, 2)
  return domain ? `${shown}•••@${domain}` : `${shown}•••`
}

const PASSWORD_LABELS: Record<PasswordStatus, string> = {
  coincide: 'contraseña coincide',
  conflicto: 'CONFLICTO de contraseña',
  'solo-en-uno': 'contraseña solo en un gestor',
  'sin-contraseña': 'sin contraseña (probable passkey o entrar con otra cuenta)',
}

/**
 * El informe en texto, listo para descargar y compartir: nunca lleva contraseñas ni semillas TOTP.
 * Con `maskUsernames`, el usuario va tapado en parte, porque dominio+usuario ya es un inventario sensible.
 */
export function formatReconcileReport(report: ReconcileReport, options: { maskUsernames?: boolean } = {}): string {
  const { summary } = report
  const lines = [
    '# Reconciliación de contraseñas',
    '',
    `Gestores comparados: ${report.compared.map((source) => SOURCE_LABELS[source]).join(', ')}.`,
    'Este informe no contiene contraseñas ni códigos de segundo paso.',
    '',
    `- Cuentas: ${summary.accounts}`,
    `- Coinciden en todos: ${summary.matching}`,
    `- Conflictos de contraseña: ${summary.passwordConflicts}`,
    `- Ausentes en algún gestor: ${summary.missingSomewhere}`,
    `- Duplicadas dentro de un gestor: ${summary.duplicated}`,
    `- Sin contraseña: ${summary.withoutPassword}`,
    `- Para revisar a mano: ${summary.needsReview}`,
    '',
    '## Cuentas',
    '',
  ]
  for (const account of report.accounts) {
    const username = options.maskUsernames ? maskUsername(account.username) : account.username || '(sin usuario)'
    const where = report.compared
      .map((source) => `${SOURCE_LABELS[source]}: ${account.sources[source].present ? (account.sources[source].count > 1 ? `${account.sources[source].count} entradas` : 'sí') : 'no'}`)
      .join(' · ')
    lines.push(`- **${account.name}**${account.domain ? ` (${account.domain})` : ''} — ${username}`)
    lines.push(`  - ${where}`)
    lines.push(`  - ${PASSWORD_LABELS[account.passwordStatus]}; TOTP: ${account.totpStatus}; notas: ${account.notesStatus}`)
    if (account.issues.length > 0) lines.push(`  - Revisar: ${account.issues.join(', ')}`)
  }
  lines.push('', 'Borra los CSV exportados de Apple y Google: llevan las contraseñas a la vista.')
  return lines.join('\n')
}
