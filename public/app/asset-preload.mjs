// Smart asset preloader & Service Worker bootstrapper (100% same-origin, SSR/Node-safe).
import { STADIUM_VENUES } from './venues.mjs';

const ENERGY_ICON_KEYS = [
  'grass', 'fire', 'water', 'lightning', 'psychic', 'fighting',
  'darkness', 'metal', 'colorless', 'dragon', 'fairy', 'trainer'
];

const VENUE_SLUG_BY_NAME = new Map();
for (const v of STADIUM_VENUES) {
  if (v?.label && v?.id) VENUE_SLUG_BY_NAME.set(v.label, v.id);
}

function resolveVenueTextureUrl(card) {
  if (!card || card.type !== 'trainer' || String(card.subtype || '').toLowerCase() !== 'stadium') return '';
  const name = String(card.name || '').trim();
  const slug = VENUE_SLUG_BY_NAME.get(name);
  if (!slug) return '';
  const rev = ['prism', 'plaza', 'barrier', 'forest', 'station', 'crater'].includes(slug) ? 3 : 2;
  return `assets/venues/${slug}.webp?v=${rev}`;
}

const decodedImageUrls = new Set();
const inflightImageUrls = new Map();
const warmedFetchUrls = new Set();

function isLocalhostHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

function isBrowserReady() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function resolveCardByEntry(entry, cardsById) {
  if (!entry) return null;
  if (typeof entry === 'object' && entry.id && (entry.set || entry.nameEn || entry.name || entry.type)) {
    return entry;
  }
  const id = typeof entry === 'string'
    ? entry
    : (entry.id || entry.cardId || '');
  if (!id || !cardsById) return null;
  if (cardsById instanceof Map) return cardsById.get(id) || null;
  if (typeof cardsById === 'object') return cardsById[id] || null;
  return null;
}

function resolveLocalCardUrl(cardOrUrl) {
  if (!cardOrUrl) return '';
  if (typeof cardOrUrl === 'string') {
    const trimmed = cardOrUrl.trim();
    if (!trimmed) return '';
    if (trimmed.includes('/') || trimmed.endsWith('.webp') || trimmed.endsWith('.png')) {
      return /^https?:\/\//i.test(trimmed) ? '' : trimmed;
    }
    const idx = trimmed.lastIndexOf('-');
    if (idx <= 0) return '';
    const setCode = trimmed.slice(0, idx);
    const numStr = trimmed.slice(idx + 1).padStart(3, '0');
    return `assets/cards/${encodeURIComponent(setCode)}/${encodeURIComponent(numStr)}.webp`;
  }
  const idStr = String(cardOrUrl.id || '');
  const idx = idStr.lastIndexOf('-');
  if (idx <= 0) return '';
  const setCode = cardOrUrl.set || idStr.slice(0, idx);
  const numStr = idStr.slice(idx + 1).padStart(3, '0');
  return `assets/cards/${encodeURIComponent(setCode)}/${encodeURIComponent(numStr)}.webp`;
}

function normalizeSpeciesSlug(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+ex$/i, '')
    .replace(/['’.\u0027]/g, '')
    .replace(/♀/g, '-f')
    .replace(/♂/g, '-m')
    .replace(/\s+/g, '-');
}

function resolveSpriteSlug(card, spriteMap) {
  if (!card || (card.type && card.type !== 'pokemon')) return '';
  const rawEn = card.limitName || card.nameEn || '';
  if (!rawEn) return '';
  const byName = (spriteMap && typeof spriteMap.byNameEn === 'object') ? spriteMap.byNameEn : spriteMap;
  const hit = byName && byName[rawEn];
  if (typeof hit === 'string' && hit) return hit;
  return normalizeSpeciesSlug(rawEn);
}

function resolveCobblemonFlag(slug, cobblemonMap) {
  if (!slug || !cobblemonMap || typeof cobblemonMap !== 'object') return false;
  const entry = cobblemonMap[slug];
  if (!entry) return false;
  return Boolean(Array.isArray(entry) ? Number(entry[0]) : Number(entry));
}

function resolveSupporterFile(card, supporterMap) {
  if (!card || !supporterMap || typeof supporterMap !== 'object') return '';
  if (card.type === 'pokemon') return '';
  const mapObj = (supporterMap.byName && typeof supporterMap.byName === 'object')
    ? supporterMap.byName
    : supporterMap;
  const file = mapObj[card.name] || mapObj[card.nameEn] || '';
  return typeof file === 'string' && file ? file : '';
}

function decodeOneImage(url, priority = 'low') {
  if (!url || !isBrowserReady() || typeof Image === 'undefined') return Promise.resolve(false);
  if (decodedImageUrls.has(url)) return Promise.resolve(true);
  if (inflightImageUrls.has(url)) return inflightImageUrls.get(url);

  const p = new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    try {
      if ('fetchPriority' in img) img.fetchPriority = priority;
    } catch {}
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      inflightImageUrls.delete(url);
      if (ok) decodedImageUrls.add(url);
      resolve(ok);
    };
    img.addEventListener('load', () => {
      if (typeof img.decode === 'function') {
        img.decode().then(() => finish(true)).catch(() => finish(true));
      } else {
        finish(true);
      }
    }, { once: true });
    img.addEventListener('error', () => finish(false), { once: true });
    img.src = url;
    if (img.complete && img.naturalWidth > 0) {
      if (typeof img.decode === 'function') {
        img.decode().then(() => finish(true)).catch(() => finish(true));
      } else {
        finish(true);
      }
    }
  });

  inflightImageUrls.set(url, p);
  return p;
}

async function runPool(items, concurrency, taskFn) {
  const limit = Math.max(1, Math.min(32, Math.floor(concurrency || 8)));
  let index = 0;
  let okCount = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const i = index++;
      try {
        if (await taskFn(items[i])) okCount++;
      } catch {}
    }
  });
  await Promise.all(workers);
  return okCount;
}

function warmFetchUrl(url, priority = 'low') {
  if (!url || warmedFetchUrls.has(url) || typeof fetch !== 'function') return Promise.resolve(false);
  warmedFetchUrls.add(url);
  const opts = { method: 'GET', credentials: 'same-origin' };
  try {
    if (typeof Request !== 'undefined' && 'priority' in Request.prototype) {
      opts.priority = priority;
    }
  } catch {}
  return fetch(url, opts)
    .then((res) => {
      if (!res || !res.ok) {
        warmedFetchUrls.delete(url);
        return false;
      }
      return true;
    })
    .catch(() => {
      warmedFetchUrls.delete(url);
      return false;
    });
}

function scheduleIdle(fn, timeout = 1200) {
  if (!isBrowserReady()) return;
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(fn, { timeout });
  } else {
    window.setTimeout(fn, 240);
  }
}

export function registerServiceWorker(swUrl = './sw.js') {
  if (!isBrowserReady() || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }
  const { protocol, hostname } = window.location || {};
  const isSupportedOrigin = protocol === 'https:' || (protocol === 'http:' && isLocalhostHost(hostname));
  if (!isSupportedOrigin) return Promise.resolve(null);

  return navigator.serviceWorker
    .register(swUrl, { updateViaCache: 'none' })
    .catch(() => null);
}

export async function preloadCardImages(cards, { priority = 'low', concurrency = 8 } = {}) {
  if (!isBrowserReady() || typeof Image === 'undefined') return 0;
  const list = Array.isArray(cards) ? cards : (cards ? Array.from(cards) : []);
  if (!list.length) return 0;

  const urlSet = new Set();
  for (let i = 0; i < list.length; i++) {
    const u = resolveLocalCardUrl(list[i]);
    if (u && !decodedImageUrls.has(u)) urlSet.add(u);
  }
  const urls = Array.from(urlSet);
  if (!urls.length) return 0;
  return runPool(urls, concurrency, (url) => decodeOneImage(url, priority));
}

function extractDeckCards(deck, cardsById) {
  if (!deck) return [];
  const raw = Array.isArray(deck)
    ? deck
    : (Array.isArray(deck.cards) ? deck.cards : (Array.isArray(deck.list) ? deck.list : []));
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    const card = resolveCardByEntry(entry, cardsById);
    if (card) out.push(card);
    else if (typeof entry === 'string') out.push(entry);
    else if (entry && entry.id) out.push(entry.id);
  }
  return out;
}

export async function preloadMatchAssets({
  playerDeck = [],
  aiDeck = [],
  cardsById = null,
  spriteMap = null,
  cobblemonMap = null,
  supporterMap = null
} = {}) {
  if (!isBrowserReady()) return { cards: 0, sprites: 0, cobblemon: 0, supporters: 0 };

  const allCards = [...extractDeckCards(playerDeck, cardsById), ...extractDeckCards(aiDeck, cardsById)];
  const cardUrls = new Set();
  const evoCardUrls = new Set();
  const stadiumUrls = new Set();
  const venueUrls = new Set();
  const spriteUrls = new Set();
  const cobUrls = new Set();
  const supUrls = new Set();

  for (let i = 0; i < allCards.length; i++) {
    const entry = allCards[i];
    const cardUrl = resolveLocalCardUrl(entry);
    const card = typeof entry === 'object' ? entry : resolveCardByEntry(entry, cardsById);
    const isStadium = card && card.type === 'trainer' && String(card.subtype || '').toLowerCase() === 'stadium';
    const isEvo = card && card.type === 'pokemon' && (card.stage === 'stage1' || card.stage === 'stage2');
    if (cardUrl) {
      if (isStadium) stadiumUrls.add(cardUrl);
      else if (isEvo) evoCardUrls.add(cardUrl);
      else cardUrls.add(cardUrl);
    }
    if (!card) continue;

    if (isStadium) {
      const vUrl = resolveVenueTextureUrl(card);
      if (vUrl) venueUrls.add(vUrl);
    }

    const slug = resolveSpriteSlug(card, spriteMap);
    if (slug) {
      spriteUrls.add(`assets/pokemon/${encodeURIComponent(slug)}.png`);
      if (resolveCobblemonFlag(slug, cobblemonMap)) {
        cobUrls.add(`assets/cobblemon/${encodeURIComponent(slug)}.json`);
        cobUrls.add(`assets/cobblemon/${encodeURIComponent(slug)}.png`);
      }
    }

    const supFile = resolveSupporterFile(card, supporterMap);
    if (supFile) {
      supUrls.add(supFile.includes('/') ? supFile : `assets/supporters/${encodeURIComponent(supFile)}`);
    }
  }

  const orderedCardUrls = [...stadiumUrls, ...evoCardUrls, ...cardUrls];
  const [cardsOk, spritesOk, cobOk, supOk] = await Promise.all([
    runPool(orderedCardUrls, 10, (u) => decodeOneImage(u, 'high')),
    runPool(Array.from(spriteUrls), 8, (u) => decodeOneImage(u, 'high')),
    runPool(Array.from(cobUrls), 6, (u) => (u.endsWith('.png') ? decodeOneImage(u, 'high') : warmFetchUrl(u, 'high'))),
    runPool(Array.from(supUrls), 6, (u) => decodeOneImage(u, 'high')),
    venueUrls.size ? runPool(Array.from(venueUrls), 4, (u) => decodeOneImage(u, 'high')) : Promise.resolve(0)
  ]);

  return { cards: cardsOk, sprites: spritesOk, cobblemon: cobOk, supporters: supOk };
}

export function preloadTopMetaAssets(metaTop, cardsById = null, spriteMap = null) {
  if (!isBrowserReady()) return;
  scheduleIdle(() => {
    const decks = Array.isArray(metaTop)
      ? metaTop.slice(0, 10)
      : (Array.isArray(metaTop?.decks) ? metaTop.decks.slice(0, 10) : []);
    const cardList = [];
    const spriteUrls = new Set();

    for (let i = 0; i < decks.length; i++) {
      const deckCards = extractDeckCards(decks[i], cardsById);
      for (let j = 0; j < deckCards.length; j++) {
        const entry = deckCards[j];
        cardList.push(entry);
        const card = typeof entry === 'object' ? entry : resolveCardByEntry(entry, cardsById);
        const slug = resolveSpriteSlug(card, spriteMap);
        if (slug) spriteUrls.add(`assets/pokemon/${encodeURIComponent(slug)}.png`);
      }
    }

    const energyUrls = ENERGY_ICON_KEYS.map((k) => `assets/energy/${k}.png`);
    const venueUrl = 'assets/venues/swiss.webp';
    void decodeOneImage(venueUrl, 'low');
    void runPool(energyUrls, 6, (u) => decodeOneImage(u, 'low'));
    void preloadCardImages(cardList, { priority: 'low', concurrency: 4 });
    void runPool(Array.from(spriteUrls), 4, (u) => decodeOneImage(u, 'low'));
  });
}

function bindDecodedImg(img) {
  if (!img || img.nodeName !== 'IMG') return;
  if (img.dataset && img.dataset.plDecodedBound === '1') {
    if (img.complete && img.naturalWidth > 0) img.classList.add('is-img-loaded');
    return;
  }
  if (img.dataset) img.dataset.plDecodedBound = '1';

  const markLoaded = () => img.classList.add('is-img-loaded');
  if (img.complete && img.naturalWidth > 0) {
    markLoaded();
    return;
  }

  const onLoad = () => {
    if (typeof img.decode === 'function') {
      img.decode().then(markLoaded).catch(markLoaded);
    } else {
      markLoaded();
    }
  };
  img.addEventListener('load', onLoad, { once: true });
  img.addEventListener('error', markLoaded, { once: true });
}

export function observeDecodedImages(rootEl = null) {
  if (!isBrowserReady()) return () => {};
  const root = rootEl || document;
  const imgs = root.querySelectorAll ? root.querySelectorAll('img') : [];
  for (let i = 0; i < imgs.length; i++) bindDecodedImg(imgs[i]);

  if (typeof MutationObserver === 'undefined') return () => {};
  const obs = new MutationObserver((mutations) => {
    for (let i = 0; i < mutations.length; i++) {
      const added = mutations[i].addedNodes;
      for (let j = 0; j < added.length; j++) {
        const node = added[j];
        if (!node || node.nodeType !== 1) continue;
        if (node.nodeName === 'IMG') bindDecodedImg(node);
        if (node.querySelectorAll) {
          const nested = node.querySelectorAll('img');
          for (let k = 0; k < nested.length; k++) bindDecodedImg(nested[k]);
        }
      }
    }
  });
  try {
    obs.observe(root, { childList: true, subtree: true });
  } catch {
    return () => {};
  }
  return () => obs.disconnect();
}

export function observeCatalogLookahead(gridEl, cards = [], { rootMargin = '600px 0px', lookahead = 24 } = {}) {
  if (!isBrowserReady() || !gridEl || typeof IntersectionObserver === 'undefined') {
    return () => {};
  }
  const children = gridEl.children ? Array.from(gridEl.children) : [];
  if (!children.length) return () => {};

  const indexMap = new Map();
  const cardById = new Map();
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    if (c && c.id) cardById.set(c.id, i);
  }
  for (let i = 0; i < children.length; i++) {
    const el = children[i];
    const rawIdx = el.dataset && el.dataset.idx != null ? Number(el.dataset.idx) : NaN;
    const idIdx = el.dataset && el.dataset.cardId ? cardById.get(el.dataset.cardId) : undefined;
    indexMap.set(el, Number.isFinite(rawIdx) ? rawIdx : (idIdx != null ? idIdx : i));
  }

  let highWater = -1;
  const obs = new IntersectionObserver((entries) => {
    let maxVisible = -1;
    const directUrls = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      obs.unobserve(el);
      const idx = indexMap.get(el);
      if (Number.isFinite(idx) && idx > maxVisible) maxVisible = idx;
      const img = el.querySelector ? el.querySelector('img[src]') : null;
      if (img && img.getAttribute('src')) directUrls.push(img.getAttribute('src'));
    }
    if (directUrls.length) {
      void preloadCardImages(directUrls, { priority: 'low', concurrency: 6 });
    }
    if (maxVisible >= 0 && maxVisible + lookahead > highWater) {
      const start = Math.max(0, maxVisible + 1);
      const end = Math.min(cards.length, maxVisible + 1 + lookahead);
      highWater = Math.max(highWater, end - 1);
      if (end > start) {
        void preloadCardImages(cards.slice(start, end), { priority: 'low', concurrency: 6 });
      }
    }
  }, { rootMargin });

  for (let i = 0; i < children.length; i++) obs.observe(children[i]);
  return () => obs.disconnect();
}
