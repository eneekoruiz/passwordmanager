import { arrayUnion, collection, deleteDoc, doc, getDoc, increment, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore'
import { decryptForLink, encryptForLink, generateSymmetricLinkKey, importSymmetricLinkKey } from '../crypto/symmetric'
import { auth, db } from '../services/firebase'
import type { Platform } from '../types'
import { generateId } from '../utils/id'
import type { WalletAccount } from './account'
import { hashEmailForDirectory } from '../utils/security'

/*
 * Compartir, igual en las dos interfaces: por enlace (cifrado con una llave que solo está en el propio
 * enlace, detrás de la almohadilla) o a otro usuario de Contras (cifrado con su llave pública).
 * Un enlace hecho en una interfaz se abre en la otra: mismo formato y misma colección.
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
  /** Campos personalizados de la cuenta. */
  hasCustomFields?: boolean
  /** Enseñar la cuenta sin la contraseña (solo tiene sentido en enlace). */
  hidePassword?: boolean
}

/**
 * Lo justo para entrar. El historial de contraseñas, los códigos de recuperación, el teléfono, las claves de API y
 * los archivos no salen nunca: quien recibe la cuenta no los necesita, y quien la envía no se los espera.
 */
export function slim(platform: Platform, { hasCodes, hasNotes, hasCustomFields, hidePassword }: Extras): Partial<Platform> {
  return {
    id: generateId(),
    name: platform.name,
    username: platform.username,
    ...(platform.url ? { url: platform.url } : {}),
    accessMethods: hidePassword
      ? (platform.accessMethods ?? []).filter((method) => method?.type !== 'PASSWORD')
      : platform.accessMethods,
    ...(hasCodes ? { twoFactorAuths: platform.twoFactorAuths, twoFactorAuth: platform.twoFactorAuth } : {}),
    ...(hasNotes && platform.notes ? { notes: platform.notes } : {}),
    ...(hasCustomFields && platform.customFields?.length ? { customFields: platform.customFields } : {}),
  }
}

function contentOf(name: string, accounts: WalletAccount[], isBundle: boolean, extras: Extras) {
  const senderEmail = auth?.currentUser?.email || 'Alguien'
  const data = accounts.map((account) => ({ ...slim(account.platform, extras), ...(isBundle ? { identityEmail: account.identityEmail } : {}) }))
  return isBundle
    ? { type: 'bundle', senderEmail, bundleName: name, hidePassword: Boolean(extras.hidePassword), data }
    : { type: 'single', senderEmail, identityEmail: accounts[0].identityEmail, hidePassword: Boolean(extras.hidePassword), data: data[0] }
}

/** Mandar cuentas a otro usuario de Contras, cifradas con su llave pública. Llegan a su buzón. */
export async function shareToUser(email: string, name: string, accounts: WalletAccount[], isBundle: boolean, extras: Extras): Promise<void> {
  const user = auth?.currentUser
  if (!db || !user) throw new Error('Para compartir hace falta la nube. Entra en tu cuenta y prueba otra vez.')
  const directorySnap = await getDoc(doc(db, 'directory', await hashEmailForDirectory(email)))
  if (!directorySnap.exists()) throw new Error('Este correo no está registrado en Contras o no tiene sincronización en la nube activa.')
  const recipientUid = directorySnap.data()?.uid
  if (!recipientUid) throw new Error('Datos del directorio corruptos.')
  const publicKeySnap = await getDoc(doc(db, 'publicKeys', recipientUid))
  if (!publicKeySnap.exists()) throw new Error('El destinatario aún no ha generado sus llaves de cifrado.')
  const { importKeyFromJwkString, encryptWithPublicKey } = await import('../crypto/asymmetric')
  const publicKey = await importKeyFromJwkString(publicKeySnap.data()?.publicKey, 'public')
  const encryptedPayload = await encryptWithPublicKey(publicKey, JSON.stringify(contentOf(name, accounts, isBundle, extras)))
  const shareId = generateId()
  await setDoc(doc(db, 'shares', shareId), {
    id: shareId,
    recipientUid,
    recipientEmail: email,
    senderUid: user.uid,
    senderEmail: user.email || '',
    platformName: isBundle ? `Bundle: ${name}` : name,
    payloadType: isBundle ? 'bundle' : 'single',
    encryptedPayload,
    createdAt: new Date().toISOString(),
  })
}

export async function createLink(name: string, accounts: WalletAccount[], isBundle: boolean, lifetime: Lifetime, extras: Extras, customExpiresAt?: number | null): Promise<string> {
  const user = auth?.currentUser
  if (!db || !user) throw new Error('Para compartir hace falta la nube. Entra en tu cuenta y prueba otra vez.')
  const content = contentOf(name, accounts, isBundle, extras)

  const { key, base64Key } = await generateSymmetricLinkKey()
  const { iv, ciphertext } = await encryptForLink(key, JSON.stringify(content))
  const id = generateId()
  const hours = HOURS[lifetime]
  await setDoc(doc(db, 'links', id), {
    id,
    iv,
    encryptedPayload: ciphertext,
    createdAt: new Date().toISOString(),
    expiresAt: customExpiresAt !== undefined ? customExpiresAt : hours ? Date.now() + hours * 3_600_000 : null,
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

/** Cambiar cuándo caduca un enlace ya mandado (o volver a activarlo si era de un solo uso). */
export async function updateLinkExpiry(id: string, expiresAt: number | null, burnAfterRead: boolean) {
  if (!db) throw new Error('Sin conexión con la nube.')
  await updateDoc(doc(db, 'links', id), { expiresAt, burnAfterRead, burned: false })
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

// ---- Lo que te han mandado (usuario de Contras) ---------------------------------------------------

export interface ReceivedShare {
  id: string
  senderEmail: string
  platformName: string
  payloadType?: 'single' | 'bundle'
  encryptedPayload: string
  createdAt: string
}

export function watchReceivedShares(onChange: (shares: ReceivedShare[]) => void, onError: () => void): () => void {
  const user = auth?.currentUser
  if (!db || !user) {
    onChange([])
    return () => {}
  }
  return onSnapshot(
    query(collection(db, 'shares'), where('recipientUid', '==', user.uid)),
    (snapshot) =>
      onChange(snapshot.docs.map((entry) => entry.data() as ReceivedShare).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))),
    onError,
  )
}

/** Descifra lo recibido con la llave privada de esta bóveda. No guarda nada: eso lo decide quien lo abre. */
export async function openReceivedShare(share: ReceivedShare, privateKeyJwk: string): Promise<Received> {
  const { importKeyFromJwkString, decryptWithPrivateKey } = await import('../crypto/asymmetric')
  const privateKey = await importKeyFromJwkString(privateKeyJwk, 'private')
  const content = JSON.parse(await decryptWithPrivateKey(privateKey, share.encryptedPayload))
  return readContent(content)
}

export async function discardReceivedShare(id: string) {
  if (!db) throw new Error('Sin conexión con la nube.')
  await deleteDoc(doc(db, 'shares', id))
}
