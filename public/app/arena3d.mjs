// Pocket Lab 3D Arena Diorama & Hybrid 3D-Model + Procedural Pixel-Art Battle VFX Engine

import { ARENA_3D_THEMES, paintVenue, venuePreview } from './venues.mjs';
import { ENERGY_SPEED_FACTOR, MOVE_SPEED_FACTOR, PLAY_ANIM_SCALE } from './play-cutin.mjs';
import { getPokemonSpriteSlug } from './cardface.mjs';
import { getBattleSlotElevation } from './pokemon3d.mjs';
import {
  buildPixelAttackEffect,
  buildPixelEnergyEffect,
  buildPixelEvolveEffect,
  buildPixelFloatingNumber,
  buildPixelHealEffect,
  buildPixelKoEffect,
  loadMoveVfxMap,
  renderPixelAttackEffect,
  renderPixelEnergyEffect,
  renderPixelEvolveEffect,
  renderPixelFloatingNumber,
  renderPixelHealEffect,
  renderPixelKoEffect,
  resolveMoveVfxSpec
} from './vfx-pixel.mjs';

export { ARENA_3D_THEMES, loadMoveVfxMap };

const VALID_THEME_IDS = new Set(ARENA_3D_THEMES.map((t) => t.id));

let cachedAbilityVfxMap = null;
let abilityVfxPromise = null;

export function getAbilityVfxMapSync() {
  return cachedAbilityVfxMap;
}

export function loadAbilityVfxMap(url = 'data/ability-vfx.json') {
  if (cachedAbilityVfxMap) return Promise.resolve(cachedAbilityVfxMap);
  if (abilityVfxPromise) return abilityVfxPromise;
  if (typeof fetch !== 'function') return Promise.resolve({});
  abilityVfxPromise = fetch(url, { cache: 'default' })
    .then((res) => (res && res.ok ? res.json() : null))
    .then((json) => {
      const abilities = json && typeof json === 'object'
        ? (json.abilities && typeof json.abilities === 'object' ? json.abilities : json)
        : {};
      cachedAbilityVfxMap = abilities;
      return cachedAbilityVfxMap;
    })
    .catch(() => {
      cachedAbilityVfxMap = cachedAbilityVfxMap || {};
      return cachedAbilityVfxMap;
    });
  return abilityVfxPromise;
}

// Bitmask constants matching play-engine.mjs slot status flags (kept local to avoid engine import coupling)
const ST_POISON = 1 << 0;
const ST_TOXIC20 = 1 << 1;
const ST_BURN = 1 << 2;
const ST_SLEEP = 1 << 3;
const ST_PARALYZE = 1 << 4;
const ST_CONFUSE = 1 << 5;
const ST_TOXIC40 = 1 << 6;
const ST_DEEP_SLEEP = 1 << 7;
const ST_INVULN = 1 << 15;
const ST_NO_WEAKNESS = 1 << 19;
const ST_IMMUNE_BASIC = 1 << 23;
const ST_IMMUNE_LE40 = 1 << 24;
const ST_PREVENT_DAMAGE = 1 << 28;

export function attackImpactDelay(energyType, damage = 0, animMode = 'anim') {
  const type = String(energyType || '').toLowerCase();
  const base = type === 'psychic' || type === 'fairy' ? 460 : 180;
  const bonus = Math.min(260, Math.round(Math.max(0, Number(damage) || 0) * 1.1));
  const scale = animMode === 'fast' ? 1 : (PLAY_ANIM_SCALE / MOVE_SPEED_FACTOR);
  return Math.round((base + bonus) * scale);
}

function hasBrowserDom() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function isReducedMotion() {
  if (!hasBrowserDom() || typeof window.matchMedia !== 'function') return false;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function normalizeTheme(theme) {
  const id = String(theme || 'swiss').trim().toLowerCase();
  return VALID_THEME_IDS.has(id) ? id : 'swiss';
}

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function randRange(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

// ---------------------------------------------------------------------------
// Slot Geometry, Card Metadata & Enemy-Adaptive Target Context Resolvers
// ---------------------------------------------------------------------------

function resolveSlotCenter(shellEl, canvasRect, side, slotIdx) {
  const s = Number(side) === 1 ? 1 : 0;
  const idx = Math.max(0, Math.min(3, Number(slotIdx) || 0));
  if (shellEl && typeof shellEl.querySelector === 'function') {
    const el = shellEl.querySelector(`.ptcgp-socket[data-side="${s}"][data-slot="${idx}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        return {
          x: r.left + r.width * 0.5 - canvasRect.left,
          y: r.top + r.height * 0.42 - canvasRect.top,
          w: r.width,
          h: r.height,
          el
        };
      }
    }
  }
  const cx = canvasRect.width * (idx === 0 ? 0.5 : (0.36 + (idx - 1) * 0.14));
  const cy = canvasRect.height * (s === 0 ? (idx === 0 ? 0.60 : 0.74) : (idx === 0 ? 0.36 : 0.22));
  return { x: cx, y: cy, w: 96, h: 132, el: null };
}

function resolveEnergyZoneCenter(shellEl, canvasRect, side) {
  const s = Number(side) === 1 ? 1 : 0;
  if (shellEl && typeof shellEl.querySelector === 'function') {
    const sel = s === 0 ? '.play-energy-zone .play-ez-orb, .play-energy-zone' : '.ptcgp-opp-ez';
    const el = shellEl.querySelector(sel);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        return {
          x: r.left + r.width * 0.5 - canvasRect.left,
          y: r.top + r.height * 0.5 - canvasRect.top
        };
      }
    }
  }
  return s === 0
    ? { x: canvasRect.width * 0.78, y: canvasRect.height * 0.86 }
    : { x: canvasRect.width * 0.24, y: canvasRect.height * 0.14 };
}

function resolveDiscardCenter(shellEl, canvasRect, side) {
  const s = Number(side) === 1 ? 1 : 0;
  if (shellEl && typeof shellEl.querySelector === 'function') {
    const el = shellEl.querySelector(`.ptcgp-pile.is-discard[data-side="${s}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        return {
          x: r.left + r.width * 0.5 - canvasRect.left,
          y: r.top + r.height * 0.5 - canvasRect.top
        };
      }
    }
  }
  return s === 0
    ? { x: canvasRect.width * 0.78, y: canvasRect.height * 0.70 }
    : { x: canvasRect.width * 0.22, y: canvasRect.height * 0.26 };
}

function decodeStatusName(statusMask, domStatus = '') {
  const mask = Number(statusMask) || 0;
  if (mask & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) return 'poison';
  if (mask & ST_BURN) return 'burn';
  if (mask & (ST_SLEEP | ST_DEEP_SLEEP)) return 'sleep';
  if (mask & ST_PARALYZE) return 'paralyze';
  if (mask & ST_CONFUSE) return 'confuse';
  const raw = String(domStatus || '').split(',')[0].trim().toLowerCase();
  if (raw === 'poison' || raw === 'burn' || raw === 'sleep' || raw === 'paralyze' || raw === 'confuse') {
    return raw;
  }
  return '';
}

function hasToolId(sl, toolId) {
  return Boolean(sl && (sl.tool === toolId || sl.tool2 === toolId));
}

function lookupCardMeta(state, side, slotIdx, uid, fallbackCardId, slotEl) {
  const session = state.session;
  const boardSide = Array.isArray(session?.board?.[side]) ? session.board[side] : [];
  const directSlot = boardSide[slotIdx] || null;

  let matchedSlot = null;
  let matchedDiscard = null;
  if (uid) {
    if (directSlot?.occ && directSlot.card?.uid === uid) {
      matchedSlot = directSlot;
    } else {
      for (const s of boardSide) {
        if (s?.occ && s.card?.uid === uid) {
          matchedSlot = s;
          break;
        }
      }
      if (!matchedSlot && Array.isArray(session?.discards?.[side])) {
        for (const item of session.discards[side]) {
          const itemUid = item?.card?.uid || item?.uid || '';
          if (itemUid === uid) {
            matchedDiscard = item;
            break;
          }
        }
      }
    }
  } else if (directSlot?.occ) {
    matchedSlot = directSlot;
  }

  const cardObj = matchedSlot?.card || (matchedDiscard?.card || matchedDiscard) || null;
  const cardId = cardObj?.cardId || cardObj?.id || fallbackCardId || '';
  const rawCard = (cardId && state.cardsById?.get ? state.cardsById.get(cardId) : null)
    || cardObj?.card
    || cardObj
    || null;

  const isSameDomSlot = !matchedDiscard && (!matchedSlot || matchedSlot === directSlot);
  const domSlug = isSameDomSlot ? (slotEl?.getAttribute?.('data-glb-slug') || '') : '';
  const domStatus = isSameDomSlot ? (slotEl?.getAttribute?.('data-glb-status') || '') : '';
  const spriteSlug = rawCard ? getPokemonSpriteSlug(rawCard, state.spriteMap) : '';
  const slug = spriteSlug || domSlug || '';

  const cobEntry = slug && state.cobblemonMap ? state.cobblemonMap[slug] : null;
  const cobH = Array.isArray(cobEntry) ? Number(cobEntry[1]) : NaN;
  const cardH = Number(rawCard?.heightM);
  const heightM = Number.isFinite(cobH) && cobH > 0
    ? cobH
    : (Number.isFinite(cardH) && cardH > 0 ? cardH : 1.2);

  const types = Array.isArray(rawCard?.types) && rawCard.types.length
    ? rawCard.types.map((t) => String(t).toLowerCase())
    : (rawCard?.energyType ? [String(rawCard.energyType).toLowerCase()] : []);

  return {
    matchedSlot,
    matchedDiscard,
    cardObj,
    rawCard,
    slug,
    heightM,
    types,
    targetType: types[0] || 'colorless',
    weakness: String(rawCard?.weakness || '').toLowerCase(),
    name: rawCard?.name || cardObj?.name || '',
    domStatus
  };
}

function resolveSlotElevation(state, side, slotIdx, slug) {
  const s = Number(side) === 1 ? 1 : 0;
  const idx = Math.max(0, Math.min(3, Number(slotIdx) || 0));
  if (typeof state.getSlotElevation === 'function') {
    try {
      const live = state.getSlotElevation(s, idx);
      if (live && (!live.slug || !slug || live.slug === slug)) {
        return {
          isFlying: Boolean(live.isFlying),
          tier: live.tier || null,
          liftPx: Math.max(0, Number(live.liftPx) || 0)
        };
      }
    } catch { /* Fall back to deterministic species elevation table. */ }
  }
  if (!slug) return { isFlying: false, tier: null, liftPx: 0 };
  const refCardH = state.h > 0 ? (state.w < 960 ? state.h * 0.145 : state.h * 0.165) : 148;
  const elev = getBattleSlotElevation(slug, {
    refCardH,
    isCompactViewport: state.w > 0 ? state.w < 960 : false,
    isAi: s === 1,
    isActive: idx === 0
  });
  return {
    isFlying: Boolean(elev?.isFlying),
    tier: elev?.tier || null,
    liftPx: Math.max(0, Number(elev?.liftPx) || 0)
  };
}

function resolveSlotWorldInfo(state, side, slotIdx, slug) {
  if (typeof state.getSlotWorldInfo !== 'function') return null;
  const s = Number(side) === 1 ? 1 : 0;
  const idx = Math.max(0, Math.min(3, Number(slotIdx) || 0));
  try {
    const info = state.getSlotWorldInfo(s, idx);
    if (info && info.valid && (!info.slug || !slug || info.slug === slug)) {
      return info;
    }
  } catch { /* Fall back to DOM rect + elevation estimate. */ }
  return null;
}

function buildSlotPoint(rect, worldInfo, fallbackElev, side, slotIdx, applyFallbackLift = true) {
  if (worldInfo) {
    const mx = Number(worldInfo.mouthOffsetX) || 0;
    const my = Number(worldInfo.mouthOffsetY) || 0;
    const sx = Number(worldInfo.screenX) || rect.x;
    const sy = Number(worldInfo.screenY) || rect.y;
    const fullW = Number(worldInfo.fullWidthPx || worldInfo.widthPx) || rect.w || 96;
    const fullH = Number(worldInfo.fullHeightPx || worldInfo.heightPx) || rect.h || 132;
    const feetY = Number.isFinite(worldInfo.feetY) ? worldInfo.feetY : (rect.y + (rect.h || 120) * 0.28);
    const headTopY = Number.isFinite(worldInfo.headTopY) ? worldInfo.headTopY : (sy - (Number(worldInfo.bodyHeightPx) || fullH) * 0.5);
    return {
      x: sx,
      y: sy,
      w: fullW,
      h: fullH,
      bodyY: sy,
      footY: feetY,
      feetY,
      headTopY,
      bodyWidthPx: Number(worldInfo.bodyWidthPx) || fullW,
      bodyHeightPx: Number(worldInfo.bodyHeightPx) || fullH,
      fullWidthPx: fullW,
      fullHeightPx: fullH,
      radiusPx: Number(worldInfo.radiusPx) || Math.max(10, Math.max(Number(worldInfo.bodyWidthPx) || fullW, Number(worldInfo.bodyHeightPx) || fullH) * 0.5),
      aspect: Number(worldInfo.aspect) || 1,
      mouthOffsetX: mx,
      mouthOffsetY: my,
      mouthX: sx + mx,
      mouthY: sy + my,
      effectiveHeightM: Number(worldInfo.effectiveHeightM) || undefined,
      heightM: Number(worldInfo.heightM) || undefined,
      isFlying: Boolean(worldInfo.isFlying),
      liftPx: Math.max(0, Number(worldInfo.liftPx) || 0),
      side,
      slot: slotIdx,
      _lifted: true
    };
  }
  const lift = fallbackElev?.liftPx || 0;
  const footY = rect.y + (rect.h || 120) * 0.28;
  return {
    x: rect.x,
    y: applyFallbackLift ? rect.y - lift : rect.y,
    w: rect.w || 96,
    h: rect.h || 132,
    bodyY: rect.y - (rect.h || 120) * 0.06 - lift,
    footY,
    feetY: footY,
    side,
    slot: slotIdx,
    ...(applyFallbackLift && lift > 0 ? { _lifted: true } : {})
  };
}

function resolveAbilitySpec(event, abilityVfxMap) {
  const map = abilityVfxMap?.abilities || abilityVfxMap || cachedAbilityVfxMap || {};
  const abName = String(event?.name || event?.abilityName || '').trim();
  const hit = abName && map && typeof map === 'object' ? map[abName] : null;
  if (hit && typeof hit === 'object') {
    return {
      ...hit,
      name: hit.name || abName,
      type: event?.energyType || hit.type || 'colorless',
      mode: event?.abilityMode || hit.mode || 'active'
    };
  }
  return {
    name: abName || '特性',
    type: event?.energyType || 'colorless',
    mode: event?.abilityMode || (event?.damage > 0 ? 'damage' : 'active'),
    auraStyle: 'none',
    vfxArchetype: event?.damage > 0 ? 'volley' : 'aura_burst',
    palette: null,
    cutinStyle: 'iris',
    seed: 0
  };
}

function buildTargetCtx(state, event, tSide, tSlot, dstRect, isKoOverride = null) {
  const info = lookupCardMeta(state, tSide, tSlot, event.targetUid || event.uid || '', event.targetCardId || event.cardId || '', dstRect.el);
  const sl = info.matchedSlot;
  const statusMask = Number(sl?.status || 0);
  const isBench = tSlot > 0;
  const atkType = String(event.energyType || '').toLowerCase();
  const dmg = Math.max(0, Number(event.damage) || 0);

  const isBasicStage = info.cardObj?.stage === 0 || info.rawCard?.stage === 'basic';
  const retreatCost = Number(info.cardObj?.retreat ?? info.rawCard?.retreat ?? 0);
  const isMetal = info.types.includes('metal');
  const hasArmorTool = hasToolId(sl, 15)
    || (hasToolId(sl, 10) && isBasicStage)
    || (hasToolId(sl, 11) && retreatCost >= 3)
    || ((hasToolId(sl, 12) || hasToolId(sl, 13)) && isMetal);
  const hasInvuln = Boolean((statusMask & (ST_INVULN | ST_PREVENT_DAMAGE | ST_IMMUNE_BASIC | ST_IMMUNE_LE40)) !== 0 || hasToolId(sl, 15));
  const hasDamageGuard = Boolean(sl?.shield > 0 || sl?.shieldEx > 0 || hasArmorTool);

  const isWeakness = Boolean(event.isWeakness)
    || (!isBench && Boolean(info.weakness) && info.weakness === atkType && (statusMask & ST_NO_WEAKNESS) === 0);
  const isShielded = Boolean(event.isShielded) || hasInvuln || (hasDamageGuard && dmg === 0);
  const isResist = Boolean(event.isResist) || (hasDamageGuard && dmg > 0 && !isShielded);

  const name = info.name || event.targetName || '';
  const nameEn = info.rawCard?.nameEn || info.cardObj?.nameEn || '';
  const isEx = Boolean(event.isEx)
    || Boolean((info.cardObj?.metaHi & 64) !== 0 || info.cardObj?.prize >= 2)
    || /\bex\b|\bEX\b/.test(nameEn)
    || /ex$/i.test(name);
  const isMega = Boolean(event.isMega)
    || Boolean((info.cardObj?.metaHi & 32) !== 0)
    || /^Mega\s+/i.test(nameEn)
    || /超級|Mega/i.test(name);
  const isKo = isKoOverride != null
    ? Boolean(isKoOverride)
    : (Boolean(event.isKo) || Boolean(info.matchedDiscard) || Boolean(sl && sl.occ && sl.hp <= 0));
  const hpRatio = sl && sl.maxHp > 0
    ? clamp(sl.hp / sl.maxHp, 0, 1)
    : (isKo ? 0 : 1);
  const worldInfo = resolveSlotWorldInfo(state, tSide, tSlot, info.slug);
  const elev = worldInfo
    ? { isFlying: Boolean(worldInfo.isFlying), tier: null, liftPx: Math.max(0, Number(worldInfo.liftPx) || 0) }
    : resolveSlotElevation(state, tSide, tSlot, info.slug);
  const appliedStatus = event.appliedStatus || decodeStatusName(statusMask, info.domStatus);

  const ctxOut = {
    heightM: Number(worldInfo?.heightM) || info.heightM,
    effectiveHeightM: Number(worldInfo?.effectiveHeightM) || undefined,
    widthPx: Number(worldInfo?.fullWidthPx || worldInfo?.widthPx) || dstRect.w || 96,
    heightPx: Number(worldInfo?.fullHeightPx || worldInfo?.heightPx) || dstRect.h || 132,
    isFlying: elev.isFlying,
    flyingLiftPx: elev.liftPx,
    targetType: info.targetType,
    isWeakness,
    isResist,
    isShielded,
    isBench,
    isEx,
    isMega,
    isKo,
    hpRatio,
    targetName: name,
    targetSlug: info.slug,
    appliedStatus,
    damage: dmg
  };
  if (worldInfo) {
    ctxOut.bodyWidthPx = Number(worldInfo.bodyWidthPx) || ctxOut.widthPx;
    ctxOut.bodyHeightPx = Number(worldInfo.bodyHeightPx) || ctxOut.heightPx;
    ctxOut.fullWidthPx = Number(worldInfo.fullWidthPx) || ctxOut.widthPx;
    ctxOut.fullHeightPx = Number(worldInfo.fullHeightPx) || ctxOut.heightPx;
    ctxOut.headTopY = Number.isFinite(worldInfo.headTopY) ? worldInfo.headTopY : undefined;
    ctxOut.feetY = Number.isFinite(worldInfo.feetY) ? worldInfo.feetY : undefined;
    ctxOut.radiusPx = Number(worldInfo.radiusPx) || undefined;
    ctxOut.aspect = Number(worldInfo.aspect) || undefined;
    ctxOut.mouthOffsetX = Number(worldInfo.mouthOffsetX) || 0;
    ctxOut.mouthOffsetY = Number(worldInfo.mouthOffsetY) || 0;
  }
  return { targetCtx: ctxOut, worldInfo, elev, info };
}

// ---------------------------------------------------------------------------
// Controller Implementation (mountArena3D + singleton syncArena3D)
// ---------------------------------------------------------------------------

function createArenaController(initialShellEl, opts = {}) {
  const state = {
    shellEl: initialShellEl || null,
    envCanvas: null,
    stadium: null,
    stadiumRequested: false,
    preview: null,
    vfxCanvas: null,
    envCtx: null,
    vfxCtx: null,
    theme: normalizeTheme(opts.theme),
    animMode: opts.animMode === 'fast' ? 'fast' : 'anim',
    animScale: opts.animMode === 'fast' ? 1 : PLAY_ANIM_SCALE,
    enabled: opts.enabled !== false,
    destroyed: false,
    rafId: 0,
    session: opts.session,
    cardsById: opts.cardsById || null,
    cobblemonMap: opts.cobblemonMap || null,
    spriteMap: opts.spriteMap || null,
    abilityVfxMap: opts.abilityVfxMap || null,
    vfx3d: opts.vfx3d || null,
    getSlotElevation: typeof opts.getSlotElevation === 'function' ? opts.getSlotElevation : null,
    getSlotWorldInfo: typeof opts.getSlotWorldInfo === 'function' ? opts.getSlotWorldInfo : null,
    moveVfxRequested: false,
    outgoing: null,
    revealStart: 0,
    revealOrigin: null,
    vfxClockMs: 0,
    lastVfxWallMs: 0,
    w: 0,
    h: 0,
    dpr: 1,
    matRect: null,
    matMeasureTick: 0,
    activeFx: [],
    floatingNums: [],
    domFx: [], // { kind, side, slot, startMs, endMs, cls }
    resizeObserver: null,
    onWinResize: null,
    reduced: isReducedMotion(),
    envDirty: true
  };

  function ensureVfxCatalogs() {
    if (state.moveVfxRequested || !hasBrowserDom()) return;
    state.moveVfxRequested = true;
    loadMoveVfxMap('data/move-vfx.json').catch(() => { /* Graceful fallback resolver stays active. */ });
    loadAbilityVfxMap('data/ability-vfx.json').catch(() => { /* Graceful fallback resolver stays active. */ });
  }

  function setContext(nextOpts = {}) {
    if ('session' in nextOpts) state.session = nextOpts.session;
    if ('cardsById' in nextOpts && nextOpts.cardsById) state.cardsById = nextOpts.cardsById;
    if ('cobblemonMap' in nextOpts && nextOpts.cobblemonMap) state.cobblemonMap = nextOpts.cobblemonMap;
    if ('spriteMap' in nextOpts && nextOpts.spriteMap) state.spriteMap = nextOpts.spriteMap;
    if ('abilityVfxMap' in nextOpts && nextOpts.abilityVfxMap) state.abilityVfxMap = nextOpts.abilityVfxMap;
    if ('vfx3d' in nextOpts) state.vfx3d = nextOpts.vfx3d || null;
    if ('getSlotElevation' in nextOpts) {
      state.getSlotElevation = typeof nextOpts.getSlotElevation === 'function' ? nextOpts.getSlotElevation : null;
    }
    if ('getSlotWorldInfo' in nextOpts) {
      state.getSlotWorldInfo = typeof nextOpts.getSlotWorldInfo === 'function' ? nextOpts.getSlotWorldInfo : null;
    }
  }

  function bindCanvases(shellEl) {
    state.shellEl = shellEl || null;
    if (!shellEl || typeof shellEl.querySelector !== 'function') {
      state.envCanvas = null;
      state.vfxCanvas = null;
      state.envCtx = null;
      state.vfxCtx = null;
      return;
    }
    state.envCanvas = shellEl.querySelector('#ptcgp-3d-env-canvas');
    state.vfxCanvas = shellEl.querySelector('#ptcgp-3d-vfx-canvas');
    state.envCtx = state.envCanvas ? state.envCanvas.getContext('2d') : null;
    state.vfxCtx = state.vfxCanvas ? state.vfxCanvas.getContext('2d') : null;
    if (state.vfxCanvas) ensureVfxCatalogs();
    if (state.outgoing && state.envCanvas) {
      state.envCanvas.after(state.outgoing);
    }
    state.envDirty = true;
    state.matMeasureTick = 0;
    setupObservers();
    resize();
    const vMs = advanceVfxClock(nowMs());
    reapplyActiveDomFx(vMs);
    drawEnvironment();
    if (state.outgoing && !state.revealStart) {
      const card = shellEl.querySelector('.ptcgp-stadium-card, .ptcgp-stadium-left')?.getBoundingClientRect();
      const view = state.envCanvas.getBoundingClientRect();
      state.revealOrigin = card?.width && view.width && view.height
        ? `${100 * (card.left + card.width / 2 - view.left) / view.width}% ${100 * (card.top + card.height / 2 - view.top) / view.height}%`
        : '17% 48%';
      state.revealStart = nowMs();
      revealVenue();
    }
    if (state.activeFx.length || state.floatingNums.length) drawVfx(vMs);
  }

  function advanceVfxClock(wallMs) {
    if (!state.lastVfxWallMs) {
      state.lastVfxWallMs = wallMs;
      state.vfxClockMs = wallMs;
      return state.vfxClockMs;
    }
    const rawDelta = Math.max(0, wallMs - state.lastVfxWallMs);
    state.lastVfxWallMs = wallMs;
    const hasFx = state.activeFx.length > 0 || state.floatingNums.length > 0 || state.domFx.length > 0;
    const step = (hasFx && !state.reduced) ? Math.min(rawDelta, 50) : rawDelta;
    state.vfxClockMs += step;
    return state.vfxClockMs;
  }

  function disconnectObservers() {
    if (state.resizeObserver) {
      try { state.resizeObserver.disconnect(); } catch {}
      state.resizeObserver = null;
    }
    if (state.onWinResize && hasBrowserDom()) {
      window.removeEventListener('resize', state.onWinResize);
      state.onWinResize = null;
    }
  }

  function setupObservers() {
    disconnectObservers();
    if (!hasBrowserDom() || !state.shellEl) return;
    state.onWinResize = () => {
      state.envDirty = true;
      resize();
      if (state.reduced) renderOnce();
    };
    window.addEventListener('resize', state.onWinResize, { passive: true });
    if (typeof ResizeObserver === 'function') {
      try {
        state.resizeObserver = new ResizeObserver(() => {
          state.envDirty = true;
          resize();
          if (state.reduced) renderOnce();
        });
        state.resizeObserver.observe(state.shellEl);
      } catch {
        state.resizeObserver = null;
      }
    }
  }

  function measureMat() {
    if (!state.shellEl || !state.envCanvas) {
      state.matRect = null;
      return;
    }
    const mat = state.shellEl.querySelector('.ptcgp-mat');
    if (!mat) {
      state.matRect = null;
      return;
    }
    const cr = state.envCanvas.getBoundingClientRect();
    const mr = mat.getBoundingClientRect();
    if (mr.width > 40 && mr.height > 40) {
      state.matRect = {
        left: mr.left - cr.left,
        top: mr.top - cr.top,
        width: mr.width,
        height: mr.height
      };
    }
  }

  function resize() {
    if (!hasBrowserDom()) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    state.dpr = dpr;

    const targetEl = state.envCanvas || state.vfxCanvas || state.shellEl;
    if (!targetEl) return;
    const rect = targetEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth || 1));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight || 1));

    const sizeChanged = w !== state.w || h !== state.h;
    state.w = w;
    state.h = h;

    for (const cv of [state.envCanvas, state.vfxCanvas]) {
      if (!cv) continue;
      const bw = Math.max(1, Math.round(w * dpr));
      const bh = Math.max(1, Math.round(h * dpr));
      if (cv.width !== bw || cv.height !== bh) {
        cv.width = bw;
        cv.height = bh;
        state.envDirty = true;
      }
    }
    if (sizeChanged || !state.matRect) {
      measureMat();
      state.envDirty = true;
    }
  }

  function reapplyActiveDomFx(tMs) {
    const shell = state.shellEl;
    if (!shell || !shell.isConnected) return;
    let needsShake = false;
    for (let i = state.domFx.length - 1; i >= 0; i--) {
      const dfx = state.domFx[i];
      if (tMs >= dfx.endMs) {
        if (dfx.kind === 'shell') {
          shell.classList.remove(dfx.cls);
        } else {
          const el = shell.querySelector(`.ptcgp-socket[data-side="${dfx.side}"][data-slot="${dfx.slot}"]`);
          if (el) el.classList.remove(dfx.cls);
        }
        state.domFx.splice(i, 1);
        continue;
      }
      if (tMs < dfx.startMs) continue;
      if (dfx.kind === 'shell') {
        needsShake = true;
        if (!shell.classList.contains(dfx.cls)) shell.classList.add(dfx.cls);
      } else {
        const el = shell.querySelector(`.ptcgp-socket[data-side="${dfx.side}"][data-slot="${dfx.slot}"]`);
        if (el && !el.classList.contains(dfx.cls)) el.classList.add(dfx.cls);
      }
    }
    if (!needsShake && shell.classList.contains('is-3d-shake')) {
      shell.classList.remove('is-3d-shake');
    }
  }

  // A single frame per venue/view size. The canvas underneath is also the
  // fallback for browsers that cannot create a separate WebGL context.
  function drawEnvironment() {
    if (!state.envDirty || !state.envCtx || state.w < 2 || state.h < 2) return;
    state.envDirty = false;
    if (!state.stadiumRequested) {
      state.stadiumRequested = true;
      Promise.all([import('three'), import('./swiss-stadium.mjs')]).then(([THREE, { createArenaStage }]) => {
        if (state.destroyed) return;
        const repaint = () => {
          if (state.destroyed || !state.enabled) return;
          state.envDirty = true;
          drawEnvironment();
        };
        state.stadium = createArenaStage(THREE, document.createElement('canvas'), repaint);
        repaint();
      }).catch(() => { /* Keep the bundled stage image. */ });
    }
    measureMat();
    const venue = ARENA_3D_THEMES.find((v) => v.id === state.theme);
    if (state.stadium) {
      try {
        if (state.stadium.draw(state.envCtx, state.w, state.h, state.matRect, venue.scene)) {
          state.preview = null;
          state.envCanvas.dataset.rendered = venue.id;
          return;
        }
      } catch {
        state.stadium.dispose();
        state.stadium = null;
      }
    }
    delete state.envCanvas.dataset.rendered;
    const canvas = state.envCanvas;
    state.envCtx.clearRect(0, 0, canvas.width, canvas.height);
    if (state.w >= 960 || state.h <= state.w || !state.matRect) return;
    if (state.preview?.id !== venue.id) {
      const image = new Image();
      state.preview = { id: venue.id, image };
      image.onload = () => {
        if (state.destroyed || !state.enabled || image !== state.preview?.image) return;
        state.envDirty = true;
        drawEnvironment();
      };
      image.src = venuePreview(venue.id);
    }
    const image = state.preview.image;
    if (image.complete && image.naturalWidth) {
      paintVenue(state.envCtx, image, state.w, state.h, state.matRect.top, venue.scene, true);
    }
  }

  function finishReveal() {
    state.outgoing?.remove();
    state.outgoing = null;
  }

  function revealVenue() {
    if (!state.outgoing) return;
    const revDur = Math.round(860 * (state.reduced ? 1 : state.animScale));
    const elapsed = nowMs() - state.revealStart;
    if (elapsed >= revDur) return finishReveal();
    const t = elapsed / revDur;
    const radius = 154 * easeInOutQuad(t) - 46;
    state.outgoing.style.maskImage = `radial-gradient(ellipse farthest-corner at ${state.revealOrigin}, transparent ${radius}%, black ${radius + 46}%)`;
    state.outgoing.style.opacity = 1 - t * t;
  }

  function drawVfx(tMs) {
    if (!state.vfxCtx || !state.vfxCanvas || state.w < 2 || state.h < 2) return;
    const ctx = state.vfxCtx;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, state.w, state.h);

    for (let i = state.activeFx.length - 1; i >= 0; i--) {
      const fx = state.activeFx[i];
      const elapsed = tMs - fx.startMs;
      if (elapsed > fx.duration) {
        state.activeFx.splice(i, 1);
        continue;
      }
      if (elapsed < 0) continue;
      if (fx.kind === 'attack') renderPixelAttackEffect(ctx, fx, elapsed);
      else if (fx.kind === 'heal') renderPixelHealEffect(ctx, fx, elapsed);
      else if (fx.kind === 'energy') renderPixelEnergyEffect(ctx, fx, elapsed);
      else if (fx.kind === 'evolve') renderPixelEvolveEffect(ctx, fx, elapsed);
      else if (fx.kind === 'ko') renderPixelKoEffect(ctx, fx, elapsed);
    }

    for (let i = state.floatingNums.length - 1; i >= 0; i--) {
      const num = state.floatingNums[i];
      const elapsed = tMs - num.startMs;
      if (elapsed > num.duration) {
        state.floatingNums.splice(i, 1);
        continue;
      }
      if (elapsed >= 0) renderPixelFloatingNumber(ctx, num, elapsed);
    }
  }

  function renderOnce() {
    if (state.destroyed || !state.enabled) return;
    resize();
    drawEnvironment();
    drawVfx(advanceVfxClock(nowMs()));
  }

  function stopLoop() {
    if (state.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(state.rafId);
    }
    state.rafId = 0;
  }

  function frame() {
    state.rafId = 0;
    if (state.destroyed || !state.enabled) return;
    if (!state.shellEl || !state.shellEl.isConnected) return;

    revealVenue();

    state.matMeasureTick++;
    if (state.matMeasureTick % 30 === 0) {
      resize();
      measureMat();
    }

    const vMs = advanceVfxClock(nowMs());
    reapplyActiveDomFx(vMs);

    if (state.envDirty) drawEnvironment();
    if (state.activeFx.length || state.floatingNums.length) drawVfx(vMs);

    const hasRunningFx = state.activeFx.length > 0 || state.floatingNums.length > 0 || state.domFx.length > 0;
    if (!state.reduced || hasRunningFx) {
      scheduleFrame();
    }
  }

  function scheduleFrame() {
    if (state.rafId || state.destroyed || !state.enabled) return;
    if (typeof requestAnimationFrame !== 'function') return;
    state.rafId = requestAnimationFrame(frame);
  }

  function setTheme(theme, session = state.session) {
    const next = normalizeTheme(theme);
    if (state.session !== session || state.theme !== next) {
      finishReveal();
      if (state.session === session && !state.reduced && state.envCanvas && !state.envCanvas.isConnected) {
        const old = state.envCanvas;
        old.removeAttribute('id');
        old.style.setProperty('--venue-preview', state.shellEl.style.getPropertyValue('--venue-preview'));
        old.style.setProperty('--venue-ink', state.shellEl.style.getPropertyValue('--venue-ink'));
        old.classList.add('venue-outgoing');
        state.outgoing = old;
        state.revealStart = 0;
      }
      state.session = session;
      state.theme = next;
      state.envDirty = true;
      if (state.reduced && state.envCanvas?.isConnected) renderOnce();
    }
  }

  function setEnabled(enabled) {
    const next = enabled !== false;
    state.enabled = next;
    if (!next) {
      stopLoop();
      if (state.vfxCtx && state.vfxCanvas) {
        state.vfxCtx.clearRect(0, 0, state.vfxCanvas.width, state.vfxCanvas.height);
      }
      state.activeFx.length = 0;
      state.floatingNums.length = 0;
      state.domFx.length = 0;
    } else {
      state.envDirty = true;
      if (state.reduced) renderOnce();
      else scheduleFrame();
    }
  }

  function setAnimMode(mode) {
    state.animMode = mode === 'fast' ? 'fast' : 'anim';
    state.animScale = (state.animMode === 'fast' || state.reduced) ? 1 : PLAY_ANIM_SCALE;
  }

  function pushFloatingDamage(dstPt, targetCtx, dmg, element, tMs, hitDelay, moveScale, totalDuration) {
    if (dmg <= 0) return;
    const numDelay = hitDelay + Math.round(40 * moveScale);
    const hasHeadTop = Number.isFinite(targetCtx.headTopY);
    const liftOffset = !hasHeadTop && targetCtx.isFlying ? targetCtx.flyingLiftPx : 0;
    const anchorY = hasHeadTop
      ? Math.max(18, targetCtx.headTopY - 12)
      : (dstPt.y - (dstPt.h || 120) * 0.16 - liftOffset);
    const floatNum = buildPixelFloatingNumber(
      dstPt.x + randRange(-8, 8),
      anchorY,
      String(Math.round(dmg)),
      'damage',
      tMs,
      numDelay,
      dmg,
      moveScale,
      {
        isWeakness: targetCtx.isWeakness,
        isResist: targetCtx.isResist,
        isShielded: targetCtx.isShielded,
        isKo: targetCtx.isKo,
        energyType: element,
        ...(hasHeadTop ? { headTopY: targetCtx.headTopY } : {})
      }
    );
    floatNum.duration = Math.max(
      Math.round(980 * moveScale),
      Math.min(Math.round(1480 * moveScale), totalDuration - numDelay + Math.round(240 * moveScale))
    );
    state.floatingNums.push(floatNum);
  }

  function triggerFx(event, overrideShellEl) {
    if (state.destroyed || !state.enabled || !event || typeof event !== 'object') return;
    const shell = overrideShellEl || state.shellEl;
    if (!shell || !state.vfxCanvas) return;

    const canvasRect = state.vfxCanvas.getBoundingClientRect();
    if (!canvasRect || canvasRect.width < 2 || canvasRect.height < 2) return;

    ensureVfxCatalogs();
    const tMs = advanceVfxClock(nowMs());
    const kind = String(event.kind || '').toLowerCase();
    const aScale = state.reduced ? 1 : state.animScale;
    const hasVfx3d = Boolean(state.vfx3d && typeof state.vfx3d.triggerAttack === 'function');

    if (kind === 'attack') {
      const aSide = Number(event.attackerSide ?? 0) === 1 ? 1 : 0;
      const aSlot = Number(event.attackerSlot ?? 0) || 0;
      const tSide = Number(event.targetSide ?? (aSide === 0 ? 1 : 0)) === 1 ? 1 : 0;
      const tSlot = Number(event.targetSlot ?? 0) || 0;
      const dmg = Math.max(0, Number(event.damage || 0));
      const element = String(event.energyType || 'colorless').toLowerCase();
      const moveName = event.moveName || event.name || '';

      const srcRect = resolveSlotCenter(shell, canvasRect, aSide, aSlot);
      const dstRect = resolveSlotCenter(shell, canvasRect, tSide, tSlot);
      const benchSlots = Array.isArray(event.benchSlots) ? event.benchSlots : [];
      const benchPoints = benchSlots
        .map((sIdx) => Number(sIdx))
        .filter((sIdx) => sIdx >= 1 && sIdx <= 3)
        .map((sIdx) => {
          const bp = resolveSlotCenter(shell, canvasRect, aSide, sIdx);
          return { x: bp.x, y: bp.y, w: bp.w, h: bp.h };
        });

      const srcInfo = lookupCardMeta(state, aSide, aSlot, event.attackerUid || '', event.attackerCardId || '', srcRect.el);
      const srcWorld = resolveSlotWorldInfo(state, aSide, aSlot, srcInfo.slug);
      const srcElev = srcWorld ? null : resolveSlotElevation(state, aSide, aSlot, srcInfo.slug);
      const { targetCtx, worldInfo: dstWorld, elev: dstElev } = buildTargetCtx(state, event, tSide, tSlot, dstRect);

      const srcPt = buildSlotPoint(srcRect, srcWorld, srcElev, aSide, aSlot, true);
      // Pass live dstWorld (_lifted: true) when available, else raw dstRect + targetCtx.flyingLiftPx (zero double-lift).
      const dstPt = buildSlotPoint(dstRect, dstWorld, dstElev, tSide, tSlot, false);

      const moveScale = (state.reduced || state.animMode === 'fast') ? 1 : (PLAY_ANIM_SCALE / MOVE_SPEED_FACTOR);
      const moveSpec = resolveMoveVfxSpec(moveName, element, dmg, targetCtx.isKo);
      let vfx3dRes = null;
      if (hasVfx3d) {
        try {
          vfx3dRes = state.vfx3d.triggerAttack(event, srcPt, dstPt, targetCtx, moveSpec, moveScale, null);
        } catch {
          vfx3dRes = null;
        }
      }

      const pixelEv = vfx3dRes ? { ...event, _hasVfx3d: true } : event;
      const attackFx = buildPixelAttackEffect(pixelEv, srcPt, dstPt, benchPoints, targetCtx, tMs, moveScale, moveSpec);
      state.activeFx.push(attackFx);

      const totalDuration = Math.max(attackFx.duration, vfx3dRes?.duration || 0);
      const hitDelay = Math.max(80, Math.round(vfx3dRes?.impactDelayMs || attackFx.impactDelayMs || attackImpactDelay(element, dmg, state.reduced ? 'fast' : state.animMode)));
      const lungeMs = Math.min(Math.round(540 * moveScale), Math.max(Math.round(320 * moveScale), Math.round(totalDuration * 0.32)));
      const hitMs = Math.min(Math.round(560 * moveScale), Math.max(Math.round(360 * moveScale), Math.round(totalDuration * 0.36)));
      state.domFx.push({ kind: 'slot', side: aSide, slot: aSlot, startMs: tMs, endMs: tMs + lungeMs, cls: 'is-3d-lunge' });
      state.domFx.push({ kind: 'slot', side: tSide, slot: tSlot, startMs: tMs + hitDelay, endMs: tMs + hitDelay + hitMs, cls: 'is-3d-hit' });
      if ((dmg >= 80 || targetCtx.isKo) && !state.reduced) {
        const shakeMs = Math.round((targetCtx.isKo ? 420 : 280) * moveScale);
        state.domFx.push({ kind: 'shell', side: 0, slot: 0, startMs: tMs + hitDelay, endMs: tMs + hitDelay + shakeMs, cls: 'is-3d-shake' });
      }
      reapplyActiveDomFx(tMs);

      pushFloatingDamage(dstPt, targetCtx, dmg, element, tMs, hitDelay, moveScale, totalDuration);
    } else if (kind === 'ability') {
      const aSide = Number(event.side ?? event.attackerSide ?? 0) === 1 ? 1 : 0;
      const aSlot = Number(event.slot ?? event.attackerSlot ?? 0) || 0;
      const hasTarget = event.targetSide != null && event.targetSlot != null;
      const tSide = hasTarget ? (Number(event.targetSide) === 1 ? 1 : 0) : aSide;
      const tSlot = hasTarget ? (Number(event.targetSlot) || 0) : aSlot;
      const dmg = Math.max(0, Number(event.damage || 0));
      const element = String(event.energyType || 'colorless').toLowerCase();
      const abSpec = resolveAbilitySpec(event, state.abilityVfxMap);

      const srcRect = resolveSlotCenter(shell, canvasRect, aSide, aSlot);
      const dstRect = hasTarget ? resolveSlotCenter(shell, canvasRect, tSide, tSlot) : srcRect;
      const srcInfo = lookupCardMeta(state, aSide, aSlot, event.uid || '', event.cardId || '', srcRect.el);
      const srcWorld = resolveSlotWorldInfo(state, aSide, aSlot, srcInfo.slug);
      const srcElev = srcWorld ? null : resolveSlotElevation(state, aSide, aSlot, srcInfo.slug);
      const { targetCtx, worldInfo: dstWorld, elev: dstElev } = buildTargetCtx(state, { ...event, energyType: element, targetUid: event.targetUid || event.uid || '' }, tSide, tSlot, dstRect);
      const srcPt = buildSlotPoint(srcRect, srcWorld, srcElev, aSide, aSlot, true);
      const dstPt = buildSlotPoint(dstRect, dstWorld, dstElev, tSide, tSlot, false);
      const moveScale = (state.reduced || state.animMode === 'fast') ? 1 : (PLAY_ANIM_SCALE / MOVE_SPEED_FACTOR);

      const shouldBurst = hasTarget || dmg > 0 || abSpec.mode === 'active' || abSpec.mode === 'damage' || abSpec.mode === 'triggered';
      if (shouldBurst) {
        let vfx3dRes = null;
        if (hasVfx3d && typeof state.vfx3d.triggerAbilityBurst === 'function') {
          try {
            vfx3dRes = state.vfx3d.triggerAbilityBurst(abSpec, srcPt, dstPt, targetCtx, hasTarget || dmg > 0 ? moveScale : aScale, null);
          } catch {
            vfx3dRes = null;
          }
        }
        const moveLikeSpec = {
          name: abSpec.name,
          type: element,
          archetype: abSpec.vfxArchetype || (dmg > 0 ? 'volley' : 'aura_burst'),
          palette: abSpec.palette || undefined,
          durationMul: hasTarget || dmg > 0 ? 0.92 : 0.78,
          seed: abSpec.seed || 0
        };
        const pixelEv = {
          ...event,
          moveName: abSpec.name,
          energyType: element,
          damage: dmg,
          isKo: targetCtx.isKo,
          _hasVfx3d: Boolean(vfx3dRes)
        };
        const burstFx = buildPixelAttackEffect(pixelEv, srcPt, dstPt, [], targetCtx, tMs, hasTarget || dmg > 0 ? moveScale : aScale, moveLikeSpec);
        state.activeFx.push(burstFx);

        const totalDuration = Math.max(burstFx.duration, vfx3dRes?.duration || 0);
        const hitDelay = Math.max(60, Math.round(vfx3dRes?.impactDelayMs || burstFx.impactDelayMs || attackImpactDelay(element, dmg, state.reduced ? 'fast' : state.animMode)));
        if (hasTarget && dmg > 0) {
          state.domFx.push({ kind: 'slot', side: aSide, slot: aSlot, startMs: tMs, endMs: tMs + Math.round(360 * moveScale), cls: 'is-3d-lunge' });
          state.domFx.push({ kind: 'slot', side: tSide, slot: tSlot, startMs: tMs + hitDelay, endMs: tMs + hitDelay + Math.round(380 * moveScale), cls: 'is-3d-hit' });
          if ((dmg >= 50 || targetCtx.isKo) && !state.reduced) {
            state.domFx.push({ kind: 'shell', side: 0, slot: 0, startMs: tMs + hitDelay, endMs: tMs + hitDelay + Math.round(240 * moveScale), cls: 'is-3d-shake' });
          }
          reapplyActiveDomFx(tMs);
          pushFloatingDamage(dstPt, targetCtx, dmg, element, tMs, hitDelay, moveScale, totalDuration);
        }
      }
    } else if (kind === 'heal') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const amount = Number(event.amount || 0);
      const dstRect = resolveSlotCenter(shell, canvasRect, side, slot);
      const info = lookupCardMeta(state, side, slot, event.uid || '', event.cardId || '', dstRect.el);
      const worldInfo = resolveSlotWorldInfo(state, side, slot, info.slug);
      const elev = worldInfo ? null : resolveSlotElevation(state, side, slot, info.slug);
      const dstPt = buildSlotPoint(dstRect, worldInfo, elev, side, slot, true);
      let used3d = false;
      if (hasVfx3d && typeof state.vfx3d.triggerHeal === 'function') {
        try {
          state.vfx3d.triggerHeal(dstPt, aScale, null);
          used3d = true;
        } catch {}
      }
      if (!used3d) state.activeFx.push(buildPixelHealEffect(dstPt, tMs, aScale));
      if (amount > 0) {
        const hasHeadTop = Number.isFinite(dstPt.headTopY);
        const healY = hasHeadTop ? Math.max(18, dstPt.headTopY - 12) : (dstPt.y - 14);
        state.floatingNums.push(buildPixelFloatingNumber(dstPt.x, healY, `+${Math.round(amount)}`, 'heal', tMs, Math.round(60 * aScale), amount, aScale, hasHeadTop ? { headTopY: dstPt.headTopY } : {}));
      }
    } else if (kind === 'energy') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const src = resolveEnergyZoneCenter(shell, canvasRect, side);
      const dstRect = resolveSlotCenter(shell, canvasRect, side, slot);
      const info = lookupCardMeta(state, side, slot, event.uid || '', event.cardId || '', dstRect.el);
      const worldInfo = resolveSlotWorldInfo(state, side, slot, info.slug);
      const elev = worldInfo ? null : resolveSlotElevation(state, side, slot, info.slug);
      const dstPt = buildSlotPoint(dstRect, worldInfo, elev, side, slot, true);
      const energyScale = (state.reduced || state.animMode === 'fast') ? 1 : (PLAY_ANIM_SCALE / ENERGY_SPEED_FACTOR);
      let used3d = false;
      if (hasVfx3d && typeof state.vfx3d.triggerEnergy === 'function') {
        try {
          state.vfx3d.triggerEnergy(src, dstPt, event.energyType, energyScale, null);
          used3d = true;
        } catch {}
      }
      if (!used3d) state.activeFx.push(buildPixelEnergyEffect(src, dstPt, event.energyType, tMs, energyScale));
    } else if (kind === 'evolve') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const dstRect = resolveSlotCenter(shell, canvasRect, side, slot);
      const info = lookupCardMeta(state, side, slot, event.uid || '', event.cardId || '', dstRect.el);
      const worldInfo = resolveSlotWorldInfo(state, side, slot, info.slug);
      const elev = worldInfo ? null : resolveSlotElevation(state, side, slot, info.slug);
      const dstPt = worldInfo
        ? buildSlotPoint(dstRect, worldInfo, null, side, slot, true)
        : { x: dstRect.x, y: dstRect.y - Math.round((elev?.liftPx || 0) * 0.65), w: dstRect.w, h: dstRect.h, side, slot, _lifted: true };
      let used3d = false;
      if (hasVfx3d && typeof state.vfx3d.triggerEvolve === 'function') {
        try {
          state.vfx3d.triggerEvolve(dstPt, aScale, null);
          used3d = true;
        } catch {}
      }
      if (!used3d) state.activeFx.push(buildPixelEvolveEffect(dstPt, tMs, aScale));
    } else if (kind === 'ko') {
      const side = Number(event.targetSide ?? event.side ?? 0) === 1 ? 1 : 0;
      const slot = Number(event.targetSlot ?? event.slot ?? 0) || 0;
      const srcRect = resolveSlotCenter(shell, canvasRect, side, slot);
      const discardDst = resolveDiscardCenter(shell, canvasRect, side);
      const { targetCtx, worldInfo, elev } = buildTargetCtx(state, event, side, slot, srcRect, true);
      const srcPt = buildSlotPoint(srcRect, worldInfo, elev, side, slot, true);
      let used3d = false;
      if (hasVfx3d && typeof state.vfx3d.triggerKo === 'function') {
        try {
          state.vfx3d.triggerKo(srcPt, discardDst, targetCtx, aScale, null);
          used3d = true;
        } catch {}
      }
      if (!used3d) state.activeFx.push(buildPixelKoEffect(srcPt, discardDst, targetCtx, tMs, aScale));
    }

    drawVfx(tMs);
    scheduleFrame();
  }

  function destroy() {
    state.destroyed = true;
    stopLoop();
    disconnectObservers();
    if (state.shellEl && state.shellEl.isConnected) {
      state.shellEl.classList.remove('is-3d-shake');
    }
    state.activeFx.length = 0;
    state.floatingNums.length = 0;
    state.domFx.length = 0;
    state.shellEl = null;
    state.envCanvas = null;
    state.vfx3d = null;
    finishReveal();
    state.stadium?.dispose();
    state.stadium = null;
    state.vfxCanvas = null;
    state.envCtx = null;
    state.vfxCtx = null;
  }

  if (hasBrowserDom() && initialShellEl) {
    ensureVfxCatalogs();
    bindCanvases(initialShellEl);
    if (state.enabled) {
      if (state.reduced) renderOnce();
      else scheduleFrame();
    }
  }

  return {
    setTheme,
    setAnimMode,
    setEnabled,
    setContext,
    triggerFx,
    resize,
    destroy,
    _rebind: bindCanvases,
    _resume: () => {
      if (!state.destroyed && state.enabled) {
        if (state.reduced) renderOnce();
        else scheduleFrame();
      }
    },
    _isDestroyed: () => state.destroyed
  };
}

export function mountArena3D(shellEl, opts = { theme: 'swiss', enabled: true }) {
  if (!hasBrowserDom() || !shellEl) {
    return {
      setTheme() {},
      triggerFx() {},
      resize() {},
      destroy() {}
    };
  }
  const ctrl = createArenaController(shellEl, opts);
  return {
    setTheme: ctrl.setTheme,
    triggerFx: ctrl.triggerFx,
    resize: ctrl.resize,
    destroy: ctrl.destroy
  };
}

// Persistent singleton controller for syncArena3D so animations, diorama phase,
// and active combat VFX survive refreshPlayView() outerHTML re-renders!
let activeSyncCtrl = null;
let lastPlayedFxId = 0;
const seenShellMeta = typeof WeakMap === 'function' ? new WeakMap() : null;

export function syncArena3D(
  shellEl,
  {
    enabled = true,
    theme = 'swiss',
    animMode = 'anim',
    session = null,
    fxEvents = [],
    cardsById = null,
    cobblemonMap = null,
    spriteMap = null,
    abilityVfxMap = null,
    vfx3d = null,
    getSlotElevation = null,
    getSlotWorldInfo = null
  } = {}
) {
  if (!hasBrowserDom()) return null;

  const isEnabled = enabled !== false;
  if (!shellEl || !isEnabled) {
    if (activeSyncCtrl) {
      activeSyncCtrl.destroy();
      activeSyncCtrl = null;
    }
    if (!shellEl) {
      lastPlayedFxId = 0;
    }
    return null;
  }

  const ctxOpts = { session, cardsById, cobblemonMap, spriteMap, abilityVfxMap, vfx3d, getSlotElevation, getSlotWorldInfo };
  if (!activeSyncCtrl || activeSyncCtrl._isDestroyed()) {
    activeSyncCtrl = createArenaController(shellEl, { theme, animMode, enabled: true, ...ctxOpts });
  } else {
    activeSyncCtrl.setContext(ctxOpts);
    activeSyncCtrl.setTheme(theme, session);
    activeSyncCtrl.setAnimMode(animMode);
    activeSyncCtrl.setEnabled(true);
    activeSyncCtrl._rebind(shellEl);
    activeSyncCtrl._resume();
  }

  if (seenShellMeta) {
    seenShellMeta.set(shellEl, { theme: normalizeTheme(theme), syncedAt: nowMs() });
  }

  // Replay any unseen FX events (ev.id > lastPlayedFxId); reset cursor on new match/rematch
  if (Array.isArray(fxEvents)) {
    if (fxEvents.length === 0) {
      lastPlayedFxId = 0;
    } else {
      let maxId = 0;
      for (let i = 0; i < fxEvents.length; i++) {
        const id = Number(fxEvents[i]?.id || 0);
        if (id > maxId) maxId = id;
      }
      if (maxId < lastPlayedFxId) {
        lastPlayedFxId = 0;
      }
      const unseen = fxEvents.filter((ev) => ev && Number(ev.id || 0) > lastPlayedFxId);
      if (unseen.length > 0) {
        const toPlay = unseen.length > 6 ? unseen.slice(-4) : unseen;
        for (const ev of toPlay) {
          activeSyncCtrl.triggerFx(ev, shellEl);
        }
        lastPlayedFxId = maxId;
      }
    }
  }

  return activeSyncCtrl;
}
