"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const LINKS: [string, string][] = [
  ["/market", "Marketplace"],
  ["/machines", "My machines"],
  ["/#how", "How it works"],
  ["/#vram", "vRAM"],
  ["/agents", "Agents"],
  ["/docs", "Docs"],
];

// The menu bar links, with the page you're on marked.
export function Nav() {
  const path = usePathname();
  return (
    <nav>
      {LINKS.map(([href, label]) => (
        <a key={href} href={href} aria-current={href === path ? "page" : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}

// The phone menu. It closes when you pick a link or tap anywhere else.
export function PhoneMenu() {
  const path = usePathname();
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    fetch("/api/sweep").catch(() => null);
  }, []);
  useEffect(() => {
    const close = (e: Event) => {
      const d = ref.current;
      if (d?.open && !(e.target instanceof Node && d.querySelector("summary")?.contains(e.target))) d.open = false;
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <details className="menu" ref={ref}>
      <summary aria-label="Menu">
        <i />
        <i />
        <i />
      </summary>
      <div>
        {LINKS.map(([href, label]) => (
          <a key={href} href={href} aria-current={href === path ? "page" : undefined}>
            {label}
          </a>
        ))}
        <a href="/#faq">Questions</a>
      </div>
    </details>
  );
}
