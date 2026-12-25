import { openDB, type IDBPDatabase } from 'idb'
import { StorageService } from '../../../src/services/StorageService'
import type { FileAttachment } from '../../../src/types'
import { importFileKey, newFileKey } from '../../../src/utils/fileKey'
import { generateId } from '../../../src/utils/id'

/*
 * Archivos y fotos. Cada uno con su propia llave (ver `fileKey`). Hay una copia cifrada en el dispositivo, para
 * verlos sin cobertura, y otra en la nube, menos la de lo que es «solo en este dispositivo».
 */

/** Con qué se abren y dónde están. */
export interface Access {
  masterKey: CryptoKey | null
  uid: string | null
}

// ---- La copia del dispositivo ------------------------------------------------------------------

const STORE = 'files'
/** Si el navegador no deja guardar (pestaña privada, demo), al menos duran lo que la sesión. */
const memory = new Map<string, Uint8Array>()
let database: Promise<IDBPDatabase | null> | null = null

async function connect(): Promise<IDBPDatabase | null> {
  try {
    return await openDB('contras-files', 1, { upgrade: (db) => void db.createObjectStore(STORE) })
  } catch (error) {
    console.warn('Sin almacén local de archivos', error)
    return null
  }
}
const open = () => (database ??= connect())

async function write(id: string, sealed: Uint8Array) {
  const db = await open()
  if (db) await db.put(STORE, sealed, id)
  else memory.set(id, sealed)
}
async function read(id: string): Promise<Uint8Array | undefined> {
  return memory.get(id) ?? (await (await open())?.get(STORE, id))
}
async function erase(id: string) {
  memory.delete(id)
  await (await open())?.delete(STORE, id)
}

// ---- Cifrar --------------------------------------------------------------------------------------

async function seal(blob: Blob, key: CryptoKey): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await blob.arrayBuffer()))
  const all = new Uint8Array(iv.length + sealed.length)
  all.set(iv)
  all.set(sealed, iv.length)
  return all
}

const unseal = async (all: Uint8Array, key: CryptoKey) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, key, all.slice(12))

async function keyOf(file: FileAttachment, access: Access): Promise<CryptoKey> {
  if (file.key) return importFileKey(file.key)
  if (!access.masterKey) throw new Error('La bóveda está bloqueada.')
  return access.masterKey
}

// ---- Guardar, abrir y borrar -----------------------------------------------------------------------

/** Guarda la copia cifrada del dispositivo. La nube va después, sin hacer esperar (ver `uploadFile`). */
export async function saveFile(blob: Blob, about: Pick<FileAttachment, 'name'> & Partial<Pick<FileAttachment, 'role' | 'isScan' | 'isMasked'>>): Promise<FileAttachment> {
  const key = newFileKey()
  const id = generateId()
  await write(id, await seal(blob, await importFileKey(key)))
  return { ...about, id, key, size: blob.size, mimeType: blob.type, uploadedAt: new Date().toISOString(), chunks: 0 }
}

/** La sube cifrada. Fuera no van ni el nombre ni el tipo: eso solo lo sabe la bóveda. */
export async function uploadFile(file: FileAttachment, uid: string): Promise<FileAttachment> {
  const sealed = await read(file.id)
  if (!sealed || !file.key) throw new Error('Este archivo no está en este dispositivo.')
  const key = await importFileKey(file.key)
  const plain = new File([await unseal(sealed, key)], 'archivo', { type: 'application/octet-stream' })
  const { id, chunks, uploadedAt } = await StorageService.uploadDocument(uid, key, plain)
  await write(id, sealed)
  await erase(file.id)
  return { ...file, id, chunks, uploadedAt }
}

export async function openFile(file: FileAttachment, access: Access): Promise<Blob> {
  const key = await keyOf(file, access)
  const local = await read(file.id)
  if (local) {
    try {
      return new Blob([await unseal(local, key)], { type: file.mimeType })
    } catch {
      // Una copia que ya no se puede abrir no sirve de nada: se vuelve a bajar.
      await erase(file.id)
    }
  }
  if (file.chunks === 0) throw new Error('Esta imagen solo está en el dispositivo donde la guardaste.')
  if (!access.uid) throw new Error('Para verlo por primera vez en este dispositivo hay que entrar en la nube.')
  const { blob } = await StorageService.downloadDocument(access.uid, file.id, key)
  const typed = blob.slice(0, blob.size, file.mimeType)
  await write(file.id, await seal(typed, key)).catch(() => {})
  return typed
}

/** El archivo tal como está guardado, cifrado, para la copia de seguridad. Si solo está en la nube, se baja. */
export async function sealedFile(file: FileAttachment, access: Access): Promise<Uint8Array | null> {
  const local = await read(file.id)
  if (local) return local
  try {
    await openFile(file, access)
  } catch {
    return null
  }
  return (await read(file.id)) ?? null
}
export const keepSealed = write

export async function deleteFile(file: FileAttachment, access: Access): Promise<void> {
  if (file.chunks > 0) {
    if (!access.uid) throw new Error('Para borrarlo también de la nube hay que tener la sesión abierta.')
    await StorageService.deleteDocument(access.uid, file.id, file.chunks)
  }
  await erase(file.id)
}

/** Al marcar algo como «solo en este dispositivo», sus archivos vuelven aquí y se quitan de la nube. */
export async function bringHome(files: FileAttachment[], access: Access): Promise<FileAttachment[]> {
  const home: FileAttachment[] = []
  for (const file of files) {
    if (file.chunks === 0) {
      home.push(file)
      continue
    }
    const copy = await saveFile(await openFile(file, access), { name: file.name, role: file.role, isScan: file.isScan, isMasked: file.isMasked })
    await deleteFile(file, access)
    home.push(copy)
  }
  return home
}
