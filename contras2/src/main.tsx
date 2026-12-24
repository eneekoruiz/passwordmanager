import { createRoot } from 'react-dom/client'
import '../../src/index.css'
import './wallet.css'
import { ErrorBoundary } from '../../src/components/ErrorBoundary'
import { ToastProvider } from '../../src/components/ui/ToastProvider'
import { ThemeProvider } from '../../src/context/ThemeContext'
import { logUnexpectedError } from '../../src/utils/errors'
import App from './App'

// Tras un despliegue, una pestaña abierta puede pedir trozos que ya no existen: se recarga una vez.
window.addEventListener('vite:preloadError', (event) => {
  const key = 'contras2.reloaded'
  if (window.sessionStorage.getItem(key) === '1') return
  window.sessionStorage.setItem(key, '1')
  event.preventDefault()
  window.location.reload()
})

// Sin StrictMode a propósito: en desarrollo monta dos veces, y el formulario compartido vacía
// sus campos al desmontarse. Con StrictMode se editaría (y guardaría) una cuenta en blanco.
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
