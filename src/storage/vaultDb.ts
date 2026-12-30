import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { EncryptedPayload, AsymmetricKeyBundle } from '../crypto/types'

const DB_NAME = 'contras-vault'
const DB_VERSION = 3

export interface StoredVaultMeta {
  salt: string
  createdAt: string
  verification: EncryptedPayload
  id?: string
  name?: string
  asymmetricKeys?: AsymmetricKeyBundle
}

export interface BiometricBundleRecord {
  profileId: string
  credentialId: string
  encryptedPassword: EncryptedPayload
  createdAt: string
  discoverable?: boolean
  rpId?: string
}

export interface HardwareKeyBundleRecord {
  profileId: string
  credentialId: string
  encryptedPassword: EncryptedPayload
  createdAt: string
}

interface ContrasDB extends DBSchema {
  meta: {
    key: string
    value: StoredVaultMeta
  }
  platforms: {
    key: string
    value: EncryptedPayload
  }
  biometric_bundles: {
    key: string  // profileId
    value: BiometricBundleRecord
  }
  hardware_key_bundles: {
    key: string  // profileId
    value: HardwareKeyBundleRecord
  }
}

class InMemoryDB {
  private stores: Record<string, Map<any, any>> = {
    meta: new Map(),
    platforms: new Map(),
    biometric_bundles: new Map(),
    hardware_key_bundles: new Map(),
  }

  async get(storeName: any, key: any): Promise<any> {
    return this.stores[storeName]?.get(key)
  }

  async put(storeName: any, value: any, key: any): Promise<any> {
    this.stores[storeName]?.set(key, value)
    return key
  }

  async delete(storeName: any, key: any): Promise<void> {
    this.stores[storeName]?.delete(key)
  }

  async getAllKeys(storeName: any): Promise<any[]> {
    return Array.from(this.stores[storeName]?.keys() || [])
  }

  transaction(storeNames: any, _mode?: any): any {
    const names = Array.isArray(storeNames) ? storeNames : [storeNames]
    const createStoreWrapper = (name: string) => {
      return {
        getAllKeys: async (): Promise<any[]> => {
          const storeMap = this.stores[name]
          return Array.from(storeMap?.keys() || [])
        },
        get: async (key: any): Promise<any> => {
          const storeMap = this.stores[name]
          return storeMap?.get(key)
        },
        put: async (value: any, key: any): Promise<any> => {
          const storeMap = this.stores[name]
          storeMap?.set(key, value)
          return key
        },
        delete: async (key: any): Promise<void> => {
          const storeMap = this.stores[name]
          storeMap?.delete(key)
        },
        clear: async (): Promise<void> => {
          const storeMap = this.stores[name]
          storeMap?.clear()
        },
      }
    }

    const txStores: Record<string, any> = {}
    for (const name of names) {
      txStores[name] = createStoreWrapper(name)
    }

    return {
      store: Array.isArray(storeNames) ? undefined : txStores[storeNames],
      objectStore(name: string) {
        if (!txStores[name]) {
          throw new Error(`Store ${name} not included in transaction.`)
        }
        return txStores[name]
      },
      done: Promise.resolve(),
    }
  }
}

let inMemoryInstance: InMemoryDB | null = null
let isInMemory = false
let wrapperPromise: Promise<SafeDatabaseWrapper> | null = null

export function isInMemoryFallbackActive(): boolean {
  return isInMemory
}

function handleStorageError(error: any) {
  if (isInMemory) return
  console.warn('Safari/WebKit storage restriction detected. Switching to volatile in-memory fallback:', error)
  isInMemory = true
  if (!inMemoryInstance) {
    inMemoryInstance = new InMemoryDB()
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('contras:storage-degraded', { detail: error }))
  }
}

function wrapTransaction(tx: any, storeNames: any, mode: any) {
  const names = Array.isArray(storeNames) ? storeNames : [storeNames]

  const createStoreWrapper = (name: string) => {
    return {
      async getAllKeys() {
        if (isInMemory && inMemoryInstance) {
          const memTx = inMemoryInstance.transaction(name, mode)
          return memTx.store.getAllKeys()
        }
        try {
          const targetStore = Array.isArray(storeNames) ? tx.objectStore(name) : tx.store
          return await targetStore.getAllKeys()
        } catch (error) {
          handleStorageError(error)
          const memTx = inMemoryInstance!.transaction(name, mode)
          return memTx.store.getAllKeys()
        }
      },
      async get(key: any) {
        if (isInMemory && inMemoryInstance) {
          const memTx = inMemoryInstance.transaction(name, mode)
          return memTx.store.get(key)
        }
        try {
          const targetStore = Array.isArray(storeNames) ? tx.objectStore(name) : tx.store
          return await targetStore.get(key)
        } catch (error) {
          handleStorageError(error)
          const memTx = inMemoryInstance!.transaction(name, mode)
          return memTx.store.get(key)
        }
      },
      async put(value: any, key: any) {
        if (isInMemory && inMemoryInstance) {
          const memTx = inMemoryInstance.transaction(name, mode)
          return memTx.store.put(value, key)
        }
        try {
          const targetStore = Array.isArray(storeNames) ? tx.objectStore(name) : tx.store
          return await targetStore.put(value, key)
        } catch (error) {
          handleStorageError(error)
          const memTx = inMemoryInstance!.transaction(name, mode)
          return memTx.store.put(value, key)
        }
      },
      async delete(key: any) {
        if (isInMemory && inMemoryInstance) {
          const memTx = inMemoryInstance.transaction(name, mode)
          return memTx.store.delete(key)
        }
        try {
          const targetStore = Array.isArray(storeNames) ? tx.objectStore(name) : tx.store
          return await targetStore.delete(key)
        } catch (error) {
          handleStorageError(error)
          const memTx = inMemoryInstance!.transaction(name, mode)
          return memTx.store.delete(key)
        }
      },
      async clear() {
        if (isInMemory && inMemoryInstance) {
          const memTx = inMemoryInstance.transaction(name, mode)
          return memTx.store.clear()
        }
        try {
          const targetStore = Array.isArray(storeNames) ? tx.objectStore(name) : tx.store
          return await targetStore.clear()
        } catch (error) {
          handleStorageError(error)
          const memTx = inMemoryInstance!.transaction(name, mode)
          return memTx.store.clear()
        }
      },
    }
  }

  const txStores: Record<string, any> = {}
  for (const name of names) {
    txStores[name] = createStoreWrapper(name)
  }

  return {
    store: Array.isArray(storeNames) ? undefined : txStores[storeNames],
    objectStore(name: string) {
      if (!txStores[name]) {
        throw new Error(`Store ${name} not included in transaction.`)
      }
      return txStores[name]
    },
    get done() {
      if (isInMemory) {
        return Promise.resolve()
      }
      return tx.done.catch((error: any) => {
        handleStorageError(error)
        return Promise.resolve()
      })
    },
  }
}

class SafeDatabaseWrapper {
  constructor(private db: IDBPDatabase<ContrasDB> | InMemoryDB) {}

  /**
   * iOS cierra la conexión al dejar la app en segundo plano. No es que falte sitio ni que sea navegación
   * privada: se abre otra y se repite. Solo si tampoco así se puede, se pasa a la memoria.
   */
  private async run<T>(action: (db: any) => Promise<T>): Promise<T> {
    if (isInMemory) return action(inMemoryInstance)
    try {
      return await action(this.db)
    } catch {
      try {
        this.db = await reopen()
        return await action(this.db)
      } catch (error) {
        handleStorageError(error)
        return action(inMemoryInstance)
      }
    }
  }

  /** Si la conexión sigue viva. Se mira antes de dársela a nadie, porque una transacción no se puede repetir a medias. */
  async isAlive(): Promise<boolean> {
    if (isInMemory) return true
    try {
      await withTimeout((this.db as IDBPDatabase<ContrasDB>).count('meta'), 2500, 'IndexedDB no contesta.')
      return true
    } catch {
      return false
    }
  }

  get(storeName: any, key: any): Promise<any> {
    return this.run((db) => db.get(storeName, key))
  }

  put(storeName: any, value: any, key: any): Promise<any> {
    return this.run((db) => db.put(storeName, value, key))
  }

  delete(storeName: any, key: any): Promise<void> {
    return this.run((db) => db.delete(storeName, key))
  }

  getAllKeys(storeName: any): Promise<any[]> {
    return this.run((db) => db.getAllKeys(storeName))
  }

  transaction(storeName: any, mode?: any): any {
    if (isInMemory) return inMemoryInstance!.transaction(storeName, mode)
    try {
      const tx = (this.db as IDBPDatabase<ContrasDB>).transaction(storeName, mode)
      return wrapTransaction(tx, storeName, mode)
    } catch (error) {
      handleStorageError(error)
      return inMemoryInstance!.transaction(storeName, mode)
    }
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, errorMessage: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(errorMessage)), timeoutMs)
    )
  ])
}

function openVaultDatabase(): Promise<IDBPDatabase<ContrasDB>> {
  return openDB<ContrasDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta')
      }
      if (!db.objectStoreNames.contains('platforms')) {
        db.createObjectStore('platforms')
      }
      if (!db.objectStoreNames.contains('biometric_bundles')) {
        db.createObjectStore('biometric_bundles')
      }
      if (!db.objectStoreNames.contains('hardware_key_bundles')) {
        db.createObjectStore('hardware_key_bundles')
      }
    },
  })
}

async function openVaultDatabaseWithRetries(): Promise<IDBPDatabase<ContrasDB>> {
  let attempt = 0
  const maxAttempts = 3
  let delay = 100

  while (attempt < maxAttempts) {
    try {
      return await withTimeout(
        openVaultDatabase(),
        2500,
        'La apertura de la base de datos IndexedDB excedió el tiempo límite (2.5s).'
      )
    } catch (error) {
      attempt++
      console.warn(`Intento ${attempt} de abrir IndexedDB fallo:`, error)
      if (attempt >= maxAttempts) {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, delay))
      delay *= 2
    }
  }
  throw new Error('IndexedDB no se pudo abrir tras varios intentos.')
}

let reopening: Promise<IDBPDatabase<ContrasDB>> | null = null

/** Una conexión nueva, la misma para todos los que la piden a la vez. */
function reopen(): Promise<IDBPDatabase<ContrasDB>> {
  reopening ??= openVaultDatabaseWithRetries().finally(() => {
    reopening = null
  })
  return reopening
}

async function connect(): Promise<SafeDatabaseWrapper> {
  try {
    return new SafeDatabaseWrapper(await reopen())
  } catch (error) {
    // Nunca se borra la base para «recuperarla»: que tarde o falle al abrir no quiere decir que esté rota, y dentro está
    // la bóveda, con lo que solo existe en este dispositivo.
    console.error('No se pudo abrir IndexedDB. La bóveda del dispositivo queda como está y se sigue en memoria:', error)
    handleStorageError(error)
    return new SafeDatabaseWrapper(inMemoryInstance!)
  }
}

export async function getVaultDb(): Promise<IDBPDatabase<ContrasDB>> {
  wrapperPromise ??= connect()
  const current = wrapperPromise
  if (!(await (await current).isAlive()) && wrapperPromise === current) wrapperPromise = connect()
  return (await wrapperPromise) as unknown as IDBPDatabase<ContrasDB>
}

export async function deleteVaultDb(): Promise<void> {
  wrapperPromise = null
  if (isInMemory && inMemoryInstance) {
    inMemoryInstance = new InMemoryDB()
    return
  }
  try {
    await deleteDB(DB_NAME)
  } catch (error) {
    console.warn('No se pudo borrar IndexedDB fisica, reiniciando adaptador in-memory:', error)
    handleStorageError(error)
  }
}
