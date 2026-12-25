import type { CustomFieldEntry } from '../../../src/types'
import { generateId } from '../../../src/utils/id'
import { CloseIcon, PlusIcon } from '../ui/icons'
import { AreaField, FormSection, SecretField, SelectField, TextField, Toggle } from './fields'

/** Datos sueltos con el nombre que se quiera. */
export function CustomFields({ fields, onChange }: { fields: CustomFieldEntry[]; onChange: (fields: CustomFieldEntry[]) => void }) {
  return (
    <FormSection
      title="Otros datos"
      action={
        <button type="button" className="c2-add-menu" onClick={() => onChange([...fields, { id: generateId(), key: '', value: '', protected: false, type: 'text' }])}>
          <PlusIcon />
          Añadir
        </button>
      }
    >
      {fields.map((field) => {
        const change = (changes: Partial<CustomFieldEntry>) => onChange(fields.map((other) => (other.id === field.id ? { ...other, ...changes } : other)))
        const setValue = (value: string) => change({ value })
        return (
          <div key={field.id} className="c2-item">
            <button type="button" className="c2-tool" aria-label={`Quitar ${field.key || 'este dato'}`} onClick={() => onChange(fields.filter((other) => other.id !== field.id))}>
              <CloseIcon />
            </button>
            <TextField label="Nombre del dato" value={field.key} onChange={(key) => change({ key })} placeholder="IBAN, número de socio…" autoFocus={!field.key && !field.value} />
            {field.protected ? (
              <SecretField label="Dato" value={field.value} onChange={setValue} />
            ) : field.type === 'select' && field.options?.length ? (
              <SelectField label="Dato" value={field.value} onChange={setValue} options={['', ...field.options].map((option) => ({ value: option, label: option || 'Sin elegir' }))} />
            ) : (
              <AreaField label="Dato" value={field.value} onChange={setValue} rows={1} />
            )}
            <Toggle label="Secreto" note="Va tapado hasta que pidas verlo." isOn={Boolean(field.protected)} onChange={(isOn) => change({ protected: isOn, type: isOn ? 'password' : 'text' })} />
          </div>
        )
      })}
    </FormSection>
  )
}
