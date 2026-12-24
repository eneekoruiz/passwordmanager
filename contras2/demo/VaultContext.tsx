/**
 * Bóveda de mentira para `npm run demo:2`: mismas funciones que el VaultContext real,
 * cuentas inventadas y nada se guarda ni sale del navegador.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Identity, Platform } from '../../src/types'
import { createIdentity, createPlatform } from '../../src/utils/identity'
import type { useVault as useRealVault, CloudSyncResult as RealCloudSyncResult } from '../../src/context/VaultContext'

export type CloudSyncResult = RealCloudSyncResult
type Vault = ReturnType<typeof useRealVault>

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
const password = (value: string): Platform['accessMethods'] => [{ id: `p-${value}`, type: 'PASSWORD', password: value }]
const totp = (secret: string): Platform['twoFactorAuths'] => [{ id: `t-${secret}`, type: 'TOTP', secret }]

function account(name: string, username: string, days: number, extra: Partial<Platform> = {}): Platform {
  return createPlatform(name, {
    username,
    createdAt: ago(days + 200),
    lastAccessedAt: ago(days),
    accessCount: Math.max(1, 40 - days),
    lastVerifiedAt: ago(1),
    ...extra,
  })
}

function sample(): Identity[] {
  const personal = 'ane.etxeberria@example.com'
  const work = 'ane@estudio.example'
  return [
    {
      ...createIdentity(personal),
      platforms: [
        account('Amazon', personal, 2, { accessMethods: password('Txori-Beltza_2048'), twoFactorAuths: totp('JBSWY3DPEHPK3PXP'), linkedPhone: '600 000 000', recoveryCodes: '4471-0092\n8813-5520\n1096-7734' }),
        account('Netflix', personal, 5, { accessMethods: password('palomitas'), fullName: 'Ane Etxeberria' }),
        account('Spotify', 'ane.etxe', 1, { accessMethods: password('m8#Vinilo-Azul!22') }),
        account('Instagram', 'ane.etxe', 0, { accessMethods: password('Kontxa!Itsaso_91'), exposedBreachCount: 3 }),
        account('Google', personal, 0, { accessMethods: password('w7Rk-Haizea-Orrazi-55-Lur'), twoFactorAuths: totp('KRSXG5CTMVRXEZLU') }),
        account('BBVA', '00000000T', 12, { accessMethods: password('Zubi*Berri*7731') }),
        account('Glovo', personal, 20, { accessMethods: [{ id: 's1', type: 'SSO', providers: ['Google'], email: personal }] }),
        account('Renfe', personal, 34, { accessMethods: password('Tren&Mendi-4410') }),
        account('Steam', 'etxe_ane', 9, { accessMethods: password('q9!Dado.Verde.70'), twoFactorAuths: totp('MFRGGZDFMZTWQ2LK') }),
        account('Panadería Ogi Berri', 'ane', 60, { accessMethods: password('ogia-egunero-3') }),
      ],
    },
    {
      ...createIdentity(work),
      platforms: [
        account('GitHub', 'ane-etxe', 0, {
          accessMethods: password('Rama_Principal-88%'),
          twoFactorAuths: totp('NBSWY3DPO5XXE3DE'),
          apiKeys: [{ id: 'k1', nombre: 'Token de despliegue', descripcion: '', valor: 'ejemplo-token-1234' }],
          notes: 'La llave física de repuesto está en el cajón del estudio.',
        }),
        account('Amazon', work, 15, { accessMethods: password('Papel+Tinta_3095') }),
        account('Figma', work, 3, { accessMethods: [{ id: 's2', type: 'SSO', providers: ['Google'], email: work }] }),
        account('Stripe', work, 7, { accessMethods: password('Cobro#Seguro-616'), twoFactorAuths: totp('ONSWG4TFORSXG5BR') }),
        account('Notion', work, 4, { accessMethods: [{ id: 'm1', type: 'MAGIC_LINK', email: work }] }),
        account('Vercel', 'ane-etxe', 6, { accessMethods: [{ id: 'k2', type: 'PASSKEY' }] }),
      ],
    },
  ]
}

const Context = createContext<Vault | null>(null)
const nothing = async () => undefined

export function VaultProvider({ children }: { children: ReactNode }) {
  const [identities, setIdentities] = useState<Identity[]>(sample)

  const editPlatforms = useCallback((identityId: string, edit: (platforms: Platform[]) => Platform[]) => {
    setIdentities((all) => all.map((item) => (item.id === identityId ? { ...item, platforms: edit(item.platforms) } : item)))
  }, [])

  const value = useMemo(() => {
    const vault: Partial<Vault> = {
      isReady: true,
      isInitialized: true,
      isUnlocked: true,
      isVaultLoaded: true,
      identities,
      localItems: [],
      localCategories: [],
      currentProfileId: 'demo',
      currentProfileName: 'Demo',
      cloudUserEmail: 'demo',
      cloudVaultExists: true,
      cloudSyncStatus: 'synced',
      hasUnsyncedChanges: false,
      isInMemory: false,
      isPromptingMasterPassword: false,
      biometricAvailable: false,
      biometricRegistered: false,
      hardwareKeyAvailable: false,
      hardwareKeyRegistered: false,
      // Nunca pide una contraseña maestra: bloquear solo devuelve los datos de ejemplo.
      logoutProfile: () => setIdentities(sample()),
      verifyCurrentMasterPassword: async () => true,
      authorizeSensitiveAction: async () => true,
      syncActiveProfileToCloud: async () => ({ action: 'synced', message: '' }),
      addIdentity: async (email) => {
        const identity = createIdentity(email)
        setIdentities((all) => [...all, identity])
        return identity
      },
      addPlatform: async (identityId, platform) => editPlatforms(identityId, (all) => [...all, platform]),
      updatePlatform: async (identityId, platformId, platform) =>
        editPlatforms(identityId, (all) => all.map((item) => (item.id === platformId ? platform : item))),
      deletePlatform: async (identityId, platformId) => editPlatforms(identityId, (all) => all.filter((item) => item.id !== platformId)),
      trackItemAccess: async (itemId, identityId) => {
        if (!identityId) return
        editPlatforms(identityId, (all) =>
          all.map((item) => (item.id === itemId ? { ...item, accessCount: (item.accessCount ?? 0) + 1, lastAccessedAt: new Date().toISOString() } : item)),
        )
      },
    }
    // Lo que la demo no simula no hace nada.
    return new Proxy(vault, { get: (target, key) => (key in target ? target[key as keyof Vault] : nothing) }) as Vault
  }, [identities, editPlatforms])

  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useVault(): Vault {
  const vault = useContext(Context)
  if (!vault) throw new Error('useVault necesita VaultProvider')
  return vault
}
