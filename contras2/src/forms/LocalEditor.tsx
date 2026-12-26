import { useMemo, useRef, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import type { DocumentTemplateType, LocalVaultItem, WifiSecurityType } from '../../../src/types'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { LOCAL_ITEM_LABELS, normalizeLocalVaultItem } from '../../../src/utils/vaultItem'
import { DOCUMENT_NAMES, KINDS, folderList, kindOf, parseDay, type Kind } from '../../../src/core/local'
import { allFiles } from '../../../src/core/files/walk'
import { useDraftFiles } from '../../../src/core/files/useDraftFiles'
import { LocalFront } from '../objects/LocalObject'
import { Confirm } from '../ui/Sheet'
import { CustomFields } from './CustomFields'
import { AreaField, Chips, FormSection, SecretField, SelectField, TextField, Toggle } from './fields'
import { FilesField } from './FilesField'
import { FormScreen } from './FormScreen'

export interface LocalTarget {
  mode: 'create' | 'edit'
  item: LocalVaultItem
}

const DOCUMENTS = (Object.keys(DOCUMENT_NAMES) as DocumentTemplateType[]).map((value) => ({ value, label: DOCUMENT_NAMES[value] }))
const SECURITY: { value: WifiSecurityType; label: string }[] = [
  { value: 'WPA2', label: 'WPA2' },
  { value: 'WPA3', label: 'WPA3' },
  { value: 'WEP', label: 'WEP' },
  { value: 'OPEN', label: 'Abierta' },
]
const TITLES: Record<Kind, [create: string, edit: string]> = {
  API_KEY: ['Nueva clave de API', 'Editar clave de API'],
  SECURE_NOTE: ['Nueva nota', 'Editar nota'],
  WIFI: ['Nueva red Wi-Fi', 'Editar red Wi-Fi'],
  FINANCE: ['Nueva tarjeta', 'Editar tarjeta'],
  DOCUMENT: ['Nuevo documento', 'Editar documento'],
  INVOICE: ['Nuevo ticket', 'Editar ticket'],
  PAPERWORK: ['Nuevo trámite', 'Editar trámite'],
  SOFTWARE_LICENSE: ['Nueva licencia', 'Editar licencia'],
}

export default function LocalEditor({ target, onClose, onSaved }: { target: LocalTarget; onClose: () => void; onSaved: (item: LocalVaultItem) => void }) {
  const { localCategories, saveLocalItem, deleteLocalItem } = useVault()
  const { showToast } = useToast()
  const isNew = target.mode === 'create'
  const [item, setItem] = useState(target.item)
  const [isBusy, setIsBusy] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const draft = useDraftFiles()
  const kind = kindOf(item)
  const start = useRef(target.item)
  const [title, edit] = TITLES[kind]

  /** Cada tipo tiene sus campos: quien llama ya sabe cuál es. */
  const set = (changes: Partial<LocalVaultItem> | Record<string, unknown>) => setItem((prev) => ({ ...prev, ...changes }) as LocalVaultItem)

  const folders = useMemo(() => folderList(localCategories), [localCategories])
  const folderId = localCategories.some((folder) => folder.id === item.categoryId) ? (item.categoryId ?? '') : ''

  const save = async () => {
    const problem = missingFrom(item)
    if (problem) return showToast(problem, 'error')
    setIsBusy(true)
    try {
      const attachments = item.attachments && (await draft.settle(item.attachments, Boolean(item.isLocalOnly)))
      const ready = normalizeLocalVaultItem(attachments ? { ...item, attachments } : item)
      await saveLocalItem(ready)
      draft.saved()
      onSaved(ready)
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo guardar.'), 'error')
      setIsBusy(false)
    }
  }

  const remove = async () => {
    setIsBusy(true)
    try {
      await deleteLocalItem(item.id)
      draft.discard(allFiles(item))
      showToast('Borrado.', 'success')
      onClose()
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo borrar.'), 'error')
      setIsBusy(false)
    }
  }

  const nameField = (label: string, placeholder: string, isFirst = false) => (
    <TextField label={label} value={item.title} onChange={(value) => set({ title: value })} placeholder={placeholder} autoFocus={isNew && isFirst} />
  )

  const isCard = item.type === 'DOCUMENT' || item.type === 'FINANCE'
  // En una tarjeta, la foto es lo primero.
  const files = (
    <FormSection title={isCard ? undefined : 'Archivos'}>
      <FilesField
        files={item.attachments ?? []}
        onChange={(attachments) => set({ attachments })}
        draft={draft}
        card={isCard ? { name: item.title || KINDS[kind].one, isMasked: item.type === 'FINANCE' } : undefined}
      />
      {item.type === 'FINANCE' && item.attachments?.some((file) => file.isScan) && (
        <Toggle
          label="Tapar los números de la foto"
          note="En la cartera salen borrosos hasta que confirmas que eres tú."
          isOn={item.attachments.some((file) => file.isMasked)}
          onChange={(isMasked) => set({ attachments: item.attachments!.map((file) => (file.isScan ? { ...file, isMasked } : file)) })}
        />
      )}
    </FormSection>
  )

  return (
    <FormScreen
      title={isNew ? title : edit}
      action="Guardar"
      isDirty={item !== start.current}
      isBusy={isBusy}
      onSave={() => void save()}
      onClose={() => {
        draft.cancelled()
        onClose()
      }}
      preview={<LocalFront item={item} isLit={item.type === 'SECURE_NOTE' || item.type === 'INVOICE'} />}
    >
      {isCard && files}
      <FormSection>
        {item.type === 'SECURE_NOTE' && (
          <>
            {nameField('Título', 'La alarma, el trastero…', true)}
            <AreaField label="Nota" value={item.markdown} onChange={(markdown) => set({ markdown })} placeholder={'Escribe lo que quieras.\n- Con guiones salen listas'} rows={8} isPaper />
          </>
        )}
        {item.type === 'WIFI' && (
          <>
            <TextField label="Nombre de la red" value={item.ssid} onChange={(ssid) => set({ ssid })} placeholder="Como sale en el móvil" autoFocus={isNew} isCode />
            <SecretField label="Contraseña" value={item.password ?? ''} onChange={(password) => set({ password })} />
            <Chips label="Seguridad" options={SECURITY} isOn={(value) => item.securityType === value} onPress={(securityType) => set({ securityType })} />
            {nameField('De dónde es', 'Casa, la oficina, casa de la amatxu…')}
          </>
        )}
        {item.type === 'FINANCE' && (
          <>
            {nameField('Nombre', 'Kutxabank, Revolut, la de viajes…', true)}
            <SecretField label="Número" value={item.cardNumber} onChange={(cardNumber) => set({ cardNumber })} placeholder="0000 0000 0000 0000" inputMode="numeric" />
            <TextField label="Caduca" value={item.expiry ?? ''} onChange={(expiry) => set({ expiry: spaceExpiry(expiry, item.expiry ?? '') })} placeholder="MM/AA" inputMode="numeric" />
            <SecretField label="CVV" value={item.cvv ?? ''} onChange={(cvv) => set({ cvv })} inputMode="numeric" />
            <SecretField label="PIN" value={item.pin ?? ''} onChange={(pin) => set({ pin })} inputMode="numeric" />
          </>
        )}
        {item.type === 'DOCUMENT' && (
          <>
            <Chips
              label="Qué es"
              options={DOCUMENTS}
              isOn={(value) => (item.documentTemplate ?? 'CUSTOM') === value}
              onPress={(documentTemplate) => {
                const isNamed = item.title && !DOCUMENTS.some((other) => other.label === item.title)
                set({ documentTemplate, hasExpiry: item.hasExpiry || documentTemplate !== 'CUSTOM', ...(isNamed ? {} : { title: documentTemplate === 'CUSTOM' ? '' : DOCUMENT_NAMES[documentTemplate] }) })
              }}
            />
            {nameField('Nombre', 'Tarjeta sanitaria, familia numerosa…')}
            <TextField label="Expedido el" type="date" value={item.validFrom ?? ''} onChange={(validFrom) => set({ validFrom: validFrom || null })} />
            <Toggle label="Caduca" note="Te avisa dos meses antes." isOn={item.hasExpiry} onChange={(hasExpiry) => set({ hasExpiry })} />
            {item.hasExpiry && <TextField label="Válido hasta" type="date" value={item.expiryDate ?? ''} onChange={(expiryDate) => set({ expiryDate: expiryDate || null })} />}
          </>
        )}
        {item.type === 'INVOICE' && (
          <>
            {nameField('Qué has comprado', 'El portátil, la lavadora…', true)}
            <TextField label="Tienda" value={item.vendor ?? ''} onChange={(vendor) => set({ vendor })} />
            <TextField label="Importe" value={item.amount ?? ''} onChange={(amount) => set({ amount })} placeholder="0,00" inputMode="decimal" />
            <TextField label="Moneda" value={item.currency ?? 'EUR'} onChange={(currency) => set({ currency: currency.toUpperCase() })} placeholder="EUR" />
            <TextField label="Comprado el" type="date" value={item.purchaseDate ?? ''} onChange={(purchaseDate) => set({ purchaseDate })} />
            <TextField label="Garantía hasta" type="date" value={item.warrantyExpiry ?? ''} onChange={(warrantyExpiry) => set({ warrantyExpiry })}>
              {parseDay(item.purchaseDate) && !item.warrantyExpiry && (
                <button type="button" className="c2-pill" onClick={() => set({ warrantyExpiry: inYears(item.purchaseDate!, 3) })}>
                  3 años
                </button>
              )}
            </TextField>
          </>
        )}
        {item.type === 'PAPERWORK' && (
          <>
            {nameField('Nombre', 'Matrícula, la renta, la beca…', true)}
            <TextField label="Periodo" value={item.period} onChange={(period) => set({ period })} placeholder="2026, 2026/2027…" />
          </>
        )}
        {kind === 'API_KEY' && item.type === 'SOFTWARE_LICENSE' && (
          <>
            <TextField label="Servicio" value={item.softwareName} onChange={(softwareName) => set({ softwareName })} placeholder="Stripe, OpenAI, GitHub…" autoFocus={isNew} />
            <SecretField label="Clave" value={item.licenseKey} onChange={(licenseKey) => set({ licenseKey })} />
            {nameField('Para qué es', 'Producción, pruebas, el proyecto…')}
          </>
        )}
        {kind === 'SOFTWARE_LICENSE' && item.type === 'SOFTWARE_LICENSE' && (
          <>
            <TextField label="Programa" value={item.softwareName} onChange={(softwareName) => set({ softwareName })} autoFocus={isNew} />
            <SecretField label="Clave" value={item.licenseKey} onChange={(licenseKey) => set({ licenseKey })} />
            {nameField('Otro nombre', 'Opcional')}
          </>
        )}
      </FormSection>

      {!isCard && files}

      <CustomFields fields={item.customFields ?? []} onChange={(customFields) => set({ customFields })} />

      <FormSection title="Dónde va">
        {folders.length > 0 && (
          <SelectField
            label="Carpeta"
            value={folderId}
            onChange={(id) => {
              const folder = localCategories.find((other) => other.id === id)
              set({ categoryId: folder?.id ?? item.type, categoryLabel: folder?.label ?? LOCAL_ITEM_LABELS[item.type] })
            }}
            options={[{ value: '', label: 'Sin carpeta' }, ...folders.map(({ folder, depth }) => ({ value: folder.id, label: `${'\u2003'.repeat(depth)}${folder.label}` }))]}
          />
        )}
        <Toggle label="Solo en este dispositivo" note="No se sube a la nube. Si pierdes el móvil, se pierde." isOn={Boolean(item.isLocalOnly)} onChange={(isLocalOnly) => set({ isLocalOnly })} />
        <Toggle label="Ocultar en modo viaje" isOn={Boolean(item.sensitive)} onChange={(sensitive) => set({ sensitive })} />
      </FormSection>

      {!isNew && (
        <button type="button" className="c2-delete" onClick={() => setIsDeleting(true)}>
          Borrar
        </button>
      )}

      <AnimatePresence>
        {isDeleting && (
          <Confirm
            title={`¿Borrar ${item.title || KINDS[kind].one.toLowerCase()}?`}
            text={`Se borra aquí y en la nube${allFiles(item).length > 0 ? ', con sus fotos y archivos' : ''}. No se puede deshacer.`}
            action="Borrar"
            isDanger
            isBusy={isBusy}
            onConfirm={() => void remove()}
            onCancel={() => setIsDeleting(false)}
          />
        )}
      </AnimatePresence>
    </FormScreen>
  )
}

function missingFrom(item: LocalVaultItem): string | null {
  if (item.type === 'WIFI') return item.ssid.trim() ? null : 'Escribe el nombre de la red.'
  if (item.type === 'SOFTWARE_LICENSE') return item.softwareName.trim() ? null : 'Escribe de qué es.'
  if (item.type === 'SECURE_NOTE') return item.title.trim() || item.markdown.trim() ? null : 'La nota está vacía.'
  if (item.title.trim()) return null
  return item.type === 'INVOICE' && item.vendor?.trim() ? null : 'Ponle un nombre.'
}

/** Pone la barra de «MM/AA» sola, menos al borrar. */
function spaceExpiry(next: string, before: string): string {
  return /^\d{2}$/.test(next) && next.length > before.length ? `${next}/` : next
}

function inYears(day: string, years: number): string {
  const [year, ...rest] = day.split('-')
  return [Number(year) + years, ...rest].join('-')
}
