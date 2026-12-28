import { useEffect } from 'react'
import { UnlockBrand } from './unlock/Brand'
import { CipherField } from './unlock/CipherField'
import './unlock/unlock.css'

interface VaultLoaderScreenProps {
  isReady: boolean
  onAnimationComplete: () => void
}

/** Lo que se ve mientras se mira si hay sesión: ya es el fondo de la entrada, así que no se nota el cambio. */
export function VaultLoaderScreen({ isReady, onAnimationComplete }: VaultLoaderScreenProps) {
  useEffect(() => {
    if (isReady) onAnimationComplete()
  }, [isReady, onAnimationComplete])

  return (
    <div className="unlock" role="status" aria-label="Abriendo Contras">
      <CipherField isCovered isBusy />
      <UnlockBrand />
    </div>
  )
}
