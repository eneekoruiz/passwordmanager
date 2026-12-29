import { describe, expect, it } from 'vitest'
import { LOCAL_IDENTITY_EMAIL } from '../utils/identity'
import { accountKey, classifyImport, codeSecret, domainOf, parseTable, readAccounts } from './importing'

const passwordsOf = (text: string) => readAccounts(text).accounts.map(({ platform }) => platform.accessMethods[0]?.password)

describe('importar cuentas', () => {
  it('la tabla de Chrome: el dominio se queda en el nombre de la marca', () => {
    const { accounts } = readAccounts('name,url,username,password,note\nwww.netflix.com,https://www.netflix.com/login,ane@example.com,"con, coma",la de casa\n')
    expect(accounts).toHaveLength(1)
    expect(accounts[0].identityEmail).toBe('ane@example.com')
    expect(accounts[0].platform).toMatchObject({ name: 'Netflix', username: 'ane@example.com', notes: 'la de casa' })
    expect(accounts[0].platform.accessMethods[0]).toMatchObject({ type: 'PASSWORD', password: 'con, coma' })
  })

  it('la de iCloud, con el segundo paso', () => {
    const { accounts } = readAccounts('Title,URL,Username,Password,Notes,OTPAuth\nGitHub,https://github.com,ane,secreta,,otpauth://totp/GitHub:ane?secret=JBSWY3DPEHPK3PXP&issuer=GitHub')
    expect(accounts[0].platform.twoFactorAuths?.[0]).toMatchObject({ type: 'TOTP', secret: 'JBSWY3DPEHPK3PXP' })
    expect(accounts[0].identityEmail).toBe(LOCAL_IDENTITY_EMAIL)
  })

  it('la de Bitwarden, saltando lo que no son cuentas', () => {
    const text = 'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n,,login,Spotify,"dos\nlíneas",,0,https://spotify.com,ane,clave1,\n,,note,La wifi,texto,,0,,,,'
    const { accounts, skipped } = readAccounts(text)
    expect(accounts.map(({ platform }) => [platform.name, platform.notes])).toEqual([['Spotify', 'dos\nlíneas']])
    expect(skipped).toBe(1)
  })

  it('una lista a mano: con tabuladores, o en fichas', () => {
    expect(passwordsOf('Renfe\tane\tTren-1\nGlovo\tane@example.com\tMoto-2')).toEqual(['Tren-1', 'Moto-2'])
    const { accounts } = readAccounts('Biblioteca\nUsuario: ane\nContraseña: libro=azul\n\nServicio: Correos\nCorreo: ane@example.com\nClave: sello')
    expect(accounts.map(({ platform }) => platform.name)).toEqual(['Biblioteca', 'Correos'])
    expect(accounts[0].platform.accessMethods[0].password).toBe('libro=azul')
    expect(accounts[1].identityEmail).toBe('ane@example.com')
  })

  it('la tabla sin cabecera de la v1', () => {
    const { accounts } = readAccounts('ane\t1999-01-02\tAne Etxeberria\tane@example.com\t600000000\tGoogle\tZubi-77\tAmazon')
    expect(accounts[0].platform).toMatchObject({ name: 'Amazon', username: 'ane', fullName: 'Ane Etxeberria', linkedPhone: '600000000' })
  })

  it('no se inventa cuentas de un texto cualquiera', () => {
    expect(readAccounts('').accounts).toEqual([])
    expect(readAccounts('Hola, qué tal').accounts).toEqual([])
    expect(readAccounts('una nota\nsin nada').accounts).toEqual([])
  })

  it('de un dominio desconocido saca un nombre legible', () => {
    const names = readAccounts('url,username,password\nhttps://login.panaderia-ogi.eus/x,ane,a1\nhttps://tienda.example.co.uk,ane,a2\nhttps://accounts.google.com,ane,a3').accounts.map(({ platform }) => platform.name)
    expect(names).toEqual(['Panaderia-ogi', 'Example', 'Google'])
  })

  it('comillas dobles dentro de una celda', () => {
    expect(parseTable('a,"dice ""hola"", y se va"\n', ',')).toEqual([['a', 'dice "hola", y se va']])
  })

  it('reconoce la clave del segundo paso', () => {
    expect(codeSecret('jbsw y3dp ehpk 3pxp')).toBe('JBSWY3DPEHPK3PXP')
    expect(codeSecret('por SMS')).toBeNull()
  })

  it('la huella compara la contraseña exacta: una variante en mayúsculas no es la misma', () => {
    const [one, same, variant] = [
      readAccounts('Renfe\tane\tTren-1'),
      readAccounts('renfe\tAne\tTren-1'),
      readAccounts('renfe\tAne\ttren-1'),
    ].map(({ accounts }) => accountKey(accounts[0].platform))
    expect(one).toBe(same)
    expect(one).not.toBe(variant)
  })

  it('guarda la URL al importar de Apple y de Google', () => {
    const apple = readAccounts('Title,URL,Username,Password,Notes,OTPAuth\nGitHub,https://github.com/login,ane,secreta,,')
    expect(apple.accounts[0].platform.url).toBe('https://github.com/login')
    const google = readAccounts('name,url,username,password,note\nwww.netflix.com,https://www.netflix.com/login,ane,secreta,')
    expect(google.accounts[0].platform.url).toBe('https://www.netflix.com/login')
  })

  it('una contraseña entre comillas conserva sus espacios extremos', () => {
    const { accounts } = readAccounts('name,url,username,password,note\nejemplo.example,https://ejemplo.example,ane,"  clave con espacios  ",')
    expect(accounts[0].platform.accessMethods[0]).toMatchObject({ type: 'PASSWORD', password: '  clave con espacios  ' })
    expect(parseTable('a,"  b  ", c ', ',')).toEqual([['a', '  b  ', 'c']])
  })

  it('el dominio registrable respeta sufijos de dos niveles y subdominios de acceso', () => {
    expect(domainOf('https://login.tienda.example.co.uk/entrar')).toBe('example.co.uk')
    expect(domainOf('https://accounts.google.com')).toBe('google.com')
    expect(domainOf('')).toBe('')
  })

  it('un CSV puede traer la fecha en que se probó, y solo si hay contraseña', () => {
    const { accounts } = readAccounts('name,url,username,password,verifiedAt\nNetflix,https://www.netflix.com/login,ane,clave,2026-12-29T20:00:00.000Z\nVacia,https://vacia.example,ane,,2026-12-29T20:00:00.000Z')
    expect(accounts[0].platform).toMatchObject({ checkedAt: '2026-12-29T20:00:00.000Z', lastVerifiedAt: '2026-12-29T20:00:00.000Z' })
    expect(accounts[1].platform.checkedAt).toBeUndefined()
  })

  it('clasifica la importación: nueva, repetida exacta y conflicto con otra contraseña', () => {
    const existing = readAccounts('Title,URL,Username,Password,Notes,OTPAuth\nRenfe,https://www.renfe.com,ane,Tren-1,,').accounts.map(
      ({ platform }) => platform,
    )
    const incoming = readAccounts(
      [
        'name,url,username,password,note',
        'renfe.com,https://www.renfe.com,ane,Tren-1,',
        'renfe.com,https://www.renfe.com,ane,tren-1,',
        'ejemplo.example,https://ejemplo.example,ane,Nueva-1,',
        'ejemplo.example,https://ejemplo.example,ane,Nueva-1,',
        'ejemplo.example,https://ejemplo.example,ane,Otra-2,',
      ].join('\n'),
    ).accounts
    const { fresh, repeated, conflicts } = classifyImport(incoming, existing)
    // La variante en minúsculas no se descarta como repetida ni entra como duplicada: es un conflicto.
    expect(fresh.map(({ platform }) => platform.name)).toEqual(['Ejemplo'])
    expect(repeated).toHaveLength(2)
    expect(conflicts).toHaveLength(2)
  })
})
