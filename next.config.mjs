import withPWA from "next-pwa";

/**
 * Aura — PWA configuration.
 *
 * `next-pwa` builds the service worker (public/sw.js + workbox-*.js) ONLY
 * during `next build` (NODE_ENV === "production"). In development the plugin is
 * disabled so `next dev` stays fast and never serves a stale worker.
 *
 * `register: false` — next-pwa's auto-register injects a script into the
 * pages-router `main.js` entry, which doesn't exist in the App Router. We
 * register `/sw.js` ourselves in `components/ServiceWorkerRegister.tsx`.
 */
const withPWAInit = withPWA({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: false,
  skipWaiting: true,
  // Only precache same-origin routes; never cache the Google auth callbacks.
  runtimeCaching: [
    {
      urlPattern: ({ url }) => url.origin === "self",
      handler: "NetworkFirst",
      options: { cacheName: "aura-pages", networkTimeoutSeconds: 5 },
    },
  ],
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Hide the `x-powered-by: Next.js` header so we don't advertise the server.
  poweredByHeader: false,
};

export default withPWAInit(nextConfig);
