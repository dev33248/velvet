import type { ReactNode } from "react";

export function SpicePanel({ title = "Add credit", robinhood = false, onBack, children }: {
  title?: string;
  robinhood?: boolean;
  onBack?: () => void;
  children: ReactNode;
}) {
  return <>
    <div className="box-head">
      {onBack && <button className="spice-back" aria-label="Choose another token" title="Choose another token" onClick={onBack}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
      </button>}
      <h2>{title}</h2>
      <span className="spice-brand">
        <img src={robinhood ? "/spice/robinhood.png" : "/spice/spicenet.svg"} alt="" width="22" height="22" />
        {robinhood ? "Robinhood Chain" : "Spice Flow"}
      </span>
    </div>
    <div className="body">{children}</div>
  </>;
}
