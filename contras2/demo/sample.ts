/** Una cartera inventada, con algo de cada cosa. */
import type { FileAttachment, Identity, LocalCategory, LocalVaultItem, Platform, SyncDiffResult } from '../../src/types'
import { createIdentity, createPlatform } from '../../src/utils/identity'
import { createKind, type Kind } from '../../src/core/local'
import { scan } from './scans'

const DAY = 86_400_000
const at = (days: number) => new Date(Date.now() + days * DAY)
const ago = (days: number) => at(-days).toISOString()
const day = (days: number) => at(days).toISOString().slice(0, 10)

const password = (value: string): Platform['accessMethods'] => [{ id: `p-${value}`, type: 'PASSWORD', password: value }]
const totp = (secret: string): Platform['twoFactorAuths'] => [{ id: `t-${secret}`, type: 'TOTP', secret }]

function account(name: string, username: string, days: number, extra: Partial<Platform> = {}): Platform {
  return {
    ...createPlatform(name, { username, createdAt: ago(days + 200), ...extra }),
    lastAccessedAt: ago(days),
    accessCount: Math.max(1, 40 - days),
    checkedAt: ago(days + 1),
    ...extra,
  }
}

export function sampleIdentities(): Identity[] {
  const personal = 'ane.etxeberria@example.com'
  const work = 'ane@estudio.example'
  const old = 'anetxu2009@example.com'
  return [
    {
      ...createIdentity(personal),
      platforms: [
        account('Amazon', personal, 2, { accessMethods: password('Txori-Beltza_2048'), twoFactorAuths: totp('JBSWY3DPEHPK3PXP'), linkedPhone: '600 000 000', recoveryCodes: '4471-0092\n8813-5520\n1096-7734', tags: ['compras'] }),
        account('Netflix', personal, 5, { accessMethods: password('palomitas'), fullName: 'Ane Etxeberria', checkedAt: undefined }),
        account('Spotify', 'ane.etxe', 1, { accessMethods: password('m8#Vinilo-Azul!22') }),
        account('Instagram', 'ane.etxe', 0, { accessMethods: password('Kontxa!Itsaso_91'), exposedBreachCount: 3 }),
        account('Google', personal, 0, { accessMethods: password('w7Rk-Haizea-Orrazi-55-Lur'), twoFactorAuths: totp('KRSXG5CTMVRXEZLU') }),
        account('BBVA', '00000000T', 12, { accessMethods: password('Zubi*Berri*7731'), sensitive: true }),
        account('Glovo', personal, 20, { accessMethods: [{ id: 's1', type: 'SSO', providers: ['Google'], email: personal }] }),
        account('Renfe', personal, 34, { accessMethods: password('Tren&Mendi-4410') }),
        account('Steam', 'etxe_ane', 9, { accessMethods: password('q9!Dado.Verde.70'), twoFactorAuths: totp('MFRGGZDFMZTWQ2LK') }),
        account('Panadería Ogi Berri', 'ane', 60, { accessMethods: password('ogia-egunero-3-Labean') }),
      ],
    },
    {
      ...createIdentity(work),
      platforms: [
        account('GitHub', 'ane-etxe', 0, {
          accessMethods: password('Rama_Principal-88%'),
          twoFactorAuths: totp('NBSWY3DPO5XXE3DE'),
          apiKeys: [{ id: 'k1', nombre: 'Token de despliegue', descripcion: '', valor: 'ejemplo-token-1234' }],
          notes: 'La llave física de repuesto está en el cajón del estudio.',
        }),
        account('Figma', work, 3, { accessMethods: [{ id: 's2', type: 'SSO', providers: ['Google'], email: work }] }),
        account('Stripe', work, 7, { accessMethods: password('Cobro#Seguro-616'), twoFactorAuths: totp('ONSWG4TFORSXG5BR') }),
        account('Notion', work, 4, { accessMethods: [{ id: 'm1', type: 'MAGIC_LINK', email: work }] }),
        account('Vercel', 'ane-etxe', 6, { accessMethods: [{ id: 'k2', type: 'PASSKEY' }] }),
      ],
    },
    {
      ...createIdentity(old),
      platforms: [account('Duolingo', 'anetxu', 90, { accessMethods: password('Buho-Verde-2009!') }), account('Discord', 'anetxu', 45, { accessMethods: password('Sala_Nagusia*31') })],
    },
  ]
}

const folder = (id: string, label: string): LocalCategory => ({ id, label, type: 'SECURE_NOTE', custom: true, createdAt: ago(300), updatedAt: ago(300) })
export const sampleFolders = (): LocalCategory[] => [folder('casa', 'Casa'), folder('uni', 'Uni'), folder('viajes', 'Viajes')]

const thing = (kind: Kind, id: string, days: number, fields: object, place?: string): LocalVaultItem =>
  ({ ...createKind(kind), id, createdAt: ago(days + 120), lastAccessedAt: ago(days), accessCount: 30 - (days % 30), ...(place ? { categoryId: place } : {}), ...fields }) as unknown as LocalVaultItem

export function sampleItems(): LocalVaultItem[] {
  return [
    thing('WIFI', 'wifi', 3, { title: 'Casa', ssid: 'Etxea 5G', password: 'Sagardo-Kupela-88' }, 'casa'),
    thing('SECURE_NOTE', 'nota', 8, { title: 'Alarma del estudio', markdown: '# Alarma del estudio\nTienes 30 segundos desde que abres.\n- [x] Código nuevo desde marzo\n- [ ] Cambiar la pila del mando\n- Si salta, llamar a **Miren**' }, 'casa'),
    thing('INVOICE', 'ticket', 40, { title: 'Portátil', vendor: 'Informática Gros', amount: '1249.90', currency: 'EUR', purchaseDate: day(-420), warrantyExpiry: day(675) }, 'casa'),
    thing('PAPERWORK', 'matricula', 70, { title: 'Matrícula', period: '2026/2027', pastVersions: [{ id: 'm25', period: '2025/2026', attachments: [], replacedAt: ago(440) }] }, 'uni'),
    thing('API_KEY', 'api', 1, { title: 'Pruebas', softwareName: 'OpenAI', licenseKey: 'ejemplo-no-es-una-clave-7Q2f' }, 'uni'),
    thing('SOFTWARE_LICENSE', 'licencia', 95, { title: 'Editor de vídeo', softwareName: 'Editor de vídeo', licenseKey: 'EJEM-PLO4-8821-ZXCV' }),
    thing('DOCUMENT', 'pasaporte', 25, { title: 'Pasaporte', documentTemplate: 'PASSPORT', hasExpiry: true, expiryDate: day(38), validFrom: day(-3614) }, 'viajes'),
  ]
}

/** Las que se han escaneado. Tardan un momento: hay que dibujarlas y cifrarlas. */
export async function scannedItems(): Promise<LocalVaultItem[]> {
  await document.fonts.ready
  const past = (id: string, picture: FileAttachment, validFrom: string, expiryDate: string, replacedAt: string) => ({ id, attachments: [picture], validFrom, expiryDate, replacedAt: `${replacedAt}T10:00:00.000Z` })
  return [
    thing('DOCUMENT', 'dni', 2, {
      title: 'DNI',
      documentTemplate: 'DNI',
      validFrom: '2026-03-09',
      hasExpiry: true,
      expiryDate: '2036-03-09',
      attachments: [await scan('dni2026', 'DNI', 'front')],
      pastVersions: [
        past('dni-2', await scan('dni2021', 'DNI', 'front'), '2021-03-02', '2026-03-02', '2026-03-09'),
        past('dni-1', await scan('dni2016', 'DNI', 'front'), '2016-02-18', '2021-02-18', '2021-03-02'),
      ],
    }),
    thing('DOCUMENT', 'familia', 14, {
      title: 'Familia numerosa',
      documentTemplate: 'CUSTOM',
      validFrom: '2025-05-20',
      hasExpiry: true,
      expiryDate: '2030-05-20',
      attachments: [await scan('family2025', 'Familia numerosa', 'front')],
      pastVersions: [past('familia-1', await scan('family2014', 'Familia numerosa', 'front'), '2014-09-01', '2019-09-01', '2019-09-01')],
    }),
    thing('DOCUMENT', 'biblioteca', 6, { title: 'Biblioteca', documentTemplate: 'CUSTOM', attachments: [await scan('library', 'Biblioteca', 'front'), await scan('libraryBack', 'Biblioteca', 'back')] }),
    thing('DOCUMENT', 'rocodromo', 11, { title: 'Rocódromo Harkaitz', documentTemplate: 'CUSTOM', hasExpiry: true, expiryDate: day(210), attachments: [await scan('climbing', 'Rocódromo Harkaitz', 'front')] }),
    thing('FINANCE', 'banco', 4, { title: 'Kutxa Zero', cardNumber: '4000000000000002', cvv: '000', pin: '0000', expiry: '08/29', attachments: [await scan('card', 'Kutxa Zero', 'front', true)] }),
  ]
}

export function sampleChanges(identities: Identity[]): SyncDiffResult {
  const [amazon, netflix, spotify] = identities[0].platforms
  const change = (platform: Platform, status: 'conflict' | 'deleted' | 'added') => ({ id: platform.id, title: platform.name, subtitle: platform.username, type: 'ACCOUNT' as const, status, localUpdatedAt: ago(1), cloudUpdatedAt: status === 'deleted' ? undefined : ago(0.2) })
  return { hasChanges: true, diffs: [change(amazon, 'conflict'), change(netflix, 'deleted'), change(spotify, 'added')], cloudIdentities: [], cloudLocalItems: [] }
}
