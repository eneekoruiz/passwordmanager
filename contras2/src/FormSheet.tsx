import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { AccountForm } from '../../src/components/AccountForm'
import { ConfirmModal } from '../../src/components/ui/ConfirmModal'
import { useVault } from '../../src/context/VaultContext'
import type { Platform } from '../../src/types'

export interface FormTarget {
  mode: 'create' | 'edit'
  identityId: string
  identityEmail: string
  platform: Platform
}

/** El formulario completo de la v1 a pantalla completa. */
export default function FormSheet({ target, onClose }: { target: FormTarget; onClose: () => void }) {
  const vault = useVault()
  const { identities, updatePlatform, deletePlatform } = vault
  const latest = useRef(vault)
  latest.current = vault
  const { mode, identityId, platform } = target
  const isDirty = useRef(false)
  const [discard, setDiscard] = useState<(() => void) | null>(null)

  /** El correo de destino puede haberse creado en este mismo guardado: se espera a tenerlo. */
  const addTo = async (targetId: string, next: Platform) => {
    for (let tries = 0; tries < 40 && !latest.current.identities.some((item) => item.id === targetId); tries += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 25))
    }
    await latest.current.addPlatform(targetId, next)
  }

  // El formulario se abre en modo lectura y pasa a edición con su atajo «e».
  // Aquí la lectura ya es la propia tarjeta, así que se entra editando.
  useEffect(() => {
    if (mode === 'edit') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e' }))
  }, [mode])

  // Con un correo recién creado se espera a que exista: si no, el formulario elegiría otro.
  if (mode === 'create' && !identities.some((identity) => identity.id === identityId)) return null

  return (
    <motion.div
      className="c2-sheet"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'create' ? 'Añadir cuenta' : `Editar ${platform.name}`}
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', stiffness: 320, damping: 36 }}
      onClickCapture={(event) => {
        // «Volver» sin cambios lleva de vuelta a la tarjeta, no a la ficha de lectura.
        const isBack = event.target instanceof Element && event.target.closest('[aria-label="Volver"]')
        if (isBack && !isDirty.current) {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <AccountForm
        mode={mode}
        identityEmail={target.identityEmail}
        initialAccount={platform}
        onSave={async (next, targetIdentityId) => {
          if (mode === 'create') {
            await addTo(targetIdentityId || identityId, next)
          } else if (targetIdentityId && targetIdentityId !== identityId) {
            // Primero se guarda en el correo nuevo: si algo falla, la cuenta no se pierde.
            await addTo(targetIdentityId, next)
            await latest.current.deletePlatform(identityId, platform.id)
          } else {
            await updatePlatform(identityId, platform.id, next)
          }
          onClose()
        }}
        onCancel={onClose}
        onDelete={
          mode === 'edit'
            ? async () => {
                await deletePlatform(identityId, platform.id)
                onClose()
              }
            : undefined
        }
        onUnsavedStateChange={(dirty) => {
          isDirty.current = dirty
        }}
        onRequestNavigation={(leave) =>
          setDiscard(() => () => {
            leave()
            onClose()
          })
        }
      />
      <ConfirmModal
        isOpen={Boolean(discard)}
        type="warning"
        title="Tienes cambios sin guardar"
        message="Si sales ahora, se pierden los cambios de esta cuenta."
        confirmLabel="Descartar"
        cancelLabel="Seguir editando"
        onConfirm={() => discard?.()}
        onCancel={() => setDiscard(null)}
      />
    </motion.div>
  )
}
