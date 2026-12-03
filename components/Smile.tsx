// The Velvet mark: a seven-block pixel smile in the seven TV bar colours.
const CELLS: [number, number, string][] = [
  [0, 2, "#C9C9C9"],
  [1, 0, "#E6E619"],
  [1, 3, "#19E0E6"],
  [2, 3, "#2EE02E"],
  [3, 3, "#E619D2"],
  [3, 0, "#E62222"],
  [4, 2, "#2222D6"],
];

export const BAR_COLOURS = ["#C9C9C9", "#E6E619", "#19E0E6", "#2EE02E", "#E619D2", "#E62222", "#2222D6"];

export function Smile() {
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label="Velvet">
      <rect width="100" height="100" fill="#0D0E20" stroke="#F3F1FF" strokeWidth="3" />
      {CELLS.map(([x, y, c]) => (
        <rect key={`${x}-${y}`} x={17.5 + x * 13} y={24 + y * 13} width="13.2" height="13.2" fill={c} />
      ))}
    </svg>
  );
}

export function Bars() {
  return (
    <div className="bars" aria-hidden="true">
      {BAR_COLOURS.map((c) => (
        <i key={c} style={{ background: c }} />
      ))}
    </div>
  );
}
