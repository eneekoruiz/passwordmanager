export interface ApiKeyEntry {
  id: string
  nombre: string
  descripcion: string
  valor: string
}

export interface FileAttachment {
  id: string
  name: string
  size: number
  mimeType: string
  uploadedAt: string
  /** Trozos subidos a la nube. Cero: solo está en el dispositivo donde se guardó. */
  chunks: number
  role?: 'front' | 'back' | 'main'
  /**
   * Llave propia del archivo (AES-256 en base64). Va dentro de la bóveda, cifrada con ella, así que el archivo se
   * sigue abriendo aunque cambie la contraseña maestra. Los antiguos no la llevan: se cifraron con la clave maestra.
   */
  key?: string
  /** Una tarjeta escaneada: recortada, enderezada y sin fondo. */
  isScan?: boolean
  /** Escaneada, pero con los números tapados mientras no se pide verlos. */
  isMasked?: boolean
}

export interface CustomFieldEntry {
  id: string
  key: string
  value: string
  protected?: boolean
  type?: 'text' | 'password' | 'textarea' | 'select'
  options?: string[]
}

export interface PasswordHistoryEntry {
  id: string
  password: string
  changedAt: string
}

export type VaultItemType = 'ACCOUNT' | 'WIFI' | 'SOFTWARE_LICENSE' | 'FINANCE' | 'SECURE_NOTE' | 'DOCUMENT' | 'PAPERWORK' | 'INVOICE'
export type LocalVaultItemType = Exclude<VaultItemType, 'ACCOUNT'>
export type VaultGroupMode = 'identity' | 'platform' | 'local'
export type SortMode = 'alpha-asc' | 'alpha-desc' | 'created-desc' | 'created-asc' | 'access-desc' | 'usage-desc'
export type AuthMethod = 'PASSWORD' | 'SSO' | 'PASSKEY' | 'MAGIC_LINK'
export type SsoProvider = string
export type TwoFactorType = 'NONE' | 'PIN' | 'TOTP' | 'SMS' | 'EMAIL'
export type WifiSecurityType = 'WPA2' | 'WPA3' | 'WEP' | 'OPEN' | 'OTHER'

export interface TwoFactorConfig {
  id: string
  type: TwoFactorType
  pin?: string | null
  secret?: string | null
  authenticatorApp?: string | null
  phone?: string | null
}

export interface PasswordAccessMethod {
  id: string
  type: 'PASSWORD'
  password: string
}

export interface SsoAccessMethod {
  id: string
  type: 'SSO'
  providers: SsoProvider[]
  email: string | null
}

export interface PasskeyAccessMethod {
  id: string
  type: 'PASSKEY'
}

export interface MagicLinkAccessMethod {
  id: string
  type: 'MAGIC_LINK'
  email: string | null
}

export type AccountAccessMethod =
  | PasswordAccessMethod
  | SsoAccessMethod
  | PasskeyAccessMethod
  | MagicLinkAccessMethod

export interface BaseVaultItem {
  id: string
  type: VaultItemType
  title: string
  categoryId?: string | null
  categoryLabel?: string | null
  section?: string | null
  createdAt: string
  updatedAt: string
  isLocalOnly?: boolean
  sensitive?: boolean
  customFields?: CustomFieldEntry[]
  attachments?: FileAttachment[]
  accessCount?: number
  lastAccessedAt?: string
  tags?: string[]
}

export type VaultDiffStatus = 'added' | 'modified' | 'deleted' | 'conflict'

export interface VaultDiffItem {
  id: string
  title: string
  subtitle?: string
  type: VaultItemType
  status: VaultDiffStatus
  localUpdatedAt?: string
  cloudUpdatedAt?: string
  localData?: any
  cloudData?: any
}

export interface SyncDiffResult {
  hasChanges: boolean
  diffs: VaultDiffItem[]
  cloudIdentities: any[]
  cloudLocalItems: any[]
}

export interface LocalCategory {
  id: string
  label: string
  type: LocalVaultItemType
  custom?: boolean
  createdAt?: string
  updatedAt?: string
  parentId?: string | null
  isLocalOnly?: boolean
}

export interface AccountVaultItem extends BaseVaultItem {
  type: 'ACCOUNT'
  /** Nombre de plataforma: Amazon, GitHub, Stripe, etc. */
  name: string
  /** Dirección de acceso tal como vino al importar (Apple/Google). Opcional: las bóvedas antiguas no la tienen. */
  url?: string
  username: string
  accessMethods: AccountAccessMethod[]
  hardwareKey: boolean
  fullName: string | null
  birthDate: string | null
  accountCreatedAt: string | null
  linkedPhone: string | null
  twoFactorAuth: TwoFactorConfig | string | null
  twoFactorAuths?: TwoFactorConfig[]
  notes?: string
  apiKeys?: ApiKeyEntry[]
  recoveryCodes?: string
  customFields?: CustomFieldEntry[]
  attachments?: FileAttachment[]
  passwordHistory?: PasswordHistoryEntry[]
  sensitive?: boolean
  ignoreWeakPasswordWarning?: boolean
  ignoreExposedPasswordWarning?: boolean
  lastVerifiedAt?: string
  lastVerifiedDate?: string
  lastUpdatedDate?: string
  /** Cuándo confirmó una persona, desde Contras 2, que la contraseña funciona. El Autopilot no la toca. */
  checkedAt?: string
  exposedBreachCount?: number | null
  lastExposedCheckAt?: string
  isOrphan?: boolean
  orphanReason?: string
  autoVerified?: boolean
  autoVerifiedAt?: string
  autoVerificationLog?: string
  requiresManualVerification?: boolean
  manualVerificationReason?: string
}

/** Plataforma concreta dentro de una identidad: Amazon, Netflix, GitHub, etc. */
export type Platform = AccountVaultItem

/**
 * Alias temporal para componentes de credencial existentes.
 * La UI ya edita plataformas como unidad de credencial Identity-First.
 */
export type Account = Platform

export interface WifiVaultItem extends BaseVaultItem {
  type: 'WIFI'
  ssid: string
  password: string | null
  securityType: WifiSecurityType
}

export interface SoftwareLicenseVaultItem extends BaseVaultItem {
  type: 'SOFTWARE_LICENSE'
  softwareName: string
  licenseKey: string
}

export interface FinanceVaultItem extends BaseVaultItem {
  type: 'FINANCE'
  cardNumber: string
  pin: string | null
  cvv: string | null
  expiry: string | null
  /** Desde cuándo vale la de ahora. */
  validFrom?: string | null
  /** Las que ha sustituido el banco. */
  pastVersions?: PastDocumentVersion[]
}

export interface SecureNoteVaultItem extends BaseVaultItem {
  type: 'SECURE_NOTE'
  markdown: string
}

export interface PastDocumentVersion {
  id: string
  expiryDate: string | null
  attachments: FileAttachment[]
  replacedAt: string
  /** Desde cuándo valía. */
  validFrom?: string | null
  /** En las tarjetas del banco, el número que tenía. */
  cardNumber?: string
}

export type DocumentTemplateType = 'DNI' | 'PASSPORT' | 'DRIVING_LICENSE' | 'CUSTOM'

export interface DocumentVaultItem extends BaseVaultItem {
  type: 'DOCUMENT'
  documentTemplate?: DocumentTemplateType
  hasExpiry: boolean
  expiryDate: string | null
  /** Desde cuándo vale el de ahora. */
  validFrom?: string | null
  pastVersions?: PastDocumentVersion[]
}

export interface PastPaperworkVersion {
  id: string
  period: string
  attachments: FileAttachment[]
  replacedAt: string
}

export interface PaperworkVaultItem extends BaseVaultItem {
  type: 'PAPERWORK'
  period: string
  pastVersions?: PastPaperworkVersion[]
}

export interface InvoiceVaultItem extends BaseVaultItem {
  type: 'INVOICE'
  amount?: string
  currency?: string
  purchaseDate?: string
  warrantyExpiry?: string
  vendor?: string
}

export type LocalVaultItem =
  | WifiVaultItem
  | SoftwareLicenseVaultItem
  | FinanceVaultItem
  | SecureNoteVaultItem
  | DocumentVaultItem
  | PaperworkVaultItem
  | InvoiceVaultItem

export type VaultItem = AccountVaultItem | LocalVaultItem

/** Identidad de primer nivel, normalmente un correo electronico. */
export interface Identity {
  id: string
  email: string
  platforms: Platform[]
  createdAt: string
  updatedAt: string
}

/** Estado completo de la bóveda en memoria (nunca persistido en texto plano) */
export interface VaultData {
  identities: Identity[]
  localItems: LocalVaultItem[]
  localCategories?: LocalCategory[]
}

