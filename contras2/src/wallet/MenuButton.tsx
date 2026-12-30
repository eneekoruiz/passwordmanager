import { useVault } from '../../../src/context/VaultContext'
import type { CloudState } from '../hooks/useCloudSync'
import { PersonIcon } from '../ui/icons'

const SAID: Record<CloudState, string> = { fine: 'Todo al día', pending: 'Hay cambios sin subir', busy: 'Sincronizando', wrong: 'No se pudo sincronizar' }

/** La cuenta y los ajustes. El aro cuenta cómo va la sincronización. */
export function MenuButton({ state, status, onOpen }: { state: CloudState; /** Lo que pasa, si pasa algo. */ status?: string; onOpen: () => void }) {
  const { cloudUserEmail } = useVault()
  const initial = cloudUserEmail?.trim().charAt(0).toUpperCase()
  return (
    <button type="button" className={`c2-me is-${state}`} onClick={onOpen} aria-label={`Tu cartera y ajustes. ${status || SAID[state]}`}>
      {initial || <PersonIcon />}
    </button>
  )
}
