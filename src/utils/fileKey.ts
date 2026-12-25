import { base64ToBytes, bytesToBase64 } from '../crypto/encoding'

/*
 * Cada archivo adjunto se cifra con su propia llave, que se guarda dentro de la bóveda junto a sus datos.
 * Si se cifraran con la clave maestra, al cambiar la contraseña maestra ya no habría forma de abrirlos.
 */

export const newFileKey = () => bytesToBase64(crypto.getRandomValues(new Uint8Array(32)))

export const importFileKey = (raw: string): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', base64ToBytes(raw) as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt'])
