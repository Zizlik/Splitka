import type { ReactElement } from 'react';
import type { Category } from './types';

/**
 * Vlastní ikony místo emoji – jednotná mřížka 24×24, tah 1.75, kulaté konce.
 * Barvu bere z `currentColor` nebo z proměnné --ic (kategorie), takže se
 * přizpůsobí světlému i tmavému režimu bez druhé sady.
 */

const S = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export type IconName =
  | 'receipt'
  | 'people'
  | 'check'
  | 'chart'
  | 'plus'
  | 'back'
  | 'gear'
  | 'camera'
  | 'pencil'
  | 'trash'
  | 'download'
  | 'upload'
  | 'broom'
  | 'lock'
  | 'unlock'
  | 'qr'
  | 'wallet'
  | 'sparkle'
  | 'search'
  | 'currency'
  | 'archive'
  | 'chevron'
  | 'close'
  | 'refresh'
  | 'person';

const PATHS: Record<IconName, ReactElement> = {
  receipt: (
    <>
      <path d="M5 3.5h14v17l-2.3-1.6-2.35 1.6L12 19l-2.35 1.5L7.3 18.9 5 20.5z" {...S} />
      <path d="M9 8h6M9 12h6" {...S} />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3.2" {...S} />
      <path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" {...S} />
      <path d="M16 5.5a3.2 3.2 0 0 1 0 6.2M17.5 14.8c2.1.6 3.5 2.4 3.5 4.7" {...S} />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="8.8" {...S} />
      <path d="m8.2 12.3 2.6 2.6 5-5.4" {...S} />
    </>
  ),
  chart: (
    <>
      <path d="M4 20h16" {...S} />
      <rect x="5.5" y="12" width="3.6" height="6" rx="1.3" {...S} />
      <rect x="10.9" y="7" width="3.6" height="11" rx="1.3" {...S} />
      <rect x="16.3" y="10" width="3.6" height="8" rx="1.3" {...S} />
    </>
  ),
  plus: <path d="M12 5.5v13M5.5 12h13" {...S} strokeWidth={2.2} />,
  back: <path d="M15 5l-7 7 7 7" {...S} strokeWidth={2} />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3.1" {...S} />
      <path
        d="M12 2.8l1.2 2.2 2.5-.4.5 2.5 2.2 1.2-1.2 2.2 1.2 2.2-2.2 1.2-.5 2.5-2.5-.4L12 21.2l-1.2-2.2-2.5.4-.5-2.5-2.2-1.2 1.2-2.2-1.2-2.2 2.2-1.2.5-2.5 2.5.4z"
        {...S}
      />
    </>
  ),
  camera: (
    <>
      <path d="M3.5 8.5h3.2l1.6-2.3h7.4l1.6 2.3h3.2v10.2H3.5z" {...S} />
      <circle cx="12" cy="13.4" r="3.4" {...S} />
    </>
  ),
  pencil: (
    <>
      <path d="M4.5 19.5h3.3L19 8.3a2.3 2.3 0 0 0-3.3-3.3L4.5 16.2z" {...S} />
      <path d="M14.5 6.2l3.3 3.3" {...S} />
    </>
  ),
  trash: (
    <>
      <path d="M4.8 6.5h14.4M9.5 6.5V4.3h5v2.2" {...S} />
      <path d="M6.6 6.5l.9 13.2h9l.9-13.2" {...S} />
      <path d="M10.3 10.2v6M13.7 10.2v6" {...S} />
    </>
  ),
  download: (
    <>
      <path d="M12 3.8v11" {...S} />
      <path d="m7.8 10.8 4.2 4.2 4.2-4.2" {...S} />
      <path d="M4.5 18.5h15" {...S} />
    </>
  ),
  upload: (
    <>
      <path d="M12 15V4" {...S} />
      <path d="m7.8 8.2 4.2-4.2 4.2 4.2" {...S} />
      <path d="M4.5 18.5h15" {...S} />
    </>
  ),
  broom: (
    <>
      <path d="M14.5 3.5 9 9" {...S} />
      <path d="M8.6 8.2 4 12.8l7.2 7.2 4.6-4.6z" {...S} />
      <path d="m13.4 13.6 5.2-5.2a2.6 2.6 0 0 0-3.7-3.7" {...S} />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.3" width="14" height="10" rx="2.6" {...S} />
      <path d="M8.3 10.3V7.8a3.7 3.7 0 0 1 7.4 0v2.5" {...S} />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="10.3" width="14" height="10" rx="2.6" {...S} />
      <path d="M8.3 10.3V7.8a3.7 3.7 0 0 1 7.2-1.2" {...S} />
    </>
  ),
  qr: (
    <>
      <rect x="4" y="4" width="6.4" height="6.4" rx="1.5" {...S} />
      <rect x="13.6" y="4" width="6.4" height="6.4" rx="1.5" {...S} />
      <rect x="4" y="13.6" width="6.4" height="6.4" rx="1.5" {...S} />
      <path d="M13.6 13.6h3v3h-3zM20 20h-3v-3" {...S} />
    </>
  ),
  wallet: (
    <>
      <path d="M3.8 8.2c0-1.4 1.1-2.5 2.5-2.5h11.4c1.4 0 2.5 1.1 2.5 2.5v8.6c0 1.4-1.1 2.5-2.5 2.5H6.3a2.5 2.5 0 0 1-2.5-2.5z" {...S} />
      <path d="M3.8 10.5h5.4a2.2 2.2 0 0 1 0 4.4H3.8" {...S} />
    </>
  ),
  sparkle: (
    <>
      <path d="M12 3.5 13.7 9l5.5 1.7-5.5 1.7L12 18l-1.7-5.6L4.8 10.7 10.3 9z" {...S} />
      <path d="M18.5 16.5l.7 2.1 2.1.7-2.1.7-.7 2.1-.7-2.1-2.1-.7 2.1-.7z" {...S} />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.4" {...S} />
      <path d="m15.8 15.8 4 4" {...S} />
    </>
  ),
  currency: (
    <>
      <circle cx="12" cy="12" r="8.8" {...S} />
      <path d="M15 8.6a3.6 3.6 0 0 0-5.9 2.8v1.2a3.6 3.6 0 0 0 5.9 2.8" {...S} />
      <path d="M8.2 11.2h5" {...S} />
    </>
  ),
  archive: (
    <>
      <rect x="3.6" y="4.4" width="16.8" height="4.4" rx="1.6" {...S} />
      <path d="M5.4 8.8v9.2c0 .9.7 1.6 1.6 1.6h10c.9 0 1.6-.7 1.6-1.6V8.8" {...S} />
      <path d="M10 12.6h4" {...S} />
    </>
  ),
  chevron: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" {...S} strokeWidth={2} />,
  close: <path d="M6 6l12 12M18 6L6 18" {...S} strokeWidth={2} />,
  refresh: (
    <>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" {...S} />
      <path d="M20 4v4.5h-4.5" {...S} />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8.2" r="3.6" {...S} />
      <path d="M4.8 20c0-3.7 3.2-6.2 7.2-6.2s7.2 2.5 7.2 6.2" {...S} />
    </>
  ),
};

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}

/* ---------------------------------------------------------------- kategorie */

const CATEGORY_PATHS: Record<Category, ReactElement> = {
  nakup: (
    <>
      <path d="M4.6 7.5h14.8l-1.2 12.1H5.8z" {...S} />
      <path d="M8.8 10V7a3.2 3.2 0 0 1 6.4 0v3" {...S} />
    </>
  ),
  jidlo: (
    <>
      <path d="M7 3.5v7.2a2.3 2.3 0 0 0 4.6 0V3.5" {...S} />
      <path d="M9.3 11v9.5M9.3 3.5v4.2" {...S} />
      <path d="M17 3.5c-1.6 1.2-2.4 3-2.4 5.2 0 1.6.8 2.6 2.4 2.9v8.9" {...S} />
    </>
  ),
  doprava: (
    <>
      <path d="M4 15.5h1.2l1.6-5.2c.2-.7.9-1.2 1.7-1.2h6c.8 0 1.5.5 1.7 1.2l1.6 5.2H19" {...S} />
      <rect x="3.2" y="15.2" width="17.6" height="4" rx="1.6" {...S} />
      <path d="M7 19.2v1.3M17 19.2v1.3" {...S} />
    </>
  ),
  ubytovani: (
    <>
      <path d="M4 11 12 4.2 20 11" {...S} />
      <path d="M6.2 12.6v7.2h11.6v-7.2" {...S} />
      <path d="M10 19.8v-4.4h4v4.4" {...S} />
    </>
  ),
  zabava: (
    <>
      <path d="M5.5 4.5h13l-5.3 6.4v6.4l-2.4 1.4v-7.8z" {...S} />
      <path d="M8.4 20.2h7.2" {...S} />
    </>
  ),
  jine: (
    <>
      <path d="M12 3.6 20 7.8v8.4L12 20.4 4 16.2V7.8z" {...S} />
      <path d="M4 7.8 12 12l8-4.2M12 12v8.4" {...S} />
    </>
  ),
};

/** Ikona kategorie v barevné dlaždici. Barva je dekorace – význam nese vždy popisek. */
export function CategoryIcon({ category, size = 'md' }: { category: Category; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`itile itile--${size}`} data-cat={category}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={{ color: 'var(--ic)' }}>
        {CATEGORY_PATHS[category]}
      </svg>
    </span>
  );
}

/** Samotná kresba bez dlaždice (do grafů, kde je místo těsné). */
export function CategoryGlyph({ category, size = 18 }: { category: Category; size?: number }) {
  return (
    <span data-cat={category} style={{ display: 'inline-flex', color: 'var(--ic)' }}>
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
        {CATEGORY_PATHS[category]}
      </svg>
    </span>
  );
}
