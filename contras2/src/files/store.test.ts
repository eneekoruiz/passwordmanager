import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileAttachment } from '../../../src/types'

/** Una nube de mentira que apunta todo lo que le llega. */
const cloud = vi.hoisted(() => ({ files: new Map<string, { name: string; type: string; key: CryptoKey; data: ArrayBuffer }>() }))
vi.mock('../../../src/services/StorageService', () => ({
  StorageService: {
    uploadDocument: async (_uid: string, key: CryptoKey, file: File) => {
      const id = `nube-${cloud.files.size + 1}`
      cloud.files.set(id, { name: file.name, type: file.type, key, data: await file.arrayBuffer() })
      return { id, chunks: 1, uploadedAt: '2026-12-24' }
    },
    downloadDocument: async (_uid: string, id: string) => ({ blob: new Blob([cloud.files.get(id)!.data]) }),
    deleteDocument: async (_uid: string, id: string) => void cloud.files.delete(id),
  },
}))
const { bringHome, deleteFile, openFile, saveFile, uploadFile } = await import('./store')

const newMasterKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
const photo = () => new Blob(['foto del DNI'], { type: 'image/jpeg' })

describe('archivos', () => {
  beforeEach(() => cloud.files.clear())

  it('se abren sin nube y con cualquier contraseña maestra: llevan su propia llave', async () => {
    const file = await saveFile(photo(), { name: 'DNI', role: 'front', isScan: true })
    expect(file).toMatchObject({ chunks: 0, role: 'front', isScan: true, mimeType: 'image/jpeg' })
    for (const masterKey of [await newMasterKey(), await newMasterKey()]) {
      const blob = await openFile(file, { masterKey, uid: null })
      expect(await blob.text()).toBe('foto del DNI')
      expect(blob.type).toBe('image/jpeg')
    }
  })

  it('a la nube no le cuentan ni cómo se llaman ni qué son', async () => {
    const file = await uploadFile(await saveFile(photo(), { name: 'DNI de Ane' }), 'ane')
    expect(file).toMatchObject({ id: 'nube-1', name: 'DNI de Ane', chunks: 1 })
    expect(cloud.files.get('nube-1')).toMatchObject({ name: 'archivo', type: 'application/octet-stream' })
    expect(await (await openFile(file, { masterKey: null, uid: null })).text()).toBe('foto del DNI')
  })

  it('en un dispositivo nuevo se bajan', async () => {
    const file = await uploadFile(await saveFile(photo(), { name: 'DNI' }), 'ane')
    const elsewhere: FileAttachment = { ...file, id: 'nube-2' }
    cloud.files.set('nube-2', cloud.files.get('nube-1')!)
    await expect(openFile(elsewhere, { masterKey: null, uid: null })).rejects.toThrow(/nube/)
    expect(await (await openFile(elsewhere, { masterKey: null, uid: 'ane' })).text()).toBe('foto del DNI')
    // Y ya se queda: la siguiente vez no hace falta la nube.
    expect(await (await openFile(elsewhere, { masterKey: null, uid: null })).text()).toBe('foto del DNI')
  })

  it('«solo en este dispositivo» los saca de la nube sin perderlos', async () => {
    const file = await uploadFile(await saveFile(photo(), { name: 'DNI', isScan: true }), 'ane')
    const [home] = await bringHome([file], { masterKey: null, uid: 'ane' })
    expect(cloud.files.size).toBe(0)
    expect(home).toMatchObject({ chunks: 0, name: 'DNI', isScan: true })
    expect(await (await openFile(home, { masterKey: null, uid: null })).text()).toBe('foto del DNI')
  })

  it('borrar los quita de los dos sitios, y sin sesión no finge que lo ha hecho', async () => {
    const file = await uploadFile(await saveFile(photo(), { name: 'DNI' }), 'ane')
    await expect(deleteFile(file, { masterKey: null, uid: null })).rejects.toThrow(/nube/)
    await deleteFile(file, { masterKey: null, uid: 'ane' })
    expect(cloud.files.size).toBe(0)
    await expect(openFile(file, { masterKey: null, uid: null })).rejects.toThrow()
  })
})
