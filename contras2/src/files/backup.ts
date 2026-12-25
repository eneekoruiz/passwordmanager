import { CryptoVault } from '../../../src/crypto/CryptoVault'
import { base64ToBytes, bytesToBase64, bytesToString, stringToBytes } from '../../../src/crypto/encoding'
import type { useVault } from '../../../src/context/VaultContext'
import type { EncryptedPayload } from '../../../src/crypto/types'
import type { LocalCategory, LocalVaultItem } from '../../../src/types'
import { keepSealed, sealedFile, type Access } from './store'
import { allFiles } from './walk'

/*
 * La copia completa. Por dentro es la copia de la v1, que sigue pudiendo abrirla, y al lado lo que la v1 deja
 * fuera sin avisar: lo que es «solo en este dispositivo» (que no existe en ningún otro sitio) y los archivos.
 */

type Vault = Pick<
  ReturnType<typeof useVault>,
  'identities' | 'localItems' | 'localCategories' | 'exportBackup' | 'importBackup' | 'saveIdentity' | 'saveLocalItem' | 'saveLocalCategory'
>

interface Aside {
  items: LocalVaultItem[]
  categories: LocalCategory[]
}
interface Backup extends EncryptedPayload {
  salt: string
  aside?: EncryptedPayload
  /** Cada archivo como está guardado: cifrado con su propia llave, que va dentro de la bóveda. */
  files?: Record<string, string>
}

const onlyHere = ({ localItems, localCategories }: Vault): Aside => ({
  items: localItems.filter((item) => item.isLocalOnly),
  categories: localCategories.filter((category) => category.isLocalOnly),
})

export async function makeBackup(vault: Vault, access: Access, password: string): Promise<{ blob: Blob; missing: number }> {
  const { salt, ...rest } = JSON.parse(await vault.exportBackup(password)) as Backup
  const key = await CryptoVault.deriveKey(password, base64ToBytes(salt))
  const aside = await CryptoVault.encryptBytes(stringToBytes(JSON.stringify(onlyHere(vault))), key)

  // Por trozos, para no juntar todas las fotos en un solo texto.
  const parts: BlobPart[] = [`${JSON.stringify({ salt, ...rest, aside }).slice(0, -1)},"files":{`]
  let missing = 0
  let isFirst = true
  const owners = [...vault.localItems, ...vault.identities.flatMap((identity) => identity.platforms)]
  for (const file of owners.flatMap(allFiles)) {
    const sealed = await sealedFile(file, access)
    if (!sealed) {
      missing += 1
      continue
    }
    parts.push(`${isFirst ? '' : ','}${JSON.stringify(file.id)}:"${bytesToBase64(sealed)}"`)
    isFirst = false
  }
  return { blob: new Blob([...parts, '}}'], { type: 'application/json' }), missing }
}

/**
 * Pone lo que hay en la copia en lugar de lo que hay ahora. Lo que es «solo en este dispositivo» y no está en la
 * copia se queda: borrarlo sería perderlo para siempre.
 *
 * @param now La cartera tal como está en cada momento: cambia en cuanto se recupera la copia.
 */
export async function restoreBackup(now: () => Vault, text: string, password: string): Promise<void> {
  let backup: Backup
  try {
    backup = JSON.parse(text) as Backup
  } catch {
    throw new Error('Ese archivo no es una copia de Contras.')
  }
  const { aside, files = {}, ...base } = backup
  const before = now()
  const here = onlyHere(before)

  // Primero lo que puede fallar: con otra contraseña no se llega a tocar nada.
  let restored: Aside = { items: [], categories: [] }
  if (aside) {
    const key = await CryptoVault.deriveKey(password, base64ToBytes(base.salt))
    restored = JSON.parse(bytesToString(await CryptoVault.decryptBytes(aside, key))) as Aside
  }
  for (const [id, sealed] of Object.entries(files)) await keepSealed(id, base64ToBytes(sealed))

  await before.importBackup(JSON.stringify(base), password)
  for (let tries = 0; now().identities === before.identities && tries < 100; tries += 1) await new Promise((resolve) => setTimeout(resolve, 20))

  const both = <T extends { id: string }>(first: T[], second: T[]) => [...new Map([...second, ...first].map((one) => [one.id, one])).values()]
  for (const category of both(restored.categories, here.categories)) await now().saveLocalCategory(category)
  for (const item of both(restored.items, here.items)) await now().saveLocalItem(item)

  const known = new Set(now().identities.flatMap((identity) => identity.platforms.map((platform) => platform.id)))
  for (const identity of before.identities) {
    const lost = identity.platforms.filter((platform) => platform.isLocalOnly && !known.has(platform.id))
    if (lost.length === 0) continue
    const same = now().identities.find((other) => other.id === identity.id)
    await now().saveIdentity(same ? { ...same, platforms: [...same.platforms, ...lost] } : { ...identity, platforms: lost })
  }
}
