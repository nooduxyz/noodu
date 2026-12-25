/* Small line icons, drawn for this site on a 16 grid. */
type P = { size?: number };
const S = ({ size = 16, children }: P & { children: React.ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
export const ArrowUpRight = (p: P) => <S {...p}><path d="M5 11l6-6M6 5h5v5" /></S>;
export const CheckIcon = (p: P) => <S {...p}><path d="M3 8.5l3.2 3L13 4.5" /></S>;
export const CloseIcon = (p: P) => <S {...p}><path d="M4 4l8 8M12 4l-8 8" /></S>;
export const CopyIcon = (p: P) => <S {...p}><rect x="5.5" y="5.5" width="8" height="8" rx="1" /><path d="M10.5 3H3.5a1 1 0 0 0-1 1v7" /></S>;
export const LogOutIcon = (p: P) => <S {...p}><path d="M6.5 13.5H3.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3M10.5 11l3-3-3-3M13.5 8H6" /></S>;
export const PlayIcon = (p: P) => <S {...p}><path d="M5 3.5l8 4.5-8 4.5z" /></S>;
export const RefreshIcon = (p: P) => <S {...p}><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" /></S>;
export const WalletIcon = (p: P) => <S {...p}><rect x="2" y="4" width="12" height="9.5" rx="1" /><path d="M2 6.5h12M10.5 10h1" /></S>;
export const ArrowDown = (p: P) => <S {...p}><path d="M8 3v10M4 9l4 4 4-4" /></S>;
export const ArrowRight = (p: P) => <S {...p}><path d="M3 8h10M9 4l4 4-4 4" /></S>;
export const ArrowLeft = (p: P) => <S {...p}><path d="M13 8H3M7 4L3 8l4 4" /></S>;
export const DownloadIcon = (p: P) => <S {...p}><path d="M8 2.5v8M4.8 7.4L8 10.6l3.2-3.2M2.5 13.5h11" /></S>;
