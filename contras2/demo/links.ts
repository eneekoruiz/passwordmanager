/** Enlaces de mentira para la demo: solo existen en esta página. */
import type { WalletAccount } from '../../src/core/account'
import { readContent, slim, type Extras, type Lifetime, type Sealed, type SentLink } from '../../src/core/share'
import { sampleIdentities } from './sample'

export * from '../../src/core/share'

const HOUR = 3_600_000
const sample = (id: string, platformName: string, hours: number | null, viewsCount: number, once = false, burned = false): SentLink => ({
  id,
  platformName,
  createdAt: new Date(Date.now() - 5 * HOUR).toISOString(),
  expiresAt: hours === null ? null : Date.now() + hours * HOUR,
  burnAfterRead: once,
  burned,
  viewsCount,
})
let links: SentLink[] = [sample('uno', 'Netflix', 19, 2), sample('dos', '5 cuentas', 150, 0), sample('tres', 'Renfe', null, 1, true, true)]
const contents = new Map<string, Record<string, unknown>>()
const watchers = new Set<(links: SentLink[]) => void>()
const change = (next: SentLink[]) => {
  links = next
  watchers.forEach((watch) => watch(links))
}

export async function createLink(name: string, accounts: WalletAccount[], isBundle: boolean, lifetime: Lifetime, extras: Extras): Promise<string> {
  const id = `demo${links.length}`
  const data = accounts.map((account) => ({ ...slim(account.platform, extras), identityEmail: account.identityEmail }))
  contents.set(id, { type: 'bundle', senderEmail: 'ane@example.com', bundleName: name, data })
  const hours = { once: null, hour: 1, day: 24, week: 168, always: null }[lifetime]
  change([sample(id, isBundle ? `${accounts.length} cuentas` : name, hours, 0, lifetime === 'once'), ...links])
  return `https://es-una-demo.example/#/link/${id}?key=solo-se-abre-aqui`
}

export function watchLinks(onChange: (links: SentLink[]) => void): () => void {
  watchers.add(onChange)
  onChange(links)
  return () => void watchers.delete(onChange)
}
export const revokeLink = async (id: string) => change(links.filter((link) => link.id !== id))

/** `#/link/muestra?key=x` y `#/link/unavez?key=x` enseñan lo que ve quien recibe uno. */
export async function findLink(id: string): Promise<Sealed | null> {
  const [first, second] = sampleIdentities()
  const example = { type: 'bundle', senderEmail: 'ane@example.com', data: [first.platforms[1], second.platforms[0]].map((platform) => ({ ...platform, identityEmail: first.email })) }
  const content = contents.get(id) ?? (id === 'muestra' ? example : id === 'unavez' ? { type: 'single', senderEmail: 'ane@example.com', identityEmail: first.email, data: first.platforms[0] } : null)
  return content && { isOnce: id === 'unavez', open: async () => readContent(content) }
}
