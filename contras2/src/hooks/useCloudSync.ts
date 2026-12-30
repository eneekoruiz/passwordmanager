import { useCallback, useEffect, useState } from 'react'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault, type CloudSyncResult } from '../../../src/context/VaultContext'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'

/** Al día, con algo pendiente, trabajando o con un problema. */
export type CloudState = 'fine' | 'pending' | 'busy' | 'wrong'

/** Sincronización a mano y resolución de conflictos, encima de la del VaultContext. */
export function useCloudSync() {
  const vault = useVault()
  const { cloudSyncStatus, hasUnsyncedChanges, isInMemory, syncActiveProfileToCloud, downloadLatestCloudVault } = vault
  const { showToast } = useToast()
  const [conflict, setConflict] = useState<CloudSyncResult | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)
  const [isOnline, setIsOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  const sync = useCallback(async () => {
    const id = 'contras2-sync'
    showToast('Sincronizando…', 'info', { id, durationMs: null })
    try {
      const result = await syncActiveProfileToCloud(true)
      if (result.action === 'download_available') {
        setConflict(result)
        showToast('Hay cambios de otro dispositivo por revisar.', 'info', { id, durationMs: 4000 })
        return
      }
      showToast(result.action === 'idle' ? result.message : 'Cartera al día.', result.action === 'idle' ? 'info' : 'success', { id, durationMs: 4000 })
    } catch (error) {
      const message = getFriendlyErrorMessage(error, 'No se pudo sincronizar.')
      showToast(`${message} Tus cambios siguen guardados en este dispositivo.`, 'error', { id, durationMs: 8000 })
    }
  }, [showToast, syncActiveProfileToCloud])

  const resolve = useCallback(
    async (resolutions?: Record<string, 'local' | 'cloud' | 'local_only'>) => {
      setIsDownloading(true)
      try {
        const result = await downloadLatestCloudVault(resolutions)
        setConflict(null)
        showToast(result.message, 'success')
      } catch (error) {
        showToast(getFriendlyErrorMessage(error, 'No se pudo descargar la bóveda.'), 'error')
      } finally {
        setIsDownloading(false)
      }
    },
    [downloadLatestCloudVault, showToast],
  )

  // Solo se dice algo cuando no está todo en orden.
  let state: CloudState = 'fine'
  let status = ''
  if (isInMemory) [state, status] = ['wrong', 'Este dispositivo no deja guardar: sincroniza y vuelve a abrir la app']
  else if (!isOnline) [state, status] = ['pending', 'Sin conexión']
  else if (cloudSyncStatus === 'error') [state, status] = ['wrong', 'No se pudo sincronizar']
  else if (cloudSyncStatus === 'syncing') [state, status] = ['busy', 'Sincronizando…']
  else if (hasUnsyncedChanges) [state, status] = ['pending', 'Cambios sin subir']

  return { sync, state, status, conflict, isDownloading, resolve, dismissConflict: () => setConflict(null) }
}

export type Cloud = ReturnType<typeof useCloudSync>
