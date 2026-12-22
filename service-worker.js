const CACHE_NAME = "study-smarter-static-v11";
const SHELL_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./i18n.js",
  "./data.js",
  "./app.js",
  "./manifest.webmanifest",
  "./service-worker.js",
  "./assets/educ_logo.png",
  "./assets/apple-touch-icon.png",
  "./assets/pwa-icon-192.png",
  "./assets/pwa-icon-512.png",
  "./assets/qrcode-generator.js",
  "./app-url-config.js",
  "./assets/third-party-notices.txt"
];
const SHELL_PATHS = new Set(SHELL_FILES.map((file) => new URL(file, self.location.href).pathname));

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => (key.startsWith("learn-play-static-") || key.startsWith("study-smarter-static-")) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    const appShell = new URL("./index.html", self.location.href).href;
    event.respondWith(
      fetch(request).catch(() => caches.match(appShell))
    );
    return;
  }

  if (!SHELL_PATHS.has(url.pathname)) return;
  event.respondWith(
    caches.match(request, { ignoreSearch: true })
      .then((cached) => cached || fetch(request))
  );
});
