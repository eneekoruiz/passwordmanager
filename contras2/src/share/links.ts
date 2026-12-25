import { arrayUnion, collection, deleteDoc, doc, getDoc, increment, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore'
import { decryptForLink, encryptForLink, generateSymmetricLinkKey, importSymmetricLinkKey } from '../../../src/crypto/symmetric'
import { auth, db } from '../../../src/services/firebase'
import type { Platform } from '../../../src/types'
import { generateId } from '../../../src/utils/id'
import type { WalletAccount } from '../core/account'

/*
 * Enlaces para compartir. Lo que se guarda en la nube va cifrado con una llave que solo está en el propio enlace,
 * detrás de la almohadilla, que es la parte que los navegadores no mandan al servidor. Mismo formato que la v1:
 * un enlace hecho en una se abre en la otra.
 */

export type Lifetime = 'once' | 'hour' | 'day' | 'week' | 'always'
export const LIFETIMES: { value: Lifetime; label: string }[] = [
  { value: 'once', label: 'Un solo uso' },
  { value: 'hour', label: '1 hora' },
  { value: 'day', label: '1 día' },
  { value: 'week', label: '7 días' },
  { value: 'always', label: 'Sin límite' },
]
const HOURS: Partial<Record<Lifetime, number>> = { hour: 1, day: 24, week: 168 }

/** Lo que se añade a lo básico, solo si se pide. */
export interface Extras {
  hasCodes: boolean
  hasNotes: boolean
}

/**
 * Lo justo para entrar. El historial de contraseñas, los códigos de recuperación, el teléfono, las claves de API y
 * los archivos no salen nunca: quien recibe la cuenta no los necesita, y quien la envía no se los espera.
 */
export function slim(platform: Platform, { hasCodes, hasNotes }: Extras): Partial<Platform> {
  return {
    id: generateId(),
    name: platform.name,
    username: platform.username,
    accessMethods: platform.accessMethods,
    ...(hasCodes ? { twoFactorAuths: platform.twoFactorAuths, twoFactorAuth: platform.twoFactorAuth } : {}),
    ...(hasNotes && platform.notes ? { notes: platform.notes } : {}),
  }
}

export async function createLink(name: string, accounts: WalletAccount[], isBundle: boolean, lifetime: Lifetime, extras: Extras): Promise<string> {
  const user = auth?.currentUser
  if (!db || !user) throw new Error('Para compartir hace falta la nube. Entra en tu cuenta y prueba otra vez.')
  const senderEmail = user.email || 'Alguien'
  const data = accounts.map((account) => ({ ...slim(account.platform, extras), ...(isBundle ? { identityEmail: account.identityEmail } : {}) }))
  const content = isBundle ? { type: 'bundle', senderEmail, bundleName: name, data } : { type: 'single', senderEmail, identityEmail: accounts[0].identityEmail, data: data[0] }

  const { key, base64Key } = await generateSymmetricLinkKey()
  const { iv, ciphertext } = await encryptForLink(key, JSON.stringify(content))
  const id = generateId()
  const hours = HOURS[lifetime]
  await setDoc(doc(db, 'links', id), {
    id,
    iv,
    encryptedPayload: ciphertext,
    createdAt: new Date().toISOString(),
    expiresAt: hours ? Date.now() + hours * 3_600_000 : null,
    burnAfterRead: lifetime === 'once',
    burned: false,
    payloadType: isBundle ? 'bundle' : 'single',
    platformName: isBundle ? `${accounts.length} cuentas` : name,
    senderUid: user.uid,
    viewsCount: 0,
    viewedDevices: [],
  })
  return `${window.location.origin}${window.location.pathname}#/link/${id}?key=${base64Key}`
}

// ---- Los que ya se han mandado ----------------------------------------------------------------------

export interface SentLink {
  id: string
  platformName: string
  createdAt: string
  expiresAt: number | null
  burnAfterRead: boolean
  burned: boolean
  viewsCount?: number
}

export function watchLinks(onChange: (links: SentLink[]) => void, onError: () => void): () => void {
  const user = auth?.currentUser
  if (!db || !user) {
    onChange([])
    return () => {}
  }
  return onSnapshot(
    query(collection(db, 'links'), where('senderUid', '==', user.uid)),
    (snapshot) => onChange(snapshot.docs.map((entry) => entry.data() as SentLink).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))),
    onError,
  )
}

export async function revokeLink(id: string) {
  if (!db) throw new Error('Sin conexión con la nube.')
  await deleteDoc(doc(db, 'links', id))
}

export const isOver = (link: Pick<SentLink, 'expiresAt' | 'burned'>, now = Date.now()) => link.burned || Boolean(link.expiresAt && link.expiresAt < now)

/** «Caduca en 5 h, abierto 2 veces». */
export function linkText(link: SentLink, now = Date.now()): string {
  const views = link.viewsCount ?? 0
  if (link.burned) return 'Ya se abrió: no sirve más'
  if (link.expiresAt && link.expiresAt < now) return 'Caducado'
  const left = link.expiresAt ? link.expiresAt - now : 0
  const when = link.burnAfterRead ? 'Un solo uso' : !link.expiresAt ? 'No caduca' : left < 3_600_000 ? `Caduca en ${Math.max(1, Math.round(left / 60_000))} min` : left < 48 * 3_600_000 ? `Caduca en ${Math.round(left / 3_600_000)} h` : `Caduca en ${Math.round(left / 86_400_000)} días`
  return `${when}, ${views === 0 ? 'nadie lo ha abierto' : views === 1 ? 'abierto una vez' : `abierto ${views} veces`}`
}

// ---- Al otro lado -----------------------------------------------------------------------------------------

export type SharedAccount = Platform & { identityEmail?: string }
export interface Received {
  sender: string | null
  name: string | null
  accounts: SharedAccount[]
}
/** Un enlace cerrado: se sabe si es de un solo uso antes de gastarlo. */
export interface Sealed {
  isOnce: boolean
  open: () => Promise<Received>
}

/** Nulo si ya no existe, ha caducado o se ha gastado. */
export async function findLink(id: string, linkKey: string): Promise<Sealed | null> {
  if (!db) throw new Error('No hay conexión con la nube.')
  const ref = doc(db, 'links', id)
  const snapshot = await getDoc(ref).catch((error: { code?: string }) => {
    // Las reglas no dejan ni leer los caducados.
    if (error.code === 'permission-denied') return null
    throw error
  })
  const link = snapshot?.data()
  if (!link || isOver(link as SentLink)) return null
  return {
    isOnce: Boolean(link.burnAfterRead),
    open: async () => {
      const content = JSON.parse(await decryptForLink(await importSymmetricLinkKey(linkKey), link.iv, link.encryptedPayload))
      const visit = { viewsCount: increment(1), viewedDevices: arrayUnion(await deviceMark()) }
      // El de un solo uso se gasta antes de enseñarlo: si no se puede gastar, no se enseña.
      if (link.burnAfterRead) await updateDoc(ref, { ...visit, burned: true }).catch(() => updateDoc(ref, { burned: true }))
      else void updateDoc(ref, visit).catch(() => {})
      return readContent(content)
    },
  }
}

export function readContent(content: Record<string, unknown>): Received {
  const sender = typeof content.senderEmail === 'string' && content.senderEmail.includes('@') ? content.senderEmail : null
  if (content.type === 'bundle' && Array.isArray(content.data)) return { sender, name: (content.bundleName as string) || null, accounts: content.data as SharedAccount[] }
  // Los primeros enlaces de la v1 llevaban la cuenta sin envolver.
  const account = (content.type === 'single' ? { ...(content.data as object), identityEmail: content.identityEmail } : content) as unknown as SharedAccount
  return { sender, name: null, accounts: [account] }
}

/** Una marca del navegador, para contar aparatos distintos sin saber cuáles son. */
async function deviceMark(): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(navigator.userAgent))
  return Array.from(new Uint8Array(hash).slice(0, 8), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
