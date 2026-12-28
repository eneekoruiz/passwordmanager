import { useMemo } from 'react'
import type { LocalVaultItem } from '../../../src/types'
import type { WalletAccount } from '../../../src/core/account'
import { KINDS, hasSecret, kindOf, localName } from '../../../src/core/local'
import { scanOf } from '../../../src/core/versions'
import { usePicture, type Picture } from '../../../src/core/files/pictures'
import { AccountBack, AccountFront } from '../objects/AccountCard'
import { brandOf } from '../objects/brand'
import { LocalBack, LocalFront, type OnCopy } from '../objects/LocalObject'

/** Algo que se guarda en la cartera: una cuenta o una cosa local. */
export type Entry = { id: string; account: WalletAccount; item?: undefined } | { id: string; item: LocalVaultItem; account?: undefined }

export const accountEntry = (account: WalletAccount): Entry => ({ id: account.id, account })
export const localEntry = (item: LocalVaultItem): Entry => ({ id: item.id, item })

export const entryName = (entry: Entry) => (entry.account ? entry.account.name : localName(entry.item))
export const entryLabel = (entry: Entry) =>
  entry.account ? [entry.account.name, entry.account.handle].filter(Boolean).join(', ') : `${KINDS[kindOf(entry.item)].one}: ${localName(entry.item)}`

/** Si detrás hay secretos: para darle la vuelta hay que confirmar que eres tú. */
export const isSecret = (entry: Entry) => Boolean(entry.account) || (entry.item !== undefined && hasSecret(entry.item))
/** Si detrás hay algo que enseñar: secretos, o el dorso escaneado. */
export const canTurn = (entry: Entry) => isSecret(entry) || (entry.item !== undefined && scanOf(entry.item.attachments).back !== null)

const GLOW: Record<LocalVaultItem['type'], string> = {
  WIFI: '#3b5fd6',
  FINANCE: '#7a828d',
  DOCUMENT: '#5d9fae',
  SECURE_NOTE: '#d9a92e',
  INVOICE: '#a3a7ab',
  PAPERWORK: '#cf9b4c',
  SOFTWARE_LICENSE: '#8b7fc7',
}

export const entryGlow = (entry: Entry) => (entry.account ? brandOf(entry.account.name).skin.from : GLOW[entry.item.type])

/** El color con el que la tarjeta abierta tiñe el fondo. Si es un escaneo, el suyo de verdad. */
export function useGlow(entry: Entry | null): string | undefined {
  const { picture } = usePicture(entry?.item && scanOf(entry.item.attachments).front)
  return useMemo(() => (entry ? (picture && mainColor(picture)) || entryGlow(entry) : undefined), [entry, picture])
}

/** La media de sus colores, contando más los vivos que los grises. */
function mainColor(picture: Picture): string | null {
  const canvas = document.createElement('canvas')
  canvas.width = 12
  canvas.height = 8
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(picture, 0, 0, 12, 8)
  const { data } = context.getImageData(0, 0, 12, 8)
  const sum = [0, 0, 0, 0]
  for (let i = 0; i < data.length; i += 4) {
    const rgb = [data[i], data[i + 1], data[i + 2]]
    const weight = 6 + Math.max(...rgb) - Math.min(...rgb)
    rgb.forEach((value, k) => (sum[k] += value * weight))
    sum[3] += weight
  }
  return `rgb(${sum.slice(0, 3).map((value) => Math.round(value / sum[3])).join(' ')})`
}

export function EntryFront({ entry, isLit }: { entry: Entry; isLit: boolean }) {
  return entry.account ? <AccountFront account={entry.account} isLit={isLit} /> : <LocalFront item={entry.item} isLit={isLit} />
}

export function EntryBack({ entry, onCopy }: { entry: Entry; onCopy: OnCopy }) {
  return entry.account ? <AccountBack account={entry.account} onCopy={onCopy} /> : <LocalBack item={entry.item} onCopy={onCopy} />
}
