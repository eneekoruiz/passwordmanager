import { useEffect, useState } from 'react'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { Sheet } from '../ui/Sheet'
import { isOver, linkText, revokeLink, watchLinks, type SentLink } from '../../../src/core/share'

/** Los enlaces que se han mandado, para ver si se han abierto y anularlos. */
export default function LinksSheet({ onClose }: { onClose: () => void }) {
  const { showToast } = useToast()
  const [links, setLinks] = useState<SentLink[] | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  useEffect(
    () =>
      watchLinks(setLinks, () => {
        setLinks([])
        showToast('No se pudieron cargar los enlaces. Comprueba la conexión.', 'error')
      }),
    [showToast],
  )

  const revoke = async (link: SentLink) => {
    setBusyId(link.id)
    try {
      await revokeLink(link.id)
      showToast(isOver(link) ? 'Quitado de la lista.' : 'Anulado: ese enlace ya no abre nada.', 'success')
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo anular.'), 'error')
    }
    setBusyId(null)
  }

  return (
    <Sheet title="Enlaces que has mandado" onClose={onClose}>
      {!links && <p className="c2-text">Cargando…</p>}
      {links?.length === 0 && <p className="c2-text">Ninguno todavía. Para compartir una cuenta, ábrela y toca el botón de compartir.</p>}
      {links && links.length > 0 && (
        <div className="c2-group">
          {links.map((link) => (
            <div key={link.id} className={`c2-line${isOver(link) ? ' is-over' : ''}`}>
              <span>
                {link.platformName}
                <small>{linkText(link)}</small>
              </span>
              <button type="button" className="c2-pill" disabled={busyId !== null} onClick={() => void revoke(link)}>
                {busyId === link.id ? '…' : isOver(link) ? 'Quitar' : 'Anular'}
              </button>
            </div>
          ))}
        </div>
      )}
      {links && links.length > 0 && <p className="c2-small">Anular un enlace no cambia la contraseña. Si alguien ya la vio y no debería, cámbiala también en la web.</p>}
    </Sheet>
  )
}
