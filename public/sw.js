/* Pocket Lab offline-first Service Worker (subpath-safe for Pages, localhost & Android WebView) */
const CACHE_STATIC = 'pocketlab-static-v1';
const CACHE_ASSETS = 'pocketlab-assets-v1';
const CACHE_DATA = 'pocketlab-data-v1';
const ACTIVE_CACHES = new Set([CACHE_STATIC, CACHE_ASSETS, CACHE_DATA]);

const IMMUTABLE_PREFIXES = [
  'assets/cards/',
  'assets/cards-atlas/',
  'assets/pokemon/',
  'assets/cries/',
  'assets/energy/',
  'assets/supporters/',
  'assets/cobblemon/',
  'assets/venues/',
  'assets/icons/'
];

const IMMUTABLE_EXACT = new Set([
  'assets/mark.svg'
]);

const STATIC_JSON_EXACT = new Set([
  'data/cards.json',
  'data/catalog.json',
  'data/card-atlas.json',
  'data/move-vfx.json',
  'data/ability-vfx.json',
  'data/sprites.json',
  'data/cobblemon-models.json',
  'data/supporter-silhouettes.json',
  'assets/han-fold.json'
]);

function getScopeBasePath() {
  try {
    if (self.registration && self.registration.scope) {
      return new URL(self.registration.scope).pathname.replace(/\/?$/, '/');
    }
  } catch {}
  return self.location.pathname.replace(/\/sw\.js$/i, '/').replace(/\/?$/, '/');
}

function toRelPath(pathname) {
  const base = getScopeBasePath();
  let rel = pathname;
  if (rel.startsWith(base)) {
    rel = rel.slice(base.length);
  } else if (rel.startsWith('/')) {
    rel = rel.slice(1);
  }
  return rel;
}

function isImmutableAsset(relPath) {
  if (IMMUTABLE_EXACT.has(relPath)) return true;
  if (/^assets\/Barlow.*\.ttf$/i.test(relPath)) return true;
  for (let i = 0; i < IMMUTABLE_PREFIXES.length; i++) {
    if (relPath.startsWith(IMMUTABLE_PREFIXES[i])) return true;
  }
  return false;
}

function isMetaJson(relPath) {
  return /^data\/meta[^/]*\.json$/i.test(relPath);
}

function isStaticJson(relPath) {
  if (STATIC_JSON_EXACT.has(relPath)) return true;
  return /^data\/[^/]+\.json$/i.test(relPath) && !isMetaJson(relPath);
}

function isCodeAsset(relPath) {
  return /\.(?:mjs|js|css|wasm)$/i.test(relPath);
}

function isNavigationRequest(request, relPath) {
  if (request.mode === 'navigate') return true;
  const accept = request.headers.get('accept') || '';
  if (accept.includes('text/html')) return true;
  if (relPath === '' || relPath.endsWith('/') || /\.html?$/i.test(relPath)) return true;
  return false;
}

function isCacheableResponse(response) {
  return Boolean(response && response.ok && response.status === 200 && response.type === 'basic');
}

async function cacheFirst(cacheName, request, key = request) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(key);
  if (cached) return cached;
  const response = await fetch(request);
  if (isCacheableResponse(response)) {
    cache.put(key, response.clone()).catch(() => {});
  }
  return response;
}

async function networkFirst(cacheName, request, key = request) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (isCacheableResponse(response)) {
      cache.put(key, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    const cached = await cache.match(key);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const base = getScopeBasePath();
      const shell = (await cache.match(base)) || (await cache.match(`${base}index.html`));
      if (shell) return shell;
    }
    throw err;
  }
}

async function staleWhileRevalidate(cacheName, request, event, key = request) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(key);
  const networkPromise = fetch(request)
    .then((response) => {
      if (isCacheableResponse(response)) {
        cache.put(key, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    if (event && typeof event.waitUntil === 'function') {
      event.waitUntil(networkPromise);
    }
    return cached;
  }
  const fresh = await networkPromise;
  if (fresh) return fresh;
  return fetch(request);
}

self.addEventListener('install', (event) => {
  event.waitUntil(Promise.resolve(self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('pocketlab-') && !ACTIVE_CACHES.has(k))
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (!request || request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('__52poke_card')) return;
  if (url.pathname.endsWith('/sw.js') || url.pathname === '/sw.js') return;

  const relPath = toRelPath(url.pathname);

  if (isNavigationRequest(request, relPath) || isMetaJson(relPath)) {
    const bucket = isMetaJson(relPath) ? CACHE_DATA : CACHE_STATIC;
    event.respondWith(networkFirst(bucket, request));
    return;
  }

  if (isImmutableAsset(relPath)) {
    event.respondWith(cacheFirst(CACHE_ASSETS, request, request.url));
    return;
  }

  if (isCodeAsset(relPath)) {
    if (url.search && url.search.length > 1) {
      // Versioned bundles (?v=...) are immutable per full URL including query string.
      event.respondWith(cacheFirst(CACHE_STATIC, request, request.url));
    } else {
      event.respondWith(staleWhileRevalidate(CACHE_STATIC, request, event, request.url));
    }
    return;
  }

  if (isStaticJson(relPath)) {
    event.respondWith(staleWhileRevalidate(CACHE_DATA, request, event, request.url));
  }
});
