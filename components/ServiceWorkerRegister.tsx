"use client";

import { useEffect } from "react";

/**
 * Registers the service worker that `next-pwa` generates at build time
 * (`/sw.js`). Runs on the client only and only in production — during
 * development there is no service worker to register.
 *
 * Registered manually because next-pwa's auto-register targets the Pages
 * Router (`main.js` webpack entry), which the App Router does not have.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;

    const onLoad = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .catch((err) => console.error("[pwa] service worker registration failed:", err));
    };
    window.addEventListener("load", onLoad);
    return () => window.removeEventListener("load", onLoad);
  }, []);

  return null;
}
