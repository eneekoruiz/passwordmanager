import type { ReactNode } from 'react'

const line = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

// ---- Secciones
export const CardsIcon = () => line(<><rect x="3" y="9.5" width="18" height="11" rx="2.6" /><path d="M5.4 6.4h13.2M7.6 3.4h8.8" /></>)
export const PocketIcon = () => line(<><path d="M3.5 9.5h4.2c.6 0 1.1.4 1.3 1a3.1 3.1 0 0 0 6 0c.2-.6.7-1 1.3-1h4.2V18a2.6 2.6 0 0 1-2.6 2.6H6.1A2.6 2.6 0 0 1 3.5 18Z" /><path d="M5.6 6.4V5.9a2.2 2.2 0 0 1 2.2-2.2h8.4a2.2 2.2 0 0 1 2.2 2.2v.5" /></>)
export const DrawerIcon = () => line(<><path d="M4 13.2 6.2 5.7a2.4 2.4 0 0 1 2.3-1.7h7a2.4 2.4 0 0 1 2.3 1.7L20 13.2v4.2a2.6 2.6 0 0 1-2.6 2.6H6.6A2.6 2.6 0 0 1 4 17.4Z" /><path d="M4.2 13h4.1l1.4 2.4h4.6l1.4-2.4h4.1" /></>)

// ---- Lo que se guarda
export const AccountIcon = () => line(<><rect x="3" y="5" width="18" height="14" rx="2.8" /><path d="M3 9.5h18M7 14.8h4" /></>)
export const NoteIcon = () => line(<><path d="M5 4.5h14v11l-4.5 4.5H5Z" /><path d="M19 15.5h-4.5V20M8.5 9h7M8.5 12.5h4" /></>)
export const WifiIcon = () => line(<><path d="M3 9.4a13 13 0 0 1 18 0M6.2 12.9a8.4 8.4 0 0 1 11.6 0M9.4 16.3a3.8 3.8 0 0 1 5.2 0" /><path d="M12 19.4h.01" strokeWidth="2.6" /></>)
export const DocumentIcon = () => line(<><rect x="3" y="5" width="18" height="14" rx="2.8" /><circle cx="8.6" cy="11" r="1.9" /><path d="M5.8 15.8a3 3 0 0 1 5.6 0M14.4 10h3.6M14.4 13.8h3.6" /></>)
export const ReceiptIcon = () => line(<><path d="M5.5 3.8 7.4 5l1.8-1.2L11 5l1.8-1.2L14.7 5l1.9-1.2L18.5 5v15.2L16.6 19l-1.9 1.2-1.9-1.2-1.8 1.2L9.2 19l-1.8 1.2L5.5 19Z" /><path d="M9 9.6h6M9 13.4h6" /></>)
export const FolderIcon = () => line(<path d="M3.5 7.4a2.4 2.4 0 0 1 2.4-2.4h3.4c.7 0 1.3.3 1.8.8l1.3 1.4h5.7a2.4 2.4 0 0 1 2.4 2.4v7a2.4 2.4 0 0 1-2.4 2.4H5.9a2.4 2.4 0 0 1-2.4-2.4Z" />)
export const LicenseIcon = () => line(<><circle cx="12" cy="9.4" r="5.4" /><path d="m8.6 13.8-1.4 6.4 4.8-2.4 4.8 2.4-1.4-6.4" /></>)
export const PersonIcon = () => line(<><circle cx="12" cy="8.4" r="3.9" /><path d="M4.6 20a7.5 7.5 0 0 1 14.8 0" /></>)

export const ApiIcon = () => line(<path d="m8.5 7.5-4.7 4.5 4.7 4.5M15.5 7.5l4.7 4.5-4.7 4.5M13.3 5.5l-2.6 13" />)
export const CameraIcon = () => line(<><path d="M4 8.8a2.3 2.3 0 0 1 2.3-2.3h1.5l1.3-2h5.8l1.3 2h1.5A2.3 2.3 0 0 1 20 8.8v8.4a2.3 2.3 0 0 1-2.3 2.3H6.3A2.3 2.3 0 0 1 4 17.2Z" /><circle cx="12" cy="12.8" r="3.4" /></>)

// ---- Acciones
export const ScanIcon = () => line(<><path d="M4 8V6.5A2.5 2.5 0 0 1 6.5 4H8M16 4h1.5A2.5 2.5 0 0 1 20 6.5V8M20 16v1.5a2.5 2.5 0 0 1-2.5 2.5H16M8 20H6.5A2.5 2.5 0 0 1 4 17.5V16" /><rect x="7" y="9" width="10" height="6" rx="1.3" /></>)
export const TurnIcon = () => line(<><path d="M4.5 12a7.5 4 0 1 0 7.5-4" /><path d="m14.5 5-2.8 3 2.8 3" /></>)
export const ExpandIcon = () => line(<path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" />)
export const HistoryIcon = () => line(<><path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4L4.5 8.8" /><path d="M4.5 4.5v4.3h4.3M12 8v4.2l2.8 1.7" /></>)
export const EyeIcon = () => line(<><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>)
export const EyeOffIcon = () => line(<><path d="M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.4 7.4A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5c1.8 0 3.4-.6 4.7-1.4" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>)
export const CopyIcon = () => line(<><rect x="8.5" y="8.5" width="12" height="12" rx="2.8" /><path d="M15.5 8.5V6.3a2.8 2.8 0 0 0-2.8-2.8H6.3a2.8 2.8 0 0 0-2.8 2.8v6.4a2.8 2.8 0 0 0 2.8 2.8h2.2" /></>)
export const OpenIcon = () => line(<><path d="M13.5 4.5h6v6M19.2 4.8 11 13" /><path d="M9.5 5.5H7.3a2.8 2.8 0 0 0-2.8 2.8v8.4a2.8 2.8 0 0 0 2.8 2.8h8.4a2.8 2.8 0 0 0 2.8-2.8v-2.2" /></>)
export const ShareIcon = () => line(<><path d="M12 14.5v-11M8 7.2l4-3.9 4 3.9" /><path d="M7.5 10.5H7a2.5 2.5 0 0 0-2.5 2.5v5A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5v-5a2.5 2.5 0 0 0-2.5-2.5h-.5" /></>)
export const EditIcon = () => line(<><path d="M4.5 19.5l1-4.2L16 4.8a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.7 18.5Z" /><path d="m14 6.8 3.2 3.2" /></>)
export const TrashIcon = () => line(<path d="M5 7h14M10 4h4M7 7l.8 11a2.2 2.2 0 0 0 2.2 2h4a2.2 2.2 0 0 0 2.2-2L17 7M10.5 11v5M13.5 11v5" />)
export const PlusIcon = () => line(<path d="M12 5v14M5 12h14" />)
export const MinusIcon = () => line(<path d="M5 12h14" />)
export const CloseIcon = () => line(<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />)
export const CheckIcon = () => line(<path d="M5 12.5l4.5 4.5L19 7.5" />)
export const SearchIcon = () => line(<><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>)
export const SortIcon = () => line(<path d="M7.5 5v14M4.5 16l3 3 3-3M16.5 19V5M13.5 8l3-3 3 3" />)
export const BackIcon = () => line(<path d="M14.5 5.5 8 12l6.5 6.5" />)
export const ChevronIcon = () => line(<path d="m9.5 6 6 6-6 6" />)
export const DownIcon = () => line(<path d="m6 9.5 6 6 6-6" />)
export const MoreIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="5.5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="18.5" cy="12" r="1.8" />
  </svg>
)
export const DiceIcon = () => line(<><rect x="4" y="4" width="16" height="16" rx="3.6" /><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" strokeWidth="2.4" /></>)
export const ClipIcon = () => line(<path d="m19 11.5-7.3 7.3a4.5 4.5 0 0 1-6.4-6.4l7.6-7.6a3 3 0 0 1 4.3 4.3l-7.6 7.5a1.5 1.5 0 0 1-2.1-2.1l7-6.9" />)
export const DownloadIcon = () => line(<path d="M12 4v11M8 11.3l4 3.9 4-3.9M5 19.5h14" />)
export const UploadIcon = () => line(<path d="M12 15.5v-11M8 8.2l4-3.9 4 3.9M5 19.5h14" />)
export const RenewIcon = () => line(<path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 4.5v4h-4" />)

// ---- Estados y ajustes
export const AlertIcon = () => line(<><path d="M12 9v4M12 16.3h.01" /><path d="M10.3 4.3 2.9 17a2 2 0 0 0 1.7 3h14.8a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z" /></>)
export const ShieldIcon = () => line(<><path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.7 7 9 4.1-1.3 7-4.7 7-9V6Z" /><path d="m9 12 2.2 2.2L15.2 10" /></>)
export const KeyIcon = () => line(<><circle cx="8" cy="15.5" r="4" /><path d="m11 12.7 8-8.2M15.5 8l2.8 2.8" /></>)
export const LockIcon = () => line(<><rect x="5" y="10.5" width="14" height="10" rx="2.8" /><path d="M8.3 10.5V7.7a3.7 3.7 0 0 1 7.4 0v2.8" /></>)
export const FaceIcon = () => line(<><path d="M4 8.5V7a3 3 0 0 1 3-3h1.5M15.5 4H17a3 3 0 0 1 3 3v1.5M20 15.5V17a3 3 0 0 1-3 3h-1.5M8.5 20H7a3 3 0 0 1-3-3v-1.5" /><path d="M9 9.5v1M15 9.5v1M12 9.5v3h-.8M9.3 15.2a4 4 0 0 0 5.4 0" /></>)
export const CloudIcon = () => line(<path d="M7.5 18.5a4 4 0 0 1-.6-7.9 5.5 5.5 0 0 1 10.5-1 4.5 4.5 0 0 1-.4 8.9Z" />)
export const CloudOffIcon = () => line(<path d="M4 4l16 16M8.5 6.2a5.5 5.5 0 0 1 8.9 3.4 4.5 4.5 0 0 1 2.8 6.7M6.9 10.6a4 4 0 0 0 .6 7.9h9.5" />)
export const DeviceIcon = () => line(<><rect x="6.5" y="3" width="11" height="18" rx="2.8" /><path d="M10.8 18h2.4" /></>)
export const InboxIcon = () => line(<><rect x="3" y="5.5" width="18" height="13" rx="2.6" /><path d="m4 7.5 6.5 5a2.5 2.5 0 0 0 3 0l6.5-5" /></>)
export const PlaneIcon = () => line(<path d="m3.5 12.8 5.2 1.3 3.1 6 1.7-.5-.9-6.3 5.4-3.3a1.9 1.9 0 0 0-1.9-3.3l-5.5 3-5-4.1-1.5 1 3.3 5.3-2.3 1.3Z" />)
export const PasteIcon = () => line(<><rect x="5" y="5" width="14" height="16" rx="2.6" /><path d="M9 5a3 3 0 0 1 6 0M9 11h6M9 15h4" /></>)
export const TimerIcon = () => line(<><circle cx="12" cy="13" r="7.5" /><path d="M12 9v4l2.5 1.5M9.5 3h5" /></>)
export const ThemeIcon = () => line(<><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor" stroke="none" /></>)
