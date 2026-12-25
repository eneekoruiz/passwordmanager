import { useEffect, useMemo, useRef } from 'react'
import { useVault } from '../../../src/context/VaultContext'
import type { FileAttachment, Identity, LocalVaultItem } from '../../../src/types'
import { uploadFile, type Access } from './store'
import { allFiles, mapFiles } from './walk'

export function useFileAccess(): Access {
  const { masterKey, cloudUserId } = useVault()
  return useMemo(() => ({ masterKey, uid: cloudUserId }), [masterKey, cloudUserId])
}

type Waiting = { file: FileAttachment } & ({ item: LocalVaultItem } | { identity: Identity; platformId: string })

function nextWaiting(identities: Identity[], items: LocalVaultItem[], given: Set<string>): Waiting | null {
  const isWaiting = (file: FileAttachment) => file.chunks === 0 && Boolean(file.key) && !given.has(file.id)
  for (const item of items) {
    const file = !item.isLocalOnly && allFiles(item).find(isWaiting)
    if (file) return { file, item }
  }
  for (const identity of identities)
    for (const platform of identity.platforms) {
      const file = !platform.isLocalOnly && allFiles(platform).find(isWaiting)
      if (file) return { file, identity, platformId: platform.id }
    }
  return null
}

/** Sube, de uno en uno y sin molestar, los archivos que se guardaron sin cobertura o hace un momento. */
export function useFileUploads() {
  const vault = useVault()
  const latest = useRef(vault)
  latest.current = vault
  const { identities, localItems, cloudUserId, cloudSyncStatus } = vault
  const isBusy = useRef(false)
  // Los que fallan (no están en este dispositivo, por ejemplo) no se reintentan hasta la próxima vez.
  const given = useRef(new Set<string>())

  useEffect(() => {
    if (!cloudUserId || isBusy.current || !navigator.onLine) return
    const waiting = nextWaiting(identities, localItems, given.current)
    if (!waiting) return
    const { file } = waiting
    given.current.add(file.id)
    isBusy.current = true
    void uploadFile(file, cloudUserId)
      .then(async (uploaded) => {
        const swap = (other: FileAttachment) => (other.id === file.id ? uploaded : other)
        const { localItems: items, identities: owners, saveLocalItem, updatePlatform } = latest.current
        if ('item' in waiting) {
          const item = items.find((other) => other.id === waiting.item.id)
          if (item) await saveLocalItem(mapFiles(item, swap))
          return
        }
        const platform = owners.find((other) => other.id === waiting.identity.id)?.platforms.find((other) => other.id === waiting.platformId)
        if (platform) await updatePlatform(waiting.identity.id, platform.id, mapFiles(platform, swap))
      })
      .catch((error) => console.warn('No se pudo subir un archivo; se reintentará al volver a entrar', error))
      .finally(() => {
        isBusy.current = false
      })
  }, [identities, localItems, cloudUserId, cloudSyncStatus])
}
