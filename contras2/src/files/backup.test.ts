import { describe, expect, it } from 'vitest'
import { CryptoVault } from '../../../src/crypto/CryptoVault'
import { base64ToBytes, bytesToBase64, bytesToString, stringToBytes } from '../../../src/crypto/encoding'
import type { Identity, LocalCategory, LocalVaultItem } from '../../../src/types'
import { makeBackup, restoreBackup } from './backup'
import { deleteFile, openFile, saveFile } from './store'

interface Held {
  identities: Identity[]
  localItems: LocalVaultItem[]
  localCategories: LocalCategory[]
}

const identity = (id: string, ...platforms: object[]) => ({ id, email: `${id}@example.com`, platforms }) as unknown as Identity
const item = (id: string, rest: object = {}) => ({ id, title: id, type: 'SECURE_NOTE', ...rest }) as unknown as LocalVaultItem
const put = <T extends { id: string }>(all: T[], one: T) => [...all.filter((other) => other.id !== one.id), one]

/** Una cartera que hace la copia como la v1: sin lo que es solo de este dispositivo, y pisándolo todo al recuperarla. */
function wallet(held: Held) {
  let now = held
  const vault = () => ({
    ...now,
    exportBackup: async (password: string) => {
      const salt = CryptoVault.generateSalt()
      const kept = { ...now, localItems: now.localItems.filter((one) => !one.isLocalOnly), localCategories: now.localCategories.filter((one) => !one.isLocalOnly) }
      const sealed = await CryptoVault.encryptBytes(stringToBytes(JSON.stringify(kept)), await CryptoVault.deriveKey(password, salt))
      return JSON.stringify({ salt: bytesToBase64(salt), ...sealed })
    },
    importBackup: async (text: string, password: string) => {
      const { salt, ...sealed } = JSON.parse(text)
      now = JSON.parse(bytesToString(await CryptoVault.decryptBytes(sealed, await CryptoVault.deriveKey(password, base64ToBytes(salt)))))
    },
    saveIdentity: async (one: Identity) => void (now = { ...now, identities: put(now.identities, one) }),
    saveLocalItem: async (one: LocalVaultItem) => void (now = { ...now, localItems: put(now.localItems, one) }),
    saveLocalCategory: async (one: LocalCategory) => void (now = { ...now, localCategories: put(now.localCategories, one) }),
  })
  return vault as unknown as () => Parameters<typeof makeBackup>[0]
}

const access = { masterKey: null, uid: null }
const ids = (all: { id: string }[]) => all.map((one) => one.id).sort()

describe('la copia cifrada', () => {
  it('lleva también lo que es solo de este dispositivo y las fotos, también las de versiones anteriores', async () => {
    const [front, old] = await Promise.all(['DNI nuevo', 'DNI viejo'].map((text) => saveFile(new Blob([text], { type: 'image/jpeg' }), { name: text, role: 'front' })))
    const dni = item('dni', { isLocalOnly: true, attachments: [front], pastVersions: [{ id: 'v1', attachments: [old] }] })
    const from = wallet({ identities: [identity('ane', { id: 'spotify' })], localItems: [dni, item('nota')], localCategories: [{ id: 'casa', label: 'Casa', type: 'SECURE_NOTE', isLocalOnly: true }] })
    const { blob, missing } = await makeBackup(from(), access, 'maestra')
    const text = await blob.text()
    expect(missing).toBe(0)
    for (const readable of ['DNI', 'Casa', 'spotify', 'maestra']) expect(text).not.toContain(readable)

    for (const file of [front, old]) await deleteFile(file, access)
    const to = wallet({ identities: [identity('otra')], localItems: [], localCategories: [] })
    await restoreBackup(to, text, 'maestra')
    expect(ids(to().localItems)).toEqual(['dni', 'nota'])
    expect(ids(to().identities)).toEqual(['ane'])
    expect(ids(to().localCategories)).toEqual(['casa'])
    expect(await (await openFile(front, access)).text()).toBe('DNI nuevo')
    expect(await (await openFile(old, access)).text()).toBe('DNI viejo')
  })

  it('al recuperar una copia de la v1 no se pierde lo que solo está aquí', async () => {
    const old = wallet({ identities: [identity('ane', { id: 'spotify' })], localItems: [item('nota')], localCategories: [] })
    const text = await old().exportBackup('maestra')
    const now = wallet({
      identities: [identity('ane', { id: 'banco', isLocalOnly: true }, { id: 'spotify' }), identity('trabajo', { id: 'router', isLocalOnly: true }, { id: 'correo' })],
      localItems: [item('secreto', { isLocalOnly: true }), item('de la nube')],
      localCategories: [],
    })
    await restoreBackup(now, text, 'maestra')
    expect(ids(now().localItems)).toEqual(['nota', 'secreto'])
    expect(ids(now().identities)).toEqual(['ane', 'trabajo'])
    expect(ids(now().identities.flatMap((one) => one.platforms))).toEqual(['banco', 'router', 'spotify'])
  })

  it('con otra contraseña, o con un archivo cualquiera, no toca nada', async () => {
    const from = wallet({ identities: [], localItems: [item('nota', { isLocalOnly: true })], localCategories: [] })
    const { blob } = await makeBackup(from(), access, 'maestra')
    const now = wallet({ identities: [identity('ane')], localItems: [item('lo mío')], localCategories: [] })
    await expect(restoreBackup(now, await blob.text(), 'otra')).rejects.toThrow()
    await expect(restoreBackup(now, 'hola', 'maestra')).rejects.toThrow('no es una copia')
    expect(ids(now().localItems)).toEqual(['lo mío'])
  })

  it('dice cuántos archivos no ha podido meter', async () => {
    const far = { id: 'en-otro-movil', name: 'foto', size: 1, mimeType: 'image/jpeg', uploadedAt: '', chunks: 0, key: 'AAAA' }
    const from = wallet({ identities: [], localItems: [item('dni', { attachments: [far] })], localCategories: [] })
    expect((await makeBackup(from(), access, 'maestra')).missing).toBe(1)
  })
})
