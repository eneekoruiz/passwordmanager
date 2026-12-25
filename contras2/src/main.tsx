import { createRoot } from 'react-dom/client'
import '../../src/index.css'
import './styles/base.css'
import './styles/shared.css'
import './styles/objects.css'
import './styles/wallet.css'
import './styles/forms.css'
import { ErrorBoundary } from '../../src/components/ErrorBoundary'
import { ToastProvider } from '../../src/components/ui/ToastProvider'
import { ThemeProvider } from '../../src/context/ThemeContext'
import { logUnexpectedError } from '../../src/utils/errors'
import App from './App'
import { printGrain } from './objects/grain'

// Tras un despliegue, una pestaña abierta puede pedir trozos que ya no existen: se recarga una vez.
window.addEventListener('vite:preloadError', (event) => {
  const key = 'contras2.reloaded'
  if (window.sessionStorage.getItem(key) === '1') return
  window.sessionStorage.setItem(key, '1')
  event.preventDefault()
  window.location.reload()
})

printGrain()

createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <ErrorBoundary>
      <ToastProvider>
        <App />
      </ToastProvider>
    </ErrorBoundary>
  </ThemeProvider>,
)

if (import.meta.env.PROD && import.meta.env.MODE !== 'demo' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing
          worker?.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              window.dispatchEvent(new CustomEvent('contras:sw-update-ready'))
            }
          })
        })
      })
      .catch((error) => logUnexpectedError('Error al registrar Service Worker', error))
  })
}
