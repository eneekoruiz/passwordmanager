import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useToast } from '../../../src/components/ui/ToastProvider'
import type { FileAttachment } from '../../../src/types'
import { saveFile } from '../../../src/core/files/store'
import { CloseIcon } from '../ui/icons'
import { CropStep } from './CropStep'
import { Pick } from './Pick'
import { cutCard, openPhoto, toJpeg } from '../../../src/core/scan/source'

interface SideScannerProps {
  role: 'front' | 'back'
  name: string
  isMasked: boolean
  onDone: (file: FileAttachment) => void
  onClose: () => void
}

/** Escanea una sola cara de algo que ya se está editando. */
export function SideScanner({ role, name, isMasked, onDone, onClose }: SideScannerProps) {
  const { showToast } = useToast()
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const side = role === 'front' ? 'por delante' : 'por detrás'

  useEffect(() => {
    ref.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const run = async (work: () => Promise<void>, failed: string) => {
    setIsBusy(true)
    try {
      await work()
    } catch {
      showToast(failed, 'error')
    }
    setIsBusy(false)
  }

  return createPortal(
    <div ref={ref} className="c2-scanner" role="dialog" aria-modal="true" aria-label={`Escanear ${side}`} tabIndex={-1}>
      <header className="c2-form-bar">
        <button type="button" className="c2-round is-small" onClick={onClose} aria-label="Cerrar">
          <CloseIcon />
        </button>
        <h2>Escanear {side}</h2>
        <span />
      </header>
      {photo ? (
        <CropStep
          photo={photo}
          isSingle
          onRetry={() => setPhoto(null)}
          onCut={([quad]) =>
            void run(async () => {
              const file = await saveFile(await toJpeg(cutCard(photo, quad)), { name: `${name} (${side})`, role, isScan: true, ...(isMasked ? { isMasked } : {}) })
              onDone(file)
            }, 'No se pudo guardar la imagen.')
          }
        />
      ) : (
        <Pick text="Ponla sobre algo liso y de otro color." isBusy={isBusy} onTake={(file) => file && void run(async () => setPhoto(await openPhoto(file)), 'No se pudo abrir esa foto. Prueba con otra.')} skip={null} />
      )}
    </div>,
    document.body,
  )
}
