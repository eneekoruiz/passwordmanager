/**
 * API emisora del buzón de Helen: cómo se deja una cuenta ya probada para Contras sin que la
 * contraseña viaje en claro ni la vea quien la manda de camino.
 *
 * El endpoint ya existe en Helen local (`POST ${HELEN_ORIGIN}/api/vault`, solo desde su propio
 * origen y con la sesión de Eneko): acepta `{ card, since, key, iv, data }`, donde el paquete va
 * sellado con la clave pública de la bóveda. Contras lo recoge al desbloquearse
 * (`collectFromHelen`) y nada se guarda sin que Eneko toque Guardar.
 *
 * Esto es la mitad emisora, para Helen local: valida igual que Contras al abrir
 * (`checked` en `./helen`), sella y prepara la petición. Quien la ejecute tiene que estar en el
 * origen de Helen; desde Contras no se puede ni se debe mandar (el servidor exige mismo origen).
 *
 * Límite que esto no salta: Helen de Muse no puede extraer una contraseña de Secure Vault para
 * sellarla aquí. La contraseña tiene que entrar por Helen local o por Eneko; esta API deja el
 * camino listo para ese emisor, con `url` y `verifiedAt` de la prueba.
 */
import { encryptWithPublicKey, importKeyFromJwkString } from '../crypto/asymmetric'
import { encryptForLink, generateSymmetricLinkKey } from '../crypto/symmetric'
import { HELEN_ORIGIN, HelenError, type HelenSecret } from './helen'

/** La mitad pública que Contras dejó en el buzón al conectar (`PUT /api/vault`). */
export interface HelenPublicKey {
  kty: 'RSA'
  n: string
  e: string
}

/** Una cuenta probada en el sitio oficial: `url` https y `verifiedAt` son la prueba. */
export interface VerifiedAccount {
  service: string
  user: string
  password: string
  url: string
  verifiedAt: string
  note?: string
}

/** El paquete sellado tal como lo espera el buzón: ni un campo en claro. */
export interface SealedPacket {
  key: string
  iv: string
  data: string
}

const isLine = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value)

/** Los mismos límites que Contras exige al abrir: lo que no pasaría allí no sale de aquí. */
export function checkVerifiedAccount(account: VerifiedAccount): Omit<HelenSecret, 'id'> {
  const { service, user, password, url, verifiedAt, note = '' } = account ?? ({} as VerifiedAccount)
  if (!isLine(service, 80) || !service.trim()) throw new HelenError(400, 'Falta el servicio de la cuenta probada.')
  if (!isLine(user, 120)) throw new HelenError(400, 'El usuario de la cuenta probada no cabe.')
  if (!isLine(password, 200) || !password.trim()) throw new HelenError(400, 'Falta la contraseña de la cuenta probada.')
  if (!isLine(url, 500) || !/^https:\/\/[^\s]+$/i.test(url.trim())) throw new HelenError(400, 'La dirección de la cuenta probada tiene que ser https.')
  const when = typeof verifiedAt === 'string' ? Date.parse(verifiedAt) : NaN
  if (Number.isNaN(when) || when > Date.now() + 86_400_000) throw new HelenError(400, 'La fecha de comprobación no vale.')
  if (typeof note !== 'string' || note.length > 1000) throw new HelenError(400, 'La nota de la cuenta probada no cabe.')
  // La contraseña va intacta, sin recortar: los espacios pueden ser parte de ella.
  return { what: 'contraseña', service: service.trim(), user: user.trim(), password, note: note.trim(), url: url.trim(), verifiedAt: new Date(when).toISOString() }
}

/**
 * Sella la cuenta para la bóveda: clave de un solo uso cifrada con la pública, contenido con
 * AES-GCM y relleno a múltiplos de 512 para que ni el tamaño cuente nada.
 */
export async function sealVerifiedAccount(publicKey: HelenPublicKey, account: VerifiedAccount): Promise<SealedPacket> {
  const secret = checkVerifiedAccount(account)
  if (publicKey?.kty !== 'RSA' || !/^[\w-]{342,683}$/.test(publicKey.n ?? '') || publicKey.e !== 'AQAB') {
    throw new HelenError(400, 'Esa clave pública no es la de la bóveda.')
  }
  const his = await importKeyFromJwkString(JSON.stringify(publicKey), 'public')
  const { key, base64Key } = await generateSymmetricLinkKey()
  const plain = JSON.stringify(secret)
  const padded = plain.padEnd(Math.ceil(plain.length / 512) * 512, ' ')
  const { iv, ciphertext } = await encryptForLink(key, padded)
  return { key: await encryptWithPublicKey(his, base64Key), iv, data: ciphertext }
}

/**
 * La petición lista para el endpoint del buzón. `card` identifica la tarjeta de Helen que la
 * deja y `since` es cuándo se conectó la bóveda, como en el resto del buzón.
 */
export function verifiedAccountRequest(card: string, since: string, packet: SealedPacket): { url: string; init: RequestInit } {
  if (!/^[\w-]{1,40}$/.test(card)) throw new HelenError(400, 'Esa tarjeta no vale para el buzón.')
  if (Number.isNaN(Date.parse(since))) throw new HelenError(400, 'Falta desde cuándo está conectada la bóveda.')
  for (const [field, max] of [['key', 684], ['iv', 16], ['data', 12_000]] as const) {
    const value = packet?.[field]
    if (typeof value !== 'string' || value.length > max || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
      throw new HelenError(400, 'Ese paquete no está sellado como espera el buzón.')
    }
  }
  return {
    url: `${HELEN_ORIGIN}/api/vault`,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ card, since: new Date(since).toISOString(), ...packet }),
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    },
  }
}
