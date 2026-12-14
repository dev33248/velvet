// The one official $VVET contract, and every burn so far.
// A burn is only added here once its transaction exists.
export const VVET = {
  ticker: "$VVET",
  chain: "Robinhood Chain",
  address: "0x4b2979562ed0ee032b60bedc503550c7ab154728",
};

export interface Burn {
  n: number;
  date: string; // e.g. "14 Dec 2026"
  amount: string; // e.g. "1,250,000 $VVET"
  tx: string; // link to the transaction
}

export const BURNS: Burn[] = [
  {
    n: 1,
    date: "14 Dec 2026",
    amount: "12,856,211.96 $VVET",
    tx: "https://robinhoodchain.blockscout.com/tx/0xd56c9f3a6d05e0496a6fda336745772089bb330fbfd9cf7f990ee9064e9d29fb",
  },
];
