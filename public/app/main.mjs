import {
  ATTACK_DAMAGE_SPECIAL_GROUPS,
  DEEP_EXPLORE_GAMES,
  DEEP_GAMES_PER_OPPONENT,
  EXPLORE_TOTAL_GAMES,
  GAMES_PER_OPPONENT,
  isAndroidOrMobileEnv,
  matchDeckStrategies,
  normalizeFeaturedPokemon,
  replaceDeckCardOnce,
  resolveModelSimProfile,
  titleCase,
  TOTAL_BATCH_GAMES,
  validateDeck
} from './core.mjs';
import {
  bindCardImageFallback,
  bindFoilEffects,
  esc,
  getCobblemonModelSpec,
  getPokemonSpriteSlug,
  loadCardAtlas,
  renderEnergyToken,
  resolveFeaturedPokemon,
  sortDeckEntriesPtcgpDefault
} from './cardface.mjs';
import {
  observeCatalogLookahead,
  observeDecodedImages,
  preloadMatchAssets,
  preloadTopMetaAssets,
  registerServiceWorker
} from './asset-preload.mjs';
import {
  saveCloudOverride,
  signInAccount,
  signOutAccount,
  signUpAccount,
  startGoogleSignIn
} from './cloud.mjs';
import {
  deleteDeck,
  ensureFullMeta,
  ensurePairwiseStrategies,
  ensureQrEntityMap,
  ensureStrategyLexicon,
  exportFullBackupJson,
  freshnessStatus,
  importBackupJson,
  initCloudSessionAndSync,
  loadInitialData,
  saveDeck,
  saveDraft,
  saveRunRecord,
  setCloudSyncListener,
  setFeaturedDeck,
  setOwnedBatch,
  setOwnedCount,
  setShowMissingBadges,
  state,
  syncWithCloud
} from './data.mjs';
import { icon } from './icons.mjs';
import { get, put } from './storage.mjs';
import {
  buildFullGameFlowModal,
  buildStrategyLexiconModal,
  drawPlayOpponent,
  preparePlayStrategies,
  RANDOM_TOP_TEN,
  validPlayStrategy,
  ensureCardCoverage,
  executeBattleBatch,
  executeCustomDeckGtgDuel,
  executeDeckCardOptimize,
  executeFixturePreviewBatch,
  executeSingleOpponentDeep,
  fnv1a32,
  probeEngine,
  renderBattleReport,
  renderCustomDuelReport,
  renderDeckOptimizerModal,
  renderSingleOpponentDeepModal,
  renderSingleOpponentDeepProgress,
  resolveOpponentLineup
} from './battle.mjs';
import {
  applyPlayAction,
  applyPlayerChoice,
  applyPlayerEnergyPick,
  applyPlayerHandPick,
  applyPlayerSlotPick,
  autoSetupPlayer,
  computePlayDropZones,
  confirmPlayerSetup,
  createPlaySession,
  ENERGY_KEYS,
  ENERGY_ZH,
  finishPlayerHandPick,
  finishPlayerSlotPick,
  getLegalActions,
  getRecommendedAction,
  playerSetupPlaceAtSlot,
  playerSetupReturnToHand,
  playerSetupSetActive,
  playerSetupToggleBench,
  resolveGustChoice,
  resolvePromoteChoice,
  stepAiTurn
} from './play-engine.mjs';
import { attackImpactDelay, syncArena3D } from './arena3d.mjs';
import {
  MOVE_SPEED_FACTOR,
  PLAY_ANIM_SCALE,
  PLAY_ANIM_STORAGE_KEY,
  createPlayCutinController,
  getCoinBannerDurationMs,
  getMoveDurationMs,
  normalizePlayAnimMode,
  prefersReducedMotion
} from './play-cutin.mjs';
import { Battlefield3DModels, Showcase3DModel } from './pokemon3d.mjs';
import * as sfx from './sfx.mjs';
import {
  buildAccountModal,
  buildCardDetailModal,
  buildCatalogAuditModal,
  buildCollectionToolsModal,
  buildDeckShowcaseModal,
  buildMetaDetailModal,
  buildPlayDiscardModal,
  buildQrExportModal,
  buildQrImportModal,
  buildVariantPickerModal,
  filterCatalogCards,
  renderBattle,
  renderCatalog,
  renderCatalogGridHtml,
  renderDamageFilterPopoverBody,
  renderDamageFilterTriggerLabel,
  renderDecks,
  renderDraftPanel,
  renderHome,
  renderHpFilterPopoverBody,
  renderHpFilterTriggerLabel,
  renderMeta,
  renderPlayArenaSection,
  renderPlayInspectorBody,
  renderPlayTrainProgress,
  renderPokeTagPopoverBody,
  renderPokeTagTriggerLabel,
  renderRetreatFilterPopoverBody,
  renderRetreatFilterTriggerLabel,
  renderSources,
  resolvePlayPlan,
  uiState
} from './views.mjs';

function syncAllPickerPopovers(options = {}) {
  const f = uiState.catalog;
  const trigger = document.getElementById('poke-tag-trigger');
  const label = document.getElementById('poke-tag-trigger-text');
  const pop = document.getElementById('poke-tag-popover');
  const active = Boolean(f.pokeInclude.length || f.pokeExclude.length);
  if (label) label.textContent = renderPokeTagTriggerLabel(f);
  if (trigger) {
    trigger.setAttribute('aria-expanded', f.pokeTagOpen ? 'true' : 'false');
    trigger.classList.toggle('has-active', active);
    trigger.classList.toggle('select-followup', f.kind === 'pokemon' || active);
  }
  if (pop) {
    pop.hidden = !f.pokeTagOpen;
    if (f.pokeTagOpen) pop.innerHTML = renderPokeTagPopoverBody(f);
  }

  const hasHp = (f.hpMin !== '' && f.hpMin != null) || (f.hpMax !== '' && f.hpMax != null);
  const hpBtn = document.getElementById('filter-hp');
  const hpLbl = document.getElementById('filter-hp-label');
  const hpPop = document.getElementById('filter-hp-popover');
  if (hpLbl) hpLbl.textContent = renderHpFilterTriggerLabel(f);
  if (hpBtn) {
    hpBtn.classList.toggle('has-active', hasHp);
    hpBtn.classList.toggle('select-followup', f.kind === 'pokemon' || hasHp);
  }
  if (hpPop && uiState.openSelect === 'filter-hp' && !options.keepInputs) {
    hpPop.innerHTML = renderHpFilterPopoverBody(f);
  }

  const hasDmg = (f.dmgMin !== '' && f.dmgMin != null) || (f.dmgMax !== '' && f.dmgMax != null) || (f.dmgCats?.length || 0) > 0;
  const dmgBtn = document.getElementById('filter-damage');
  const dmgLbl = document.getElementById('filter-damage-label');
  const dmgPop = document.getElementById('filter-damage-popover');
  if (dmgLbl) dmgLbl.textContent = renderDamageFilterTriggerLabel(f);
  if (dmgBtn) {
    dmgBtn.classList.toggle('has-active', hasDmg);
    dmgBtn.classList.toggle('select-followup', f.kind === 'pokemon' || hasDmg);
  }
  if (dmgPop && uiState.openSelect === 'filter-damage' && !options.keepInputs) {
    dmgPop.innerHTML = renderDamageFilterPopoverBody(f);
  }

  const hasRet = (f.retreatMin !== '' && f.retreatMin != null) || (f.retreatMax !== '' && f.retreatMax != null);
  const retBtn = document.getElementById('filter-retreat');
  const retLbl = document.getElementById('filter-retreat-label');
  const retPop = document.getElementById('filter-retreat-popover');
  if (retLbl) retLbl.textContent = renderRetreatFilterTriggerLabel(f);
  if (retBtn) {
    retBtn.classList.toggle('has-active', hasRet);
    retBtn.classList.toggle('select-followup', f.kind === 'pokemon' || hasRet);
  }
  if (retPop && uiState.openSelect === 'filter-retreat') {
    retPop.innerHTML = renderRetreatFilterPopoverBody(f);
  }

  for (const wrap of document.querySelectorAll('.swiss-select-wrap[data-select-wrap]')) {
    const sid = wrap.dataset.selectWrap;
    const open = uiState.openSelect === sid;
    const btn = wrap.querySelector('.swiss-select-btn');
    const panel = wrap.querySelector('.swiss-select-popover');
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (panel) panel.hidden = !open;
  }
}

function refreshCatalogAfterRangeFilter(options = {}) {
  uiState.catalog.page = 1;
  syncAllPickerPopovers(options);
  const resEl = document.getElementById('catalog-results');
  if (resEl) { resEl.innerHTML = renderCatalogGridHtml(); syncCatalogLookahead(); }
}

function applySwissSelectValue(selectId, value) {
  if (selectId === 'filter-set') {
    uiState.catalog.set = value;
    uiState.catalog.page = 1;
  } else if (selectId === 'filter-kind') {
    uiState.catalog.kind = value;
    if (value === 'trainer') {
      uiState.catalog.stage = '';
      uiState.catalog.pokeInclude = [];
      uiState.catalog.pokeExclude = [];
      uiState.catalog.pokeTagOpen = false;
      uiState.catalog.hpMin = '';
      uiState.catalog.hpMax = '';
      uiState.catalog.dmgMin = '';
      uiState.catalog.dmgMax = '';
      uiState.catalog.dmgCats = [];
      uiState.catalog.retreatMin = '';
      uiState.catalog.retreatMax = '';
      if (uiState.catalog.type && uiState.catalog.type !== 'trainer') uiState.catalog.type = '';
    } else if (value === 'pokemon') {
      if (uiState.catalog.type === 'trainer') uiState.catalog.type = '';
      uiState.catalog.subtype = '';
    } else if (uiState.catalog.type !== 'trainer') {
      uiState.catalog.subtype = '';
    }
    uiState.catalog.page = 1;
  } else if (selectId === 'filter-subtype') {
    uiState.catalog.subtype = value;
    uiState.catalog.page = 1;
  } else if (selectId === 'filter-stage') {
    uiState.catalog.stage = value;
    uiState.catalog.page = 1;
  } else if (selectId === 'filter-rarity') {
    uiState.catalog.rarity = value;
    uiState.catalog.page = 1;
  } else if (selectId === 'filter-owned') {
    uiState.catalog.owned = value;
    uiState.catalog.page = 1;
  } else if (selectId === 'battle-deck-select') {
    uiState.battle.deckId = value;
    uiState.battle.activeRunId = null;
  } else if (selectId === 'battle-model-select') {
    uiState.battle.modelId = value;
    uiState.battle.activeRunId = null;
  } else if (selectId === 'battle-duel-model') {
    uiState.battle.duelModelId = value;
  } else if (selectId === 'battle-duel-deck-a') {
    uiState.battle.duelDeckAId = value;
  } else if (selectId === 'battle-duel-deck-b') {
    uiState.battle.duelDeckBId = value;
  } else if (selectId === 'play-player-deck') {
    uiState.battle.playPlayerDeckId = value;
    try {
      const plan = resolvePlayPlan();
      if (plan?.playerDeck || plan?.aiDeck) {
        preloadMatchAssets({ playerDeck: plan.playerDeck, aiDeck: plan.aiDeck, cardsById: state.cardsById, spriteMap: state.spriteMap, cobblemonMap: state.cobblemonMap, supporterMap: state.supporterMap });
      }
    } catch {}
  } else if (selectId === 'play-ai-deck') {
    uiState.battle.playAiDeckKey = value;
    try {
      const plan = resolvePlayPlan();
      if (plan?.playerDeck || plan?.aiDeck) {
        preloadMatchAssets({ playerDeck: plan.playerDeck, aiDeck: plan.aiDeck, cardsById: state.cardsById, spriteMap: state.spriteMap, cobblemonMap: state.cobblemonMap, supporterMap: state.supporterMap });
      }
    } catch {}
  }
  uiState.openSelect = null;
  renderRoute();
}

function getSelectedBattleModel() {
  const defaultId = isAndroidOrMobileEnv()
    ? (state.modelManifest?.mobileDefaultModelId || 'lite-1m5q')
    : (state.modelManifest?.defaultModelId || 'v3');
  const id = uiState.battle.modelId || defaultId;
  const model = state.modelsById.get(id) || state.modelInfo;
  const simProfile = resolveModelSimProfile(model || { id });
  return {
    id,
    version: model?.version || (id === 'lite-1m5q' ? 'lite-1m5q' : 'selfplay-cem-v3'),
    label: model?.metaEntry?.label || simProfile.label,
    weights: model?.weights || Array(22).fill(0),
    simProfile
  };
}

function getWeightsForVersion(version) {
  for (const m of state.modelsById.values()) {
    if (m?.version === version && Array.isArray(m.weights)) return m.weights;
  }
  return getSelectedBattleModel().weights;
}

function toggleFeaturedSlugOnDeck(deck, slug) {
  const cur = resolveFeaturedPokemon(deck, state.cardsById, state.spriteMap).map((x) => x.slug);
  if (cur.includes(slug)) {
    if (cur.length <= 1) {
      showNotice('至少保留 1 隻代表寶可夢（點擊恢復自動可重設）');
      return false;
    }
    deck.featuredPokemon = normalizeFeaturedPokemon(cur.filter((s) => s !== slug));
    return true;
  }
  if (cur.length >= 3) {
    showNotice('最多只能選定 3 隻代表寶可夢，請先取消 1 隻');
    return false;
  }
  deck.featuredPokemon = normalizeFeaturedPokemon([...cur, slug]);
  return true;
}

const mainEl = document.getElementById('main');
const noticeEl = document.getElementById('notice');
const dialogEl = document.getElementById('dialog');
const dialogTitleEl = document.getElementById('dialog-title');
const dialogBodyEl = document.getElementById('dialog-body');
const draftDrawerEl = document.getElementById('draft-drawer');
const drawerFabEl = document.getElementById('drawer-fab');
const drawerFabCountEl = document.getElementById('drawer-fab-count');
const importInputEl = document.getElementById('import-file');
const qrImageInputEl = document.getElementById('qr-image-file');

// === 遊戲內卡組二維碼：相機掃描、截圖識別與雙向匯出 ===
let qrCameraStream = null;
let qrScanTimer = null;
let qrScanBusy = false;
let qrModulePromise = null;
let lastQrExport = null;

function loadQrModule() {
  if (!qrModulePromise) qrModulePromise = import('./deck-qr.mjs');
  return qrModulePromise;
}

function stopQrCamera() {
  if (qrScanTimer) {
    clearTimeout(qrScanTimer);
    qrScanTimer = null;
  }
  qrScanBusy = false;
  if (qrCameraStream) {
    for (const track of qrCameraStream.getTracks()) {
      try { track.stop(); } catch {}
    }
    qrCameraStream = null;
  }
  const vid = document.getElementById('qr-video');
  if (vid) vid.srcObject = null;
  uiState.qrImport.scanning = false;
}

function refreshQrImportModal() {
  if (!dialogEl.open || !uiState.qrImport.open) return;
  dialogBodyEl.innerHTML = buildQrImportModal();
  bindFoilEffects(dialogBodyEl);
}

async function applyDecodedQrPayload(rawPayload) {
  const [qrMod, entityMap] = await Promise.all([loadQrModule(), ensureQrEntityMap()]);
  if (!entityMap) throw Error('無法載入卡牌代碼對照表，請重新整理後再試');
  const decoded = qrMod.decodeDeckQrPayload(rawPayload);
  const resolved = qrMod.resolveDecodedPayloadToDeck(decoded, entityMap, state.cardsById, state.collection);
  if (!resolved.cards.length) throw Error('無法識別此卡組碼中的卡牌');
  stopQrCamera();
  uiState.qrImport.error = '';
  uiState.qrImport.statusText = '';
  uiState.qrImport.decoding = false;
  uiState.qrImport.result = resolved;
  try { navigator.vibrate?.(60); } catch {}
  refreshQrImportModal();
  showNotice(`已識別遊戲牌組「${resolved.name}」（${resolved.totalCards} 張）`);
}

async function decodeQrImageFileAndPreview(file) {
  if (!file) return;
  stopQrCamera();
  uiState.qrImport.error = '';
  uiState.qrImport.decoding = true;
  uiState.qrImport.statusText = '正在解析圖片中的卡組二維碼…';
  refreshQrImportModal();
  try {
    const [qrMod] = await Promise.all([loadQrModule(), ensureQrEntityMap()]);
    const res = await qrMod.decodeQrFromImageFile(file);
    if (!res?.payload) {
      throw Error('圖片中未識別到有效的遊戲卡組二維碼，請確認截圖清晰完整（或試著放大二維碼區域再試）');
    }
    await applyDecodedQrPayload(res.payload);
  } catch (err) {
    uiState.qrImport.decoding = false;
    uiState.qrImport.statusText = '';
    uiState.qrImport.error = err?.message || '無法識別圖片中的卡組碼';
    refreshQrImportModal();
  }
}

async function startQrCameraScan() {
  stopQrCamera();
  uiState.qrImport.error = '';
  uiState.qrImport.result = null;
  if (!navigator.mediaDevices?.getUserMedia) {
    uiState.qrImport.error = '目前環境不支援開啟相機，請點擊「選擇遊戲截圖」匯入相簿截圖。';
    refreshQrImportModal();
    return;
  }
  uiState.qrImport.statusText = '正在請求相機權限…';
  refreshQrImportModal();
  try {
    const [qrMod] = await Promise.all([loadQrModule(), ensureQrEntityMap()]);
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    });
    if (!dialogEl.open || !uiState.qrImport.open) {
      for (const t of stream.getTracks()) try { t.stop(); } catch {}
      return;
    }
    qrCameraStream = stream;
    uiState.qrImport.scanning = true;
    uiState.qrImport.statusText = '相機已開啟，請對準遊戲內的牌組二維碼';
    refreshQrImportModal();

    const vid = document.getElementById('qr-video');
    if (!vid) { stopQrCamera(); return; }
    vid.srcObject = stream;
    await vid.play().catch(() => {});

    const scanCanvas = document.createElement('canvas');
    const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });
    let nativeDetector = null;
    if (typeof window.BarcodeDetector === 'function') {
      try { nativeDetector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch {}
    }

    const tick = async () => {
      if (!qrCameraStream || !uiState.qrImport.scanning || !uiState.qrImport.open) return;
      if (!qrScanBusy && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
        qrScanBusy = true;
        try {
          const maxW = 960;
          const scale = vid.videoWidth > maxW ? maxW / vid.videoWidth : 1;
          const cw = Math.round(vid.videoWidth * scale);
          const ch = Math.round(vid.videoHeight * scale);
          if (scanCanvas.width !== cw || scanCanvas.height !== ch) {
            scanCanvas.width = cw;
            scanCanvas.height = ch;
          }
          scanCtx.drawImage(vid, 0, 0, cw, ch);

          let rawPayload = '';
          if (nativeDetector) {
            try {
              const found = await nativeDetector.detect(scanCanvas);
              if (found?.[0]?.rawValue) rawPayload = found[0].rawValue;
            } catch {}
          }
          if (!rawPayload) {
            const imgData = scanCtx.getImageData(0, 0, cw, ch);
            const dec = qrMod.decodeQrFromImageData(imgData, { fastCamera: true });
            if (dec?.payload) rawPayload = dec.payload;
          }
          if (rawPayload) {
            try {
              qrMod.decodeDeckQrPayload(rawPayload);
              await applyDecodedQrPayload(rawPayload);
              return;
            } catch {
              // 掃到非遊戲牌組二維碼，持續等待正確圖碼
            }
          }
        } finally {
          qrScanBusy = false;
        }
      }
      qrScanTimer = setTimeout(tick, 280);
    };
    qrScanTimer = setTimeout(tick, 320);
  } catch (err) {
    stopQrCamera();
    const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
    uiState.qrImport.statusText = '';
    uiState.qrImport.error = denied
      ? '尚未授權相機權限，請在系統設定允許相機，或直接點「選擇遊戲截圖」匯入。'
      : `無法開啟相機（${err?.message || '未偵測到可用鏡頭'}），請改用「選擇遊戲截圖」。`;
    refreshQrImportModal();
  }
}

let noticeTimer = null;
function showNotice(msg) {
  noticeEl.textContent = msg;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { noticeEl.textContent = ''; }, 3200);
}

let activeModalCardId = null;
let battlefield3dModels = null;
let battlefield3dCanvas = null;
let battlefieldVfx3d = null;
let battlefieldVfx3dLoading = false;
let battlefieldVfx3dGen = 0;
let lastBattlefield3dSession = null;
let lastBattlefield3dFxId = 0;
let catalogLookaheadStop = null;
let lastAnimSession = null;
let lastAnimTurnKey = '';
let lastAnimStadiumKey = '';
let lastAnimPoints = [0, 0];
let lastAnimEnded = false;
let lastKoPtBySide = [null, null];
let activeSlamSlots = [];
let activePrizePops = [];
let turnWipeTimer = null;
let resultModalTimer = null;
let lastPaceMeta = null;
let aiPassiveStreak = 0;
let playPointerOverCard = false;
let battleGen = 0;
let playCommitGateTimer = null;
let playCommitGateActive = false;
let playStatsByKey = new Map();
let playLastFinisher = null;
let cryIndexMap = null;
let cryIndexLoading = false;
let warmed3DShaders = false;
let lastInspHeroSrc = '';
let lastInspHeroGen = 0;

function safeSfx(fn, ...args) {
  try {
    const f = sfx?.[fn];
    if (typeof f === 'function') f(...args);
  } catch {}
}

function loadCryIndex() {
  if (cryIndexMap || cryIndexLoading || typeof fetch !== 'function') return;
  cryIndexLoading = true;
  fetch('assets/cries/index.json')
    .then((res) => (res.ok ? res.json() : {}))
    .then((json) => { cryIndexMap = (json && typeof json === 'object') ? json : {}; })
    .catch(() => { cryIndexMap = {}; })
    .finally(() => { cryIndexLoading = false; });
}

function resolveCryDex(cardOrName) {
  if (!cardOrName) return 0;
  if (typeof cardOrName === 'number' && Number.isFinite(cardOrName) && cardOrName > 0) return Math.round(cardOrName);
  const slug = getPokemonSpriteSlug(cardOrName, state.spriteMap);
  if (!slug) return 0;
  const dex = cryIndexMap?.[slug];
  return Number.isFinite(Number(dex)) && Number(dex) > 0 ? Number(dex) : 0;
}

function clearCommitGate() {
  if (playCommitGateTimer) {
    clearTimeout(playCommitGateTimer);
    playCommitGateTimer = null;
  }
  playCommitGateActive = false;
}

function computeLowHpAuras(session) {
  const out = [];
  if (!session?.board || !battlefield3dModels) return out;
  for (const side of [0, 1]) {
    const row = session.board[side];
    if (!Array.isArray(row)) continue;
    for (let slot = 0; slot < Math.min(4, row.length); slot++) {
      const sl = row[slot];
      if (!sl?.occ || !sl.maxHp || sl.hp <= 0) continue;
      const ratio = sl.hp / Math.max(1, sl.maxHp);
      if (ratio > 0.25) continue;
      const role = slot > 0 ? `bench-${slot - 1}` : 'active';
      const wi = battlefield3dModels.getSlotWorldInfo?.(side === 1 ? 'ai' : 'player', role);
      if (!wi?.valid) continue;
      out.push({ x: wi.screenX, y: wi.feetY ?? wi.screenY, r: Math.max(24, (wi.bodyWidthPx || 72) * 0.56), ratio });
    }
  }
  return out;
}

function computeToolGlints(session) {
  const out = [];
  if (!session?.board || !battlefield3dModels) return out;
  for (const side of [0, 1]) {
    const row = session.board[side];
    if (!Array.isArray(row)) continue;
    for (let slot = 0; slot < Math.min(4, row.length); slot++) {
      const sl = row[slot];
      if (!sl?.occ || sl.hp <= 0) continue;
      const tName = sl.toolName1 || sl.toolName2 || '';
      if (!tName && !sl.tool && !sl.tool2) continue;
      const role = slot > 0 ? `bench-${slot - 1}` : 'active';
      const wi = battlefield3dModels.getSlotWorldInfo?.(side === 1 ? 'ai' : 'player', role);
      if (!wi?.valid) continue;
      out.push({
        x: wi.screenX,
        y: wi.screenY,
        r: Math.max(18, (wi.bodyWidthPx || 68) * 0.42),
        kind: tName.includes('記憶燈泡') ? 'memory' : 'tool'
      });
    }
  }
  return out;
}

function recordMatchMvpEvents(session, prevFxId) {
  if (!session || !Array.isArray(session.fxQueue)) return;
  for (const ev of session.fxQueue) {
    if (!ev || ev.id <= prevFxId) continue;
    if (ev.kind === 'attack' || (ev.kind === 'ability' && Number(ev.damage) > 0)) {
      const side = Number(ev.attackerSide ?? ev.side ?? 0);
      const name = String(ev.attackerName || ev.monName || '');
      if (!name) continue;
      const key = `${side}:${name}`;
      const rec = playStatsByKey.get(key) || { side, name, dmg: 0, kos: 0 };
      const dmg = Math.max(0, Math.round(Number(ev.damage) || 0));
      rec.dmg += dmg;
      if (ev.isKo) {
        rec.kos += 1;
        playLastFinisher = { side, name, dmg };
      }
      playStatsByKey.set(key, rec);
    }
  }
}

function computeMvpBadgeText(session) {
  const winner = session?.winner;
  const preferredSide = (winner === 0 || winner === 1) ? winner : null;
  let best = null;
  for (const rec of playStatsByKey.values()) {
    if (preferredSide !== null && rec.side !== preferredSide) continue;
    if (!best || rec.kos > best.kos || (rec.kos === best.kos && rec.dmg > best.dmg)) {
      best = rec;
    }
  }
  if (best && best.dmg > 0) {
    return `MVP：${best.name} · ${best.dmg} 傷${best.kos > 0 ? ` · ${best.kos} 擊倒` : ''}`;
  }
  if (playLastFinisher?.name) {
    return `決勝：${playLastFinisher.name}`;
  }
  return '';
}

function doubleBufferInspectorHero(rootEl) {
  const img = rootEl?.querySelector?.('.play-insp-img');
  if (!img) return;
  const nextSrc = img.getAttribute('src') || '';
  if (!nextSrc) return;
  if (!lastInspHeroSrc || lastInspHeroSrc === nextSrc || (img.complete && img.naturalWidth > 0)) {
    lastInspHeroSrc = nextSrc;
    return;
  }
  const gen = ++lastInspHeroGen;
  const priorSrc = lastInspHeroSrc;
  const thumb = img.parentElement;
  if (!thumb) return;
  let phantom = thumb.querySelector('.play-insp-img-prior');
  if (!phantom) {
    phantom = document.createElement('img');
    phantom.className = 'play-insp-img play-insp-img-prior';
    phantom.alt = '';
    phantom.setAttribute('aria-hidden', 'true');
    phantom.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;';
    if (getComputedStyle(thumb).position === 'static') thumb.style.position = 'relative';
    thumb.insertBefore(phantom, img);
  }
  phantom.src = priorSrc;
  img.style.opacity = '0';
  const swapIn = () => {
    if (gen !== lastInspHeroGen) return;
    lastInspHeroSrc = nextSrc;
    img.style.opacity = '';
    phantom?.remove();
  };
  if (typeof img.decode === 'function') {
    img.decode().then(swapIn).catch(swapIn);
  } else {
    img.addEventListener('load', swapIn, { once: true });
    img.addEventListener('error', swapIn, { once: true });
  }
}

function clearTransitionTimers() {
  clearCommitGate();
  if (turnWipeTimer) {
    clearTimeout(turnWipeTimer);
    turnWipeTimer = null;
  }
  if (resultModalTimer) {
    clearTimeout(resultModalTimer);
    resultModalTimer = null;
  }
}

const VENUE_WAVE_PALETTES = {
  swiss: ['#d62828', '#fde047'],
  park: ['#16a34a', '#fde047'],
  rock: ['#ff2e63', '#00e5ff'],
  lab: ['#38bdf8', '#fbbf24'],
  temple: ['#d97706', '#fef08a'],
  shore: ['#0284c7', '#bae6fd'],
  plains: ['#65a30d', '#fef08a'],
  station: ['#4f46e5', '#38bdf8']
};

function syncCatalogLookahead() {
  if (catalogLookaheadStop) {
    try { catalogLookaheadStop(); } catch {}
    catalogLookaheadStop = null;
  }
  if (currentRoute() !== 'catalog') return;
  const gridEl = mainEl.querySelector('.card-grid');
  if (!gridEl) return;
  try {
    catalogLookaheadStop = observeCatalogLookahead(gridEl, filterCatalogCards());
  } catch {
    catalogLookaheadStop = null;
  }
}

function resolveHudPrizeCenter(shell, side) {
  const s = Number(side) === 1 ? 1 : 0;
  const el = shell?.querySelector?.(`.ptcgp-prizes.${s === 0 ? 'is-me' : 'is-ai'}`);
  if (el) {
    const r = el.getBoundingClientRect();
    if (r.width > 4 && r.height > 4) {
      return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
    }
  }
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;
  return s === 0 ? { x: vw * 0.22, y: vh * 0.80 } : { x: vw * 0.78, y: vh * 0.14 };
}

function applyTransientPlayClasses(shell, nowMs) {
  if (!shell || typeof shell.querySelector !== 'function') return;
  activeSlamSlots = activeSlamSlots.filter((item) => nowMs < item.untilMs);
  for (const item of activeSlamSlots) {
    const el = shell.querySelector(`.ptcgp-socket[data-side="${item.side}"][data-slot="${item.slot}"]`);
    if (el && !el.classList.contains('is-card-slam')) el.classList.add('is-card-slam');
  }
  activePrizePops = activePrizePops.filter((item) => nowMs < item.untilMs);
  for (const item of activePrizePops) {
    const cls = item.side === 0 ? 'is-me' : 'is-ai';
    const pip = shell.querySelector(`.ptcgp-prizes.${cls} .ptcgp-pip:nth-child(${item.idx + 1})`);
    if (pip && !pip.classList.contains('is-prize-pop')) pip.classList.add('is-prize-pop');
  }
}
let showcase3dModel = null;
let hud3dObservedShell = null;
let hud3dResizeObs = null;
let hud3dWinResize = null;
let hud3dBindings = null;

function cleanup3DUiLayers() {
  if (hud3dResizeObs) {
    try { hud3dResizeObs.disconnect(); } catch {}
    hud3dResizeObs = null;
  }
  if (hud3dWinResize) {
    window.removeEventListener('resize', hud3dWinResize);
    hud3dWinResize = null;
  }
  hud3dObservedShell = null;
  hud3dBindings = null;
}

function reposition3DUiLayers() {
  const b = hud3dBindings;
  if (!b || !b.shell || !b.shell.isConnected) return;
  for (const item of b.slotHuds) {
    if (!item.sourceSocket.isConnected || !item.hudEl.isConnected) continue;
    const r = item.sourceSocket.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    item.hudEl.style.left = `${r.left}px`;
    item.hudEl.style.top = `${r.top}px`;
    item.hudEl.style.width = `${r.width}px`;
    item.hudEl.style.height = `${r.height}px`;
  }
  if (b.horizonBox && b.horizonBox.sourceHorizon.isConnected && b.horizonBox.hudEl.isConnected) {
    const hr = b.horizonBox.sourceHorizon.getBoundingClientRect();
    if (hr.width > 10 && hr.height > 4) {
      b.horizonBox.hudEl.style.left = `${hr.left}px`;
      b.horizonBox.hudEl.style.top = `${hr.top}px`;
      b.horizonBox.hudEl.style.width = `${hr.width}px`;
      b.horizonBox.hudEl.style.height = `${Math.max(hr.height, 34)}px`;
    }
  }
  const mat = b.shell.querySelector('.ptcgp-mat');
  const matR = mat ? mat.getBoundingClientRect() : null;
  const logPanel = b.shell.querySelector('.play-log-panel');
  const logR = logPanel ? logPanel.getBoundingClientRect() : null;
  const railHud = logPanel ? logPanel.querySelector('.play-rail-hud') : null;
  const railHudR = railHud ? railHud.getBoundingClientRect() : null;
  const menuBtn = b.shell.querySelector('.ptcgp-menu-btn');
  const btnR = menuBtn ? menuBtn.getBoundingClientRect() : null;
  const isWide = window.innerWidth >= 900;
  const hasRightPanel = isWide && Boolean(logR && logR.width > 120);
  const bannerEl = b.overlays.find((o) => o.kind === 'banner' && o.el.isConnected)?.el || null;
  const rightTopStart = hasRightPanel
    ? ((railHudR && railHudR.bottom > 4) ? railHudR.bottom + 8 : logR.top + 8)
    : 0;
  for (const ov of b.overlays) {
    if (!ov.el.isConnected) continue;
    if (ov.kind === 'banner') {
      if (hasRightPanel) {
        const pw = Math.max(180, logR.width - 16);
        ov.el.style.left = `${logR.left + 8}px`;
        ov.el.style.right = 'auto';
        ov.el.style.top = `${rightTopStart}px`;
        ov.el.style.bottom = 'auto';
        ov.el.style.width = `${pw}px`;
        ov.el.style.maxWidth = `${pw}px`;
      } else if (matR && matR.width > 40) {
        ov.el.style.left = '4px';
        ov.el.style.right = '4px';
        ov.el.style.top = `${Math.max(2, matR.top + 2)}px`;
        ov.el.style.bottom = 'auto';
        ov.el.style.width = 'auto';
        ov.el.style.maxWidth = `${Math.max(220, window.innerWidth - 8)}px`;
      }
    } else if (ov.kind === 'coin') {
      if (hasRightPanel) {
        const pw = Math.max(180, logR.width - 16);
        const banH = bannerEl ? bannerEl.getBoundingClientRect().height : 0;
        const coinTop = banH > 4 ? rightTopStart + banH + 8 : rightTopStart;
        ov.el.style.left = `${logR.left + 8}px`;
        ov.el.style.right = 'auto';
        ov.el.style.top = `${coinTop}px`;
        ov.el.style.bottom = 'auto';
        ov.el.style.width = `${pw}px`;
        ov.el.style.maxWidth = `${pw}px`;
      } else if (matR && matR.width > 40) {
        const banBottom = bannerEl ? bannerEl.getBoundingClientRect().bottom : 0;
        const coinTop = Math.max(40, matR.top + 38, banBottom > 4 ? banBottom + 6 : 0);
        ov.el.style.left = 'auto';
        ov.el.style.right = '6px';
        ov.el.style.top = `${coinTop}px`;
        ov.el.style.bottom = 'auto';
        ov.el.style.width = 'max-content';
        ov.el.style.maxWidth = `${Math.min(220, Math.max(168, window.innerWidth - 16))}px`;
      }
    } else if (ov.kind === 'menu') {
      const anchorLeft = btnR && btnR.width > 4 ? btnR.left : (matR ? matR.left + 10 : 12);
      const anchorBottom = btnR && btnR.height > 4
        ? Math.max(12, window.innerHeight - btnR.top + 8)
        : 76;
      ov.el.style.left = `${Math.max(8, Math.min(anchorLeft, window.innerWidth - 200))}px`;
      ov.el.style.bottom = `${anchorBottom}px`;
      ov.el.style.top = 'auto';
    }
  }
}

function sync3DUiLayers(shell) {
  const hudLayer = shell?.querySelector('#ptcgp-3d-hud-layer');
  const overlayLayer = shell?.querySelector('#ptcgp-3d-overlay-layer');
  if (!shell || !hudLayer || !overlayLayer) {
    cleanup3DUiLayers();
    return;
  }

  hudLayer.textContent = '';
  overlayLayer.textContent = '';

  const slotHuds = [];
  const sockets = shell.querySelectorAll('.ptcgp-socket[data-side][data-slot]');
  for (const sock of sockets) {
    if (!sock.classList.contains('play-slot')) continue;
    const hudParts = sock.querySelectorAll('.ptcgp-hp-badge, .ptcgp-ability-pill, .ptcgp-slot-tags, .play-slot-energies, .ptcgp-model-name');
    if (!hudParts.length) continue;
    const hudEl = document.createElement('div');
    hudEl.className = [
      'ptcgp-3d-slot-hud',
      sock.classList.contains('is-active-slot') ? 'is-active-slot' : 'is-bench-slot',
      sock.classList.contains('is-player-side') ? 'is-player-side' : 'is-ai-side'
    ].join(' ');
    for (const part of hudParts) hudEl.appendChild(part);
    hudLayer.appendChild(hudEl);
    slotHuds.push({ sourceSocket: sock, hudEl });
  }

  let horizonBox = null;
  const horizon = shell.querySelector('.ptcgp-horizon');
  if (horizon) {
    const hr = horizon.getBoundingClientRect();
    if (hr.height > 4) horizon.style.minHeight = `${Math.ceil(hr.height)}px`;
    const hHud = document.createElement('div');
    hHud.className = 'ptcgp-3d-horizon-hud';
    while (horizon.firstChild) hHud.appendChild(horizon.firstChild);
    hudLayer.appendChild(hHud);
    horizonBox = { sourceHorizon: horizon, hudEl: hHud };
  }

  const overlays = [];
  const noticeBody = shell.querySelector('#play-notice-body');
  const dockInNotice = window.innerWidth >= 900 && Boolean(noticeBody);
  const dockedItems = [];
  for (const banner of shell.querySelectorAll('.ptcgp-coin-banner')) {
    if (dockInNotice) dockedItems.push(banner);
    else {
      overlayLayer.appendChild(banner);
      overlays.push({ kind: 'coin', el: banner });
    }
  }
  for (const ov of shell.querySelectorAll('.ptcgp-mat-overlay')) {
    if (dockInNotice && ov.classList.contains('is-banner')) dockedItems.unshift(ov);
    else {
      overlayLayer.appendChild(ov);
      overlays.push({ kind: ov.classList.contains('is-banner') ? 'banner' : 'full', el: ov });
    }
  }
  if (dockInNotice && dockedItems.length) {
    noticeBody.textContent = '';
    for (const el of dockedItems) noticeBody.appendChild(el);
    shell.querySelector('#play-notice-slot')?.classList.remove('is-idle');
  }
  for (const sheet of shell.querySelectorAll('.ptcgp-active-sheet')) {
    overlayLayer.appendChild(sheet);
    overlays.push({ kind: 'full', el: sheet });
  }
  for (const menuPop of shell.querySelectorAll('.ptcgp-menu-pop')) {
    overlayLayer.appendChild(menuPop);
    overlays.push({ kind: 'menu', el: menuPop });
  }

  hud3dBindings = { shell, slotHuds, horizonBox, overlays };
  reposition3DUiLayers();
  playCutin.repositionToast();
  requestAnimationFrame(() => { reposition3DUiLayers(); playCutin.repositionToast(); });

  if (hud3dObservedShell !== shell) {
    if (hud3dResizeObs) {
      try { hud3dResizeObs.disconnect(); } catch {}
      hud3dResizeObs = null;
    }
    hud3dObservedShell = shell;
    if (typeof ResizeObserver === 'function') {
      hud3dResizeObs = new ResizeObserver(() => reposition3DUiLayers());
      hud3dResizeObs.observe(shell);
      const mat = shell.querySelector('.ptcgp-mat');
      if (mat) hud3dResizeObs.observe(mat);
    }
    if (!hud3dWinResize) {
      hud3dWinResize = () => { reposition3DUiLayers(); playCutin.repositionToast(); };
      window.addEventListener('resize', hud3dWinResize, { passive: true });
    }
  }
}

function destroyBattlefield3DModels() {
  cleanup3DUiLayers();
  battlefieldVfx3dGen++;
  battlefieldVfx3dLoading = false;
  battlefieldVfx3d = null;
  if (battlefield3dModels) {
    try { battlefield3dModels.destroy?.(); } catch {}
    battlefield3dModels = null;
  }
  battlefield3dCanvas = null;
}

function ensureBattlefieldVfx3d(models) {
  if (!models || battlefieldVfx3d || battlefieldVfx3dLoading) return;
  battlefieldVfx3dLoading = true;
  const gen = battlefieldVfx3dGen;
  Promise.all([import('three'), import('./vfx3d.mjs')])
    .then(([THREE, { createVfx3d }]) => {
      if (gen !== battlefieldVfx3dGen || battlefield3dModels !== models) return;
      const vfx3d = createVfx3d(THREE);
      battlefieldVfx3d = vfx3d;
      battlefieldVfx3dLoading = false;
      vfx3d.setAmbientEnabled?.(!prefersReducedMotion() && uiState.battle.playAnimMode !== 'fast');
      models.attachVfx3d?.(vfx3d);
      models.syncPassiveAuras?.(computePassiveAuras(uiState.battle.playSession));
      const shell = document.getElementById('play-arena-shell');
      if (shell && uiState.battle.play3DMode !== false) {
        syncArena3D(shell, {
          enabled: true,
          session: uiState.battle.playSession,
          theme: shell.dataset.arenaTheme || 'swiss',
          animMode: uiState.battle.playAnimMode || 'anim',
          fxEvents: uiState.battle.playSession?.fxQueue || [],
          cardsById: state.cardsById,
          cobblemonMap: state.cobblemonMap,
          spriteMap: state.spriteMap,
          abilityVfxMap: state.abilityVfxMap || null,
          vfx3d: battlefieldVfx3d,
          getSlotElevation: (side, slot) => (
            battlefield3dModels?.getSlotElevation?.(
              Number(side) === 1 ? 'ai' : 'player',
              Number(slot) > 0 ? `bench-${Number(slot) - 1}` : 'active'
            ) || null
          ),
          getSlotWorldInfo: (side, slot) => (
            battlefield3dModels?.getSlotWorldInfo?.(
              Number(side) === 1 ? 'ai' : 'player',
              Number(slot) > 0 ? `bench-${Number(slot) - 1}` : 'active'
            ) || null
          )
        });
      }
    })
    .catch(() => {
      if (gen === battlefieldVfx3dGen) battlefieldVfx3dLoading = false;
    });
}

function computePassiveAuras(session) {
  const out = [];
  const abMap = state.abilityVfxMap;
  if (!session?.board || !abMap || typeof abMap !== 'object') return out;
  for (const side of [0, 1]) {
    const row = session.board[side];
    if (!Array.isArray(row)) continue;
    for (let slot = 0; slot < Math.min(4, row.length); slot++) {
      const sl = row[slot];
      if (!sl?.occ || sl.hp <= 0) continue;
      const cid = sl.card?.cardId || sl.card?.id || '';
      const rawCard = (cid && state.cardsById?.get ? state.cardsById.get(cid) : null) || sl.card?.card || sl.card;
      const abName = rawCard?.abilities?.[0]?.name || sl.card?.card?.abilities?.[0]?.name || '';
      if (!abName) continue;
      const spec = abMap[abName];
      if (!spec || (spec.mode !== 'passive' && spec.mode !== 'passive_damage')) continue;
      if (!spec.auraStyle || spec.auraStyle === 'none') continue;
      const slug = rawCard ? getPokemonSpriteSlug(rawCard, state.spriteMap) : '';
      const role = slot > 0 ? `bench-${slot - 1}` : 'active';
      const wInfo = battlefield3dModels?.getSlotWorldInfo?.(side === 1 ? 'ai' : 'player', role);
      const liveMeta = wInfo?.valid && (!wInfo.slug || !slug || wInfo.slug === slug)
        ? {
            bodyWidthPx: wInfo.bodyWidthPx,
            bodyHeightPx: wInfo.bodyHeightPx,
            fullWidthPx: wInfo.fullWidthPx,
            fullHeightPx: wInfo.fullHeightPx,
            headTopY: wInfo.headTopY,
            feetY: wInfo.feetY,
            radiusPx: wInfo.radiusPx,
            aspect: wInfo.aspect,
            liftPx: wInfo.liftPx,
            isFlying: wInfo.isFlying,
            effectiveHeightM: wInfo.effectiveHeightM
          }
        : {};
      out.push({
        key: `${side}:${slot}:${sl.card?.uid || cid || slug}`,
        side,
        slot,
        role,
        auraStyle: spec.auraStyle,
        palette: spec.palette,
        slug,
        ...liveMeta
      });
    }
  }
  return out;
}

function destroyShowcase3DModel() {
  if (showcase3dModel) {
    try { showcase3dModel.destroy?.(); } catch {}
    showcase3dModel = null;
  }
}

function mountShowcase3DModel(card) {
  destroyShowcase3DModel();
  if (!card || card.type !== 'pokemon') return;
  const stageEl = dialogBodyEl.querySelector('.modal-3d-stage');
  const canvasEl = stageEl?.querySelector('.modal-3d-glb-canvas');
  if (!stageEl || !canvasEl) return;
  const cobblemonSpec = getCobblemonModelSpec(card, state.cobblemonMap, state.spriteMap);
  if (!cobblemonSpec) return;
  const heightM = cobblemonSpec.heightM ?? state.cobblemonMap?.[cobblemonSpec.slug]?.[1];
  showcase3dModel = new Showcase3DModel(canvasEl, stageEl, { cobblemonSpec, heightM, autoRotate: true });
}

async function loadSupporterSilhouettes() {
  try {
    const res = await fetch('data/supporter-silhouettes.json');
    const map = res.ok ? await res.json() : {};
    state.supporterMap = map;
    playCutin.setSupporterMap(map);
  } catch {
    state.supporterMap = {};
    playCutin.setSupporterMap({});
  }
}

async function loadAbilityVfxMap() {
  try {
    const res = await fetch('data/ability-vfx.json');
    const json = res.ok ? await res.json() : {};
    const map = json && typeof json === 'object'
      ? (json.abilities && typeof json.abilities === 'object' ? json.abilities : json)
      : {};
    state.abilityVfxMap = map;
    playCutin.setAbilityVfxMap?.(map);
  } catch {
    state.abilityVfxMap = {};
    playCutin.setAbilityVfxMap?.({});
  }
  return state.abilityVfxMap;
}

async function loadCobblemonModelMap() {
  try {
    const res = await fetch('data/cobblemon-models.json');
    state.cobblemonMap = res.ok ? await res.json() : {};
  } catch {
    state.cobblemonMap = {};
  }
  if (battlefield3dModels) {
    battlefield3dModels.setCobblemonMap?.(state.cobblemonMap || {});
    const shell = document.getElementById('play-arena-shell');
    if (shell) battlefield3dModels.syncSlots(shell);
  }
  return state.cobblemonMap;
}

function openModal(title, html, opts = {}) {
  destroyShowcase3DModel();
  dialogEl.classList.toggle('is-wide', Boolean(opts.wide));
  dialogTitleEl.textContent = title;
  dialogBodyEl.innerHTML = html;
  bindFoilEffects(dialogBodyEl);
  bindCardImageFallback(dialogBodyEl);
  if (!dialogEl.open) dialogEl.showModal();
}

function currentRoute() {
  const hash = location.hash.replace(/^#/, '').trim();
  if (['home', 'catalog', 'decks', 'meta', 'battle', 'sources'].includes(hash)) return hash;
  return 'home';
}

function updateChrome(route) {
  document.querySelectorAll('#navigation a, #bottom-nav a').forEach((a) => {
    const r = (a.getAttribute('href') || '').replace(/^#/, '');
    if (r === route) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  const fr = freshnessStatus();
  const frEl = document.getElementById('freshness');
  if (frEl) {
    frEl.dataset.level = fr.level;
    frEl.title = fr.detail;
    const textEl = frEl.querySelector('.freshness-text');
    if (textEl) textEl.textContent = fr.label;
  }

  const accBtn = document.getElementById('account-btn');
  const accTxt = document.getElementById('account-btn-text');
  if (accBtn && accTxt) {
    const user = state.cloudSession?.user;
    if (user) {
      accBtn.dataset.state = state.cloudSyncState === 'error' ? 'error' : state.cloudSyncState === 'syncing' ? 'syncing' : 'online';
      const label = (user.email || user.id || '已登入').split('@')[0];
      accTxt.textContent = state.cloudSyncState === 'syncing' ? '同步中…' : label;
      accBtn.title = `${user.email || user.id} · ${state.cloudSyncMessage || '已登入'}`;
    } else {
      accBtn.dataset.state = 'off';
      accTxt.textContent = '登入 / 註冊';
      accBtn.title = '帳號登入、註冊與雲端同步';
    }
  }

  const totalDraft = (state.draft?.cards || []).reduce((s, c) => s + c.count, 0);
  if (drawerFabCountEl) drawerFabCountEl.textContent = `${totalDraft}/20`;
  if (drawerFabEl) {
    drawerFabEl.hidden = route !== 'catalog';
  }
  if (route !== 'catalog' && draftDrawerEl) {
    draftDrawerEl.hidden = true;
    drawerFabEl?.setAttribute('aria-expanded', 'false');
  }
}

function refreshDraftPanels() {
  const html = renderDraftPanel();
  const sidebar = document.getElementById('draft-sidebar');
  if (sidebar) sidebar.innerHTML = html;
  if (draftDrawerEl && !draftDrawerEl.hidden) draftDrawerEl.innerHTML = html;
  const totalDraft = (state.draft?.cards || []).reduce((s, c) => s + c.count, 0);
  if (drawerFabCountEl) drawerFabCountEl.textContent = `${totalDraft}/20`;
}

function loadArena3DPrefs() {
  try {
    const savedMode = localStorage.getItem('pocketlab.play3d.mode');
    if (savedMode === '0') uiState.battle.play3DMode = false;
    else if (savedMode === '1') uiState.battle.play3DMode = true;
    else if (uiState.battle.play3DMode == null) uiState.battle.play3DMode = true;
    const savedAnim = localStorage.getItem(PLAY_ANIM_STORAGE_KEY);
    if (savedAnim === 'fast' || savedAnim === 'anim') uiState.battle.playAnimMode = savedAnim;
    else if (!uiState.battle.playAnimMode) uiState.battle.playAnimMode = 'anim';
    uiState.battle.playSfxMuted = Boolean(sfx.isMuted?.());
  } catch { /* Keep the default view when preferences are unavailable. */ }
  loadCryIndex();
  try {
    playCutin.setOnSkipHook?.(() => safeSfx('playSkipSnap'));
  } catch {}
}

function syncDesktopNoticeSlot(shell) {
  if (!shell || window.innerWidth < 900) return;
  const noticeBody = shell.querySelector('#play-notice-body');
  if (!noticeBody) return;
  const items = [];
  for (const ov of shell.querySelectorAll('.ptcgp-mat-overlay.is-banner')) items.push(ov);
  for (const cb of shell.querySelectorAll('.ptcgp-coin-banner')) items.push(cb);
  if (!items.length) return;
  noticeBody.textContent = '';
  for (const el of items) noticeBody.appendChild(el);
  shell.querySelector('#play-notice-slot')?.classList.remove('is-idle');
}

function syncPlayArena3D() {
  const shell = document.getElementById('play-arena-shell');
  const isBattle3D = currentRoute() === 'battle'
    && uiState.battle.tab === 'play'
    && Boolean(uiState.battle.playSession)
    && uiState.battle.play3DMode !== false
    && Boolean(shell);
  syncArena3D(shell, {
    enabled: isBattle3D,
    session: uiState.battle.playSession,
    theme: shell?.dataset.arenaTheme || 'swiss',
    animMode: uiState.battle.playAnimMode || 'anim',
    fxEvents: uiState.battle.playSession?.fxQueue || [],
    cardsById: state.cardsById,
    cobblemonMap: state.cobblemonMap,
    spriteMap: state.spriteMap,
    abilityVfxMap: state.abilityVfxMap || null,
    vfx3d: battlefieldVfx3d,
    getSlotElevation: (side, slot) => (
      battlefield3dModels?.getSlotElevation?.(
        Number(side) === 1 ? 'ai' : 'player',
        Number(slot) > 0 ? `bench-${Number(slot) - 1}` : 'active'
      ) || null
    ),
    getSlotWorldInfo: (side, slot) => (
      battlefield3dModels?.getSlotWorldInfo?.(
        Number(side) === 1 ? 'ai' : 'player',
        Number(slot) > 0 ? `bench-${Number(slot) - 1}` : 'active'
      ) || null
    )
  });
  if (!isBattle3D) {
    destroyBattlefield3DModels();
    syncDesktopNoticeSlot(shell);
    playCutin.repositionToast();
    return;
  }
  const modelsCanvas = shell.querySelector('#ptcgp-3d-models-canvas');
  if (!modelsCanvas) {
    destroyBattlefield3DModels();
    return;
  }
  const activeTheme = shell.dataset.arenaTheme || 'swiss';
  if (!battlefield3dModels || battlefield3dCanvas !== modelsCanvas) {
    destroyBattlefield3DModels();
    warmed3DShaders = false;
    battlefield3dCanvas = modelsCanvas;
    battlefield3dModels = new Battlefield3DModels(modelsCanvas, shell, {
      cobblemonMap: state.cobblemonMap || {},
      getCobblemonSpec: (slug, map) => getCobblemonModelSpec(slug, map || state.cobblemonMap, state.spriteMap),
      theme: activeTheme
    });
  } else {
    battlefield3dModels.setCobblemonMap?.(state.cobblemonMap || {});
    battlefield3dModels.setTheme?.(activeTheme);
  }
  ensureBattlefieldVfx3d(battlefield3dModels);
  const aModeNow = uiState.battle.playAnimMode || 'anim';
  const isReducedNow = prefersReducedMotion();
  const isFastNow = aModeNow === 'fast' || isReducedNow;
  battlefieldVfx3d?.setAmbientEnabled?.(!isFastNow);
  battlefieldVfx3d?.setVenueTheme?.(activeTheme);
  battlefield3dModels.syncSlots(shell);
  if (!warmed3DShaders && uiState.battle.playSession?.turn >= 0) {
    warmed3DShaders = true;
    try { battlefield3dModels.warmupShaders?.(); } catch {}
  }
  battlefield3dModels.syncPassiveAuras?.(computePassiveAuras(uiState.battle.playSession));
  try {
    battlefieldVfx3d?.setLowHpAuras?.(computeLowHpAuras(uiState.battle.playSession));
    battlefieldVfx3d?.setToolGlints?.(computeToolGlints(uiState.battle.playSession));
  } catch {}
  sync3DUiLayers(shell);

  const session = uiState.battle.playSession;
  const nowPerf = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  const globalAnimScale = isFastNow ? 1 : PLAY_ANIM_SCALE;
  const curStadiumKey = String(session?.stadiumCardId || session?.stadium || '');
  const curPoints = [Math.max(0, Number(session?.points?.[0]) || 0), Math.max(0, Number(session?.points?.[1]) || 0)];
  const curTurnKey = `${session?.turn || 0}:${session?.cur ?? 0}`;
  const isMatchFinished = Boolean(session && (session.phase === 'finished' || session.winner != null));
  const shouldThrottleIdle = isMatchFinished && uiState.battle.playResultReady !== false && !uiState.battle.playResultPeeking;
  try { battlefield3dModels.setIdleThrottle?.(shouldThrottleIdle); } catch {}

  if (session !== lastAnimSession) {
    clearTransitionTimers();
    lastAnimSession = session;
    lastAnimTurnKey = curTurnKey;
    lastAnimStadiumKey = curStadiumKey;
    lastAnimPoints = [...curPoints];
    lastAnimEnded = isMatchFinished;
    lastKoPtBySide = [null, null];
    activeSlamSlots = [];
    activePrizePops = [];
    lastPaceMeta = null;
  } else if (session) {
    if ((session.phase === 'player_turn' || session.phase === 'ai_turn') && curTurnKey !== lastAnimTurnKey) {
      lastAnimTurnKey = curTurnKey;
      const wipeTurn = session.turn || 1;
      const wipeIsPlayer = session.cur === 0;
      const meta = lastPaceMeta && lastPaceMeta.turnKey === curTurnKey ? lastPaceMeta : null;
      let wipeDelayMs = 0;
      if (!isFastNow && meta?.pace) {
        const elapsed = Math.max(0, nowPerf - meta.at);
        const holdMs = meta.actorSide === 0
          ? (meta.pace.handoff || 0)
          : (['attack', 'supporter', 'ability', 'entry'].includes(meta.pace.kind) ? Math.max(0, (meta.pace.visualMs || 0) - 80) : 0);
        if (holdMs > 0) wipeDelayMs = Math.min(3200, Math.max(0, Math.round(holdMs - elapsed)));
      }
      if (turnWipeTimer) { clearTimeout(turnWipeTimer); turnWipeTimer = null; }
      const isMatchPointNow = curPoints[0] >= 2 || curPoints[1] >= 2;
      const fireWipe = () => {
        turnWipeTimer = null;
        if (uiState.battle.playSession !== session || session.phase === 'finished') return;
        if (typeof playCutin.clearForTransition === 'function') playCutin.clearForTransition('turn');
        playCutin.showTurnWipe?.(wipeTurn, wipeIsPlayer, { animMode: aModeNow, reducedMotion: isReducedNow, matchPoint: isMatchPointNow });
        safeSfx('playTurnTick', wipeIsPlayer);
        if (isMatchPointNow) safeSfx('playMatchPointPulse');
      };
      if (wipeDelayMs > 40) turnWipeTimer = setTimeout(fireWipe, wipeDelayMs);
      else fireWipe();
    }
    if (curStadiumKey !== lastAnimStadiumKey) {
      lastAnimStadiumKey = curStadiumKey;
      if (curStadiumKey) {
        safeSfx('playStadiumSwap');
        battlefieldVfx3d?.setVenueTheme?.(activeTheme);
        if (!isFastNow) {
          const [wMain, wAcc] = VENUE_WAVE_PALETTES[activeTheme] || VENUE_WAVE_PALETTES.swiss;
          battlefieldVfx3d?.triggerStadiumWave?.(wMain, wAcc, globalAnimScale);
        }
      }
    }
  }

  if (session !== lastBattlefield3dSession) {
    lastBattlefield3dSession = session;
    const q = session?.fxQueue || [];
    lastBattlefield3dFxId = q.length ? q[q.length - 1].id : 0;
    const prefetch = new Set();
    for (const side of [0, 1]) {
      for (const list of [session?.board?.[side], session?.hands?.[side], session?.libs?.[side], session?.originDecks?.[side], session?.discards?.[side]]) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          const id = item?.card?.cardId || item?.cardId || item?.id;
          const raw = (id ? state.cardsById.get(id) : null) || item?.card?.card || item?.card || item;
          if (!raw || (raw.type && raw.type !== 'pokemon')) continue;
          const slug = getPokemonSpriteSlug(raw, state.spriteMap);
          if (slug) prefetch.add(slug);
        }
      }
    }
    if (prefetch.size) battlefield3dModels.prefetchSlugs([...prefetch]);
  } else if (Array.isArray(session?.fxQueue)) {
    for (const ev of session.fxQueue) {
      if (!ev || ev.id <= lastBattlefield3dFxId) continue;
      lastBattlefield3dFxId = ev.id;
      if (ev.kind === 'attack') {
        const atkSide = ev.attackerSide === 0 ? 'player' : 'ai';
        const defSide = ev.targetSide === 0 ? 'player' : 'ai';
        const atkRole = ev.attackerSlot > 0 ? `bench-${ev.attackerSlot - 1}` : 'active';
        const defRole = ev.targetSlot > 0 ? `bench-${ev.targetSlot - 1}` : 'active';
        const useSpecial = ['psychic', 'fire', 'water', 'lightning', 'dragon', 'darkness'].includes(ev.energyType);
        const aMode = uiState.battle.playAnimMode || 'anim';
        const aScale = aMode === 'fast' ? 1 : (PLAY_ANIM_SCALE / MOVE_SPEED_FACTOR);
        const mvDur = getMoveDurationMs(ev.damage || 0, Boolean(ev.isKo), { animMode: aMode });
        const lungeDur = mvDur > 0 ? Math.min(Math.round(920 * aScale), Math.max(Math.round(420 * aScale), Math.round(mvDur * 0.42))) : 0;
        const hitDur = mvDur > 0 ? Math.min(Math.round(820 * aScale), Math.max(Math.round(380 * aScale), Math.round(mvDur * 0.38))) : 0;
        battlefield3dModels?.triggerLunge?.(atkSide, atkRole, useSpecial, ev.attackerUid || '', lungeDur, aScale);
        const liveTarget = session.board?.[ev.targetSide]?.[ev.targetSlot];
        if (!ev.targetUid || (liveTarget?.occ && liveTarget.card?.uid === ev.targetUid)) {
          battlefield3dModels?.triggerHit?.(defSide, defRole, attackImpactDelay(ev.energyType, ev.damage || 0, aMode), ev.targetUid || '', hitDur, aScale);
        }
        const dmg = Math.max(0, Number(ev.damage) || 0);
        const rawDef = liveTarget?.card?.cardId ? state.cardsById.get(liveTarget.card.cardId) : liveTarget?.card?.card;
        const isWeak = Boolean(ev.isWeakness) || (ev.targetSlot === 0 && rawDef?.weakness && String(rawDef.weakness).toLowerCase() === String(ev.energyType || '').toLowerCase());
        safeSfx('playMoveImpact', { damage: dmg, isWeakness: isWeak, isKo: Boolean(ev.isKo), elem: ev.energyType || 'colorless' });
        if (dmg >= 120 || ev.isKo) {
          try {
            battlefield3dModels?.triggerKeyLightPulse?.(ev.isKo ? 0.52 : 0.35, ev.isKo ? 300 : 240);
            battlefieldVfx3d?.triggerVenuePulse?.(ev.isKo ? 0.72 : 0.45);
          } catch {}
        }
        if (dmg >= 90 || isWeak || ev.isKo) {
          battlefield3dModels?.triggerCameraImpact?.({
            intensity: ev.isKo ? 1.32 : (dmg >= 120 ? 1.12 : 0.78),
            dirX: 0,
            dirY: Number(ev.targetSide) === 1 ? -1 : 1,
            isKo: Boolean(ev.isKo),
            isWeakness: isWeak,
            durationMs: ev.isKo ? 310 : 250,
            fast: isFastNow
          });
          if (dmg >= 120 || ev.isKo) {
            battlefield3dModels?.triggerHitStop?.(ev.isKo ? 78 : 58, { fast: isFastNow });
          }
        }
      } else if (ev.kind === 'ability' && ev.targetSide != null && ev.targetSlot != null && Number(ev.damage) > 0) {
        const atkSide = Number(ev.side ?? 0) === 1 ? 'ai' : 'player';
        const defSide = Number(ev.targetSide) === 1 ? 'ai' : 'player';
        const atkSlot = Number(ev.slot ?? 0) || 0;
        const defSlot = Number(ev.targetSlot) || 0;
        const atkRole = atkSlot > 0 ? `bench-${atkSlot - 1}` : 'active';
        const defRole = defSlot > 0 ? `bench-${defSlot - 1}` : 'active';
        const aMode = uiState.battle.playAnimMode || 'anim';
        const aScale = aMode === 'fast' ? 1 : (PLAY_ANIM_SCALE / MOVE_SPEED_FACTOR);
        battlefield3dModels?.triggerLunge?.(atkSide, atkRole, true, ev.uid || '', Math.round(460 * aScale), aScale);
        const liveTarget = session.board?.[Number(ev.targetSide)]?.[defSlot];
        if (!ev.targetUid || (liveTarget?.occ && liveTarget.card?.uid === ev.targetUid)) {
          battlefield3dModels?.triggerHit?.(defSide, defRole, attackImpactDelay(ev.energyType, ev.damage || 0, aMode), ev.targetUid || '', Math.round(420 * aScale), aScale);
        }
        const abDmg = Math.max(0, Number(ev.damage) || 0);
        if (abDmg >= 90 || ev.isKo) {
          battlefield3dModels?.triggerCameraImpact?.({
            intensity: ev.isKo ? 1.2 : 0.85,
            dirX: 0,
            dirY: Number(ev.targetSide) === 1 ? -1 : 1,
            isKo: Boolean(ev.isKo),
            durationMs: 260,
            fast: isFastNow
          });
          if (abDmg >= 120 || ev.isKo) {
            battlefield3dModels?.triggerHitStop?.(ev.isKo ? 72 : 54, { fast: isFastNow });
          }
        }
      } else if (ev.kind === 'play_basic' || ev.kind === 'evolve') {
        const sSide = Number(ev.side ?? ev.targetSide ?? 0) === 1 ? 1 : 0;
        const sSlot = Number(ev.slot ?? ev.targetSlot ?? 0) || 0;
        const sRole = sSlot > 0 ? `bench-${sSlot - 1}` : 'active';
        activeSlamSlots.push({ side: sSide, slot: sSlot, untilMs: nowPerf + 520 });
        const rawCard = ev.cardId ? state.cardsById.get(ev.cardId) : null;
        if (ev.kind === 'evolve') safeSfx('playEvolveChime');
        else safeSfx('playCardPlay');
        const cryDex = resolveCryDex(rawCard || ev.name);
        if (cryDex) safeSfx('playCry', cryDex, { faint: false });
        try {
          battlefield3dModels?.triggerDropBounce?.(sSide === 1 ? 'ai' : 'player', sRole, ev.uid || '');
        } catch {}
        if (!isFastNow) {
          const wi = battlefield3dModels?.getSlotWorldInfo?.(sSide === 1 ? 'ai' : 'player', sRole);
          const et = String(rawCard?.types?.[0] || ev.energyType || 'colorless').toLowerCase();
          if (wi?.valid) {
            battlefieldVfx3d?.triggerCardSlamPuff?.({ ...wi, x: wi.screenX, y: wi.screenY, side: sSide, slot: sSlot, role: sRole }, et, globalAnimScale);
          }
        }
      } else if (ev.kind === 'energy') {
        const eSide = Number(ev.side ?? ev.targetSide ?? 0) === 1 ? 'ai' : 'player';
        const eSlot = Number(ev.slot ?? ev.targetSlot ?? 0) || 0;
        const eRole = eSlot > 0 ? `bench-${eSlot - 1}` : 'active';
        safeSfx('playEnergyAttach', 1);
        try { battlefield3dModels?.triggerReadyHop?.(eSide, eRole, ev.uid || ''); } catch {}
      } else if (ev.kind === 'ability') {
        safeSfx('playAbilityPing');
      } else if (ev.kind === 'trainer' && ev.subType === 'stadium' && !isFastNow) {
        safeSfx('playStadiumSwap');
        const [wMain, wAcc] = VENUE_WAVE_PALETTES[activeTheme] || VENUE_WAVE_PALETTES.swiss;
        battlefieldVfx3d?.triggerStadiumWave?.(wMain, wAcc, globalAnimScale);
      } else if (ev.kind === 'trainer' || ev.kind === 'supporter') {
        safeSfx('playCardPlay');
      } else if (ev.kind === 'ko') {
        const rawSide = Number(ev.targetSide ?? ev.side ?? 0);
        const rawSlot = Number(ev.targetSlot ?? ev.slot ?? 0) || 0;
        const koSide = rawSide === 0 ? 'player' : 'ai';
        const koRole = rawSlot > 0 ? `bench-${rawSlot - 1}` : 'active';
        const wi = battlefield3dModels?.getSlotWorldInfo?.(koSide, koRole);
        if (wi?.valid) {
          lastKoPtBySide[rawSide] = { x: wi.screenX, y: wi.screenY, bodyHeightPx: wi.bodyHeightPx, side: rawSide, slot: rawSlot };
        }
        const liveTarget = session.board?.[rawSide]?.[rawSlot];
        const aScale = (uiState.battle.playAnimMode || 'anim') === 'fast' ? 1 : PLAY_ANIM_SCALE;
        safeSfx('playKoShatter');
        const koCard = ev.cardId ? state.cardsById.get(ev.cardId) : liveTarget?.card?.card;
        const koDex = resolveCryDex(koCard || ev.name);
        if (koDex) safeSfx('playCry', koDex, { faint: true });
        if (!liveTarget?.occ || (ev.uid && liveTarget.card?.uid === ev.uid && liveTarget.hp <= 0)) {
          battlefield3dModels?.triggerFaint?.(koSide, koRole, ev.uid || '', aScale);
        }
      }
    }
  }

  if (session && session === lastAnimSession) {
    for (const s of [0, 1]) {
      if (curPoints[s] > lastAnimPoints[s]) {
        for (let idx = lastAnimPoints[s]; idx < Math.min(3, curPoints[s]); idx++) {
          activePrizePops.push({ side: s, idx, untilMs: nowPerf + 720 });
          safeSfx('playPrizeOrb', idx + 1);
          if (!isFastNow) {
            const victim = 1 - s;
            const foeInfo = battlefield3dModels?.getSlotWorldInfo?.(victim === 1 ? 'ai' : 'player', 'active');
            const fromPt = lastKoPtBySide[victim] || (foeInfo?.valid
              ? { x: foeInfo.screenX, y: foeInfo.screenY, bodyHeightPx: foeInfo.bodyHeightPx, side: victim, slot: 0 }
              : { x: (window.innerWidth || 1280) * 0.5, y: (window.innerHeight || 720) * (victim === 1 ? 0.34 : 0.62), bodyHeightPx: 96, side: victim, slot: 0 });
            battlefieldVfx3d?.triggerPrizeStream?.(fromPt, resolveHudPrizeCenter(shell, s), s, globalAnimScale);
          }
        }
      }
    }
    lastAnimPoints = [...curPoints];
    if (isMatchFinished && !lastAnimEnded) {
      lastAnimEnded = true;
      if (turnWipeTimer) { clearTimeout(turnWipeTimer); turnWipeTimer = null; }
      uiState.battle.playMvpText = computeMvpBadgeText(session);
      const outcome = session.winner === 0 ? 'win' : (session.winner === 1 ? 'lose' : 'draw');
      const fireFinish = () => {
        if (uiState.battle.playSession !== session) return;
        if (typeof playCutin.clearForTransition === 'function') playCutin.clearForTransition('finish');
        else playCutin.clear?.();
        playCutin.showMatchEndStamp?.(outcome, { animMode: aModeNow, reducedMotion: isReducedNow });
        if (outcome === 'win') safeSfx('playVictoryFanfare');
        else if (outcome === 'lose') safeSfx('playDefeatChord');
        if (!isFastNow) {
          battlefieldVfx3d?.triggerVictoryConfetti?.(outcome, globalAnimScale);
          if (uiState.battle.playResultReady !== true && !resultModalTimer) {
            resultModalTimer = setTimeout(() => {
              resultModalTimer = null;
              if (uiState.battle.playSession === session) {
                uiState.battle.playResultReady = true;
                refreshPlayView();
              }
            }, 900);
          }
        } else {
          uiState.battle.playResultReady = true;
        }
      };
      if (!isFastNow) {
        if (resultModalTimer) clearTimeout(resultModalTimer);
        resultModalTimer = setTimeout(() => {
          resultModalTimer = null;
          fireFinish();
        }, 750);
      } else {
        fireFinish();
      }
    }
  }

  applyTransientPlayClasses(shell, nowPerf);
}

function updateFullscreenButton(enabled) {
  document.body.classList.toggle('is-site-fullscreen', enabled);
  const button = document.getElementById('site-fullscreen');
  button.title = enabled ? '退出全螢幕' : '全螢幕';
  button.setAttribute('aria-label', button.title);
}

function syncBrowserFullscreen() {
  const root = document.fullscreenElement || document.webkitFullscreenElement;
  updateFullscreenButton(root === document.documentElement);
}

async function setSiteFullscreen(enable) {
  try {
    if (window.PocketLabNative?.setSiteFullscreen) {
      window.PocketLabNative.setSiteFullscreen(enable);
      updateFullscreenButton(enable);
      return;
    }
    const target = enable ? document.documentElement : document;
    const toggle = enable ? target.requestFullscreen || target.webkitRequestFullscreen
      : target.exitFullscreen || target.webkitExitFullscreen;
    if (!toggle) return showNotice('此瀏覽器無法全螢幕，可加入主畫面後開啟');
    await toggle.call(target);
  } catch {
    showNotice('無法切換全螢幕');
  }
}

document.addEventListener('fullscreenchange', syncBrowserFullscreen);
document.addEventListener('webkitfullscreenchange', syncBrowserFullscreen);

function syncPtCgpFullscreenClass() {
  const active = currentRoute() === 'battle'
    && uiState.battle.tab === 'play'
    && Boolean(uiState.battle.playSession);
  const isMobilePlay = active && (isAndroidOrMobileEnv() || window.innerWidth <= 959);
  document.body.classList.toggle('is-ptcgp-fullscreen', active);
  document.body.classList.toggle('is-ptcgp-mobile-play', isMobilePlay);
  document.body.classList.toggle('is-ptcgp-3d', Boolean(active && uiState.battle.play3DMode !== false));
}

function detachLiveModelsCanvas(containerEl) {
  return battlefield3dModels && battlefield3dCanvas && containerEl?.contains(battlefield3dCanvas)
    ? battlefield3dCanvas
    : null;
}

function reattachLiveModelsCanvas(prevModelsCanvas, nextShell) {
  if (!prevModelsCanvas || !nextShell) return;
  const placeholder = nextShell.querySelector('#ptcgp-3d-models-canvas');
  if (placeholder && placeholder !== prevModelsCanvas) {
    placeholder.replaceWith(prevModelsCanvas);
  }
}

function renderRoute(moveFocus = false) {
  const route = currentRoute();
  updateChrome(route);
  syncPtCgpFullscreenClass();

  const stayingInPlay3D = route === 'battle'
    && uiState.battle.tab === 'play'
    && Boolean(uiState.battle.playSession)
    && uiState.battle.play3DMode !== false;
  const prevModelsCanvas = stayingInPlay3D
    ? detachLiveModelsCanvas(document.getElementById('play-arena-shell'))
    : null;

  let html = '';
  if (route === 'home') html = renderHome();
  else if (route === 'catalog') html = renderCatalog();
  else if (route === 'decks') html = renderDecks();
  else if (route === 'meta') html = renderMeta();
  else if (route === 'battle') {
    if (!state.engineReady && !state.engineError) {
      probeEngine().then(() => {
        if (currentRoute() === 'battle') renderRoute();
      });
    }
    html = renderBattle();
  } else if (route === 'sources') html = renderSources();

  mainEl.innerHTML = `<div class="route-stage">${html}</div>`;
  if (prevModelsCanvas) reattachLiveModelsCanvas(prevModelsCanvas, document.getElementById('play-arena-shell'));
  bindFoilEffects(mainEl);
  bindCardImageFallback(mainEl);
  syncCatalogLookahead();
  syncPlayArena3D();
  if (moveFocus) mainEl.focus({ preventScroll: true });
}

function populateBottomNav() {
  const items = [
    ['home', '總覽'],
    ['catalog', '圖鑑'],
    ['decks', '牌組'],
    ['meta', '環境'],
    ['battle', '對戰']
  ];
  document.querySelectorAll('#bottom-nav a').forEach((a, idx) => {
    const [key, label] = items[idx] || [];
    if (!key) return;
    a.innerHTML = `${icon(key, 19)}<span>${label}</span>`;
  });
}

function mutateDraftCard(id, delta) {
  const draft = state.draft || { id: crypto.randomUUID(), name: '未命名牌組', cards: [], energy: [], customOrder: false };
  let idx = draft.cards.findIndex((c) => c.id === id);
  if (idx < 0 && state.effectIndex) {
    const targetEk = state.effectIndex.keyOf(id);
    if (targetEk) idx = draft.cards.findIndex((c) => state.effectIndex.keyOf(c.id) === targetEk);
  }
  if (idx >= 0) {
    draft.cards[idx].count += delta;
    if (draft.cards[idx].count <= 0) draft.cards.splice(idx, 1);
    else if (draft.cards[idx].count > 2 && delta > 0) {
      draft.cards[idx].count = 2;
      showNotice('單卡最多加入 2 張');
    }
  } else if (delta > 0) {
    const total = draft.cards.reduce((s, c) => s + c.count, 0);
    if (total >= 20) {
      showNotice('目前草稿已滿 20 張（仍可先加入再調整）');
    }
    draft.cards.push({ id, count: 1 });
    if (!draft.customOrder && !state.cardsMissing) {
      draft.cards = sortDeckEntriesPtcgpDefault(draft.cards, state.cardsById);
    }
  }
  saveDraft(draft);
  refreshDraftPanels();
  if (currentRoute() === 'catalog') {
    const resEl = document.getElementById('catalog-results');
    if (resEl) { resEl.innerHTML = renderCatalogGridHtml(); syncCatalogLookahead(); }
  }
}

let playAiTimer = null;
let playCoinTimer = null;
let playCoinAutoId = null;
const playCutin = createPlayCutinController();

function clearPlayCoinTimer() {
  if (playCoinTimer) {
    clearTimeout(playCoinTimer);
    playCoinTimer = null;
  }
  playCoinAutoId = null;
}

function schedulePlayCoinAutoDismiss(session) {
  const coinFlip = session?.lastCoinFlip;
  const shouldShow = Boolean(
    coinFlip
    && Array.isArray(coinFlip.flips)
    && coinFlip.flips.length > 0
    && uiState.battle.playCoinDismissedId !== coinFlip.id
    && session.phase !== 'finished'
    && !(session.phase === 'need_choice' && Array.isArray(session.pendingChoice?.coins) && session.pendingChoice.coins.length > 0)
  );
  if (!shouldShow) {
    if (playCoinTimer) clearPlayCoinTimer();
    return;
  }
  if (playCoinAutoId === coinFlip.id && playCoinTimer) return;
  clearPlayCoinTimer();
  const coinId = coinFlip.id;
  playCoinAutoId = coinId;
  const ms = getCoinBannerDurationMs(coinFlip, { animMode: uiState.battle.playAnimMode || 'anim' });
  playCoinTimer = setTimeout(() => {
    playCoinTimer = null;
    playCoinAutoId = null;
    if (uiState.battle.playSession?.lastCoinFlip?.id === coinId && uiState.battle.playCoinDismissedId !== coinId) {
      uiState.battle.playCoinDismissedId = coinId;
      refreshPlayView();
    }
  }, ms + 40);
}

function processPostPlayFx(session, actorSide) {
  const prevFxId = lastBattlefield3dFxId;
  recordMatchMvpEvents(session, prevFxId);
  const pace = playCutin.processFxEvents(session, {
    actorSide,
    animMode: uiState.battle.playAnimMode,
    cardById: state.cardsById,
    spriteMap: state.spriteMap,
    abilityVfxMap: state.abilityVfxMap || {}
  });
  const nowPerf = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  if (session) {
    lastPaceMeta = {
      pace,
      actorSide,
      at: nowPerf,
      turnKey: `${session.turn || 0}:${session.cur ?? 0}`
    };
    if (Array.isArray(session.fxQueue)) {
      let latestFeaturedCardId = null;
      for (let i = session.fxQueue.length - 1; i >= 0; i--) {
        const ev = session.fxQueue[i];
        if (!ev || ev.id <= prevFxId) break;
        const cid = ev.attackerCardId || ev.cardId || ev.sourceCardId || '';
        const evSide = ev.attackerSide ?? ev.side;
        if (cid && (evSide === actorSide || actorSide === 1) && ['supporter', 'trainer', 'attack', 'play_basic', 'evolve', 'ability'].includes(ev.kind)) {
          latestFeaturedCardId = cid;
          break;
        }
      }
      if (latestFeaturedCardId) {
        if (actorSide === 1) uiState.battle.playLastAiCardId = latestFeaturedCardId;
        if (!playPointerOverCard) {
          uiState.battle.playInspectCardId = latestFeaturedCardId;
          const inspEl = document.getElementById('play-inspector-body');
          if (inspEl) {
            inspEl.innerHTML = renderPlayInspectorBody();
            doubleBufferInspectorHero(inspEl);
            bindCardImageFallback(inspEl);
          }
        }
      }
    }
    if (['need_slot_pick', 'need_choice', 'need_hand_pick', 'need_energy_pick', 'need_gust_pick', 'need_promote'].includes(session.phase)) {
      if (typeof playCutin.clearForTransition === 'function') playCutin.clearForTransition('pick');
    }
    const isFastNow = (uiState.battle.playAnimMode || 'anim') === 'fast' || prefersReducedMotion();
    if ((session.phase === 'finished' || session.winner != null) && !lastAnimEnded && !isFastNow) {
      uiState.battle.playResultReady = false;
    } else if (session.phase === 'finished' && isFastNow) {
      uiState.battle.playResultReady = true;
    }
  }
  return pace;
}
let playDrag = null;
let suppressPlayClickUntil = 0;

function clearPlayDragVisuals() {
  document.querySelectorAll('.ptcgp-drag-ghost').forEach((el) => el.remove());
  document.querySelectorAll('.is-drag-source, .is-drop-valid, .is-drop-hover').forEach((el) => {
    el.classList.remove('is-drag-source', 'is-drop-valid', 'is-drop-hover');
  });
  document.querySelectorAll('#play-arena-shell [data-drop-tone]').forEach((el) => {
    delete el.dataset.dropTone;
  });
  const beamSvg = document.getElementById('ptcgp-drag-beam-svg');
  if (beamSvg) {
    beamSvg.innerHTML = '';
    delete beamSvg.dataset.energyType;
  }
}

function cancelPlayDrag() {
  playDrag = null;
  clearPlayDragVisuals();
}

function matchDropEntry(zoneEl, drops) {
  if (!zoneEl || !drops?.length) return null;
  const zType = zoneEl.dataset.dropZone;
  if (zType === 'board') {
    const side = Number(zoneEl.dataset.side);
    const slot = Number(zoneEl.dataset.slot);
    return drops.find((d) => d.zoneType === 'board' && d.side === side && d.slot === slot) || null;
  }
  if (zType === 'setup-hand') {
    return drops.find((d) => d.zoneType === 'setup-hand') || null;
  }
  if (zType === 'field') {
    return drops.find((d) => d.zoneType === 'field') || null;
  }
  return null;
}

function findValidDropTargets(drops) {
  const result = [];
  for (const el of document.querySelectorAll('#play-arena-shell [data-drop-zone]')) {
    const entry = matchDropEntry(el, drops);
    if (entry) result.push({ el, entry });
  }
  return result;
}

function findDropAtPoint(drag, x, y) {
  const els = document.elementsFromPoint(x, y);
  // Prioritize specific card/hand drop zones before whole playfield fallback
  for (const el of els) {
    if (el.classList?.contains('is-drop-valid') && el.dataset.dropZone !== 'field') {
      const entry = matchDropEntry(el, drag.drops);
      if (entry) return { el, entry };
    }
  }
  const overTray = els.some((el) => el.classList?.contains('ptcgp-player-edge') || el.classList?.contains('ptcgp-hand') || el.classList?.contains('ptcgp-ez'));
  if (!overTray) {
    for (const el of els) {
      if (el.classList?.contains('is-drop-valid') && el.dataset.dropZone === 'field') {
        const entry = matchDropEntry(el, drag.drops);
        if (entry) return { el, entry };
      }
    }
  }
  return null;
}

const ENERGY_BEAM_PALETTE = {
  grass: { accent: '#157a3d', glow: '#0f5c2e' },
  fire: { accent: '#d62828', glow: '#8f1414' },
  water: { accent: '#0284c7', glow: '#0369a1' },
  lightning: { accent: '#eab308', glow: '#a16207' },
  psychic: { accent: '#9333ea', glow: '#6b21a8' },
  fighting: { accent: '#c2410c', glow: '#9a3412' },
  darkness: { accent: '#0f766e', glow: '#115e59' },
  metal: { accent: '#64748b', glow: '#475569' },
  dragon: { accent: '#d97706', glow: '#b45309' },
  colorless: { accent: '#52524d', glow: '#141414' }
};

function renderEnergyDragBeam(drag, clientX, clientY) {
  if (!drag || drag.spec.kind !== 'energy') return;
  const svg = document.getElementById('ptcgp-drag-beam-svg');
  if (!svg) return;
  const isStageBeam = svg.classList.contains('is-stage-beam');
  const orbRect = drag.srcEl.getBoundingClientRect();
  let ox; let oy; let tx; let ty; let vbW; let vbH;
  if (isStageBeam) {
    vbW = Math.max(1, Math.round(window.innerWidth));
    vbH = Math.max(1, Math.round(window.innerHeight));
    ox = Math.round(orbRect.left + orbRect.width / 2);
    oy = Math.round(orbRect.top + orbRect.height / 2);
    tx = Math.round(clientX);
    ty = Math.round(clientY);
  } else {
    const mat = document.querySelector('#play-arena-shell .ptcgp-mat');
    if (!mat) return;
    const mr = mat.getBoundingClientRect();
    if (!mr.width || !mr.height) return;
    vbW = Math.round(mr.width);
    vbH = Math.round(mr.height);
    ox = Math.round(orbRect.left + orbRect.width / 2 - mr.left);
    oy = Math.round(orbRect.top + orbRect.height / 2 - mr.top);
    tx = Math.round(clientX - mr.left);
    ty = Math.round(clientY - mr.top);
  }
  const dx = tx - ox;
  const dy = ty - oy;
  const len = Math.hypot(dx, dy);
  const bend = Math.min(24, len * 0.06);
  const cx = Math.round((ox + tx) / 2 + (len > 1 ? (-dy / len) * bend : 0));
  const cy = Math.round((oy + ty) / 2 + (len > 1 ? (dx / len) * bend : 0));
  const d = `M ${ox} ${oy} Q ${cx} ${cy} ${tx} ${ty}`;
  const eKey = drag.energyKey || ENERGY_KEYS[uiState.battle.playSession?.turnEnergyType] || 'water';
  const pal = ENERGY_BEAM_PALETTE[eKey] || ENERGY_BEAM_PALETTE.water;
  svg.dataset.energyType = eKey;
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('viewBox', `0 0 ${vbW} ${vbH}`);
  svg.innerHTML = `
    <path d="${d}" fill="none" stroke="#141414" stroke-width="7" stroke-linecap="square" opacity="1" shape-rendering="crispEdges" />
    <path d="${d}" fill="none" stroke="#ffffff" stroke-width="4.5" stroke-linecap="square" opacity="1" shape-rendering="crispEdges" />
    <path d="${d}" fill="none" stroke="${pal.accent}" stroke-width="2.5" stroke-dasharray="6 4" stroke-linecap="square" opacity="1" shape-rendering="crispEdges" />
    <rect x="${ox - 6}" y="${oy - 6}" width="12" height="12" fill="#ffffff" stroke="#141414" stroke-width="2" opacity="1" shape-rendering="crispEdges" />
    <rect x="${ox - 3}" y="${oy - 3}" width="6" height="6" fill="${pal.accent}" opacity="1" shape-rendering="crispEdges" />
    <rect x="${tx - 10}" y="${ty - 10}" width="20" height="20" fill="none" stroke="#141414" stroke-width="4" opacity="1" shape-rendering="crispEdges" />
    <rect x="${tx - 10}" y="${ty - 10}" width="20" height="20" fill="none" stroke="${pal.accent}" stroke-width="2" opacity="1" shape-rendering="crispEdges" />
    <rect x="${tx - 3}" y="${ty - 3}" width="6" height="6" fill="#ffffff" stroke="#141414" stroke-width="1.5" opacity="1" shape-rendering="crispEdges" />
  `;
}

function stopPlayAiLoop() {
  cancelPlayDrag();
  clearTransitionTimers();
  aiPassiveStreak = 0;
  if (playAiTimer) {
    clearTimeout(playAiTimer);
    playAiTimer = null;
  }
  uiState.battle.playAiBusy = false;
}

function refreshPlayView() {
  cancelPlayDrag();
  syncPtCgpFullscreenClass();
  if (currentRoute() !== 'battle' || uiState.battle.tab !== 'play') {
    clearPlayCoinTimer();
    destroyBattlefield3DModels();
    return;
  }
  const shell = document.getElementById('play-arena-shell');
  if (shell) {
    const prevModelsCanvas = detachLiveModelsCanvas(shell);
    shell.outerHTML = renderPlayArenaSection();
    reattachLiveModelsCanvas(prevModelsCanvas, document.getElementById('play-arena-shell'));
    bindFoilEffects(mainEl);
    bindCardImageFallback(mainEl);
    syncPlayArena3D();
    schedulePlayCoinAutoDismiss(uiState.battle.playSession);
  } else {
    renderRoute();
  }
}

function runPlayAiLoop(initialDelay = null) {
  if (playAiTimer) return;
  const s = uiState.battle.playSession;
  if (!s || s.phase !== 'ai_turn' || s.cur !== 1) {
    uiState.battle.playAiBusy = false;
    refreshPlayView();
    return;
  }
  uiState.battle.playAiBusy = true;
  aiPassiveStreak = 0;
  refreshPlayView();
  const isAnim = uiState.battle.playAnimMode !== 'fast';
  const leadMs = typeof initialDelay === 'number' && initialDelay > 0
    ? initialDelay
    : (isAnim ? Math.round(360 * PLAY_ANIM_SCALE) : 260);

  const tick = () => {
    playAiTimer = null;
    const cur = uiState.battle.playSession;
    if (!cur || cur.phase !== 'ai_turn' || cur.cur !== 1 || currentRoute() !== 'battle' || uiState.battle.tab !== 'play') {
      uiState.battle.playAiBusy = false;
      aiPassiveStreak = 0;
      refreshPlayView();
      return;
    }
    stepAiTurn(cur);
    const pace = processPostPlayFx(cur, 1);
    const isInteractiveWait = ['need_slot_pick', 'need_choice', 'need_hand_pick', 'need_energy_pick', 'need_gust_pick', 'need_promote'].includes(cur.phase);
    const isAttackBeat = pace.kind === 'attack' && !isInteractiveWait && uiState.battle.playAnimMode !== 'fast' && !prefersReducedMotion();
    const commitAiStep = () => {
      if (cur !== uiState.battle.playSession || currentRoute() !== 'battle' || uiState.battle.tab !== 'play') return;
      if (cur.phase === 'ai_turn' && cur.cur === 1) {
        refreshPlayView();
        const baseStep = pace.aiStep || (isAnim ? Math.round(540 * PLAY_ANIM_SCALE) : 280);
        const isPassive = pace.kind === 'energy' || pace.kind === 'idle' || pace.kind === 'action';
        let nextDelay = baseStep;
        if (isPassive) {
          aiPassiveStreak++;
          const mul = aiPassiveStreak >= 2 ? 0.58 : 0.68;
          nextDelay = Math.max(isAnim ? 240 : 280, Math.round(baseStep * mul));
        } else {
          aiPassiveStreak = 0;
        }
        playAiTimer = setTimeout(tick, isAttackBeat ? Math.max(120, nextDelay - 820) : nextDelay);
      } else {
        uiState.battle.playAiBusy = false;
        aiPassiveStreak = 0;
        refreshPlayView();
      }
    };
    if (isAttackBeat) {
      const gateGen = battleGen;
      const gateMs = cur.phase === 'finished' ? 750 : Math.min(920, Math.max(680, Math.round((pace.visualMs || 860) * 0.55)));
      clearCommitGate();
      playCommitGateActive = true;
      // Immediately trigger 3D lunge/VFX without swapping DOM HP/turn/log prematurely
      playCommitGateTimer = setTimeout(() => {
        playCommitGateTimer = null;
        playCommitGateActive = false;
        if (gateGen !== battleGen) return;
        commitAiStep();
      }, gateMs);
    } else {
      commitAiStep();
    }
  };
  playAiTimer = setTimeout(tick, leadMs);
}

// 本機暫存最近 30 組配對，保留卡片加成。訓練規則改變時更新版本。
const playCacheKey = 'play-strategies-v1';
async function restorePlayStrategies() {
  if (state.fixture) return;
  const saved = await get('settings', playCacheKey).catch(() => null);
  if (Array.isArray(saved)) {
    for (const strategy of saved) {
      if (validPlayStrategy(strategy)) uiState.battle.playStrategies[strategy.key] = strategy;
    }
  }
}

function savePlayStrategies() {
  if (state.fixture) return;
  const recent = Object.values(uiState.battle.playStrategies).slice(-30);
  put('settings', playCacheKey, recent).catch(() => {});
}

function cancelPlayTraining() {
  const b = uiState.battle;
  b.playAbortCtrl?.abort();
  b.playAbortCtrl = null;
  b.playTrainRunning = false;
  b.playTrainProgress = null;
}

function startPreparedMatch(plan, swap = null) {
  const targets = swap ? plan.targets.filter(t => t.aiDeck.id === swap.aiDeckKey) : plan.targets;
  const match = plan.complete && drawPlayOpponent(targets, uiState.battle.playStrategies);
  if (!match) {
    showNotice(plan.issue || '對手或牌組已更新，請回到實戰設定完成訓練');
    return;
  }
  const first = swap ? (swap.firstPlayer === 0 ? '1' : '0') : null;
  launchPlayMatchFromStrategy(plan.playerDeck, match.aiDeck, match.strategy, first);
}

function launchPlayMatchFromStrategy(playerDeck, aiDeck, strategy, overrideFirstMode = null) {
  stopPlayAiLoop();
  const mode = overrideFirstMode || uiState.battle.playFirstMode || 'random';
  const firstPlayer = mode === '1' ? 1 : (mode === '0' ? 0 : (Math.random() < 0.5 ? 0 : 1));
  if (state.runtimeFn) {
    const coverIds = [...(playerDeck?.cards || []).map((c) => c.id), ...(aiDeck?.cards || []).map((c) => c.id)];
    ensureCardCoverage(coverIds);
  }
  uiState.battle.playPendingAction = null;
  uiState.battle.playActiveMenu = false;
  uiState.battle.playSelectedSlot = null;
  uiState.battle.playInspectCardId = null;
  uiState.battle.playLastAiCardId = null;
  battleGen++;
  clearCommitGate();
  playStatsByKey = new Map();
  playLastFinisher = null;
  uiState.battle.playResultReady = true;
  uiState.battle.playResultPeeking = false;
  uiState.battle.playMvpText = '';
  uiState.battle.playMenuOpen = false;
  uiState.battle.playShowFullLog = false;
  uiState.battle.playCoinDismissedId = null;
  playPointerOverCard = false;
  clearPlayCoinTimer();
  uiState.battle.playSession = createPlaySession({
    playerDeck,
    aiDeck,
    firstPlayer,
    playerWeights: strategy?.playerWeights,
    aiWeights: strategy?.enemyWeights,
    cardById: state.cardsById,
    playerBonuses: strategy?.playerBonuses,
    aiBonuses: strategy?.aiBonuses,
    autoSetup: false
  });
  uiState.battle.playSession.playerDeckKey = playerDeck.id;
  uiState.battle.playSession.aiDeckKey = aiDeck.id;
  uiState.battle.playSession.randomTopTen = uiState.battle.playAiDeckKey === RANDOM_TOP_TEN;
  uiState.battle.playSession.playerBonuses = strategy?.playerBonuses;
  uiState.battle.playSession.aiBonuses = strategy?.aiBonuses;
  playCutin.resetSession(uiState.battle.playSession);
  preloadMatchAssets({
    playerDeck,
    aiDeck,
    cardsById: state.cardsById,
    spriteMap: state.spriteMap,
    cobblemonMap: state.cobblemonMap,
    supporterMap: state.supporterMap
  });
  uiState.battle.tab = 'play';
  syncPtCgpFullscreenClass();
  renderRoute();
}

function dispatchPlayerAction(action) {
  const s = uiState.battle.playSession;
  if (!s || s.phase !== 'player_turn' || s.cur !== 0 || uiState.battle.playAiBusy || !action) return;
  if (action.targetType === 'rare_candy') {
    if (!action.rareCandyPair) {
      if (action.targets?.length === 1) {
        action = { ...action, rareCandyPair: action.targets[0] };
      } else if (action.targets?.length > 1) {
        uiState.battle.playPendingAction = action;
        uiState.battle.playActiveMenu = false;
        uiState.battle.playSelectedSlot = null;
        uiState.battle.playMenuOpen = false;
        refreshPlayView();
        return;
      }
    }
  } else if (action.targets && action.targetSlot == null) {
    if (action.targets.length === 1) {
      action = { ...action, targetSlot: action.targets[0] };
    } else if (action.targets.length > 1) {
      uiState.battle.playPendingAction = action;
      uiState.battle.playActiveMenu = false;
      uiState.battle.playSelectedSlot = null;
      uiState.battle.playMenuOpen = false;
      refreshPlayView();
      return;
    }
  }
  uiState.battle.playPendingAction = null;
  uiState.battle.playActiveMenu = false;
  uiState.battle.playSelectedSlot = null;
  uiState.battle.playMenuOpen = false;
  applyPlayAction(s, 0, action);
  const pace = processPostPlayFx(s, 0);
  const isInteractiveWait = ['need_slot_pick', 'need_choice', 'need_hand_pick', 'need_energy_pick', 'need_gust_pick', 'need_promote'].includes(s.phase);
  const isAttackBeat = pace.kind === 'attack' && !isInteractiveWait && uiState.battle.playAnimMode !== 'fast' && !prefersReducedMotion();
  const commitPlayerStep = () => {
    if (uiState.battle.playSession !== s) return;
    refreshPlayView();
    if (s.phase === 'ai_turn' && s.cur === 1) {
      runPlayAiLoop(isAttackBeat ? Math.max(240, (pace.handoff || 800) - 820) : (pace.handoff || null));
    }
  };
  if (isAttackBeat) {
    const gateGen = battleGen;
    const gateMs = s.phase === 'finished' ? 750 : Math.min(920, Math.max(680, Math.round((pace.visualMs || 860) * 0.55)));
    clearCommitGate();
    playCommitGateActive = true;
    playCommitGateTimer = setTimeout(() => {
      playCommitGateTimer = null;
      playCommitGateActive = false;
      if (gateGen !== battleGen) return;
      commitPlayerStep();
    }, gateMs);
  } else {
    commitPlayerStep();
  }
}

function syncDeckOptimizerModal(opt, deck, bindAssets = false) {
  if (!dialogEl.open || !opt || !deck || uiState.battle.optimizer !== opt) return;
  dialogBodyEl.innerHTML = renderDeckOptimizerModal({ ...opt, deck });
  if (bindAssets) {
    bindFoilEffects(dialogBodyEl);
    bindCardImageFallback(dialogBodyEl);
  }
}

async function runDeckOptimizerModal(opt, deck) {
  if (!opt || opt.running || !opt.selectedCardId || !deck) return;
  const lineup = resolveOpponentLineup(state.meta, null).selected;
  if (lineup.length < 10) { showNotice('賽事環境資料尚未就緒'); return; }

  uiState.battle.optAbortCtrl?.abort();
  const ctrl = new AbortController();
  uiState.battle.optAbortCtrl = ctrl;
  opt.running = true;
  opt.result = null;
  opt.effectiveTargetCardId = null;
  opt.progress = opt.selectedCardId === '__AUTO__'
    ? { stage: 'auto', done: 0, total: Math.max(1, deck.cards?.length || 1) }
    : { stage: 'screen', done: 0, total: state.cards.length || state.catalog?.count || 0 };
  syncDeckOptimizerModal(opt, deck, false);

  try {
    const res = await executeDeckCardOptimize({
      deck,
      targetCardId: opt.selectedCardId,
      lineup,
      modelId: opt.modelId,
      signal: ctrl.signal,
      onProgress: (info) => {
        opt.progress = info;
        if (!ctrl.signal.aborted) {
          syncDeckOptimizerModal(opt, deck, false);
        }
      }
    });
    if (!res || ctrl.signal.aborted) {
      opt.running = false;
      opt.progress = null;
      return;
    }
    opt.running = false;
    opt.progress = null;
    opt.result = res;
    if (opt.selectedCardId === '__AUTO__' && res?.targetCardId) {
      opt.effectiveTargetCardId = res.targetCardId;
    }
    syncDeckOptimizerModal(opt, deck, true);
  } catch (err) {
    opt.running = false;
    opt.progress = null;
    syncDeckOptimizerModal(opt, deck, true);
    if (!ctrl.signal.aborted) {
      showNotice(err?.message || '優化過程中斷');
    }
  }
}

async function handleAction(el) {
  const action = el.dataset.action;
  const id = el.dataset.id;

  if (action === 'inspect-card') {
    const card = state.cardsById.get(id);
    if (!card) { showNotice('卡庫尚未收錄 ' + id); return; }
    activeModalCardId = card.id;
    uiState.battle.playModal3DView = 'front';
    openModal(`${card.name} · ${card.id}`, buildCardDetailModal(card));
    mountShowcase3DModel(card);
    return;
  }

  if (action === 'toggle-modal-3d-view' || action === 'modal-3d-view') {
    const targetId = el.dataset.id || activeModalCardId;
    const card = targetId ? state.cardsById.get(targetId) : null;
    if (!card) return;
    const nextView = el.dataset.view === 'back' || el.dataset.view === 'front'
      ? el.dataset.view
      : (uiState.battle.playModal3DView === 'back' ? 'front' : 'back');
    uiState.battle.playModal3DView = nextView;
    const stageEl = dialogBodyEl.querySelector('.modal-3d-stage');
    if (showcase3dModel && stageEl?.classList.contains('has-glb-model')) {
      showcase3dModel.setView?.(nextView);
      stageEl.querySelectorAll('[data-action="toggle-modal-3d-view"], [data-action="modal-3d-view"]').forEach((btn) => {
        const isSel = btn.dataset.view === nextView;
        btn.classList.toggle('is-active', isSel);
        btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      });
      const spinBtn = stageEl.querySelector('[data-action="modal-3d-spin"]');
      if (spinBtn) {
        spinBtn.classList.remove('is-active');
        spinBtn.setAttribute('aria-pressed', 'false');
      }
      return;
    }
    openModal(`${card.name} · ${card.id}`, buildCardDetailModal(card));
    mountShowcase3DModel(card);
    return;
  }

  if (action === 'modal-3d-spin') {
    const spinning = showcase3dModel?.toggleAutoRotate?.();
    if (typeof spinning === 'boolean') {
      el.setAttribute('aria-pressed', spinning ? 'true' : 'false');
      el.classList.toggle('is-active', spinning);
    }
    return;
  }

  if (action === 'modal-3d-anim') {
    const order = ['idle', 'attack', 'recoil', 'sleep'];
    const labels = { idle: '待機', attack: '攻擊', recoil: '受擊', sleep: '睡眠' };
    const curAnim = String(el.dataset.anim || 'idle');
    const nextAnim = order[(order.indexOf(curAnim) + 1) % order.length];
    el.dataset.anim = nextAnim;
    el.textContent = labels[nextAnim];
    el.classList.toggle('is-active', nextAnim !== 'idle');
    showcase3dModel?.playAction?.(nextAnim);
    return;
  }

  if (action === 'add-card') { mutateDraftCard(id, 1); return; }
  if (action === 'remove-card') { mutateDraftCard(id, -1); return; }

  if (action === 'pick-card-variant') {
    const card = state.cardsById.get(id);
    if (!card) return;
    const mode = el.dataset.mode === 'swap-draft' ? 'swap-draft' : 'add';
    activeModalCardId = card.id;
    openModal(`${card.name} · 切換版本`, buildVariantPickerModal(card, mode), { wide: true });
    return;
  }

  if (action === 'choose-card-variant') {
    const toId = el.dataset.toId;
    const fromId = el.dataset.fromId || '';
    const keepModal = el.dataset.keepModal === '1';
    const targetCard = toId ? state.cardsById.get(toId) : null;
    if (!targetCard) return;
    const draft = state.draft || { id: crypto.randomUUID(), name: '未命名牌組', cards: [], energy: [], customOrder: false };
    const effIdx = state.effectIndex;
    const targetEk = effIdx?.keyOf(targetCard);
    const matchingIdxs = [];
    draft.cards.forEach((entry, i) => {
      if (entry.id === fromId || (targetEk && effIdx?.keyOf(entry.id) === targetEk)) matchingIdxs.push(i);
    });
    if (matchingIdxs.length > 0) {
      const firstIdx = matchingIdxs[0];
      const mergedCount = Math.min(2, matchingIdxs.reduce((s, i) => s + Number(draft.cards[i].count || 0), 0));
      draft.cards[firstIdx] = { ...draft.cards[firstIdx], id: toId, count: mergedCount };
      for (let k = matchingIdxs.length - 1; k >= 1; k--) draft.cards.splice(matchingIdxs[k], 1);
      await saveDraft(draft);
      refreshDraftPanels();
      if (currentRoute() === 'catalog') {
        const resEl = document.getElementById('catalog-results');
        if (resEl) { resEl.innerHTML = renderCatalogGridHtml(); syncCatalogLookahead(); }
      }
      showNotice(`已切換為「${targetCard.name} · ${toId}」`);
    } else {
      mutateDraftCard(toId, 1);
      showNotice(`已加入「${targetCard.name} · ${toId}」`);
    }
    if (keepModal) {
      const curCard = state.cardsById.get(activeModalCardId || toId) || targetCard;
      openModal(`${curCard.name} · ${curCard.id}`, buildCardDetailModal(curCard));
      mountShowcase3DModel(curCard);
    } else if (dialogEl.open) {
      dialogEl.close();
    }
    return;
  }

  if (action === 'move-draft-card') {
    const dir = Number(el.dataset.dir || 0);
    const cards = state.draft?.cards;
    if (!Array.isArray(cards) || !dir) return;
    const idx = cards.findIndex((c) => c.id === id);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= cards.length) return;
    const [moved] = cards.splice(idx, 1);
    cards.splice(nextIdx, 0, moved);
    state.draft.customOrder = true;
    await saveDraft(state.draft);
    refreshDraftPanels();
    return;
  }

  if (action === 'sort-draft-default') {
    if (!state.draft?.cards?.length) return;
    state.draft.cards = sortDeckEntriesPtcgpDefault(state.draft.cards, state.cardsById);
    state.draft.customOrder = false;
    await saveDraft(state.draft);
    refreshDraftPanels();
    showNotice('已依 PTCG Pocket 預設順序整理');
    return;
  }

  if (action === 'toggle-draft-energy') {
    const en = el.dataset.energy;
    const draft = state.draft;
    const exists = draft.energy.some((e) => titleCase(e) === en);
    if (exists) {
      draft.energy = draft.energy.filter((e) => titleCase(e) !== en);
    } else if (draft.energy.length >= 3) {
      showNotice('最多只能選擇 3 種能量');
      return;
    } else {
      draft.energy.push(en);
    }
    await saveDraft(draft);
    refreshDraftPanels();
    return;
  }

  if (action === 'save-draft') {
    const saved = await saveDeck({ ...state.draft, customOrder: true });
    state.draft = structuredClone(saved);
    await saveDraft(state.draft);
    showNotice(`已儲存牌組「${saved.name}」`);
    return;
  }

  if (action === 'new-draft') {
    await saveDraft({ id: crypto.randomUUID(), name: '未命名牌組', cards: [], energy: [], customOrder: false });
    refreshDraftPanels();
    if (currentRoute() === 'catalog') {
      const resEl = document.getElementById('catalog-results');
      if (resEl) { resEl.innerHTML = renderCatalogGridHtml(); syncCatalogLookahead(); }
    }
    showNotice('已清空草稿');
    return;
  }

  if (action === 'draft-to-battle') {
    const saved = await saveDeck({ ...state.draft, customOrder: true });
    state.draft = structuredClone(saved);
    await saveDraft(state.draft);
    uiState.battle.deckId = saved.id;
    location.hash = '#battle';
    return;
  }

  if (action === 'draft-to-play') {
    await saveDraft(state.draft);
    stopPlayAiLoop();
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
    uiState.battle.playInspectCardId = null;
    uiState.battle.playCoinDismissedId = null;
    uiState.battle.playSession = null;
    uiState.battle.playPendingAction = null;
    uiState.battle.playPlayerDeckId = '__draft__';
    uiState.battle.tab = 'play';
    location.hash = '#battle';
    return;
  }

  if (action === 'catalog-type') {
    const nextType = el.dataset.type || '';
    uiState.catalog.type = nextType;
    if (nextType === 'trainer') {
      if (uiState.catalog.kind === 'pokemon') uiState.catalog.kind = '';
      uiState.catalog.stage = '';
      uiState.catalog.pokeInclude = [];
      uiState.catalog.pokeExclude = [];
      uiState.catalog.pokeTagOpen = false;
      uiState.catalog.hpMin = '';
      uiState.catalog.hpMax = '';
      uiState.catalog.dmgMin = '';
      uiState.catalog.dmgMax = '';
      uiState.catalog.dmgCats = [];
      uiState.catalog.retreatMin = '';
      uiState.catalog.retreatMax = '';
    } else {
      if (nextType && uiState.catalog.kind === 'trainer') uiState.catalog.kind = '';
      if (uiState.catalog.kind !== 'trainer') uiState.catalog.subtype = '';
    }
    uiState.catalog.page = 1;
    renderRoute();
    return;
  }

  if (action === 'catalog-page') {
    uiState.catalog.page = Number(el.dataset.page || 1);
    const resEl = document.getElementById('catalog-results');
    if (resEl) { resEl.innerHTML = renderCatalogGridHtml(); syncCatalogLookahead(); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (action === 'toggle-swiss-select') {
    const sid = el.dataset.selectId || '';
    uiState.catalog.pokeTagOpen = false;
    uiState.openSelect = uiState.openSelect === sid ? null : sid;
    syncAllPickerPopovers();
    return;
  }

  if (action === 'close-swiss-select') {
    uiState.openSelect = null;
    uiState.catalog.pokeTagOpen = false;
    syncAllPickerPopovers();
    return;
  }

  if (action === 'pick-swiss-select') {
    const sid = el.dataset.selectId || '';
    const val = el.dataset.value ?? '';
    applySwissSelectValue(sid, val);
    return;
  }

  if (action === 'toggle-poke-popover') {
    uiState.openSelect = null;
    uiState.catalog.pokeTagOpen = !uiState.catalog.pokeTagOpen;
    syncAllPickerPopovers();
    return;
  }

  if (action === 'cycle-poke-tag') {
    const tagId = el.dataset.tag || '';
    if (!tagId) return;
    const f = uiState.catalog;
    const inInc = f.pokeInclude.includes(tagId);
    const inExc = f.pokeExclude.includes(tagId);
    if (!inInc && !inExc) {
      f.pokeInclude = [...f.pokeInclude, tagId];
    } else if (inInc) {
      f.pokeInclude = f.pokeInclude.filter((x) => x !== tagId);
      f.pokeExclude = [...f.pokeExclude, tagId];
    } else {
      f.pokeExclude = f.pokeExclude.filter((x) => x !== tagId);
    }
    f.page = 1;
    syncAllPickerPopovers();
    const resEl = document.getElementById('catalog-results');
    if (resEl) { resEl.innerHTML = renderCatalogGridHtml(); syncCatalogLookahead(); }
    return;
  }

  if (action === 'clear-poke-tags') {
    uiState.catalog.pokeInclude = [];
    uiState.catalog.pokeExclude = [];
    uiState.catalog.page = 1;
    syncAllPickerPopovers();
    const resEl = document.getElementById('catalog-results');
    if (resEl) { resEl.innerHTML = renderCatalogGridHtml(); syncCatalogLookahead(); }
    return;
  }

  if (action === 'pick-hp-preset') {
    const min = el.dataset.min ?? '';
    const max = el.dataset.max ?? '';
    const same = String(uiState.catalog.hpMin ?? '') === min && String(uiState.catalog.hpMax ?? '') === max;
    uiState.catalog.hpMin = same ? '' : min;
    uiState.catalog.hpMax = same ? '' : max;
    refreshCatalogAfterRangeFilter();
    return;
  }

  if (action === 'clear-hp-filter') {
    uiState.catalog.hpMin = '';
    uiState.catalog.hpMax = '';
    refreshCatalogAfterRangeFilter();
    return;
  }

  if (action === 'pick-dmg-preset') {
    const min = el.dataset.min ?? '';
    const max = el.dataset.max ?? '';
    const same = String(uiState.catalog.dmgMin ?? '') === min && String(uiState.catalog.dmgMax ?? '') === max;
    uiState.catalog.dmgMin = same ? '' : min;
    uiState.catalog.dmgMax = same ? '' : max;
    refreshCatalogAfterRangeFilter();
    return;
  }

  if (action === 'toggle-dmg-cat') {
    const cat = el.dataset.cat || '';
    if (!cat) return;
    const cur = Array.isArray(uiState.catalog.dmgCats) ? uiState.catalog.dmgCats : [];
    uiState.catalog.dmgCats = cur.includes(cat) ? cur.filter((x) => x !== cat) : [...cur, cat];
    refreshCatalogAfterRangeFilter();
    return;
  }

  if (action === 'toggle-dmg-group') {
    const grpId = el.dataset.group || '';
    const grp = ATTACK_DAMAGE_SPECIAL_GROUPS.find((g) => g.id === grpId);
    if (!grp) return;
    const grpIds = grp.options.map((o) => o.id);
    const cur = new Set(Array.isArray(uiState.catalog.dmgCats) ? uiState.catalog.dmgCats : []);
    const allIn = grpIds.every((id) => cur.has(id));
    if (allIn) {
      for (const id of grpIds) cur.delete(id);
    } else {
      for (const id of grpIds) cur.add(id);
    }
    uiState.catalog.dmgCats = [...cur];
    refreshCatalogAfterRangeFilter();
    return;
  }

  if (action === 'clear-dmg-filter') {
    uiState.catalog.dmgMin = '';
    uiState.catalog.dmgMax = '';
    uiState.catalog.dmgCats = [];
    refreshCatalogAfterRangeFilter();
    return;
  }

  if (action === 'pick-retreat-bound') {
    const bound = el.dataset.bound === 'max' ? 'max' : 'min';
    const val = el.dataset.value ?? '';
    if (bound === 'min') {
      uiState.catalog.retreatMin = String(uiState.catalog.retreatMin ?? '') === val ? '' : val;
      if (uiState.catalog.retreatMin !== '' && uiState.catalog.retreatMax !== '' && Number(uiState.catalog.retreatMin) > Number(uiState.catalog.retreatMax)) {
        uiState.catalog.retreatMax = uiState.catalog.retreatMin;
      }
    } else {
      uiState.catalog.retreatMax = String(uiState.catalog.retreatMax ?? '') === val ? '' : val;
      if (uiState.catalog.retreatMin !== '' && uiState.catalog.retreatMax !== '' && Number(uiState.catalog.retreatMax) < Number(uiState.catalog.retreatMin)) {
        uiState.catalog.retreatMin = uiState.catalog.retreatMax;
      }
    }
    refreshCatalogAfterRangeFilter();
    return;
  }

  if (action === 'pick-retreat-preset') {
    const min = el.dataset.min ?? '';
    const max = el.dataset.max ?? '';
    const same = String(uiState.catalog.retreatMin ?? '') === min && String(uiState.catalog.retreatMax ?? '') === max;
    uiState.catalog.retreatMin = same ? '' : min;
    uiState.catalog.retreatMax = same ? '' : max;
    refreshCatalogAfterRangeFilter();
    return;
  }

  if (action === 'clear-retreat-filter') {
    uiState.catalog.retreatMin = '';
    uiState.catalog.retreatMax = '';
    refreshCatalogAfterRangeFilter();
    return;
  }

  if (action === 'reset-catalog-filters') {
    uiState.openSelect = null;
    uiState.catalog = { ...uiState.catalog, q: '', set: '', type: '', kind: '', subtype: '', pokeInclude: [], pokeExclude: [], pokeTagOpen: false, stage: '', hpMin: '', hpMax: '', dmgMin: '', dmgMax: '', dmgCats: [], retreatMin: '', retreatMax: '', rarity: '', owned: '', page: 1 };
    renderRoute();
    return;
  }

  if (action === 'show-catalog-audit') {
    openModal('各系列收錄完備度', buildCatalogAuditModal());
    return;
  }

  if (action === 'open-collection-tools') {
    openModal('收藏批次管理與備份', buildCollectionToolsModal());
    return;
  }

  if (action === 'batch-collection-add1' || action === 'batch-collection-fill2' || action === 'batch-collection-clear') {
    const list = filterCatalogCards();
    const updates = list.map((c) => {
      const cur = Number(state.collection?.[c.id] || 0);
      if (action === 'batch-collection-clear') return [c.id, 0];
      if (action === 'batch-collection-fill2') return [c.id, Math.max(cur, 2)];
      return [c.id, Math.min(99, cur + 1)];
    });
    await setOwnedBatch(updates);
    const resEl = document.getElementById('catalog-results');
    if (resEl) { resEl.innerHTML = renderCatalogGridHtml(); syncCatalogLookahead(); }
    refreshDraftPanels();
    if (dialogEl.open) dialogBodyEl.innerHTML = buildCollectionToolsModal();
    showNotice(`已更新 ${updates.length} 張卡牌持有數量`);
    return;
  }

  if (action === 'toggle-missing-badges') {
    await setShowMissingBadges(!state.showMissingBadges);
    renderRoute();
    refreshDraftPanels();
    showNotice(state.showMissingBadges ? '已開啟未持有／缺卡標記' : '已隱藏未持有／缺卡標記');
    return;
  }

  if (action === 'export-full-backup') {
    await exportJsonFile(`pocket-lab-backup-${new Date().toISOString().slice(0, 10)}.json`, exportFullBackupJson(), '已匯出全部牌組與收藏備份 JSON');
    return;
  }

  if (action === 'open-account-modal') {
    openModal('帳號與雲端同步', buildAccountModal());
    return;
  }

  if (action === 'switch-auth-tab') {
    uiState.auth.mode = el.dataset.mode || 'login';
    dialogBodyEl.innerHTML = buildAccountModal();
    return;
  }

  if (action === 'cloud-google-login') {
    try {
      startGoogleSignIn();
    } catch (err) {
      showNotice(err?.message || '無法啟動 Google 登入');
    }
    return;
  }

  if (action === 'cloud-sync-now' || action === 'cloud-pull-overwrite' || action === 'cloud-push-overwrite') {
    const mode = action === 'cloud-pull-overwrite' ? 'pull' : action === 'cloud-push-overwrite' ? 'push' : 'merge';
    try {
      await syncWithCloud(mode);
      renderRoute();
      refreshDraftPanels();
      if (dialogEl.open) dialogBodyEl.innerHTML = buildAccountModal();
      showNotice(mode === 'pull' ? '已自雲端下載並套用' : mode === 'push' ? '已上傳覆蓋雲端備份' : '雲端雙向同步完成');
    } catch (err) {
      showNotice(err?.message || '雲端同步失敗');
    }
    return;
  }

  if (action === 'cloud-signout') {
    await signOutAccount();
    state.cloudSession = null;
    state.cloudSyncState = 'idle';
    state.cloudSyncMessage = '';
    updateChrome(currentRoute());
    if (dialogEl.open) dialogBodyEl.innerHTML = buildAccountModal();
    showNotice('已登出帳號（本機資料保留）');
    return;
  }

  if (action === 'cloud-clear-override') {
    saveCloudOverride('', '');
    if (dialogEl.open) dialogBodyEl.innerHTML = buildAccountModal();
    showNotice('已清除本機連線設定');
    return;
  }

  if (action === 'own-delta') {
    const next = Math.max(0, (state.collection[id] || 0) + Number(el.dataset.delta || 0));
    await setOwnedCount(id, next);
    const valEl = document.getElementById('modal-own-val');
    if (valEl) valEl.textContent = String(next);
    if (currentRoute() === 'catalog') {
      const resEl = document.getElementById('catalog-results');
      if (resEl) { resEl.innerHTML = renderCatalogGridHtml(); syncCatalogLookahead(); }
    }
    refreshDraftPanels();
    return;
  }

  if (action === 'select-deck') {
    state.selectedDeckId = id;
    renderRoute();
    return;
  }

  if (action === 'create-empty-deck') {
    const created = await saveDeck({ id: crypto.randomUUID(), name: `新牌組 ${state.decks.length + 1}`, cards: [], energy: ['Fire'] });
    state.selectedDeckId = created.id;
    renderRoute();
    return;
  }

  if (action === 'import-deck-trigger') {
    importInputEl.value = '';
    importInputEl.click();
    return;
  }

  if (action === 'open-qr-import') {
    stopQrCamera();
    uiState.qrImport = {
      open: true,
      scanning: false,
      decoding: false,
      statusText: '',
      error: '',
      result: null,
      rawText: ''
    };
    openModal('掃碼匯入遊戲牌組', buildQrImportModal());
    ensureQrEntityMap().catch(() => null);
    loadQrModule().catch(() => null);
    return;
  }

  if (action === 'qr-start-camera') {
    await startQrCameraScan();
    return;
  }

  if (action === 'qr-stop-camera') {
    stopQrCamera();
    uiState.qrImport.statusText = '';
    refreshQrImportModal();
    return;
  }

  if (action === 'qr-pick-image') {
    if (qrImageInputEl) {
      qrImageInputEl.value = '';
      qrImageInputEl.click();
    }
    return;
  }

  if (action === 'qr-parse-text') {
    const raw = document.getElementById('qr-raw-code-input')?.value?.trim() || '';
    uiState.qrImport.rawText = raw;
    if (!raw) {
      uiState.qrImport.error = '請先貼上遊戲卡組代碼';
      refreshQrImportModal();
      return;
    }
    try {
      await applyDecodedQrPayload(raw);
    } catch (err) {
      uiState.qrImport.error = err?.message || '代碼解析失敗';
      refreshQrImportModal();
    }
    return;
  }

  if (action === 'qr-reset') {
    stopQrCamera();
    uiState.qrImport.result = null;
    uiState.qrImport.error = '';
    uiState.qrImport.statusText = '';
    uiState.qrImport.decoding = false;
    refreshQrImportModal();
    return;
  }

  if (action === 'qr-confirm-save' || action === 'qr-confirm-battle') {
    const res = uiState.qrImport.result;
    if (!res?.cards?.length) return;
    const customName = document.getElementById('qr-deck-name-input')?.value?.trim() || res.name || '掃碼匯入牌組';
    const saved = await saveDeck({
      id: crypto.randomUUID(),
      name: customName.slice(0, 150),
      cards: res.cards,
      energy: res.energy,
      customOrder: true
    });
    state.selectedDeckId = saved.id;
    uiState.qrImport.open = false;
    uiState.qrImport.result = null;
    if (dialogEl.open) dialogEl.close();
    if (action === 'qr-confirm-battle') {
      uiState.battle.deckId = saved.id;
      location.hash = '#battle';
    } else {
      if (currentRoute() !== 'decks') location.hash = '#decks';
      else renderRoute();
    }
    showNotice(`已將「${saved.name}」加入我的牌組`);
    return;
  }

  if (action === 'export-deck-qr') {
    const d = state.decks.find((x) => x.id === id);
    if (!d) return;
    try {
      const [qrMod, entityMap] = await Promise.all([loadQrModule(), ensureQrEntityMap()]);
      if (!entityMap) throw Error('無法載入卡牌代碼對照表');
      const qrRes = qrMod.encodeDeckToGameQr(d, entityMap, state.cardsById);
      lastQrExport = { deck: d, qrRes };
      openModal(`遊戲二維碼 · ${d.name}`, buildQrExportModal(d, qrRes));
    } catch (err) {
      showNotice(err?.message || '產生遊戲二維碼失敗');
    }
    return;
  }

  if (action === 'qr-download-png') {
    if (!lastQrExport?.qrRes?.payload) return;
    try {
      const qrMod = await loadQrModule();
      const dataUrl = qrMod.renderDeckQrToPngDataUrl(lastQrExport.qrRes.payload, { size: 520 });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${(lastQrExport.deck?.name || 'pocket-deck').replace(/[\\/:*?"<>|]/g, '_')}-qr.png`;
      a.click();
      showNotice('已下載遊戲卡組二維碼圖片');
    } catch (err) {
      showNotice(err?.message || '下載圖片失敗');
    }
    return;
  }

  if (action === 'qr-copy-code') {
    const val = document.getElementById('qr-export-code-val')?.value || lastQrExport?.qrRes?.payload || '';
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      showNotice('已複製遊戲卡組代碼');
    } catch {
      const inp = document.getElementById('qr-export-code-val');
      if (inp) { inp.select(); document.execCommand?.('copy'); }
      showNotice('已選取卡組代碼');
    }
    return;
  }

  if (action === 'export-deck') {
    const d = state.decks.find((x) => x.id === id);
    if (!d) return;
    const payload = {
      name: d.name,
      cards: d.cards,
      energy: d.energy,
      ...(d.featuredPokemon?.length ? { featuredPokemon: d.featuredPokemon } : {}),
      ...(d.customOrder ? { customOrder: true } : {})
    };
    await exportJsonFile(
      `${d.name.replace(/[\\/:*?"<>|]/g, '_')}.json`,
      JSON.stringify(payload, null, 2),
      '已匯出牌組 JSON'
    );
    return;
  }

  if (action === 'duplicate-deck') {
    const d = state.decks.find((x) => x.id === id);
    if (!d) return;
    const copy = await saveDeck({ ...structuredClone(d), id: crypto.randomUUID(), name: d.name + ' (複本)', customOrder: true });
    state.selectedDeckId = copy.id;
    renderRoute();
    showNotice('已複製牌組');
    return;
  }

  if (action === 'load-to-draft') {
    const d = state.decks.find((x) => x.id === id);
    if (!d) return;
    await saveDraft(structuredClone(d));
    location.hash = '#catalog';
    showNotice('已載入圖鑑草稿');
    return;
  }

  if (action === 'delete-deck') {
    await deleteDeck(id);
    renderRoute();
    showNotice('已刪除牌組');
    return;
  }

  if (action === 'deck-to-battle') {
    if (dialogEl.open) dialogEl.close();
    uiState.battle.deckId = id;
    location.hash = '#battle';
    return;
  }

  if (action === 'deck-to-play') {
    if (dialogEl.open) dialogEl.close();
    stopPlayAiLoop();
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
    uiState.battle.playInspectCardId = null;
    uiState.battle.playCoinDismissedId = null;
    uiState.battle.playSession = null;
    uiState.battle.playPendingAction = null;
    uiState.battle.playPlayerDeckId = id;
    uiState.battle.tab = 'play';
    location.hash = '#battle';
    return;
  }

  if (action === 'toggle-draft-pokemon') {
    const slug = el.dataset.slug;
    if (!state.draft || !slug) return;
    if (toggleFeaturedSlugOnDeck(state.draft, slug)) {
      await saveDraft(state.draft);
      refreshDraftPanels();
    }
    return;
  }

  if (action === 'reset-draft-pokemon') {
    if (!state.draft) return;
    state.draft.featuredPokemon = [];
    await saveDraft(state.draft);
    refreshDraftPanels();
    showNotice('已恢復自動推薦代表寶可夢');
    return;
  }

  if (action === 'set-decks-view') {
    uiState.decks.view = el.dataset.view || 'showcase';
    renderRoute();
    return;
  }

  if (action === 'feature-deck') {
    const next = state.featuredDeckId === id ? null : id;
    await setFeaturedDeck(next);
    renderRoute();
    showNotice(next ? '已設為首頁牌桌陳列' : '已取消首頁陳列指定');
    return;
  }

  if (action === 'open-deck-optimizer') {
    const deck = state.decks.find((d) => d.id === id)
      || state.decks.find((d) => d.id === uiState.battle.deckId)
      || state.decks[0];
    if (!deck) { showNotice('請先選擇一套牌組'); return; }
    const issues = state.cardsMissing ? [] : validateDeck(deck, state.cardsById);
    if (issues.length > 0) { showNotice(issues[0]); return; }
    uiState.battle.optAbortCtrl?.abort();
    const fallbackModelId = isAndroidOrMobileEnv()
      ? (state.modelManifest?.mobileDefaultModelId || 'lite-1m5q')
      : (state.modelManifest?.defaultModelId || 'v3');
    const defaultModelId = (currentRoute() === 'battle' && uiState.battle.modelId)
      ? uiState.battle.modelId
      : (uiState.battle.optModelId || uiState.battle.modelId || fallbackModelId);
    uiState.battle.optModelId = defaultModelId;
    const firstCardId = deck.cards?.[0]?.id || '__AUTO__';
    uiState.battle.optimizer = {
      deckId: deck.id,
      modelId: defaultModelId,
      selectedCardId: firstCardId,
      effectiveTargetCardId: null,
      running: false,
      progress: null,
      result: null
    };
    openModal('牌組 AI 優化', renderDeckOptimizerModal({ ...uiState.battle.optimizer, deck }), { wide: true });
    return;
  }

  if (action === 'select-optimize-model') {
    const opt = uiState.battle.optimizer;
    if (!opt || opt.running) return;
    opt.modelId = el.dataset.modelId || 'v3';
    uiState.battle.optModelId = opt.modelId;
    const deck = state.decks.find((d) => d.id === opt.deckId);
    syncDeckOptimizerModal(opt, deck, true);
    return;
  }

  if (action === 'select-optimize-card') {
    const opt = uiState.battle.optimizer;
    if (!opt || opt.running) return;
    opt.selectedCardId = el.dataset.cardId || '';
    opt.effectiveTargetCardId = null;
    opt.result = null;
    const deck = state.decks.find((d) => d.id === opt.deckId);
    syncDeckOptimizerModal(opt, deck, true);
    return;
  }

  if (action === 'reset-deck-optimize') {
    const opt = uiState.battle.optimizer;
    if (!opt) return;
    uiState.battle.optAbortCtrl?.abort();
    opt.running = false;
    opt.progress = null;
    opt.result = null;
    opt.effectiveTargetCardId = null;
    const deck = state.decks.find((d) => d.id === opt.deckId);
    syncDeckOptimizerModal(opt, deck, true);
    return;
  }

  if (action === 'cancel-deck-optimize') {
    uiState.battle.optAbortCtrl?.abort();
    const opt = uiState.battle.optimizer;
    if (opt) {
      opt.running = false;
      opt.progress = null;
      const deck = state.decks.find((d) => d.id === opt.deckId);
      syncDeckOptimizerModal(opt, deck, true);
    }
    showNotice('已取消優化');
    return;
  }

  if (action === 'start-deck-optimize') {
    const opt = uiState.battle.optimizer;
    if (!opt || opt.running || !opt.selectedCardId) return;
    const deck = state.decks.find((d) => d.id === opt.deckId);
    if (!deck) { showNotice('找不到目標牌組'); return; }
    await runDeckOptimizerModal(opt, deck);
    return;
  }

  if (action === 'rerun-deck-optimize') {
    const opt = uiState.battle.optimizer;
    if (!opt || opt.running) return;
    const deck = state.decks.find((d) => d.id === opt.deckId);
    if (!deck) { showNotice('找不到目標牌組'); return; }
    opt.selectedCardId = opt.selectedCardId || opt.result?.targetCardId || deck.cards?.[0]?.id;
    await runDeckOptimizerModal(opt, deck);
    return;
  }

  if (action === 'apply-deck-optimize') {
    const opt = uiState.battle.optimizer;
    const newId = el.dataset.newId;
    const mode = el.dataset.mode || 'replace';
    if (!opt || !newId) return;
    const deck = state.decks.find((d) => d.id === opt.deckId);
    if (!deck) { showNotice('找不到目標牌組'); return; }
    const replaceTargetId = (opt.selectedCardId && opt.selectedCardId !== '__AUTO__')
      ? opt.selectedCardId
      : (opt.result?.targetCardId || opt.effectiveTargetCardId);
    if (!replaceTargetId) { showNotice('找不到欲替換的目標卡牌'); return; }
    try {
      const nextDeck = replaceDeckCardOnce(deck, replaceTargetId, newId, state.cardsById);
      nextDeck.cards = sortDeckEntriesPtcgpDefault(nextDeck.cards, state.cardsById);
      nextDeck.featuredPokemon = resolveFeaturedPokemon(nextDeck, state.cardsById, state.spriteMap).map((x) => x.slug);
      nextDeck.customOrder = true;
      const newCardName = state.cardsById.get(newId)?.name || newId;
      if (mode === 'copy') {
        const copied = await saveDeck({
          ...nextDeck,
          id: crypto.randomUUID(),
          name: `${deck.name} (AI 優化)`
        });
        state.selectedDeckId = copied.id;
        uiState.battle.deckId = copied.id;
        uiState.battle.activeRunId = null;
        if (dialogEl.open) dialogEl.close();
        renderRoute();
        showNotice(`已另存為「${copied.name}」（換入 ${newCardName}）`);
      } else {
        await saveDeck(nextDeck);
        uiState.battle.activeRunId = null;
        if (dialogEl.open) dialogEl.close();
        renderRoute();
        showNotice(`已替換為「${newCardName}」並儲存牌組`);
      }
    } catch (err) {
      showNotice('無法替換：' + (err?.message || '不符合牌組規則'));
    }
    return;
  }

  if (action === 'open-deck-showcase') {
    const d = state.decks.find((x) => x.id === id);
    if (!d) return;
    openModal(`牌組陳列預覽 · ${d.name}`, buildDeckShowcaseModal(d, { battleDeckId: d.id }), { wide: true });
    return;
  }

  if (action === 'open-draft-showcase') {
    openModal(`草稿陳列預覽 · ${state.draft.name}`, buildDeckShowcaseModal(state.draft, { saveDraftButton: true }), { wide: true });
    return;
  }

  if (action === 'open-meta-showcase') {
    const entry = (state.meta?.entries || []).find((e) => e.id === id);
    if (!entry?.representative) return;
    const deck = {
      name: entry.name,
      cards: sortDeckEntriesPtcgpDefault(entry.representative.cards, state.cardsById),
      energy: entry.representative.energy || []
    };
    openModal(`賽事代表陳列 · ${entry.name}`, buildDeckShowcaseModal(deck, { cloneMetaId: entry.id }), { wide: true });
    return;
  }

  if (action === 'inspect-meta') {
    const entry = (state.meta?.entries || []).find((e) => e.id === id);
    if (!entry) return;
    openModal(entry.name, buildMetaDetailModal(entry));
    return;
  }

  if (action === 'clone-meta-deck') {
    const entry = (state.meta?.entries || []).find((e) => e.id === id);
    if (!entry?.representative) return;
    const autoFeatured = resolveFeaturedPokemon(entry.representative, state.cardsById, state.spriteMap).map((x) => x.slug);
    const created = await saveDeck({
      id: crypto.randomUUID(),
      name: `${entry.name} (賽事代表)`,
      cards: sortDeckEntriesPtcgpDefault(entry.representative.cards, state.cardsById),
      energy: structuredClone(entry.representative.energy),
      featuredPokemon: autoFeatured,
      customOrder: true
    });
    if (dialogEl.open) dialogEl.close();
    showNotice(`已複製「${created.name}」到我的牌組`);
    return;
  }

  if (action === 'meta-sort') {
    uiState.meta.sort = el.dataset.sort || 'count';
    uiState.meta.page = 1;
    renderRoute();
    return;
  }

  if (action === 'meta-page') {
    uiState.meta.page = Number(el.dataset.page || 1);
    renderRoute();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  if (action === 'load-full-meta') {
    showNotice('正在載入完整 537 原型環境資料…');
    await ensureFullMeta();
    renderRoute();
    showNotice('已載入全部原型與賽事明細');
    return;
  }

  if (action === 'battle-tab') {
    const nextTab = el.dataset.tab === 'play'
      ? 'play'
      : (el.dataset.tab === 'my-duel' ? 'my-duel' : 'meta');
    if (nextTab !== 'play') {
      cancelPlayTraining();
      stopPlayAiLoop();
      uiState.battle.playMenuOpen = false;
      uiState.battle.playActiveMenu = false;
      uiState.battle.playSelectedSlot = null;
    }
    uiState.battle.tab = nextTab;
    syncPtCgpFullscreenClass();
    renderRoute();
    if (nextTab === 'play' && uiState.battle.playSession?.phase === 'ai_turn' && uiState.battle.playSession?.cur === 1) {
      runPlayAiLoop();
    }
    return;
  }

  if (action === 'swap-custom-duel-decks') {
    if (uiState.battle.duelRunning) return;
    const prevA = uiState.battle.duelDeckAId;
    uiState.battle.duelDeckAId = uiState.battle.duelDeckBId;
    uiState.battle.duelDeckBId = prevA;
    renderRoute();
    return;
  }

  if (action === 'quick-load-meta-deck-pair') {
    const entries = (state.meta?.entries || []).filter((e) => e.representative?.cards?.length);
    if (!entries.length) { showNotice('目前無可用的賽事代表牌組'); return; }
    const createdIds = [];
    for (const idx of [0, 1]) {
      const entry = entries[idx];
      if (!entry?.representative) continue;
      if (state.decks.length >= 2 && idx === 1) break;
      const autoFeatured = resolveFeaturedPokemon(entry.representative, state.cardsById, state.spriteMap).map((x) => x.slug);
      const rankLabel = idx === 0 ? '榜首代表' : '亞軍代表';
      const created = await saveDeck({
        id: crypto.randomUUID(),
        name: `${entry.name} (${rankLabel})`,
        cards: sortDeckEntriesPtcgpDefault(entry.representative.cards, state.cardsById),
        energy: structuredClone(entry.representative.energy),
        featuredPokemon: autoFeatured,
        customOrder: true
      });
      createdIds.push(created.id);
    }
    if (createdIds.length >= 2) {
      uiState.battle.duelDeckAId = createdIds[0];
      uiState.battle.duelDeckBId = createdIds[1];
    } else if (createdIds.length === 1) {
      if (!uiState.battle.duelDeckAId) uiState.battle.duelDeckAId = state.decks[0]?.id || createdIds[0];
      uiState.battle.duelDeckBId = createdIds[0];
    }
    renderRoute();
    showNotice('已匯入熱門牌組供 GTG 互打測試');
    return;
  }

  if (action === 'start-custom-duel') {
    if (uiState.battle.duelRunning || uiState.battle.running) return;
    const deckA = state.decks.find((d) => d.id === uiState.battle.duelDeckAId) || state.decks[0];
    const deckB = state.decks.find((d) => d.id === uiState.battle.duelDeckBId) || state.decks[1] || deckA;
    if (!deckA || !deckB) { showNotice('請先選擇兩副已儲存的牌組'); return; }
    if (!state.engineReady) { showNotice('對戰模擬功能尚未就緒'); return; }

    if (state.runtimeFn) {
      const coverIds = [...(deckA.cards || []).map((c) => c.id), ...(deckB.cards || []).map((c) => c.id)];
      ensureCardCoverage(coverIds);
    }
    const duelModelId = uiState.battle.duelModelId || 'gtg-elite-lite';
    const gtgModel = state.modelsById.get(duelModelId) || state.modelsById.get('gtg-elite-lite') || getSelectedBattleModel();
    const baseWeights = gtgModel?.weights || state.modelInfo?.weights || Array(22).fill(0);
    const gtgProfile = resolveModelSimProfile(gtgModel || { id: duelModelId });

    uiState.battle.duelAbortCtrl?.abort();
    const ctrl = new AbortController();
    uiState.battle.duelAbortCtrl = ctrl;
    uiState.battle.duelRunning = true;
    uiState.battle.duelProgress = {
      running: true,
      deckAName: deckA.name,
      deckBName: deckB.name,
      round: 0,
      frac: 0.05,
      history: []
    };
    renderRoute();

    try {
      const duelRes = await executeCustomDeckGtgDuel({
        deckA,
        deckB,
        baseWeights,
        simProfile: gtgProfile,
        signal: ctrl.signal,
        onProgress: (info) => {
          if (ctrl.signal.aborted) return;
          uiState.battle.duelProgress = {
            running: true,
            deckAName: deckA.name,
            deckBName: deckB.name,
            ...info
          };
          const area = document.getElementById('custom-duel-report-area');
          if (area) {
            area.innerHTML = renderCustomDuelReport(null, uiState.battle.duelProgress, { canReplay: state.engineReady });
          }
        }
      });
      if (!duelRes || ctrl.signal.aborted) {
        showNotice('已取消牌組互打模擬');
      } else {
        uiState.battle.duelResult = duelRes;
        showNotice(`已完成「${deckA.name}」vs「${deckB.name}」GTG 互打測試`);
      }
    } catch (err) {
      showNotice(err?.message || '牌組互打模擬失敗');
    } finally {
      uiState.battle.duelRunning = false;
      uiState.battle.duelProgress = null;
      renderRoute();
    }
    return;
  }

  if (action === 'cancel-custom-duel') {
    uiState.battle.duelAbortCtrl?.abort();
    uiState.battle.duelRunning = false;
    uiState.battle.duelProgress = null;
    renderRoute();
    showNotice('已取消牌組互打模擬');
    return;
  }

  if (action === 'reset-custom-duel') {
    uiState.battle.duelResult = null;
    uiState.battle.duelProgress = null;
    renderRoute();
    showNotice('已清空本次互打紀錄');
    return;
  }

  if (action === 'play-set-first') {
    if (uiState.battle.playTrainRunning) return;
    uiState.battle.playFirstMode = el.dataset.mode === '0' ? '0' : (el.dataset.mode === '1' ? '1' : 'random');
    renderRoute();
    return;
  }

  if (action === 'play-set-anim') {
    const mode = normalizePlayAnimMode(el.dataset.mode);
    uiState.battle.playAnimMode = mode;
    if (mode === 'fast') playCutin.clear();
    try { localStorage.setItem(PLAY_ANIM_STORAGE_KEY, mode); } catch {}
    renderRoute();
    return;
  }

  if (action === 'start-play-strategy-train' || action === 'start-play-match') {
    const b = uiState.battle;
    if (b.playTrainRunning || b.running || b.duelRunning || b.playSession) return;
    if (!state.engineReady) { showNotice('對戰尚未就緒'); return; }
    const plan = resolvePlayPlan();
    if (plan.issue) { showNotice(plan.issue); return; }
    if (el.dataset.retrain) {
      for (const { key } of plan.targets) delete b.playStrategies[key];
      savePlayStrategies();
    } else if (plan.complete) {
      startPreparedMatch(plan);
      return;
    }

    const ctrl = new AbortController();
    b.playAbortCtrl = ctrl;
    b.playTrainRunning = true;
    let prepared = false;
    try {
      prepared = await preparePlayStrategies({
        playerDeck: structuredClone(plan.playerDeck),
        targets: plan.targets,
        strategies: b.playStrategies,
        onTrained: savePlayStrategies,
        signal: ctrl.signal,
        onProgress: progress => {
          const changed = progress.rank !== b.playTrainProgress?.rank;
          b.playTrainProgress = progress;
          if (changed) renderRoute();
          else {
            const area = document.getElementById('play-train-progress-area');
            if (area) area.innerHTML = renderPlayTrainProgress(progress);
          }
        }
      });
    } catch {
      if (!ctrl.signal.aborted) showNotice('對手訓練中斷，請重試');
    } finally {
      if (b.playAbortCtrl === ctrl) {
        b.playAbortCtrl = null;
        b.playTrainRunning = false;
        b.playTrainProgress = null;
      }
    }
    if (ctrl.signal.aborted) return;
    const current = resolvePlayPlan();
    if (prepared && current.complete && currentRoute() === 'battle' && b.tab === 'play'
      && current.targets.length === plan.targets.length
      && current.targets.every((t, i) => t.key === plan.targets[i].key)) {
      startPreparedMatch(current);
    } else {
      if (prepared) showNotice('牌組或環境已更新，請重新確認對手');
      renderRoute();
    }
    return;
  }

  if (action === 'cancel-play-train') {
    cancelPlayTraining();
    renderRoute();
    showNotice('已取消訓練');
    return;
  }

  if (action === 'play-setup-card') {
    const s = uiState.battle.playSession;
    const uid = Number(el.dataset.uid);
    if (!s || s.phase !== 'setup') return;
    uiState.battle.playMenuOpen = false;
    const onActive = s.board[0][0]?.occ && s.board[0][0].card.uid === uid;
    const onBench = s.board[0].some((x, idx) => idx > 0 && x.occ && x.card.uid === uid);
    if (onActive) {
      playerSetupReturnToHand(s, 0);
    } else if (onBench) {
      playerSetupToggleBench(s, uid);
    } else if (!s.board[0][0].occ) {
      playerSetupSetActive(s, uid);
    } else if ([1, 2, 3].some((k) => !s.board[0][k].occ)) {
      playerSetupToggleBench(s, uid);
    } else {
      playerSetupSetActive(s, uid);
    }
    refreshPlayView();
    return;
  }

  if (action === 'play-setup-auto') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'setup') return;
    uiState.battle.playMenuOpen = false;
    autoSetupPlayer(s);
    refreshPlayView();
    return;
  }

  if (action === 'play-setup-confirm') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'setup') return;
    uiState.battle.playMenuOpen = false;
    if (!confirmPlayerSetup(s)) {
      showNotice('請先選擇 1 隻基礎寶可夢作為首發');
      return;
    }
    refreshPlayView();
    if (s.phase === 'ai_turn' && s.cur === 1) runPlayAiLoop();
    return;
  }

  if (action === 'play-hand-card') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'player_turn' || s.cur !== 0 || uiState.battle.playAiBusy) return;
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
    const uid = Number(el.dataset.uid);
    const acts = getLegalActions(s, 0).filter((a) => a.uid === uid);
    if (!acts.length) return;
    if (acts.length > 1 && acts.every((a) => a.kind === 'evolve')) {
      uiState.battle.playPendingAction = {
        kind: 'pick_evolve_slot',
        card: acts[0].card,
        label: `選擇進化目標：${acts[0].card.name}`,
        targets: acts.map((a) => a.boardSlot),
        variantsBySlot: Object.fromEntries(acts.map((a) => [a.boardSlot, a]))
      };
      refreshPlayView();
      return;
    }
    dispatchPlayerAction(acts[0]);
    return;
  }

  if (action === 'play-start-attach') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'player_turn' || s.cur !== 0 || uiState.battle.playAiBusy) return;
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
    const acts = getLegalActions(s, 0).filter((a) => a.kind === 'attach_energy');
    if (!acts.length) return;
    if (acts.length === 1) {
      dispatchPlayerAction(acts[0]);
    } else {
      uiState.battle.playPendingAction = {
        kind: 'attach_energy_pick',
        label: `請選擇附著 [${ENERGY_ZH[s.turnEnergyType] || ''}] 能量的寶可夢`
      };
      refreshPlayView();
    }
    return;
  }

  if (action === 'play-run-action') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'player_turn' || s.cur !== 0 || uiState.battle.playAiBusy) return;
    uiState.battle.playMenuOpen = false;
    const key = el.dataset.key;
    const act = getLegalActions(s, 0).find((a) => a.key === key);
    if (act) dispatchPlayerAction(act);
    return;
  }

  if (action === 'play-run-recommended') {
    uiState.battle.playMenuOpen = false;
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'player_turn' || s.cur !== 0 || uiState.battle.playAiBusy) {
      refreshPlayView();
      return;
    }
    const rec = getRecommendedAction(s, 0, s.playerWeights);
    if (rec) dispatchPlayerAction(rec);
    else refreshPlayView();
    return;
  }

  if (action === 'play-pick-target') {
    const s = uiState.battle.playSession;
    const pending = uiState.battle.playPendingAction;
    if (!s || !pending) return;
    uiState.battle.playMenuOpen = false;
    const slotIdx = Number(el.dataset.slot);
    if (pending.kind === 'attach_energy_pick') {
      const act = getLegalActions(s, 0).find((a) => a.kind === 'attach_energy' && a.boardSlot === slotIdx);
      if (act) dispatchPlayerAction(act);
      return;
    }
    if (pending.kind === 'pick_evolve_slot' || pending.kind === 'retreat_pick') {
      const act = pending.variantsBySlot?.[slotIdx];
      if (act) dispatchPlayerAction(act);
      return;
    }
    dispatchPlayerAction({ ...pending, targetSlot: slotIdx });
    return;
  }

  if (action === 'play-pick-rare-candy') {
    const pending = uiState.battle.playPendingAction;
    if (!pending || pending.targetType !== 'rare_candy') return;
    uiState.battle.playMenuOpen = false;
    const pair = pending.targets?.[Number(el.dataset.idx)];
    if (pair) dispatchPlayerAction({ ...pending, rareCandyPair: pair });
    return;
  }

  if (action === 'play-cancel-target') {
    uiState.battle.playMenuOpen = false;
    uiState.battle.playPendingAction = null;
    refreshPlayView();
    return;
  }

  if (action === 'play-promote') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'need_promote') return;
    uiState.battle.playMenuOpen = false;
    if (resolvePromoteChoice(s, Number(el.dataset.slot))) {
      const pace = processPostPlayFx(s, 0);
      refreshPlayView();
      if (s.phase === 'ai_turn' && s.cur === 1) runPlayAiLoop(pace.handoff || null);
    }
    return;
  }

  if (action === 'play-gust') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'need_gust_pick') return;
    uiState.battle.playMenuOpen = false;
    if (resolveGustChoice(s, Number(el.dataset.slot))) {
      const pace = processPostPlayFx(s, 0);
      refreshPlayView();
      if (s.phase === 'ai_turn' && s.cur === 1) runPlayAiLoop(pace.handoff || null);
    }
    return;
  }

  if (action === 'play-pick-energy') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'need_energy_pick') return;
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
    if (applyPlayerEnergyPick(s, Number(el.dataset.slot))) {
      const pace = processPostPlayFx(s, 0);
      refreshPlayView();
      if (s.phase === 'ai_turn' && s.cur === 1) runPlayAiLoop(pace.handoff || null);
    }
    return;
  }

  if (action === 'play-pick-hand') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'need_hand_pick') return;
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
    if (applyPlayerHandPick(s, Number(el.dataset.uid))) {
      const pace = processPostPlayFx(s, 0);
      refreshPlayView();
      if (s.phase === 'ai_turn' && s.cur === 1) runPlayAiLoop(pace.handoff || null);
    }
    return;
  }

  if (action === 'play-finish-hand-pick') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'need_hand_pick') return;
    uiState.battle.playMenuOpen = false;
    if (finishPlayerHandPick(s)) {
      const pace = processPostPlayFx(s, 0);
      refreshPlayView();
      if (s.phase === 'ai_turn' && s.cur === 1) runPlayAiLoop(pace.handoff || null);
    }
    return;
  }

  if (action === 'play-pick-choice') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'need_choice') return;
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
    if (applyPlayerChoice(s, el.dataset.choiceId)) {
      const pace = processPostPlayFx(s, 0);
      refreshPlayView();
      if (s.phase === 'ai_turn' && s.cur === 1) runPlayAiLoop(pace.handoff || null);
    }
    return;
  }

  if (action === 'play-pick-slot') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'need_slot_pick') return;
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
    if (applyPlayerSlotPick(s, Number(el.dataset.side), Number(el.dataset.slot))) {
      const pace = processPostPlayFx(s, 0);
      refreshPlayView();
      if (s.phase === 'ai_turn' && s.cur === 1) runPlayAiLoop(pace.handoff || null);
    }
    return;
  }

  if (action === 'play-finish-slot-pick') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'need_slot_pick') return;
    uiState.battle.playMenuOpen = false;
    if (finishPlayerSlotPick(s)) {
      const pace = processPostPlayFx(s, 0);
      refreshPlayView();
      if (s.phase === 'ai_turn' && s.cur === 1) runPlayAiLoop(pace.handoff || null);
    }
    return;
  }

  if (action === 'play-sfx-toggle') {
    const nextMuted = Boolean(sfx.toggleMuted?.());
    uiState.battle.playSfxMuted = nextMuted;
    if (!nextMuted) safeSfx('playUiClick');
    refreshPlayView();
    return;
  }

  if (action === 'play-end-peek') {
    uiState.battle.playResultPeeking = !uiState.battle.playResultPeeking;
    safeSfx('playUiClick');
    refreshPlayView();
    return;
  }

  if (action === 'play-dismiss-coin') {
    clearPlayCoinTimer();
    uiState.battle.playCoinDismissedId = Number(el.dataset.coinId || 0);
    safeSfx('playUiClick');
    refreshPlayView();
    return;
  }

  if (action === 'toggle-fullscreen') {
    setSiteFullscreen(!document.body.classList.contains('is-site-fullscreen'));
    if (uiState.battle.playMenuOpen) {
      uiState.battle.playMenuOpen = false;
      refreshPlayView();
    }
    return;
  }

  if (action === 'play-toggle-3d') {
    const nextMode = !(uiState.battle.play3DMode !== false);
    uiState.battle.play3DMode = nextMode;
    uiState.battle.playMenuOpen = false;
    try { localStorage.setItem('pocketlab.play3d.mode', nextMode ? '1' : '0'); } catch {}
    refreshPlayView();
    return;
  }

  if (action === 'play-toggle-anim') {
    const nextAnim = uiState.battle.playAnimMode === 'fast' ? 'anim' : 'fast';
    uiState.battle.playAnimMode = nextAnim;
    uiState.battle.playMenuOpen = false;
    if (nextAnim === 'fast') playCutin.clear();
    try { localStorage.setItem(PLAY_ANIM_STORAGE_KEY, nextAnim); } catch {}
    refreshPlayView();
    return;
  }

  if (action === 'play-toggle-menu') {
    uiState.battle.playMenuOpen = !uiState.battle.playMenuOpen;
    refreshPlayView();
    return;
  }

  if (action === 'play-toggle-hint') {
    uiState.battle.playMenuOpen = false;
    uiState.battle.playShowHint = !uiState.battle.playShowHint;
    refreshPlayView();
    return;
  }

  if (action === 'play-toggle-drawer') {
    uiState.battle.playMenuOpen = false;
    uiState.battle.playShowDrawer = !uiState.battle.playShowDrawer;
    refreshPlayView();
    return;
  }

  if (action === 'play-toggle-active-menu') {
    uiState.battle.playMenuOpen = false;
    const open = !(uiState.battle.playActiveMenu || uiState.battle.playSelectedSlot === 0);
    uiState.battle.playActiveMenu = open;
    uiState.battle.playSelectedSlot = open ? 0 : null;
    refreshPlayView();
    return;
  }

  if (action === 'play-open-slot-menu') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'player_turn' || s.cur !== 0 || uiState.battle.playAiBusy) return;
    const slotIdx = Number(el.dataset.slot);
    if (!Number.isInteger(slotIdx) || slotIdx < 0 || slotIdx > 3 || !s.board[0][slotIdx]?.occ) return;
    uiState.battle.playMenuOpen = false;
    const curSelected = uiState.battle.playSelectedSlot != null
      ? Number(uiState.battle.playSelectedSlot)
      : (uiState.battle.playActiveMenu ? 0 : null);
    if (curSelected === slotIdx) {
      uiState.battle.playSelectedSlot = null;
      uiState.battle.playActiveMenu = false;
    } else {
      uiState.battle.playSelectedSlot = slotIdx;
      uiState.battle.playActiveMenu = slotIdx === 0;
    }
    refreshPlayView();
    return;
  }

  if (action === 'play-close-active-menu') {
    if (uiState.battle.playActiveMenu || uiState.battle.playSelectedSlot != null) {
      uiState.battle.playActiveMenu = false;
      uiState.battle.playSelectedSlot = null;
      refreshPlayView();
    }
    return;
  }

  if (action === 'play-start-retreat') {
    const s = uiState.battle.playSession;
    if (!s || s.phase !== 'player_turn' || s.cur !== 0 || uiState.battle.playAiBusy) return;
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
    const retreats = getLegalActions(s, 0).filter((a) => a.kind === 'retreat');
    if (!retreats.length) return;
    if (retreats.length === 1) {
      dispatchPlayerAction(retreats[0]);
    } else {
      uiState.battle.playPendingAction = {
        kind: 'retreat_pick',
        label: '請選擇接替出戰的備戰寶可夢',
        targets: retreats.map((r) => r.benchSlot),
        variantsBySlot: Object.fromEntries(retreats.map((r) => [r.benchSlot, r]))
      };
      refreshPlayView();
    }
    return;
  }

  if (action === 'play-open-discard') {
    const s = uiState.battle.playSession;
    if (!s) return;
    const side = Number(el.dataset.side || 0);
    openModal(`${side === 0 ? '我方' : 'AI '}棄牌區 (${s.discards[side].length})`, buildPlayDiscardModal(side, s));
    return;
  }

  if (action === 'play-toggle-log') {
    uiState.battle.playShowFullLog = !uiState.battle.playShowFullLog;
    refreshPlayView();
    return;
  }

  if (action === 'play-exit') {
    battleGen++;
    stopPlayAiLoop();
    clearPlayCoinTimer();
    playCutin.clear();
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
    uiState.battle.playInspectCardId = null;
    uiState.battle.playCoinDismissedId = null;
    uiState.battle.playResultPeeking = false;
    uiState.battle.playMvpText = '';
    uiState.battle.playSession = null;
    uiState.battle.playPendingAction = null;
    syncPtCgpFullscreenClass();
    renderRoute();
    return;
  }

  if (action === 'play-rematch' || action === 'play-rematch-swap') {
    uiState.battle.playMenuOpen = false;
    const s = uiState.battle.playSession;
    if (s) startPreparedMatch(resolvePlayPlan(), action === 'play-rematch-swap' ? s : null);
    return;
  }

  if (action === 'replay-custom-duel') {
    const duelRes = uiState.battle.duelResult;
    if (!duelRes) { showNotice('請先執行牌組 GTG 互打測試'); return; }
    const idx = Number(el.dataset.idx) || 0;
    const html = buildFullGameFlowModal({
      opp: duelRes.opp,
      oppId: duelRes.opp.id,
      idx,
      run: { modelVersion: duelRes.profile?.id || 'gtg-elite-lite', simProfile: duelRes.profile },
      deck: duelRes.deckA,
      weights: duelRes.baseWeights,
      customSimProfile: duelRes.profile,
      customGamesPerOpp: duelRes.evalGames,
      customWeights: duelRes.playerWeights,
      customEnemyWeights: duelRes.enemyWeights,
      customSeedPrefix: duelRes.seedPrefix,
      customSeedBase: duelRes.testSeedBase,
      customMyFastDeck: duelRes.myFastDeck,
      customOppFastDeck: duelRes.oppFastDeck,
      replayAction: 'replay-custom-duel'
    });
    openModal(`對局回放 · ${duelRes.deckA.name} vs ${duelRes.deckB.name}（第 ${(idx + 1).toLocaleString('zh-TW')} 局）`, html, { wide: true });
    return;
  }

  if (action === 'quick-load-meta-deck') {
    const entry = (state.meta?.entries || []).find((e) => e.representative?.cards?.length === 20 || e.representative?.cards?.length);
    if (!entry?.representative) { showNotice('目前無可用的賽事代表牌組'); return; }
    const autoFeatured = resolveFeaturedPokemon(entry.representative, state.cardsById, state.spriteMap).map((x) => x.slug);
    const created = await saveDeck({
      id: crypto.randomUUID(),
      name: `${entry.name} (榜首代表)`,
      cards: sortDeckEntriesPtcgpDefault(entry.representative.cards, state.cardsById),
      energy: structuredClone(entry.representative.energy),
      featuredPokemon: autoFeatured,
      customOrder: true
    });
    uiState.battle.deckId = created.id;
    uiState.battle.activeRunId = null;
    renderRoute();
    showNotice(`已載入「${created.name}」供綜合勝率測試`);
    return;
  }

  if (action === 'start-real-battle' || action === 'run-fixture-preview') {
    const isDemo = action === 'run-fixture-preview';
    const deck = state.decks.find((d) => d.id === uiState.battle.deckId) || state.decks[0];
    if (!deck) { showNotice('請先選擇或建立一套牌組'); return; }

    if (!isDemo && state.engineReady) {
      const ids = [
        ...(state.meta?.entries || []).slice(0, 20).flatMap((e) => (e.representative?.cards || []).map((c) => c.id)),
        ...(deck.cards || []).map((c) => c.id)
      ];
      ensureCardCoverage(ids);
    }

    const lineup = resolveOpponentLineup(state.meta, isDemo ? null : state.coverageMap).selected;
    if (lineup.length < 10) { showNotice('目前不足 10 個有效對手'); return; }

    const model = getSelectedBattleModel();
    const profile = model.simProfile;
    const targetVersion = isDemo ? '展示樣板' : model.version;

    const isIncomplete = (r) => {
      const rp = resolveModelSimProfile(r);
      if (rp.mode === 'gtg') {
        const doneOpps = Number(r.gtgMeta?.opponentsDone || 0);
        const targetOpps = Math.max(1, Number(r.gtgMeta?.totalOpponents || 10));
        return doneOpps < targetOpps;
      }
      const testDone = r.compactResults
        ? Object.values(r.compactResults).reduce((s, rec) => s + (rec?.total || 0), 0)
        : (r.events?.length || 0);
      return (r.exploreStats?.completed ?? r.winningStrategy?.exploreTotal ?? 0) < rp.exploreTotalGames
        || testDone < rp.totalBatchGames;
    };

    let run = state.runs.find((r) => r.runId === uiState.battle.activeRunId && r.deckId === deck.id && (r.isDemo || r.modelVersion === targetVersion))
      || state.runs.find((r) => r.deckId === deck.id && r.season === state.meta?.season && Boolean(r.isDemo) === isDemo && r.modelVersion === targetVersion && isIncomplete(r));

    if (!run) {
      run = {
        runId: `run-${Date.now().toString(36)}`,
        deckId: deck.id,
        deckName: deck.name,
        season: state.meta?.season || 'C1',
        modelId: model.id,
        modelVersion: targetVersion,
        simProfile: profile,
        isDemo,
        exploreStats: null,
        winningStrategy: null,
        matchedStrategies: null,
        compactResults: {},
        events: [],
        createdAt: new Date().toISOString()
      };
      await saveRunRecord(run);
    }

    uiState.battle.activeRunId = run.runId;
    uiState.battle.running = true;
    uiState.battle.abortCtrl = new AbortController();
    renderRoute();

    const updateView = (latestRun) => {
      const box = document.getElementById('battle-report-area');
      if (box) box.innerHTML = renderBattleReport(latestRun, lineup, { canReplay: state.engineReady || state.fixture });
    };

    try {
      if (isDemo) {
        await executeFixturePreviewBatch({ run, lineup, onTick: updateView, signal: uiState.battle.abortCtrl.signal });
      } else {
        await executeBattleBatch({
          run,
          deck,
          lineup,
          weights: model.weights,
          simProfile: profile,
          onTick: updateView,
          signal: uiState.battle.abortCtrl.signal
        });
      }
      if (!uiState.battle.abortCtrl.signal.aborted) {
        showNotice('勝率模擬已完成');
      }
    } catch (err) {
      showNotice(err?.message || '模擬中斷');
    } finally {
      uiState.battle.running = false;
      renderRoute();
    }
    return;
  }

  if (action === 'run-single-opponent-deep') {
    const oppId = el.dataset.opp;
    const opp = (state.meta?.entries || []).find((e) => e.id === oppId);
    const deck = state.decks.find((d) => d.id === uiState.battle.deckId) || state.decks[0];
    if (!opp || !deck) { showNotice('找不到參戰牌組或目標對手'); return; }
    if (!state.engineReady) { showNotice('對戰模擬引擎尚未就緒'); return; }
    const model = getSelectedBattleModel();
    const profile = model.simProfile;
    uiState.battle.deepAbortCtrl?.abort();
    const ctrl = new AbortController();
    uiState.battle.deepAbortCtrl = ctrl;

    openModal(
      `單獨深度測試 · 對陣 ${opp.name}`,
      renderSingleOpponentDeepProgress({
        opp,
        phase: 'explore',
        done: 0,
        total: profile.deepExploreGames
      }),
      { wide: true }
    );

    try {
      const deepRes = await executeSingleOpponentDeep({
        opp,
        deck,
        baseWeights: model.weights,
        simProfile: profile,
        signal: ctrl.signal,
        onProgress: (info) => {
          if (dialogEl.open && !ctrl.signal.aborted) {
            dialogBodyEl.innerHTML = renderSingleOpponentDeepProgress({ opp, ...info });
          }
        }
      });
      if (!deepRes || ctrl.signal.aborted) {
        showNotice('已取消深度測試');
        return;
      }
      uiState.battle.lastSingleDeep = deepRes;
      const html = renderSingleOpponentDeepModal(deepRes, 0);
      openModal(`對陣 ${opp.name} · 勝率分析與回放`, html, { wide: true });
      showNotice(`已完成對「${opp.name}」的勝率測試`);
    } catch (err) {
      showNotice(err?.message || '深度測試失敗');
    }
    return;
  }

  if (action === 'open-strategy-lexicon' || action === 'strategy-lex-filter' || action === 'strategy-lex-page') {
    if (!uiState.battle.lex) uiState.battle.lex = { q: '', cat: 'pairwise_synergy', onlyMatched: false, page: 1 };
    if (action === 'strategy-lex-filter') {
      uiState.battle.lex.cat = el.dataset.cat || 'all';
      uiState.battle.lex.onlyMatched = el.dataset.matched === '1';
      uiState.battle.lex.page = 1;
    } else if (action === 'strategy-lex-page') {
      uiState.battle.lex.page = Math.max(1, Number(el.dataset.page) || 1);
    }
    if (!state.strategyLexicon || !state.pairwiseStrategies) {
      openModal('策略詞條庫（載入中…）', '<div class="empty-box is-dashed">正在載入 1,048 萬條策略詞條庫…</div>', { wide: true });
      await Promise.all([ensureStrategyLexicon(), ensurePairwiseStrategies()]);
    }
    const run = state.runs.find((r) => r.runId === uiState.battle.activeRunId) || state.runs[0];
    const selDeck = state.decks.find((d) => d.id === uiState.battle.deckId) || state.decks[0] || null;
    const matchedLive = run?.matchedStrategies
      || (selDeck ? matchDeckStrategies(selDeck, [], state.strategyLexicon, state.modelInfo?.weights || [], state.pairwiseStrategies, state.cardsById) : null);
    const matchedIds = matchedLive?.matchedIds || [];
    const activePairs = matchedLive?.activePairStrategies || [];
    const html = buildStrategyLexiconModal({
      lexicon: state.strategyLexicon,
      pairwiseDb: state.pairwiseStrategies,
      indexDoc: state.strategyIndex,
      matchedIdSet: new Set(matchedIds),
      activePairs,
      deck: selDeck,
      ...uiState.battle.lex
    });
    const total = (state.strategyLexicon?.entries?.length || 13500) + (state.pairwiseStrategies?.totalPairwiseEntries || 10472176);
    openModal(`策略詞條庫（${total.toLocaleString('zh-TW')} 條）`, html, { wide: true });
    return;
  }

  if (action === 'cancel-single-deep') {
    uiState.battle.deepAbortCtrl?.abort();
    dialogEl.close();
    showNotice('已中止單組深度模擬');
    return;
  }

  if (action === 'replay-single-deep') {
    const deepRes = uiState.battle.lastSingleDeep;
    if (!deepRes) { showNotice('請先執行單獨深度測試'); return; }
    const idx = Number(el.dataset.idx) || 0;
    const html = renderSingleOpponentDeepModal(deepRes, idx);
    openModal(`對陣 ${deepRes.opp.name} · 第 ${(idx + 1).toLocaleString('zh-TW')} 局回放`, html, { wide: true });
    return;
  }

  if (action === 'pause-battle') {
    uiState.battle.abortCtrl?.abort();
    uiState.battle.running = false;
    showNotice('已暫停模擬，進度已儲存');
    renderRoute();
    return;
  }

  if (action === 'reset-battle-run') {
    uiState.battle.abortCtrl?.abort();
    uiState.battle.running = false;
    const deck = state.decks.find((d) => d.id === uiState.battle.deckId);
    const model = getSelectedBattleModel();
    if (deck) {
      const fresh = {
        runId: `run-${Date.now().toString(36)}`,
        deckId: deck.id,
        deckName: deck.name,
        season: state.meta?.season || 'C1',
        modelId: model.id,
        modelVersion: model.version,
        simProfile: model.simProfile,
        isDemo: false,
        exploreStats: null,
        winningStrategy: null,
        matchedStrategies: null,
        compactResults: {},
        events: [],
        createdAt: new Date().toISOString()
      };
      await saveRunRecord(fresh);
      uiState.battle.activeRunId = fresh.runId;
    }
    renderRoute();
    showNotice('已重設本次模擬紀錄');
    return;
  }

  if (action === 'replay-game') {
    const oppId = el.dataset.opp;
    const idx = Number(el.dataset.idx);
    const run = state.runs.find((r) => r.runId === uiState.battle.activeRunId) || state.runs[0];
    const opp = (state.meta?.entries || []).find((e) => e.id === oppId);
    const deck = state.decks.find((d) => d.id === run?.deckId) || state.decks.find((d) => d.id === uiState.battle.deckId) || state.decks[0];
    const weights = getWeightsForVersion(run?.modelVersion);
    const p = resolveModelSimProfile(run);
    const html = buildFullGameFlowModal({ opp, oppId, idx, run, deck, weights });
    openModal(`對局回放 · 對陣 ${opp?.name || oppId}（第 ${(idx + 1).toLocaleString('zh-TW')} 局）`, html, { wide: true });
  }
}

// 全局事件绑定
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  suppressPlayClickUntil = 0;
  if (e.target.closest?.('[data-action="play-pick-target"], [data-action="play-promote"], [data-action="play-gust"], [data-action="play-pick-energy"], [data-action="play-pick-hand"], [data-action="play-finish-hand-pick"], [data-action="play-pick-choice"], [data-action="play-pick-slot"], [data-action="play-finish-slot-pick"], [data-action="play-dismiss-coin"], [data-action="play-toggle-3d"], [data-action="play-toggle-anim"], [data-action="toggle-modal-3d-view"], [data-action="modal-3d-view"], [data-action="modal-3d-spin"], [data-action="modal-3d-anim"], [data-action="play-run-action"], .ptcgp-ability-pill')) return;
  const srcEl = e.target.closest?.('#play-arena-shell [data-drag-kind]');
  const inspectEl = e.target.closest?.('[data-action="inspect-card"]');
  if (inspectEl && (!srcEl || (inspectEl !== srcEl && srcEl.contains(inspectEl)))) return;
  const s = uiState.battle.playSession;
  if (!srcEl || !s || currentRoute() !== 'battle' || uiState.battle.tab !== 'play') return;
  const spec = {
    kind: srcEl.dataset.dragKind,
    uid: Number(srcEl.dataset.uid || 0),
    slot: srcEl.dataset.slot != null ? Number(srcEl.dataset.slot) : -1
  };
  const drops = computePlayDropZones(s, spec);
  if (!drops.length) return;
  cancelPlayDrag();
  srcEl.querySelectorAll('img').forEach((img) => { img.draggable = false; });
  playDrag = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    active: false,
    srcEl,
    spec,
    drops,
    ghostEl: null,
    labelEl: null,
    hoveredDrop: null,
    hoverZoneEl: null
  };
});

document.addEventListener('pointermove', (e) => {
  if (!playDrag || e.pointerId !== playDrag.pointerId) return;
  const s = uiState.battle.playSession;
  if (!s) { cancelPlayDrag(); return; }
  const dx = e.clientX - playDrag.startX;
  const dy = e.clientY - playDrag.startY;

  if (!playDrag.active) {
    if (Math.hypot(dx, dy) < 8) return;
    playDrag.active = true;
    if (uiState.battle.playMenuOpen) {
      uiState.battle.playMenuOpen = false;
      document.querySelectorAll('#play-arena-shell .ptcgp-menu-pop').forEach((n) => n.remove());
      document.querySelectorAll('#play-arena-shell [data-action="play-toggle-menu"]').forEach((n) => {
        n.classList.remove('is-open');
        n.setAttribute('aria-expanded', 'false');
      });
    }
    playDrag.srcEl.classList.add('is-drag-source');
    for (const { el, entry } of findValidDropTargets(playDrag.drops)) {
      el.classList.add('is-drop-valid');
      el.dataset.dropTone = entry.tone || 'cyan';
    }

    const ghost = document.createElement('div');
    ghost.className = 'ptcgp-drag-ghost';
    if (playDrag.spec.kind === 'energy') {
      const eKey = ENERGY_KEYS[s.turnEnergyType] || 'colorless';
      const pal = ENERGY_BEAM_PALETTE[eKey] || ENERGY_BEAM_PALETTE.water;
      playDrag.energyKey = eKey;
      ghost.dataset.energyType = eKey;
      ghost.style.setProperty('--ez-accent', pal.accent);
      ghost.style.setProperty('--ez-glow', pal.glow);
      ghost.innerHTML = `<div class="ptcgp-ghost-orb">${renderEnergyToken(eKey, 'md')}</div><span class="ptcgp-ghost-label">${esc(ENERGY_ZH[s.turnEnergyType] || '')}能量</span>`;
    } else {
      const imgSrc = playDrag.srcEl.querySelector('img')?.currentSrc || playDrag.srcEl.querySelector('img')?.src || '';
      ghost.innerHTML = `<div class="ptcgp-ghost-card">${imgSrc ? `<img src="${esc(imgSrc)}" alt="">` : ''}</div><span class="ptcgp-ghost-label">${esc(playDrag.drops[0]?.label || '拖曳出牌')}</span>`;
    }
    ghost.style.left = `${e.clientX}px`;
    ghost.style.top = `${e.clientY}px`;
    document.body.appendChild(ghost);
    playDrag.ghostEl = ghost;
    playDrag.labelEl = ghost.querySelector('.ptcgp-ghost-label');
  }

  e.preventDefault();
  if (playDrag.ghostEl) {
    playDrag.ghostEl.style.left = `${e.clientX}px`;
    playDrag.ghostEl.style.top = `${e.clientY}px`;
  }
  if (playDrag.spec.kind === 'energy') {
    renderEnergyDragBeam(playDrag, e.clientX, e.clientY);
  }

  const hit = findDropAtPoint(playDrag, e.clientX, e.clientY);
  if (playDrag.hoverZoneEl && playDrag.hoverZoneEl !== hit?.el) {
    playDrag.hoverZoneEl.classList.remove('is-drop-hover');
  }
  playDrag.hoverZoneEl = hit?.el || null;
  playDrag.hoveredDrop = hit?.entry || null;
  if (playDrag.hoverZoneEl) playDrag.hoverZoneEl.classList.add('is-drop-hover');
  if (playDrag.labelEl) {
    if (playDrag.hoveredDrop) {
      playDrag.labelEl.textContent = playDrag.hoveredDrop.label;
      playDrag.labelEl.classList.add('is-hit');
    } else {
      playDrag.labelEl.textContent = playDrag.drops[0]?.label || '拖曳出牌';
      playDrag.labelEl.classList.remove('is-hit');
    }
  }
});

document.addEventListener('pointerup', (e) => {
  if (!playDrag || e.pointerId !== playDrag.pointerId) return;
  const finished = playDrag;
  playDrag = null;
  if (!finished.active) {
    clearPlayDragVisuals();
    return;
  }
  suppressPlayClickUntil = performance.now() + 60;
  const hit = finished.hoveredDrop
    ? { entry: finished.hoveredDrop }
    : findDropAtPoint(finished, e.clientX, e.clientY);
  clearPlayDragVisuals();
  const drop = hit?.entry;
  const s = uiState.battle.playSession;
  if (!drop || !s) return;

  if (drop.setupOp === 'place') {
    if (playerSetupPlaceAtSlot(s, finished.spec.uid, drop.slot)) refreshPlayView();
  } else if (drop.setupOp === 'return') {
    if (playerSetupReturnToHand(s, drop.srcSlot)) refreshPlayView();
  } else if (drop.openActiveMenu) {
    uiState.battle.playActiveMenu = true;
    uiState.battle.playSelectedSlot = 0;
    refreshPlayView();
  } else if (drop.rareCandyPairs) {
    if (drop.rareCandyPairs.length === 1) {
      dispatchPlayerAction({ ...drop.rareCandyAction, rareCandyPair: drop.rareCandyPairs[0] });
    } else {
      uiState.battle.playPendingAction = { ...drop.rareCandyAction, targets: drop.rareCandyPairs };
      refreshPlayView();
    }
  } else if (drop.action) {
    dispatchPlayerAction(drop.action);
  }
});

document.addEventListener('pointercancel', (e) => {
  if (playDrag && e.pointerId === playDrag.pointerId) cancelPlayDrag();
});

window.addEventListener('blur', cancelPlayDrag);
window.addEventListener('resize', syncPtCgpFullscreenClass);

document.addEventListener('pointerover', (e) => {
  if (playDrag?.active) return;
  if (document.body.classList.contains('is-ptcgp-mobile-play')) return;
  if (!uiState.battle.playSession || currentRoute() !== 'battle' || uiState.battle.tab !== 'play') return;
  const targetEl = e.target?.closest?.('#play-arena-shell [data-card-id], #play-arena-shell [data-id]');
  if (!targetEl) return;
  playPointerOverCard = true;
  const cardId = targetEl.dataset.cardId || targetEl.dataset.id || '';
  if (!cardId || uiState.battle.playInspectCardId === cardId) return;
  uiState.battle.playInspectCardId = cardId;
  const inspEl = document.getElementById('play-inspector-body');
  if (inspEl) {
    inspEl.innerHTML = renderPlayInspectorBody();
    doubleBufferInspectorHero(inspEl);
    bindCardImageFallback(inspEl);
  }
});

document.addEventListener('pointerout', (e) => {
  if (!playPointerOverCard) return;
  const nextCard = e.relatedTarget?.closest?.('#play-arena-shell [data-card-id], #play-arena-shell [data-id]');
  if (!nextCard) playPointerOverCard = false;
});

document.addEventListener('click', (e) => {
  safeSfx('unlock');
  if (e.target.closest?.('#ptcgp-cutin-layer .cutin-supporter, #ptcgp-cutin-layer .cutin-entry, #ptcgp-cutin-layer .cutin-move, #ptcgp-cutin-layer .cutin-ability, #ptcgp-cutin-layer .cutin-turn-wipe, #ptcgp-cutin-layer .cutin-match-stamp')) {
    if (playCutin.skipActiveBanner?.()) {
      if (playCommitGateActive) {
        clearCommitGate();
        refreshPlayView();
        const s = uiState.battle.playSession;
        if (s?.phase === 'ai_turn' && s.cur === 1 && !playAiTimer) runPlayAiLoop(220);
      }
      return;
    }
  }
  if (performance.now() < suppressPlayClickUntil && (e.target.closest?.('#play-arena-shell') || !e.target.isConnected)) {
    suppressPlayClickUntil = 0;
    return;
  }
  const insidePicker = Boolean(e.target.closest?.('.tag-picker-wrap, .swiss-select-wrap'));
  if ((uiState.catalog.pokeTagOpen || uiState.openSelect) && !insidePicker) {
    uiState.catalog.pokeTagOpen = false;
    uiState.openSelect = null;
    syncAllPickerPopovers();
    if (window.innerWidth <= 640) return;
  }
  const clickedOutsideMenu = Boolean(uiState.battle.playMenuOpen && !e.target.closest?.('.ptcgp-menu-wrap'));
  if (clickedOutsideMenu) {
    uiState.battle.playMenuOpen = false;
  }
  const btn = e.target.closest?.('[data-action]');
  if (!btn) {
    if (clickedOutsideMenu) refreshPlayView();
    return;
  }
  handleAction(btn);
  if (clickedOutsideMenu && !uiState.battle.playMenuOpen && document.querySelector('#play-arena-shell .ptcgp-menu-pop')) {
    refreshPlayView();
  }
});

document.addEventListener('keydown', (e) => {
  safeSfx('unlock');
  const tag = (e.target?.tagName || '').toLowerCase();
  const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(e.target?.isContentEditable);
  if (!isTyping && (e.key === ' ' || e.key === 'Escape') && playCutin.hasActiveBanner?.()) {
    e.preventDefault();
    playCutin.skipActiveBanner?.();
    if (playCommitGateActive) {
      clearCommitGate();
      refreshPlayView();
      const s = uiState.battle.playSession;
      if (s?.phase === 'ai_turn' && s.cur === 1 && !playAiTimer) runPlayAiLoop(220);
    }
    return;
  }
  if (e.key === 'Escape' && (uiState.battle.playMenuOpen || uiState.battle.playActiveMenu || uiState.battle.playSelectedSlot != null)) {
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
    refreshPlayView();
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('#play-arena-shell div[role="button"][data-action]')) {
    e.preventDefault();
    handleAction(e.target);
    return;
  }
  if (e.key === 'Escape' && (uiState.catalog.pokeTagOpen || uiState.openSelect)) {
    const returnFocusId = uiState.openSelect || 'poke-tag-trigger';
    uiState.catalog.pokeTagOpen = false;
    uiState.openSelect = null;
    syncAllPickerPopovers();
    document.getElementById(returnFocusId)?.focus();
  }
});

let qTimer = null;
document.addEventListener('input', (e) => {
  const target = e.target;
  if (target.id === 'filter-hp-min' || target.id === 'filter-hp-max') {
    const raw = target.value.trim();
    uiState.catalog[target.id === 'filter-hp-min' ? 'hpMin' : 'hpMax'] = raw === '' ? '' : String(Math.max(0, Number(raw)));
    refreshCatalogAfterRangeFilter({ keepInputs: true });
    for (const btn of document.querySelectorAll('#filter-hp-popover [data-action="pick-hp-preset"]')) {
      const same = String(uiState.catalog.hpMin ?? '') === (btn.dataset.min ?? '') && String(uiState.catalog.hpMax ?? '') === (btn.dataset.max ?? '');
      btn.classList.toggle('is-include', same);
      btn.setAttribute('aria-pressed', same ? 'true' : 'false');
    }
    return;
  }
  if (target.id === 'filter-dmg-min' || target.id === 'filter-dmg-max') {
    const raw = target.value.trim();
    uiState.catalog[target.id === 'filter-dmg-min' ? 'dmgMin' : 'dmgMax'] = raw === '' ? '' : String(Math.max(0, Number(raw)));
    refreshCatalogAfterRangeFilter({ keepInputs: true });
    for (const btn of document.querySelectorAll('#filter-damage-popover [data-action="pick-dmg-preset"]')) {
      const same = String(uiState.catalog.dmgMin ?? '') === (btn.dataset.min ?? '') && String(uiState.catalog.dmgMax ?? '') === (btn.dataset.max ?? '');
      btn.classList.toggle('is-include', same);
      btn.setAttribute('aria-pressed', same ? 'true' : 'false');
    }
    return;
  }
  if (target.id === 'catalog-q') {
    uiState.catalog.q = target.value;
    uiState.catalog.page = 1;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      const resEl = document.getElementById('catalog-results');
      if (resEl) { resEl.innerHTML = renderCatalogGridHtml(); syncCatalogLookahead(); }
    }, 110);
  } else if (target.id === 'meta-q') {
    uiState.meta.q = target.value;
    uiState.meta.page = 1;
    renderRoute();
    const input = document.getElementById('meta-q');
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  } else if (target.id === 'draft-name') {
    state.draft.name = target.value;
    saveDraft(state.draft);
  } else if (target.id === 'lex-search-input') {
    if (!uiState.battle.lex) uiState.battle.lex = { q: '', cat: 'all', onlyMatched: false, page: 1 };
    uiState.battle.lex.q = target.value;
    uiState.battle.lex.page = 1;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      if (!dialogEl.open || (!state.strategyLexicon && !state.pairwiseStrategies)) return;
      const run = state.runs.find((r) => r.runId === uiState.battle.activeRunId) || state.runs[0];
      const selDeck = state.decks.find((d) => d.id === uiState.battle.deckId) || state.decks[0] || null;
      const matchedLive = run?.matchedStrategies
        || (selDeck ? matchDeckStrategies(selDeck, [], state.strategyLexicon, state.modelInfo?.weights || [], state.pairwiseStrategies, state.cardsById) : null);
      const matchedIds = matchedLive?.matchedIds || [];
      const activePairs = matchedLive?.activePairStrategies || [];
      dialogBodyEl.innerHTML = buildStrategyLexiconModal({
        lexicon: state.strategyLexicon,
        pairwiseDb: state.pairwiseStrategies,
        indexDoc: state.strategyIndex,
        matchedIdSet: new Set(matchedIds),
        activePairs,
        deck: selDeck,
        ...uiState.battle.lex
      });
      const inp = document.getElementById('lex-search-input');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    }, 120);
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'deck-rename-input') {
    const d = state.decks.find((x) => x.id === t.dataset.deckId);
    const nextName = t.value.trim();
    if (d && nextName && nextName !== d.name) {
      d.name = nextName;
      await saveDeck(d);
      renderRoute();
      showNotice(`已重新命名為「${d.name}」`);
    }
    return;
  }
  if (t.id === 'filter-set' || t.id === 'filter-kind' || t.id === 'filter-subtype' || t.id === 'filter-stage' || t.id === 'filter-rarity' || t.id === 'filter-owned' || t.id === 'battle-deck-select') {
    applySwissSelectValue(t.id, t.value);
  }
});

document.addEventListener('submit', async (e) => {
  const form = e.target;
  if (form.id === 'cloud-auth-form') {
    e.preventDefault();
    const email = document.getElementById('auth-email')?.value || '';
    const pass = document.getElementById('auth-password')?.value || '';
    const pass2 = document.getElementById('auth-password2')?.value;
    const isSignup = uiState.auth.mode === 'signup';
    if (isSignup && pass2 != null && pass !== pass2) {
      showNotice('兩次輸入的密碼不一致');
      return;
    }
    const submitBtn = form.querySelector('[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    try {
      if (isSignup) {
        const res = await signUpAccount(email, pass);
        if (res.needsEmailVerification) {
          showNotice('註冊成功！請先至信箱點擊驗證信後再登入');
          uiState.auth.mode = 'login';
          dialogBodyEl.innerHTML = buildAccountModal();
          return;
        }
        state.cloudSession = res.session;
      } else {
        state.cloudSession = await signInAccount(email, pass);
      }
      await syncWithCloud('merge');
      renderRoute();
      refreshDraftPanels();
      dialogBodyEl.innerHTML = buildAccountModal();
      showNotice(isSignup ? '註冊並登入成功，資料已同步雲端' : '登入成功，已同步雲端牌組與收藏');
    } catch (err) {
      showNotice(err?.message || '驗證失敗');
      if (submitBtn) submitBtn.disabled = false;
    }
    return;
  }
  if (form.id === 'cloud-config-form') {
    e.preventDefault();
    try {
      const url = document.getElementById('cfg-sb-url')?.value || '';
      const key = document.getElementById('cfg-sb-key')?.value || '';
      saveCloudOverride(url, key);
      dialogBodyEl.innerHTML = buildAccountModal();
      showNotice('已套用 Supabase 連線設定');
    } catch (err) {
      showNotice(err?.message || '設定格式錯誤');
    }
  }
});

// Prevent native HTML5 image/selection drag from cancelling custom pointer drag in Play Arena
document.addEventListener('mousedown', (e) => {
  if (e.button === 0 && e.target.closest?.('#play-arena-shell [data-drag-kind]')) {
    e.preventDefault();
  }
});

// 草稿牌組拖曳排序（桌面側欄與抽屜共用）
let draggedDraftId = null;
document.addEventListener('dragstart', (e) => {
  if (e.target.closest?.('#play-arena-shell [data-drag-kind]')) {
    e.preventDefault();
    return;
  }
  const row = e.target.closest?.('.draft-list .draft-row');
  if (!row) return;
  draggedDraftId = row.dataset.id || null;
  row.classList.add('is-dragging');
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', draggedDraftId || '');
  }
});
document.addEventListener('dragover', (e) => {
  const row = e.target.closest?.('.draft-list .draft-row');
  if (!row || !draggedDraftId) return;
  e.preventDefault();
  document.querySelectorAll('.draft-row.is-drag-over').forEach((n) => n.classList.remove('is-drag-over'));
  if (row.dataset.id !== draggedDraftId) row.classList.add('is-drag-over');
});
document.addEventListener('dragleave', (e) => {
  const row = e.target.closest?.('.draft-list .draft-row');
  if (row) row.classList.remove('is-drag-over');
});
document.addEventListener('dragend', () => {
  draggedDraftId = null;
  document.querySelectorAll('.draft-row.is-dragging,.draft-row.is-drag-over').forEach((n) => {
    n.classList.remove('is-dragging', 'is-drag-over');
  });
});
document.addEventListener('drop', async (e) => {
  const row = e.target.closest?.('.draft-list .draft-row');
  const srcId = draggedDraftId;
  draggedDraftId = null;
  document.querySelectorAll('.draft-row.is-dragging,.draft-row.is-drag-over').forEach((n) => {
    n.classList.remove('is-dragging', 'is-drag-over');
  });
  if (!row || !srcId) return;
  const dstId = row.dataset.id;
  if (!dstId || srcId === dstId || !Array.isArray(state.draft?.cards)) return;
  e.preventDefault();
  const cards = state.draft.cards;
  const from = cards.findIndex((c) => c.id === srcId);
  const to = cards.findIndex((c) => c.id === dstId);
  if (from < 0 || to < 0) return;
  const [moved] = cards.splice(from, 1);
  cards.splice(to, 0, moved);
  state.draft.customOrder = true;
  await saveDraft(state.draft);
  refreshDraftPanels();
});

importInputEl.addEventListener('change', async () => {
  const file = importInputEl.files?.[0];
  if (!file) return;
  try {
    const res = await importBackupJson(await file.text());
    if (res.mode === 'backup') {
      renderRoute();
      refreshDraftPanels();
      if (dialogEl.open) dialogBodyEl.innerHTML = buildAccountModal();
      showNotice(`已匯入 ${res.deckCount} 套牌組與 ${res.colCount} 種收藏紀錄`);
    } else {
      state.selectedDeckId = res.saved.id;
      renderRoute();
      showNotice(`已匯入「${res.saved.name}」`);
    }
  } catch (err) {
    showNotice('匯入失敗：' + (err?.message || '格式無效'));
  }
});

qrImageInputEl?.addEventListener('change', async () => {
  const file = qrImageInputEl.files?.[0];
  if (!file) return;
  await decodeQrImageFileAndPreview(file);
});

document.addEventListener('paste', async (e) => {
  if (!dialogEl.open || !uiState.qrImport.open || uiState.qrImport.result) return;
  const items = e.clipboardData?.items || [];
  for (const item of items) {
    if (item.type && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        await decodeQrImageFileAndPreview(file);
        return;
      }
    }
  }
});

dialogBodyEl?.addEventListener('dragover', (e) => {
  const dz = e.target.closest?.('#qr-dropzone');
  if (!dz) return;
  e.preventDefault();
  dz.classList.add('is-drag');
});
dialogBodyEl?.addEventListener('dragleave', (e) => {
  const dz = e.target.closest?.('#qr-dropzone');
  if (dz) dz.classList.remove('is-drag');
});
dialogBodyEl?.addEventListener('drop', async (e) => {
  const dz = e.target.closest?.('#qr-dropzone');
  if (!dz) return;
  e.preventDefault();
  dz.classList.remove('is-drag');
  const file = e.dataTransfer?.files?.[0];
  if (file && file.type.startsWith('image/')) {
    await decodeQrImageFileAndPreview(file);
  }
});

document.getElementById('dialog-close')?.addEventListener('click', () => dialogEl.close());
dialogEl?.addEventListener('click', (e) => { if (e.target === dialogEl) dialogEl.close(); });
dialogEl?.addEventListener('close', () => {
  destroyShowcase3DModel();
  stopQrCamera();
  uiState.qrImport.open = false;
  uiState.battle.deepAbortCtrl?.abort();
  uiState.battle.optAbortCtrl?.abort();
  activeModalCardId = null;
  dialogEl.classList.remove('is-wide');
  dialogBodyEl.innerHTML = '';
});

drawerFabEl?.addEventListener('click', () => {
  const open = draftDrawerEl.hidden;
  if (open) {
    draftDrawerEl.innerHTML = renderDraftPanel();
    draftDrawerEl.hidden = false;
  } else {
    draftDrawerEl.hidden = true;
  }
  drawerFabEl.setAttribute('aria-expanded', String(open));
});

document.getElementById('refresh')?.addEventListener('click', async () => {
  showNotice('正在檢查最新快照…');
  try {
    const { changed } = await loadInitialData(true);
    renderRoute();
    showNotice(changed ? '已更新至最新已發布資料' : '目前已是最新已發布快照');
  } catch (err) {
    showNotice('檢查更新失敗：' + (err?.message || '網路異常'));
  }
});

window.addEventListener('hashchange', () => {
  if (currentRoute() !== 'battle' || uiState.battle.tab !== 'play') {
    cancelPlayTraining();
    stopPlayAiLoop();
    clearPlayCoinTimer();
    playCutin.clear();
    uiState.battle.playMenuOpen = false;
    uiState.battle.playActiveMenu = false;
    uiState.battle.playSelectedSlot = null;
  }
  syncPtCgpFullscreenClass();
  renderRoute(true);
  if (currentRoute() === 'battle' && uiState.battle.tab === 'play' && uiState.battle.playSession?.phase === 'ai_turn' && uiState.battle.playSession?.cur === 1) {
    runPlayAiLoop();
  }
});

async function exportJsonFile(filename, jsonText, noticeMessage) {
  if (typeof window.PocketLabNative?.exportTextFile === 'function') {
    const ok = window.PocketLabNative.exportTextFile(filename, jsonText, 'application/json');
    if (ok) {
      showNotice(noticeMessage);
      return;
    }
  }
  const blob = new Blob([jsonText], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  showNotice(noticeMessage);
}

async function boot() {
  loadArena3DPrefs();
  registerServiceWorker();
  observeDecodedImages(document.body);
  bindCardImageFallback(document);
  populateBottomNav();
  setCloudSyncListener(() => updateChrome(currentRoute()));
  if (state.fixture) {
    const banner = document.getElementById('fixture-banner');
    if (banner) banner.hidden = false;
  }
  await Promise.all([loadInitialData(false), loadCardAtlas(), loadCobblemonModelMap(), loadSupporterSilhouettes(), loadAbilityVfxMap(), restorePlayStrategies()]);
  renderRoute();
  preloadTopMetaAssets(state.meta, state.cardsById, state.spriteMap);
  initCloudSessionAndSync()
    .then((sess) => {
      if (sess) {
        renderRoute();
        refreshDraftPanels();
      }
    })
    .catch(() => {});
}

boot().catch((err) => {
  mainEl.innerHTML = `<div class="panel"><h2>載入失敗</h2><p class="desc">${esc(err?.message || '未知錯誤')}</p></div>`;
});
