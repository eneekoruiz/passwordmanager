import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, MotionConfig } from 'framer-motion'
import { MasterPasswordPromptModal } from '../../src/components/MasterPasswordPromptModal'
import { UnlockScreen } from '../../src/components/UnlockScreen'
import { ConfirmModal } from '../../src/components/ui/ConfirmModal'
import { useToast } from '../../src/components/ui/ToastProvider'
import { VaultProvider, useVault } from '../../src/context/VaultContext'
import { createEmptyAccount } from '../../src/utils/account'
import { getFriendlyErrorMessage } from '../../src/utils/errors'
import type { FormTarget } from './FormSheet'
import { useAutoLock } from './useAutoLock'
import { useCloudSync } from './useCloudSync'
import { Wallet, type WalletAction } from './Wallet'

// Lo que no hace falta para ver la cartera se descarga al abrirlo.
const FormSheet = lazy(() => import('./FormSheet'))
const CreateAccountModal = lazy(() => import('../../src/components/CreateAccountModal').then((m) => ({ default: m.CreateAccountModal })))
const SettingsModal = lazy(() => import('../../src/components/SettingsModal').then((m) => ({ default: m.SettingsModal })))
const ImportTextModal = lazy(() => import('../../src/components/ImportTextModal').then((m) => ({ default: m.ImportTextModal })))
const SyncDiffViewer = lazy(() => import('../../src/components/SyncDiffViewer').then((m) => ({ default: m.SyncDiffViewer })))

const TRAVEL_KEY = 'contras.travelMode'

export function Shell() {
  const { isReady, isUnlocked } = useVault()
  const { showToast } = useToast()
  useAutoLock()

  useEffect(() => {
    const onCleared = () => showToast('Portapapeles limpio.', 'info')
    const onUpdate = () => showToast('Hay una versión nueva. Cierra la app y vuelve a abrirla para usarla.', 'info')
    window.addEventListener('clipboard:cleared', onCleared)
    window.addEventListener('contras:sw-update-ready', onUpdate)
    return () => {
      window.removeEventListener('clipboard:cleared', onCleared)
      window.removeEventListener('contras:sw-update-ready', onUpdate)
    }
  }, [showToast])

  if (!isReady) return null
  if (!isUnlocked) {
    return (
      <div className="vault-shell vault-stage flex min-h-dvh items-center justify-center">
        <UnlockScreen />
      </div>
    )
  }
  return <Unlocked />
}

function Unlocked() {
  const vault = useVault()
  const { identities, localItems, isVaultLoaded, hasUnsyncedChanges, logoutProfile, verifyCurrentMasterPassword } = vault
  const { showToast } = useToast()
  const cloud = useCloudSync()

  const [form, setForm] = useState<FormTarget | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [settingsView, setSettingsView] = useState<'health' | 'biometric' | null>(null)
  const [isLocking, setIsLocking] = useState(false)
  const [travelMode, setTravelMode] = useState(() => window.sessionStorage.getItem(TRAVEL_KEY) === '1')

  useEffect(() => {
    const open = () => setSettingsView('health')
    window.addEventListener('contras:open-settings', open)
    return () => window.removeEventListener('contras:open-settings', open)
  }, [])

  // Modo Viaje: las cuentas sensibles no se enseñan ni se cuentan.
  const visible = useMemo(
    () =>
      travelMode
        ? identities.map((identity) => ({ ...identity, platforms: identity.platforms.filter((platform) => !platform.sensitive) }))
        : identities,
    [identities, travelMode],
  )

  const startCreate = useCallback(
    async (identityId: string, platformName: string, newEmail?: string) => {
      try {
        const identity = identityId === 'new' && newEmail ? await vault.addIdentity(newEmail) : identities.find((item) => item.id === identityId)
        if (!identity) return
        setIsCreating(false)
        setForm({ mode: 'create', identityId: identity.id, identityEmail: identity.email, platform: { ...createEmptyAccount(), name: platformName, title: platformName } })
      } catch (error) {
        showToast(getFriendlyErrorMessage(error, 'No se pudo crear la identidad.'), 'error')
      }
    },
    [identities, showToast, vault],
  )

  const exportBackup = async (masterPassword: string) => {
    const url = URL.createObjectURL(new Blob([await vault.exportBackup(masterPassword)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `contras_backup_${new Date().toISOString().split('T')[0]}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const canAddBiometrics = vault.biometricAvailable && !vault.biometricRegistered
  const actions: WalletAction[] = [
    { label: 'Sincronizar', onSelect: () => void cloud.sync() },
    ...(canAddBiometrics ? [{ label: 'Entrar con cara o huella', onSelect: () => setSettingsView('biometric') }] : []),
    { label: 'Ajustes', onSelect: () => setSettingsView('health') },
    { label: 'Bloquear', danger: true, onSelect: () => (hasUnsyncedChanges ? setIsLocking(true) : logoutProfile()) },
  ]

  if (!isVaultLoaded) return null

  return (
    <>
      <Wallet
        identities={visible}
        status={import.meta.env.MODE === 'demo' ? 'Demo con datos inventados' : cloud.status}
        actions={actions}
        isCovered={Boolean(form || isCreating || isImporting || settingsView || isLocking || cloud.conflict || vault.isPromptingMasterPassword)}
        onCreate={() => setIsCreating(true)}
        onEdit={(account) =>
          setForm({ mode: 'edit', identityId: account.identityId, identityEmail: account.identityEmail, platform: account.platform })
        }
      />

      <Suspense fallback={null}>
        <AnimatePresence>{form && <FormSheet key={form.platform.id} target={form} onClose={() => setForm(null)} />}</AnimatePresence>

        {isCreating && (
          <CreateAccountModal
            isOpen
            onClose={() => setIsCreating(false)}
            identities={visible}
            initialIdentityId={visible[0]?.id ?? null}
            initialPlatformName={null}
            onProceed={startCreate}
          />
        )}

        {settingsView && (
          <SettingsModal
            isOpen
            initialView={settingsView}
            onClose={() => setSettingsView(null)}
            onExport={exportBackup}
            onImport={vault.importBackup}
            onOpenImportText={() => setIsImporting(true)}
            identities={identities}
            localItems={localItems}
            onVerifyMasterPassword={verifyCurrentMasterPassword}
            onChangeMasterPassword={vault.changeCurrentMasterPassword}
            travelModeEnabled={travelMode}
            onEnableTravelMode={() => {
              window.sessionStorage.setItem(TRAVEL_KEY, '1')
              setTravelMode(true)
              showToast('Modo Viaje activado. Las cuentas sensibles quedan ocultas.', 'info')
            }}
            onDisableTravelMode={async (masterPassword) => {
              if (!(await verifyCurrentMasterPassword(masterPassword))) throw new Error('Contraseña Maestra incorrecta.')
              window.sessionStorage.removeItem(TRAVEL_KEY)
              setTravelMode(false)
              showToast('Modo Viaje desactivado.', 'success')
            }}
            biometricAvailable={vault.biometricAvailable}
            biometricRegistered={vault.biometricRegistered}
            onRegisterBiometric={vault.registerBiometricUnlock}
            onDisableBiometric={vault.disableBiometricUnlock}
            hardwareKeyAvailable={vault.hardwareKeyAvailable}
            hardwareKeyRegistered={vault.hardwareKeyRegistered}
            onRegisterHardwareKey={vault.registerHardwareKeyUnlock}
            onDisableHardwareKey={vault.disableHardwareKeyUnlock}
            onUpdatePlatform={vault.updatePlatform}
            onEditPlatform={(platformId) => {
              const identity = identities.find((item) => item.platforms.some((platform) => platform.id === platformId))
              const platform = identity?.platforms.find((item) => item.id === platformId)
              if (!identity || !platform) return
              setSettingsView(null)
              setForm({ mode: 'edit', identityId: identity.id, identityEmail: identity.email, platform })
            }}
          />
        )}

        {isImporting && (
          <ImportTextModal
            isOpen
            onClose={() => setIsImporting(false)}
            onImport={async (rows) => {
              await vault.importMassiveAccounts(rows)
            }}
          />
        )}

        {cloud.conflict?.diffResult && (
          <SyncDiffViewer
            diffResult={cloud.conflict.diffResult}
            onConfirm={(resolutions) => void cloud.resolve(resolutions)}
            onCancel={cloud.dismissConflict}
            isDownloading={cloud.isDownloading}
          />
        )}
      </Suspense>

      <ConfirmModal
        isOpen={Boolean(cloud.conflict && !cloud.conflict.diffResult)}
        type="info"
        title="Hay datos nuevos en la nube"
        message={cloud.conflict?.message ?? ''}
        confirmLabel="Descargar"
        cancelLabel="Ahora no"
        onConfirm={() => void cloud.resolve()}
        onCancel={cloud.dismissConflict}
      />
      <ConfirmModal
        isOpen={isLocking}
        type="warning"
        title="Hay cambios sin subir"
        message="Siguen guardados en este dispositivo, pero aún no los verás en los demás. ¿Bloquear igualmente?"
        confirmLabel="Bloquear"
        onConfirm={logoutProfile}
        onCancel={() => setIsLocking(false)}
      />
      <MasterPasswordPromptModal />
    </>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <VaultProvider>
        <Shell />
      </VaultProvider>
    </MotionConfig>
  )
}
