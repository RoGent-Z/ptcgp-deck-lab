import {
  esc,
  getPokemonSpriteSlug,
  getPokemonSpriteUrl,
  renderCardImgTag,
  renderEnergyToken
} from './cardface.mjs';

export const PLAY_ANIM_STORAGE_KEY = 'pocketlab.play.animMode';

// Speed factor for Animation Mode: 1.5x faster than v0.3.a.13's 2.5x slow-mo (2.5 / 1.5 = 5 / 3).
export const PLAY_ANIM_SCALE = 5 / 3;

export function normalizePlayAnimMode(raw) {
  return raw === 'fast' ? 'fast' : 'anim';
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const FAST_PACE = { aiLead: 380, aiStep: 420, handoff: 0 };

export const SUPPORTER_CUTIN_MS = Math.round(1720 * PLAY_ANIM_SCALE); // ~2867ms
export const ABILITY_CUTIN_MS = Math.round(780 * PLAY_ANIM_SCALE); // ~1300ms
export const TURN_WIPE_MS = 680;
export const MATCH_END_STAMP_MS = 1480;
export const ENTRY_SPEED_FACTOR = 1.5;
export const MOVE_SPEED_FACTOR = 1.2;
export const ENERGY_SPEED_FACTOR = 1.2;

export function resolveAbilityMode(ev, abilityVfxMap = null) {
  const explicit = String(ev?.abilityMode || '').toLowerCase();
  if (explicit) return explicit;
  const meta = abilityVfxMap && ev?.name ? abilityVfxMap[ev.name] : null;
  if (meta?.mode) return String(meta.mode).toLowerCase();
  if (Number(ev?.damage) > 0 || ev?.targetSide !== undefined || ev?.targetUid !== undefined) return 'damage';
  return 'active';
}

export function isCutinAbilityEvent(ev, abilityVfxMap = null) {
  if (ev?.kind !== 'ability') return false;
  const mode = resolveAbilityMode(ev, abilityVfxMap);
  return mode === 'active' || mode === 'damage' || mode === 'passive_damage' || mode === 'triggered';
}

export function getAbilityDurationMs(mode = 'active', { animMode = 'anim', reducedMotion = false } = {}) {
  if (normalizePlayAnimMode(animMode) === 'fast' || reducedMotion) return 0;
  const m = String(mode || 'active').toLowerCase();
  if (m === 'passive') return 0;
  if (m === 'damage' || m === 'passive_damage') return Math.round(860 * PLAY_ANIM_SCALE); // ~1433ms
  return ABILITY_CUTIN_MS; // ~1300ms
}

export function getEntryDurationMs(isEvolve = false, { animMode = 'anim', reducedMotion = false } = {}) {
  if (normalizePlayAnimMode(animMode) === 'fast' || reducedMotion) return 0;
  return Math.round(((isEvolve ? 1200 : 1040) * PLAY_ANIM_SCALE) / ENTRY_SPEED_FACTOR); // ~1156ms / ~1333ms
}

export function getMoveDurationMs(damage = 0, isKo = false, { animMode = 'anim', reducedMotion = false } = {}) {
  if (normalizePlayAnimMode(animMode) === 'fast' || reducedMotion) return 0;
  const dmg = Math.max(0, Number(damage) || 0);
  const s = PLAY_ANIM_SCALE / MOVE_SPEED_FACTOR;
  const base = Math.min(Math.round(2600 * s), Math.round((1080 + Math.round(dmg * 7.5)) * s));
  return isKo ? Math.min(Math.round(2880 * s), base + Math.round(280 * s)) : base;
}

export function getCoinBannerDurationMs(coinFlip, { animMode = 'anim', reducedMotion = false } = {}) {
  if (normalizePlayAnimMode(animMode) === 'fast' || reducedMotion) return 850;
  const n = Array.isArray(coinFlip?.flips) ? coinFlip.flips.length : 1;
  return Math.min(Math.round(2600 * PLAY_ANIM_SCALE), Math.round((1450 + Math.max(0, n - 1) * 90) * PLAY_ANIM_SCALE));
}

export function summarizeAttackEvents(events) {
  const list = (Array.isArray(events) ? events : []).filter((e) => e?.kind === 'attack');
  if (!list.length) return null;
  let best = list[0];
  let maxDmg = Math.max(0, Number(best.damage) || 0);
  let totalDmg = maxDmg;
  let anyKo = Boolean(best.isKo);
  for (let i = 1; i < list.length; i++) {
    const ev = list[i];
    const d = Math.max(0, Number(ev.damage) || 0);
    totalDmg += d;
    if (ev.isKo) anyKo = true;
    if (d > maxDmg || (ev.isKo && !best.isKo)) {
      best = ev;
      maxDmg = d;
    }
  }
  return {
    ...best,
    damage: maxDmg,
    totalDamage: totalDmg,
    isKo: anyKo,
    side: Number(best.attackerSide ?? best.side ?? 1) === 0 ? 0 : 1
  };
}

// Paced timings for animation mode (1.5x faster than v0.3.a.13; entry cut-in an additional 1.5x faster).
export function getActionPace(events, { actorSide = 1, animMode = 'anim', reducedMotion = false, abilityVfxMap = null } = {}) {
  if (normalizePlayAnimMode(animMode) === 'fast' || reducedMotion) {
    return { ...FAST_PACE, kind: 'none', visualMs: 0 };
  }
  const s = PLAY_ANIM_SCALE;
  const list = Array.isArray(events) ? events : [];
  if (list.some((e) => e?.kind === 'supporter')) {
    return {
      aiLead: Math.round(540 * s),
      aiStep: SUPPORTER_CUTIN_MS + Math.round(120 * s),
      handoff: actorSide === 0 ? SUPPORTER_CUTIN_MS - Math.round(100 * s) : 0,
      visualMs: SUPPORTER_CUTIN_MS,
      kind: 'supporter'
    };
  }
  const atkSummary = summarizeAttackEvents(list);
  const hasKo = list.some((e) => e?.kind === 'ko');
  if (atkSummary || hasKo) {
    const ms = s / MOVE_SPEED_FACTOR;
    const dmg = atkSummary ? Math.max(atkSummary.damage, atkSummary.totalDamage || 0) : 60;
    const isKo = Boolean(atkSummary?.isKo || hasKo);
    const visualMs = getMoveDurationMs(dmg, isKo, { animMode, reducedMotion });
    return {
      aiLead: Math.round(520 * ms),
      aiStep: visualMs + Math.round(160 * ms),
      handoff: actorSide === 0 ? Math.max(Math.round(1020 * ms), visualMs - Math.round(60 * ms)) : 0,
      visualMs,
      kind: 'attack'
    };
  }
  const abilityEv = list.find((e) => isCutinAbilityEvent(e, abilityVfxMap));
  if (abilityEv) {
    const mode = resolveAbilityMode(abilityEv, abilityVfxMap);
    const visualMs = getAbilityDurationMs(mode, { animMode, reducedMotion });
    return {
      aiLead: Math.round(420 * s),
      aiStep: visualMs + Math.round(140 * s),
      handoff: actorSide === 0 ? Math.max(Math.round(560 * s), visualMs - Math.round(60 * s)) : 0,
      visualMs,
      kind: 'ability'
    };
  }
  const entryEv = list.find((e) => e?.kind === 'evolve' || e?.kind === 'play_basic');
  if (entryEv) {
    const es = s / ENTRY_SPEED_FACTOR;
    const visualMs = getEntryDurationMs(entryEv.kind === 'evolve', { animMode, reducedMotion });
    return {
      aiLead: Math.round(500 * es),
      aiStep: visualMs + Math.round(128 * es),
      handoff: actorSide === 0 ? Math.max(Math.round(600 * es), visualMs - Math.round(72 * es)) : 0,
      visualMs,
      kind: 'entry'
    };
  }
  if (list.some((e) => e?.kind === 'trainer' && e?.subType === 'stadium')) {
    return {
      aiLead: Math.round(520 * s),
      aiStep: Math.round(1000 * s),
      handoff: actorSide === 0 ? Math.round(680 * s) : 0,
      visualMs: Math.round(920 * s),
      kind: 'stadium'
    };
  }
  if (list.some((e) => e?.kind === 'trainer' || e?.kind === 'retreat' || e?.kind === 'ability' || e?.kind === 'stadium_use')) {
    return {
      aiLead: Math.round(500 * s),
      aiStep: Math.round(820 * s),
      handoff: actorSide === 0 ? Math.round(400 * s) : 0,
      visualMs: Math.round(760 * s),
      kind: 'action'
    };
  }
  if (list.some((e) => e?.kind === 'energy' || e?.kind === 'heal')) {
    const es = list.some((e) => e?.kind === 'energy') && !list.some((e) => e?.kind === 'heal')
      ? s / ENERGY_SPEED_FACTOR
      : s;
    return {
      aiLead: Math.round(480 * es),
      aiStep: Math.round(700 * es),
      handoff: actorSide === 0 ? Math.round(320 * es) : 0,
      visualMs: Math.round(680 * es),
      kind: 'energy'
    };
  }
  return {
    aiLead: Math.round(500 * s),
    aiStep: Math.round(580 * s),
    handoff: 0,
    visualMs: 0,
    kind: 'idle'
  };
}

function actionStampFor(ev) {
  switch (ev?.kind) {
    case 'supporter': return ev.copied ? '複製支援者' : '支援者';
    case 'trainer':
      if (ev.subType === 'tool') return '寶可夢道具';
      if (ev.subType === 'stadium') return '競技場展開';
      return '物品';
    case 'play_basic': return '登場';
    case 'evolve': return '進化';
    case 'energy': return '附能';
    case 'ability': return '特性發動';
    case 'retreat': return '撤退換場';
    case 'stadium_use': return '發動場地';
    default: return '';
  }
}

export function pickFeaturedEvent(events, abilityVfxMap = null) {
  const list = Array.isArray(events) ? events : [];
  const prio = ['supporter', 'attack', 'ability_cutin', 'evolve', 'play_basic', 'trainer', 'ability', 'stadium_use', 'retreat', 'energy'];
  for (const kind of prio) {
    if (kind === 'attack') {
      const atk = summarizeAttackEvents(list);
      if (atk) return atk;
      continue;
    }
    if (kind === 'ability_cutin') {
      const ab = list.find((e) => isCutinAbilityEvent(e, abilityVfxMap));
      if (ab) return ab;
      continue;
    }
    const found = list.find((e) => e?.kind === kind);
    if (found) return found;
  }
  return null;
}

const MOVE_ENERGY_COLORS = {
  grass:     { bar: '#16a34a', rim: '#86efac', deep: '#14532d' },
  fire:      { bar: '#ea580c', rim: '#fde047', deep: '#7c2d12' },
  water:     { bar: '#0284c7', rim: '#bae6fd', deep: '#0c4a6e' },
  lightning: { bar: '#ca8a04', rim: '#fef08a', deep: '#422006' },
  psychic:   { bar: '#9333ea', rim: '#f3e8ff', deep: '#3b0764' },
  fairy:     { bar: '#db2777', rim: '#fce7f3', deep: '#831843' },
  fighting:  { bar: '#c2410c', rim: '#fed7aa', deep: '#431407' },
  darkness:  { bar: '#6d28d9', rim: '#e9d5ff', deep: '#1e1b4b' },
  metal:     { bar: '#b45309', rim: '#fef3c7', deep: '#451a03' },
  dragon:    { bar: '#b45309', rim: '#fef08a', deep: '#1e3a8a' },
  colorless: { bar: '#d62828', rim: '#ffffff', deep: '#141414' }
};

function resolvePokemonEnergyKey(card, fallback = 'colorless') {
  const t = Array.isArray(card?.types) ? card.types[0] : (card?.type || '');
  const k = String(t || fallback || 'colorless').toLowerCase();
  return MOVE_ENERGY_COLORS[k] ? k : 'colorless';
}

export function createPlayCutinController() {
  let supporterMap = {};
  let abilityVfxMap = {};
  let lastSession = null;
  let lastFxId = 0;
  let layerEl = null;
  let cutinTimer = null;
  let toastTimer = null;
  let wipeTimer = null;
  let stampTimer = null;
  let wipeEl = null;
  let stampEl = null;
  let supExitTimer = null;
  let finishGuardTimer = null;
  let onSkipHook = null;
  let seq = 0;

  function renderSilWrap(src, cls, extraAttrs = '') {
    return `<span class="cutin-sil-wrap ${cls}"${extraAttrs}>
      <img class="cutin-sil-color" src="${esc(src)}" alt="" decoding="sync">
      <span class="cutin-sil-flash" aria-hidden="true" style="--sil-mask:url('${esc(src)}')"></span>
    </span>`;
  }

  function mountNoticeToastEl(el) {
    if (typeof document === 'undefined' || typeof window === 'undefined' || window.innerWidth < 900) return false;
    const noticeBody = document.getElementById('play-notice-body');
    const noticeSlot = document.getElementById('play-notice-slot');
    if (!noticeBody) return false;
    noticeBody.querySelectorAll('.cutin-toast.is-in-notice').forEach((n) => n.remove());
    noticeBody.appendChild(el);
    noticeSlot?.classList.remove('is-idle');
    return true;
  }

  function clearNoticeToasts() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('#play-notice-body .cutin-toast.is-in-notice').forEach((el) => el.remove());
  }

  function clearTimers() {
    if (cutinTimer) { clearTimeout(cutinTimer); cutinTimer = null; }
    if (supExitTimer) { clearTimeout(supExitTimer); supExitTimer = null; }
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
  }

  function ensureLayer() {
    if (typeof document === 'undefined') return null;
    if (layerEl && layerEl.isConnected) return layerEl;
    const existing = document.getElementById('ptcgp-cutin-layer');
    if (existing) {
      layerEl = existing;
      return layerEl;
    }
    const el = document.createElement('div');
    el.id = 'ptcgp-cutin-layer';
    el.className = 'ptcgp-cutin-layer';
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
    layerEl = el;
    return layerEl;
  }

  function clearTransitionCutins() {
    clearTimers();
    clearNoticeToasts();
    if (!layerEl) return;
    for (const sel of ['.cutin-supporter', '.cutin-entry', '.cutin-move', '.cutin-ability', '.cutin-toast']) {
      layerEl.querySelectorAll(sel).forEach((el) => el.remove());
    }
    if (!wipeEl && !stampEl) layerEl.classList.remove('is-active');
  }

  function clearForTransition(reason = '') {
    if (reason === 'finish') {
      // Keep active lethal move cut-in briefly (~750ms hero beat) before clearing for match-end stamp
      const hasMove = Boolean(layerEl?.querySelector('.cutin-move'));
      if (hasMove && cutinTimer) {
        if (finishGuardTimer) clearTimeout(finishGuardTimer);
        clearTimeout(cutinTimer);
        cutinTimer = null;
        finishGuardTimer = setTimeout(() => {
          finishGuardTimer = null;
          clearTransitionCutins();
        }, 750);
        return;
      }
    }
    if (finishGuardTimer) { clearTimeout(finishGuardTimer); finishGuardTimer = null; }
    clearTransitionCutins();
  }

  function setBodyTurnWipe(active) {
    if (typeof document !== 'undefined' && document.body?.classList) {
      document.body.classList.toggle('has-turn-wipe', Boolean(active));
    }
  }

  function hasActiveBanner() {
    if (wipeEl?.isConnected || stampEl?.isConnected) return true;
    if (layerEl?.querySelector('.cutin-supporter, .cutin-entry, .cutin-move, .cutin-ability, .cutin-toast')) return true;
    return false;
  }

  function skipActiveBanner() {
    if (!hasActiveBanner()) return false;
    if (finishGuardTimer) { clearTimeout(finishGuardTimer); finishGuardTimer = null; }
    clearTimers();
    clearNoticeToasts();
    if (wipeTimer) { clearTimeout(wipeTimer); wipeTimer = null; }
    if (stampTimer) { clearTimeout(stampTimer); stampTimer = null; }
    if (wipeEl) { wipeEl.remove(); wipeEl = null; }
    if (stampEl) { stampEl.remove(); stampEl = null; }
    setBodyTurnWipe(false);
    if (layerEl) {
      layerEl.innerHTML = '';
      layerEl.classList.remove('is-active');
    }
    try { onSkipHook?.(); } catch {}
    return true;
  }

  function clear() {
    if (finishGuardTimer) { clearTimeout(finishGuardTimer); finishGuardTimer = null; }
    clearTimers();
    clearNoticeToasts();
    if (wipeTimer) { clearTimeout(wipeTimer); wipeTimer = null; }
    if (stampTimer) { clearTimeout(stampTimer); stampTimer = null; }
    if (wipeEl) { wipeEl.remove(); wipeEl = null; }
    if (stampEl) { stampEl.remove(); stampEl = null; }
    setBodyTurnWipe(false);
    if (layerEl) {
      layerEl.innerHTML = '';
      layerEl.classList.remove('is-active');
    }
  }

  function showTurnWipe(turn = 1, isPlayer = true, { animMode = 'anim', reducedMotion = prefersReducedMotion(), matchPoint = false } = {}) {
    if (normalizePlayAnimMode(animMode) === 'fast' || reducedMotion) return 0;
    const root = ensureLayer();
    if (!root) return 0;
    clearTransitionCutins();
    if (wipeTimer) { clearTimeout(wipeTimer); wipeTimer = null; }
    if (wipeEl) { wipeEl.remove(); wipeEl = null; }
    const sideCls = isPlayer ? 'is-me' : 'is-ai';
    const mpCls = matchPoint ? ' is-match-point' : '';
    const label = isPlayer ? '你的回合' : '對手回合';
    const turnNum = Math.max(1, Math.round(Number(turn) || 1));
    const el = document.createElement('div');
    el.className = `cutin-turn-wipe ${sideCls}${mpCls}`;
    el.style.setProperty('--wipe-ms', `${TURN_WIPE_MS}ms`);
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
      <div class="cutin-turn-bar">
        <span class="cutin-turn-ticks"></span>
        ${matchPoint ? '<span class="cutin-turn-mp-chip">賽末點</span>' : ''}
        <span class="cutin-turn-label"><span class="px-caret">▶</span>${esc(label)}</span>
        <span class="cutin-turn-num">第 ${turnNum} 回合</span>
      </div>
    `;
    root.classList.add('is-active');
    root.appendChild(el);
    wipeEl = el;
    setBodyTurnWipe(true);
    wipeTimer = setTimeout(() => {
      if (wipeEl === el) {
        el.remove();
        wipeEl = null;
        setBodyTurnWipe(false);
      }
      if (!cutinTimer && !toastTimer && !stampEl) root.classList.remove('is-active');
      wipeTimer = null;
    }, TURN_WIPE_MS + 40);
    return TURN_WIPE_MS;
  }

  function showMatchEndStamp(outcome = 'win', { animMode = 'anim', reducedMotion = prefersReducedMotion() } = {}) {
    if (normalizePlayAnimMode(animMode) === 'fast' || reducedMotion) return 0;
    const root = ensureLayer();
    if (!root) return 0;
    clearTransitionCutins();
    if (wipeTimer) { clearTimeout(wipeTimer); wipeTimer = null; }
    if (wipeEl) { wipeEl.remove(); wipeEl = null; }
    setBodyTurnWipe(false);
    if (stampTimer) { clearTimeout(stampTimer); stampTimer = null; }
    if (stampEl) { stampEl.remove(); stampEl = null; }
    const norm = outcome === 'lose' ? 'lose' : (outcome === 'draw' ? 'draw' : 'win');
    const label = norm === 'win' ? '勝利' : (norm === 'lose' ? '敗北' : '平手');
    const el = document.createElement('div');
    el.className = `cutin-match-stamp is-${norm}`;
    el.style.setProperty('--stamp-ms', `${MATCH_END_STAMP_MS}ms`);
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
      <div class="cutin-stamp-plate">
        <span class="cutin-stamp-tick is-tl"></span>
        <span class="cutin-stamp-tick is-tr"></span>
        <span class="cutin-stamp-tick is-bl"></span>
        <span class="cutin-stamp-tick is-br"></span>
        <strong class="cutin-stamp-text">${esc(label)}</strong>
      </div>
    `;
    root.classList.add('is-active');
    root.appendChild(el);
    stampEl = el;
    stampTimer = setTimeout(() => {
      if (stampEl === el) {
        el.remove();
        stampEl = null;
      }
      if (!cutinTimer && !toastTimer && !wipeEl) root.classList.remove('is-active');
      stampTimer = null;
    }, MATCH_END_STAMP_MS + 40);
    return MATCH_END_STAMP_MS;
  }

  // A. Supporter Cut-in: Horizontal tilted full-width trainer band + white diamond silhouette
  function showSupporterCutin(ev, card, durationMs = SUPPORTER_CUTIN_MS) {
    const root = ensureLayer();
    if (!root) return;
    if (cutinTimer) { clearTimeout(cutinTimer); cutinTimer = null; }
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }

    const sideCls = ev.side === 0 ? 'is-me' : 'is-ai';
    const sideLabel = ev.side === 0 ? '我方' : '對手';
    const name = String(ev.name || card?.name || '支援者');
    const silFile = supporterMap[name] || supporterMap[card?.name || ''] || '';
    const silSrc = silFile ? `assets/supporters/${encodeURIComponent(silFile)}` : '';
    const badge = ev.copied ? '複製支援者' : '支援者';
    const cardHtml = card
      ? `<div class="cutin-card-peek">${renderCardImgTag(card, 'cutin-card-img', { eager: true, alt: name })}</div>`
      : '';

    const heroHtml = silSrc
      ? `<div class="cutin-sil-stage">
           <img class="cutin-sil-rim" src="${esc(silSrc)}" alt="" decoding="sync">
           <img class="cutin-sil-core" src="${esc(silSrc)}" alt="" decoding="sync">
         </div>`
      : (card
          ? `<div class="cutin-sil-stage is-portrait-fallback">
               <div class="cutin-portrait-crop">${renderCardImgTag(card, 'cutin-portrait-img is-rim', { eager: true, alt: '' })}</div>
               <div class="cutin-portrait-crop is-front">${renderCardImgTag(card, 'cutin-portrait-img is-core', { eager: true, alt: '' })}</div>
             </div>`
          : '');

    const runId = ++seq;
    root.classList.add('is-active');
    root.innerHTML = `
      <div class="cutin-supporter ${sideCls}" data-run="${runId}" style="--cutin-ms:${durationMs}ms">
        <div class="cutin-band">
          <div class="cutin-speedlines"></div>
          <div class="cutin-slash"></div>
          <div class="cutin-flash"></div>
        </div>
        <div class="cutin-content">
          ${heroHtml}
          <div class="cutin-meta">
            <span class="cutin-tag"><span class="px-caret">▶</span>${esc(sideLabel)} · ${esc(badge)}</span>
            <strong class="cutin-name">${esc(name)}</strong>
          </div>
          ${cardHtml}
        </div>
      </div>
    `;
    cutinTimer = setTimeout(() => {
      const node = root.querySelector(`[data-run="${runId}"]`);
      if (node) {
        node.classList.add('is-exiting');
        supExitTimer = setTimeout(() => {
          supExitTimer = null;
          if (root.querySelector(`[data-run="${runId}"]`)) {
            root.innerHTML = '';
            root.classList.remove('is-active');
          }
        }, 140);
      }
      cutinTimer = null;
    }, Math.max(120, durationMs - 140));
  }

  // B. Pokémon Entry / Evolution Cut-in: Vertical rising spotlight column + circular Poké Ball ring + GPU white-flash reveal
  function showEntryCutin(ev, card, { durationMs = 1156, spriteMap = null } = {}) {
    const root = ensureLayer();
    if (!root) return;
    clearTimers();

    const isEvolve = ev.kind === 'evolve';
    const sideCls = ev.side === 0 ? 'is-me' : 'is-ai';
    const kindCls = isEvolve ? 'is-evolve' : 'is-summon';
    const sideLabel = ev.side === 0 ? '我方' : '對手';
    const stamp = isEvolve ? '進化登場' : '寶可夢登場';
    const name = String(ev.name || card?.name || '寶可夢');
    const eKey = resolvePokemonEnergyKey(card);
    const palette = MOVE_ENERGY_COLORS[eKey] || MOVE_ENERGY_COLORS.colorless;
    const slug = card ? getPokemonSpriteSlug(card, spriteMap) : getPokemonSpriteSlug(name, spriteMap);
    const spriteUrl = slug ? getPokemonSpriteUrl(slug) : '';
    const silHtml = spriteUrl
      ? `<div class="cutin-entry-ring">
           <img class="cutin-entry-sil is-rim" src="${esc(spriteUrl)}" alt="" decoding="sync">
           ${renderSilWrap(spriteUrl, 'cutin-entry-sil is-core')}
         </div>`
      : (card
          ? `<div class="cutin-entry-ring is-card-fallback">
               ${renderCardImgTag(card, 'cutin-entry-card-img', { eager: true, alt: name })}
             </div>`
          : '');
    const hpText = Number(card?.hp) > 0 ? `HP ${Number(card.hp)}` : '';
    const cardHtml = card
      ? `<div class="cutin-entry-peek">${renderCardImgTag(card, 'cutin-card-img', { eager: true, alt: name })}</div>`
      : '';
    const runId = ++seq;
    root.classList.add('is-active');
    root.innerHTML = `
      <div
        class="cutin-entry ${sideCls} ${kindCls}"
        data-run="${runId}"
        style="--entry-ms:${durationMs}ms;--en-bar:${palette.bar};--en-rim:${palette.rim};--en-deep:${palette.deep}"
      >
        <div class="cutin-entry-shutter is-top"></div>
        <div class="cutin-entry-shutter is-bot"></div>
        <div class="cutin-entry-pillar">
          <div class="cutin-entry-stripes"></div>
          ${silHtml}
          <div class="cutin-entry-meta">
            <span class="cutin-entry-stamp"><span class="px-caret">▶</span>${esc(sideLabel)} · ${esc(stamp)}</span>
            <strong class="cutin-entry-name">${esc(name)}</strong>
            ${(hpText || eKey) ? `<span class="cutin-entry-sub">${renderEnergyToken(eKey, 'sm')}${hpText ? `<b>${esc(hpText)}</b>` : ''}</span>` : ''}
          </div>
          ${cardHtml}
        </div>
        <div class="cutin-entry-bar"><span class="cutin-entry-bar-fill"></span></div>
      </div>
    `;
    cutinTimer = setTimeout(() => {
      if (root.querySelector(`[data-run="${runId}"]`)) {
        root.innerHTML = '';
        root.classList.remove('is-active');
      }
      cutinTimer = null;
    }, durationMs + 40);
  }

  // C. Pokémon Move Cut-in: Steep diagonal slash-blade slice + GPU white-flash reveal + bonus damage roll-up
  function showMoveCutin(ev, card, { durationMs = 3200, spriteMap = null } = {}) {
    const root = ensureLayer();
    if (!root) return;
    clearTimers();

    const side = Number(ev.attackerSide ?? ev.side ?? 1) === 0 ? 0 : 1;
    const sideCls = side === 0 ? 'is-me' : 'is-ai';
    const eKey = String(ev.energyType || 'colorless').toLowerCase();
    const palette = MOVE_ENERGY_COLORS[eKey] || MOVE_ENERGY_COLORS.colorless;
    const rawDmg = Math.max(0, Number(ev.totalDamage ?? ev.damage) || 0);
    const baseDmgRaw = Number(ev.baseDamage);
    const baseDmg = Number.isFinite(baseDmgRaw) && baseDmgRaw > 0 && baseDmgRaw < rawDmg
      ? Math.round(baseDmgRaw)
      : (ev.bonusDamage > 0 && rawDmg > Number(ev.bonusDamage) ? Math.round(rawDmg - Number(ev.bonusDamage)) : 0);
    const tierCls = rawDmg >= 120 ? 'tier-max' : (rawDmg >= 60 ? 'tier-heavy' : 'tier-light');
    const atkName = String(ev.attackerName || card?.name || '');
    const moveName = String(ev.moveName || '招式');
    const slug = card ? getPokemonSpriteSlug(card, spriteMap) : (atkName ? getPokemonSpriteSlug(atkName, spriteMap) : '');
    const spriteUrl = slug ? getPokemonSpriteUrl(slug) : '';
    const spriteHtml = spriteUrl
      ? `<div class="cutin-move-sil-stage">
           <img class="cutin-move-sil is-shadow" src="${esc(spriteUrl)}" alt="" decoding="sync">
           <img class="cutin-move-sil is-rim" src="${esc(spriteUrl)}" alt="" decoding="sync">
           ${renderSilWrap(spriteUrl, 'cutin-move-sil is-core')}
         </div>`
      : (card
          ? `<div class="cutin-move-sil-stage is-card-fallback">${renderCardImgTag(card, 'cutin-move-card-img', { eager: true, alt: atkName })}</div>`
          : '');
    const dmgHtml = rawDmg > 0
      ? (baseDmg > 0
          ? `<span class="cutin-move-dmg is-rollup"><small class="cutin-move-dmg-base">${baseDmg}</small><span class="cutin-move-dmg-arrow" aria-hidden="true">→</span><b class="cutin-move-dmg-final">${Math.round(rawDmg)}!</b></span>`
          : `<span class="cutin-move-dmg">${Math.round(rawDmg)}</span>`)
      : '';
    const koHtml = ev.isKo
      ? '<span class="cutin-move-ko">KO</span>'
      : '';
    const runId = ++seq;
    root.classList.add('is-active');
    root.innerHTML = `
      <div
        class="cutin-move ${sideCls} ${tierCls}"
        data-run="${runId}"
        style="--move-ms:${durationMs}ms;--mv-bar:${palette.bar};--mv-rim:${palette.rim};--mv-deep:${palette.deep}"
      >
        <div class="cutin-move-blade">
          <div class="cutin-move-stripe"></div>
          <div class="cutin-move-flash"></div>
        </div>
        <div class="cutin-move-inner">
          ${spriteHtml}
          <div class="cutin-move-body">
            <span class="cutin-move-actor">
              ${renderEnergyToken(eKey, 'sm')}
              <span>${esc(atkName || (side === 0 ? '我方' : '對手'))}</span>
            </span>
            <strong class="cutin-move-title">${esc(moveName)}</strong>
          </div>
          ${(dmgHtml || koHtml) ? `<div class="cutin-move-power">${dmgHtml}${koHtml}</div>` : ''}
        </div>
        <div class="cutin-move-bar"><span class="cutin-move-bar-fill"></span></div>
      </div>
    `;
    cutinTimer = setTimeout(() => {
      if (root.querySelector(`[data-run="${runId}"]`)) {
        root.innerHTML = '';
        root.classList.remove('is-active');
      }
      cutinTimer = null;
    }, durationMs + 40);
  }

  // D. Active / Damage Ability Cut-in: Symmetrical octagonal iris prism shutter splitting left & right
  function showAbilityCutin(ev, card, { durationMs = ABILITY_CUTIN_MS, spriteMap = null, abilitySpec = null } = {}) {
    const root = ensureLayer();
    if (!root) return;
    if (cutinTimer) { clearTimeout(cutinTimer); cutinTimer = null; }
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }

    const side = Number(ev?.side ?? ev?.attackerSide ?? 1) === 0 ? 0 : 1;
    const sideCls = side === 0 ? 'is-me' : 'is-ai';
    const sideLabel = side === 0 ? '我方' : '對手';
    const name = String(ev?.name || abilitySpec?.name || '特性');
    const monName = String(ev?.monName || card?.name || '');
    const spec = abilitySpec || (abilityVfxMap && name ? abilityVfxMap[name] : null) || null;
    const styleRaw = String(spec?.cutinStyle || 'iris').toLowerCase();
    const styleCls = (styleRaw === 'prism' || styleRaw === 'crest') ? `is-style-${styleRaw}` : 'is-style-iris';
    const pal = Array.isArray(spec?.palette) && spec.palette.length >= 4
      ? spec.palette
      : ['#d62828', '#ca8a04', '#fde047', '#141414'];
    const eKey = resolvePokemonEnergyKey(card);
    const slug = card ? getPokemonSpriteSlug(card, spriteMap) : (monName ? getPokemonSpriteSlug(monName, spriteMap) : '');
    const spriteUrl = slug ? getPokemonSpriteUrl(slug) : '';
    const silHtml = spriteUrl
      ? `<div class="cutin-ability-iris">
           <span class="cutin-ability-reticle" aria-hidden="true"></span>
           <img class="cutin-ability-sil is-rim" src="${esc(spriteUrl)}" alt="" decoding="sync">
           ${renderSilWrap(spriteUrl, 'cutin-ability-sil is-core')}
         </div>`
      : (card
          ? `<div class="cutin-ability-iris is-card-fallback">
               <span class="cutin-ability-reticle" aria-hidden="true"></span>
               ${renderCardImgTag(card, 'cutin-ability-card-img', { eager: true, alt: monName || name })}
             </div>`
          : `<div class="cutin-ability-iris is-token-fallback">
               <span class="cutin-ability-reticle" aria-hidden="true"></span>
               ${renderEnergyToken(eKey, 'md')}
             </div>`);
    const rawDmg = Math.max(0, Math.round(Number(ev?.damage) || 0));
    const dmgHtml = rawDmg > 0 ? `<span class="cutin-ability-dmg">-${rawDmg}</span>` : '';
    const koHtml = ev?.isKo ? '<span class="cutin-ability-ko">KO</span>' : '';
    const runId = ++seq;
    root.classList.add('is-active');
    root.innerHTML = `
      <div
        class="cutin-ability ${sideCls} ${styleCls}"
        data-run="${runId}"
        style="--ab-ms:${durationMs}ms;--ab-c0:${esc(pal[0])};--ab-c1:${esc(pal[1])};--ab-c2:${esc(pal[2])};--ab-c3:${esc(pal[3])}"
      >
        <div class="cutin-ability-plate">
          <div class="cutin-ability-grid" aria-hidden="true"></div>
          <div class="cutin-ability-flash" aria-hidden="true"></div>
          <div class="cutin-ability-inner">
            ${silHtml}
            <div class="cutin-ability-body">
              <span class="cutin-ability-stamp"><span class="px-caret">▶</span>${esc(sideLabel)} · 特性發動</span>
              <strong class="cutin-ability-title">${esc(name)}</strong>
              ${monName ? `<span class="cutin-ability-actor">${renderEnergyToken(eKey, 'sm')}<span>${esc(monName)}</span></span>` : ''}
            </div>
            ${(dmgHtml || koHtml) ? `<div class="cutin-ability-power">${dmgHtml}${koHtml}</div>` : ''}
          </div>
          <div class="cutin-ability-shutter is-left" aria-hidden="true"></div>
          <div class="cutin-ability-shutter is-right" aria-hidden="true"></div>
          <div class="cutin-ability-bar"><span class="cutin-ability-bar-fill"></span></div>
        </div>
      </div>
    `;
    cutinTimer = setTimeout(() => {
      if (root.querySelector(`[data-run="${runId}"]`)) {
        root.innerHTML = '';
        root.classList.remove('is-active');
      }
      cutinTimer = null;
    }, durationMs + 40);
  }

  function showActionToast(ev, card, durationMs = 1900) {
    const stamp = actionStampFor(ev);
    if (!stamp) return;
    const root = ensureLayer();
    if (!root) return;
    // Never interrupt an active Supporter, Entry, or Move cut-in with a smaller toast.
    if (cutinTimer) return;
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }

    const sideCls = ev.side === 0 ? 'is-me' : 'is-ai';
    const sideLabel = ev.side === 0 ? '我方' : '對手';
    const title = ev.kind === 'ability'
      ? `${ev.monName ? ev.monName + ' · ' : ''}${ev.name || ''}`
      : (ev.kind === 'retreat'
          ? `${ev.fromName || ''} → ${ev.toName || ''}`
          : String(ev.name || card?.name || ''));
    const cardHtml = card && ['trainer', 'play_basic', 'evolve', 'stadium_use'].includes(ev.kind)
      ? `<div class="cutin-toast-card">${renderCardImgTag(card, 'cutin-toast-img', { eager: true, alt: title })}</div>`
      : '';
    const runId = ++seq;
    const html = `
      <div class="cutin-toast ${sideCls} is-kind-${esc(ev.kind)}" data-run="${runId}" style="--toast-ms:${durationMs}ms">
        ${cardHtml}
        <div class="cutin-toast-body">
          <span class="cutin-toast-stamp"><span class="px-caret">▶</span>${esc(sideLabel)} · ${esc(stamp)}</span>
          ${title ? `<strong class="cutin-toast-title">${esc(title)}</strong>` : ''}
        </div>
      </div>
    `;
    const temp = typeof document !== 'undefined' ? document.createElement('div') : null;
    if (temp) temp.innerHTML = html.trim();
    const toastNode = temp?.firstElementChild || null;
    const mountedInNotice = Boolean(toastNode && mountNoticeToastEl(toastNode));
    if (mountedInNotice) {
      toastNode.classList.add('is-in-notice');
      toastTimer = setTimeout(() => {
        if (toastNode.isConnected) toastNode.remove();
        toastTimer = null;
      }, durationMs + 40);
      return;
    }
    root.classList.add('is-active');
    root.innerHTML = html;
    toastTimer = setTimeout(() => {
      if (root.querySelector(`[data-run="${runId}"]`)) {
        root.innerHTML = '';
        root.classList.remove('is-active');
      }
      toastTimer = null;
    }, durationMs + 40);
  }

  return {
    setSupporterMap(map) {
      supporterMap = (map && typeof map === 'object') ? map : {};
    },
    setAbilityVfxMap(map) {
      const raw = (map && typeof map === 'object') ? map : {};
      abilityVfxMap = (raw.abilities && typeof raw.abilities === 'object') ? raw.abilities : raw;
    },
    setOnSkipHook(fn) {
      onSkipHook = typeof fn === 'function' ? fn : null;
    },
    hasActiveBanner,
    skipActiveBanner,
    showAbilityCutin,
    showTurnWipe,
    showMatchEndStamp,
    repositionToast() {
      // Toasts are now mounted directly inside #play-notice-body on desktop.
    },
    clear,
    clearForTransition,
    resetSession(session) {
      clear();
      lastSession = session || null;
      const q = session?.fxQueue || [];
      lastFxId = q.length ? Number(q[q.length - 1].id || 0) : 0;
    },
    processFxEvents(session, { actorSide = 1, animMode = 'anim', cardById = null, spriteMap = null, abilityVfxMap: overrideAbilityMap = null } = {}) {
      const abMap = overrideAbilityMap || abilityVfxMap;
      const reduced = prefersReducedMotion();
      if (!session) {
        clear();
        lastSession = null;
        lastFxId = 0;
        return getActionPace([], { actorSide, animMode, reducedMotion: reduced, abilityVfxMap: abMap });
      }
      const q = Array.isArray(session.fxQueue) ? session.fxQueue : [];
      if (session !== lastSession) {
        lastSession = session;
        lastFxId = q.length ? Number(q[q.length - 1].id || 0) : 0;
        return getActionPace([], { actorSide, animMode, reducedMotion: reduced, abilityVfxMap: abMap });
      }
      const unseen = q.filter((ev) => ev && Number(ev.id || 0) > lastFxId);
      if (q.length) {
        const maxId = Number(q[q.length - 1].id || 0);
        if (maxId > lastFxId) lastFxId = maxId;
        else if (maxId < lastFxId) lastFxId = maxId;
      }

      const pace = getActionPace(unseen, { actorSide, animMode, reducedMotion: reduced, abilityVfxMap: abMap });
      if (normalizePlayAnimMode(animMode) === 'fast' || reduced || !unseen.length) {
        return pace;
      }

      const featured = pickFeaturedEvent(unseen, abMap);
      if (!featured) return pace;
      if (featured.kind === 'supporter') {
        const card = featured.cardId && cardById?.get ? cardById.get(featured.cardId) : null;
        showSupporterCutin(featured, card, SUPPORTER_CUTIN_MS);
      } else if (featured.kind === 'attack') {
        const card = featured.attackerCardId && cardById?.get ? cardById.get(featured.attackerCardId) : null;
        const moveMs = getMoveDurationMs(
          Math.max(featured.damage || 0, featured.totalDamage || 0),
          Boolean(featured.isKo),
          { animMode, reducedMotion: reduced }
        );
        showMoveCutin(featured, card, { durationMs: moveMs, spriteMap });
      } else if (isCutinAbilityEvent(featured, abMap)) {
        const cardId = featured.cardId || featured.sourceCardId || '';
        const card = cardId && cardById?.get ? cardById.get(cardId) : null;
        const mode = resolveAbilityMode(featured, abMap);
        const abMs = getAbilityDurationMs(mode, { animMode, reducedMotion: reduced });
        const abSpec = abMap && featured.name ? abMap[featured.name] : null;
        showAbilityCutin(featured, card, { durationMs: abMs, spriteMap, abilitySpec: abSpec });
      } else if (featured.kind === 'evolve' || featured.kind === 'play_basic') {
        const card = featured.cardId && cardById?.get ? cardById.get(featured.cardId) : null;
        const entryMs = getEntryDurationMs(featured.kind === 'evolve', { animMode, reducedMotion: reduced });
        showEntryCutin(featured, card, { durationMs: entryMs, spriteMap });
      } else {
        const card = featured.cardId && cardById?.get ? cardById.get(featured.cardId) : null;
        const toastScale = featured.kind === 'energy' ? PLAY_ANIM_SCALE / ENERGY_SPEED_FACTOR : PLAY_ANIM_SCALE;
        const ms = Math.round((featured.kind === 'trainer' && featured.subType === 'stadium' ? 920 : 760) * toastScale);
        showActionToast(featured, card, ms);
      }
      return pace;
    }
  };
}
