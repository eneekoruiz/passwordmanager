import { useEffect } from 'react'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'

const ACTIVITY = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'pointerdown'] as const

type BiometricFlags = { __biometricPromptOpen?: boolean; __lastBiometricPromptClose?: number }

/** Mismas reglas de bloqueo que la v1 y mismos ajustes («contras.autoLockTimeout», «contras.blurLock»). */
export function useAutoLock() {
  const { isUnlocked, logoutProfile } = useVault()
  const { showToast } = useToast()

  useEffect(() => {
    if (!isUnlocked) return
    let timer: number | null = null
    let lastActivity = Date.now()

    const minutes = () => {
      const stored = window.localStorage.getItem('contras.autoLockTimeout')
      const value = stored ? parseInt(stored, 10) : 5
      return Number.isFinite(value) ? value : 5
    }
    const lock = (message: string) => {
      logoutProfile()
      showToast(message, 'info')
    }
    const lockForInactivity = () => lock('Sesión bloqueada por inactividad.')
    const arm = () => {
      if (timer !== null) window.clearTimeout(timer)
      lastActivity = Date.now()
      const limit = minutes()
      if (limit > 0) timer = window.setTimeout(lockForInactivity, limit * 60_000)
    }
    const onVisibility = () => {
      const flags = window as unknown as BiometricFlags
      if (document.hidden) {
        const biometricBusy = flags.__biometricPromptOpen || Date.now() - (flags.__lastBiometricPromptClose ?? 0) < 3000
        if (window.localStorage.getItem('contras.blurLock') === 'true' && !biometricBusy) lock('Sesión bloqueada al salir de la app.')
        return
      }
      // El móvil congela los temporizadores en segundo plano: al volver se mira el reloj.
      const limit = minutes()
      if (limit > 0 && Date.now() - lastActivity >= limit * 60_000) lockForInactivity()
    }

    ACTIVITY.forEach((event) => window.addEventListener(event, arm, { passive: true, capture: true }))
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('contras:auto-lock-changed', arm)
    arm()
    return () => {
      if (timer !== null) window.clearTimeout(timer)
      ACTIVITY.forEach((event) => window.removeEventListener(event, arm, { capture: true }))
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('contras:auto-lock-changed', arm)
    }
  }, [isUnlocked, logoutProfile, showToast])
}
