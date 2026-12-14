"use client";

import { useState } from "react";

// The contract address, with a button that copies it exactly.
export function Contract({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="ca">
      <code>{address}</code>
      <button className="pill" onClick={() => navigator.clipboard.writeText(address).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1600)))}>
        {copied ? "Copied" : "Copy address"}
      </button>
    </div>
  );
}
