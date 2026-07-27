import { useId } from 'react';

/**
 * Generovaný pastelový obličej místo iniciál.
 *
 * Kresba je plně odvozená z id (nebo jména), takže je stabilní – Anežka má
 * pořád stejný obličej. Nic se neukládá a nic se nestahuje.
 * Barvy jsou dekorace: jméno je vždy vedle avataru, takže na výplň
 * neklademe kontrastní požadavky (uvnitř není žádný text).
 */

const PASTELS = [
  '#EBD48C', // písková
  '#F4B3B3', // růžová
  '#9BD8BE', // mátová
  '#B3A9F0', // levandulová
  '#F5B183', // meruňková
  '#A8CFF0', // nebeská
  '#CDE49C', // limetková
  '#F0AED4', // pudrová
  '#8FD4D4', // tyrkysová
];

/** FNV-1a – malý stabilní hash, ať je obličej pořád stejný. */
function hash(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export interface FaceProps {
  /** stabilní klíč – id člena nebo osoby */
  seed: string;
  size?: number;
  title?: string;
}

export function Face({ seed, size = 34, title }: FaceProps) {
  const h = hash(seed || 'x');
  const backIdx = h % PASTELS.length;
  // druhá barva musí být jiná, jinak by srpek zmizel
  const frontIdx = (backIdx + 1 + ((h >> 4) % (PASTELS.length - 1))) % PASTELS.length;
  const back = PASTELS[backIdx];
  const front = PASTELS[frontIdx];

  // posun přední kruhové plochy tvoří ten srpek na kraji
  const angle = ((h >> 8) % 8) * (Math.PI / 4);
  const dist = 7 + ((h >> 12) % 4);
  const dx = Math.cos(angle) * dist;
  const dy = Math.sin(angle) * dist;

  const eyeGap = 7 + ((h >> 16) % 3);
  const eyeY = 17 + ((h >> 18) % 2);
  const mouth = (h >> 20) % 3;
  // Vlastní id pro každou instanci: stejný člověk se kreslí na víc místech naráz
  // a duplicitní id v dokumentu jsou nevalidní (a v některých prohlížečích se pak
  // odkaz url(#id) chová nepředvídatelně).
  const clipId = `face${useId().replace(/:/g, '')}`;

  return (
    <svg
      viewBox="0 0 40 40"
      width={size}
      height={size}
      className="face"
      role={title ? 'img' : 'presentation'}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="20" cy="20" r="20" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <circle cx="20" cy="20" r="20" fill={back} />
        <circle cx={20 + dx} cy={20 + dy} r="20" fill={front} />
      </g>
      <g fill="#1c2430">
        <circle cx={20 - eyeGap} cy={eyeY} r="1.9" />
        <circle cx={20 + eyeGap} cy={eyeY} r="1.9" />
        {mouth === 0 && (
          // jemný úsměv
          <path
            d="M15.5 25.5c1.6 2 7.4 2 9 0"
            fill="none"
            stroke="#1c2430"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        )}
        {mouth === 1 && (
          // otevřený úsměv
          <path d="M14.6 24.6h10.8a5.4 5.4 0 0 1-10.8 0z" />
        )}
        {mouth === 2 && (
          // spokojená čárka
          <path d="M16.4 26h7.2" fill="none" stroke="#1c2430" strokeWidth="1.8" strokeLinecap="round" />
        )}
      </g>
    </svg>
  );
}
