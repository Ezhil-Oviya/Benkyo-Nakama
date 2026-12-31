const CACHE_NAME = "benkyo-nakama-v3";
const STATIC_ASSETS = [
  "/",
  "/dashboard",
  "/speak",
  "/rapid",
  "/reading",
  "/vocabulary",
  "/kanji",
  "/grammar",
  "/interview",
  "/progress",
  "/settings",
  "/offline",
  "/manifest.json",
  "/icons/icon-192.svg",
  "/icons/icon-512.svg",
  "/icons/icon-maskable.svg",
];

// Read-only GET API endpoints cached for offline access
const CACHEABLE_API_PREFIXES = [
  "/api/vocabulary",
  "/api/kanji",
  "/api/grammar",
  "/api/progress",
  "/api/conversations",
  "/api/interviews",
  "/api/auth/me",
  "/api/integrations",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          STATIC_ASSETS.map((url) =>
            fetch(url, { credentials: "same-origin" })
              .then((res) => {
                if (res.ok) return cache.put(url, res);
              })
              .catch(() => undefined)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only intercept same-origin requests
  if (url.origin !== self.location.origin) {
    // Cache Google Fonts opportunistically for offline typography
    if (
      request.method === "GET" &&
      (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com")
    ) {
      event.respondWith(
        caches.match(request).then((cached) => {
          const net = fetch(request)
            .then((res) => {
              if (res.ok) {
                const copy = res.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
              }
              return res;
            })
            .catch(() => cached);
          return cached || net;
        })
      );
    }
    return;
  }

  // Handle API requests honestly
  if (url.pathname.startsWith("/api/")) {
    if (request.method !== "GET") {
      // Never fake AI or mutation responses offline
      event.respondWith(
        fetch(request).catch(
          () =>
            new Response(
              JSON.stringify({
                error: "You are offline. Network is required for cloud AI and server sync.",
                offline: true,
              }),
              { status: 503, headers: { "Content-Type": "application/json" } }
            )
        )
      );
      return;
    }

    const isCacheable = CACHEABLE_API_PREFIXES.some(
      (prefix) => url.pathname === prefix || url.pathname.startsWith(prefix + "/")
    );
    if (isCacheable) {
      event.respondWith(
        fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() =>
            caches.match(request).then(
              (cached) =>
                cached ||
                new Response(
                  JSON.stringify({
                    error: "Offline: showing cached data unavailable for this endpoint.",
                    offline: true,
                  }),
                  { status: 503, headers: { "Content-Type": "application/json" } }
                )
            )
          )
      );
    }
    return;
  }

  if (request.method !== "GET") return;

  // Navigation requests (HTML pages): network-first, fallback to exact cached page / route shell / offline page
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy));
          }
          return response;
        })
        .catch(async () => {
          const exact = await caches.match(request);
          if (exact) return exact;
          const byPath = await caches.match(url.pathname);
          if (byPath) return byPath;
          // For dynamic sub-routes (e.g. /vocabulary/[id], /kanji/[char]), fall back to parent shell if cached
          const segments = url.pathname.split("/").filter(Boolean);
          if (segments.length >= 2) {
            const parent = await caches.match(`/${segments[0]}`);
            if (parent) return parent;
          }
          return (
            (await caches.match("/dashboard")) ||
            (await caches.match("/offline")) ||
            (await caches.match("/"))
          );
        })
    );
    return;
  }

  // Immutable Next.js static bundles & icons: cache-first
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => new Response("", { status: 504 }));
      })
    );
    return;
  }

  // Other GET requests (manifest, RSC payloads, etc.): stale-while-revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
