import { describe, expect, it } from 'vitest'
import type { Platform } from '../../../src/types'
import { createIdentity, createPlatform } from '../../../src/utils/identity'
import { toWalletAccounts } from './account'
import { isChecked, problemText, reviewAccounts } from './review'

const account = (name: string, password: string, extra: Partial<Platform> = {}): Platform => ({
  ...createPlatform(name, { accessMethods: [{ id: name, type: 'PASSWORD', password }] }),
  ...extra,
})
const wallet = (...platforms: Platform[]) => toWalletAccounts([{ ...createIdentity('ane@example.com'), platforms }])

describe('revisión', () => {
  const strong = 'Txori-Beltza_2048'
  const accounts = wallet(
    account('Amazon', strong),
    account('Etsy', strong),
    account('Netflix', 'palomitas'),
    account('Instagram', 'Kontxa!Itsaso_91', { exposedBreachCount: 3 }),
    account('Notion', 'Otra*Buena-7731', { checkedAt: '2026-01-01' }),
    createPlatform('Figma', { accessMethods: [{ id: 's', type: 'SSO', providers: ['Google'], email: null }] }),
  )
  const review = reviewAccounts(accounts)
  const problems = Object.fromEntries(accounts.map(({ id, name }) => [name, review.problems.get(id)]))

  it('separa filtradas, débiles y repetidas', () => {
    expect(problems).toEqual({ Amazon: ['reused'], Etsy: ['reused'], Netflix: ['weak'], Instagram: ['exposed'], Notion: undefined, Figma: undefined })
  })

  it('dice con cuál se repite', () => {
    expect(problemText('reused', accounts[0], review.twins.get(accounts[0].id))).toContain('Etsy')
  })

  it('no pide comprobar las que no tienen contraseña ni las ya comprobadas', () => {
    expect(accounts.filter(({ id }) => review.unchecked.has(id)).map(({ name }) => name)).toEqual(['Amazon', 'Etsy', 'Netflix', 'Instagram'])
    // Lo que el Autopilot da por bueno sin probarlo no cuenta, ni lo comprobado antes de cambiarla.
    expect(isChecked({ ...accounts[0].platform, lastVerifiedAt: '2026-05-01', autoVerified: true })).toBe(false)
    expect(isChecked({ ...accounts[0].platform, checkedAt: '2026-01-01', lastUpdatedDate: '2026-02-01' })).toBe(false)
  })

  it('respeta los avisos que se han quitado', () => {
    const quiet = wallet(account('Amazon', 'palomitas', { ignoreWeakPasswordWarning: true }), account('Etsy', 'palomitas'))
    const { problems: left } = reviewAccounts(quiet)
    expect(left.get(quiet[0].id)).toBeUndefined()
    expect(left.get(quiet[1].id)).toEqual(['weak', 'reused'])
  })
})
