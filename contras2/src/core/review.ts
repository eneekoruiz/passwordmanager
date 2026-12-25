import type { Platform } from '../../../src/types'
import { evaluatePassword, hasExposedPassword, hasWeakPassword } from '../../../src/utils/security'
import { passwordOf, type WalletAccount } from './account'

export type Problem = 'exposed' | 'weak' | 'reused'

export interface Review {
  /** Lo que hay que cambiar, por cuenta. Lo más grave, primero. */
  problems: Map<string, Problem[]>
  /** Con quién comparte contraseña cada cuenta. */
  twins: Map<string, WalletAccount[]>
  /** Las que nadie ha comprobado que funcionen. */
  unchecked: Set<string>
}

/**
 * Si alguien ha probado la contraseña desde que se cambió. No vale `lastVerifiedAt`: el Autopilot de la v1 la pone
 * sola en cada entrada, sin probar nada.
 */
export const isChecked = ({ checkedAt, lastUpdatedDate }: Platform) => Boolean(checkedAt && !(lastUpdatedDate && Date.parse(lastUpdatedDate) > Date.parse(checkedAt)))

export function reviewAccounts(accounts: WalletAccount[]): Review {
  const byPassword = new Map<string, WalletAccount[]>()
  for (const account of accounts) {
    const password = passwordOf(account.platform)
    if (password) byPassword.set(password, [...(byPassword.get(password) ?? []), account])
  }

  const review: Review = { problems: new Map(), twins: new Map(), unchecked: new Set() }
  for (const account of accounts) {
    const { id, platform } = account
    const twins = platform.ignoreWeakPasswordWarning ? [] : (byPassword.get(passwordOf(platform)) ?? []).filter((other) => other.id !== id)
    const problems: Problem[] = []
    if (hasExposedPassword(platform)) problems.push('exposed')
    if (hasWeakPassword(platform)) problems.push('weak')
    if (twins.length > 0) {
      problems.push('reused')
      review.twins.set(id, twins)
    }
    if (problems.length > 0) review.problems.set(id, problems)
    if (passwordOf(platform) && !isChecked(platform)) review.unchecked.add(id)
  }
  return review
}

/** Qué le pasa a la contraseña, dicho para quien la tiene que cambiar. */
export function problemText(problem: Problem, account: WalletAccount, twins: WalletAccount[] = []): string {
  if (problem === 'exposed') {
    const times = account.platform.exposedBreachCount ?? 0
    return `Esta contraseña ha salido ${times === 1 ? 'una vez' : `${times.toLocaleString('es-ES')} veces`} en filtraciones. Cámbiala cuanto antes.`
  }
  if (problem === 'weak') {
    const [reason = 'Es fácil de adivinar'] = evaluatePassword(passwordOf(account.platform)).reasons
    return `La contraseña es débil: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}.`
  }
  const names = twins.slice(0, 2).map((twin) => twin.name)
  const rest = twins.length - names.length
  return `La misma contraseña está en ${names.join(' y ')}${rest > 0 ? ` y ${rest} más` : ''}. Si se filtra una, caen todas.`
}
