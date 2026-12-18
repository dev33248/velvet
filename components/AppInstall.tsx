"use client";

import { useEffect, useState } from "react";
import { useModal } from "./Wallet";

type Ask = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// Registers the service worker, and offers to install Velvet as an app where the
// browser allows it. On an iPhone there is no install prompt, so it shows the two
// taps that do the same thing.
export function useAppInstall() {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(true);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    const ua = navigator.userAgent;
    setIos(/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1));
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => null);
    const before = (e: Event) => (e.preventDefault(), setAsk(e as Ask));
    const done = () => (setInstalled(true), setAsk(null));
    window.addEventListener("beforeinstallprompt", before);
    window.addEventListener("appinstalled", done);
    return () => (window.removeEventListener("beforeinstallprompt", before), window.removeEventListener("appinstalled", done));
  }, []);

  const install = async () => {
    if (!ask) return setHelp(true);
    await ask.prompt();
    if ((await ask.userChoice).outcome === "accepted") setInstalled(true);
    setAsk(null);
  };
  // Offered when the browser has said it can install, or on an iPhone where it's done by hand.
  return { can: !installed && (!!ask || ios), ios, install, help, closeHelp: () => setHelp(false) };
}

export function InstallHelp({ ios, onClose }: { ios: boolean; onClose: () => void }) {
  useModal(onClose);
  return (
    <div className="dash-modal">
      <div className="veil" role="dialog" aria-modal="true" aria-label="Install Velvet" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div className="box modal">
          <div className="box-head">
            <h2>Install Velvet</h2>
          </div>
          <div className="body">
            {ios ? (
              <ol className="install-steps">
                <li>Open this page in Safari.</li>
                <li>Tap the Share button at the bottom of the screen.</li>
                <li>Choose "Add to Home Screen", then "Add".</li>
              </ol>
            ) : (
              <p>Open your browser's menu and choose "Install app" or "Add to Home screen".</p>
            )}
            <p className="quiet">Velvet then opens like any other app, with your machines one tap away.</p>
            <button className="btn" style={{ marginTop: 14 }} onClick={onClose}>
              Got it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
