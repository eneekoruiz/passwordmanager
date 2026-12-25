import type { useVault } from '../../../src/context/VaultContext'
import type { FileAttachment, LocalVaultItem, Platform } from '../../../src/types'
import { deleteFile, openFile, saveFile, uploadFile, type Access } from './store'
import { allFiles, mapFiles } from './walk'

type Vault = ReturnType<typeof useVault>

/**
 * Los archivos de antes se cifraron con la contraseña maestra: si cambia, no habría forma de abrirlos.
 * Antes de cambiarla se les da llave propia. Si alguno falla, se para aquí y la contraseña no se toca.
 */
export async function rekeyOldFiles(vault: Vault, access: Access): Promise<void> {
  const fresh = new Map<string, FileAttachment>()
  const isOld = (file: FileAttachment) => !file.key
  const swap = (file: FileAttachment) => fresh.get(file.id) ?? file
  const prepare = async (owner: LocalVaultItem | Platform) => {
    for (const file of allFiles(owner).filter(isOld)) {
      try {
        const { name, role, isScan, isMasked } = file
        const copy = await saveFile(await openFile(file, access), { name, role, isScan, isMasked })
        fresh.set(file.id, access.uid && !owner.isLocalOnly ? await uploadFile(copy, access.uid) : copy)
      } catch {
        throw new Error(`No se pudo preparar el archivo «${file.name}», así que no he cambiado nada. Comprueba la conexión y prueba otra vez.`)
      }
    }
  }
  /** La copia vieja ya no la usa nadie. Si no se puede borrar ahora, tampoco estorba: nadie la puede abrir. */
  const tidy = (owner: LocalVaultItem | Platform) =>
    Promise.allSettled(allFiles(owner).filter(isOld).map((file) => deleteFile(file, access)))

  for (const item of vault.localItems) {
    if (!allFiles(item).some(isOld)) continue
    await prepare(item)
    await vault.saveLocalItem(mapFiles(item, swap))
    await tidy(item)
  }
  for (const identity of vault.identities) {
    const owners = identity.platforms.filter((platform) => allFiles(platform).some(isOld))
    if (owners.length === 0) continue
    for (const platform of owners) await prepare(platform)
    await vault.saveIdentity({ ...identity, platforms: identity.platforms.map((platform) => mapFiles(platform, swap)) })
    for (const platform of owners) await tidy(platform)
  }
}
