import type { Platform, TwoFactorConfig } from '../../../src/types'
import { generateId } from '../../../src/utils/id'
import { normalizeAccount } from '../../../src/utils/normalizeAccount'
import { passwordOf } from './account'

/**
 * Deja la cuenta lista para guardar, con las mismas reglas que la v1: la contraseña de antes pasa al
 * historial, la nueva está sin comprobar mientras no se diga otra cosa y los avisos de la vieja se van.
 */
export function finishAccount(draft: Platform, before: Platform | null, options: { isChecked: boolean; breaches: number | null }): Platform {
  const now = new Date().toISOString()
  const [previous, next] = [before ? passwordOf(before) : '', passwordOf(draft).trim()]
  const isChanged = previous !== next
  const account: Platform = { ...draft, title: draft.name, username: draft.username.trim() }

  if (isChanged) {
    account.lastUpdatedDate = now
    account.checkedAt = account.lastVerifiedAt = account.lastVerifiedDate = options.isChecked && next ? now : undefined
    account.ignoreExposedPasswordWarning = false
    account.exposedBreachCount = next ? options.breaches : null
    account.lastExposedCheckAt = next && options.breaches !== null ? now : undefined
    if (previous) account.passwordHistory = [...(draft.passwordHistory ?? []), { id: generateId(), password: previous, changedAt: now }].slice(-10)
  } else if (options.isChecked && next) {
    account.checkedAt = account.lastVerifiedAt = account.lastVerifiedDate = now
  }

  if (next) {
    account.isOrphan = false
    account.orphanReason = undefined
    if (account.manualVerificationReason === 'Falta contraseña') {
      account.requiresManualVerification = false
      account.manualVerificationReason = undefined
    }
  }

  return keepEmailCodes(normalizeAccount(account), draft)
}

/** `normalizeAccount` se come el segundo paso por correo: se vuelve a poner donde estaba. */
function keepEmailCodes(account: Platform, draft: Platform): Platform {
  const list = draft.twoFactorAuths ?? []
  if (!list.some((item) => item.type === 'EMAIL')) return account
  const clean = new Map((account.twoFactorAuths ?? []).map((item) => [item.id, item]))
  const all = list.map((item) => (item.type === 'EMAIL' ? { ...item, phone: item.phone?.trim() || null } : clean.get(item.id))).filter((item): item is TwoFactorConfig => Boolean(item))
  return { ...account, twoFactorAuths: all, twoFactorAuth: all[0] ?? null }
}

/** Las cuentas antiguas guardan un solo segundo paso, fuera de la lista: se junta todo en ella. */
export function withTwoFactorList(platform: Platform): Platform {
  const list = platform.twoFactorAuths ?? []
  const legacy = platform.twoFactorAuth
  if (list.length > 0 || !legacy) return platform
  const only: TwoFactorConfig = typeof legacy === 'string' ? { id: generateId(), type: 'TOTP', secret: legacy } : legacy
  return only.type === 'NONE' ? platform : { ...platform, twoFactorAuths: [{ ...only, id: only.id || generateId() }] }
}

/** Qué falta para poder guardar, o null si está todo. */
export function missingIn(account: Platform): string | null {
  if (!account.name.trim()) return 'Escribe de qué web o app es la cuenta.'
  const works = (account.accessMethods ?? []).some((method) =>
    method.type === 'PASSWORD' ? Boolean(method.password.trim()) : method.type === 'SSO' ? method.providers.length > 0 : true,
  )
  return works || account.linkedPhone?.trim() ? null : 'Pon la contraseña o di de qué otra forma se entra.'
}
