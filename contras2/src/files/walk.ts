import type { FileAttachment, LocalVaultItem, Platform } from '../../../src/types'

type WithFiles = Pick<Platform, 'attachments'> & { pastVersions?: { attachments: FileAttachment[] }[] }

/** Todos los archivos de algo guardado, también los de sus versiones anteriores. */
export const allFiles = (owner: LocalVaultItem | Platform): FileAttachment[] => {
  const { attachments, pastVersions } = owner as WithFiles
  return [...(attachments ?? []), ...(pastVersions ?? []).flatMap((version) => version.attachments ?? [])]
}

/** El mismo objeto con cada archivo cambiado por otro. */
export function mapFiles<T extends LocalVaultItem | Platform>(owner: T, change: (file: FileAttachment) => FileAttachment): T {
  const { attachments, pastVersions } = owner as WithFiles
  return {
    ...owner,
    ...(attachments ? { attachments: attachments.map(change) } : {}),
    ...(pastVersions ? { pastVersions: pastVersions.map((version) => ({ ...version, attachments: (version.attachments ?? []).map(change) })) } : {}),
  }
}
