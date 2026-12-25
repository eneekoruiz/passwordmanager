/**
 * Bóveda de mentira para `npm run demo:2`: mismas funciones que el VaultContext real,
 * cosas inventadas y nada sale del navegador.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Identity, LocalCategory, LocalVaultItem, Platform } from '../../src/types'
import { createIdentity } from '../../src/utils/identity'
import type { useVault as useRealVault, CloudSyncResult as RealCloudSyncResult } from '../../src/context/VaultContext'
import { sampleChanges, sampleFolders, sampleIdentities, sampleItems, scannedItems } from './sample'

export type CloudSyncResult = RealCloudSyncResult
type Vault = ReturnType<typeof useRealVault>

const Context = createContext<Vault | null>(null)
const nothing = async () => undefined
/** `?cerrada` empieza en la cerradura; `?conflicto` encuentra cambios de otro aparato al sincronizar. */
const params = new URLSearchParams(window.location.search)
const used = <T extends { accessCount?: number }>(thing: T) => ({ ...thing, accessCount: (thing.accessCount ?? 0) + 1, lastAccessedAt: new Date().toISOString() })
const put = <T extends { id: string }>(all: T[], thing: T) => (all.some((other) => other.id === thing.id) ? all.map((other) => (other.id === thing.id ? thing : other)) : [...all, thing])

export function VaultProvider({ children }: { children: ReactNode; hasAutopilot?: boolean }) {
  const [isUnlocked, setIsUnlocked] = useState(() => !params.has('cerrada'))
  const [identities, setIdentities] = useState<Identity[]>(sampleIdentities)
  const [localItems, setLocalItems] = useState<LocalVaultItem[]>(sampleItems)
  const [localCategories, setLocalCategories] = useState<LocalCategory[]>(sampleFolders)

  useEffect(() => {
    let isGone = false
    void scannedItems().then((scanned) => !isGone && setLocalItems((all) => scanned.reduce(put, all)))
    return () => {
      isGone = true
    }
  }, [])

  const editPlatforms = useCallback((identityId: string, edit: (platforms: Platform[]) => Platform[]) => {
    setIdentities((all) => all.map((item) => (item.id === identityId ? { ...item, platforms: edit(item.platforms) } : item)))
  }, [])

  const value = useMemo(() => {
    const vault: Partial<Vault> = {
      isReady: true,
      isInitialized: true,
      isUnlocked,
      isVaultLoaded: true,
      identities,
      localItems,
      localCategories,
      currentProfileId: 'demo',
      currentProfileName: 'Demo',
      // En la demo no hay contraseña maestra, y la cerradura lo dice para que nadie escriba la suya.
      cloudUserEmail: isUnlocked ? 'ane.etxeberria@example.com' : 'Es una demo: vale cualquier palabra, no pongas la tuya',
      cloudUserId: null,
      masterKey: null,
      cloudVaultExists: true,
      cloudSyncStatus: 'synced',
      hasUnsyncedChanges: false,
      isInMemory: false,
      isPromptingMasterPassword: false,
      isScanningExposed: false,
      exposedScanProgress: 0,
      exposedScanTotal: 0,
      biometricAvailable: false,
      biometricRegistered: false,
      hardwareKeyAvailable: false,
      hardwareKeyRegistered: false,
      logoutProfile: () => setIsUnlocked(false),
      unlockOrRestoreVault: async () => {
        await new Promise((resolve) => window.setTimeout(resolve, 900))
        setIsUnlocked(true)
      },
      verifyCurrentMasterPassword: async () => true,
      authorizeSensitiveAction: async () => true,
      syncActiveProfileToCloud: async () => (params.has('conflicto') ? { action: 'download_available', message: '', diffResult: sampleChanges(identities) } : { action: 'synced', message: '' }),
      downloadLatestCloudVault: async () => ({ action: 'downloaded', message: 'Cartera al día.' }),
      importMassiveAccounts: async (rows) => {
        const next = [...identities]
        for (const { identityEmail, platform } of rows) {
          const at = next.findIndex((item) => item.email.toLowerCase() === identityEmail.toLowerCase())
          if (at < 0) next.push({ ...createIdentity(identityEmail), platforms: [platform] })
          else next[at] = { ...next[at], platforms: [...next[at].platforms, platform] }
        }
        setIdentities(next)
        return null
      },
      addIdentity: async (email) => {
        const identity = createIdentity(email)
        setIdentities((all) => [...all, identity])
        return identity
      },
      deleteIdentity: async (id) => setIdentities((all) => all.filter((item) => item.id !== id)),
      addPlatform: async (identityId, platform) => editPlatforms(identityId, (all) => [...all, platform]),
      updatePlatform: async (identityId, _id, platform) => editPlatforms(identityId, (all) => put(all, platform)),
      deletePlatform: async (identityId, platformId) => editPlatforms(identityId, (all) => all.filter((item) => item.id !== platformId)),
      saveLocalItem: async (item) => setLocalItems((all) => put(all, item)),
      deleteLocalItem: async (id) => setLocalItems((all) => all.filter((item) => item.id !== id)),
      saveLocalCategory: async (category) => setLocalCategories((all) => put(all, category)),
      deleteLocalCategory: async (id) => {
        setLocalCategories((all) => all.filter((category) => category.id !== id))
        setLocalItems((all) => all.map((item) => (item.categoryId === id ? { ...item, categoryId: undefined, categoryLabel: undefined } : item)))
      },
      trackItemAccess: async (id, identityId) => {
        if (identityId) editPlatforms(identityId, (all) => all.map((item) => (item.id === id ? used(item) : item)))
        else setLocalItems((all) => all.map((item) => (item.id === id ? used(item) : item)))
      },
      exportBackup: () => Promise.reject(new Error('Es una demo: aquí no hay nada que guardar.')),
      importBackup: () => Promise.reject(new Error('Es una demo: aquí no se recuperan copias.')),
    }
    // Lo que la demo no simula no hace nada.
    return new Proxy(vault, { get: (target, key) => (key in target ? target[key as keyof Vault] : nothing) }) as Vault
  }, [isUnlocked, identities, localItems, localCategories, editPlatforms])

  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useVault(): Vault {
  const vault = useContext(Context)
  if (!vault) throw new Error('useVault necesita VaultProvider')
  return vault
}
