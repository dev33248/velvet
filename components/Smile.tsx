// The Velvet mark: a blocky V that reads as a tick, filled with the TV colour bars.
const SHAPE = "M99.7 1.6 L99.2 0.9 L98.8 0.5 L97.9 0.2 L96.9 0 L76.9 0 L74.9 0.1 L74.4 0.2 L73.7 0.5 L73.1 0.9 L72.6 1.6 L67.7 7.8 L66 9.9 L64.8 11.4 L62.2 14.7 L61 16.3 L58.6 19.2 L56.5 21.9 L54.8 24 L50.3 29.7 L47.7 32.9 L47 33.5 L46 34 L45 34.3 L44 34.3 L42.7 34 L41.9 33.5 L40.7 32.4 L40.2 31.6 L40 30.8 L39.8 29.1 L39.8 21.4 L39.7 15.9 L39.5 13.8 L39.1 12.2 L38.6 10.6 L37.8 8.8 L36.9 7.4 L35.8 6.1 L34.8 5 L33.3 3.7 L31.4 2.4 L29.4 1.4 L27.4 0.8 L25.1 0.5 L22.9 0.3 L5.4 0.3 L2.8 0.3 L1.5 0.6 L0.9 1 L0.4 1.5 L0.1 2.3 L0 3.5 L0.1 35.1 L0.2 39.2 L0.3 40.2 L0.7 40.8 L1.2 41.3 L1.6 41.5 L2.6 41.6 L14.4 41.5 L24.1 41.6 L25.5 41.9 L26.7 42.4 L27.8 43.1 L28.6 43.9 L29.2 44.9 L29.8 45.9 L30 46.7 L30.2 47.9 L30.2 64.6 L30.3 77 L30.4 77.8 L30.6 78.5 L30.8 79 L31.3 79.5 L31.7 79.7 L32.3 79.9 L33.7 79.9 L40.3 79.9 L53.9 79.9 L55.2 79.8 L56.3 79.6 L56.6 79.5 L57.2 78.9 L59.4 76.2 L64.6 69.6 L67 66.7 L72.4 59.7 L74.3 57.4 L83.6 45.6 L90.1 37.5 L92 35.1 L93.8 32.9 L94.7 31.6 L97.9 27.7 L99.5 25.5 L99.8 24.7 L100 23.3 L99.9 3 L99.8 2.2 Z";

export function Mark() {
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label="Velvet">
      <rect width="100" height="100" rx="24" fill="#0b0b10" />
      <clipPath id="velvet-mark">
        <path transform="translate(19.00 25.21) scale(0.62)" d={SHAPE} />
      </clipPath>
      <g clipPath="url(#velvet-mark)"><rect x="19.00" y="25.21" width="9.16" height="49.58" fill="#c9c9c9" /><rect x="27.86" y="25.21" width="9.16" height="49.58" fill="#e6e619" /><rect x="36.71" y="25.21" width="9.16" height="49.58" fill="#19e0e6" /><rect x="45.57" y="25.21" width="9.16" height="49.58" fill="#2ee02e" /><rect x="54.43" y="25.21" width="9.16" height="49.58" fill="#e619d2" /><rect x="63.29" y="25.21" width="9.16" height="49.58" fill="#e62222" /><rect x="72.14" y="25.21" width="9.16" height="49.58" fill="#3a3af0" /></g>
    </svg>
  );
}
