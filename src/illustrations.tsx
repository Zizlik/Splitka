import { useId } from 'react';

/**
 * Ilustrace prázdných stavů. Gradienty berou barvu značky z CSS proměnných,
 * takže sedí do světlého i tmavého režimu bez druhé sady kreseb.
 * useId() drží id gradientů unikátní, i když je na stránce víc ilustrací.
 */

function Defs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-a`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="var(--accent-2)" />
        <stop offset="100%" stopColor="var(--accent)" />
      </linearGradient>
      <linearGradient id={`${id}-b`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
        <stop offset="100%" stopColor="var(--accent-2)" stopOpacity="0.05" />
      </linearGradient>
      <radialGradient id={`${id}-glow`} cx="50%" cy="45%" r="55%">
        <stop offset="0%" stopColor="var(--accent-2)" stopOpacity="0.28" />
        <stop offset="100%" stopColor="var(--accent-2)" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** Vodácká loďka na vlnách – úvodní obrazovka bez akcí. */
export function ArtNoEvents() {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="empty-art" viewBox="0 0 200 150" role="img" aria-label="Zatím žádná akce">
      <Defs id={id} />
      <circle cx="100" cy="66" r="62" fill={`url(#${id}-glow)`} />
      {/* hory v pozadí */}
      <path d="M28 92 62 46l24 30 16-18 30 34z" fill={`url(#${id}-b)`} />
      {/* loďka */}
      <path
        d="M56 92h88c0 12-9 20-22 20H78c-13 0-22-8-22-20z"
        fill={`url(#${id}-a)`}
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* pádlo */}
      <path d="M124 44 92 88" stroke="var(--muted)" strokeWidth="4" strokeLinecap="round" opacity="0.7" />
      <ellipse cx="127" cy="40" rx="7" ry="10" transform="rotate(38 127 40)" fill="var(--muted)" opacity="0.55" />
      {/* postava */}
      <circle cx="100" cy="72" r="9" fill="var(--card)" stroke="var(--accent)" strokeWidth="2.5" />
      {/* vlny */}
      <path
        d="M22 122c10-7 20-7 30 0s20 7 30 0 20-7 30 0 20 7 30 0 20-7 30 0"
        fill="none"
        stroke="var(--accent-2)"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.5"
      />
      <path
        d="M34 134c9-6 18-6 27 0s18 6 27 0 18-6 27 0 18 6 27 0"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.28"
      />
    </svg>
  );
}

/** Účtenka s položkami – prázdný seznam útrat. */
export function ArtNoExpenses() {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="empty-art" viewBox="0 0 200 150" role="img" aria-label="Zatím žádné útraty">
      <Defs id={id} />
      <circle cx="100" cy="72" r="60" fill={`url(#${id}-glow)`} />
      <g transform="rotate(-6 100 75)">
        <path
          d="M64 22h72v104l-9-6.6-9 6.6-9-6.6-9 6.6-9-6.6-9 6.6-9-6.6-9 6.6z"
          fill="var(--card)"
          stroke="var(--line-strong)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <rect x="76" y="38" width="34" height="7" rx="3.5" fill={`url(#${id}-a)`} />
        <rect x="76" y="56" width="48" height="5" rx="2.5" fill="var(--line-strong)" />
        <rect x="76" y="70" width="40" height="5" rx="2.5" fill="var(--line-strong)" />
        <rect x="76" y="84" width="44" height="5" rx="2.5" fill="var(--line-strong)" />
        <rect x="76" y="100" width="24" height="7" rx="3.5" fill="var(--accent)" opacity="0.75" />
      </g>
      {/* jiskra „naskenováno“ */}
      <path
        d="M150 44l3.4 9.2 9.2 3.4-9.2 3.4-3.4 9.2-3.4-9.2-9.2-3.4 9.2-3.4z"
        fill={`url(#${id}-a)`}
        opacity="0.9"
      />
      <circle cx="47" cy="102" r="5" fill="var(--accent-2)" opacity="0.5" />
    </svg>
  );
}

/** Skupinka lidí – prázdný seznam členů či adresář. */
export function ArtNoPeople() {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="empty-art" viewBox="0 0 200 150" role="img" aria-label="Zatím nikdo">
      <Defs id={id} />
      <circle cx="100" cy="70" r="60" fill={`url(#${id}-glow)`} />
      {/* boční postavy */}
      <g opacity="0.55">
        <circle cx="52" cy="66" r="15" fill="var(--card)" stroke="var(--line-strong)" strokeWidth="2.5" />
        <path
          d="M28 116c0-13 11-22 24-22s24 9 24 22z"
          fill="var(--card)"
          stroke="var(--line-strong)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      </g>
      <g opacity="0.55">
        <circle cx="148" cy="66" r="15" fill="var(--card)" stroke="var(--line-strong)" strokeWidth="2.5" />
        <path
          d="M124 116c0-13 11-22 24-22s24 9 24 22z"
          fill="var(--card)"
          stroke="var(--line-strong)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      </g>
      {/* hlavní postava */}
      <circle cx="100" cy="56" r="19" fill={`url(#${id}-a)`} />
      <path d="M70 120c0-16 13-27 30-27s30 11 30 27z" fill={`url(#${id}-a)`} />
      {/* plus */}
      <circle cx="132" cy="40" r="14" fill="var(--card)" stroke="var(--accent)" strokeWidth="2.5" />
      <path d="M132 33.5v13M125.5 40h13" stroke="var(--accent)" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

/** Graf s rostoucími sloupci – prázdné statistiky. */
export function ArtNoStats() {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="empty-art" viewBox="0 0 200 150" role="img" aria-label="Zatím žádná data">
      <Defs id={id} />
      <circle cx="100" cy="72" r="58" fill={`url(#${id}-glow)`} />
      <path d="M36 120h130" stroke="var(--line-strong)" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="48" y="86" width="22" height="34" rx="7" fill="var(--accent)" opacity="0.35" />
      <rect x="80" y="62" width="22" height="58" rx="7" fill={`url(#${id}-a)`} />
      <rect x="112" y="74" width="22" height="46" rx="7" fill="var(--accent)" opacity="0.55" />
      <rect x="144" y="46" width="22" height="74" rx="7" fill="var(--accent-2)" opacity="0.75" />
      {/* trend */}
      <path
        d="M52 78 91 52l32 12 40-28"
        fill="none"
        stroke="var(--accent-2)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="5 7"
        opacity="0.8"
      />
      <circle cx="163" cy="36" r="6" fill="var(--accent-2)" stroke="var(--card)" strokeWidth="2.5" />
    </svg>
  );
}

/** Vyrovnáno – oslava, když nikdo nikomu nedluží. */
export function ArtSettled() {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="empty-art" viewBox="0 0 200 150" role="img" aria-label="Všechno vyrovnáno">
      <Defs id={id} />
      <circle cx="100" cy="72" r="58" fill={`url(#${id}-glow)`} />
      <circle cx="100" cy="72" r="40" fill={`url(#${id}-a)`} />
      <path
        d="M82 73.5l12 12.5 24-27"
        fill="none"
        stroke="var(--card)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* konfety */}
      <g opacity="0.85">
        <rect x="38" y="30" width="7" height="7" rx="2" fill="var(--accent-2)" transform="rotate(24 41 33)" />
        <rect x="155" y="42" width="7" height="7" rx="2" fill="var(--accent)" transform="rotate(-18 158 45)" />
        <rect x="150" y="106" width="6" height="6" rx="2" fill="var(--accent-2)" transform="rotate(35 153 109)" />
        <rect x="44" y="104" width="6" height="6" rx="2" fill="var(--accent)" transform="rotate(-30 47 107)" />
        <circle cx="30" cy="70" r="3.5" fill="var(--accent)" opacity="0.6" />
        <circle cx="170" cy="76" r="3.5" fill="var(--accent-2)" opacity="0.6" />
        <circle cx="100" cy="20" r="3" fill="var(--accent-2)" opacity="0.5" />
      </g>
    </svg>
  );
}

/** Fotoaparát mířící na účtenku – úvod skenu. */
export function ArtScan() {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="empty-art" viewBox="0 0 200 150" role="img" aria-label="Vyfoť účtenku">
      <Defs id={id} />
      <circle cx="100" cy="72" r="58" fill={`url(#${id}-glow)`} />
      <g transform="rotate(-5 100 78)">
        <path
          d="M76 34h58v92l-7.2-5.3-7.2 5.3-7.2-5.3-7.2 5.3-7.2-5.3-7.2 5.3-7.2-5.3-7.6 5.3z"
          fill="var(--card)"
          stroke="var(--line-strong)"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <rect x="86" y="48" width="30" height="6" rx="3" fill="var(--line-strong)" />
        <rect x="86" y="64" width="38" height="4.5" rx="2.2" fill="var(--line-strong)" opacity="0.8" />
        <rect x="86" y="77" width="34" height="4.5" rx="2.2" fill="var(--line-strong)" opacity="0.8" />
      </g>
      {/* hledáček */}
      <g stroke={`url(#${id}-a)`} strokeWidth="4" strokeLinecap="round" fill="none">
        <path d="M42 60V44h16" />
        <path d="M158 60V44h-16" />
        <path d="M42 96v16h16" />
        <path d="M158 96v16h-16" />
      </g>
      {/* skenovací paprsek */}
      <rect x="42" y="76" width="116" height="3" rx="1.5" fill="var(--accent-2)" opacity="0.75" />
    </svg>
  );
}
