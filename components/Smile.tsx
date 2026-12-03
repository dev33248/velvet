// The Velvet mark: a seven-block pixel smile in the TV bar colours, on white.
const CELLS: [number, number, string][] = [
  [0, 2, "#0D0E20"],
  [1, 0, "#E6C419"],
  [1, 3, "#19C8E6"],
  [2, 3, "#2EC84A"],
  [3, 3, "#E619D2"],
  [3, 0, "#E62222"],
  [4, 2, "#2222D6"],
];

export function Smile() {
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label="Velvet">
      <rect width="100" height="100" rx="16" fill="#fff" />
      {CELLS.map(([x, y, c]) => (
        <rect key={`${x}-${y}`} className={y === 0 ? "eye" : undefined} x={17.5 + x * 13} y={24 + y * 13} width="13.2" height="13.2" fill={c} />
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
      <rect x="40" y="82" width="244" height="218" rx="20" fill="#fff" />
      {CELLS.map(([x, y, col]) => (
        <rect key={`${x}-${y}`} className={y === 0 ? "eye" : undefined} x={ox + x * c} y={oy + y * c} width={c + 0.4} height={c + 0.4} fill={col} />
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
