import { Suspense, lazy, useEffect } from 'react'
import sharedCss from '../../contras2/src/styles/shared.css?inline'
import objectsCss from '../../contras2/src/styles/objects.css?inline'
import formsCss from '../../contras2/src/styles/forms.css?inline'
import { useToast } from './ui/ToastProvider'

const Scanner = lazy(() => import('../../contras2/src/scan/Scanner'))

/**
 * El escáner de tarjetas es el mismo componente en las dos interfaces (la lógica de detección vive en
 * `src/core/scan/`). Sus estilos `c2-*` solo se inyectan mientras está abierto y sin las reglas
 * globales de Contras 2 (body, toasts, selección), para no reestilizar el resto de Contras normal.
 */
const scannerCss = [sharedCss, objectsCss, formsCss]
  .join('\n')
  .split('\n')
  .filter((line) => !/^\s*(html, body|body \{|body >|::selection|:focus-visible|\[role='dialog'\]:focus-visible)/.test(line))
  .join('\n')

export function ScannerModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { showToast } = useToast()

  useEffect(() => {
    if (!isOpen) return
    const style = document.createElement('style')
    style.dataset.contrasScanner = 'true'
    style.textContent = scannerCss
    document.head.appendChild(style)
    return () => style.remove()
  }, [isOpen])

  if (!isOpen) return null

  return (
    <Suspense fallback={null}>
      <Scanner
        purpose={{ as: 'new', folder: null }}
        onClose={onClose}
        onSaved={(_item, isNew) => {
          onClose()
          showToast(isNew ? 'Guardada.' : 'Renovada. La de antes está en el historial.', 'success')
        }}
      />
    </Suspense>
  )
}
