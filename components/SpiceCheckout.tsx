"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PrivyProvider, getEmbeddedConnectedWallet, useCreateWallet, useLoginWithSiwe, usePrivy, useWallets } from "@privy-io/react-auth";
import { getChainIdsByNetwork, getChainMeta, getTokenByAddress, requireViemChain } from "@spicenet-io/spiceflow-core";
import { SpiceFlowProvider, assetPositionId, relayerService, useSpiceSupply, type Asset, type BuildActionCallsContext, type UseSpiceSupplyResult } from "@spicenet-io/spiceflow-ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createPublicClient, createWalletClient, custom, formatUnits, getAddress, http, isAddress, isHash, parseUnits, toHex, type Address, type Chain, type EIP1193Provider } from "viem";
import { createConfig, injected, useConnection, WagmiProvider } from "wagmi";
import { reconnect } from "wagmi/actions";
import endpoints from "@/lib/spiceRpc.json";
import { claimCredit, paymentCalls, usdg, type CreditReceipt, type Topup } from "@/lib/velvetPay";
import { SpicePanel } from "./SpicePanel";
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
  onPaid: (receipt: CreditReceipt) => void;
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

  if (!address) return <SpicePanel><button className="btn" onClick={connect}>Connect your Velvet wallet</button></SpicePanel>;
  if (isReconnecting || !ready || (authenticated && !loaded)) return <SpicePanel><p role="status">Checking your wallet…</p></SpicePanel>;
  if (!current) return <SpicePanel><p role="alert">Sign in to Velvet and connect {short(payer)} to add credit.</p></SpicePanel>;
  if (authenticated && linked && embedded && !matches(embedded.address)) return (
    <SpiceFlowProvider provider="privy" network="mainnet" mode="7702" apiUrl={api} appName="Velvet"
      nativeChainId={usdg.chainId} supportedChainIds={ids} rpcOverrides={rpc} additionalSourceTokens={extra}>
      <Payment {...props} addToken={(chainId, address) => setExtra([{ chainId, address }])} />
    </SpiceFlowProvider>
  );
  if (authenticated && linked && hasWallet) return <SpicePanel><p role="status">Opening your Spice Flow wallet…</p></SpicePanel>;
  return (
    <SpicePanel title="Pay from another chain">
      <div className="spice-order">
        <TokenIcon asset={usdg} />
        <div><strong>${order.dollars} in Velvet credit</strong><small>USDG on Robinhood Chain · {short(payer)}</small></div>
      </div>
      <Networks />
      <p>{authenticated && !linked ? "This Spice Flow session belongs to a different wallet." : authenticated ?
        "Create your Spice Flow wallet through Privy to choose a token. You’ll review the cost before paying." :
        "Sign in with your Velvet wallet to choose a token. Spice Flow uses Privy to set up your funding wallet."}</p>
      {error && <p role="alert">{error}</p>}
      <button className="btn" disabled={working} onClick={setup}>{working ? "Check your wallet" :
        !authenticated ? "Sign in with your wallet" : linked ? "Create funding wallet" : "Sign out of Spice Flow"}</button>
    </SpicePanel>
  );
}

function ChainIcon({ id }: { id: number }) {
  return <img className="spice-chain" src={getChainMeta(id)?.logo} width="23" height="23" alt="" />;
}

function TokenIcon({ asset, badge }: { asset: Pick<Asset, "address" | "chainId" | "symbol">; badge?: boolean }) {
  const token = getTokenByAddress(asset.address, asset.chainId);
  const logo = token && ["ETH", "USDC", "USDG"].includes(token.symbol) ? `/spice/${token.symbol}.png` : token?.logo;
  return <span className="spice-icon" aria-hidden="true">
    {logo ? <img src={logo} alt="" /> : asset.symbol.slice(0, 1)}
    {badge && <ChainIcon id={asset.chainId} />}
  </span>;
}

function Networks({ chain, choose }: { chain?: number; choose?: (id: number) => void }) {
  return <div className="spice-networks">
    {ids.map(id => {
      const label = <><ChainIcon id={id} />{network(id)}</>;
      return choose ? <button key={id} aria-pressed={chain === id} onClick={() => choose(chain === id ? 0 : id)}>{label}</button> :
        <span key={id}>{label}</span>;
    })}
  </div>;
}

const units = (amount: bigint, token: { decimals: number; symbol: string }) => `${formatUnits(amount, token.decimals)} ${token.symbol}`;
const recoveryKey = ({ pay, dollars }: Topup) => `velvet-${pay.toLowerCase()}-${dollars}`;

function PaymentProgress({ order, status, source, direct, checking }: {
  order: Topup;
  status: UseSpiceSupplyResult["status"];
  source: Asset | null;
  direct: boolean;
  checking: boolean;
}) {
  const { payer, pay, dollars } = order;
  // Only report individual calls when the SDK has a matching execution record.
  // A missing record or a pending source transfer cannot prove approval.
  const action = status.activity.actions.find(a => a.actionId === status.actionId);
  const execution = action?.externalExecution;
  const calls = execution?.executionMode === "direct" && execution.chainId === usdg.chainId && execution.recoveryKey === recoveryKey(order)
    && execution.executor.toLowerCase() === payer.toLowerCase() && execution.inputToken.toLowerCase() === usdg.address
    && execution.inputAmount === parseUnits(dollars, usdg.decimals).toString()
    && execution.calls.length === 2 && execution.calls[0].to.toLowerCase() === usdg.address
    && execution.calls[1].to.toLowerCase() === pay.toLowerCase() ? execution.calls : null;
  const approved = calls?.[0].status === "confirmed";
  const active = calls?.[approved ? 1 : 0];
  if (checking || status.finalizing || (execution?.status === "complete" && approved && active?.status === "confirmed")) return <div className="spice-center" role="status">
    <span className="spice-spinner" />
    <h3>Verifying your payment</h3>
    <p>Checking the VelvetPay receipt for ${dollars}.</p>
  </div>;
  const failed = execution?.status === "failed" || execution?.status === "unverified-envelope" ||
    execution?.calls.some(c => ["conflict", "reverted", "unverified"].includes(c.status));
  if (failed || status.error || status.recoveryError || status.canRetry || status.submissionStatus === "unknown") return (
    <div className="spice-center" role="status">
      <h3>{status.canRetry ? "Resume your payment" : "Checking payment status"}</h3>
      {!status.error && !status.recoveryError && <p>{failed ? "The wallet transaction could not be verified." : status.statusMsg}</p>}
    </div>
  );
  if ((execution?.status === "awaiting-wallet" || execution?.status === "pending") &&
      (active?.status === "prepared" || active?.status === "submitted")) {
    const submitted = active.status === "submitted";
    return <div className="spice-wallet" role="status">
      <div className="spice-steps" aria-hidden="true"><i className={approved ? "complete" : "current"} /><i className={approved ? "current" : ""} /></div>
      <h3>{approved ? "2 of 2 · " : "1 of 2 · "}{submitted ? (approved ? "Payment submitted" : "Approval submitted") :
        (approved ? "Confirm your payment" : "Allow VelvetPay to use USDG")}</h3>
      <div className="spice-order">
        <TokenIcon asset={usdg} />
        <div><strong>{dollars} USDG</strong><small>{approved ? `$${dollars} in Velvet credit` : "Approval for this payment only"}</small></div>
      </div>
      <dl className="spice-review">
        <dt>Signed-in wallet</dt><dd>{short(payer)}</dd>
        <dt>{approved ? "Pay to" : "Spender"}</dt><dd>VelvetPay · {short(pay)}</dd>
        <dt>Network fee</dt><dd>Paid in ETH on Robinhood Chain</dd>
      </dl>
      <p className="spice-caption">{submitted ? "Waiting for confirmation on Robinhood Chain…" : "Follow the prompts in your wallet."}</p>
    </div>;
  }
  const funding = !direct && source && (!execution || (calls?.[0].status === "unsubmitted" && action?.status === "executing"));
  return <div className="spice-center" role="status">
    {funding && <div className="spice-route" aria-hidden="true">
      <div><TokenIcon asset={source} /><b>{source.symbol}</b><small>{network(source.chainId)}</small></div>
      <div className="spice-track"><img src="/spice/spicenet.svg" alt="" width="34" height="34" /></div>
      <div><TokenIcon asset={usdg} /><b>USDG</b><small>Robinhood Chain</small></div>
    </div>}
    <h3>{funding && status.step === "executing" ? "Funding your signed-in wallet" : `$${dollars} in Velvet credit`}</h3>
    <p>{status.statusMsg || "Check your wallet for the next step."}</p>
  </div>;
}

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
    const credit = await claimCredit(order, receipt);
    if (mounted.current) onPaid(credit);
  }
  const buildActionCalls = useCallback((amount: bigint, ctx: BuildActionCallsContext) =>
    paymentCalls(order, orderId, amount, ctx), [order, orderId]);
  const flow = useSpiceSupply({
    selectedAsset: source && { asset: source, amount: dollars },
    includeExternalWalletAssets: true, includeCrossChainEmbeddedAssets: true, sourceChains: ids,
    destinationToken: usdg, amountDirection: "output", paymentAmount: dollars, recipient: payer,
    actionExecution: { wallet: "external", recoveryKey: recoveryKey(order) },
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
  const direct = flow.flags.directExecutionFeeNote;
  if (status.finalizationError) return <SpicePanel robinhood>
    <p role="alert">Your payment was sent. Retry the credit check without paying again.</p>
    <p className="spice-hash">{status.txHash}</p>
    <button className="btn" onClick={flow.retryFinalization}>Check credit</button>
  </SpicePanel>;
  if (busy || status.pending || status.canRetry || status.submissionStatus === "unknown") return <SpicePanel robinhood>
    <PaymentProgress order={order} status={status} source={source} direct={direct} checking={checking} />
    {problem && <p role="alert">{problem}</p>}
    {status.canRetry && <button className="btn" disabled={!flow.canExecute} onClick={flow.submitPay}>Try again</button>}
  </SpicePanel>;
  if (!source) return <SpicePanel title="Pay with">
    <Networks chain={chain} choose={id => { setChain(id); setToken(""); }} />
    {chain > 0 && <input className="spice-token" aria-label="Token contract address" placeholder="Find a token by contract address" value={token}
      onChange={e => {
        const value = e.target.value.trim();
        setToken(value);
        if (isAddress(value)) addToken(chain, value);
      }} />}
    <div className="spice-labels"><span>{chain ? network(chain) : "All networks"}</span><span>Wallet balance</span></div>
    <div className="spice-list">
      {sources.map(a => <button key={assetPositionId(a)} onClick={() => setSource(a)}>
        <TokenIcon asset={a} badge />
        <span><b>{a.symbol}</b> · {network(a.chainId)}<small>{a.location === "external" ? "Velvet wallet" : "Spice Flow wallet"}
          {!a.isNative && <span className="spice-address"> · {short(a.address)}</span>}</small></span>
        <strong>{Number(formatUnits(a.balance, a.decimals)).toLocaleString("en-US", { maximumSignificantDigits: 7 })} {a.symbol}</strong>
      </button>)}
    </div>
    {token && !isAddress(token) ? <p>Enter a valid token contract address.</p> :
      !sources.length && <p role="status">{assets.loading || assets.refreshing ? "Checking balances…" :
        assets.error || "No eligible balance here. Try another network."}</p>}
    {sources.length > 0 && <p className="spice-caption">Choose a token to add ${dollars} of Velvet credit.</p>}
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
  </SpicePanel>;

  const ready = fees.ready && preview && sourceSpendCap !== undefined && sourceSpendCap > 0n && !quoteError;
  const gasSource = externalGasReserve?.fundingSource;
  const maximum = ready ? formatUnits(sourceSpendCap, source.decimals) : "…";
  const compact = maximum.length > 11;
  // The SDK includes source gas in the destination-denominated preview.
  // Only the separately itemized wallet reserve needs to come out here.
  return <SpicePanel title="Review funding" onBack={() => setSource(null)}>
    <div className="spice-tickets">
      <div>
        <small>{direct ? "You pay" : "Spending limit"}</small>
        <strong><TokenIcon asset={source} />{compact ? `≈${Number(maximum).toLocaleString("en-US", { maximumSignificantDigits: 6 })}` : maximum} {source.symbol}</strong>
        <span><ChainIcon id={source.chainId} />{network(source.chainId)}</span>
      </div>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7" /></svg>
      <div>
        <small>{direct ? "Velvet payment" : "Your signed-in wallet receives"}</small>
        <strong><TokenIcon asset={usdg} />{dollars} USDG</strong>
        <span><ChainIcon id={usdg.chainId} />Robinhood Chain</span>
      </div>
    </div>
    <dl className="spice-review">
      {source.location !== "external" && <><dt>Pay from</dt><dd>Spice Flow · <span className="spice-address">{short(source.owner!)}</span></dd></>}
      {!source.isNative && <><dt>Token contract</dt><dd title={source.address}>{short(source.address)}</dd></>}
      {!direct && <><dt>Maximum spend <span>· 1% slippage</span></dt><dd>{maximum} {source.symbol}</dd></>}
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
      <dt>Signed-in wallet</dt><dd>{source.location === "external" && "Velvet · "}{short(payer)}</dd>
    </dl>
    {!direct && source.location === "external" && assets.embeddedWalletAddress &&
      <p>Confirm the transfer to your Spice Flow wallet <span className="spice-address">({short(assets.embeddedWalletAddress)})</span> for conversion. Source gas is separate.</p>}
    {problem ? <p role="alert">{problem}</p> : flow.amount.isInsufficientBalance && fees.ready ?
      <p role="alert">Not enough {source.symbol} to cover the payment and fees.</p> : !ready && <p role="status">Getting your quote…</p>}
    <button className="btn" disabled={!flow.canExecute || !ready} onClick={flow.submitPay}>{direct ? `Pay $${dollars}` : "Sign funding request"}</button>
    <p className="spice-caption">Next, approve {dollars} USDG and pay VelvetPay <span className="spice-address">({short(pay)})</span>. Your wallet pays gas in ETH on Robinhood Chain.</p>
  </SpicePanel>;
}
