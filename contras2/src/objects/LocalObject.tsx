import { useMemo, type ReactNode } from 'react'
import { encode } from 'uqr'
import type { LocalVaultItem } from '../../../src/types'
import { markOf, skinFrom, skinOf } from '../core/brands'
import { DOCUMENT_NAMES, cardNetwork, dayText, deadlineOf, deadlineText, groupDigits, kindOf, lastDigits, localName, moneyText, parseDay, wifiCode } from '../../../src/core/local'
import { scanOf } from '../../../src/core/versions'
import { seedOf } from '../core/engraving'
import { ApiIcon, ClipIcon, WifiIcon } from '../ui/icons'
import { BrandMark } from './BrandMark'
import { Engraved, Glint } from './Engraved'
import { ScanFace } from './ScanFace'
import { Secret } from './Secret'

type Of<T extends LocalVaultItem['type']> = Extract<LocalVaultItem, { type: T }>
interface FaceProps<T extends LocalVaultItem['type']> {
  item: Of<T>
  /** Abierta y delante: se ve entera y le da la luz. */
  isLit: boolean
}
export type OnCopy = (label: string, value: string) => void

const pick = <T,>(options: readonly T[], text: string): T => options[seedOf(text) % options.length]
const colors = (from: string, to: string, ink: string) => ({ '--from': from, '--to': to, color: ink }) as React.CSSProperties

function Head({ mark, name, note }: { mark?: ReactNode; name: string; note?: ReactNode }) {
  return (
    <div className="c2-head">
      {mark}
      <span className="c2-name">{name}</span>
      {note && <span className="c2-key">{note}</span>}
    </div>
  )
}

// ---- Wi-Fi: la tarjeta-llave de la red ---------------------------------------------------------

const NETWORKS = [
  ['#1c5fd6', '#0c2f86', '#a9cdff'],
  ['#0d7f77', '#07413f', '#93f0dd'],
  ['#5b3fc4', '#2b1b70', '#cfc0ff'],
  ['#b2442b', '#5f1c10', '#ffc4ae'],
  ['#22618a', '#0d2c47', '#a6dcff'],
] as const

function useNetwork(item: Of<'WIFI'>) {
  const [from, to, line] = pick(NETWORKS, item.ssid || item.id)
  return { line, style: colors(from, to, '#ffffff'), seed: item.ssid || item.id }
}

function WifiFront({ item, isLit }: FaceProps<'WIFI'>) {
  const { line, style, seed } = useNetwork(item)
  const open = item.securityType === 'OPEN' || !item.password
  return (
    <div className="c2-face is-plastic" style={style}>
      <Engraved seed={seed} motif="waves" ink={line} />
      {isLit && <Glint seed={seed} motif="waves" />}
      <span className="c2-sheen" aria-hidden="true" />
      <Head mark={<span className="c2-brand"><WifiIcon /></span>} name={localName(item)} note="Wi-Fi" />
      <div className="c2-foot">
        <span className="c2-holder">{item.title && item.title !== item.ssid ? item.title : open ? 'Red abierta' : ''}</span>
      </div>
    </div>
  )
}

function WifiBack({ item, onCopy }: { item: Of<'WIFI'>; onCopy: OnCopy }) {
  const { line, style, seed } = useNetwork(item)
  const qr = useMemo(() => {
    const { data, size } = encode(wifiCode(item), { border: 0 })
    return { size, path: data.map((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('') }
  }, [item])
  return (
    <div className="c2-face is-plastic" style={style}>
      <Engraved seed={seed} motif="waves" ink={line} />
      <div className="c2-share">
        <svg className="c2-qr" viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} role="img" aria-label={`Código QR para conectarse a ${item.ssid}`}>
          <rect x="-2" y="-2" width={qr.size + 4} height={qr.size + 4} rx="2" fill="#fff" />
          <path d={qr.path} fill="#000" shapeRendering="crispEdges" />
        </svg>
        <div>
          <p>Apunta con la cámara de otro móvil y se conecta solo.</p>
          {item.password && (
            <button type="button" className="c2-panel" onClick={() => onCopy('Contraseña', item.password!)} aria-label="Copiar contraseña">
              <Secret value={item.password} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ---- Tarjeta del banco: metal, chip y número en relieve ------------------------------------------

const METALS = [
  ['#e3e5e8', '#9da3ab', '#5b636d'],
  ['#4a4d52', '#17181a', '#b9c0c9'],
  ['#ecd9c0', '#b58f68', '#7a5531'],
] as const

function useMetal(item: Of<'FINANCE'>) {
  const title = item.title || 'Tarjeta'
  return useMemo(() => {
    const known = isBank(title)
    const skin = known ? skinOf(title) : skinFrom(pick(METALS, item.id))
    return { known, line: skin.line, style: colors(skin.from, skin.to, skin.ink) }
  }, [title, item.id])
}

/** Si el nombre de la tarjeta empieza por el de un banco conocido, lleva sus colores. */
function isBank(title: string): boolean {
  return Boolean(markOf(title)) || /^(bbva|santander|caixabank|ing|mediolanum|movistar)\b/i.test(title)
}

function FinanceFront({ item, isLit }: FaceProps<'FINANCE'>) {
  const { known, line, style } = useMetal(item)
  const network = cardNetwork(item.cardNumber)
  const mark = network && markOf(network)
  const deadline = deadlineOf(item)
  return (
    <div className={`c2-face ${known ? 'is-plastic' : 'is-metal'}`} style={style}>
      <Engraved seed={item.id} ink={line} />
      {isLit && <Glint seed={item.id} />}
      <span className="c2-sheen" aria-hidden="true" />
      <Head mark={known && markOf(item.title) ? <BrandMark name={item.title} /> : undefined} name={localName(item)} note={lastDigits(item.cardNumber) && `•• ${lastDigits(item.cardNumber)}`} />
      <Chip />
      <div className="c2-foot">
        <span className="c2-number">{lastDigits(item.cardNumber) ? `••••  ••••  ••••  ${lastDigits(item.cardNumber)}` : 'Sin número guardado'}</span>
        {mark && (
          <svg className="c2-network" viewBox="0 0 24 24" fill="currentColor" role="img" aria-label={network}>
            <path d={mark.path} />
          </svg>
        )}
      </div>
      {deadline?.state === 'past' && <Stamp>Caducada</Stamp>}
    </div>
  )
}

function FinanceBack({ item, onCopy }: { item: Of<'FINANCE'>; onCopy: OnCopy }) {
  const { known, line, style } = useMetal(item)
  const cells = [
    { label: 'Caduca', value: item.expiry },
    { label: 'CVV', value: item.cvv },
    { label: 'PIN', value: item.pin },
  ].filter((cell): cell is { label: string; value: string } => Boolean(cell.value))
  return (
    <div className={`c2-face ${known ? 'is-plastic' : 'is-metal'}`} style={style}>
      <Engraved seed={item.id} ink={line} />
      <span className="c2-stripe" aria-hidden="true" />
      {item.cardNumber && (
        <button type="button" className="c2-number is-full" onClick={() => onCopy('Número', item.cardNumber.replace(/\D/g, ''))} aria-label="Copiar número de tarjeta">
          {groupDigits(item.cardNumber).map((group, index) => (
            <span key={index}>{group}</span>
          ))}
        </button>
      )}
      <div className="c2-cells">
        {cells.map(({ label, value }) => (
          <button key={label} type="button" onClick={() => onCopy(label, value)} aria-label={`Copiar ${label}`}>
            <span>{label}</span>
            <strong>{value}</strong>
          </button>
        ))}
      </div>
      <span className="c2-hologram" aria-hidden="true" />
    </div>
  )
}

function Chip() {
  return (
    <svg className="c2-chip" viewBox="0 0 46 34" aria-hidden="true">
      <defs>
        <linearGradient id="c2-chip" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3e3b0" />
          <stop offset=".45" stopColor="#c9a65c" />
          <stop offset=".7" stopColor="#efdca2" />
          <stop offset="1" stopColor="#a98543" />
        </linearGradient>
      </defs>
      <rect x=".5" y=".5" width="45" height="33" rx="6" fill="url(#c2-chip)" stroke="rgba(0,0,0,.3)" />
      <path d="M16 .5v9.5a7 7 0 0 0 0 14v9.5M30 .5v9.5a7 7 0 0 1 0 14v9.5M.5 11.3h12.2M.5 22.7h12.2M33.3 11.3h12.2M33.3 22.7h12.2M16 10h14M16 24h14" fill="none" stroke="rgba(70,45,5,.55)" strokeWidth=".9" />
    </svg>
  )
}

// ---- Documento: impresión en arcoíris y el óvalo de la foto ----------------------------------------

const PAPERS = {
  DNI: { style: colors('#eef6f1', '#cfe3ee', '#12242c'), ink: ['#2c8f7b', '#b0577f', '#3d79c2'] },
  DRIVING_LICENSE: { style: colors('#fbeef1', '#ecd3e4', '#2e1522'), ink: ['#c2527e', '#8a5bb5', '#c2527e'] },
  PASSPORT: { style: colors('#5a1626', '#28070f', '#f0d3a0'), ink: ['#d8a95c', '#f3dba4', '#b5823c'] },
  CUSTOM: { style: colors('#f2f1ec', '#dcdfdc', '#1d2321'), ink: ['#5e7f6d', '#97804f', '#56779a'] },
}

function DocumentFront({ item, isLit }: FaceProps<'DOCUMENT'>) {
  const template = item.documentTemplate ?? 'CUSTOM'
  const { style, ink } = PAPERS[template]
  const deadline = deadlineOf(item)
  const kind = template === 'CUSTOM' ? '' : DOCUMENT_NAMES[template]
  return (
    <div className="c2-face is-document" style={style}>
      <Engraved seed={item.id} motif="document" ink={ink} fade={false} />
      {isLit && <Glint seed={item.id} motif="document" fade={false} />}
      <span className="c2-sheen" aria-hidden="true" />
      <Head name={localName(item)} note={deadline ? (deadline.state === 'soon' ? deadlineText(item, deadline) : dayText(deadline.date)) : undefined} />
      <svg className="c2-portrait" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="12" cy="9" r="4.2" />
        <path d="M3.5 23a8.5 8.5 0 0 1 17 0Z" />
      </svg>
      <dl className="c2-lines">
        {kind && kind.toLowerCase() !== localName(item).toLowerCase() && (
          <div>
            <dt>Tipo</dt>
            <dd>{kind}</dd>
          </div>
        )}
        {deadline && (
          <div>
            <dt>Válido hasta</dt>
            <dd>{dayText(deadline.date)}</dd>
          </div>
        )}
      </dl>
      {deadline?.state === 'past' && <Stamp>Caducado</Stamp>}
    </div>
  )
}

// ---- Nota: un bloc de papel ----------------------------------------------------------------------

function NoteFront({ item, isLit }: FaceProps<'SECURE_NOTE'>) {
  return (
    <div className="c2-face is-note">
      <Head name={localName(item)} note={dayText(new Date(item.updatedAt))} />
      {isLit && <p className="c2-excerpt">{item.sensitive ? '' : plainText(item.markdown, localName(item))}</p>}
    </div>
  )
}

/** El texto sin las marcas de formato ni la primera línea, si ya es el título. */
export function plainText(markdown: string, title = ''): string {
  const lines = markdown.split('\n').map((line) => line.replace(/^\s*(#{1,6}|[-*]( \[[ x]\])?|>)\s+/i, '').replace(/[*_`]{1,3}/g, ''))
  if (lines[0]?.trim().slice(0, 40) === title) lines.shift()
  return lines.join('\n').trim()
}

// ---- Ticket: papel térmico cortado a dientes --------------------------------------------------------

function InvoiceFront({ item, isLit }: FaceProps<'INVOICE'>) {
  const deadline = deadlineOf(item)
  const bought = parseDay(item.purchaseDate)
  const used = deadline && bought ? Math.min(1, Math.max(0, (Date.now() - bought.getTime()) / Math.max(1, deadline.date.getTime() - bought.getTime()))) : null
  const total = moneyText(item.amount, item.currency)
  return (
    <div className="c2-face is-receipt">
      <Head name={localName(item)} note={isLit ? undefined : total} />
      <dl className="c2-tally">
        {item.vendor && item.vendor !== localName(item) && (
          <div>
            <dt>Tienda</dt>
            <dd>{item.vendor}</dd>
          </div>
        )}
        {bought && (
          <div>
            <dt>Fecha</dt>
            <dd>{dayText(bought)}</dd>
          </div>
        )}
        {isLit && total && (
          <div className="is-total">
            <dt>Total</dt>
            <dd>{total}</dd>
          </div>
        )}
      </dl>
      {deadline && (
        <p className="c2-warranty">
          {used !== null && deadline.state !== 'past' && <span style={{ transform: `scaleX(${1 - used})` }} />}
          {deadlineText(item, deadline)}
        </p>
      )}
    </div>
  )
}

// ---- Trámite: carpeta con pestaña -------------------------------------------------------------------

function PaperworkFront({ item }: FaceProps<'PAPERWORK'>) {
  const files = item.attachments?.length ?? 0
  return (
    <div className="c2-face is-folder">
      <span className="c2-sheets" aria-hidden="true" />
      <span className="c2-tab">{item.period || 'Trámite'}</span>
      <div className="c2-cover-card">
        <Head name={localName(item)} note={files > 0 ? <><ClipIcon />{files}</> : undefined} />
      </div>
    </div>
  )
}

// ---- Licencia: certificado con lámina holográfica --------------------------------------------------

const LICENSE_STYLE = colors('#23262c', '#0b0c0f', '#ffffff')

function LicenseFront({ item, isLit }: FaceProps<'SOFTWARE_LICENSE'>) {
  return (
    <div className="c2-face is-license" style={LICENSE_STYLE}>
      <Engraved seed={item.id} motif="seal" ink="#8f98a8" />
      {isLit && <Glint seed={item.id} motif="seal" />}
      <span className="c2-foil" aria-hidden="true" />
      <span className="c2-sheen" aria-hidden="true" />
      <Head mark={markOf(item.softwareName) ? <BrandMark name={item.softwareName} /> : undefined} name={localName(item)} note="Licencia" />
      <div className="c2-foot">
        <span className="c2-holder">{item.title !== item.softwareName ? item.title : ''}</span>
      </div>
    </div>
  )
}

function LicenseBack({ item, onCopy }: { item: Of<'SOFTWARE_LICENSE'>; onCopy: OnCopy }) {
  return (
    <div className="c2-face is-license" style={LICENSE_STYLE}>
      <Engraved seed={item.id} motif="seal" ink="#8f98a8" />
      <span className="c2-foil" aria-hidden="true" />
      <div className="c2-signature is-centered">
        <button type="button" className="c2-panel" onClick={() => onCopy('Clave', item.licenseKey)} aria-label="Copiar clave de la licencia">
          <Secret value={item.licenseKey} />
        </button>
      </div>
    </div>
  )
}

// ---- Clave de API: una tarjeta de memoria, con su esquina cortada y sus contactos ---------------------

function useApi(item: Of<'SOFTWARE_LICENSE'>) {
  return useMemo(() => {
    const { from, to, ink, line } = skinOf(item.softwareName || 'API')
    return { line, style: colors(from, to, ink) }
  }, [item.softwareName])
}

function ApiFront({ item, isLit }: FaceProps<'SOFTWARE_LICENSE'>) {
  const { line, style } = useApi(item)
  const tail = item.licenseKey.slice(-4)
  return (
    <div className="c2-face is-plastic is-chipcard" style={style}>
      <Engraved seed={item.id} motif="waves" ink={line} />
      {isLit && <Glint seed={item.id} motif="waves" />}
      <span className="c2-sheen" aria-hidden="true" />
      <Head mark={item.softwareName ? <BrandMark name={item.softwareName} /> : <span className="c2-brand"><ApiIcon /></span>} name={localName(item)} note="API" />
      <div className="c2-foot">
        <span className="c2-holder">{item.title !== item.softwareName ? item.title : ''}</span>
        {tail && <span className="c2-tail">•••• {tail}</span>}
      </div>
      <span className="c2-contacts" aria-hidden="true" />
    </div>
  )
}

function ApiBack({ item, onCopy }: { item: Of<'SOFTWARE_LICENSE'>; onCopy: OnCopy }) {
  const { line, style } = useApi(item)
  return (
    <div className="c2-face is-plastic is-chipcard" style={style}>
      <Engraved seed={item.id} motif="waves" ink={line} />
      <div className="c2-signature is-centered">
        <button type="button" className="c2-panel" onClick={() => onCopy('Clave', item.licenseKey)} aria-label="Copiar la clave">
          <Secret value={item.licenseKey} />
        </button>
      </div>
      <span className="c2-contacts" aria-hidden="true" />
    </div>
  )
}

function Stamp({ children }: { children: string }) {
  return <span className="c2-stamp">{children}</span>
}

// ---- Cada tipo, con lo suyo ----------------------------------------------------------------------

export function LocalFront({ item, isLit }: { item: LocalVaultItem; isLit: boolean }) {
  const { front } = scanOf(item.attachments)
  if (!front) return <Drawn item={item} isLit={isLit} />
  return (
    <ScanFace file={front} name={localName(item)} note={scanNote(item)} isLit={isLit}>
      <Drawn item={item} isLit={isLit} />
    </ScanFace>
  )
}

function scanNote(item: LocalVaultItem): string | undefined {
  if (item.type === 'FINANCE') return lastDigits(item.cardNumber) && `•• ${lastDigits(item.cardNumber)}`
  const deadline = deadlineOf(item)
  return deadline ? (deadline.state === 'past' ? 'Caducado' : deadline.state === 'soon' ? deadlineText(item, deadline) : dayText(deadline.date)) : undefined
}

function Drawn({ item, isLit }: { item: LocalVaultItem; isLit: boolean }) {
  switch (item.type) {
    case 'WIFI':
      return <WifiFront item={item} isLit={isLit} />
    case 'FINANCE':
      return <FinanceFront item={item} isLit={isLit} />
    case 'DOCUMENT':
      return <DocumentFront item={item} isLit={isLit} />
    case 'SECURE_NOTE':
      return <NoteFront item={item} isLit={isLit} />
    case 'INVOICE':
      return <InvoiceFront item={item} isLit={isLit} />
    case 'PAPERWORK':
      return <PaperworkFront item={item} isLit={isLit} />
    case 'SOFTWARE_LICENSE':
      return kindOf(item) === 'API_KEY' ? <ApiFront item={item} isLit={isLit} /> : <LicenseFront item={item} isLit={isLit} />
  }
}

export function LocalBack({ item, onCopy }: { item: LocalVaultItem; onCopy: OnCopy }) {
  if (item.type === 'WIFI') return <WifiBack item={item} onCopy={onCopy} />
  if (item.type === 'FINANCE') return <FinanceBack item={item} onCopy={onCopy} />
  if (item.type === 'SOFTWARE_LICENSE') return kindOf(item) === 'API_KEY' ? <ApiBack item={item} onCopy={onCopy} /> : <LicenseBack item={item} onCopy={onCopy} />
  const { back } = scanOf(item.attachments)
  return back ? (
    <ScanFace file={back} name={localName(item)} isLit>
      <Drawn item={item} isLit={false} />
    </ScanFace>
  ) : null
}
