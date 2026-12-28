import { describe, expect, it } from 'vitest'
import { readAccounts } from './importing'
import { entriesFromImported, formatReconcileReport, reconcile, type ReconcileEntry } from './reconcile'

const fromCsv = (text: string) => entriesFromImported(readAccounts(text).accounts)
const entry = (partial: Partial<ReconcileEntry>): ReconcileEntry => ({ name: 'Ejemplo', username: 'ane@example.com', ...partial })

const APPLE_HEADER = 'Title,URL,Username,Password,Notes,OTPAuth'
const GOOGLE_HEADER = 'name,url,username,password,note'

describe('reconciliar Apple, Google y Contras', () => {
  it('coincidencia exacta en los tres, con URL en todos: confianza alta y nada que revisar', () => {
    const apple = fromCsv(`${APPLE_HEADER}\nNetflix,https://www.netflix.com/login,ane@example.com,Clave-Sintetica-1,,`)
    const google = fromCsv(`${GOOGLE_HEADER}\nwww.netflix.com,https://www.netflix.com,ane@example.com,Clave-Sintetica-1,`)
    const contras = [entry({ name: 'Netflix', url: 'https://netflix.com', password: 'Clave-Sintetica-1' })]
    const report = reconcile(apple, google, contras)
    expect(report.summary).toMatchObject({ accounts: 1, matching: 1, passwordConflicts: 0, needsReview: 0 })
    expect(report.accounts[0]).toMatchObject({ domain: 'netflix.com', confidence: 'alta', passwordStatus: 'coincide', issues: [] })
  })

  it('una variante solo en mayúsculas es un conflicto, no una coincidencia', () => {
    const apple = fromCsv(`${APPLE_HEADER}\nRenfe,https://www.renfe.com,ane,Tren-Sintetico-1,,`)
    const google = fromCsv(`${GOOGLE_HEADER}\nrenfe.com,https://www.renfe.com,ane,tren-sintetico-1,`)
    const report = reconcile(apple, google, [entry({ name: 'Renfe', username: 'ane', url: 'https://renfe.com', password: 'Tren-Sintetico-1' })])
    expect(report.accounts[0].passwordStatus).toBe('conflicto')
    expect(report.accounts[0].issues).toContain('conflicto-contraseña')
    expect(report.summary.passwordConflicts).toBe(1)
  })

  it('los espacios extremos cuentan: iguales coinciden, sin ellos es conflicto', () => {
    const apple = fromCsv(`${APPLE_HEADER}\nEjemplo,https://ejemplo.example,ane,"  clave con espacios  ",,`)
    const google = fromCsv(`${GOOGLE_HEADER}\nejemplo.example,https://ejemplo.example,ane,"  clave con espacios  ",`)
    const same = reconcile(apple, google, [entry({ username: 'ane', url: 'https://ejemplo.example', password: '  clave con espacios  ' })])
    expect(same.accounts[0].passwordStatus).toBe('coincide')
    const trimmed = reconcile(apple, google, [entry({ username: 'ane', url: 'https://ejemplo.example', password: 'clave con espacios' })])
    expect(trimmed.accounts[0].passwordStatus).toBe('conflicto')
  })

  it('duplicado dentro del propio CSV de Google', () => {
    const google = fromCsv(
      `${GOOGLE_HEADER}\nejemplo.example,https://ejemplo.example,ane,Clave-Sintetica-2,\nejemplo.example,https://login.ejemplo.example,ane,Clave-Sintetica-2,`,
    )
    const report = reconcile(null, google, [entry({ username: 'ane', url: 'https://ejemplo.example', password: 'Clave-Sintetica-2' })])
    expect(report.accounts).toHaveLength(1)
    expect(report.accounts[0].sources.google).toMatchObject({ present: true, count: 2 })
    expect(report.accounts[0].issues).toContain('duplicado-en-google')
    expect(report.summary.duplicated).toBe(1)
  })

  it('ausente en un gestor cargado; un CSV no cargado no genera ausencias', () => {
    const apple = fromCsv(`${APPLE_HEADER}\nEjemplo,https://ejemplo.example,ane,Clave-Sintetica-3,,`)
    const contras = [entry({ username: 'ane', url: 'https://ejemplo.example', password: 'Clave-Sintetica-3' })]
    const withGoogle = reconcile(apple, [], contras)
    expect(withGoogle.accounts[0].missingFrom).toEqual(['google'])
    expect(withGoogle.accounts[0].issues).toContain('ausente-en-google')
    const withoutGoogle = reconcile(apple, null, contras)
    expect(withoutGoogle.compared).toEqual(['apple', 'contras'])
    expect(withoutGoogle.accounts[0].missingFrom).toEqual([])
  })

  it('fila sin contraseña: probable passkey o entrar con otra cuenta', () => {
    const apple = fromCsv(`${APPLE_HEADER}\nEjemplo,https://ejemplo.example,ane,,,`)
    const report = reconcile(apple, null, [entry({ username: 'ane', url: 'https://ejemplo.example' })])
    expect(report.accounts[0]).toMatchObject({ passwordStatus: 'sin-contraseña' })
    expect(report.summary.withoutPassword).toBe(1)
  })

  it('TOTP presente y diferente se marca sin filtrar la semilla; el mismo coincide', () => {
    const seedApple = 'JBSWY3DPEHPK3PXP'
    const seedOther = 'GEZDGNBVGY3TQOJQ'
    const apple = fromCsv(`${APPLE_HEADER}\nGitHub,https://github.com,ane,Clave-Sintetica-4,,otpauth://totp/GitHub:ane?secret=${seedApple}&issuer=GitHub`)
    const different = reconcile(apple, null, [entry({ name: 'GitHub', username: 'ane', url: 'https://github.com', password: 'Clave-Sintetica-4', totpSecret: seedOther })])
    expect(different.accounts[0]).toMatchObject({ totpStatus: 'difiere' })
    expect(different.accounts[0].issues).toContain('totp-difiere')
    const same = reconcile(apple, null, [entry({ name: 'GitHub', username: 'ane', url: 'https://github.com', password: 'Clave-Sintetica-4', totpSecret: seedApple })])
    expect(same.accounts[0]).toMatchObject({ totpStatus: 'coincide' })
    expect(JSON.stringify(different)).not.toContain(seedApple)
    expect(JSON.stringify(different)).not.toContain(seedOther)
  })

  it('sin URL en Contras, el dominio se infiere del nombre y queda para revisar', () => {
    const apple = fromCsv(`${APPLE_HEADER}\nNetflix,https://www.netflix.com,ane@example.com,Clave-Sintetica-5,,`)
    const report = reconcile(apple, null, [entry({ name: 'Netflix', password: 'Clave-Sintetica-5' })])
    expect(report.accounts).toHaveLength(1)
    expect(report.accounts[0]).toMatchObject({ domain: 'netflix.com', confidence: 'baja', passwordStatus: 'coincide' })
    expect(report.accounts[0].issues).toContain('dominio-inferido')
    expect(report.accounts[0].needsReview).toBe(true)
  })

  it('las notas se comparan como presencia/diferencia, sin copiar su texto al informe', () => {
    const apple = fromCsv(`${APPLE_HEADER}\nEjemplo,https://ejemplo.example,ane,Clave-Sintetica-6,nota privada sintetica,`)
    const report = reconcile(apple, null, [entry({ username: 'ane', url: 'https://ejemplo.example', password: 'Clave-Sintetica-6', notes: 'otra nota sintetica' })])
    expect(report.accounts[0].notesStatus).toBe('difiere')
    expect(JSON.stringify(report)).not.toContain('nota privada sintetica')
    expect(JSON.stringify(report)).not.toContain('otra nota sintetica')
  })

  it('el informe, en objeto y en texto, no contiene ninguna contraseña de los fixtures', () => {
    const secrets = ['Clave-Sintetica-7', 'Otra-Clave-Sintetica-8', '  espacios-sinteticos  ']
    const apple = fromCsv(
      `${APPLE_HEADER}\nEjemplo,https://ejemplo.example,ane@example.com,${secrets[0]},,\nOtra,https://otra.example,ane@example.com,"${secrets[2]}",,`,
    )
    const google = fromCsv(`${GOOGLE_HEADER}\nejemplo.example,https://ejemplo.example,ane@example.com,${secrets[1]},`)
    const report = reconcile(apple, google, [entry({ url: 'https://ejemplo.example', password: secrets[0] })])
    const text = formatReconcileReport(report, { maskUsernames: true })
    for (const secret of secrets) {
      expect(JSON.stringify(report)).not.toContain(secret)
      expect(text).not.toContain(secret)
    }
    expect(text).not.toContain('ane@example.com')
    expect(text).toContain('an•••@example.com')
    expect(text).toContain('Borra los CSV')
  })
})
