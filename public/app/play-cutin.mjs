import { esc, renderCardImgTag } from './cardface.mjs';

export const PLAY_ANIM_STORAGE_KEY = 'pocketlab.play.animMode';

export function normalizePlayAnimMode(raw) {
  return raw === 'fast' ? 'fast' : 'anim';
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const FAST_PACE = { aiLead: 380, aiStep: 420, handoff: 0 };

// Paced timings for animation mode — crisp beats that let players read every
// card played without making duels drag.
export function getActionPace(events, { actorSide = 1, animMode = 'anim', reducedMotion = false } = {}) {
  if (normalizePlayAnimMode(animMode) === 'fast' || reducedMotion) {
    return { ...FAST_PACE, kind: 'none' };
  }
  const list = Array.isArray(events) ? events : [];
  if (list.some((e) => e?.kind === 'supporter')) {
    return {
      aiLead: 520,
      aiStep: 1180,
      handoff: actorSide === 0 ? 940 : 0,
      kind: 'supporter'
    };
  }
  if (list.some((e) => e?.kind === 'attack' || e?.kind === 'ko')) {
    return {
      aiLead: 520,
      aiStep: 1080,
      handoff: actorSide === 0 ? 840 : 0,
      kind: 'attack'
    };
  }
  if (list.some((e) => e?.kind === 'trainer' && e?.subType === 'stadium')) {
    return {
      aiLead: 520,
      aiStep: 940,
      handoff: actorSide === 0 ? 640 : 0,
      kind: 'stadium'
    };
  }
  if (list.some((e) => e?.kind === 'trainer' || e?.kind === 'play_basic' || e?.kind === 'evolve' || e?.kind === 'retreat' || e?.kind === 'ability' || e?.kind === 'stadium_use')) {
    return {
      aiLead: 500,
      aiStep: 780,
      handoff: actorSide === 0 ? 380 : 0,
      kind: 'action'
    };
  }
  if (list.some((e) => e?.kind === 'energy' || e?.kind === 'heal')) {
    return {
      aiLead: 480,
      aiStep: 680,
      handoff: actorSide === 0 ? 300 : 0,
      kind: 'energy'
    };
  }
  return {
    aiLead: 500,
    aiStep: 580,
    handoff: 0,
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

export function pickFeaturedEvent(events) {
  const list = Array.isArray(events) ? events : [];
  const prio = ['supporter', 'trainer', 'evolve', 'play_basic', 'ability', 'stadium_use', 'retreat', 'energy'];
  for (const kind of prio) {
    const found = list.find((e) => e?.kind === kind);
    if (found) return found;
  }
  return null;
}

export function createPlayCutinController() {
  let supporterMap = {};
  let lastSession = null;
  let lastFxId = 0;
  let layerEl = null;
  let cutinTimer = null;
  let toastTimer = null;
  let seq = 0;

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

  function clear() {
    if (cutinTimer) { clearTimeout(cutinTimer); cutinTimer = null; }
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    if (layerEl) {
      layerEl.innerHTML = '';
      layerEl.classList.remove('is-active');
    }
  }

  function showSupporterCutin(ev, card, durationMs = 1040) {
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
      if (root.querySelector(`[data-run="${runId}"]`)) {
        root.innerHTML = '';
        root.classList.remove('is-active');
      }
      cutinTimer = null;
    }, durationMs + 40);
  }

  function showActionToast(ev, card, durationMs = 740) {
    const stamp = actionStampFor(ev);
    if (!stamp) return;
    const root = ensureLayer();
    if (!root) return;
    // Never interrupt an active Supporter C-spot cut-in with a smaller toast.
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
    root.classList.add('is-active');
    root.innerHTML = `
      <div class="cutin-toast ${sideCls} is-kind-${esc(ev.kind)}" data-run="${runId}" style="--toast-ms:${durationMs}ms">
        ${cardHtml}
        <div class="cutin-toast-body">
          <span class="cutin-toast-stamp"><span class="px-caret">▶</span>${esc(sideLabel)} · ${esc(stamp)}</span>
          ${title ? `<strong class="cutin-toast-title">${esc(title)}</strong>` : ''}
        </div>
      </div>
    `;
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
    clear,
    resetSession(session) {
      clear();
      lastSession = session || null;
      const q = session?.fxQueue || [];
      lastFxId = q.length ? Number(q[q.length - 1].id || 0) : 0;
    },
    processFxEvents(session, { actorSide = 1, animMode = 'anim', cardById = null } = {}) {
      const reduced = prefersReducedMotion();
      if (!session) {
        clear();
        lastSession = null;
        lastFxId = 0;
        return getActionPace([], { actorSide, animMode, reducedMotion: reduced });
      }
      const q = Array.isArray(session.fxQueue) ? session.fxQueue : [];
      if (session !== lastSession) {
        lastSession = session;
        lastFxId = q.length ? Number(q[q.length - 1].id || 0) : 0;
        return getActionPace([], { actorSide, animMode, reducedMotion: reduced });
      }
      const unseen = q.filter((ev) => ev && Number(ev.id || 0) > lastFxId);
      if (q.length) {
        const maxId = Number(q[q.length - 1].id || 0);
        if (maxId > lastFxId) lastFxId = maxId;
        else if (maxId < lastFxId) lastFxId = maxId;
      }

      const pace = getActionPace(unseen, { actorSide, animMode, reducedMotion: reduced });
      if (normalizePlayAnimMode(animMode) === 'fast' || reduced || !unseen.length) {
        return pace;
      }

      const featured = pickFeaturedEvent(unseen);
      if (!featured) return pace;
      const card = featured.cardId && cardById?.get ? cardById.get(featured.cardId) : null;
      if (featured.kind === 'supporter') {
        showSupporterCutin(featured, card, 1040);
      } else {
        showActionToast(featured, card, featured.kind === 'trainer' && featured.subType === 'stadium' ? 880 : 720);
      }
      return pace;
    }
  };
}
