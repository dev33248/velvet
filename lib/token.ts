// The one official $VVET contract, and every burn so far.
// A burn is only added here once its transaction exists.
export const VVET = {
  ticker: "$VVET",
  chain: "Robinhood Chain",
  address: "0x4b2979562ed0ee032b60bedc503550c7ab154728",
  pons: "https://ponsfamily.com/launchpad/0x4b2979562ed0ee032b60bedc503550c7ab154728",
  telegram: "https://t.me/VelvetComputer",
  chart: "https://dexscreener.com/robinhood/0x33a1806b8bd8a583d638ca6f05319feb5d82306225c5c8331fe46fc7ebe9eaa0",
};

export interface Burn {
  n: number;
  date: string; // e.g. "14 Dec 2026"
  amount: string; // e.g. "1,250,000 $VVET"
  tokens: number; // the same amount as a number, for the totals
  tx: string; // link to the transaction
}

export const BURNS: Burn[] = [
  {
    n: 1,
    date: "14 Dec 2026",
    amount: "12,856,211.96 $VVET",
    tokens: 12856211.96,
    tx: "https://robinhoodchain.blockscout.com/tx/0xd56c9f3a6d05e0496a6fda336745772089bb330fbfd9cf7f990ee9064e9d29fb",
  },
  {
    n: 2,
    date: "14 Dec 2026",
    amount: "6,119,001.09 $VVET",
    tokens: 6119001.09,
    tx: "https://robinhoodchain.blockscout.com/tx/0x7c1369b65882aa23f415bdd2955db45b34acf729338dc83e9559c7e5eddbda9d",
  },
  {
    n: 3,
    date: "15 Dec 2026",
    amount: "3,296,275.84 $VVET",
    tokens: 3296275.84,
    tx: "https://robinhoodchain.blockscout.com/tx/0xca21d87688faf651850563b174eb37c58705853e19d2325013d1d2dbbfc486d8",
  },
  {
    n: 4,
    date: "18 Dec 2026",
    amount: "1,187,821.57 $VVET",
    tokens: 1187821.57,
    tx: "https://robinhoodchain.blockscout.com/tx/0xe8d40a752eb72639173e9dac79884b13c744b2c6e7b2a1900004f80889b81d0d",
  },
  {
    n: 5,
    date: "20 Dec 2026",
    amount: "1,175,873.81 $VVET",
    tokens: 1175873.81,
    tx: "https://robinhoodchain.blockscout.com/tx/0x634974cbc954645967b4600223707390fa385ce7dd859310b119fed54a3ad9e9",
  },
];

// Supply. Every token exists from launch; nothing is locked or vesting.
export const TOTAL_SUPPLY = 1_000_000_000;
export const TEAM_HOLDS = 5_000_000; // 0.5%, bought on the open market, tagged Team on FOMO
export const burned = () => BURNS.reduce((a, b) => a + b.tokens, 0);
