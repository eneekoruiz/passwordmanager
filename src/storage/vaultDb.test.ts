import { IDBFactory } from 'fake-indexeddb'
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const META = { salt: 'sal', createdAt: '2026-01-01', verification: { iv: 'a', ciphertext: 'b' } } as never

/** Cada prueba, con su propio almacén y el módulo recién cargado. */
async function fresh() {
  vi.resetModules()
  return import('./vaultDb')
}

/** Abre por fuera, para ver qué hay de verdad en el disco. */
const onDisk = () =>
  new Promise<unknown>((resolve, reject) => {
    const open = indexedDB.open('contras-vault')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      if (!db.objectStoreNames.contains('meta')) return resolve(undefined)
      const read = db.transaction('meta').objectStore('meta').get('yo')
      read.onsuccess = () => (db.close(), resolve(read.result))
      read.onerror = () => reject(read.error)
    }
  })

beforeEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  globalThis.indexedDB = new IDBFactory()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('el almacén de la bóveda', () => {
  it('si el sistema cierra la conexión, se vuelve a abrir y no pasa a modo temporal', async () => {
    const connections: IDBDatabase[] = []
    const open = IDBFactory.prototype.open
    vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(function (this: IDBFactory, ...args: Parameters<typeof open>) {
      const request = open.apply(this, args)
      request.addEventListener('success', () => connections.push(request.result))
      return request
    })
    const { getVaultDb, isInMemoryFallbackActive } = await fresh()
    const before = await getVaultDb()
    await before.put('meta', META, 'yo')

    connections.forEach((connection) => connection.close())
    expect(await (await getVaultDb()).get('meta', 'yo')).toEqual(META)
    // También con la conexión que alguien ya tenía en la mano.
    connections.forEach((connection) => connection.close())
    expect(await before.get('meta', 'yo')).toEqual(META)
    expect(isInMemoryFallbackActive()).toBe(false)
  })

  it('si no se puede abrir, pasa a modo temporal pero nunca borra la bóveda', async () => {
    const first = await fresh()
    await (await first.getVaultDb()).put('meta', META, 'yo')

    const remove = vi.spyOn(IDBFactory.prototype, 'deleteDatabase')
    const open = vi.spyOn(IDBFactory.prototype, 'open').mockImplementation(() => {
      throw new DOMException('Internal error opening backing store', 'UnknownError')
    })
    const second = await fresh()
    await second.getVaultDb()
    expect(second.isInMemoryFallbackActive()).toBe(true)
    expect(remove).not.toHaveBeenCalled()

    open.mockRestore()
    expect(await onDisk()).toEqual(META)
  })
})
