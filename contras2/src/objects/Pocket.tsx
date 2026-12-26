import { useMemo, type CSSProperties } from 'react'
import type { WalletAccount } from '../../../src/core/account'
import { skinOf } from '../core/brands'
import { PlusIcon } from '../ui/icons'
import { BrandMark } from './BrandMark'
import { Engraved } from './Engraved'
import { seedFor } from './AccountCard'

/** Un tarjetero: lo que se ve de una identidad es su correo y las tarjetas que asoman. */
export function Pocket({ title, note, accounts, onOpen }: { title: string; note: string; accounts: WalletAccount[]; onOpen: () => void }) {
  const peeking = accounts.slice(0, 4)
  return (
    <button type="button" className="c2-pocket" onClick={onOpen}>
      <span className="c2-peeking" aria-hidden="true">
        {peeking.map((account, index) => (
          <Peek key={account.id} account={account} index={index} count={peeking.length} />
        ))}
      </span>
      <span className="c2-sleeve">
        <strong>{title}</strong>
        <span>{note}</span>
      </span>
    </button>
  )
}

function Peek({ account, index, count }: { account: WalletAccount; index: number; count: number }) {
  const { style, line } = useMemo(() => {
    const { from, to, ink, line } = skinOf(account.name)
    return { line, style: { '--from': from, '--to': to, color: ink } as CSSProperties }
  }, [account.name])
  return (
    <span className="c2-peek c2-object" style={{ '--i': index, '--n': count } as CSSProperties}>
      <span className="c2-face is-plastic" style={style}>
        <Engraved seed={seedFor(account)} ink={line} />
        <span className="c2-head">
          <BrandMark name={account.name} />
          <span className="c2-name">{account.name}</span>
        </span>
      </span>
    </span>
  )
}

/** Un tarjetero vacío que pide estrenarse. */
export function EmptyPocket({ title, note, onCreate }: { title: string; note: string; onCreate: () => void }) {
  return (
    <button type="button" className="c2-pocket is-new" onClick={onCreate}>
      <span className="c2-sleeve">
        <PlusIcon />
        <strong>{title}</strong>
        <span>{note}</span>
      </span>
    </button>
  )
}
