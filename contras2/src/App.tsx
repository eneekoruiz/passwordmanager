import { Suspense, lazy, useEffect, useState } from 'react'
import { MotionConfig } from 'framer-motion'
import { useToast } from '../../src/components/ui/ToastProvider'
import { VaultProvider, useVault } from '../../src/context/VaultContext'
import { useAutoLock } from './hooks/useAutoLock'
import { LockScreen } from './lock/LockScreen'
import { PasswordPrompt } from './lock/PasswordPrompt'

const loadWallet = () => import('./wallet/Wallet')
const Wallet = lazy(loadWallet)
const SharedLink = lazy(() => import('./share/SharedLink'))

/** `#/link/<id>?key=<clave>`: algo que alguien ha compartido. Se puede ver sin entrar. */
function sharedLink(): { id: string; key: string } | null {
  const [, id, key] = /^#\/link\/([^?#]+)(?:\?key=|#)(.+)$/.exec(window.location.hash) ?? []
  return id && key ? { id, key: decodeURIComponent(key) } : null
}

export function Shell() {
  const { isReady, isUnlocked, isVaultLoaded } = useVault()
  const { showToast } = useToast()
  const [link, setLink] = useState(sharedLink)
  useAutoLock()

  useEffect(() => {
    const onHash = () => setLink(sharedLink())
    const onCleared = () => showToast('Portapapeles limpio.', 'info')
    const onUpdate = () => showToast('Hay una versión nueva. Cierra la app y vuelve a abrirla para usarla.', 'info')
    window.addEventListener('hashchange', onHash)
    window.addEventListener('clipboard:cleared', onCleared)
    window.addEventListener('contras:sw-update-ready', onUpdate)
    // La cartera se va descargando mientras se escribe la contraseña.
    void loadWallet()
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('clipboard:cleared', onCleared)
      window.removeEventListener('contras:sw-update-ready', onUpdate)
    }
  }, [showToast])

  if (link) {
    return (
      <Suspense fallback={null}>
        <SharedLink
          id={link.id}
          linkKey={link.key}
          onClose={() => {
            window.history.replaceState(null, '', window.location.pathname)
            setLink(null)
          }}
        />
      </Suspense>
    )
  }
  if (!isReady) return null
  if (!isUnlocked) return <LockScreen />
  if (!isVaultLoaded) return null
  return (
    <Suspense fallback={null}>
      <Wallet />
      <PasswordPrompt />
    </Suspense>
  )
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <VaultProvider hasAutopilot={false}>
        <Shell />
      </VaultProvider>
    </MotionConfig>
  )
}
