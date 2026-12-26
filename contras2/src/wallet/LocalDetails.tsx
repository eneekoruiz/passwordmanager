import { useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import type { FileAttachment, LocalVaultItem } from '../../../src/types'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { formatRelativeTime } from '../../../src/utils/time'
import { DOCUMENT_NAMES, KINDS, cardNetwork, dayText, deadlineOf, deadlineText, kindOf, lastDigits, localName, moneyText, needsAttention, parseDay } from '../../../src/core/local'
import { isRenewable, otherFiles, picturesOf, scanOf } from '../../../src/core/versions'
import { SideScanner } from '../scan/SideScanner'
import { CopyIcon, DeviceIcon, EditIcon, ExpandIcon, FolderIcon, HistoryIcon, ScanIcon, TurnIcon } from '../ui/icons'
import { FileRows } from './Files'
import { ShowCard } from './ShowCard'
import { Versions } from './Versions'
import { Markdown } from './Markdown'
import { CopyRow, RevealButton, RoundButton, Row, Rows, Warning, type Copy } from './rows'

interface LocalDetailsProps {
  item: LocalVaultItem
  folderName: string | null
  isRevealed: boolean
  seconds: number
  onToggle: () => void
  onCopy: Copy
  /** Copia un secreto: pide permiso antes. */
  onCopySecret: (label: string, value: string) => void
  onEdit: () => void
  /** Escanear la nueva, o una antigua para el historial. */
  onScan: (as: 'renew' | 'past') => void
}

const SECURITY = { WPA2: 'WPA2', WPA3: 'WPA3', WEP: 'WEP', OPEN: 'Abierta, sin contraseña', OTHER: 'Otra' }

export function LocalDetails({ item, folderName, isRevealed, seconds, onToggle, onCopy, onCopySecret, onEdit, onScan }: LocalDetailsProps) {
  const { authorizeSensitiveAction, saveLocalItem } = useVault()
  const { showToast } = useToast()
  const [isShowing, setIsShowing] = useState(false)
  const [side, setSide] = useState<'front' | 'back' | null>(null)
  const isCard = item.type === 'DOCUMENT' || item.type === 'FINANCE'
  const scan = scanOf(item.attachments)
  const custom = item.customFields ?? []
  const deadline = deadlineOf(item)
  const locked = custom.find((field) => field.protected && field.value.trim())
  const secret = mainSecret(item) ?? (locked ? { label: locked.key || 'Dato', value: locked.value, reveal: 'Ver datos' } : null)
  const pictures = picturesOf(item.attachments)
  const files = otherFiles(item.attachments)

  const show = async () => {
    // Con los números tapados, antes de enseñarla hay que confirmar que eres tú.
    if (pictures.some((file) => file.isMasked) && !(await authorizeSensitiveAction('Enseñar la tarjeta').catch(() => false))) return
    setIsShowing(true)
  }
  const keep = async (file: FileAttachment) => {
    setSide(null)
    try {
      await saveLocalItem({ ...item, attachments: [...(item.attachments ?? []), file] } as LocalVaultItem)
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo guardar la imagen.'), 'error')
    }
  }
  const expand = (
    <RoundButton label="Enseñar la imagen" onClick={() => void show()}>
      <ExpandIcon />
    </RoundButton>
  )

  return (
    <>
      <div className="c2-actions">
        {secret ? (
          <>
            <RevealButton label={secret.reveal} isRevealed={isRevealed} seconds={seconds} onToggle={onToggle} />
            <RoundButton label={`Copiar ${secret.label.toLowerCase()}`} onClick={() => onCopySecret(secret.label, secret.value)} isDisabled={!secret.value}>
              <CopyIcon />
            </RoundButton>
            {pictures.length > 0 && expand}
          </>
        ) : pictures.length > 0 ? (
          <button type="button" className="c2-main" onClick={() => void show()}>
            <ExpandIcon />
            Enseñar
          </button>
        ) : (
          <button type="button" className="c2-main" onClick={item.type === 'DOCUMENT' ? () => setSide('front') : onEdit}>
            {item.type === 'DOCUMENT' ? <ScanIcon /> : <EditIcon />}
            {item.type === 'DOCUMENT' ? 'Escanear' : 'Editar'}
          </button>
        )}
        {!secret && scan.back && (
          <RoundButton label="Darle la vuelta" onClick={onToggle}>
            <TurnIcon />
          </RoundButton>
        )}
        {item.type === 'DOCUMENT' && (
          <button type="button" className="c2-plain is-lined" onClick={() => onScan('renew')}>
            <HistoryIcon />
            Renovar
          </button>
        )}
        {item.type === 'SECURE_NOTE' && (
          <RoundButton label="Copiar la nota" onClick={() => onCopySecret('Nota', item.markdown)} isDisabled={!item.markdown}>
            <CopyIcon />
          </RoundButton>
        )}
      </div>

      {isCard && (scan.front ? !scan.back : item.type === 'FINANCE') && (
        <button type="button" className="c2-quiet is-start" onClick={() => setSide(scan.front ? 'back' : 'front')}>
          <ScanIcon />
          {scan.front ? 'Escanear por detrás' : 'Ponerle su foto'}
        </button>
      )}

      {needsAttention(item) && deadline && (
        <Warning
          actions={[
            isRenewable(item) ? { label: 'Ya tengo el nuevo', onSelect: () => onScan('renew') } : { label: 'Cambiar la fecha', onSelect: onEdit },
          ]}
        >
          {deadlineText(item, deadline)}.
        </Warning>
      )}

      {item.type === 'SECURE_NOTE' && item.markdown.trim() && (
        <div className="c2-paper">
          <Markdown text={item.markdown} />
        </div>
      )}

      <Rows>
        <Fields item={item} onCopy={onCopy} />
        {custom.map((field) => (
          <CopyRow key={field.id} label={field.key || 'Dato'} value={field.value} onCopy={onCopy} isCode={field.protected} isMasked={field.protected && !isRevealed} />
        ))}
      </Rows>

      {isRenewable(item) && item.type !== 'PAPERWORK' && <Versions item={item} onAdd={() => onScan('past')} />}
      {item.type === 'PAPERWORK' && (item.pastVersions?.length ?? 0) > 0 && <Versions item={item} onAdd={() => onScan('past')} />}

      {files.length > 0 && (
        <Rows title="Archivos">
          <FileRows files={files} />
        </Rows>
      )}

      {(folderName || item.isLocalOnly) && (
        <p className="c2-places">
          {folderName && (
            <span>
              <FolderIcon />
              {folderName}
            </span>
          )}
          {item.isLocalOnly && (
            <span>
              <DeviceIcon />
              Solo en este dispositivo
            </span>
          )}
        </p>
      )}
      <p className="c2-small">
        Guardado el {dayText(new Date(item.createdAt))}
        {item.lastAccessedAt && `, abierto ${formatRelativeTime(item.lastAccessedAt)}`}.
      </p>
      {side && <SideScanner role={side} name={localName(item)} isMasked={item.type === 'FINANCE'} onClose={() => setSide(null)} onDone={(file) => void keep(file)} />}
      <AnimatePresence>{isShowing && <ShowCard name={localName(item)} pictures={pictures} note={validity(item)} onClose={() => setIsShowing(false)} />}</AnimatePresence>
    </>
  )
}

function validity(item: LocalVaultItem): string | undefined {
  const until = item.type === 'DOCUMENT' && item.hasExpiry ? parseDay(item.expiryDate) : item.type === 'FINANCE' ? parseDay(item.expiry) : null
  return until ? `Válido hasta el ${dayText(until)}` : undefined
}

/** Lo que se destapa al dar la vuelta. */
function mainSecret(item: LocalVaultItem): { label: string; value: string; reveal: string } | null {
  if (item.type === 'WIFI') return item.ssid ? { label: 'Contraseña', value: item.password ?? '', reveal: 'Ver clave y QR' } : null
  if (item.type === 'FINANCE') return item.cardNumber || item.pin || item.cvv ? { label: 'Número', value: item.cardNumber.replace(/\D/g, ''), reveal: 'Ver datos' } : null
  if (item.type === 'SOFTWARE_LICENSE') return item.licenseKey ? { label: 'Clave', value: item.licenseKey, reveal: 'Ver clave' } : null
  return null
}

function Fields({ item, onCopy }: { item: LocalVaultItem; onCopy: Copy }) {
  switch (item.type) {
    case 'WIFI':
      return (
        <>
          <CopyRow label="Red" value={item.ssid} onCopy={onCopy} />
          <Row label="Seguridad">{SECURITY[item.securityType] ?? item.securityType}</Row>
        </>
      )
    case 'FINANCE': {
      const network = cardNetwork(item.cardNumber)
      return (
        <>
          {item.cardNumber && <Row label="Número">Acaba en {lastDigits(item.cardNumber)}</Row>}
          {network && <Row label="Red">{network}</Row>}
          {item.expiry && <Row label="Caduca">{item.expiry}</Row>}
        </>
      )
    }
    case 'SOFTWARE_LICENSE':
      return (
        <>
          <CopyRow label={kindOf(item) === 'API_KEY' ? 'Servicio' : KINDS.SOFTWARE_LICENSE.one} value={item.softwareName} onCopy={onCopy} />
          {item.title !== item.softwareName && <Row label="Para qué es">{item.title}</Row>}
        </>
      )
    case 'DOCUMENT':
      return (
        <>
          <Row label="Tipo">{DOCUMENT_NAMES[item.documentTemplate ?? 'CUSTOM']}</Row>
          {parseDay(item.validFrom) && <Row label="Expedido el">{dayText(parseDay(item.validFrom)!)}</Row>}
          {item.hasExpiry && parseDay(item.expiryDate) && <Row label="Válido hasta">{dayText(parseDay(item.expiryDate)!)}</Row>}
        </>
      )
    case 'PAPERWORK':
      return <CopyRow label="Periodo" value={item.period} onCopy={onCopy} />
    case 'INVOICE':
      return (
        <>
          <CopyRow label="Tienda" value={item.vendor} onCopy={onCopy} />
          <CopyRow label="Importe" value={moneyText(item.amount, item.currency)} onCopy={onCopy} />
          {parseDay(item.purchaseDate) && <Row label="Comprado el">{dayText(parseDay(item.purchaseDate)!)}</Row>}
          {parseDay(item.warrantyExpiry) && <Row label="Garantía hasta">{dayText(parseDay(item.warrantyExpiry)!)}</Row>}
        </>
      )
    case 'SECURE_NOTE':
      return null
  }
}
