/**
 * Lo que se guarda desde Helen, la asistente, para esta bóveda. Sale de aquel navegador cifrado con una clave pública
 * cuya mitad privada solo está aquí dentro, espera en un buzón y este gestor lo recoge al desbloquearse. Helen no puede
 * leer nada, y nada de lo que llega se guarda sin que se diga que sí.
 */
import { decryptWithPrivateKey, exportKeyToJwkString, generateAsymmetricKeyPair, importKeyFromJwkString } from '../crypto/asymmetric'
import { decryptForLink, importSymmetricLinkKey } from '../crypto/symmetric'
import type { Identity, LocalVaultItem, Platform, WifiVaultItem } from '../types'
import { generateId } from '../utils/id'
import { createIdentity, createPlatform, identityMatchesEmail, LOCAL_IDENTITY_EMAIL } from '../utils/identity'
import { normalizeAccount } from '../utils/normalizeAccount'
import { getCanonicalPlatformName } from '../utils/platformUtils'
import { createLocalVaultItem } from '../utils/vaultItem'

/** La única dirección con la que se habla: tiene que estar también en el connect-src de vercel.json. */
export const HELEN_ORIGIN = 'https://mi-coach-nutricional.vercel.app'

export interface HelenLink {
  code: string
  privateKey: string
  /** Si se le puede decir en qué sitios hay cuenta. Sin definir: todavía no se ha preguntado, y no sale nada. */
  share?: boolean
  salt?: string
}

export interface HelenSecret {
  id: string
  what: 'contraseña' | 'PIN' | 'código'
  service: string
  user: string
  password: string
  note: string
  /** Dirección de acceso, para no emparejar luego a ojo. */
  url?: string
  /** Cuándo se probó esta contraseña en el sitio oficial. Sin esto, llega sin comprobar. */
  verifiedAt?: string
}

export class HelenError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const CODE = /^hlv_[\w-]{75}$/

async function ask(code: string, method: 'GET' | 'PUT' | 'PATCH' | 'DELETE', body?: object): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(`${HELEN_ORIGIN}/api/vault`, {
      method,
      headers: { authorization: `Bearer ${code}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body && JSON.stringify(body),
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new HelenError(0, 'No se ha podido hablar con Helen. Comprueba la conexión y prueba otra vez.')
  }
  const answer: unknown = await response.json().catch(() => null)
  if (response.ok) return answer
  const message = (answer as { message?: unknown } | null)?.message
  throw new HelenError(response.status, typeof message === 'string' ? message.slice(0, 200) : 'Helen no ha contestado bien. Prueba otra vez en un momento.')
}

// ---------------------------------------------------------------- la conexión

/** Siempre el mismo: va en la bóveda cifrada, así que la encuentran todos los dispositivos de la cuenta. */
export const HELEN_ITEM_ID = 'helen-link'

export function itemFromLink(link: HelenLink): LocalVaultItem {
  return {
    ...createLocalVaultItem('SECURE_NOTE'),
    id: HELEN_ITEM_ID,
    title: 'Conexión con Helen',
    markdown: 'Con esto se recoge lo que guardas desde Helen. Para quitarla: Ajustes, Conectar con Helen.',
    sensitive: true,
    customFields: [
      { id: 'code', key: 'Código', value: link.code, protected: true },
      { id: 'key', key: 'Clave privada', value: link.privateKey, protected: true },
      ...(link.share === undefined
        ? []
        : [
            { id: 'share', key: 'Decirle en qué sitios hay cuenta', value: link.share ? 'sí' : 'no', protected: true },
            { id: 'salt', key: 'Sal de las huellas', value: link.salt ?? '', protected: true },
          ]),
    ],
  } as LocalVaultItem
}

export function linkFromItems(items: LocalVaultItem[]): HelenLink | null {
  const fields = items.find((item) => item.id === HELEN_ITEM_ID)?.customFields ?? []
  const value = (id: string) => fields.find((field) => field.id === id)?.value ?? ''
  if (!CODE.test(value('code')) || !value('key')) return null
  const share = value('share')
  return { code: value('code'), privateKey: value('key'), ...(share ? { share: share === 'sí', salt: value('salt') } : {}) }
}

/** Una pareja de claves solo para esto: de aquí sale la pública y nada más. */
export async function pairWithHelen(text: string): Promise<HelenLink> {
  const code = text.trim()
  if (!CODE.test(code)) throw new HelenError(400, 'Ese código no está entero. Cópialo otra vez de los ajustes de Helen.')
  const keys = await generateAsymmetricKeyPair()
  const { kty, n, e } = await crypto.subtle.exportKey('jwk', keys.publicKey)
  await ask(code, 'PUT', { key: { kty, n, e } })
  return { code, privateKey: await exportKeyToJwkString(keys.privateKey) }
}

/** Borra el buzón. Si Helen ya no conoce el código, no queda nada que borrar. */
export async function unlinkHelen({ code }: HelenLink): Promise<void> {
  await ask(code, 'DELETE', { unlink: true }).catch((error: unknown) => {
    if (!(error instanceof HelenError && error.status === 401)) throw error
  })
}

// ---------------------------------------------------------------- en qué sitios hay cuenta

/** El nombre de un sitio tal como los dos lo escriben antes de su huella: el mismo que en `lib/accounts.ts` de Helen. */
const canonical = (name: string): string =>
  name
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/** Todo el nombre y, si es un dominio, también su palabra («figma» de accounts.figma.com). */
export function accountKeys(text: string): string[] {
  const host = /^(?:https?:\/\/)?(?:[^\s/@]*@)?((?:[\p{L}\p{N}-]+\.)+\p{L}{2,})(?:[:/?#]\S*)?$/iu.exec(text.trim())?.[1]
  if (!host) return [canonical(text)].filter(Boolean)
  const parts = host.split('.')
  const second = parts.length > 2 && /^(?:com|co|net|org|gob|edu|ac)$/i.test(parts[parts.length - 2])
  return [...new Set([canonical(host), canonical(parts[parts.length - (second ? 3 : 2)])])].filter(Boolean)
}

const MOST = 2000

export async function printOf(salt: string, name: string): Promise<string> {
  const bytes = (text: string) => new TextEncoder().encode(text)
  const key = await crypto.subtle.importKey('raw', bytes(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signed = new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes(name)))
  return Array.from(signed.slice(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Los nombres de los sitios, y nada más de cada cuenta. Las que no salen de este dispositivo tampoco salen por aquí. */
export function sitesOf(identities: Identity[]): string[] {
  const names = identities
    .flatMap((identity) => identity.platforms)
    .filter((platform) => !platform.isLocalOnly)
    .flatMap(({ name }) => [...accountKeys(name), ...accountKeys(getCanonicalPlatformName(name))])
  return [...new Set(names)].sort().slice(0, MOST)
}

export const newSalt = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')

/** Sin permiso no sale nada. */
export async function tellHelen({ code, share, salt }: HelenLink, sites: string[]): Promise<void> {
  if (!share || !salt) return
  const known = await Promise.all(sites.map((site) => printOf(salt, site)))
  await ask(code, 'PATCH', { salt, known: known.sort() })
}

/** Que olvide lo que se le había dicho. */
export async function forgetInHelen({ code }: HelenLink): Promise<void> {
  await ask(code, 'DELETE', { known: true })
}

// ---------------------------------------------------------------- lo que llega

const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max
/** De una sola línea y sin caracteres que no se ven. */
const isLine = (value: unknown, max: number): value is string => isText(value, max) && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value)
const isBase64 = (value: unknown, max: number): value is string => isText(value, max) && /^[A-Za-z0-9+/]+={0,2}$/.test(value)

function checked(value: unknown, id: string): HelenSecret | null {
  if (typeof value !== 'object' || value === null) return null
  const { what, service, user, password, note, url, verifiedAt } = value as Record<string, unknown>
  if (what !== 'contraseña' && what !== 'PIN' && what !== 'código') return null
  if (!isLine(service, 80) || !service.trim() || !isLine(user, 120) || !isLine(password, 200) || !password.trim() || !isText(note, 1000)) return null
  if (url !== undefined && (!isLine(url, 500) || !/^https:\/\/[^\s]+$/i.test(url.trim()))) return null
  const when = typeof verifiedAt === 'string' ? Date.parse(verifiedAt) : NaN
  if (verifiedAt !== undefined && (typeof verifiedAt !== 'string' || Number.isNaN(when) || when > Date.now() + 86_400_000)) return null
  return { id, what, service: service.trim(), user: user.trim(), password, note: note.trim(), ...(url ? { url: url.trim() } : {}), ...(verifiedAt ? { verifiedAt: new Date(when).toISOString() } : {}) }
}

/** Lo que espera en el buzón, ya abierto. En `broken`, lo que no se puede abrir o no es lo que tendría que ser. */
export async function collectFromHelen({ code, privateKey }: HelenLink): Promise<{ secrets: HelenSecret[]; broken: string[] }> {
  const packets = ((await ask(code, 'GET')) as { packets?: unknown } | null)?.packets
  if (!Array.isArray(packets)) throw new HelenError(502, 'Helen no ha contestado bien. Prueba otra vez en un momento.')
  const mine = await importKeyFromJwkString(privateKey, 'private')
  const secrets: HelenSecret[] = []
  const broken: string[] = []
  for (const packet of packets.slice(0, 50) as unknown[]) {
    const { id, key, iv, data } = (packet ?? {}) as Record<string, unknown>
    if (typeof id !== 'string' || !/^[\w-]{1,40}$/.test(id)) continue
    try {
      if (!isBase64(key, 684) || !isBase64(iv, 16) || !isBase64(data, 12_000)) throw new Error('packet')
      const once = await importSymmetricLinkKey(await decryptWithPrivateKey(mine, key))
      const secret = checked(JSON.parse(await decryptForLink(once, iv, data)), id)
      if (!secret) throw new Error('content')
      secrets.push(secret)
    } catch {
      broken.push(id)
    }
  }
  return { secrets, broken }
}

/** Recogido o descartado: se borra del buzón. */
export async function dropFromHelen({ code }: HelenLink, id: string): Promise<void> {
  await ask(code, 'DELETE', { id })
}

// ---------------------------------------------------------------- dónde se guarda

const same = (a: string, b: string): boolean => a.localeCompare(b, 'es', { sensitivity: 'base' }) === 0
const sameService = (platform: Platform, service: string): boolean => same(getCanonicalPlatformName(platform.name), getCanonicalPlatformName(service))
const passwordOf = (platform: Platform): string => platform.accessMethods.find((method) => method.type === 'PASSWORD')?.password ?? ''
const userOf = (platform: Platform, identity: Identity): string => platform.username || identity.email
const isWifi = ({ service }: HelenSecret): boolean => /^wi-?fi\b/i.test(service)

export interface HelenPlace {
  id: string
  label: string
  identity: Identity
  /** La cuenta que ya existe, cuando se trata de cambiarle la contraseña. */
  account?: Platform
}

/** Dónde se puede guardar, y dónde lo pondría si no se toca nada: '' cuando hay que elegir entre varias que ya existen. */
export function placesFor(identities: Identity[], secret: HelenSecret): { places: HelenPlace[]; best: string } {
  const { service, user } = secret
  const changes = identities.flatMap((identity) =>
    identity.platforms
      .filter((platform) => sameService(platform, service) && (!user || same(userOf(platform, identity), user) || same(identity.email, user)))
      .map((account): HelenPlace => ({ id: `cambiar ${account.id}`, label: `Cambiar la de ${account.name} (${userOf(account, identity)})`, identity, account })),
  )
  const local = identities.find((identity) => identityMatchesEmail(identity, LOCAL_IDENTITY_EMAIL)) ?? createIdentity()
  const known = identities.filter((identity) => identity !== local).sort((a, b) => Number(same(b.email, user)) - Number(same(a.email, user)) || b.platforms.length - a.platforms.length)
  // Cada correo es una identidad: si el usuario es uno que no estaba, se crea con la cuenta.
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user) && !known.some((identity) => same(identity.email, user))) known.unshift(createIdentity(user))
  const fresh = [
    ...known.map((identity): HelenPlace => ({ id: `nueva ${identity.email}`, label: `Cuenta nueva en ${identity.email}`, identity })),
    { id: 'nueva', label: 'Cuenta nueva sin correo, solo en este dispositivo', identity: local },
  ]
  return { places: [...changes, ...fresh], best: changes.length > 1 ? '' : (changes[0] ?? fresh[0]).id }
}

/** La identidad como queda, igual que si se hubiera escrito a mano: la contraseña de antes pasa al historial. */
export function putInPlace({ identity, account }: HelenPlace, { service, user, password, note, url, verifiedAt }: HelenSecret): Identity {
  if (!account) {
    const username = same(identity.email, user) ? '' : user
    const platform = createPlatform(getCanonicalPlatformName(service), { username, ...(url ? { url } : {}), notes: note || undefined, accessMethods: [{ id: generateId(), type: 'PASSWORD', password }], ...(verifiedAt ? { checkedAt: verifiedAt, lastVerifiedAt: verifiedAt, lastVerifiedDate: verifiedAt } : {}) })
    return { ...identity, platforms: [...identity.platforms, normalizeAccount(platform)] }
  }
  const now = new Date().toISOString()
  const before = passwordOf(account)
  const missing = account.manualVerificationReason === 'Falta contraseña'
  const changed: Platform = {
    ...account,
    accessMethods: before
      ? account.accessMethods.map((method) => (method.type === 'PASSWORD' && method.password === before ? { ...method, password } : method))
      : [{ id: generateId(), type: 'PASSWORD', password }, ...account.accessMethods.filter((method) => method.type !== 'PASSWORD')],
    passwordHistory: before && before !== password ? [...(account.passwordHistory ?? []), { id: generateId(), password: before, changedAt: now }].slice(-10) : account.passwordHistory,
    notes: [account.notes, note].filter(Boolean).join('\n') || undefined,
    ...(url ? { url } : {}),
    lastUpdatedDate: now,
    checkedAt: verifiedAt,
    lastVerifiedDate: verifiedAt,
    lastVerifiedAt: verifiedAt,
    isOrphan: false,
    orphanReason: undefined,
    ...(missing ? { requiresManualVerification: false, manualVerificationReason: undefined } : {}),
    exposedBreachCount: null,
    lastExposedCheckAt: undefined,
    ignoreExposedPasswordWarning: false,
  }
  return { ...identity, platforms: identity.platforms.map((platform) => (platform.id === account.id ? normalizeAccount(changed) : platform)) }
}

/** Una red no es una cuenta de nadie: va con las demás Wi-Fi. Si ya estaba, se le cambia la contraseña y se deja apuntada la de antes. */
export function wifiFrom(secret: HelenSecret, items: LocalVaultItem[]): WifiVaultItem | null {
  if (!isWifi(secret)) return null
  const name = secret.service.replace(/^wi-?fi\s*(?:del?\s+)?/i, '') || 'Casa'
  const wifis = items.filter((item): item is WifiVaultItem => item.type === 'WIFI')
  const known = wifis.find((item) => [item.ssid, item.title].some((title) => same(title, name) || same(title, secret.service)))
  const extra = [
    ...(known?.password && known.password !== secret.password ? [{ id: generateId(), key: 'Contraseña anterior', value: known.password, protected: true }] : []),
    ...(secret.note && !known?.customFields?.some((field) => field.value === secret.note) ? [{ id: generateId(), key: 'Nota', value: secret.note }] : []),
  ]
  const base = known ?? { ...(createLocalVaultItem('WIFI') as WifiVaultItem), title: secret.service, ssid: name }
  return { ...base, password: secret.password, customFields: [...(base.customFields ?? []), ...extra] }
}

/** Ya está guardada, con su nota. Solo entonces se borra del buzón: así no se pierde ninguna por el camino. */
export function isSaved(secret: HelenSecret, identities: Identity[], items: LocalVaultItem[]): boolean {
  const { service, user, password, note, url, verifiedAt } = secret
  const wifi = wifiFrom(secret, items)
  if (wifi) return items.some((item) => item.id === wifi.id && item.type === 'WIFI' && item.password === password && wifi.customFields?.length === (item.customFields?.length ?? 0))
  return identities.some((identity) =>
    identity.platforms.some(
      (platform) =>
        sameService(platform, service) && passwordOf(platform) === password && (!url || platform.url === url) && (!verifiedAt || platform.checkedAt === verifiedAt) && (platform.notes ?? '').includes(note) && (!user || same(userOf(platform, identity), user) || same(identity.email, user)),
    ),
  )
}

// ---------------------------------------------------------------- abrir el gestor con algo ya escrito

/** Lo que trae la dirección `#/nueva?…`. Nunca lleva secretos: solo de qué es, y de un papel, sus fechas. */
export interface HelenDraft {
  service: string
  user: string
  item?: LocalVaultItem
}

export function draftFromHash(hash: string): HelenDraft | null {
  if (!/^#\/nueva(?:\?|$)/.test(hash)) return null
  const query = new URLSearchParams(hash.split('?')[1] ?? '')
  const line = (name: string, max: number) => (query.get(name) ?? '').replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, '').trim().slice(0, max)
  const day = (name: string) => (/^\d{4}-\d\d-\d\d$/.test(line(name, 11)) && !Number.isNaN(Date.parse(line(name, 11))) ? line(name, 11) : '')
  const [title, until, kind] = [line('titulo', 80), day('caduca'), line('tipo', 20)]
  const item =
    kind === 'factura'
      ? { ...createLocalVaultItem('INVOICE'), title, vendor: line('tienda', 80), amount: /^\d{1,9}(?:[.,]\d{1,2})?$/.test(line('importe', 13)) ? line('importe', 13) : '', purchaseDate: day('fecha'), warrantyExpiry: until }
      : kind === 'documento'
        ? { ...createLocalVaultItem('DOCUMENT'), title, hasExpiry: Boolean(until), expiryDate: until || null }
        : kind === 'contrato'
          ? { ...createLocalVaultItem('PAPERWORK'), title, period: until && `Hasta ${until}` }
          : undefined
  return { service: line('servicio', 80), user: line('usuario', 120), ...(item ? { item: item as LocalVaultItem } : {}) }
}
