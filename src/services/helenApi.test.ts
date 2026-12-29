import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportKeyToJwkString, generateAsymmetricKeyPair } from '../crypto/asymmetric'
import { collectFromHelen, HELEN_ORIGIN } from './helen'
import { checkVerifiedAccount, sealVerifiedAccount, verifiedAccountRequest, type HelenPublicKey, type VerifiedAccount } from './helenApi'

const ACCOUNT: VerifiedAccount = {
  service: 'Netflix',
  user: 'ane@example.com',
  password: '  caballo-Verde-77  ',
  url: 'https://www.netflix.com/login',
  verifiedAt: '2026-12-29T20:00:00.000Z',
  note: 'Probada sin cookie',
}

async function vaultKeys(): Promise<{ publicKey: HelenPublicKey; privateKey: string }> {
  const pair = await generateAsymmetricKeyPair()
  const { kty, n, e } = await crypto.subtle.exportKey('jwk', pair.publicKey)
  return { publicKey: { kty: kty as 'RSA', n: n!, e: e! }, privateKey: await exportKeyToJwkString(pair.privateKey) }
}

afterEach(() => vi.unstubAllGlobals())

describe('API emisora del buzón de Helen', () => {
  it('sella una cuenta probada y Contras la abre con su url y su fecha', async () => {
    const { publicKey, privateKey } = await vaultKeys()
    const packet = await sealVerifiedAccount(publicKey, ACCOUNT)
    // Nada en claro de camino: ni servicio, ni usuario, ni contraseña, ni dirección.
    for (const plain of ['Netflix', 'ane@example.com', 'caballo', 'netflix.com']) {
      expect(JSON.stringify(packet)).not.toContain(plain)
    }
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ packets: [{ id: 'p1', ...packet }] })))
    const { secrets, broken } = await collectFromHelen({ code: `hlv_${'a'.repeat(75)}`, privateKey })
    expect(broken).toEqual([])
    expect(secrets).toEqual([{ id: 'p1', what: 'contraseña', ...ACCOUNT }])
  })

  it('prepara la petición al endpoint del buzón, solo sellada', async () => {
    const { publicKey } = await vaultKeys()
    const packet = await sealVerifiedAccount(publicKey, ACCOUNT)
    const { url, init } = verifiedAccountRequest('verificada-netflix', '2026-12-29T19:00:00.000Z', packet)
    expect(url).toBe(`${HELEN_ORIGIN}/api/vault`)
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('same-origin')
    expect(JSON.parse(String(init.body))).toEqual({ card: 'verificada-netflix', since: '2026-12-29T19:00:00.000Z', ...packet })
    expect(String(init.body)).not.toContain('caballo')
  })

  it('lo que Contras rechazaría al abrir no sale de aquí', async () => {
    const { publicKey } = await vaultKeys()
    const wrong: Array<Partial<VerifiedAccount>> = [
      { service: '' },
      { password: '   ' },
      { password: 'a\nb' },
      { url: 'http://www.netflix.com/login' },
      { url: 'javascript:alert(1)' },
      { verifiedAt: 'mañana' },
      { verifiedAt: new Date(Date.now() + 7 * 86_400_000).toISOString() },
      { note: 'x'.repeat(1001) },
    ]
    for (const change of wrong) {
      expect(() => checkVerifiedAccount({ ...ACCOUNT, ...change })).toThrow()
      await expect(sealVerifiedAccount(publicKey, { ...ACCOUNT, ...change })).rejects.toThrow()
    }
    await expect(sealVerifiedAccount({ kty: 'RSA', n: 'corta', e: 'AQAB' }, ACCOUNT)).rejects.toThrow('clave pública')
    expect(() => verifiedAccountRequest('../x', '2026-12-29T19:00:00.000Z', { key: 'AAAA', iv: 'AAAAAAAAAAAAAAAA', data: 'AAAA' })).toThrow()
    expect(() => verifiedAccountRequest('p1', 'ayer', { key: 'AAAA', iv: 'AAAAAAAAAAAAAAAA', data: 'AAAA' })).toThrow()
    expect(() => verifiedAccountRequest('p1', '2026-12-29T19:00:00.000Z', { key: 'no es base64!', iv: 'AAAAAAAAAAAAAAAA', data: 'AAAA' })).toThrow()
  })
})
