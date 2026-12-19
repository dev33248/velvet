"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PrivyProvider, getEmbeddedConnectedWallet, useCreateWallet, useLoginWithSiwe, usePrivy, useWallets } from "@privy-io/react-auth";
import { getChainIdsByNetwork, getChainMeta, requireViemChain } from "@spicenet-io/spiceflow-core";
import { SpiceFlowProvider, assetPositionId, relayerService, useSpiceSupply, type Asset, type BuildActionCallsContext } from "@spicenet-io/spiceflow-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createPublicClient, createWalletClient, custom, formatUnits, getAddress, http, isAddress, isHash, toHex, type Address, type Chain, type EIP1193Provider } from "viem";
import { createConfig, injected, useConnection, WagmiProvider } from "wagmi";
import { reconnect } from "wagmi/actions";
import endpoints from "@/lib/spiceRpc.json";
import { claimCredit, paymentCalls, usdg, type Topup } from "@/lib/velvetPay";
import { eth, short, useWallet } from "./Wallet";

const api = "https://tx-submission-api.spicenet.io";
const ids = getChainIdsByNetwork("mainnet");
const rpc: Record<number, string> = { ...endpoints, 4663: process.env.NEXT_PUBLIC_RPC_URL! };
const networks = ids.map(id => ({
  ...requireViemChain(id), rpcUrls: { default: { http: [rpc[id]] } },
}));
const chains: [Chain, ...Chain[]] = [networks[0], ...networks.slice(1)];
const network = (id: number) => id === 56 ? "BNB Chain" : id === 4663 ? "Robinhood Chain" : getChainMeta(id)?.displayName;
const reader = createPublicClient({ transport: http(rpc[usdg.chainId]) });
const provider = () => eth() as EIP1193Provider | undefined;
const config = createConfig({
  chains, transports: Object.fromEntries(ids.map(id => [id, http(rpc[id])])),
  storage: null, multiInjectedProviderDiscovery: false,
  connectors: [injected({ target: { id: "velvet", name: "Velvet wallet", provider }, shimDisconnect: false })],
});
relayerService.setBaseUrl(api);

type Props = {
  order: Topup;
  signedIn?: string;
  onBusy: (busy: boolean) => void;
  onPaid: (balance: number) => void;
};

export default function SpiceCheckout(props: Props) {
  const [query] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={query}>
        <PrivyProvider appId="cmltzt02300i20cl8zqgzgho8" config={{
          supportedChains: chains, loginMethods: ["wallet"], appearance: { theme: "dark" },
          embeddedWallets: { ethereum: { createOnLogin: "all-users" } },
        }}>
          <Checkout {...props} />
        </PrivyProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

function Checkout(props: Props) {
  const { order, signedIn, onBusy } = props;
  const { ready, authenticated, user, logout } = usePrivy();
  const { generateSiweMessage, loginWithSiwe } = useLoginWithSiwe();
  const { createWallet } = useCreateWallet();
  const { wallets, ready: loaded } = useWallets();
  const { address, connect } = useWallet();
  const { address: selected, isReconnecting } = useConnection();
  // Reuse the wallet Velvet authorized. Reconnecting on each render would
  // detach the payment controller just as the first signature was requested.
  useEffect(() => { if (address) void reconnect(config); }, [address]);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [extra, setExtra] = useState<{ chainId: number; address: Address }[]>([]);
  const payer = getAddress(order.payer);
  const matches = (a?: string | null) => a?.toLowerCase() === payer.toLowerCase();
  const linked = user?.linkedAccounts.some(a => a.type === "wallet" && a.chainType === "ethereum" && a.connectorType !== "embedded" && matches(a.address));
  const hasWallet = user?.linkedAccounts.some(a => a.type === "wallet" && a.chainType === "ethereum" && a.connectorType === "embedded");
  const embedded = getEmbeddedConnectedWallet(wallets);
  const current = matches(signedIn) && matches(address) && matches(selected);

  async function setup() {
    setWorking(true);
    onBusy(true);
    setError("");
    try {
      if (authenticated && !linked) await logout();
      else if (authenticated) await createWallet();
      else {
        const wallet = createWalletClient({ transport: custom(provider()!) });
        const [active] = await wallet.getAddresses();
        if (!matches(active)) throw new Error("Switch to your Velvet wallet.");
        const message = await generateSiweMessage({ address: payer, chainId: `eip155:${await wallet.getChainId()}` });
        const signature = await wallet.signMessage({ account: payer, message });
        await loginWithSiwe({ message, signature, connectorType: "injected" });
      }
    } catch (e) {
      setError(/reject|denied|cancel/i.test(String(e)) ? "Sign-in cancelled." : "Couldn't open your Spice Flow wallet. Please try again.");
    } finally {
      setWorking(false);
      onBusy(false);
    }
  }

  if (!address) return <button className="btn" onClick={connect}>Connect your Velvet wallet</button>;
  if (isReconnecting || !ready || (authenticated && !loaded)) return <p role="status">Checking your wallet…</p>;
  if (!current) return <p role="alert">Sign in to Velvet and connect {short(payer)} to add credit.</p>;
  if (authenticated && linked && embedded && !matches(embedded.address)) return (
    <SpiceFlowProvider provider="privy" network="mainnet" mode="7702" apiUrl={api} appName="Velvet"
      nativeChainId={usdg.chainId} supportedChainIds={ids} rpcOverrides={rpc} additionalSourceTokens={extra}>
      <Payment {...props} addToken={(chainId, address) => setExtra([{ chainId, address }])} />
    </SpiceFlowProvider>
  );
  if (authenticated && linked && hasWallet) return <p role="status">Opening your Spice Flow wallet…</p>;
  return (
    <>
      <div className="spice-amount">${order.dollars} in GPU credit</div>
      <p>Spice Flow converts eligible tokens from these networks to USDG for {short(payer)} on Robinhood Chain.</p>
      <Networks />
      <p>{authenticated && !linked ? "This Spice Flow session belongs to a different wallet." :
        "Sign in with your Velvet wallet to open a Spice Flow wallet through Privy. Review the cost before sending funds."}</p>
      {error && <p role="alert">{error}</p>}
      <button className="btn" disabled={working} onClick={setup}>{working ? "Check your wallet" :
        !authenticated ? "Sign in with your wallet" : linked ? "Create funding wallet" : "Sign out of Spice Flow"}</button>
    </>
  );
}

function Networks({ chain, choose }: { chain?: number; choose?: (id: number) => void }) {
  return <div className="spice-networks">
    {ids.map(id => {
      const label = <><img src={getChainMeta(id)?.logo} width="22" height="22" alt="" />{network(id)}</>;
      return choose ? <button key={id} aria-pressed={chain === id} onClick={() => choose(chain === id ? 0 : id)}>{label}</button> :
        <span key={id}>{label}</span>;
    })}
  </div>;
}

const units = (amount: bigint, token: { decimals: number; symbol: string }) => `${formatUnits(amount, token.decimals)} ${token.symbol}`;

function Payment({ order, onBusy, onPaid, addToken }: Props & { addToken: (chainId: number, address: Address) => void }) {
  const [orderId] = useState(() => toHex(crypto.getRandomValues(new Uint8Array(32))));
  const [chain, setChain] = useState(0);
  const [token, setToken] = useState("");
  const [source, setSource] = useState<Asset | null>(null);
  const [checking, setChecking] = useState(false);
  const [receiptError, setReceiptError] = useState("");
  const { payer, dollars, pay } = order;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  async function creditReceipt(hash: string) {
    if (!isHash(hash)) throw new Error("Waiting for the VelvetPay receipt.");
    const receipt = await reader.getTransactionReceipt({ hash });
    const balance = await claimCredit(order, receipt);
    if (mounted.current) onPaid(balance);
  }
  const buildActionCalls = useCallback((amount: bigint, ctx: BuildActionCallsContext) =>
    paymentCalls(order, orderId, amount, ctx), [order, orderId]);
  const flow = useSpiceSupply({
    selectedAsset: source && { asset: source, amount: dollars },
    includeExternalWalletAssets: true, includeCrossChainEmbeddedAssets: true, sourceChains: ids,
    destinationToken: usdg, amountDirection: "output", paymentAmount: dollars, recipient: payer,
    actionExecution: { wallet: "external", recoveryKey: `velvet-${pay.toLowerCase()}-${dollars}` },
    maxSlippage: 0.01, buildActionCalls,
    async beforeSubmit(review) {
      if (review.operationKey !== flow.operationKey || review.feeQuote !== flow.feeQuote)
        throw new Error("Review the latest cost and try again.");
      const [accounts, account] = await Promise.all([
        provider()?.request({ method: "eth_accounts" }),
        fetch("/api/account", { cache: "no-store", signal: AbortSignal.timeout(10000) }).then(r => r.ok ? r.json() : null),
      ]);
      if (accounts?.[0]?.toLowerCase() !== payer.toLowerCase() || account?.wallet?.toLowerCase() !== payer.toLowerCase())
        throw new Error("Return to your signed-in Velvet wallet.");
    },
    onSuccess: creditReceipt,
  });
  const { assets, fees, quote, status } = flow;
  const { preview, sourceSpendCap, externalGasReserve } = fees;
  const busy = status.isExecuting || status.finalizing || checking;
  useEffect(() => {
    onBusy(busy);
    return () => onBusy(false);
  }, [onBusy, busy]);
  const sources = assets.selectable.filter(a => (!chain || a.chainId === chain) && ids.includes(a.chainId) &&
    a._source === "wallet" && a.owner && a.owner.toLowerCase() ===
      (a.location === "external" ? payer : assets.embeddedWalletAddress)?.toLowerCase() &&
    !a.balanceError && !a.balanceStatus && a.balance > 0n &&
    (!isAddress(token) || token.toLowerCase() === a.address.toLowerCase()));
  const quoteError = fees.error || quote.quoteError || flow.capability?.reason;
  const problem = status.error || status.recoveryError || quoteError;
  if (status.finalizationError) return <>
    <p role="alert">Your payment was sent. Retry the credit check without paying again.</p>
    <p className="spice-hash">{status.txHash}</p>
    <button className="btn" onClick={flow.retryFinalization}>Check credit</button>
  </>;
  if (busy || status.pending || status.canRetry || status.submissionStatus === "unknown") return <>
    <div className="spice-amount">${dollars} in GPU credit</div>
    <p role="status">{status.finalizing || checking ? "Checking your VelvetPay receipt and adding credit…" :
      status.statusMsg || "Confirm the request in your wallet."}</p>
    {problem && <p role="alert">{problem}</p>}
    {status.canRetry && <button className="btn" disabled={!flow.canExecute} onClick={flow.submitPay}>Try again</button>}
  </>;
  if (!source) return <>
    <div className="spice-amount">Pay with</div>
    <Networks chain={chain} choose={id => { setChain(id); setToken(""); }} />
    {chain > 0 && <input className="spice-token" aria-label="Token contract address" placeholder="Find a token by contract address" value={token}
      onChange={e => {
        const value = e.target.value.trim();
        setToken(value);
        if (isAddress(value)) addToken(chain, value);
      }} />}
    <div className="spice-list">
      {sources.map(a => <button key={assetPositionId(a)} onClick={() => setSource(a)}>
        <span><b>{a.symbol}</b> · {network(a.chainId)}<small>{a.location === "external" ? "Velvet wallet" : "Spice Flow wallet"}
          {!a.isNative && ` · ${short(a.address)}`}</small></span>
        <strong>{Number(formatUnits(a.balance, a.decimals)).toLocaleString("en-US", { maximumSignificantDigits: 7 })}</strong>
      </button>)}
    </div>
    {token && !isAddress(token) ? <p>Enter a valid token contract address.</p> :
      !sources.length && <p role="status">{assets.loading || assets.refreshing ? "Checking balances…" :
        assets.error || "No eligible balance here. Try another network."}</p>}
    {problem && <p role="alert">{problem}</p>}
    <details className="spice-receipt">
      <summary>Already paid? Check a receipt</summary>
      <p>Use the Robinhood Chain transaction for your ${dollars} VelvetPay payment.</p>
      <form onSubmit={async e => {
        e.preventDefault();
        const hash = String(new FormData(e.currentTarget).get("hash")).trim();
        if (!isHash(hash) || busy) return;
        setChecking(true);
        setReceiptError("");
        try {
          await creditReceipt(hash);
        } catch {
          setReceiptError("We couldn't confirm that payment. Check the hash and credit amount.");
        } finally {
          setChecking(false);
        }
      }}>
        <input className="spice-token" name="hash" aria-label="VelvetPay transaction hash" required pattern="0x[0-9a-fA-F]{64}" placeholder="Payment hash (0x…)" />
        <button className="btn">Check credit</button>
      </form>
    </details>
    {receiptError && <p role="alert">{receiptError}</p>}
  </>;

  const direct = flow.flags.directExecutionFeeNote;
  const ready = fees.ready && preview && sourceSpendCap !== undefined && sourceSpendCap > 0n && !quoteError;
  const gasSource = externalGasReserve?.fundingSource;
  // The SDK includes source gas in the destination-denominated preview.
  // Only the separately itemized wallet reserve needs to come out here.
  return <>
    <div className="spice-amount">Review funding</div>
    <dl className="spice-review">
      <dt>Pay from</dt><dd>{source.symbol} on {network(source.chainId)}<small>{source.location === "external" ? "Velvet" : "Spice Flow"} · {short(source.owner!)}</small>{!source.isNative && <small>{short(source.address)}</small>}</dd>
      <dt>Maximum spend</dt><dd>{ready ? units(sourceSpendCap, source) : "…"}</dd>
      <dt>Velvet credit</dt><dd>{dollars} USDG<small>Robinhood Chain · {short(payer)}</small></dd>
      {ready && !direct && <>
        <dt>Network fees included</dt><dd>{units(preview.gasFee + (preview.bridgeFee ?? 0n) - (externalGasReserve?.feeAmount ?? 0n), preview)}</dd>
        <dt>Spicenet fee included</dt><dd>{units(preview.spicenetFee, preview)}</dd>
        {externalGasReserve && externalGasReserve.nativeAmount > 0n && <>
          <dt>Gas for your wallet</dt><dd>{formatUnits(externalGasReserve.nativeAmount, 18)} ETH
            {!gasSource && <small>{units(externalGasReserve.feeAmount, preview)} included</small>}</dd>
          {gasSource && <><dt>Extra spend for gas</dt><dd>Up to {units(gasSource.amount, gasSource.asset)}
            <small>Spice Flow · {network(gasSource.asset.chainId)} · {short(assets.embeddedWalletAddress!)}</small></dd></>}
        </>}
      </>}
    </dl>
    <p>{!direct && (source.location === "external" && assets.embeddedWalletAddress ? `Confirm the transfer to your Spice Flow wallet (${short(assets.embeddedWalletAddress)}). Source gas is separate. ` : "")}
      {!direct && "Authorize funding and conversion with up to 1% slippage. "}
      Approve {dollars} USDG and pay VelvetPay ({short(pay)}) from your Velvet wallet. Wallet gas is paid in ETH on Robinhood Chain.</p>
    {problem ? <p role="alert">{problem}</p> : flow.amount.isInsufficientBalance && fees.ready ?
      <p role="alert">Not enough {source.symbol} to cover the payment and fees.</p> : !ready && <p role="status">Getting your quote…</p>}
    <button className="btn" disabled={!flow.canExecute || !ready} onClick={flow.submitPay}>Pay ${dollars}</button>
    <button className="ghost" onClick={() => setSource(null)}>Choose another token</button>
  </>;
}
