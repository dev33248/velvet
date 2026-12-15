import { NextResponse } from "next/server";
import { burned, TEAM_HOLDS, TOTAL_SUPPLY, VVET } from "@/lib/token";

// $VVET supply, for listing sites. ?q=circulating or ?q=total returns a plain
// number, which is the format CoinGecko and CoinMarketCap ask for.
export function GET(req: Request) {
  const b = Math.round(burned() * 100) / 100;
  // Circulating leaves out what the team holds, as CoinGecko defines it.
  const circulating = Math.round((TOTAL_SUPPLY - b - TEAM_HOLDS) * 100) / 100;
  const q = new URL(req.url).searchParams.get("q");
  const headers = { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" };
  if (q === "circulating") return new NextResponse(String(circulating), { headers: { ...headers, "content-type": "text/plain" } });
  if (q === "total") return new NextResponse(String(TOTAL_SUPPLY - b), { headers: { ...headers, "content-type": "text/plain" } });
  return NextResponse.json({ token: VVET.ticker, address: VVET.address, chain: VVET.chain, decimals: 18, maxSupply: TOTAL_SUPPLY, burned: b, teamHolds: TEAM_HOLDS, totalSupply: TOTAL_SUPPLY - b, circulatingSupply: circulating }, { headers });
}
