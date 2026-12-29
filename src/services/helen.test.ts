import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { encryptForLink, generateSymmetricLinkKey } from '../crypto/symmetric'
import type { Identity, LocalVaultItem, WifiVaultItem } from '../types'
import { createIdentity, createPlatform } from '../utils/identity'
import { normalizeLocalVaultItem } from '../utils/vaultItem'
import {
  collectFromHelen,
  accountKeys,
  draftFromHash,
  dropFromHelen,
  forgetInHelen,
  printOf,
  sitesOf,
  tellHelen,
  HELEN_ORIGIN,
  isSaved,
  itemFromLink,
  linkFromItems,
  pairWithHelen,
  placesFor,
  putInPlace,
  unlinkHelen,
  wifiFrom,
  type HelenLink,
  type HelenSecret,
} from './helen'

const CODE = `hlv_${'a'.repeat(75)}`
const NETFLIX = { what: 'contraseña', service: 'Netflix', user: 'ane@example.com', password: 'caballo-Verde-77', note: 'La del salón, ñ y €' }
const secret = (change: Partial<HelenSecret> = {}): HelenSecret => ({ id: 'p1', ...NETFLIX, what: 'contraseña', note: '', ...change })

/** Un buzón como el de Helen: guarda lo que le mandan y contesta a quien trae el código. */
const box = { key: null as JsonWebKey | null, packets: [] as unknown[], calls: [] as Array<{ method: string; url: string; init: RequestInit }>, status: 200 }
beforeEach(() => {
  Object.assign(box, { key: null, packets: [], calls: [], status: 200 })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const method = init.method ?? 'GET'
    box.calls.push({ method, url, init })
    if (box.status !== 200) return new Response(JSON.stringify({ message: 'Helen no reconoce este código. Crea otro en sus ajustes.' }), { status: box.status })
    const body = init.body ? JSON.parse(String(init.body)) : null
    if (method === 'PUT') box.key = body.key
    if (method === 'DELETE') box.packets = body.unlink ? [] : box.packets.filter((packet) => (packet as { id: string }).id !== body.id)
    return new Response(JSON.stringify(method === 'GET' ? { packets: box.packets } : { ok: true }))
  })
})
afterEach(() => vi.unstubAllGlobals())

const base64 = (bytes: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(bytes)))
/** Lo mismo que hace el navegador de Helen, con la clave pública que ha recibido. */
async function leave(id: string, value: unknown): Promise<void> {
  const his = await crypto.subtle.importKey('jwk', box.key!, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
  const { key, base64Key } = await generateSymmetricLinkKey()
  const { iv, ciphertext } = await encryptForLink(key, `${JSON.stringify(value)}      `)
  box.packets.push({ id, at: '2026-12-22T13:20:00.000Z', key: base64(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, his, new TextEncoder().encode(base64Key))), iv, data: ciphertext })
}

describe('conexión con Helen', () => {
  it('manda solo la mitad pública de una clave que se queda en la bóveda', async () => {
    const link = await pairWithHelen(`  ${CODE}\n`)
    expect(Object.keys(box.key!).sort()).toEqual(['e', 'kty', 'n'])
    const [{ url, init }] = box.calls
    expect(url).toBe(`${HELEN_ORIGIN}/api/vault`)
    expect(init.credentials).toBe('omit')
    expect(String(init.body).includes(JSON.parse(link.privateKey).d)).toBe(false)

    // Pasa por la bóveda como cualquier otra nota y sale igual.
    const item = normalizeLocalVaultItem(itemFromLink(link))
    expect(linkFromItems([item])).toEqual(link)
    expect(item.customFields!.every((field) => field.protected)).toBe(true)
    expect(linkFromItems([])).toBe(null)
  })

  it('un código a medias no sale de aquí', async () => {
    await expect(pairWithHelen('hlv_corto')).rejects.toThrow('no está entero')
    expect(box.calls.length).toBe(0)
  })

  it('si Helen dice que no, cuenta por qué y no guarda nada', async () => {
    box.status = 401
    await expect(pairWithHelen(CODE)).rejects.toThrow('Helen no reconoce este código')
    // Y desconectar de algo que ya no existe no es un error.
    await unlinkHelen({ code: CODE, privateKey: '' })
    box.status = 500
    await expect(unlinkHelen({ code: CODE, privateKey: '' })).rejects.toThrow()
  })
})

describe('lo que llega de Helen', () => {
  let link: HelenLink
  beforeEach(async () => {
    link = await pairWithHelen(CODE)
  })

  it('se abre entero, y al recogerlo se borra del buzón', async () => {
    await leave('p1', NETFLIX)
    expect(await collectFromHelen(link)).toEqual({ secrets: [{ id: 'p1', ...NETFLIX }], broken: [] })
    await dropFromHelen(link, 'p1')
    expect(await collectFromHelen(link)).toEqual({ secrets: [], broken: [] })
  })

  it('acepta dirección y fecha de comprobación, y rechaza las inventadas', async () => {
    await leave('p1', { ...NETFLIX, url: 'https://www.netflix.com/login', verifiedAt: '2026-12-29T20:00:00.000Z' })
    await leave('p2', { ...NETFLIX, url: 'javascript:alert(1)' })
    await leave('p3', { ...NETFLIX, verifiedAt: 'mañana' })
    const found = await collectFromHelen(link)
    expect(found.secrets).toEqual([{ id: 'p1', ...NETFLIX, url: 'https://www.netflix.com/login', verifiedAt: '2026-12-29T20:00:00.000Z' }])
    expect(found.broken).toEqual(['p2', 'p3'])
  })

  it('lo que no es lo que tendría que ser no se enseña', async () => {
    const wrong: unknown[] = [
      null,
      'perro123',
      { ...NETFLIX, what: 'nota' },
      { ...NETFLIX, service: '' },
      { ...NETFLIX, service: 'Net\u202eflix' },
      { ...NETFLIX, service: 'x'.repeat(81) },
      { ...NETFLIX, user: ['ane'] },
      { ...NETFLIX, password: '   ' },
      { ...NETFLIX, password: 'a\nb' },
      { ...NETFLIX, password: 'x'.repeat(201) },
      { ...NETFLIX, note: 7 },
      { service: 'Netflix', password: 'perro123' },
    ]
    for (const [i, value] of wrong.entries()) await leave(`p${i}`, value)
    box.packets.push({ id: 'otra', key: 'AAAA', iv: 'AAAAAAAAAAAAAAAA', data: 'AAAA' }, { id: '../x', key: 1 }, null)
    const { secrets, broken } = await collectFromHelen(link)
    expect(secrets).toEqual([])
    expect(broken).toEqual([...wrong.map((_, i) => `p${i}`), 'otra'])
  })

  it('lo cifrado para otra bóveda no se puede abrir', async () => {
    await leave('p1', NETFLIX)
    const other = await pairWithHelen(CODE)
    expect(await collectFromHelen(other)).toEqual({ secrets: [], broken: ['p1'] })
  })
})

describe('dónde se guarda', () => {
  const ane = (): Identity => ({ ...createIdentity('ane@example.com'), platforms: [createPlatform('Netflix', { accessMethods: [{ id: 'm1', type: 'PASSWORD', password: 'la-de-antes' }], notes: 'Plan familiar' })] })
  const work = (): Identity => ({ ...createIdentity('trabajo@example.com'), platforms: [createPlatform('GitHub', { username: 'ane-dev' }), createPlatform('Slack')] })
  const labels = (identities: Identity[], change: Partial<HelenSecret>) => {
    const { places, best } = placesFor(identities, secret(change))
    return { all: places.map(({ label }) => label), best: places.find(({ id }) => id === best)?.label ?? '' }
  }

  it('si la cuenta ya existe, le cambia la contraseña y la de antes pasa al historial', () => {
    const identity = ane()
    const { places, best } = placesFor([work(), identity], secret({ service: 'netflix', note: 'La del salón' }))
    const place = places.find(({ id }) => id === best)!
    expect(place.label).toBe('Cambiar la de Netflix (ane@example.com)')
    const [platform] = putInPlace(place, secret({ note: 'La del salón' })).platforms
    expect(platform.accessMethods).toEqual([{ id: 'm1', type: 'PASSWORD', password: 'caballo-Verde-77' }])
    expect(platform.passwordHistory!.map(({ password }) => password)).toEqual(['la-de-antes'])
    expect(platform.notes).toBe('Plan familiar\nLa del salón')
    expect(identity.platforms[0].accessMethods).toEqual([{ id: 'm1', type: 'PASSWORD', password: 'la-de-antes' }])
  })

  it('si no existe, propone una nueva en su correo, aunque ese correo no estuviera', () => {
    expect(labels([work(), ane()], { service: 'Spotify' }).best).toBe('Cuenta nueva en ane@example.com')
    expect(labels([work()], {}).best).toBe('Cuenta nueva en ane@example.com')
    expect(labels([ane(), work()], { service: 'Spotify', user: '' })).toEqual({
      all: ['Cuenta nueva en trabajo@example.com', 'Cuenta nueva en ane@example.com', 'Cuenta nueva sin correo, solo en este dispositivo'],
      best: 'Cuenta nueva en trabajo@example.com',
    })
    const { places, best } = placesFor([work()], secret({ service: 'spotify', user: 'ane_92' }))
    const saved = putInPlace(places.find(({ id }) => id === best)!, secret({ service: 'spotify', user: 'ane_92' }))
    expect([saved.platforms.length, saved.platforms[2].name, saved.platforms[2].username]).toEqual([3, 'Spotify', 'ane_92'])
  })

  it('con varias que podrían ser, no elige por su cuenta', () => {
    const { best, all } = labels([ane(), { ...work(), platforms: [createPlatform('Netflix')] }], { user: '' })
    expect(best).toBe('')
    expect(all.slice(0, 2)).toEqual(['Cambiar la de Netflix (ane@example.com)', 'Cambiar la de Netflix (trabajo@example.com)'])
  })

  it('sabe si ya está guardada, y con su nota', () => {
    const identity = ane()
    const wanted = secret({ note: 'La del salón' })
    expect(isSaved(wanted, [identity], [])).toBe(false)
    const { places, best } = placesFor([identity], wanted)
    const after = putInPlace(places.find(({ id }) => id === best)!, wanted)
    expect(isSaved(wanted, [after], [])).toBe(true)
    expect(isSaved({ ...wanted, password: 'otra' }, [after], [])).toBe(false)
    expect(isSaved({ ...wanted, user: 'iker@example.com' }, [after], [])).toBe(false)
    expect(isSaved({ ...wanted, note: 'Otra nota' }, [after], [])).toBe(false)
  })

  it('una cuenta probada llega con su dirección y su fecha, y la contraseña intacta', () => {
    const wanted = secret({ password: '  caballo-Verde-77  ', url: 'https://www.netflix.com/login', verifiedAt: '2026-12-29T20:00:00.000Z' })
    const { places, best } = placesFor([work()], wanted)
    const after = putInPlace(places.find(({ id }) => id === best)!, wanted)
    expect(after.platforms.at(-1)).toMatchObject({ url: wanted.url, checkedAt: wanted.verifiedAt, lastVerifiedAt: wanted.verifiedAt })
    expect(after.platforms.at(-1)!.accessMethods[0]).toMatchObject({ password: '  caballo-Verde-77  ' })
    expect(isSaved(wanted, [after], [])).toBe(true)
  })

  it('una Wi-Fi va con las Wi-Fi, y no se pierde la contraseña de antes', () => {
    const wifi = secret({ service: 'Wifi de casa', user: '', password: 'casa1234' })
    const made = normalizeLocalVaultItem(wifiFrom(wifi, [])!) as WifiVaultItem
    expect([made.type, made.ssid, made.title, made.password]).toEqual(['WIFI', 'casa', 'Wifi de casa', 'casa1234'])
    expect(isSaved(wifi, [], [made])).toBe(true)
    const changed = normalizeLocalVaultItem(wifiFrom({ ...wifi, password: 'casa5678', note: 'La de arriba' }, [made])!) as WifiVaultItem
    expect([changed.id, changed.password, changed.customFields!.map(({ key, value }) => `${key}: ${value}`)]).toEqual([made.id, 'casa5678', ['Contraseña anterior: casa1234', 'Nota: La de arriba']])
    expect(isSaved({ ...wifi, password: 'casa5678', note: 'La de arriba' }, [], [changed as LocalVaultItem])).toBe(true)
    expect(wifiFrom(secret(), [])).toBe(null)
  })
})

describe('abrir el gestor con algo ya escrito', () => {
  it('solo entiende de qué es y con qué usuario', () => {
    expect(draftFromHash('#/nueva?servicio=Netflix&usuario=ane%40example.com&contrasena=perro123')).toEqual({ service: 'Netflix', user: 'ane@example.com' })
    expect(draftFromHash('#/nueva?servicio=%0A%E2%80%AENetflix')).toEqual({ service: 'Netflix', user: '' })
    expect(draftFromHash(`#/nueva?servicio=${'x'.repeat(500)}`)!.service.length).toBe(80)
    expect(draftFromHash('#/nueva')).toEqual({ service: '', user: '' })
    expect(draftFromHash('#/link/abc')).toBe(null)
    expect(draftFromHash('#/nuevas?servicio=Netflix')).toBe(null)
  })

  it('un papel llega con sus fechas, y lo que no es una fecha o un importe se queda fuera', () => {
    const paper = (query: string) => draftFromHash(`#/nueva?${query}`)!.item as unknown as Record<string, unknown>
    const invoice = paper('tipo=factura&titulo=Port%C3%A1til&tienda=Una+tienda&importe=899,90&fecha=2026-12-20&caduca=2029-12-20')
    expect([invoice.type, invoice.title, invoice.vendor, invoice.amount, invoice.purchaseDate, invoice.warrantyExpiry]).toEqual(['INVOICE', 'Portátil', 'Una tienda', '899,90', '2026-12-20', '2029-12-20'])
    const id = paper('tipo=documento&titulo=DNI&caduca=2031-05-03')
    expect([id.type, id.title, id.hasExpiry, id.expiryDate]).toEqual(['DOCUMENT', 'DNI', true, '2031-05-03'])
    expect(paper('tipo=contrato&titulo=Alquiler&caduca=2027-08-31').period).toBe('Hasta 2027-08-31')
    const wrong = paper('tipo=factura&titulo=X&importe=mucho&fecha=ayer&caduca=2029-99-99')
    expect([wrong.amount, wrong.purchaseDate, wrong.warrantyExpiry]).toEqual(['', '', ''])
    expect(draftFromHash('#/nueva?tipo=otra')!.item).toBe(undefined)
  })
})

// Los mismos ejemplos que en `tests/google/signups.test.ts` de Helen: los dos lados tienen que coincidir.
describe('en qué sitios hay cuenta', () => {
  const SALT = 'sal-de-prueba-0123456789'

  it('cada sitio tiene un nombre, el mismo aquí y en Helen', async () => {
    const same: Array<[string, string[]]> = [
      ['Figma', ['figma']],
      ['  Café Olé S.L. ', ['cafeolesl']],
      ['figma.com', ['figmacom', 'figma']],
      ['https://accounts.google.com/signin?x=1', ['accountsgooglecom', 'google']],
      ['Amazon.es', ['amazones', 'amazon']],
      ['mail.tienda.com.es', ['mailtiendacomes', 'tienda']],
      ['ane@ejemplo.eus', ['ejemploeus', 'ejemplo']],
      ['¿?', []],
    ]
    for (const [name, keys] of same) expect(accountKeys(name), name).toEqual(keys)
    expect(await printOf(SALT, 'figma')).toBe('c19f173b4a8e8501')
  })

  const identity = (): Identity => ({
    ...createIdentity('ane@example.com'),
    platforms: [
      createPlatform('Figma', { username: 'ane-secreta', notes: 'nota privada', accessMethods: [{ id: 'a', type: 'PASSWORD', password: 'caballo-Verde-77' }] }),
      { ...createPlatform('Solo Aquí'), isLocalOnly: true },
    ],
  })

  it('lo que sale son huellas: ni un nombre, usuario, correo ni contraseña', async () => {
    await tellHelen({ code: CODE, privateKey: 'privada', share: true, salt: SALT }, sitesOf([identity()]))
    const [{ url, init }] = box.calls
    expect([url, init.method]).toEqual([`${HELEN_ORIGIN}/api/vault`, 'PATCH'])
    expect(JSON.parse(String(init.body))).toEqual({ salt: SALT, known: [await printOf(SALT, 'figma')] })
    for (const private_ of ['figma', 'Figma', 'ane', 'example.com', 'caballo', 'nota', 'privada', 'solo']) expect(String(init.body)).not.toContain(private_)
  })

  it('sin permiso no sale nada, y al decir que no Helen olvida', async () => {
    await tellHelen({ code: CODE, privateKey: '' }, ['figma'])
    await tellHelen({ code: CODE, privateKey: '', share: false, salt: SALT }, ['figma'])
    expect(box.calls.length).toBe(0)
    await forgetInHelen({ code: CODE, privateKey: '' })
    expect([box.calls[0].init.method, JSON.parse(String(box.calls[0].init.body))]).toEqual(['DELETE', { known: true }])
  })

  it('la elección y la sal van con la conexión, y no salen más de 2.000', () => {
    const link = { code: CODE, privateKey: 'clave', share: false, salt: SALT }
    expect(linkFromItems([normalizeLocalVaultItem(itemFromLink(link))])).toEqual(link)
    const many = { ...createIdentity('a@b.es'), platforms: Array.from({ length: 2100 }, (_, i) => createPlatform(`sitio ${i}`)) }
    expect(sitesOf([many]).length).toBe(2000)
  })
})
