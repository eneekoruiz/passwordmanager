import { motion } from 'framer-motion'
import { CardsIcon, DrawerIcon, PlusIcon, PocketIcon } from '../ui/icons'

export type Section = 'accounts' | 'identities' | 'local'

const TABS = [
  { section: 'accounts', label: 'Cuentas', Icon: CardsIcon },
  { section: 'identities', label: 'Identidades', Icon: PocketIcon },
  { section: 'local', label: 'Local', Icon: DrawerIcon },
] as const

export function Nav({ section, onSection, onAdd, isHidden }: { section: Section; onSection: (section: Section) => void; onAdd: () => void; isHidden: boolean }) {
  return (
    <nav className={`c2-nav${isHidden ? ' is-hidden' : ''}`} aria-label="Secciones" inert={isHidden}>
      <div className="c2-tabs">
        {TABS.map(({ section: tab, label, Icon }) => (
          <button key={tab} type="button" onClick={() => onSection(tab)} aria-current={section === tab ? 'page' : undefined}>
            {section === tab && <motion.span layoutId="c2-tab" className="c2-tab-mark" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            <Icon />
            <span>{label}</span>
          </button>
        ))}
      </div>
      <button type="button" className="c2-add" onClick={onAdd} aria-label="Añadir">
        <PlusIcon />
      </button>
    </nav>
  )
}
