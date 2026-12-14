"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ATTRS, LANGS, SKIP, translate } from "@/lib/i18n";

const KEY = "velvet.lang";
type Dict = Record<string, string>;
type Kept = { orig: string; shown: string };

// The language picker in the footer. The pages are written in English; this
// swaps the words on screen for the chosen language and keeps doing so as the
// page changes. Code samples and addresses are left alone, and so are the
// developer pages, which stay in English.
export function Lang() {
  const path = usePathname();
  const [lang, setLang] = useState("en");
  const dict = useRef<Dict | null>(null);
  const texts = useRef(new WeakMap<Text, Kept>());
  const attrs = useRef(new WeakMap<Element, Record<string, Kept>>());

  // A link can carry ?lang=es. Otherwise use the last choice in this browser.
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get("lang");
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    const want = asked ?? saved ?? "en";
    if (!LANGS.some(([id]) => id === want)) return;
    if (asked) {
      try {
        localStorage.setItem(KEY, asked);
      } catch {}
    }
    setLang(want);
  }, []);

  useEffect(() => {
    let off = false;
    const english = path === "/docs" || path === "/agents";

    const skip = (el: Element | null) => !el || !!el.closest(SKIP) || (english && !!el.closest(".ap-body"));
    const doText = (n: Text) => {
      if (skip(n.parentElement)) return;
      const now = n.nodeValue ?? "";
      const k = texts.current.get(n);
      const orig = k && k.shown === now ? k.orig : now;
      const next = (dict.current && translate(orig, dict.current)) ?? orig;
      texts.current.set(n, { orig, shown: next });
      if (next !== now) n.nodeValue = next;
    };
    const doAttrs = (el: Element) => {
      if (skip(el)) return;
      for (const a of ATTRS) {
        const now = el.getAttribute(a);
        if (now == null) continue;
        const all = attrs.current.get(el) ?? {};
        const k = all[a];
        const orig = k && k.shown === now ? k.orig : now;
        const next = (dict.current && translate(orig, dict.current)) ?? orig;
        all[a] = { orig, shown: next };
        attrs.current.set(el, all);
        if (next !== now) el.setAttribute(a, next);
      }
    };
    const sweep = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) return doText(root as Text);
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      const el = root as Element;
      doAttrs(el);
      el.querySelectorAll(ATTRS.map((a) => `[${a}]`).join(",")).forEach(doAttrs);
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) doText(n as Text);
    };

    const watch = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "characterData") sweep(m.target);
        else if (m.type === "attributes") doAttrs(m.target as Element);
        else m.addedNodes.forEach(sweep);
      }
    });
    const start = () => {
      if (off) return;
      document.documentElement.lang = lang;
      sweep(document.body);
      watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    };

    if (lang === "en") {
      dict.current = null;
      start();
    } else {
      fetch(`/i18n/${lang}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: Dict | null) => {
          dict.current = d;
          start();
        })
        .catch(() => null);
    }
    return () => {
      off = true;
      watch.disconnect();
    };
  }, [lang, path]);

  return (
    <label className="lang" data-keep>
      <span className="sr">Language</span>
      <select
        value={lang}
        aria-label="Language"
        onChange={(e) => {
          try {
            localStorage.setItem(KEY, e.target.value);
          } catch {}
          setLang(e.target.value);
        }}
      >
        {LANGS.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
