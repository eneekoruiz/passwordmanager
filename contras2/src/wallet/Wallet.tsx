import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import { HELEN_ITEM_ID, draftFromHash } from '../../../src/services/helen'
import type { Identity, LocalCategory, LocalVaultItem, SortMode } from '../../../src/types'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { LOCAL_IDENTITY_EMAIL, identityMatchesEmail } from '../../../src/utils/identity'
import { searchAccounts, sortAccounts, toWalletAccounts, type WalletAccount } from '../../../src/core/account'
import { createKind, folderTree, needsAttention, searchLocal, sortLocal, type Kind } from '../../../src/core/local'
import { reviewAccounts } from '../../../src/core/review'
import { forgetPictures } from '../../../src/core/files/pictures'
import { useDraftFiles } from '../../../src/core/files/useDraftFiles'
import { useFileUploads } from '../../../src/core/files/useFiles'
import { allFiles } from '../../../src/core/files/walk'
import type { AccountTarget } from '../forms/AccountEditor'
import type { LocalTarget } from '../forms/LocalEditor'
import { useCloudSync } from '../hooks/useCloudSync'
import { useTravelMode } from '../hooks/useTravelMode'
import { EmptyPocket, Pocket } from '../objects/Pocket'
import type { ScanPurpose } from '../scan/Scanner'
import { BackIcon, ChevronIcon, PlusIcon, ShareIcon, TrashIcon } from '../ui/icons'
import { Confirm } from '../ui/Sheet'
import { AddSheet } from './AddSheet'
import { NewFolderSheet, NewIdentitySheet } from './CreateSheets'
import { accountEntry, localEntry, type Entry } from './entry'
import { Folders } from './Folders'
import { Empty, Header, SORTS, Search } from './Header'
import { MenuButton } from './MenuButton'
import { Nav, type Section } from './Nav'
import { Stack } from './Stack'

// Lo que no hace falta para ver la cartera se descarga al abrirlo.
const loaders = { account: () => import('../forms/AccountEditor'), local: () => import('../forms/LocalEditor'), scan: () => import('../scan/Scanner'), menu: () => import('../settings/MenuSheet'), share: () => import('../share/ShareSheet') }
const AccountEditor = lazy(loaders.account)
const LocalEditor = lazy(loaders.local)
const Scanner = lazy(loaders.scan)
const MenuSheet = lazy(loaders.menu)
const ShareSheet = lazy(loaders.share)
const LinksSheet = lazy(() => import('../share/LinksSheet'))
const ImportSheet = lazy(() => import('../settings/ImportSheet'))
const ReconcileSheet = lazy(() => import('../settings/ReconcileSheet'))
const ConflictSheet = lazy(() => import('../settings/ConflictSheet'))
const HelenInbox = lazy(() => import('../../../src/components/Helen').then((m) => ({ default: m.HelenInbox })))
const AutopilotModal = lazy(() => import('../../../src/components/AutopilotModal').then((m) => ({ default: m.AutopilotModal })))
const InboxModal = lazy(() => import('../../../src/components/InboxModal').then((m) => ({ default: m.InboxModal })))

const SORT_KEY = 'contras.sortMode'
type Filter = 'change' | 'check' | 'expiring' | null
type Overlay =
  | { kind: 'add' | 'menu' | 'inbox' | 'import' | 'reconcile' | 'identity' | 'autopilot' | 'received' }
  | { kind: 'folder'; parentId: string | null }
  | { kind: 'share'; name: string; accounts: WalletAccount[]; isBundle: boolean }
  | { kind: 'delete-identity'; identity: Identity }
  | { kind: 'delete-folder'; folder: LocalCategory }

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
export const identityName = (identity: Pick<Identity, 'email'>) => (identity.email === LOCAL_IDENTITY_EMAIL ? 'Sin correo' : identity.email)

export default function Wallet() {
  const vault = useVault()
  const { showToast } = useToast()
  const cloud = useCloudSync()
  const travel = useTravelMode()
  const files = useDraftFiles()
  useFileUploads()
  // Al bloquear no queda ninguna foto descifrada en memoria.
  useEffect(() => forgetPictures, [])
  // Con la cartera ya a la vista, se va trayendo lo que se suele tocar después.
  useEffect(() => {
    const timer = window.setTimeout(() => Object.values(loaders).forEach((load) => void load().catch(() => {})), 1800)
    return () => window.clearTimeout(timer)
  }, [])

  // ---- Dónde estamos --------------------------------------------------------------------
  const [section, setSection] = useState<Section>('accounts')
  const [identityId, setIdentityId] = useState<string | null>(null)
  const [folderId, setFolderId] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>(null)
  const [query, setQuery] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>(() => SORTS.find((sort) => sort.mode === window.localStorage.getItem(SORT_KEY))?.mode ?? 'alpha-asc')

  // ---- Qué hay delante ------------------------------------------------------------------
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [accountForm, setAccountForm] = useState<AccountTarget | null>(null)
  const [localForm, setLocalForm] = useState<LocalTarget | null>(null)
  const [scan, setScan] = useState<ScanPurpose | null>(null)
  const [request, setRequest] = useState<string | null>(null)
  const [isCardOpen, setIsCardOpen] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const isCovered = Boolean(overlay || accountForm || localForm || scan || cloud.conflict || vault.isPromptingMasterPassword)
  const dismiss = useCallback(() => setOverlay(null), [])

  // ---- Lo guardado ----------------------------------------------------------------------
  // En modo viaje lo sensible ni se enseña ni se cuenta.
  const identities = useMemo(
    () => (travel.isOn ? vault.identities.map((identity) => ({ ...identity, platforms: identity.platforms.filter((platform) => !platform.sensitive) })) : vault.identities),
    [vault.identities, travel.isOn],
  )
  const items = useMemo(() => vault.localItems.filter((item) => item.id !== HELEN_ITEM_ID && !(travel.isOn && item.sensitive)), [vault.localItems, travel.isOn])
  const folders = vault.localCategories
  const accounts = useMemo(() => toWalletAccounts(identities), [identities])
  const review = useMemo(() => reviewAccounts(accounts), [accounts])
  const expiring = useMemo(() => items.filter((item) => needsAttention(item)), [items])

  const identity = identities.find((item) => item.id === identityId) ?? null
  const folder = folders.find((item) => item.id === folderId) ?? null

  const entries = useMemo<Entry[]>(() => {
    if (section === 'local') {
      const inside = folder && folderTree(folders, folder.id)
      const chosen = filter === 'expiring' ? expiring : inside ? items.filter((item) => inside.has(item.categoryId ?? '')) : items
      return sortLocal(searchLocal(chosen, query), sortMode).map(localEntry)
    }
    let chosen = accounts
    if (section === 'identities') chosen = accounts.filter((account) => account.identityId === identityId)
    else if (filter === 'change') chosen = accounts.filter((account) => review.problems.has(account.id))
    else if (filter === 'check') chosen = accounts.filter((account) => review.unchecked.has(account.id))
    const found = sortAccounts(searchAccounts(chosen, query), sortMode).map(accountEntry)
    // Desde Cuentas se busca en todo: también en lo local.
    return section === 'accounts' && !filter && query.trim() ? [...found, ...sortLocal(searchLocal(items, query), sortMode).map(localEntry)] : found
  }, [section, folder, folders, filter, expiring, items, query, sortMode, accounts, identityId, review])

  const folderNameOf = useCallback((entry: Entry) => folders.find((item) => item.id === entry.item?.categoryId)?.label ?? null, [folders])

  // ---- Moverse ---------------------------------------------------------------------------
  const go = useCallback((next: Section) => {
    setSection(next)
    setIdentityId(null)
    setFolderId(null)
    setFilter(null)
    setQuery('')
  }, [])

  const changeSort = (mode: SortMode) => {
    setSortMode(mode)
    window.localStorage.setItem(SORT_KEY, mode)
  }

  /** Lo recién guardado se abre, esté donde esté. */
  const showAccount = (id: string, ownerId: string) => {
    if (!(section === 'identities' && identityId === ownerId)) go('accounts')
    setQuery('')
    setFilter(null)
    setRequest(id)
  }
  const showItem = (item: LocalVaultItem) => {
    if (!(section === 'local' && folder && item.categoryId && folderTree(folders, folder.id).has(item.categoryId))) go('local')
    setQuery('')
    setFilter(null)
    setRequest(item.id)
  }

  const createAccount = (name = '', username = '', email = '') => {
    dismiss()
    const owner = identities.find((item) => identityMatchesEmail(item, email))
    setAccountForm({ mode: 'create', identityId: owner?.id ?? identity?.id ?? identities.find((item) => item.platforms.length > 0)?.id ?? identities[0]?.id ?? null, newEmail: owner ? '' : email, name, username })
  }
  const createItem = (kind: Kind, draft?: LocalVaultItem) => {
    dismiss()
    const item = draft ?? createKind(kind)
    setLocalForm({ mode: 'create', item: folder ? { ...item, categoryId: folder.id, categoryLabel: folder.label } : item })
  }
  const edit = (entry: Entry) => {
    if (entry.account) setAccountForm({ mode: 'edit', account: entry.account })
    else setLocalForm({ mode: 'edit', item: entry.item })
  }
  const share = (account: WalletAccount) => setOverlay({ kind: 'share', name: account.name, accounts: [account], isBundle: false })

  // Helen puede abrir la app con algo ya escrito (`#/nueva?…`).
  useEffect(() => {
    const draft = draftFromHash(window.location.hash)
    if (!draft) return
    window.history.replaceState(null, '', window.location.pathname)
    if (draft.item) createItem(draft.item.type, draft.item)
    else createAccount(draft.service, draft.user.includes('@') ? '' : draft.user, draft.user.includes('@') ? draft.user : '')
    // Solo al entrar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const { hasUnsyncedChanges, logoutProfile } = vault
  useEffect(() => {
    if (isCovered) return
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof Element && event.target.matches('input, textarea, select')
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'n') setOverlay({ kind: 'add' })
      else if (event.key === 'l' && !hasUnsyncedChanges) logoutProfile()
      else if (event.key === '1') go('accounts')
      else if (event.key === '2') go('identities')
      else if (event.key === '3') go('local')
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isCovered, go, hasUnsyncedChanges, logoutProfile])

  const run = async (work: () => Promise<unknown>, done: string, failed: string) => {
    setIsBusy(true)
    try {
      await work()
      showToast(done, 'success')
      dismiss()
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, failed), 'error')
    }
    setIsBusy(false)
  }

  // ---- Cabeceras --------------------------------------------------------------------------
  const status = travel.isOn ? 'Modo viaje' : cloud.status
  const menu = <MenuButton state={cloud.state} status={cloud.status} onOpen={() => setOverlay({ kind: 'menu' })} />
  const search = { query, onQuery: setQuery, sortMode, onSort: changeSort, isCovered }
  const back = (label: string, onBack: () => void) => (
    <button type="button" className="c2-back" onClick={onBack}>
      <BackIcon />
      {label}
    </button>
  )
  const notice = (text: string, target: Filter) => (
    <button type="button" className="c2-notice" onClick={() => setFilter(target)}>
      <span />
      {text}
      <ChevronIcon />
    </button>
  )
  const nothing = query.trim() ? <Empty title="Nada con ese nombre" text={`No hay nada que se llame «${query.trim()}».`} action="Borrar la búsqueda" onAction={() => setQuery('')} /> : null

  const views = {
    accounts: () => {
      const all = plural(accounts.length, 'cuenta', 'cuentas')
      if (filter === 'change' || filter === 'check') {
        const isChange = filter === 'change'
        return {
          header: (
            <Header
              lead={back('Cuentas', () => setFilter(null))}
              title={isChange ? 'Por cambiar' : 'Por comprobar'}
              note={isChange ? 'Contraseñas filtradas, débiles o repetidas.' : 'Nadie ha comprobado que estas contraseñas funcionen.'}
            />
          ),
          empty: <Empty title="Todo en orden" text={isChange ? 'No queda ninguna contraseña por cambiar.' : 'Ya las has comprobado todas.'} action="Volver" onAction={() => setFilter(null)} />,
        }
      }
      return {
        header: (
          <Header title="Cuentas" note={status ? `${all}. ${status}` : all} aside={menu}>
            {accounts.length + items.length > 0 && <Search {...search} placeholder="Buscar en todo" />}
            {review.problems.size > 0 && !query && notice(plural(review.problems.size, 'contraseña por cambiar', 'contraseñas por cambiar'), 'change')}
          </Header>
        ),
        empty: nothing ?? (
          <Empty
            title="Aún no hay tarjetas"
            text="Guarda tu primera cuenta y aparecerá aquí como una tarjeta."
            action="Añadir cuenta"
            onAction={() => createAccount()}
            other={{ label: 'Traerlas de otro gestor', onSelect: () => setOverlay({ kind: 'import' }) }}
          />
        ),
      }
    },
    identities: () => ({
      header: identity && (
        <Header lead={back('Identidades', () => setIdentityId(null))} title={identityName(identity)} note={plural(identity.platforms.length, 'cuenta', 'cuentas')}>
          <div className="c2-pills">
            <button type="button" className="c2-pill" onClick={() => createAccount()}>
              <PlusIcon />
              Añadir cuenta
            </button>
            {identity.platforms.length > 0 && (
              <button
                type="button"
                className="c2-round is-small"
                aria-label="Compartir esta identidad"
                title="Compartir"
                onClick={() => setOverlay({ kind: 'share', name: identityName(identity), accounts: accounts.filter((account) => account.identityId === identity.id), isBundle: true })}
              >
                <ShareIcon />
              </button>
            )}
            <button type="button" className="c2-round is-small" aria-label="Borrar esta identidad" title="Borrar" onClick={() => setOverlay({ kind: 'delete-identity', identity })}>
              <TrashIcon />
            </button>
          </div>
          {identity.platforms.length > 6 && <Search {...search} placeholder="Buscar en esta identidad" />}
        </Header>
      ),
      empty: nothing ?? <Empty title="Tarjetero vacío" text="Las cuentas en las que te registras con este correo van aquí." action="Añadir cuenta" onAction={() => createAccount()} />,
    }),
    local: () => {
      const inside = folder ? folders.filter((item) => item.parentId === folder.id) : folders.filter((item) => !item.parentId || !folders.some((other) => other.id === item.parentId))
      const parent = folder && folders.find((item) => item.id === folder.parentId)
      const title = filter === 'expiring' ? 'Caducan pronto' : (folder?.label ?? 'Local')
      return {
        header: (
          <Header
            lead={filter ? back('Local', () => setFilter(null)) : folder ? back(parent?.label ?? 'Local', () => setFolderId(parent?.id ?? null)) : undefined}
            title={title}
            note={filter ? 'Ya han caducado o les queda poco.' : folder ? plural(entries.length, 'cosa', 'cosas') : 'Notas, redes, tarjetas, documentos y tickets.'}
            aside={!folder && !filter && menu}
          >
            {!filter && items.length > 0 && <Search {...search} placeholder={folder ? `Buscar en ${folder.label}` : 'Buscar en local'} />}
            {!filter && !folder && !query && expiring.length > 0 && notice(plural(expiring.length, 'cosa caduca pronto', 'cosas caducan pronto'), 'expiring')}
            {!filter && !query && (
              <Folders
                folders={inside}
                contentsOf={(id) => {
                  const ids = folderTree(folders, id)
                  return items.filter((item) => ids.has(item.categoryId ?? '')).map(localEntry)
                }}
                onOpen={setFolderId}
                onCreate={() => setOverlay({ kind: 'folder', parentId: folder?.id ?? null })}
                onDelete={folder ? () => setOverlay({ kind: 'delete-folder', folder }) : undefined}
              />
            )}
          </Header>
        ),
        empty: nothing ?? (
          <Empty
            title={folder ? 'Carpeta vacía' : 'Aquí van tus otras cosas'}
            text={folder ? 'Guarda aquí una nota, un ticket o lo que quieras.' : 'La clave del Wi-Fi, el DNI, un ticket con garantía, una nota que no debe ver nadie…'}
            action="Añadir algo"
            onAction={() => setOverlay({ kind: 'add' })}
            other={{ label: 'Escanear mis tarjetas', onSelect: () => setScan({ as: 'new', folder }) }}
          />
        ),
      }
    },
  }

  const view = views[section]()
  const pockets = identities.filter((item) => item.email !== LOCAL_IDENTITY_EMAIL || item.platforms.length > 0)

  return (
    <div className="c2-app">
      <main>
        {section === 'identities' && !identity ? (
          <div className="c2-scroller">
            <div className="c2-column is-page">
              <div className="c2-header">
                <Header title="Identidades" note="Cada correo con el que te registras, con sus cuentas." aside={menu} />
              </div>
              <div className="c2-pockets">
                {pockets.map((item) => (
                  <Pocket
                    key={item.id}
                    title={identityName(item)}
                    note={plural(item.platforms.length, 'cuenta', 'cuentas')}
                    accounts={accounts.filter((account) => account.identityId === item.id)}
                    onOpen={() => setIdentityId(item.id)}
                  />
                ))}
                <EmptyPocket title="Nueva identidad" note="Otro correo tuyo" onCreate={() => setOverlay({ kind: 'identity' })} />
              </div>
            </div>
          </div>
        ) : (
          <Stack
            key={`${section} ${identityId} ${folderId} ${filter}`}
            entries={entries}
            header={view.header}
            empty={view.empty}
            review={review}
            folderNameOf={folderNameOf}
            request={request}
            onRequestDone={() => setRequest(null)}
            onOpenChange={setIsCardOpen}
            isCovered={isCovered}
            onEdit={edit}
            onShare={share}
            onScan={(item, as) => setScan({ as, item })}
          />
        )}
      </main>
      <Nav section={section} onSection={go} onAdd={() => setOverlay({ kind: 'add' })} isHidden={isCardOpen} />

      {/* Cada pieza que se descarga espera por su cuenta: así no deja a medias la hoja que se está cerrando. */}
      <AnimatePresence>
        {overlay?.kind === 'add' && (
          <AddSheet
            key="add"
            onClose={dismiss}
            onAccount={() => createAccount()}
            onIdentity={() => setOverlay({ kind: 'identity' })}
            onItem={createItem}
            onScan={() => {
              dismiss()
              setScan({ as: 'new', folder })
            }}
            onFolder={() => setOverlay({ kind: 'folder', parentId: folder?.id ?? null })}
            onImport={() => setOverlay({ kind: 'import' })}
          />
        )}
        {overlay?.kind === 'identity' && (
          <NewIdentitySheet
            key="identity"
            onClose={dismiss}
            onCreated={(created) => {
              dismiss()
              go('identities')
              setIdentityId(created.id)
            }}
          />
        )}
        {overlay?.kind === 'folder' && (
          <NewFolderSheet
            key="folder"
            folders={folders}
            parentId={overlay.parentId}
            onClose={dismiss}
            onCreated={(created) => {
              dismiss()
              if (section !== 'local') go('local')
              setFolderId(created.id)
            }}
          />
        )}
        {overlay?.kind === 'delete-identity' && (
          <Confirm
            key="delete-identity"
            title={`¿Borrar ${identityName(overlay.identity)}?`}
            text={
              overlay.identity.platforms.length > 0
                ? `Se borran también sus ${plural(overlay.identity.platforms.length, 'cuenta', 'cuentas')} con sus contraseñas. No se puede deshacer.`
                : 'No tiene ninguna cuenta dentro.'
            }
            action={overlay.identity.platforms.length > 0 ? 'Borrar todo' : 'Borrar'}
            isDanger
            isBusy={isBusy}
            onCancel={dismiss}
            onConfirm={() =>
              void run(
                async () => {
                  await vault.deleteIdentity(overlay.identity.id)
                  files.discard(overlay.identity.platforms.flatMap(allFiles))
                  setIdentityId(null)
                },
                'Identidad borrada.',
                'No se pudo borrar la identidad.',
              )
            }
          />
        )}
        {overlay?.kind === 'delete-folder' && (
          <Confirm
            key="delete-folder"
            title={`¿Borrar la carpeta ${overlay.folder.label}?`}
            text="Lo que hay dentro no se borra: se queda en Local, sin carpeta."
            action="Borrar carpeta"
            isDanger
            isBusy={isBusy}
            onCancel={dismiss}
            onConfirm={() =>
              void run(
                async () => {
                  await vault.deleteLocalCategory(overlay.folder.id)
                  setFolderId(null)
                },
                'Carpeta borrada.',
                'No se pudo borrar la carpeta.',
              )
            }
          />
        )}
        {overlay?.kind === 'menu' && (
          <Suspense key="menu" fallback={null}>
            <MenuSheet
              cloud={cloud}
              travel={travel}
              counts={{ change: review.problems.size, check: review.unchecked.size }}
              onClose={dismiss}
              onReview={(target) => {
                dismiss()
                go('accounts')
                setFilter(target)
              }}
              onInbox={() => setOverlay({ kind: 'inbox' })}
              onImport={() => setOverlay({ kind: 'import' })}
              onReconcile={() => setOverlay({ kind: 'reconcile' })}
              onAutopilot={() => setOverlay({ kind: 'autopilot' })}
              onReceived={() => setOverlay({ kind: 'received' })}
            />
          </Suspense>
        )}
        {accountForm && (
          <Suspense key="account-form" fallback={null}>
            <AccountEditor
              target={accountForm}
              onClose={() => setAccountForm(null)}
              onSaved={(id, ownerId) => {
                setAccountForm(null)
                showAccount(id, ownerId)
              }}
            />
          </Suspense>
        )}
        {localForm && (
          <Suspense key="local-form" fallback={null}>
            <LocalEditor
              target={localForm}
              onClose={() => setLocalForm(null)}
              onSaved={(item) => {
                setLocalForm(null)
                showItem(item)
              }}
            />
          </Suspense>
        )}
        {overlay?.kind === 'share' && (
          <Suspense key="share" fallback={null}>
            <ShareSheet name={overlay.name} accounts={overlay.accounts} isBundle={overlay.isBundle} onClose={dismiss} />
          </Suspense>
        )}
        {overlay?.kind === 'inbox' && (
          <Suspense key="links" fallback={null}>
            <LinksSheet onClose={dismiss} />
          </Suspense>
        )}
        {overlay?.kind === 'import' && (
          <Suspense key="import" fallback={null}>
            <ImportSheet onClose={dismiss} />
          </Suspense>
        )}
        {overlay?.kind === 'autopilot' && (
          <Suspense key="autopilot" fallback={null}>
            <div className="c2-legacy">
              <AutopilotModal isOpen onClose={dismiss} onEditPlatform={() => { dismiss(); go('accounts') }} />
            </div>
          </Suspense>
        )}
        {overlay?.kind === 'received' && (
          <Suspense key="received" fallback={null}>
            <div className="c2-legacy">
              <InboxModal isOpen onClose={dismiss} />
            </div>
          </Suspense>
        )}
        {overlay?.kind === 'reconcile' && (
          <Suspense key="reconcile" fallback={null}>
            <ReconcileSheet onClose={dismiss} />
          </Suspense>
        )}
        {cloud.conflict?.diffResult && (
          <Suspense key="conflict" fallback={null}>
            <ConflictSheet changes={cloud.conflict.diffResult} isBusy={cloud.isDownloading} onApply={(choices) => void cloud.resolve(choices)} onClose={cloud.dismissConflict} />
          </Suspense>
        )}
        {scan && (
          <Suspense key="scan" fallback={null}>
            <Scanner
              purpose={scan}
              onClose={() => setScan(null)}
              onSaved={(item, isNew) => {
                const isPast = scan.as === 'past'
                setScan(null)
                showToast(isPast ? 'Guardada en el historial.' : isNew ? 'Guardada.' : 'Renovada. La de antes está en el historial.', 'success')
                showItem(item)
              }}
            />
          </Suspense>
        )}
      </AnimatePresence>

      <Suspense fallback={null}>
        {!travel.isOn && <HelenInbox />}
      </Suspense>

      <AnimatePresence>
        {cloud.conflict && !cloud.conflict.diffResult && (
          <Confirm
            title="Hay datos nuevos en la nube"
            text={cloud.conflict.message}
            action="Descargar"
            cancel="Ahora no"
            isBusy={cloud.isDownloading}
            onConfirm={() => void cloud.resolve()}
            onCancel={cloud.dismissConflict}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
