// The Velvet mark: a seven-block pixel smile, white on ink.
const CELLS: [number, number][] = [
  [1, 0],
  [3, 0],
  [0, 2],
  [4, 2],
  [1, 3],
  [2, 3],
  [3, 3],
];

export function Smile() {
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label="Velvet">
      <rect x="2.5" y="2.5" width="95" height="95" rx="14" fill="#0D0E20" stroke="#fff" strokeWidth="5" />
      {CELLS.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={17.5 + x * 13} y={24 + y * 13} width="13.2" height="13.2" fill="#fff" />
      ))}
    </svg>
  );
}

// A little TV set showing the smile. The eyes blink.
export function TvSet() {
  const c = 26;
  const ox = 97;
  const oy = 139;
  return (
    <svg className="set" viewBox="0 0 400 380" role="img" aria-label="A retro TV showing the Velvet smile">
      <path d="M150 12 L200 62 L262 6" fill="none" stroke="#0D0E20" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="14" y="56" width="372" height="270" rx="34" fill="#0D0E20" />
      <rect x="38" y="80" width="248" height="222" rx="22" fill="#fff" />
      <rect x="48" y="90" width="228" height="202" rx="16" fill="#0D0E20" />
      {CELLS.map(([x, y]) => (
        <rect key={`${x}-${y}`} className={y === 0 ? "eye" : undefined} x={ox + x * c} y={oy + y * c} width={c + 0.4} height={c + 0.4} fill="#fff" />
      ))}
      <circle cx="336" cy="124" r="24" fill="#E6E619" />
      <rect x="333" y="104" width="6" height="22" rx="3" fill="#0D0E20" />
      <circle cx="336" cy="190" r="24" fill="#19E0E6" />
      <rect x="333" y="170" width="6" height="22" rx="3" fill="#0D0E20" transform="rotate(48 336 190)" />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x="314" y={238 + i * 13} width="44" height="6" rx="3" fill="#fff" opacity="0.85" />
      ))}
      <rect x="70" y="326" width="26" height="40" rx="6" fill="#0D0E20" />
      <rect x="304" y="326" width="26" height="40" rx="6" fill="#0D0E20" />
    </svg>
  );
}
