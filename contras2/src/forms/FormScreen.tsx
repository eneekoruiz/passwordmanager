import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CloseIcon } from '../ui/icons'
import { Confirm } from '../ui/Sheet'

interface FormScreenProps {
  title: string
  action: string
  isDirty: boolean
  isBusy: boolean
  onSave: () => void
  onClose: () => void
  /** Cómo va quedando. */
  preview: ReactNode
  children: ReactNode
}

/** Un formulario a pantalla completa, con lo que se está haciendo siempre a la vista. */
export function FormScreen({ title, action, isDirty, isBusy, onSave, onClose, preview, children }: FormScreenProps) {
  const [isLeaving, setIsLeaving] = useState(false)
  const ref = useRef<HTMLFormElement>(null)
  const leave = () => (isDirty && !isBusy ? setIsLeaving(true) : onClose())
  const latest = useRef(leave)
  latest.current = leave

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const all = document.querySelectorAll('[aria-modal="true"]')
      if (event.key === 'Escape' && all[all.length - 1] === ref.current) latest.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Cerrar la pestaña con cambios sin guardar también avisa.
  useEffect(() => {
    if (!isDirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [isDirty])

  return (
    <motion.form
      ref={ref}
      className="c2-form"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        // React sube el envío de las hojas que se abren desde aquí.
        if (event.target === ref.current) onSave()
      }}
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', stiffness: 310, damping: 36 }}
    >
      <header className="c2-form-bar">
        <button type="button" className="c2-round is-small" onClick={leave} aria-label="Cancelar">
          <CloseIcon />
        </button>
        <h2>{title}</h2>
        <button type="submit" className="c2-pill is-strong" disabled={isBusy}>
          {isBusy ? 'Guardando…' : action}
        </button>
      </header>
      <div className="c2-form-scroll">
        <div className="c2-form-grid">
          <div className="c2-form-preview" aria-hidden="true" inert>
            <div className="c2-object">
              <div className="c2-side">{preview}</div>
            </div>
          </div>
          <div className="c2-form-fields">{children}</div>
        </div>
      </div>
      <AnimatePresence>
        {isLeaving && (
          <Confirm title="¿Salir sin guardar?" text="Se pierde lo que has cambiado." action="Salir sin guardar" cancel="Seguir editando" isDanger onConfirm={onClose} onCancel={() => setIsLeaving(false)} />
        )}
      </AnimatePresence>
    </motion.form>
  )
}
