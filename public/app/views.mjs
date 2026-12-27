import { resolveVenue, venueAir, venueMark, venuePreview } from './venues.mjs';
import {
  ATTACK_DAMAGE_SPECIAL_GROUPS,
  buildCardEffectIndex,
  deckFingerprint,
  DEEP_EXPLORE_GAMES,
  DEEP_GAMES_PER_OPPONENT,
  evaluateDeckOwnership,
  EXPLORE_GAMES_PER_OPPONENT,
  EXPLORE_TOTAL_GAMES,
  findDeckEnergyMismatches,
  FIRST_SEAT_GAMES,
  GAMES_PER_OPPONENT,
  getAttackDamageCategoryLabel,
  getPokemonCategories,
  getPokemonCategoryLabel,
  interval,
  isAndroidOrMobileEnv,
  matchesPokemonCategoryFilter,
  matchesPokemonStatAndDamageFilters,
  POKEMON_CATEGORY_GROUPS,
  resolveModelSimProfile,
  titleCase,
  TOTAL_BATCH_GAMES,
  validateDeck
} from './core.mjs';
import { getCloudConfig, isCloudConfigured } from './cloud.mjs';
import {
  cardPrimaryTypes,
  esc,
  expandDeckCards,
  getDeckPokemonCandidates,
  getPokemonSpriteSlug,
  getPokemonSpriteUrl,
  renderCardFace,
  renderCardImgTag,
  renderDeckMiniSlot,
  renderDeckShowcase,
  renderEnergyToken,
  renderPokemonSprites,
  resolveFeaturedPokemon,
  resolveType,
  sortDeckEntriesPtcgpDefault,
  STAGE_LABELS,
  TRAINER_LABELS
} from './cardface.mjs';
import { findExactEffectVariants, findSameNameDifferentEffectCards, findVariantsForCard, foldText, state } from './data.mjs';
import { icon } from './icons.mjs';
import { getCoinBannerDurationMs } from './play-cutin.mjs';
import {
  areDecksIdentical,
  playOpponents,
  RANDOM_TOP_TEN,
  countDeckDifferences,
  ensureCardCoverage,
  getUnsupportedCards,
  renderBattleReport,
  renderCustomDuelReport,
  resolveOpponentLineup
} from './battle.mjs';
import {
  decodeSlotEnergyList,
  effRetreatCost,
  ENERGY_KEYS,
  ENERGY_ZH,
  getLegalActions,
  getRecommendedAction,
  ST_BURN,
  ST_CONFUSE,
  ST_DEEP_SLEEP,
  ST_PARALYZE,
  ST_POISON,
  ST_SLEEP,
  ST_TOXIC20,
  ST_TOXIC40
} from './play-engine.mjs';

function renderPokemonPicker(deck, mode = 'draft') {
  if (mode !== 'draft') return '';
  const candidates = getDeckPokemonCandidates(deck, state.cardsById, state.spriteMap);
  if (!candidates.length || state.cardsMissing) return '';
  const selected = resolveFeaturedPokemon(deck, state.cardsById, state.spriteMap);
  const selectedSet = new Set(selected.map((x) => x.slug));
  const action = 'toggle-draft-pokemon';
  const resetAction = 'reset-draft-pokemon';
  const hasExplicit = Array.isArray(deck?.featuredPokemon) && deck.featuredPokemon.length > 0;

  return `
    <div class="rep-picker-box">
      <div class="rep-picker-head">
        <span class="field-caption">代表寶可夢 ${selected.length}/3</span>
        ${hasExplicit ? `<button class="mini-reset" type="button" data-action="${resetAction}" data-id="${esc(deck?.id || '')}">恢復自動</button>` : ''}
      </div>
      <div class="rep-picker-chips" role="group" aria-label="代表寶可夢選擇">
        ${candidates.map((p) => {
          const active = selectedSet.has(p.slug);
          return `<button class="poke-pick ${active ? 'is-selected' : ''}" type="button" data-action="${action}" data-id="${esc(deck?.id || '')}" data-slug="${esc(p.slug)}" aria-pressed="${active}" title="${esc(p.name)}">
            <img class="poke-sprite" src="${esc(getPokemonSpriteUrl(p.slug))}" alt="${esc(p.name)}" decoding="async">
            <span>${esc(p.name)}</span>
          </button>`;
        }).join('')}
      </div>
    </div>
  `;
}

function renderValidationIssues(valid, issues, extraClass = '') {
  if (valid || !issues.length) return '';
  return `<div class="draft-validation ${extraClass} is-invalid"><ul class="val-issues">${issues.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>`;
}

function renderDeckEnergyMismatchWarn(deck, prefix = '能量區', extraClass = '') {
  if (!deck || state.cardsMissing) return '';
  const mismatches = findDeckEnergyMismatches(deck, state.cardsById);
  if (!mismatches.length) return '';
  const itemsHtml = mismatches.slice(0, 4).map((m) =>
    `<b>${esc(m.cardName)}</b>（${esc(m.attackName)} 需 ${(m.missingTypes || []).map((e) => renderEnergyToken(e, 'xs')).join('')}）`
  ).join('、');
  const more = mismatches.length > 4 ? ` 等 ${mismatches.length} 項` : '';
  return `<div class="status-note is-warn ${extraClass}"><span>${esc(prefix)}未包含 ${itemsHtml}${more}</span></div>`;
}

function renderBattleDeckEnergyBar(deck, label = '能量區') {
  if (!deck) return '';
  const tokens = (deck.energy || []).map((e) => renderEnergyToken(e, 'sm')).join('');
  return `
    <div class="battle-energy-bar">
      <span class="battle-energy-label">${esc(label)}</span>
      <span class="tokens-inline">${tokens || '<small class="muted">自動</small>'}</span>
    </div>
  `;
}

const ENERGY_ORDER = ['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting', 'Darkness', 'Metal'];
const FILTER_TYPES = ['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal', 'colorless', 'dragon', 'trainer'];
const TRAINER_SUBTYPE_OPTIONS = [
  { id: 'item', label: '物品' },
  { id: 'supporter', label: '支援者' },
  { id: 'tool', label: '寶可夢道具' },
  { id: 'stadium', label: '競技場（場地）' },
  { id: 'fossil', label: '化石' }
];

export const uiState = {
  openSelect: null,
  catalog: {
    q: '',
    set: '',
    type: '',
    kind: '',
    subtype: '',
    pokeInclude: [],
    pokeExclude: [],
    pokeTagOpen: false,
    stage: '',
    hpMin: '',
    hpMax: '',
    dmgMin: '',
    dmgMax: '',
    dmgCats: [],
    retreatMin: '',
    retreatMax: '',
    rarity: '',
    owned: '',
    page: 1,
    perPage: 30
  },
  decks: { view: 'showcase' },
  meta: { sort: 'count', q: '', page: 1, perPage: 40 },
  battle: {
    tab: 'meta',
    deckId: null,
    modelId: null,
    running: false,
    activeRunId: null,
    abortCtrl: null,
    duelModelId: null,
    duelDeckAId: null,
    duelDeckBId: null,
    duelRunning: false,
    duelProgress: null,
    duelResult: null,
    duelAbortCtrl: null,
    playPlayerDeckId: null,
    playAiDeckKey: RANDOM_TOP_TEN,
    playFirstMode: 'random',
    playTrainRunning: false,
    playTrainProgress: null,
    playStrategies: {},
    playSession: null,
    playPendingAction: null,
    playShowHint: false,
    playShowFullLog: false,
    playShowDrawer: false,
    playMenuOpen: false,
    playActiveMenu: false,
    playSelectedSlot: null,
    playInspectCardId: null,
    playCoinDismissedId: null,
    play3DMode: true,
    playAnimMode: 'anim',
    playModal3DView: 'front',
    playAbortCtrl: null,
    playAiBusy: false,
    playResultPeeking: false,
    playSfxMuted: false,
    playMvpText: '',
    playFinishSummary: ''
  },
  auth: { mode: 'login' },
  qrImport: {
    open: false,
    scanning: false,
    decoding: false,
    statusText: '',
    error: '',
    result: null,
    rawText: ''
  }
};

function deckTotalCount(deck) {
  return (deck?.cards || []).reduce((s, c) => s + c.count, 0);
}

function getCardMapCount(deck) {
  const m = new Map();
  for (const item of deck?.cards || []) m.set(item.id, item.count);
  return m;
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString('zh-TW');
}

function renderShareBar(entry, maxShare, rank) {
  const sharePct = (entry.share * 100).toFixed(1);
  const barW = maxShare > 0 ? Math.min(100, (entry.share / maxShare) * 100).toFixed(1) : '0';
  const wr = entry.winRate != null ? (entry.winRate * 100).toFixed(1) + '%' : '—';
  const wrDelta = entry.winRate != null ? (entry.winRate - 0.5) * 100 : 0;
  const wrWidth = Math.min(50, Math.abs(wrDelta) * 2.5).toFixed(1);
  const tokens = (entry.representative?.energy || []).map((e) => renderEnergyToken(e, 'sm')).join('');
  const repSprites = renderPokemonSprites(resolveFeaturedPokemon(entry.representative, state.cardsById, state.spriteMap), 'sm');
  const isTop10 = rank <= 10;

  return `
    <button class="meta-row ${isTop10 ? 'is-top10' : ''}" type="button" data-action="inspect-meta" data-id="${esc(entry.id)}">
      <span class="meta-rank ${rank === 1 ? 'is-first' : ''}">#${rank}</span>
      <span class="meta-main">
        <span class="meta-title-line">
          <span class="tokens-inline">${tokens}</span>
          ${repSprites}
          <strong class="meta-name">${esc(entry.name)}</strong>
          ${isTop10 ? '<span class="tag-opp">模擬對手</span>' : ''}
        </span>
        <span class="meta-sub">${entry.count} 套 · ${entry.wins}勝 ${entry.draws}和 ${entry.losses}敗 · 8強 ${entry.top8}</span>
      </span>
      <span class="meta-share">
        <span class="share-head"><span>使用率</span><b>${sharePct}%</b></span>
        <span class="share-track"><i style="width:${barW}%"></i></span>
      </span>
      <span class="meta-wr">
        <span class="wr-val ${wrDelta >= 0 ? 'is-pos' : 'is-neg'}">${wr}</span>
        <span class="wr-bias" aria-hidden="true">
          <i class="${wrDelta >= 0 ? 'is-right' : 'is-left'}" style="width:${wrWidth}%"></i>
        </span>
      </span>
      <span class="meta-crown">
        ${entry.champions > 0 ? `${icon('crown', 14)}<span>${entry.champions}</span>` : '<span class="muted">—</span>'}
      </span>
    </button>
  `;
}

function renderHomeShowcaseSection() {
  if (!state.decks.length || state.cardsMissing) return '';
  const deck = state.decks.find((d) => d.id === state.featuredDeckId) || state.decks[0];
  if (!deck) return '';
  const expanded = expandDeckCards(deck, state.cardsById);
  if (!expanded.length) return '';
  const tokens = (deck.energy || []).map((e) => renderEnergyToken(e, 'sm')).join('');
  const sprites = renderPokemonSprites(resolveFeaturedPokemon(deck, state.cardsById, state.spriteMap), 'md');
  const thumbs = expanded.slice(0, 20).map((x) => x.card
    ? `<button class="home-mini-card" type="button" data-action="inspect-card" data-id="${esc(x.card.id)}" title="${esc(x.card.name)}">${renderCardImgTag(x.card, 'home-mini-img', { useAtlas: true })}</button>`
    : `<span class="home-mini-card is-miss">${esc(x.id)}</span>`
  ).join('');

  return `
    <section class="block-section panel showcase-home-panel">
      <div class="section-head">
        <div>
          <div class="title-with-sprites">
            ${sprites}
            <h2>我的牌桌陳列 · ${esc(deck.name)}</h2>
          </div>
          <p class="sub">${tokens} ${expanded.length}/20 張</p>
        </div>
        <div class="actions">
          <button class="btn btn-outline" type="button" data-action="open-deck-showcase" data-id="${esc(deck.id)}">沉浸陳列預覽</button>
          <a class="text-link" href="#decks">管理我的牌組 →</a>
        </div>
      </div>
      <div class="home-showcase-strip">${thumbs}</div>
    </section>
  `;
}

// 1. 首頁 #home
export function renderHome() {
  const m = state.meta;
  const top10 = (m?.entries || []).slice(0, 10);
  const seasonLabel = m ? `${m.seasonName || m.season} ${m.season} · ${formatDate(m.releaseAt)} 起` : '等待賽事快照';
  const metrics = m
    ? [
        { num: m.events, lbl: '納入標準賽事' },
        { num: m.players?.toLocaleString('zh-TW'), lbl: '參賽人次' },
        { num: m.matches?.toLocaleString('zh-TW'), lbl: '有效對局數' },
        { num: (m.totalEntries || m.entries?.length || 0).toLocaleString('zh-TW'), lbl: '活躍牌組原型' }
      ]
    : [
        { num: '—', lbl: '納入標準賽事' },
        { num: '—', lbl: '參賽人次' },
        { num: '—', lbl: '有效對局數' },
        { num: '—', lbl: '活躍牌組原型' }
      ];

  const top10Cards = top10.map((entry, idx) => {
    const rank = idx + 1;
    const tokens = (entry.representative?.energy || []).map((e) => renderEnergyToken(e, 'sm')).join('');
    const repSprites = renderPokemonSprites(resolveFeaturedPokemon(entry.representative, state.cardsById, state.spriteMap), 'sm');
    const share = (entry.share * 100).toFixed(1) + '%';
    const wr = entry.winRate != null ? (entry.winRate * 100).toFixed(1) + '%' : '—';
    const primaryEnergy = (entry.representative?.energy?.[0] || 'colorless').toLowerCase();
    return `
      <button class="top10-card" type="button" data-action="inspect-meta" data-id="${esc(entry.id)}" style="--deck-accent:var(--t-${primaryEnergy},var(--accent))">
        <div class="top10-head">
          <span class="top10-rank ${rank === 1 ? 'is-gold' : ''}">#${rank}</span>
          <span class="tokens-inline">${tokens}</span>
          ${entry.champions > 0 ? `<span class="top10-crown">${icon('crown', 13)}${entry.champions}</span>` : ''}
        </div>
        <div class="top10-name-row">
          ${repSprites}
          <strong class="top10-name">${esc(entry.name)}</strong>
        </div>
        <div class="top10-stats">
          <div><span>使用率</span><b>${share}</b></div>
          <div><span>賽事勝率</span><b>${wr}</b></div>
        </div>
      </button>
    `;
  }).join('');

  const top3Spec = top10.slice(0, 3).map((entry, idx) => {
    const repSprites = renderPokemonSprites(resolveFeaturedPokemon(entry.representative, state.cardsById, state.spriteMap), 'sm');
    return `<li><span class="spec-idx">0${idx + 1}</span>${repSprites}<span class="spec-name">${esc(entry.name)}</span><b>${(entry.share * 100).toFixed(1)}%</b></li>`;
  }).join('');

  return `
    <section class="hero">
      <div class="hero-copy">
        <span class="hero-season">${esc(seasonLabel)}</span>
        <h1>Pocket Lab</h1>
        <div class="actions">
          <a class="btn btn-hero-white" href="#catalog">開始組牌</a>
          <a class="btn btn-hero-ink" href="#meta">查看賽事環境</a>
        </div>
      </div>
      <div class="hero-spec" aria-label="當季環境摘要">
        <div class="hero-spec-head">
          <span class="swiss-code">目前使用率前三</span>
          <span class="swiss-code">${m ? `${m.season} 前三` : '—'}</span>
        </div>
        <ul class="hero-spec-list">
          ${top3Spec || '<li><span class="spec-idx">--</span><span class="spec-name">等待賽事環境快照載入</span></li>'}
        </ul>
        <div class="hero-spec-foot">
          <span>${state.cardsMissing ? '卡庫尚未載入' : `繁中圖鑑 ${state.cards.length.toLocaleString('zh-TW')} 張`}</span>
          <span>已存 ${state.decks.length} 套牌組</span>
        </div>
      </div>
    </section>

    <section class="metrics" aria-label="當季賽事統計">
      ${metrics.map((x) => `<div class="metric-cell"><strong class="metric-num">${esc(x.num)}</strong><span class="metric-lbl">${esc(x.lbl)}</span></div>`).join('')}
    </section>

    <section class="block-section panel">
      <div class="section-head">
        <div>
          <h2>目前使用率前十對手</h2>
          <p class="sub">${m ? `${formatDate(m.windowStart)} – ${formatDate(m.latestEvent)}` : '未載入'}</p>
        </div>
        <a class="text-link" href="#meta">查看全部 ${m?.totalEntries || m?.entries?.length || ''} 個原型 →</a>
      </div>
      ${top10Cards ? `<div class="top10-grid">${top10Cards}</div>` : '<div class="empty-box">暫無賽事快照</div>'}
    </section>

    ${renderHomeShowcaseSection()}

    <section class="entry-bento" aria-label="快速入口">
      <a class="entry-card is-wide" href="#catalog">
        <div class="entry-top">${icon('catalog', 20)}<strong>繁中卡牌圖鑑與組牌</strong></div>
        <span class="entry-go">進入圖鑑 →</span>
      </a>
      <a class="entry-card" href="#decks">
        <div class="entry-top">${icon('decks', 20)}<strong>我的牌組</strong></div>
        <span class="entry-go">管理牌組 →</span>
      </a>
      <a class="entry-card" href="#battle">
        <div class="entry-top">${icon('battle', 20)}<strong>對戰測試</strong></div>
        <span class="entry-go">前往測試 →</span>
      </a>
    </section>
  `;
}

// 右側草稿面板（桌面側欄 & 手機抽屜共用）
function getEffectIndex() {
  if (!state.effectIndex || state.effectIndex.sourceCards !== state.cards) {
    state.effectIndex = buildCardEffectIndex(state.cards);
  }
  return state.effectIndex;
}

export function renderDraftPanel() {
  const draft = state.draft || { name: '未命名牌組', cards: [], energy: [] };
  const total = deckTotalCount(draft);
  const issues = state.cardsMissing ? ['等待卡庫 cards.json 後執行完整合法性校驗'] : validateDeck(draft, state.cardsById);
  const valid = !state.cardsMissing && issues.length === 0;
  const draftSprites = renderPokemonSprites(resolveFeaturedPokemon(draft, state.cardsById, state.spriteMap), 'sm');

  const draftCards = draft.cards || [];
  const ownership = evaluateDeckOwnership(draft, state.collection, state.cardsById);

  let rowsHtml = '';
  for (let idx = 0; idx < draftCards.length; idx++) {
    const item = draftCards[idx];
    const card = state.cardsById.get(item.id);
    const color = card ? cardPrimaryTypes(card)[0].color : 'var(--text-faint)';
    const ownInfo = ownership.byEntryIndex[idx];
    const missHtml = state.showMissingBadges && ownInfo && ownInfo.missing > 0
      ? `<span class="miss-pill ${ownInfo.ownedForSlot === 0 ? 'is-none' : 'is-short'}">${ownInfo.ownedForSlot === 0 ? '未持有' : `缺 ${ownInfo.missing}`}</span>`
      : '';
    const exactVars = card ? findExactEffectVariants(card) : [];
    const swapBtnHtml = exactVars.length > 1
      ? `<button class="draft-swap-btn" type="button" data-action="pick-card-variant" data-id="${esc(item.id)}" data-mode="swap-draft" title="切換同效果版本">換版</button>`
      : '';
    rowsHtml += `
      <li class="draft-row" draggable="true" data-id="${esc(item.id)}">
        <span class="draft-bar" style="background:${color}"></span>
        <div class="draft-reorder">
          <button type="button" data-action="move-draft-card" data-id="${esc(item.id)}" data-dir="-1" aria-label="上移 ${esc(card?.name || item.id)}" ${idx === 0 ? 'disabled' : ''}>▲</button>
          <button type="button" data-action="move-draft-card" data-id="${esc(item.id)}" data-dir="1" aria-label="下移 ${esc(card?.name || item.id)}" ${idx === draftCards.length - 1 ? 'disabled' : ''}>▼</button>
        </div>
        <button class="draft-card-btn" type="button" data-action="inspect-card" data-id="${esc(item.id)}">
          <span class="draft-card-name">${esc(card?.name || item.id)}</span>
          <small class="draft-card-id">${esc(item.id)}${missHtml}</small>
        </button>
        ${swapBtnHtml}
        <div class="draft-stepper">
          <button type="button" data-action="remove-card" data-id="${esc(item.id)}" aria-label="減少 ${esc(card?.name || item.id)}">−</button>
          <span class="draft-qty">${item.count}</span>
          <button type="button" data-action="add-card" data-id="${esc(item.id)}" aria-label="增加 ${esc(card?.name || item.id)}">+</button>
        </div>
      </li>
    `;
  }

  const energyButtons = ENERGY_ORDER.map((en) => {
    const active = (draft.energy || []).some((e) => titleCase(e) === en);
    const zh = resolveType(en).zh;
    return `<button class="energy-pick ${active ? 'is-selected' : ''}" type="button" data-action="toggle-draft-energy" data-energy="${en}" aria-pressed="${active}" aria-label="${esc(zh)}">${renderEnergyToken(en, 'lg')}</button>`;
  }).join('');

  return `
    <div class="draft-head">
      <div class="draft-head-top">
        <div class="title-with-sprites">
          <span>目前草稿</span>
          ${draftSprites}
        </div>
        <div class="draft-head-right">
          ${draftCards.length > 1 ? '<button class="mini-pill" type="button" data-action="sort-draft-default" title="依 PTCG Pocket 預設順序整理">預設排序</button>' : ''}
          <button class="mini-pill" type="button" data-action="open-draft-showcase" title="展開 20 張牌桌陳列牆">完整預覽</button>
          <strong class="draft-count ${total === 20 ? 'is-full' : ''}">${total}<small>/20</small></strong>
        </div>
      </div>
      <div class="progress-track is-slim"><i style="width:${Math.min(100, (total / 20) * 100)}%"></i></div>
    </div>
    <div class="draft-body">
      <label class="field-label">
        <span>牌組名稱</span>
        <input id="draft-name" type="text" maxlength="150" value="${esc(draft.name)}" placeholder="輸入牌組名稱">
      </label>
      <div class="draft-energy-box">
        <span class="field-caption">能量區（1–3 種）</span>
        <div class="energy-picker">${energyButtons}</div>
      </div>
      ${renderPokemonPicker(draft, 'draft')}
      ${draftCards.length
        ? `<ul class="draft-list">${rowsHtml}</ul>`
        : '<div class="empty-box is-compact">尚無卡牌</div>'}
      ${renderValidationIssues(valid, issues)}
      <div class="draft-actions">
        <button class="btn btn-primary" type="button" data-action="save-draft">儲存牌組</button>
        <button class="btn btn-outline" type="button" data-action="new-draft">清空新建</button>
        <button class="btn btn-outline is-full-row" type="button" data-action="draft-to-battle">用此牌組對戰測試 →</button>
        <button class="btn btn-outline is-full-row" type="button" data-action="draft-to-play" ${draftCards.length ? '' : 'disabled'}>與 AI 實戰試玩 →</button>
      </div>
    </div>
  `;
}

export function filterCatalogCards() {
  const f = uiState.catalog;
  const qFold = foldText(f.q);
  const effIdx = getEffectIndex();
  const dedupeBase = !f.set && !f.rarity;
  return state.cards.filter((c) => {
    if (effIdx.foilIds.has(c.id)) return false;
    if (dedupeBase && !effIdx.baseIdSet.has(c.id)) return false;
    if (f.set && c.set !== f.set) return false;
    if (f.kind && c.type !== f.kind) return false;
    if (f.subtype && (c.type !== 'trainer' || String(c.subtype || '').toLowerCase() !== f.subtype)) return false;
    if ((f.pokeInclude.length || f.pokeExclude.length) && !matchesPokemonCategoryFilter(c, f.pokeInclude, f.pokeExclude)) {
      return false;
    }
    if (f.stage && c.stage !== f.stage) return false;
    if (!matchesPokemonStatAndDamageFilters(c, f)) return false;
    if (f.rarity && c.rarity !== f.rarity) return false;
    if (f.type) {
      if (f.type === 'trainer') {
        if (c.type !== 'trainer') return false;
      } else if (!(c.types || []).some((t) => String(t).toLowerCase() === f.type)) {
        return false;
      }
    }
    if (f.owned) {
      const cnt = dedupeBase
        ? effIdx.exactVariantsOf(c).reduce((sum, v) => sum + Number(state.collection?.[v.id] || 0), 0)
        : Number(state.collection?.[c.id] || 0);
      if (f.owned === 'missing' && cnt !== 0) return false;
      if (f.owned === 'short' && cnt >= 2) return false;
      if (f.owned === 'owned' && cnt <= 0) return false;
    }
    if (qFold) {
      const hitSelf = (c._search || '').includes(qFold);
      if (!hitSelf) {
        if (!dedupeBase) return false;
        const hitReprint = effIdx.exactVariantsOf(c).some((v) => (v._search || '').includes(qFold));
        if (!hitReprint) return false;
      }
    }
    return true;
  });
}

export function renderSwissSelect({
  id,
  title,
  value = '',
  options = [],
  followUp = false,
  columns = 1,
  disabled = false,
  fullWidth = false
}) {
  const selectable = options.filter((o) => !o.isGroup);
  const activeOpt = selectable.find((o) => String(o.value) === String(value)) || selectable[0];
  const isOpen = uiState.openSelect === id;
  const hasValue = Boolean(value);
  return `
    <div class="swiss-select-wrap ${fullWidth ? 'is-full' : ''}" data-select-wrap="${esc(id)}">
      <button
        type="button"
        id="${esc(id)}"
        class="tag-picker-btn swiss-select-btn ${followUp ? 'select-followup' : ''} ${hasValue ? 'has-active' : ''} ${fullWidth ? 'is-full' : ''}"
        data-action="toggle-swiss-select"
        data-select-id="${esc(id)}"
        aria-haspopup="listbox"
        aria-expanded="${isOpen ? 'true' : 'false'}"
        aria-controls="${esc(id)}-popover"
        ${disabled ? 'disabled' : ''}
      >
        <span class="swiss-select-val">${esc(activeOpt?.label || title || '請選擇')}</span>
        <span class="tag-picker-caret" aria-hidden="true">▾</span>
      </button>
      <div
        id="${esc(id)}-popover"
        class="tag-picker-popover swiss-select-popover ${columns > 1 ? 'is-wide' : ''}"
        role="listbox"
        aria-label="${esc(title)}"
        ${isOpen ? '' : 'hidden'}
      >
        <div class="tag-pop-head">
          <strong>${esc(title)}</strong>
          <button class="mini-reset" type="button" data-action="close-swiss-select">關閉</button>
        </div>
        <div class="swiss-select-list ${columns > 1 ? 'is-grid-2' : ''}">
          ${options.map((o) => {
            if (o.isGroup) {
              return `<div class="swiss-opt-group" role="presentation">${esc(o.label)}</div>`;
            }
            const selected = String(o.value) === String(value);
            return `
              <button
                type="button"
                class="swiss-opt ${selected ? 'is-selected' : ''}"
                data-action="pick-swiss-select"
                data-select-id="${esc(id)}"
                data-value="${esc(o.value)}"
                role="option"
                aria-selected="${selected ? 'true' : 'false'}"
              >
                <span class="swiss-opt-mark" aria-hidden="true">${selected ? '✓' : ''}</span>
                <span class="swiss-opt-label">${esc(o.label)}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

export function renderPokeTagTriggerLabel(f = uiState.catalog) {
  const incCount = f.pokeInclude.length;
  const excCount = f.pokeExclude.length;
  if (!incCount && !excCount) return '寶可夢分類';
  if (incCount === 1 && !excCount) return `✓ ${getPokemonCategoryLabel(f.pokeInclude[0])}`;
  if (!incCount && excCount === 1) return `✕ 非${getPokemonCategoryLabel(f.pokeExclude[0])}`;
  const parts = [];
  if (incCount) parts.push(`✓${incCount}`);
  if (excCount) parts.push(`✕${excCount}`);
  return `分類 ${parts.join(' ')}`;
}

export function renderPokeTagPopoverBody(f = uiState.catalog) {
  const incSet = new Set(f.pokeInclude);
  const excSet = new Set(f.pokeExclude);
  return `
    <div class="tag-pop-head">
      <span class="tag-pop-legend">
        <span class="legend-chip is-inc">✓ 包含</span>
        <span class="legend-chip is-exc">✕ 排除</span>
      </span>
      <span class="tag-pop-actions">
        ${(f.pokeInclude.length || f.pokeExclude.length) ? '<button class="mini-reset" type="button" data-action="clear-poke-tags">清空</button>' : ''}
        <button class="mini-reset" type="button" data-action="close-swiss-select">完成</button>
      </span>
    </div>
    ${POKEMON_CATEGORY_GROUPS.map((g) => `
      <div class="tag-pop-group">
        <div class="tag-pop-title">${esc(g.group)}</div>
        <div class="tag-pop-grid">
          ${g.options.map((o) => {
            const isInc = incSet.has(o.id);
            const isExc = excSet.has(o.id);
            const stateCls = isInc ? 'is-include' : (isExc ? 'is-exclude' : '');
            const mark = isInc ? '✓ ' : (isExc ? '✕ ' : '');
            return `<button class="tag-tri-btn ${stateCls}" type="button" data-action="cycle-poke-tag" data-tag="${esc(o.id)}" aria-pressed="${isInc ? 'true' : (isExc ? 'mixed' : 'false')}">${mark}${esc(o.label)}</button>`;
          }).join('')}
        </div>
      </div>
    `).join('')}
  `;
}

export const HP_RANGE_PRESETS = [
  { label: '≤ 60', min: '', max: '60' },
  { label: '70–100', min: '70', max: '100' },
  { label: '110–140', min: '110', max: '140' },
  { label: '150–180', min: '150', max: '180' },
  { label: '≥ 190', min: '190', max: '' }
];

export const DAMAGE_RANGE_PRESETS = [
  { label: '10–40', min: '10', max: '40' },
  { label: '50–90', min: '50', max: '90' },
  { label: '100–140', min: '100', max: '140' },
  { label: '≥ 150', min: '150', max: '' }
];

export const RETREAT_RANGE_PRESETS = [
  { label: '0 免費', min: '0', max: '0' },
  { label: '0–1 輕撤', min: '0', max: '1' },
  { label: '2 費用', min: '2', max: '2' },
  { label: '3–4 重型', min: '3', max: '4' }
];

function hasOptionalVal(v) {
  return v !== '' && v != null;
}

export function hasActiveCatalogFilters(f = uiState.catalog) {
  return Boolean(
    f.q || f.set || f.type || f.kind || f.subtype ||
    f.pokeInclude.length || f.pokeExclude.length || f.stage ||
    hasOptionalVal(f.hpMin) || hasOptionalVal(f.hpMax) ||
    hasOptionalVal(f.dmgMin) || hasOptionalVal(f.dmgMax) || (f.dmgCats?.length || 0) > 0 ||
    hasOptionalVal(f.retreatMin) || hasOptionalVal(f.retreatMax) ||
    f.rarity || f.owned
  );
}

function formatRangeShort(prefix, min, max, fallback) {
  const hasMin = hasOptionalVal(min);
  const hasMax = hasOptionalVal(max);
  if (!hasMin && !hasMax) return fallback;
  if (hasMin && hasMax) return String(min) === String(max) ? `${prefix} ${min}` : `${prefix} ${min}–${max}`;
  if (hasMin) return `${prefix} ≥ ${min}`;
  return `${prefix} ≤ ${max}`;
}

export function renderHpFilterTriggerLabel(f = uiState.catalog) {
  return formatRangeShort('HP', f.hpMin, f.hpMax, 'HP 範圍');
}

export function renderHpFilterPopoverBody(f = uiState.catalog) {
  const hasHp = hasOptionalVal(f.hpMin) || hasOptionalVal(f.hpMax);
  return `
    <div class="tag-pop-head">
      <strong>HP 範圍（30–250）</strong>
      <span class="tag-pop-actions">
        ${hasHp ? '<button class="mini-reset" type="button" data-action="clear-hp-filter">清空</button>' : ''}
        <button class="mini-reset" type="button" data-action="close-swiss-select">完成</button>
      </span>
    </div>
    <div class="tag-pop-group">
      <div class="range-input-row">
        <input id="filter-hp-min" class="range-num-input" type="number" min="30" max="250" step="10" inputmode="numeric" placeholder="最低 (30)" value="${esc(f.hpMin ?? '')}" aria-label="最低 HP">
        <span class="range-sep">～</span>
        <input id="filter-hp-max" class="range-num-input" type="number" min="30" max="250" step="10" inputmode="numeric" placeholder="最高 (250)" value="${esc(f.hpMax ?? '')}" aria-label="最高 HP">
      </div>
    </div>
    <div class="tag-pop-group">
      <div class="tag-pop-title">常用區間</div>
      <div class="tag-pop-grid">
        ${HP_RANGE_PRESETS.map((p) => {
          const active = String(f.hpMin ?? '') === p.min && String(f.hpMax ?? '') === p.max;
          return `<button class="tag-tri-btn ${active ? 'is-include' : ''}" type="button" data-action="pick-hp-preset" data-min="${esc(p.min)}" data-max="${esc(p.max)}" aria-pressed="${active ? 'true' : 'false'}">${esc(p.label)}</button>`;
        }).join('')}
      </div>
    </div>
  `;
}

export function renderDamageFilterTriggerLabel(f = uiState.catalog) {
  const hasRange = hasOptionalVal(f.dmgMin) || hasOptionalVal(f.dmgMax);
  const cats = Array.isArray(f.dmgCats) ? f.dmgCats.filter(Boolean) : [];
  if (!hasRange && !cats.length) return '招式傷害';
  const rangeText = hasRange ? formatRangeShort('傷害', f.dmgMin, f.dmgMax, '') : '';
  if (hasRange && !cats.length) return rangeText;
  const catText = cats.length === 1 ? getAttackDamageCategoryLabel(cats[0]) : `特別傷害 ×${cats.length}`;
  if (!hasRange) return catText;
  return `${rangeText} + ${cats.length}類`;
}

export function renderDamageFilterPopoverBody(f = uiState.catalog) {
  const hasRange = hasOptionalVal(f.dmgMin) || hasOptionalVal(f.dmgMax);
  const catSet = new Set(Array.isArray(f.dmgCats) ? f.dmgCats.filter(Boolean) : []);
  const hasAny = hasRange || catSet.size > 0;
  return `
    <div class="tag-pop-head">
      <strong>招式傷害與分類</strong>
      <span class="tag-pop-actions">
        ${hasAny ? '<button class="mini-reset" type="button" data-action="clear-dmg-filter">清空</button>' : ''}
        <button class="mini-reset" type="button" data-action="close-swiss-select">完成</button>
      </span>
    </div>
    <div class="tag-pop-group">
      <div class="tag-pop-title">固定傷害數值範圍（10–250）</div>
      <div class="range-input-row">
        <input id="filter-dmg-min" class="range-num-input" type="number" min="0" max="250" step="10" inputmode="numeric" placeholder="最低 (10)" value="${esc(f.dmgMin ?? '')}" aria-label="最低招式傷害">
        <span class="range-sep">～</span>
        <input id="filter-dmg-max" class="range-num-input" type="number" min="0" max="250" step="10" inputmode="numeric" placeholder="最高 (250)" value="${esc(f.dmgMax ?? '')}" aria-label="最高招式傷害">
      </div>
      <div class="tag-pop-grid">
        ${DAMAGE_RANGE_PRESETS.map((p) => {
          const active = String(f.dmgMin ?? '') === p.min && String(f.dmgMax ?? '') === p.max;
          return `<button class="tag-tri-btn ${active ? 'is-include' : ''}" type="button" data-action="pick-dmg-preset" data-min="${esc(p.min)}" data-max="${esc(p.max)}" aria-pressed="${active ? 'true' : 'false'}">${esc(p.label)}</button>`;
        }).join('')}
      </div>
    </div>
    ${ATTACK_DAMAGE_SPECIAL_GROUPS.map((g) => {
      const allInGrp = g.options.every((o) => catSet.has(o.id));
      return `
        <div class="tag-pop-group">
          <div class="tag-pop-title-row">
            <span class="tag-pop-title">${esc(g.group)}</span>
            <button class="mini-reset" type="button" data-action="toggle-dmg-group" data-group="${esc(g.id)}">${allInGrp ? '取消全選' : '全選'}</button>
          </div>
          <div class="tag-pop-grid">
            ${g.options.map((o) => {
              const active = catSet.has(o.id);
              return `<button class="tag-tri-btn ${active ? 'is-include' : ''}" type="button" data-action="toggle-dmg-cat" data-cat="${esc(o.id)}" aria-pressed="${active ? 'true' : 'false'}">${active ? '✓ ' : ''}${esc(o.label)}</button>`;
            }).join('')}
          </div>
        </div>
      `;
    }).join('')}
  `;
}

export function renderRetreatFilterTriggerLabel(f = uiState.catalog) {
  return formatRangeShort('撤退', f.retreatMin, f.retreatMax, '撤退費用');
}

export function renderRetreatFilterPopoverBody(f = uiState.catalog) {
  const hasRetreat = hasOptionalVal(f.retreatMin) || hasOptionalVal(f.retreatMax);
  const bounds = ['', '0', '1', '2', '3', '4'];
  const minVal = String(f.retreatMin ?? '');
  const maxVal = String(f.retreatMax ?? '');
  return `
    <div class="tag-pop-head">
      <strong>撤退費用範圍（0–4）</strong>
      <span class="tag-pop-actions">
        ${hasRetreat ? '<button class="mini-reset" type="button" data-action="clear-retreat-filter">清空</button>' : ''}
        <button class="mini-reset" type="button" data-action="close-swiss-select">完成</button>
      </span>
    </div>
    <div class="tag-pop-group">
      <div class="tag-pop-title">最低撤退費用</div>
      <div class="tag-pop-grid">
        ${bounds.map((b) => {
          const active = minVal === b;
          const label = b === '' ? '不限' : b;
          return `<button class="tag-tri-btn ${active ? 'is-include' : ''}" type="button" data-action="pick-retreat-bound" data-bound="min" data-value="${esc(b)}" aria-pressed="${active ? 'true' : 'false'}">${esc(label)}</button>`;
        }).join('')}
      </div>
    </div>
    <div class="tag-pop-group">
      <div class="tag-pop-title">最高撤退費用</div>
      <div class="tag-pop-grid">
        ${bounds.map((b) => {
          const active = maxVal === b;
          const label = b === '' ? '不限' : b;
          return `<button class="tag-tri-btn ${active ? 'is-include' : ''}" type="button" data-action="pick-retreat-bound" data-bound="max" data-value="${esc(b)}" aria-pressed="${active ? 'true' : 'false'}">${esc(label)}</button>`;
        }).join('')}
      </div>
    </div>
    <div class="tag-pop-group">
      <div class="tag-pop-title">常用區間</div>
      <div class="tag-pop-grid">
        ${RETREAT_RANGE_PRESETS.map((p) => {
          const active = minVal === p.min && maxVal === p.max;
          return `<button class="tag-tri-btn ${active ? 'is-include' : ''}" type="button" data-action="pick-retreat-preset" data-min="${esc(p.min)}" data-max="${esc(p.max)}" aria-pressed="${active ? 'true' : 'false'}">${esc(p.label)}</button>`;
        }).join('')}
      </div>
    </div>
  `;
}

export function renderCatalogGridHtml() {
  if (state.cardsMissing) {
    return `
      <div class="empty-box is-dashed">
        <strong>卡庫暫未載入</strong>
        <div class="actions">
          <a class="btn btn-primary" href="?fixture=1#catalog">開啟展示樣板</a>
          <a class="btn btn-outline" href="#meta">查看賽事環境</a>
        </div>
      </div>
    `;
  }

  const filtered = filterCatalogCards();
  const f = uiState.catalog;
  const totalPages = Math.max(1, Math.ceil(filtered.length / f.perPage));
  f.page = Math.min(Math.max(1, f.page), totalPages);
  const start = (f.page - 1) * f.perPage;
  const slice = filtered.slice(start, start + f.perPage);
  const inDeckMap = getCardMapCount(state.draft);
  const effIdx = getEffectIndex();
  const dedupeBase = !f.set && !f.rarity;
  const inDeckByKey = new Map();
  const activeCardByKey = new Map();
  if (dedupeBase) {
    for (const entry of (state.draft?.cards || [])) {
      const dc = state.cardsById.get(entry.id);
      if (!dc) continue;
      const ek = effIdx.keyOf(dc);
      inDeckByKey.set(ek, (inDeckByKey.get(ek) || 0) + Number(entry.count || 0));
      if (!activeCardByKey.has(ek) && !effIdx.foilIds.has(dc.id)) activeCardByKey.set(ek, dc);
    }
  }

  if (slice.length === 0) {
    return `<div class="empty-box is-dashed">
      <strong>沒有符合的卡牌</strong>
      <button class="btn btn-outline" type="button" data-action="reset-catalog-filters">重設篩選</button>
    </div>`;
  }

  return `
    <div class="catalog-meta-bar">
      <span>符合 <b>${filtered.length}</b> 張卡牌（第 ${f.page} / ${totalPages} 頁）</span>
      <div class="actions">
        ${hasActiveCatalogFilters(f) ? '<button class="text-link" type="button" data-action="reset-catalog-filters">清除篩選</button>' : ''}
        <button class="text-link" type="button" data-action="open-collection-tools">批次管理收藏</button>
        ${state.catalog ? `<button class="text-link" type="button" data-action="show-catalog-audit">查看系列收錄完備度 →</button>` : ''}
      </div>
    </div>
    <div class="card-grid">
      ${slice.map((c, idx) => {
        const ek = effIdx.keyOf(c);
        const exactVars = effIdx.exactVariantsOf(c);
        const displayCard = (dedupeBase && activeCardByKey.get(ek)) || c;
        const inDeckCount = dedupeBase ? (inDeckByKey.get(ek) || 0) : (inDeckMap.get(c.id) || 0);
        const ownedCount = dedupeBase
          ? exactVars.reduce((sum, v) => sum + Number(state.collection?.[v.id] || 0), 0)
          : (state.collection?.[c.id] || 0);
        return renderCardFace(displayCard, {
          showDeckAction: true,
          useAtlas: false,
          eager: idx < 10,
          inDeckCount,
          variantCount: exactVars.length,
          ownedCount,
          showMissing: state.showMissingBadges
        });
      }).join('')}
    </div>
    <div class="pager">
      <button class="btn btn-outline" type="button" data-action="catalog-page" data-page="${f.page - 1}" ${f.page <= 1 ? 'disabled' : ''}>上一頁</button>
      <span class="pager-num">第 ${f.page} / ${totalPages} 頁</span>
      <button class="btn btn-outline" type="button" data-action="catalog-page" data-page="${f.page + 1}" ${f.page >= totalPages ? 'disabled' : ''}>下一頁</button>
    </div>
  `;
}

// 2. 卡牌圖鑑 #catalog
export function renderCatalog() {
  const f = uiState.catalog;
  const sets = state.catalog?.sets || [...new Set(state.cards.map((c) => c.set).filter(Boolean))].map((id) => ({ id, name: id }));
  const rarities = [...new Set(state.cards.map((c) => c.rarity).filter(Boolean))];

  const typeChips = FILTER_TYPES.map((t) => {
    const active = f.type === t;
    const meta = resolveType(t);
    return `<button class="chip-filter ${active ? 'is-active' : ''}" type="button" data-action="catalog-type" data-type="${t}" aria-label="${esc(meta.zh)}" title="${esc(meta.zh)}">${renderEnergyToken(t, 'sm')}</button>`;
  }).join('');

  return `
    <div class="page-head">
      <h1>卡牌圖鑑</h1>
    </div>
    <div class="catalog-layout">
      <div class="catalog-main panel">
        <div class="search-box">
          ${icon('search', 18)}
          <input id="catalog-q" type="search" value="${esc(f.q)}" placeholder="搜尋卡名（支援簡體/繁中）、卡號、招式或效果…" autocomplete="off">
        </div>
        <div class="filter-bar">
          <div class="chip-row" role="group" aria-label="屬性篩選">
            <button class="chip-filter ${!f.type ? 'is-active' : ''}" type="button" data-action="catalog-type" data-type="">全部屬性</button>
            ${typeChips}
          </div>
          <div class="select-row">
            ${renderSwissSelect({
              id: 'filter-set',
              title: '選擇卡包系列',
              value: f.set,
              columns: 2,
              options: [
                { value: '', label: '全部系列' },
                ...sets.map((s) => ({ value: s.id, label: `${s.id} ${s.name || ''}`.trim() }))
              ]
            })}
            ${renderSwissSelect({
              id: 'filter-kind',
              title: '選擇卡牌類別',
              value: f.kind,
              options: [
                { value: '', label: '全部類別' },
                { value: 'pokemon', label: '寶可夢' },
                { value: 'trainer', label: '訓練家' }
              ]
            })}
            ${(f.kind === 'trainer' || f.type === 'trainer') ? `
              ${renderSwissSelect({
                id: 'filter-subtype',
                title: '選擇訓練家子類',
                value: f.subtype,
                followUp: true,
                options: [
                  { value: '', label: '全部訓練家' },
                  ...TRAINER_SUBTYPE_OPTIONS.map((o) => ({ value: o.id, label: o.label }))
                ]
              })}
            ` : `
              ${renderSwissSelect({
                id: 'filter-stage',
                title: '選擇進化階段',
                value: f.stage,
                followUp: f.kind === 'pokemon',
                options: [
                  { value: '', label: '全部階段' },
                  { value: 'basic', label: '基礎' },
                  { value: 'stage1', label: '1階進化' },
                  { value: 'stage2', label: '2階進化' }
                ]
              })}
              <div class="tag-picker-wrap">
                <button
                  type="button"
                  id="poke-tag-trigger"
                  class="tag-picker-btn ${(f.kind === 'pokemon' || f.pokeInclude.length || f.pokeExclude.length) ? 'select-followup' : ''} ${(f.pokeInclude.length || f.pokeExclude.length) ? 'has-active' : ''}"
                  data-action="toggle-poke-popover"
                  aria-expanded="${f.pokeTagOpen ? 'true' : 'false'}"
                  aria-controls="poke-tag-popover"
                >
                  <span id="poke-tag-trigger-text">${esc(renderPokeTagTriggerLabel(f))}</span>
                  <span class="tag-picker-caret" aria-hidden="true">▾</span>
                </button>
                <div id="poke-tag-popover" class="tag-picker-popover" ${f.pokeTagOpen ? '' : 'hidden'}>
                  ${renderPokeTagPopoverBody(f)}
                </div>
              </div>
              <div class="tag-picker-wrap swiss-select-wrap" data-select-wrap="filter-hp">
                <button
                  type="button"
                  id="filter-hp"
                  class="tag-picker-btn swiss-select-btn ${f.kind === 'pokemon' || hasOptionalVal(f.hpMin) || hasOptionalVal(f.hpMax) ? 'select-followup' : ''} ${hasOptionalVal(f.hpMin) || hasOptionalVal(f.hpMax) ? 'has-active' : ''}"
                  data-action="toggle-swiss-select"
                  data-select-id="filter-hp"
                  aria-haspopup="dialog"
                  aria-expanded="${uiState.openSelect === 'filter-hp' ? 'true' : 'false'}"
                  aria-controls="filter-hp-popover"
                >
                  <span class="swiss-select-val" id="filter-hp-label">${esc(renderHpFilterTriggerLabel(f))}</span>
                  <span class="tag-picker-caret" aria-hidden="true">▾</span>
                </button>
                <div id="filter-hp-popover" class="tag-picker-popover swiss-select-popover swiss-range-popover" role="dialog" aria-label="HP 範圍篩選" ${uiState.openSelect === 'filter-hp' ? '' : 'hidden'}>
                  ${renderHpFilterPopoverBody(f)}
                </div>
              </div>
              <div class="tag-picker-wrap swiss-select-wrap" data-select-wrap="filter-damage">
                <button
                  type="button"
                  id="filter-damage"
                  class="tag-picker-btn swiss-select-btn ${f.kind === 'pokemon' || hasOptionalVal(f.dmgMin) || hasOptionalVal(f.dmgMax) || (f.dmgCats?.length || 0) > 0 ? 'select-followup' : ''} ${hasOptionalVal(f.dmgMin) || hasOptionalVal(f.dmgMax) || (f.dmgCats?.length || 0) > 0 ? 'has-active' : ''}"
                  data-action="toggle-swiss-select"
                  data-select-id="filter-damage"
                  aria-haspopup="dialog"
                  aria-expanded="${uiState.openSelect === 'filter-damage' ? 'true' : 'false'}"
                  aria-controls="filter-damage-popover"
                >
                  <span class="swiss-select-val" id="filter-damage-label">${esc(renderDamageFilterTriggerLabel(f))}</span>
                  <span class="tag-picker-caret" aria-hidden="true">▾</span>
                </button>
                <div id="filter-damage-popover" class="tag-picker-popover swiss-select-popover swiss-range-popover is-wide" role="dialog" aria-label="招式傷害篩選" ${uiState.openSelect === 'filter-damage' ? '' : 'hidden'}>
                  ${renderDamageFilterPopoverBody(f)}
                </div>
              </div>
              <div class="tag-picker-wrap swiss-select-wrap" data-select-wrap="filter-retreat">
                <button
                  type="button"
                  id="filter-retreat"
                  class="tag-picker-btn swiss-select-btn ${f.kind === 'pokemon' || hasOptionalVal(f.retreatMin) || hasOptionalVal(f.retreatMax) ? 'select-followup' : ''} ${hasOptionalVal(f.retreatMin) || hasOptionalVal(f.retreatMax) ? 'has-active' : ''}"
                  data-action="toggle-swiss-select"
                  data-select-id="filter-retreat"
                  aria-haspopup="dialog"
                  aria-expanded="${uiState.openSelect === 'filter-retreat' ? 'true' : 'false'}"
                  aria-controls="filter-retreat-popover"
                >
                  <span class="swiss-select-val" id="filter-retreat-label">${esc(renderRetreatFilterTriggerLabel(f))}</span>
                  <span class="tag-picker-caret" aria-hidden="true">▾</span>
                </button>
                <div id="filter-retreat-popover" class="tag-picker-popover swiss-select-popover swiss-range-popover" role="dialog" aria-label="撤退費用篩選" ${uiState.openSelect === 'filter-retreat' ? '' : 'hidden'}>
                  ${renderRetreatFilterPopoverBody(f)}
                </div>
              </div>
            `}
            ${renderSwissSelect({
              id: 'filter-rarity',
              title: '選擇稀有度',
              value: f.rarity,
              columns: 2,
              options: [
                { value: '', label: '全部稀有度' },
                ...rarities.map((r) => ({ value: r, label: r }))
              ]
            })}
            ${renderSwissSelect({
              id: 'filter-owned',
              title: '選擇持有狀態',
              value: f.owned,
              options: [
                { value: '', label: '全部持有狀態' },
                { value: 'missing', label: '遊戲內未持有 (0 張)' },
                { value: 'short', label: '未滿編 (< 2 張)' },
                { value: 'owned', label: '已持有 (≥ 1 張)' }
              ]
            })}
          </div>
        </div>
        <div id="catalog-results">${renderCatalogGridHtml()}</div>
      </div>
      <aside class="draft-sidebar panel" id="draft-sidebar" aria-label="草稿牌組編輯器">
        ${renderDraftPanel()}
      </aside>
    </div>
  `;
}

// 3. 我的牌組 #decks
export function renderDecks() {
  const selected = state.decks.find((d) => d.id === state.selectedDeckId) || state.decks[0] || null;
  if (selected && state.selectedDeckId !== selected.id) state.selectedDeckId = selected.id;

  const listHtml = state.decks.map((d) => {
    const cnt = deckTotalCount(d);
    const active = selected?.id === d.id;
    const isFeatured = state.featuredDeckId === d.id;
    const tokens = (d.energy || []).map((e) => renderEnergyToken(e, 'sm')).join('');
    const repSprites = renderPokemonSprites(resolveFeaturedPokemon(d, state.cardsById, state.spriteMap), 'sm');
    return `
      <button class="saved-deck-item ${active ? 'is-active' : ''}" type="button" data-action="select-deck" data-id="${esc(d.id)}">
        <span class="saved-top">
          <span class="saved-title-wrap">
            ${repSprites}
            <strong>${esc(d.name)}</strong>
          </span>
          <span class="saved-cnt ${cnt === 20 ? 'is-ok' : ''}">${cnt}/20</span>
        </span>
        <span class="saved-bottom">
          <span class="tokens-inline">${tokens || '<small class="muted">未選能量</small>'}${isFeatured ? '<span class="tag-opp">首頁陳列</span>' : ''}</span>
          <small class="muted">${formatDate(d.updatedAt)}</small>
        </span>
      </button>
    `;
  }).join('');

  let detailHtml = '';
  if (!selected) {
    detailHtml = `<div class="empty-box is-dashed">
      <strong>還沒有已儲存的牌組</strong>
      <div class="actions">
        <button class="btn btn-primary" type="button" data-action="open-qr-import">${icon('scan', 16)}掃碼匯入牌組</button>
        <a class="btn btn-outline" href="#catalog">前往圖鑑組牌</a>
        <button class="btn btn-outline" type="button" data-action="import-deck-trigger">匯入 JSON 牌表</button>
      </div>
    </div>`;
  } else {
    const expanded = (selected.cards || []).map((entry) => ({
      ...entry,
      card: state.cardsById.get(entry.id)
    }));
    const slotsCount = expanded.reduce((s, e) => s + e.count, 0);
    const emptySlots = Math.max(0, 20 - slotsCount);
    const issues = state.cardsMissing ? ['等待卡庫後校驗'] : validateDeck(selected, state.cardsById);
    const isValid = !state.cardsMissing && issues.length === 0;
    const pkCount = expanded.filter((x) => x.card?.type === 'pokemon').reduce((s, x) => s + x.count, 0);
    const trCount = expanded.filter((x) => x.card?.type === 'trainer').reduce((s, x) => s + x.count, 0);
    const isFeatured = state.featuredDeckId === selected.id;
    const isShowcase = uiState.decks.view === 'showcase';

    const featuredList = resolveFeaturedPokemon(selected, state.cardsById, state.spriteMap);
    const detailSprites = renderPokemonSprites(featuredList, 'lg');
    const ownership = evaluateDeckOwnership(selected, state.collection, state.cardsById);
    const ownSummaryText = state.showMissingBadges && slotsCount > 0
      ? (ownership.totalMissing > 0 ? ` · 缺 ${ownership.totalMissing} 張未持有` : ' · 已集齊')
      : '';

    const viewBody = isShowcase
      ? renderDeckShowcase(selected, state.cardsById, {
          valid: isValid,
          spriteMap: state.spriteMap,
          featuredPokemon: featuredList,
          collection: state.collection,
          showMissing: state.showMissingBadges
        })
      : `<div class="slot-grid">
          ${expanded.map((e, i) => renderDeckMiniSlot(e.card, e.count, e.id, {
            useAtlas: true,
            showMissing: state.showMissingBadges,
            missingCount: ownership.byEntryIndex[i]?.missing || 0,
            ownedForSlot: ownership.byEntryIndex[i]?.ownedForSlot || 0
          })).join('')}
          ${Array.from({ length: emptySlots }, () => '<div class="deck-slot is-empty"><span>空位</span></div>').join('')}
        </div>`;

    detailHtml = `
      <div class="deck-detail-head">
        <div class="deck-title-edit">
          <div class="deck-title-input-row">
            ${detailSprites}
            <input id="deck-rename-input" class="deck-name-input" type="text" maxlength="150" value="${esc(selected.name)}" data-deck-id="${esc(selected.id)}" aria-label="牌組名稱">
          </div>
          <p class="sub">共 ${slotsCount} 張（寶可夢 ${pkCount} · 訓練家 ${trCount}${ownSummaryText}） · 更新於 ${formatDate(selected.updatedAt)}</p>
        </div>
        <div class="deck-head-right">
          <button class="mini-pill ${state.showMissingBadges ? 'is-on' : ''}" type="button" data-action="toggle-missing-badges" title="切換顯示或隱藏未持有卡牌標記">${state.showMissingBadges ? '缺卡標記：開' : '缺卡標記：關'}</button>
          <div class="seg-group" role="group" aria-label="牌組檢視方式">
            <button class="seg-btn ${isShowcase ? 'is-active' : ''}" type="button" data-action="set-decks-view" data-view="showcase">完整陳列 (5×4)</button>
            <button class="seg-btn ${!isShowcase ? 'is-active' : ''}" type="button" data-action="set-decks-view" data-view="compact">精簡清單</button>
          </div>
          <div class="tokens-inline">${(selected.energy || []).map((e) => renderEnergyToken(e, 'md')).join('')}</div>
        </div>
      </div>
      <div class="actions spaced block-gap">
        <div class="actions">
          <button class="btn btn-primary" type="button" data-action="open-deck-showcase" data-id="${esc(selected.id)}">沉浸大螢幕預覽</button>
          <button class="btn btn-primary" type="button" data-action="open-deck-optimizer" data-id="${esc(selected.id)}" ${isValid ? '' : 'disabled'}>牌組 AI 優化</button>
          <button class="btn btn-outline" type="button" data-action="deck-to-battle" data-id="${esc(selected.id)}">${icon('battle', 16)}前往對戰測試</button>
          <button class="btn btn-outline" type="button" data-action="deck-to-play" data-id="${esc(selected.id)}">與 AI 實戰試玩</button>
          <button class="btn btn-outline" type="button" data-action="load-to-draft" data-id="${esc(selected.id)}">載入至草稿編輯</button>
          <button class="btn btn-outline" type="button" data-action="feature-deck" data-id="${esc(selected.id)}">${isFeatured ? '★ 已陳列於首頁' : '☆ 設為首頁陳列'}</button>
          <button class="btn btn-outline" type="button" data-action="duplicate-deck" data-id="${esc(selected.id)}">${icon('copy', 15)}複製</button>
          <button class="btn btn-outline" type="button" data-action="export-deck-qr" data-id="${esc(selected.id)}" ${isValid ? '' : 'disabled'}>${icon('qr', 15)}遊戲二維碼</button>
          <button class="btn btn-outline" type="button" data-action="export-deck" data-id="${esc(selected.id)}">${icon('download', 15)}匯出 JSON</button>
        </div>
        <button class="btn btn-danger" type="button" data-action="delete-deck" data-id="${esc(selected.id)}">刪除</button>
      </div>
      <div class="block-gap">${viewBody}</div>
      ${renderValidationIssues(isValid, issues, 'block-gap')}
      ${renderDeckEnergyMismatchWarn(selected, '此牌組能量區', 'block-gap')}
    `;
  }

  return `
    <div class="page-head">
      <h1>我的牌組</h1>
    </div>
    <div class="decks-layout">
      <aside class="panel decks-list-col">
        <div class="actions block-gap">
          <button class="btn btn-primary" type="button" data-action="open-qr-import">${icon('scan', 15)}掃碼匯入</button>
          <button class="btn btn-outline" type="button" data-action="create-empty-deck">+ 新增空白</button>
          <button class="btn btn-outline" type="button" data-action="import-deck-trigger">${icon('upload', 15)}匯入 JSON</button>
        </div>
        <div class="saved-deck-list">
          ${listHtml || '<div class="empty-box is-compact">尚無本地牌組</div>'}
        </div>
      </aside>
      <section class="panel decks-detail-col">${detailHtml}</section>
    </div>
  `;
}

// 4. 賽事環境 #meta
export function renderMeta() {
  const m = state.meta;
  if (!m) {
    return `<div class="page-head"><h1>賽事環境排行</h1></div><div class="empty-box is-dashed">尚未載入賽事快照</div>`;
  }
  const f = uiState.meta;
  const qFold = foldText(f.q);
  let list = [...(m.entries || [])];

  // 紀錄原始使用率排名（前十作為對戰對手基準）
  const usageRank = new Map();
  (m.entries || []).forEach((e, idx) => usageRank.set(e.id, idx + 1));

  if (f.sort === 'winRate') {
    list.sort((a, b) => (b.winRate ?? -1) - (a.winRate ?? -1) || b.count - a.count);
  } else if (f.sort === 'champions') {
    list.sort((a, b) => b.champions - a.champions || b.count - a.count);
  } else if (f.sort === 'top8') {
    list.sort((a, b) => b.top8 - a.top8 || b.count - a.count);
  }

  if (qFold) {
    list = list.filter((e) => (e._search || foldText(`${e.name} ${e.nameEn || ''} ${e.id}`)).includes(qFold));
  }

  const maxShare = Math.max(0.01, ...(m.entries || []).map((e) => e.share || 0));
  const totalPages = Math.max(1, Math.ceil(list.length / f.perPage));
  f.page = Math.min(Math.max(1, f.page), totalPages);
  const slice = list.slice((f.page - 1) * f.perPage, f.page * f.perPage);

  const sortButtons = [
    { id: 'count', label: '參賽使用率' },
    { id: 'winRate', label: '賽事勝率' },
    { id: 'champions', label: '冠軍次數' },
    { id: 'top8', label: '八強次數' }
  ].map((s) => `<button class="seg-btn ${f.sort === s.id ? 'is-active' : ''}" type="button" data-action="meta-sort" data-sort="${s.id}">${s.label}</button>`).join('');

  return `
    <div class="page-head">
      <h1>賽事環境 · ${esc(m.seasonName || m.season)}</h1>
    </div>

    <div class="panel">
      <div class="meta-toolbar">
        <div class="seg-group" role="group" aria-label="排行榜排序方式">${sortButtons}</div>
        <div class="search-box is-inline">
          ${icon('search', 16)}
          <input id="meta-q" type="search" value="${esc(f.q)}" placeholder="篩選原型名稱…" autocomplete="off">
        </div>
      </div>

      ${m.truncated ? `<div class="status-note">目前僅顯示使用率前 ${m.entries.length} 個原型（共 ${m.totalEntries} 個）。<button class="text-link" type="button" data-action="load-full-meta">載入全部 ${m.totalEntries} 個原型 →</button></div>` : ''}

      <div class="meta-table-head">
        <span>排名</span><span>牌組原型</span><span>使用率佔比</span><span>賽事勝率（對比 50%）</span><span>冠軍</span>
      </div>
      <div class="meta-list">
        ${slice.length ? slice.map((e) => renderShareBar(e, maxShare, usageRank.get(e.id) || 999)).join('') : '<div class="empty-box">沒有符合的原型</div>'}
      </div>

      <div class="pager">
        <button class="btn btn-outline" type="button" data-action="meta-page" data-page="${f.page - 1}" ${f.page <= 1 ? 'disabled' : ''}>上一頁</button>
        <span class="pager-num">第 ${f.page} / ${totalPages} 頁 · 共 ${list.length} 個原型</span>
        <button class="btn btn-outline" type="button" data-action="meta-page" data-page="${f.page + 1}" ${f.page >= totalPages ? 'disabled' : ''}>下一頁</button>
      </div>
    </div>
  `;
}

function renderTrainingBenchmarkSection() {
  const manifest = state.modelManifest;
  const bench = manifest?.benchmark;
  if (!bench) return '';
  const mirror = bench.mirror;
  const cardEval = bench.cardPoolEvaluated || {};
  const vsBase = bench.vsBaseline || {};
  const mirrorWrText = mirror?.winRate != null ? (mirror.winRate * 100).toFixed(2) + '%' : '—';
  const mirrorScoreText = mirror?.score != null ? (mirror.score * 100).toFixed(2) + '%' : '—';
  const baseScoreText = vsBase?.score != null ? (vsBase.score * 100).toFixed(2) + '%' : '—';
  const rankRows = (mirror?.byRank || []).map((r) => `
    <tr>
      <td class="num">#${r.rank}</td>
      <td>${esc(r.name)}</td>
      <td class="num">${r.total || 500}</td>
      <td class="num">${r.wins}/${r.draws}/${r.losses}</td>
      <td class="num"><strong>${(r.winRate * 100).toFixed(1)}%</strong></td>
      <td class="num">${r.first ? `${r.first.wins}/${r.first.draws}/${r.first.losses}` : '—'}</td>
      <td class="num">${r.second ? `${r.second.wins}/${r.second.draws}/${r.second.losses}` : '—'}</td>
    </tr>
  `).join('');

  return `
    <details class="panel block-gap bench-details">
      <summary class="bench-summary">
        <div>
          <h2>C1-V3 千萬局全卡池訓練與 10×500 局（5,000 局）基準參考</h2>
          <p class="sub">主力模型 <b>selfplay-cem-v3</b>（新增 <b>${(bench.trainedGamesV3 || 11645480).toLocaleString('zh-TW')}</b> 局 · 累計 <b>${(bench.cumulativeGamesV3 || 11737640).toLocaleString('zh-TW')}</b> 局 · 全 <b>${cardEval.totalDistinctCards || 4577}</b> 張卡每張 ≥<b>${(cardEval.minGamesPerCard || 1200).toLocaleString('zh-TW')}</b> 局 / ≥<b>${(cardEval.minDecisionsPerCard || 2400).toLocaleString('zh-TW')}</b> 次決策考量）</p>
        </div>
        <span class="bench-toggle">展開檢視明細</span>
      </summary>
      <div class="bench-body">
        <div class="bench-cards">
          <div class="bench-card">
            <span class="comp-label">千萬局全卡池訓練與留出驗證（V3 vs V0）</span>
            <strong>${(bench.trainedGamesV3 || 11645480).toLocaleString('zh-TW')} 局訓練 · 對基線得分率 ${baseScoreText}</strong>
            <small>第一階段全卡池 ${cardEval.totalDistinctCards || 4577} 張卡各進行 ${cardEval.minGamesPerCard || 1200} 局完整對局（549.24 萬局，累計 ${(cardEval.totalCardDecisionEvaluations || 10984800).toLocaleString('zh-TW')} 次單卡決策評估），第二階段 48 輪 CEM 聯賽自對弈 614.4 萬局，第三階段於 DeckGym 精確規則引擎 2,160 局留出測試取得 ${vsBase.wins || 1314}勝 ${vsBase.draws || 32}和 ${vsBase.losses || 814}敗（${baseScoreText}，超越 V1 的 60.62% 與 V2 的 58.77%）。</small>
          </div>
          <div class="bench-card">
            <span class="comp-label">榜首對前十 10×500 局（5,000 局完整流程）基準</span>
            <strong>${mirrorWrText} 勝率 · ${mirrorScoreText} 積分（${mirror?.wins || 0}勝 ${mirror?.draws || 0}和 ${mirror?.losses || 0}敗）</strong>
            <small>代表牌組：${esc(mirror?.playerDeck?.name || '超級噴火龍Yex · 炎帝ex')}（雙方均使用 V3 權重，每個對手固定進行先攻 250 局 + 後攻 250 局 = 500 局完整流程對局）。</small>
          </div>
        </div>
        ${rankRows ? `
          <div class="bench-table-wrap">
            <table class="bench-table">
              <thead>
                <tr><th>排名</th><th>對手原型</th><th>局數</th><th>勝/和/敗</th><th>對戰勝率</th><th>先攻 250 局</th><th>後攻 250 局</th></tr>
              </thead>
              <tbody>${rankRows}</tbody>
            </table>
          </div>` : ''}
      </div>
    </details>
  `;
}

// 實戰玩家可選目前草稿或已存牌組。
export function resolvePlayDeckByKey(key) {
  const draft = state.draft;
  const hasDraft = Boolean(draft?.cards?.length);
  const draftDeck = hasDraft ? {
    id: '__draft__',
    name: `${draft.name || '目前草稿'}（草稿）`,
    cards: draft.cards || [],
    energy: draft.energy || [],
    featuredPokemon: draft.featuredPokemon || [],
    isDraft: true
  } : null;

  if (key === '__draft__' && draftDeck) return draftDeck;
  const saved = state.decks.find((d) => d.id === key);
  if (saved) return saved;

  if (draftDeck && deckTotalCount(draftDeck) === 20) return draftDeck;
  return state.decks.find(d => d.id === state.selectedDeckId) || state.decks[0] || draftDeck;
}

export function resolvePlayPlan() {
  const b = uiState.battle;
  const playerDeck = resolvePlayDeckByKey(b.playPlayerDeckId);
  const pool = playOpponents(state.meta, playerDeck);
  const single = pool.find(({ aiDeck }) => aiDeck.id === b.playAiDeckKey);
  const targets = single ? [single] : pool;
  const ready = targets.filter(({ key }) => b.playStrategies[key]).length;
  const legal = deck => deck && deckTotalCount(deck) === 20
    && (state.cardsMissing || !validateDeck(deck, state.cardsById).length);
  if (state.runtimeFn && playerDeck) ensureCardCoverage(playerDeck.cards.map(c => c.id));
  const unsupported = getUnsupportedCards(playerDeck?.cards);
  let issue = '';
  if (!playerDeck) issue = '請先選擇玩家牌組';
  else if (!legal(playerDeck)) issue = '玩家牌組未符合 20 張合法規則，請先補齊或選用其他牌組。';
  else if (unsupported.length) issue = '玩家牌組含暫不支援對戰的卡牌：' + unsupported.map(c => c.id).join('、');
  else if (!single && (pool.length !== 10 || new Set(pool.map(t => t.aiDeck.id)).size !== 10)) {
    issue = '目前環境不足十組對手，請先指定對手。';
  } else {
    const bad = targets.find(({ aiDeck }) => !legal(aiDeck) || getUnsupportedCards(aiDeck.cards).length);
    if (bad) issue = '第 ' + bad.rank + ' 名「' + bad.aiDeck.name + '」暫時無法對戰，請先指定其他對手。';
  }
  return { playerDeck, pool, targets, single, issue, ready, complete: !issue && ready === targets.length };
}

export function renderPlayTrainProgress(progress) {
  if (!progress?.running) return '';
  const pct = Math.min(99, Math.floor(progress.frac * 100));
  const counter = progress.total > 1 ? ` · ${progress.completed + 1} / ${progress.total}` : '';
  return `
    <div class="strategy-synth-banner is-running play-train-banner">
      <div class="strategy-synth-head">
        <div>
          <strong>訓練對手${counter} · ${pct}%</strong>
          <div class="play-train-sub">#${progress.rank} ${esc(progress.aiDeckName)}</div>
        </div>
        <button class="btn btn-outline" type="button" data-action="cancel-play-train">取消</button>
      </div>
      <div class="progress-track is-slim"><i style="width:${pct}%"></i></div>
    </div>
  `;
}

function renderPlayRoster(pool) {
  const { playStrategies, playTrainProgress } = uiState.battle;
  return `<ol class="play-roster">${pool.map(({ rank, aiDeck, key }) => {
    const ready = Boolean(playStrategies[key]);
    const active = playTrainProgress?.rank === rank;
    const sprites = resolveFeaturedPokemon(aiDeck, state.cardsById, state.spriteMap);
    return `<li data-play-rank="${rank}">
      <b>${String(rank).padStart(2, '0')}</b>
      <span>${renderPokemonSprites(sprites, 'sm')}</span>
      <strong>${esc(aiDeck.name)}</strong>
      <span class="play-ready" data-status="${ready ? 'ready' : active ? 'active' : 'idle'}">${ready ? '已就緒' : active ? '訓練中' : '待訓練'}</span>
    </li>`;
  }).join('')}</ol>`;
}

function renderPlayStatusPills(status) {
  if (!status) return '';
  const pills = [];
  if (status & ST_TOXIC40) pills.push('<span class="play-status is-poison">劇毒 40</span>');
  else if ((status & (ST_TOXIC20 | ST_POISON)) === (ST_TOXIC20 | ST_POISON)) pills.push('<span class="play-status is-poison">劇毒 30</span>');
  else if (status & ST_TOXIC20) pills.push('<span class="play-status is-poison">劇毒 20</span>');
  else if (status & ST_POISON) pills.push('<span class="play-status is-poison">中毒</span>');
  if (status & ST_BURN) pills.push('<span class="play-status is-burn">灼傷</span>');
  if (status & ST_DEEP_SLEEP) pills.push('<span class="play-status is-sleep">深眠</span>');
  else if (status & ST_SLEEP) pills.push('<span class="play-status is-sleep">睡眠</span>');
  if (status & ST_PARALYZE) pills.push('<span class="play-status is-paralyze">麻痺</span>');
  if (status & ST_CONFUSE) pills.push('<span class="play-status is-confuse">混亂</span>');
  return pills.length ? `<div class="play-slot-statuses">${pills.join('')}</div>` : '';
}

function resolveArenaSlotTargetKind(session, side, slotIdx, pending) {
  if (!pending) return false;
  if (pending.kind === 'attach_energy_pick' || pending.kind === 'retreat_pick') {
    return side === 0 && (pending.kind === 'retreat_pick' ? (Array.isArray(pending.targets) && pending.targets.includes(slotIdx)) : Boolean(session.board[0][slotIdx]?.occ));
  }
  if (pending.kind === 'pick_evolve_slot') {
    return side === 0 && Array.isArray(pending.targets) && pending.targets.includes(slotIdx);
  }
  if (pending.kind === 'ability') {
    if (pending.abOp === 8) return side === 1 && Array.isArray(pending.targets) && pending.targets.includes(slotIdx);
    return side === 0 && Array.isArray(pending.targets) && pending.targets.includes(slotIdx);
  }
  if (pending.kind === 'attack') {
    return side === 1 && Array.isArray(pending.targets) && pending.targets.includes(slotIdx);
  }
  if (pending.kind === 'trainer') {
    if (pending.targetType === 'enemy_bench') return side === 1 && Array.isArray(pending.targets) && pending.targets.includes(slotIdx);
    if (pending.targetType === 'ally' || pending.targetType === 'bench_energy') return side === 0 && Array.isArray(pending.targets) && pending.targets.includes(slotIdx);
  }
  return false;
}

function renderArenaSlot(session, side, slotIdx, pending, dragCtx = {}) {
  const slot = session.board[side][slotIdx];
  const isActive = slotIdx === 0;
  const roleLabel = isActive ? '戰鬥場' : `備戰 ${slotIdx}`;
  const dropZoneAttrs = `data-drop-zone="board" data-side="${side}" data-slot="${slotIdx}"`;

  if (!slot?.occ) {
    return `
      <div class="ptcgp-socket play-slot is-empty ${isActive ? 'is-active-slot' : 'is-bench-slot'} ${side === 0 ? 'is-player-side' : 'is-ai-side'}" ${dropZoneAttrs} aria-label="${roleLabel}"></div>
    `;
  }

  if (session.phase === 'setup' && side === 1) {
    return `
      <div class="ptcgp-socket play-slot is-facedown ${isActive ? 'is-active-slot' : 'is-bench-slot'} is-ai-side" ${dropZoneAttrs} aria-label="對手佈陣中的寶可夢">
        <span class="ptcgp-cardback is-slot" aria-hidden="true"></span>
      </div>
    `;
  }

  const rawCard = state.cardsById.get(slot.card.cardId) || slot.card.card;
  const hpPct = Math.max(0, Math.min(100, (slot.hp / Math.max(1, slot.maxHp)) * 100));
  const hpTone = hpPct <= 30 ? 'is-low' : hpPct <= 60 ? 'is-mid' : '';
  const energies = decodeSlotEnergyList(slot);
  const energyHtml = energies.length
    ? `<div class="play-slot-energies">${
        energies.length <= 3
          ? energies.map((e) => renderEnergyToken(e, 'xs')).join('')
          : `${energies.slice(0, 3).map((e) => renderEnergyToken(e, 'xs')).join('')}<span class="ptcgp-energy-count-badge">×${energies.length}</span>`
      }</div>`
    : '';
  const tools = [slot.toolName1, slot.toolName2].filter(Boolean);
  const toolHtml = tools.length
    ? `<div class="play-slot-tools">${tools.map((t) => `<span class="play-tool-tag">${esc(t)}</span>`).join('')}</div>`
    : '';
  const statusHtml = renderPlayStatusPills(slot.status);
  const slotAbilities = side === 0 && session.phase === 'player_turn' && session.cur === 0 && !dragCtx.aiBusy
    ? (dragCtx.abilitiesBySlot?.get(slotIdx) || [])
    : [];

  let isTarget = false;
  let actionAttr = '';
  if (session.phase === 'setup' && side === 0 && slotIdx > 0) {
    actionAttr = `data-action="play-setup-card" data-uid="${esc(slot.card.uid)}"`;
  } else if (session.phase === 'need_promote' && side === 0 && slotIdx > 0) {
    isTarget = true;
    actionAttr = `data-action="play-promote" data-slot="${slotIdx}"`;
  } else if (session.phase === 'need_gust_pick' && side === 0 && slotIdx > 0 && (!session.pendingGust?.options || session.pendingGust.options.includes(slotIdx))) {
    isTarget = true;
    actionAttr = `data-action="play-gust" data-slot="${slotIdx}"`;
  } else if (session.phase === 'need_energy_pick' && side === 0 && Array.isArray(session.pendingEnergyPick?.options) && session.pendingEnergyPick.options.includes(slotIdx)) {
    isTarget = true;
    actionAttr = `data-action="play-pick-energy" data-slot="${slotIdx}"`;
  } else if (session.phase === 'need_slot_pick' && side === session.pendingSlotPick?.side && Array.isArray(session.pendingSlotPick?.options) && session.pendingSlotPick.options.includes(slotIdx)) {
    isTarget = true;
    actionAttr = `data-action="play-pick-slot" data-side="${side}" data-slot="${slotIdx}"`;
  } else if (resolveArenaSlotTargetKind(session, side, slotIdx, pending)) {
    isTarget = true;
    actionAttr = `data-action="play-pick-target" data-side="${side}" data-slot="${slotIdx}"`;
  } else if (side === 0 && session.phase === 'player_turn' && session.cur === 0 && !dragCtx.aiBusy) {
    actionAttr = `data-action="play-open-slot-menu" data-slot="${slotIdx}"`;
  } else if (!(session.phase === 'setup' && side === 0 && isActive)) {
    actionAttr = `data-action="inspect-card" data-id="${esc(slot.card.cardId)}"`;
  }

  const hasUsableAbility = !isTarget && slotAbilities.length > 0;
  const abilityPillHtml = hasUsableAbility
    ? (slotAbilities.length === 1
        ? `<button class="ptcgp-ability-pill" type="button" data-action="play-run-action" data-key="${esc(slotAbilities[0].key)}" title="${esc(slotAbilities[0].label)}"><span class="px-caret" aria-hidden="true">▶</span>特性</button>`
        : `<button class="ptcgp-ability-pill" type="button" data-action="play-open-slot-menu" data-slot="${slotIdx}" title="選擇特性"><span class="px-caret" aria-hidden="true">▶</span>特性</button>`)
    : '';

  let dragAttrs = '';
  if (session.phase === 'setup' && side === 0) {
    dragAttrs = `data-drag-kind="setup-board" data-uid="${esc(slot.card.uid)}" data-slot="${slotIdx}"`;
  } else if (side === 0 && session.phase === 'player_turn' && session.cur === 0 && !dragCtx.aiBusy) {
    if (isActive && (dragCtx.canRetreat || dragCtx.canAttack)) {
      dragAttrs = `data-drag-kind="board-active" data-slot="0" data-uid="${esc(slot.card.uid)}"`;
    } else if (!isActive && dragCtx.canRetreat) {
      dragAttrs = `data-drag-kind="board-bench" data-slot="${slotIdx}" data-uid="${esc(slot.card.uid)}"`;
    }
  }

  const glbSlug = getPokemonSpriteSlug(rawCard, state.spriteMap);
  const glbStatusList = [];
  if (slot.status & (ST_SLEEP | ST_DEEP_SLEEP)) glbStatusList.push('sleep');
  if (slot.status & ST_PARALYZE) glbStatusList.push('paralyze');
  if (slot.status & ST_BURN) glbStatusList.push('burn');
  if (slot.status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) glbStatusList.push('poison');
  if (slot.status & ST_CONFUSE) glbStatusList.push('confuse');
  const glbStatuses = glbStatusList.join(',');
  const glbAttrs = (uiState.battle.play3DMode !== false && glbSlug)
    ? `data-glb-slug="${esc(glbSlug)}" data-glb-side="${side === 0 ? 'player' : 'ai'}" data-glb-role="${isActive ? 'active' : `bench-${slotIdx - 1}`}" data-glb-status="${esc(glbStatuses)}" data-glb-uid="${esc(slot.card.uid || '')}" data-glb-hp="${Math.max(0, Number(slot.hp) || 0)}"`
    : '';

  return `
    <div
      class="ptcgp-socket play-slot ${isActive ? 'is-active-slot' : 'is-bench-slot'} ${side === 0 ? 'is-player-side' : 'is-ai-side'} ${hpPct <= 30 ? 'is-low-hp' : ''} ${isTarget ? 'is-targetable' : ''} ${hasUsableAbility ? 'has-ability' : ''} ${dragAttrs ? 'is-draggable' : ''}"
      data-card-id="${esc(slot.card.cardId)}"
      ${glbAttrs}
      ${dropZoneAttrs}
      ${actionAttr}
      ${dragAttrs}
      role="button"
      tabindex="0"
      aria-label="${esc(slot.card.name || rawCard?.name || roleLabel)}"
    >
      ${glbAttrs ? '<span class="ptcgp-card-3d-backing" aria-hidden="true"></span>' : ''}
      ${renderCardImgTag(rawCard, 'ptcgp-slot-art', { eager: true })}
      ${glbAttrs && !energyHtml && !toolHtml && !statusHtml && !abilityPillHtml
        ? `<span class="ptcgp-model-name" aria-hidden="true">${esc(slot.card.name || rawCard?.name || '')}</span>`
        : ''}
      <div class="ptcgp-hp-badge">
        <strong class="ptcgp-hp-num">${Math.max(0, slot.hp)}</strong>
        <div class="play-hp-bar ptcgp-hp-bar"><i class="ptcgp-hp-fill ${hpTone}" style="width:${hpPct.toFixed(0)}%"></i></div>
      </div>
      ${abilityPillHtml}
      ${(toolHtml || statusHtml) ? `<div class="ptcgp-slot-tags">${toolHtml}${statusHtml}</div>` : ''}
      ${energyHtml}
    </div>
  `;
}

export function buildPlayDiscardModal(side, session) {
  const list = [...(session?.discards?.[side] || [])].reverse();
  if (!list.length) {
    return `<div class="empty-box is-compact"><strong>棄牌區目前為空</strong></div>`;
  }
  const rows = list.map((c) => {
    const raw = state.cardsById.get(c.cardId) || c.card;
    const thumb = raw ? renderCardImgTag(raw, 'rep-thumb', { eager: true }) : '';
    return `
      <li class="rep-row" data-action="inspect-card" data-id="${esc(c.cardId)}" role="button" tabindex="0">
        ${thumb ? `<span class="rep-thumb-wrap">${thumb}</span>` : ''}
        <span class="rep-id">${esc(c.cardId)}</span>
        <span class="rep-name">${esc(c.name)}</span>
      </li>
    `;
  }).join('');
  return `<ul class="rep-list qr-preview-list">${rows}</ul>`;
}

const INLINE_ENERGY_TOKEN_MAP = {
  草: 'grass',
  火: 'fire',
  水: 'water',
  雷: 'lightning',
  電: 'lightning',
  超: 'psychic',
  鬥: 'fighting',
  惡: 'darkness',
  鋼: 'metal',
  龍: 'dragon',
  無: 'colorless',
  無色: 'colorless'
};
const INLINE_ENERGY_TOKEN_RE = /\[(草|火|水|雷|電|超|鬥|惡|鋼|龍|無色|無)\s*\]/g;

function renderTextWithEnergyTokens(text, size = 'xs') {
  const raw = String(text ?? '');
  if (!raw) return '';
  let out = '';
  let lastIdx = 0;
  INLINE_ENERGY_TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = INLINE_ENERGY_TOKEN_RE.exec(raw)) !== null) {
    if (m.index > lastIdx) out += esc(raw.slice(lastIdx, m.index));
    const key = INLINE_ENERGY_TOKEN_MAP[m[1]];
    out += key ? renderEnergyToken(key, size) : esc(m[0]);
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < raw.length) out += esc(raw.slice(lastIdx));
  return out;
}

export function renderPlayInspectorBody() {
  const s = uiState.battle.playSession;
  let card = uiState.battle.playInspectCardId
    ? (state.cardsById.get(uiState.battle.playInspectCardId) || null)
    : null;
  if (!card && uiState.battle.playInspectCardId && s) {
    const targetId = uiState.battle.playInspectCardId;
    for (const side of [0, 1]) {
      for (const sl of s.board[side] || []) {
        if (sl?.occ && sl.card?.cardId === targetId) { card = sl.card.card || null; break; }
      }
      if (card) break;
      for (const hc of s.hands[side] || []) {
        if (hc?.cardId === targetId) { card = hc.card || null; break; }
      }
      if (card) break;
      for (const dc of s.discards[side] || []) {
        if (dc?.cardId === targetId) { card = dc.card || null; break; }
      }
      if (card) break;
    }
  }
  if (!card && s && s.cur === 1 && uiState.battle.playLastAiCardId) {
    card = state.cardsById.get(uiState.battle.playLastAiCardId) || null;
  }
  if (!card && s) {
    if (s.board[0][0]?.occ) {
      card = state.cardsById.get(s.board[0][0].card.cardId) || s.board[0][0].card.card || null;
    } else if (s.hands[0]?.length) {
      const firstHand = s.hands[0][0];
      card = state.cardsById.get(firstHand.cardId) || firstHand.card || null;
    }
  }
  if (!card) {
    return '<div class="play-insp-empty">暫無檢視卡牌</div>';
  }

  const typesHtml = card.type === 'trainer'
    ? renderEnergyToken('trainer', 'sm')
    : cardPrimaryTypes(card).map((t) => renderEnergyToken(t.key, 'sm')).join('');
  const pokeSlug = card.type === 'pokemon' ? getPokemonSpriteSlug(card, state.spriteMap) : '';
  const pokeSpriteHtml = pokeSlug
    ? renderPokemonSprites([{ slug: pokeSlug, name: card.name }], 'sm')
    : '';
  const stageOrSub = card.type === 'pokemon'
    ? (STAGE_LABELS[String(card.stage || '').toLowerCase()] || '寶可夢')
    : (TRAINER_LABELS[String(card.subtype || '').toLowerCase()] || '訓練家');

  const metaStatsHtml = card.type === 'pokemon'
    ? `
      <div class="play-insp-stats">
        <span>HP <b>${esc(card.hp ?? '—')}</b></span>
        <span>弱點 ${card.weakness ? renderEnergyToken(card.weakness, 'xs') : '無'}</span>
        <span>撤退 <b>${esc(card.retreat ?? '—')}</b></span>
      </div>
    `
    : '';

  const abHtml = (card.abilities || []).map((a) => `
    <div class="play-insp-move is-ability">
      <div class="play-insp-move-head">
        <span class="tag-opp">特性</span>
        <strong>${esc(a.name)}</strong>
      </div>
      ${a.effect ? `<div class="play-insp-text">${renderTextWithEnergyTokens(a.effect, 'xs')}</div>` : ''}
    </div>
  `).join('');

  const atkHtml = (card.attacks || []).map((a) => `
    <div class="play-insp-move is-attack">
      <div class="play-insp-move-head">
        <span class="play-insp-cost">${(a.cost || []).length ? (a.cost || []).map((c) => renderEnergyToken(c, 'xs')).join('') : '<span class="cost-zero-badge">0能</span>'}</span>
        <strong>${esc(a.name)}</strong>
        ${a.damage ? `<b class="play-insp-dmg">${esc(a.damage)}</b>` : ''}
      </div>
      ${a.effect ? `<div class="play-insp-text">${renderTextWithEnergyTokens(a.effect, 'xs')}</div>` : ''}
    </div>
  `).join('');

  const trnHtml = card.type === 'trainer' && card.effect
    ? `<div class="play-insp-move is-trainer"><div class="play-insp-text">${renderTextWithEnergyTokens(card.effect, 'xs')}</div></div>`
    : '';

  return `
    <div class="play-insp-head is-hero">
      <div class="play-insp-thumb">${renderCardImgTag(card, 'play-insp-img', { eager: true, hiRes: true })}</div>
      <div class="play-insp-meta">
        <div class="play-insp-title-row">
          <span class="tokens-inline">${typesHtml}</span>
          ${pokeSpriteHtml}
          <strong class="play-insp-name">${esc(card.name)}</strong>
        </div>
        <div class="play-insp-sub">
          <span class="play-insp-stage">${esc(stageOrSub)}</span>
          <span class="play-insp-id">${esc(card.id || '')}</span>
        </div>
        ${metaStatsHtml}
      </div>
    </div>
    <div class="play-insp-body">
      ${abHtml}
      ${atkHtml}
      ${trnHtml}
    </div>
  `;
}

function buildPlaySidePseudoDeck(session, side) {
  const pool = Array.isArray(session?.originDecks?.[side]) && session.originDecks[side].length
    ? session.originDecks[side]
    : [
        ...(session?.board?.[side] || []).filter((x) => x?.occ && x.card).map((x) => x.card),
        ...(session?.hands?.[side] || []),
        ...(session?.libs?.[side] || []),
        ...(session?.discards?.[side] || [])
      ];
  const countById = new Map();
  for (const item of pool) {
    const cid = item?.cardId || item?.id;
    if (!cid) continue;
    countById.set(cid, (countById.get(cid) || 0) + 1);
  }
  return {
    cards: [...countById.entries()].map(([id, count]) => ({ id, count }))
  };
}

function resolvePlaySideHudSprites(session, side) {
  const featured = resolveFeaturedPokemon(buildPlaySidePseudoDeck(session, side), state.cardsById, state.spriteMap);
  if (featured.length) return renderPokemonSprites(featured.slice(0, 2), 'sm');
  const activeCard = session?.board?.[side]?.[0]?.occ ? session.board[side][0].card?.card : null;
  const fallbackSlug = activeCard ? getPokemonSpriteSlug(activeCard, state.spriteMap) : '';
  return fallbackSlug ? renderPokemonSprites([{ slug: fallbackSlug, name: activeCard.name }], 'sm') : '';
}

function resolvePlaySideDeckLabel(session, side, fallback) {
  const rawName = String(side === 1 ? (session?.aiDeckName || '') : (session?.playerDeckName || '')).trim();
  const isUnnamed = !rawName
    || /^未命名(?:牌組)?(?:\s*[（(]草稿[）)])?$/.test(rawName)
    || (side === 0 && rawName === '我方牌組');
  if (!isUnnamed) return rawName;
  const featured = resolveFeaturedPokemon(buildPlaySidePseudoDeck(session, side), state.cardsById, state.spriteMap);
  if (featured.length) {
    const names = featured.slice(0, 2).map((p) => p?.name).filter(Boolean);
    if (names.length) return names.join('·');
  }
  const activeName = session?.board?.[side]?.[0]?.occ ? (session.board[side][0].card?.name || '') : '';
  return activeName || rawName || fallback;
}

function renderPlayCoinRow(flips, maxShow = 10) {
  if (!Array.isArray(flips) || !flips.length) return '';
  const shown = flips.slice(0, maxShow).map((isHead, idx) => (
    `<span class="ptcgp-coin ${isHead ? 'is-heads' : 'is-tails'}" style="--coin-idx:${idx}" aria-label="${isHead ? '正面' : '反面'}">${isHead ? '正' : '反'}</span>`
  )).join('');
  const extra = flips.length > maxShow
    ? `<span class="ptcgp-coin-more">+${flips.length - maxShow}</span>`
    : '';
  return `${shown}${extra}`;
}

export function renderPlayArenaSection() {
  const s = uiState.battle.playSession;
  if (!s) return '';
  const pending = uiState.battle.playPendingAction;
  const isPlayerTurn = s.phase === 'player_turn' && s.cur === 0 && !uiState.battle.playAiBusy;
  const legal = isPlayerTurn ? getLegalActions(s, 0) : [];
  const recommended = isPlayerTurn && uiState.battle.playShowHint
    ? getRecommendedAction(s, 0, s.playerWeights)
    : null;

  const p0Pts = Math.min(3, Math.max(0, Number(s.points?.[0] || 0)));
  const p1Pts = Math.min(3, Math.max(0, Number(s.points?.[1] || 0)));

  const activePlayerCard = s.board[0][0]?.occ ? (state.cardsById.get(s.board[0][0].card.cardId) || s.board[0][0].card.card) : null;
  const legalAttackList = legal.filter((a) => a.kind === 'attack');
  const legalOwnAttacks = new Map(legalAttackList.filter((a) => !a.atkCard).map((a) => [a.atkIdx, a]));
  const legalPrevAttacks = legalAttackList.filter((a) => Boolean(a.atkCard));
  const legalAbilities = legal.filter((a) => a.kind === 'ability');
  const abilitiesBySlot = new Map();
  for (const ab of legalAbilities) {
    const bSlot = Number(ab.boardSlot);
    if (!abilitiesBySlot.has(bSlot)) abilitiesBySlot.set(bSlot, []);
    abilitiesBySlot.get(bSlot).push(ab);
  }
  const legalRetreats = legal.filter((a) => a.kind === 'retreat');
  const legalEnergies = legal.filter((a) => a.kind === 'attach_energy');
  const legalStadiumUse = legal.find((a) => a.kind === 'use_stadium') || null;

  const handActionMap = new Map();
  for (const act of legal) {
    if (!act.uid) continue;
    if (!handActionMap.has(act.uid)) handActionMap.set(act.uid, []);
    handActionMap.get(act.uid).push(act);
  }

  let phaseTag = '進行中';
  if (s.phase === 'setup') phaseTag = '佈陣';
  else if (s.phase === 'need_promote') phaseTag = '選擇接替';
  else if (s.phase === 'need_gust_pick') phaseTag = '選擇上場';
  else if (s.phase === 'need_energy_pick') phaseTag = '選擇附能對象';
  else if (s.phase === 'need_hand_pick') phaseTag = '選擇手牌';
  else if (s.phase === 'need_choice') phaseTag = '選擇效果';
  else if (s.phase === 'need_slot_pick') phaseTag = '選擇目標';
  else if (s.phase === 'finished') phaseTag = '對戰結束';
  else if (s.cur === 1 || s.phase === 'ai_turn') phaseTag = 'AI 回合';
  else phaseTag = '你的回合';

  let matOverlayHtml = '';
  let promoteAnchorHtml = '';
  if (s.phase === 'need_promote') {
    promoteAnchorHtml = `
      <div class="ptcgp-mat-overlay is-banner play-promote-anchor" role="status">
        <div class="play-prompt-strip is-warn">
          <strong>戰鬥寶可夢已氣絕 — 請選擇接替寶可夢</strong>
        </div>
      </div>
    `;
  } else if (s.phase === 'need_gust_pick') {
    matOverlayHtml = `
      <div class="ptcgp-mat-overlay is-banner">
        <div class="play-prompt-strip is-warn">
          <strong>${esc(s.pendingGust?.cardName || '對手效果')} — 請選擇上場寶可夢</strong>
        </div>
      </div>
    `;
  } else if (s.phase === 'need_energy_pick' && s.pendingEnergyPick?.queue?.length) {
    const curItem = s.pendingEnergyPick.queue[0];
    const energyKey = ENERGY_KEYS[curItem?.etype] || 'colorless';
    const remCount = s.pendingEnergyPick.queue.reduce((sum, item) => sum + Math.max(1, Number(item?.count || 1)), 0);
    matOverlayHtml = `
      <div class="ptcgp-mat-overlay is-banner">
        <div class="play-prompt-strip is-pick">
          <strong>${esc(s.pendingEnergyPick.sourceName || '招式效果')} — 請點選寶可夢附著 <span class="ptcgp-banner-energy">${renderEnergyToken(energyKey, 'sm')}</span> 能量（剩餘 ${remCount} 顆）</strong>
        </div>
      </div>
    `;
  } else if (s.phase === 'need_hand_pick' && s.pendingHandPick) {
    matOverlayHtml = `
      <div class="ptcgp-mat-overlay is-banner">
        <div class="play-prompt-strip is-pick">
          <strong>${renderTextWithEnergyTokens(s.pendingHandPick.label || '請從手牌選擇卡牌', 'xs')}</strong>
          ${s.pendingHandPick.optional ? '<div class="actions"><button class="btn btn-outline" type="button" data-action="play-finish-hand-pick">完成選擇</button></div>' : ''}
        </div>
      </div>
    `;
  } else if (s.phase === 'need_choice' && s.pendingChoice) {
    const choiceOptsHtml = (s.pendingChoice.options || []).map((opt) => {
      const rawOptCard = opt.cardId ? (state.cardsById.get(opt.cardId) || null) : null;
      if (opt.cardId && rawOptCard) {
        return `
          <button class="ptcgp-choice-btn has-thumb" type="button" data-action="play-pick-choice" data-choice-id="${esc(opt.id)}" data-card-id="${esc(opt.cardId)}">
            ${renderCardImgTag(rawOptCard, 'ptcgp-choice-thumb', { eager: true })}
            <span>${esc(opt.label)}</span>
          </button>
        `;
      }
      if (opt.energyKey) {
        return `
          <button class="ptcgp-choice-btn" type="button" data-action="play-pick-choice" data-choice-id="${esc(opt.id)}">
            ${renderEnergyToken(opt.energyKey, 'sm')}
            <span>${esc(opt.label)}</span>
          </button>
        `;
      }
      return `
        <button class="ptcgp-choice-btn" type="button" data-action="play-pick-choice" data-choice-id="${esc(opt.id)}">
          <span class="px-caret" aria-hidden="true">▶</span>
          <span>${esc(opt.label)}</span>
        </button>
      `;
    }).join('');
    const choiceCoinsHtml = Array.isArray(s.pendingChoice.coins) && s.pendingChoice.coins.length
      ? `
        <div class="ptcgp-choice-coins">
          <div class="ptcgp-coin-row">${renderPlayCoinRow(s.pendingChoice.coins)}</div>
        </div>
      `
      : '';
    matOverlayHtml = `
      <div class="ptcgp-mat-overlay is-result is-choice" role="dialog" aria-label="${esc(s.pendingChoice.sourceName || '選擇效果')}">
        <div class="play-prompt-strip ptcgp-choice-card">
          <div class="ptcgp-choice-head">
            <strong>${renderTextWithEnergyTokens(s.pendingChoice.label || '請選擇效果', 'xs')}</strong>
          </div>
          ${choiceCoinsHtml}
          <div class="ptcgp-choice-grid">${choiceOptsHtml}</div>
        </div>
      </div>
    `;
  } else if (s.phase === 'need_slot_pick' && s.pendingSlotPick) {
    matOverlayHtml = `
      <div class="ptcgp-mat-overlay is-banner">
        <div class="play-prompt-strip is-pick">
          <strong>${renderTextWithEnergyTokens(s.pendingSlotPick.label || '請於場上選擇目標', 'xs')}</strong>
          ${s.pendingSlotPick.optional ? '<div class="actions"><button class="btn btn-outline" type="button" data-action="play-finish-slot-pick">跳過</button></div>' : ''}
        </div>
      </div>
    `;
  } else if (s.phase === 'finished') {
    if (uiState.battle.playResultReady !== false) {
      const winnerText = s.winner === 0 ? '你獲勝了！' : (s.winner === 1 ? 'AI 獲勝' : '雙方平手');
      const isPeeking = Boolean(uiState.battle.playResultPeeking);
      const mvpText = String(uiState.battle.playMvpText || '').trim();
      matOverlayHtml = `
        <div class="ptcgp-mat-overlay is-result ptcgp-end-backdrop${isPeeking ? ' is-peeking' : ''}" role="dialog" aria-label="${esc(winnerText)}">
          <div class="play-prompt-strip ptcgp-result-card play-end-card ${s.winner === 0 ? 'is-win' : 'is-warn'}${isPeeking ? ' is-peeking' : ''}">
            <div class="ptcgp-result-head">
              <strong>${winnerText}（${p0Pts} : ${p1Pts} · 共 ${s.turn} 回合）</strong>
              ${mvpText ? `<span class="play-end-mvp">${esc(mvpText)}</span>` : ''}
            </div>
            <div class="actions">
              <button class="btn btn-primary" type="button" data-action="play-rematch">${s.randomTopTen ? '隨機再戰' : '再戰一局'}</button>
              <button class="btn btn-outline" type="button" data-action="play-rematch-swap">互換先後攻再戰</button>
              <button class="btn btn-outline" type="button" id="play-end-peek" data-action="play-end-peek" aria-pressed="${isPeeking ? 'true' : 'false'}">${isPeeking ? '顯示結果' : '查看終盤'}</button>
              <button class="btn btn-outline" type="button" data-action="play-exit">更換牌組</button>
            </div>
          </div>
        </div>
      `;
    }
  } else if (pending?.targetType === 'rare_candy') {
    const rcTargets = pending.targets || [];
    const labelCounts = new Map();
    for (const pair of rcTargets) {
      labelCounts.set(pair.label, (labelCounts.get(pair.label) || 0) + 1);
    }
    const rcOptsHtml = rcTargets.map((pair, idx) => {
      const handCard = s.hands[0]?.find((c) => c.uid === pair.stage2Uid);
      const cardId = pair.stage2CardId || handCard?.cardId || '';
      const rawOptCard = cardId ? (state.cardsById.get(cardId) || handCard?.card || null) : (handCard?.card || null);
      const posSub = (labelCounts.get(pair.label) || 0) > 1
        ? `<span class="ptcgp-choice-sub">${pair.s === 0 ? '戰鬥場' : `備戰 ${pair.s}`}</span>`
        : '';
      if (rawOptCard) {
        return `
          <button class="ptcgp-choice-btn has-thumb is-rare-candy" type="button" data-action="play-pick-rare-candy" data-idx="${idx}" data-card-id="${esc(cardId)}">
            ${renderCardImgTag(rawOptCard, 'ptcgp-choice-thumb', { eager: true })}
            <span>${esc(pair.label)}</span>
            ${posSub}
          </button>
        `;
      }
      return `
        <button class="ptcgp-choice-btn" type="button" data-action="play-pick-rare-candy" data-idx="${idx}">
          <span class="px-caret" aria-hidden="true">▶</span>
          <span>${esc(pair.label)}${posSub ? `（${pair.s === 0 ? '戰鬥場' : `備戰 ${pair.s}`}）` : ''}</span>
        </button>
      `;
    }).join('');
    matOverlayHtml = `
      <div class="ptcgp-mat-overlay is-result is-choice" role="dialog" aria-label="選擇神奇糖果進化">
        <div class="play-prompt-strip ptcgp-choice-card is-rare-candy">
          <div class="ptcgp-choice-head">
            <strong>${renderTextWithEnergyTokens(pending.label || '使用「神奇糖果」', 'xs')}</strong>
          </div>
          <div class="ptcgp-choice-grid">${rcOptsHtml}</div>
          <div class="actions">
            <button class="btn btn-outline" type="button" data-action="play-cancel-target">取消選擇</button>
          </div>
        </div>
      </div>
    `;
  } else if (pending) {
    matOverlayHtml = `
      <div class="ptcgp-mat-overlay is-banner">
        <div class="play-prompt-strip is-pick">
          <strong>${renderTextWithEnergyTokens(pending.label || '請於場上選擇目標', 'xs')}</strong>
          <div class="actions">
            <button class="btn btn-outline" type="button" data-action="play-cancel-target">取消選擇</button>
          </div>
        </div>
      </div>
    `;
  }

  // Energy Zone (PTCGP 3D circular disc)
  const curEnergyKey = !s.energyAttached && s.turnEnergyType < 8 ? ENERGY_KEYS[s.turnEnergyType] : null;
  const nxtEnergyKey = s.nextEnergyType?.[0] < 8 ? ENERGY_KEYS[s.nextEnergyType[0]] : 'colorless';
  let curEnergyStatus = '可附能';
  if (s.phase === 'setup') curEnergyStatus = '開局後產生';
  else if (s.turn === 1 && s.firstPlayer === 0) curEnergyStatus = '首回合先攻不可附能';
  else if (s.energyAttached) curEnergyStatus = '已附能';

  const aiTurnEnergyReady = s.cur === 1 && !s.energyAttached && s.turnEnergyType < 8;
  const aiCurEnergyKey = aiTurnEnergyReady ? ENERGY_KEYS[s.turnEnergyType] : null;
  const aiNextEnergyKey = s.nextEnergyType?.[1] < 8 ? ENERGY_KEYS[s.nextEnergyType[1]] : 'colorless';

  // Attacks overlay buttons (own attacks + Memory Light / Time Recall pre-evolution attacks)
  const ownAtkButtonsHtml = (activePlayerCard?.attacks || []).map((atk, ai) => {
    const legalAtk = legalOwnAttacks.get(ai);
    const costHtml = (atk.cost || []).length
      ? (atk.cost || []).map((c) => renderEnergyToken(c, 'sm')).join('')
      : '<span class="cost-zero-badge">0能</span>';
    const dmgBadge = legalAtk
      ? (legalAtk.estDmg > 0 ? `${legalAtk.estDmg}` : (atk.damage || '效果'))
      : (atk.damage || '—');
    return `
      <button
        class="play-atk-btn ${legalAtk ? 'is-ready' : ''}"
        type="button"
        data-action="play-run-action"
        data-key="atk:${ai}"
        ${legalAtk ? '' : 'disabled'}
      >
        <span class="play-atk-cost">${costHtml}</span>
        ${legalAtk ? '<span class="px-caret" aria-hidden="true">▶</span>' : ''}
        <strong class="play-atk-name">${esc(atk.name)}</strong>
        <span class="play-atk-dmg">${esc(String(dmgBadge))}</span>
      </button>
    `;
  }).join('');
  const prevAtkButtonsHtml = legalPrevAttacks.map((pa) => {
    const prevRaw = state.cardsById.get(pa.atkCard.cardId) || pa.atkCard.card;
    const pAtk = prevRaw?.attacks?.[pa.atkIdx] || null;
    const pName = pAtk?.name || pa.name;
    const pCost = pAtk?.cost || [];
    const costHtml = pCost.length
      ? pCost.map((c) => renderEnergyToken(c, 'sm')).join('')
      : '<span class="cost-zero-badge">0能</span>';
    const dmgBadge = pa.estDmg > 0 ? `${pa.estDmg}` : (pAtk?.damage || pa.rawDmgText || '效果');
    const fromLabel = prevRaw?.name || pa.atkCard.name || '進化前';
    return `
      <button
        class="play-atk-btn is-ready is-memory-move"
        type="button"
        data-action="play-run-action"
        data-key="${esc(pa.key)}"
      >
        <span class="play-atk-cost">${costHtml}</span>
        <span class="px-caret" aria-hidden="true">▶</span>
        <strong class="play-atk-name">${esc(pName)}<span class="play-atk-from">${esc(fromLabel)}</span></strong>
        <span class="play-atk-dmg">${esc(String(dmgBadge))}</span>
      </button>
    `;
  }).join('');
  const atkButtonsHtml = ownAtkButtonsHtml + prevAtkButtonsHtml;

  // Hand cards (fanned PTCGP tray)
  const handCount = s.hands[0].length;
  const isHandPick = s.phase === 'need_hand_pick' && Array.isArray(s.pendingHandPick?.eligibleUids);
  const handHtml = s.hands[0].map((hc, idx) => {
    const raw = state.cardsById.get(hc.cardId) || hc.card;
    const setupBasicOk = s.phase === 'setup' && hc.isPokemon === 1 && hc.stage === 0 && (hc.metaHi & 4) === 0 && s.board[0].some((x) => !x.occ);
    const acts = handActionMap.get(hc.uid) || [];
    const isHandPickTarget = isHandPick && s.pendingHandPick.eligibleUids.includes(hc.uid);
    const playable = isHandPick
      ? false
      : (s.phase === 'setup' ? setupBasicOk : (isPlayerTurn && acts.length > 0));
    const kindAction = isHandPick
      ? (isHandPickTarget ? `data-action="play-pick-hand" data-uid="${esc(hc.uid)}"` : `data-action="inspect-card" data-id="${esc(hc.cardId)}"`)
      : (s.phase === 'setup'
          ? (setupBasicOk ? `data-action="play-setup-card" data-uid="${esc(hc.uid)}"` : `data-action="inspect-card" data-id="${esc(hc.cardId)}"`)
          : (playable ? `data-action="play-hand-card" data-uid="${esc(hc.uid)}"` : `data-action="inspect-card" data-id="${esc(hc.cardId)}"`));
    const mid = (handCount - 1) / 2;
    const deg = handCount > 1 ? ((idx - mid) * 2.4).toFixed(1) : '0';
    return `
      <div
        class="play-hand-card ptcgp-hand-card ${isHandPickTarget ? 'is-hand-pick-target' : (playable ? 'is-playable' : '')}"
        style="--fan-deg:${deg}deg"
        data-card-id="${esc(hc.cardId)}"
        ${kindAction}
        ${playable ? `data-drag-kind="hand" data-uid="${esc(hc.uid)}"` : ''}
        title="${esc(raw?.name || hc.name || hc.cardId)}"
        aria-label="${esc(raw?.name || hc.name || hc.cardId)}"
        role="button"
        tabindex="0"
      >
        ${renderCardImgTag(raw, 'play-hand-img', { eager: true })}
      </div>
    `;
  }).join('');

  const aiHandBackCount = Math.min(10, s.hands[1].length);
  const aiHandBacksHtml = Array.from({ length: aiHandBackCount }, (_, i) => {
    const mid = (aiHandBackCount - 1) / 2;
    const deg = aiHandBackCount > 1 ? ((mid - i) * 3.2).toFixed(1) : '0';
    return `<span class="ptcgp-cardback" style="--fan-deg:${deg}deg" aria-hidden="true"></span>`;
  }).join('');

  const selectedSlot = uiState.battle.playSelectedSlot != null
    ? Number(uiState.battle.playSelectedSlot)
    : (uiState.battle.playActiveMenu ? 0 : null);
  const selectedSlotData = selectedSlot != null && selectedSlot >= 0 && selectedSlot < 4
    ? s.board[0][selectedSlot]
    : null;
  const selectedSlotCard = selectedSlotData?.occ
    ? (state.cardsById.get(selectedSlotData.card.cardId) || selectedSlotData.card.card)
    : null;

  const dragCtx = {
    aiBusy: uiState.battle.playAiBusy,
    canRetreat: legalRetreats.length > 0,
    canAttack: legalAttackList.length > 0,
    abilitiesBySlot,
    selectedSlot
  };

  const prizePips = (count, tone) =>
    [0, 1, 2].map((i) => `<span class="ptcgp-pip ${i < count ? `is-on ${tone}` : ''}" aria-hidden="true"><img class="ptcgp-pip-ball" src="assets/energy/trainer.png" alt="" decoding="async"></span>`).join('');
  const playerHudSprites = resolvePlaySideHudSprites(s, 0);
  const aiHudSprites = resolvePlaySideHudSprites(s, 1);
  const stadiumCard = s.stadiumCardId ? state.cardsById.get(s.stadiumCardId) : null;
  const playerTopDisc = s.discards[0]?.[s.discards[0].length - 1];
  const aiTopDisc = s.discards[1]?.[s.discards[1].length - 1];
  const playerDiscThumb = playerTopDisc ? (state.cardsById.get(playerTopDisc.cardId) || playerTopDisc.card) : null;
  const aiDiscThumb = aiTopDisc ? (state.cardsById.get(aiTopDisc.cardId) || aiTopDisc.card) : null;
  const activeReady = Boolean(s.board[0][0]?.occ);

  const slotUsableAbilities = selectedSlot != null ? (abilitiesBySlot.get(selectedSlot) || []) : [];
  const slotAbilityUsed = selectedSlot != null && s.board[0][selectedSlot]?.abilityUsedTurn === s.turn;
  const slotAbilityBtnsHtml = slotUsableAbilities.length
    ? slotUsableAbilities.map((ab) => {
        const abTitle = ab.card?.card?.abilities?.[0]?.name || selectedSlotCard?.abilities?.[0]?.name || '特性';
        return `<button class="play-ability-btn is-ready" type="button" data-action="play-run-action" data-key="${esc(ab.key)}"><span class="px-caret" aria-hidden="true">▶</span>特性：${esc(abTitle)}</button>`;
      }).join('')
    : (selectedSlotCard?.abilities?.length
        ? selectedSlotCard.abilities.map((ab) => (
            `<button class="play-ability-btn" type="button" disabled>特性：${esc(ab.name || '特性')}${slotAbilityUsed ? ' · 已使用' : ''}</button>`
          )).join('')
        : '');
  const canSwitchBenchSlot = selectedSlot != null && selectedSlot > 0 && legalRetreats.some((r) => r.benchSlot === selectedSlot);

  const activeSheetHtml = selectedSlot != null && isPlayerTurn && selectedSlotCard
    ? `
      <div class="ptcgp-active-sheet" data-action="play-close-active-menu" role="dialog" aria-label="${esc(selectedSlotCard.name)}">
        <div class="ptcgp-active-sheet-card">
          ${renderCardImgTag(selectedSlotCard, 'ptcgp-sheet-img', { eager: true, hiRes: true })}
          <div class="ptcgp-active-sheet-cmds">
            ${slotAbilityBtnsHtml ? `<div class="ptcgp-sheet-abilities">${slotAbilityBtnsHtml}</div>` : ''}
            ${selectedSlot === 0 ? `<div class="play-atk-row">${atkButtonsHtml}</div>` : ''}
            <div class="ptcgp-sheet-sub">
              ${selectedSlot === 0 && legalRetreats.length
                ? `<button class="play-action-chip is-retreat" type="button" data-action="play-start-retreat">撤退（需 ${effRetreatCost(s, 0)} 能）</button>`
                : ''}
              ${canSwitchBenchSlot
                ? `<button class="play-action-chip is-retreat" type="button" data-action="play-run-action" data-key="retreat:${selectedSlot}">撤退上場（需 ${effRetreatCost(s, 0)} 能）</button>`
                : ''}
              <button class="play-action-chip is-info" type="button" data-action="inspect-card" data-id="${esc(selectedSlotCard.id)}">查看詳情</button>
            </div>
          </div>
        </div>
      </div>
    `
    : '';

  const desktopAbilitiesHtml = legalAbilities.map((ab) => {
    const abTitle = ab.card?.card?.abilities?.[0]?.name || '特性';
    const pokeName = ab.card?.name || '';
    const slotTag = ab.boardSlot === 0 ? '戰鬥場' : `備戰 ${ab.boardSlot}`;
    return `<button class="play-ability-btn is-ready" type="button" data-action="play-run-action" data-key="${esc(ab.key)}" title="${esc(slotTag)}"><span class="px-caret" aria-hidden="true">▶</span>${esc(pokeName)} · ${esc(abTitle)}</button>`;
  }).join('');

  const desktopCmdsHtml = isPlayerTurn
    ? `
      ${uiState.battle.playShowHint && recommended ? `
        <div class="play-desktop-hint">
          <span class="play-desktop-hint-label">建議：<b>${esc(recommended.label)}</b></span>
          <button class="play-action-chip is-hint" type="button" data-action="play-run-recommended">執行建議</button>
        </div>
      ` : ''}
      ${atkButtonsHtml ? `<div class="play-atk-row">${atkButtonsHtml}</div>` : ''}
      ${desktopAbilitiesHtml ? `<div class="play-desktop-abilities">${desktopAbilitiesHtml}</div>` : ''}
      ${legalRetreats.length ? `
        <div class="play-desktop-misc">
          <button class="play-action-chip is-retreat" type="button" data-action="play-start-retreat">撤退（需 ${effRetreatCost(s, 0)} 能）</button>
        </div>
      ` : ''}
    `
    : '';

  const logsSlice = uiState.battle.playShowFullLog ? [...s.logs].reverse() : [...s.logs].slice(-14).reverse();
  const logsHtml = logsSlice.map((entry) => {
    const turnBanner = String(entry.text || '').trim().match(/^[—–-]{2,}\s*(.+?)\s*[—–-]{2,}$/);
    if (turnBanner) {
      return `<li class="play-log-turn-divider"><span>${esc(turnBanner[1])}</span></li>`;
    }
    return `
    <li class="play-log-item is-${esc(entry.actor === 0 ? 'me' : entry.actor === 1 ? 'ai' : 'sys')}">
      <span class="play-log-turn">T${entry.turn}</span>
      <span class="play-log-text">${renderTextWithEnergyTokens(entry.text, 'xs')}</span>
    </li>`;
  }).join('');

  const coinFlip = s.lastCoinFlip;
  const showCoinBanner = Boolean(
    coinFlip
    && Array.isArray(coinFlip.flips)
    && coinFlip.flips.length > 0
    && uiState.battle.playCoinDismissedId !== coinFlip.id
    && s.phase !== 'finished'
    && !(s.phase === 'need_choice' && Array.isArray(s.pendingChoice?.coins) && s.pendingChoice.coins.length > 0)
  );
  const coinBannerHtml = showCoinBanner
    ? (() => {
        const total = coinFlip.flips.length;
        const heads = coinFlip.flips.filter(Boolean).length;
        const prevHtml = Array.isArray(coinFlip.prevFlips) && coinFlip.prevFlips.length
          ? `
            <div class="ptcgp-coin-prev" aria-label="重擲前結果">
              ${coinFlip.prevFlips.slice(0, 10).map((isHead) => `<span class="ptcgp-coin-mini ${isHead ? 'is-heads' : 'is-tails'}">${isHead ? '正' : '反'}</span>`).join('')}
              ${coinFlip.prevFlips.length > 10 ? `<span class="ptcgp-coin-more">+${coinFlip.prevFlips.length - 10}</span>` : ''}
              <span class="ptcgp-coin-arrow" aria-hidden="true">→</span>
            </div>
          `
          : '';
        const coinMs = getCoinBannerDurationMs(coinFlip, { animMode: uiState.battle.playAnimMode || 'anim' });
        return `
          <div
            class="ptcgp-coin-banner"
            role="status"
            style="--coin-ms:${coinMs}ms"
            data-action="play-dismiss-coin"
            data-coin-id="${esc(coinFlip.id)}"
          >
            <div class="ptcgp-coin-head">
              <strong>${esc(coinFlip.sourceName || '投擲硬幣')}</strong>
              <span class="ptcgp-coin-head-badges">
                <span class="ptcgp-coin-sum">${heads}/${total} 正面</span>
                ${coinFlip.rerollBy ? `<span class="ptcgp-coin-reroll-tag">${esc(coinFlip.rerollBy)}重擲</span>` : ''}
              </span>
            </div>
            ${prevHtml}
            <div class="ptcgp-coin-row">${renderPlayCoinRow(coinFlip.flips)}</div>
            <div class="ptcgp-coin-timer" aria-hidden="true"><span class="ptcgp-coin-timer-bar"></span></div>
          </div>
        `;
      })()
    : '';

  const horizonRibbonLabel = s.phase === 'setup'
    ? (activeReady ? '佈陣就緒' : '請選首發')
    : (s.phase === 'need_energy_pick'
        ? '選擇附能'
        : (s.phase === 'need_hand_pick'
            ? '選擇手牌'
            : (s.phase === 'need_choice'
                ? '選擇效果'
                : (s.phase === 'need_slot_pick'
                    ? '選擇目標'
                    : (s.phase === 'finished' ? '對戰結束' : (s.cur === 0 ? '你的回合' : '對手回合'))))));
  const horizonRibbonTone = s.phase === 'setup' ? 'is-setup' : (s.cur === 0 ? 'is-me' : 'is-ai');

  const is3D = uiState.battle.play3DMode !== false;
  const isAnim = uiState.battle.playAnimMode !== 'fast';
  const venue = resolveVenue(s.stadium);
  const arenaTheme = venue.id;
  const venueVars = is3D
    ? `${venue.scene ? 'data-venue="' + venue.scene + '" ' : ''}style="--venue-ink:${venue.ink};--venue-accent:${venue.accent};--venue-preview:url('${esc(venuePreview(venue.id))}')"` : '';
  const aiInlinePickHtml = s.phase === 'need_slot_pick' && s.pendingSlotPick?.side === 1
    ? `<div class="ptcgp-inline-pick-chip" role="status"><span class="px-caret" aria-hidden="true">▶</span><span>${renderTextWithEnergyTokens(s.pendingSlotPick.label || '請選擇目標', 'xs')}</span>${s.pendingSlotPick.optional ? '<button class="ptcgp-inline-pick-skip" type="button" data-action="play-finish-slot-pick">跳過</button>' : ''}</div>`
    : '';
  const playerInlinePickHtml = s.phase === 'need_slot_pick' && s.pendingSlotPick?.side === 0
    ? `<div class="ptcgp-inline-pick-chip" role="status"><span class="px-caret" aria-hidden="true">▶</span><span>${renderTextWithEnergyTokens(s.pendingSlotPick.label || '請選擇目標', 'xs')}</span>${s.pendingSlotPick.optional ? '<button class="ptcgp-inline-pick-skip" type="button" data-action="play-finish-slot-pick">跳過</button>' : ''}</div>`
    : '';
  const aiDeckLabel = resolvePlaySideDeckLabel(s, 1, 'AI');
  const playerDeckLabel = resolvePlaySideDeckLabel(s, 0, '玩家');

  const isMatchPoint = p0Pts >= 2 || p1Pts >= 2;
  const isDefeatCinematic = s.phase === 'finished' && s.winner === 1 && !uiState.battle.playResultPeeking;
  const sfxMuted = Boolean(uiState.battle.playSfxMuted);
  const sfxIconSvg = sfxMuted
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
  const quickDockHtml = isPlayerTurn && (atkButtonsHtml || legalRetreats.length)
    ? `<div class="ptcgp-quick-dock" role="group" aria-label="快捷操作">
        ${atkButtonsHtml}
        ${legalRetreats.length ? `<button class="play-action-chip is-retreat" type="button" data-action="play-start-retreat">撤退</button>` : ''}
      </div>`
    : '';
  const idleNoticeLabel = s.phase === 'finished' ? '對戰結束' : (s.cur === 0 ? '你的回合' : '對手回合');
  const idleNoticeTone = s.phase === 'finished' ? 'is-end' : (s.cur === 0 ? 'is-me' : 'is-ai');
  const matchPointAttr = isMatchPoint ? ' data-match-point="1"' : '';

  return `
    <div class="play-arena ptcgp-stage ${is3D ? 'is-arena-3d' : ''}${isDefeatCinematic ? ' is-defeat-cinematic' : ''}" id="play-arena-shell" data-anim-mode="${isAnim ? 'anim' : 'fast'}" data-arena-theme="${esc(arenaTheme)}"${matchPointAttr} ${venueVars}>
      ${is3D ? '<canvas id="ptcgp-3d-env-canvas" class="ptcgp-3d-env-canvas" aria-hidden="true"></canvas>' : ''}
      ${is3D ? venueAir(venue) : ''}
      <div class="play-layout ${uiState.battle.playShowDrawer ? 'is-log-open' : ''}">
        <aside class="panel play-left-rail">
          <div class="play-inspector" id="play-inspector-body">${renderPlayInspectorBody()}</div>
          ${desktopCmdsHtml ? `<div class="play-desktop-cmds">${desktopCmdsHtml}</div>` : ''}
        </aside>

        <section class="ptcgp-mat play-board" data-drop-zone="field">
          ${is3D ? venueMark(venue) : ''}
          ${is3D ? '' : '<svg id="ptcgp-drag-beam-svg" class="ptcgp-drag-beam" aria-hidden="true"></svg>'}

          <!-- AI 頂端邊角：左上能量盤 / 頂中扇形手牌背面 / 右上 HUD 記分標籤 -->
          <div class="ptcgp-opp-ez" data-energy-type="${esc(aiCurEnergyKey || aiNextEnergyKey || 'colorless')}" title="AI 能量區" aria-label="AI 能量區">
            <span class="ptcgp-opp-ez-main">
              ${aiCurEnergyKey ? renderEnergyToken(aiCurEnergyKey, 'sm') : ''}
            </span>
            <span class="ptcgp-opp-ez-next" title="AI 下回合能量">
              ${renderEnergyToken(aiNextEnergyKey, 'xs')}
            </span>
          </div>

          <div class="ptcgp-opp-hand" aria-label="AI 手牌 ${s.hands[1].length} 張" title="AI 手牌 ${s.hands[1].length} 張">
            <div class="ptcgp-opp-backs">${aiHandBacksHtml || '<span class="ptcgp-hand-zero" aria-hidden="true"></span>'}</div>
          </div>

          <div class="ptcgp-hud-tab is-ai" aria-label="AI 分數 ${p1Pts}/3">
            <div class="ptcgp-prizes is-ai">${prizePips(p1Pts, 'is-ai')}</div>
            ${aiHudSprites ? `<span class="ptcgp-hud-sprites poke-sprites">${aiHudSprites}</span>` : ''}
            <strong class="ptcgp-hud-name">${esc(aiDeckLabel)}</strong>
          </div>

          <!-- 左側翼：AI 棄牌堆（上）與牌庫（下） -->
          <div class="ptcgp-flank-left is-ai">
            <button class="ptcgp-pile is-discard" type="button" data-action="play-open-discard" data-side="1" ${aiTopDisc?.cardId ? `data-card-id="${esc(aiTopDisc.cardId)}"` : ''} title="AI 棄牌區">
              ${aiDiscThumb ? renderCardImgTag(aiDiscThumb, 'ptcgp-pile-img', { eager: true }) : '<span class="ptcgp-pile-empty">棄牌</span>'}
              <b>${s.discards[1].length}</b>
            </button>
            <div class="ptcgp-pile is-deck" title="AI 牌庫">
              <span class="ptcgp-cardback is-mini"></span>
              <b>${s.libs[1].length}</b>
            </div>
          </div>

          <!-- AI 備戰席與戰鬥場 -->
          <div class="ptcgp-zone-ai">
            ${aiInlinePickHtml}
            <div class="play-bench-row ptcgp-bench is-ai">
              ${[1, 2, 3].map((idx) => renderArenaSlot(s, 1, idx, pending, dragCtx)).join('')}
            </div>
            <div class="play-active-row ptcgp-active-row is-ai">
              ${renderArenaSlot(s, 1, 0, pending, dragCtx)}
            </div>
          </div>

          <!-- 中央地平線：左競技場（僅啟動時顯示） / 中央回合帶 / 右側回合控制鈕 -->
          <div class="ptcgp-horizon">
            <div class="ptcgp-stadium-left">
              ${s.stadiumName
                ? `<button class="ptcgp-stadium-card" type="button" data-action="inspect-card" data-id="${esc(s.stadiumCardId || '')}" data-card-id="${esc(s.stadiumCardId || '')}" title="${esc(s.stadiumName)}">
                     ${stadiumCard ? renderCardImgTag(stadiumCard, 'ptcgp-stadium-thumb', { eager: true }) : ''}
                     <span>${esc(s.stadiumName)}</span>
                   </button>
                   ${legalStadiumUse
                     ? `<button class="ptcgp-stadium-use-btn" type="button" data-action="play-run-action" data-key="${esc(legalStadiumUse.key)}" title="${esc(legalStadiumUse.label)}"><span class="px-caret" aria-hidden="true">▶</span>發動場地</button>`
                     : ''}`
                : ''}
            </div>
            <div class="ptcgp-turn-ribbon ${horizonRibbonTone}">
              <span>${horizonRibbonLabel}</span>
            </div>
            <div class="ptcgp-turn-ctrl">
              ${s.phase === 'setup'
                ? `
                  <button class="ptcgp-setup-auto-btn" type="button" data-action="play-setup-auto">自動佈陣</button>
                  <button class="ptcgp-turn-btn is-confirm" type="button" data-action="play-setup-confirm" ${activeReady ? '' : 'disabled'}><span class="px-caret" aria-hidden="true">▶</span>確定開局</button>
                `
                : isPlayerTurn
                  ? `<button class="ptcgp-turn-btn play-end-btn" type="button" data-action="play-run-action" data-key="end_turn"><span class="px-caret" aria-hidden="true">▶</span>結束回合</button>`
                  : ((s.phase === 'ai_turn' || s.phase === 'finished') ? '' : `<span class="ptcgp-turn-btn is-wait">${esc(phaseTag)}</span>`)
              }
            </div>
          </div>

          <!-- 玩家戰鬥場與備戰席 -->
          <div class="ptcgp-zone-player">
            ${playerInlinePickHtml}
            <div class="play-active-row ptcgp-active-row is-player">
              ${renderArenaSlot(s, 0, 0, pending, dragCtx)}
              ${quickDockHtml}
            </div>
            ${promoteAnchorHtml}
            <div class="play-bench-row ptcgp-bench is-player">
              ${[1, 2, 3].map((idx) => renderArenaSlot(s, 0, idx, pending, dragCtx)).join('')}
            </div>
          </div>

          <!-- 右側翼：玩家牌庫（上）與棄牌堆（下） -->
          <div class="ptcgp-flank-right is-player">
            <div class="ptcgp-pile is-deck" title="我方牌庫">
              <span class="ptcgp-cardback is-mini"></span>
              <b>${s.libs[0].length}</b>
            </div>
            <button class="ptcgp-pile is-discard" type="button" data-action="play-open-discard" data-side="0" ${playerTopDisc?.cardId ? `data-card-id="${esc(playerTopDisc.cardId)}"` : ''} title="我方棄牌區">
              ${playerDiscThumb ? renderCardImgTag(playerDiscThumb, 'ptcgp-pile-img', { eager: true }) : '<span class="ptcgp-pile-empty">棄牌</span>'}
              <b>${s.discards[0].length}</b>
            </button>
          </div>

          <!-- 左下角：圓形選單鈕 + 玩家記分標籤 -->
          <div class="ptcgp-hud-bottom-left">
            <div class="ptcgp-menu-wrap">
              <button
                class="ptcgp-menu-btn ${uiState.battle.playMenuOpen ? 'is-open' : ''}"
                type="button"
                data-action="play-toggle-menu"
                aria-expanded="${uiState.battle.playMenuOpen ? 'true' : 'false'}"
                aria-label="對戰選單"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="3" fill="currentColor"/>
                  <rect x="3" y="10.5" width="18" height="3" fill="currentColor"/>
                  <rect x="3" y="16" width="18" height="3" fill="currentColor"/>
                </svg>
              </button>
              ${uiState.battle.playMenuOpen ? `
                <div class="ptcgp-menu-pop" role="menu">
                  <button class="ptcgp-menu-item" type="button" role="menuitem" data-action="toggle-fullscreen"><span>全螢幕</span><span>退出全螢幕</span></button>
                  <button class="ptcgp-menu-item ${uiState.battle.playShowDrawer ? 'is-on' : ''}" type="button" data-action="play-toggle-drawer" role="menuitem">戰報 (${s.logs.length})</button>
                  <button class="ptcgp-menu-item ${is3D ? 'is-on' : ''}" type="button" data-action="play-toggle-3d" role="menuitem">${is3D ? '3D 戰場：開' : '2D 經典'}</button>
                  <button class="ptcgp-menu-item ${isAnim ? 'is-on' : ''}" type="button" data-action="play-toggle-anim" role="menuitem">${isAnim ? '動畫模式：開' : '快速模式'}</button>
                  <button class="ptcgp-menu-item ${uiState.battle.playShowHint ? 'is-on' : ''}" type="button" data-action="play-toggle-hint" role="menuitem">${uiState.battle.playShowHint ? 'AI 提示：開' : 'AI 提示'}</button>
                  ${uiState.battle.playShowHint && recommended ? `
                    <button class="ptcgp-menu-item is-accent" type="button" data-action="play-run-recommended" role="menuitem">執行建議：${esc(recommended.label)}</button>
                  ` : ''}
                  <button class="ptcgp-menu-item" type="button" data-action="play-rematch" role="menuitem">重開</button>
                  <button class="ptcgp-menu-item is-danger" type="button" data-action="play-exit" role="menuitem">離開</button>
                </div>
              ` : ''}
            </div>
            <div class="ptcgp-hud-tab is-me" aria-label="我方分數 ${p0Pts}/3">
              ${playerHudSprites ? `<span class="ptcgp-hud-sprites poke-sprites">${playerHudSprites}</span>` : ''}
              <strong class="ptcgp-hud-name">${esc(playerDeckLabel)}</strong>
              <div class="ptcgp-prizes is-me">${prizePips(p0Pts, 'is-me')}</div>
            </div>
          </div>

          <!-- 玩家底欄：扇形重疊手牌 + 右下圓形 3D 能量區 -->
          <div class="ptcgp-player-edge">
            <div class="play-hand ptcgp-hand" data-drop-zone="setup-hand">
              ${handHtml || '<span class="muted">無手牌</span>'}
            </div>

            <div class="play-energy-zone ptcgp-ez" data-energy-type="${esc(curEnergyKey || nxtEnergyKey || 'colorless')}" title="${esc(curEnergyStatus)}" aria-label="${esc(curEnergyStatus)}">
              <button
                class="play-ez-orb ptcgp-energy-medallion ${isPlayerTurn && legalEnergies.length ? 'is-ready' : 'is-spent'}"
                type="button"
                data-action="play-start-attach"
                aria-label="${esc(curEnergyStatus)}"
                ${isPlayerTurn && legalEnergies.length ? 'data-drag-kind="energy"' : 'disabled'}
              >
                ${curEnergyKey ? renderEnergyToken(curEnergyKey, 'md') : '<span class="play-ez-empty" aria-hidden="true"></span>'}
              </button>
              <span class="ptcgp-ez-next ptcgp-energy-next-orb" title="下回合能量">
                ${renderEnergyToken(nxtEnergyKey, 'xs')}
              </span>
            </div>
          </div>

          ${coinBannerHtml}
          ${activeSheetHtml}
          ${matOverlayHtml}
        </section>

        <aside class="panel play-log-panel">
          <div class="play-rail-hud">
            <div class="play-rail-status">
              <span class="play-turn-badge ${s.cur === 0 ? 'is-me' : 'is-ai'}">回合 ${s.turn} · ${phaseTag}</span>
              <span class="play-rail-score">玩家 <b>${p0Pts}/3</b> — AI <b>${p1Pts}/3</b></span>
            </div>
            <div class="play-rail-medallions" aria-hidden="true">
              <div class="ptcgp-prizes is-me">${prizePips(p0Pts, 'is-me')}</div>
              <span class="play-rail-vs">VS</span>
              <div class="ptcgp-prizes is-ai">${prizePips(p1Pts, 'is-ai')}</div>
            </div>
            <div class="play-rail-actions" role="group" aria-label="對戰操作">
              <button class="mini-pill" type="button" data-action="toggle-fullscreen"><span>全螢幕</span><span>退出全螢幕</span></button>
              <button class="mini-pill ${is3D ? 'is-on' : ''}" type="button" data-action="play-toggle-3d">${is3D ? '3D 戰場' : '2D 經典'}</button>
              <button class="mini-pill ${isAnim ? 'is-on' : ''}" type="button" data-action="play-toggle-anim">${isAnim ? '動畫模式' : '快速模式'}</button>
              <button class="mini-pill ${uiState.battle.playShowHint ? 'is-on' : ''}" type="button" data-action="play-toggle-hint">${uiState.battle.playShowHint ? 'AI 提示：開' : 'AI 提示'}</button>
              <button class="mini-pill" type="button" data-action="play-rematch">${s.randomTopTen ? '隨機再戰' : '重開'}</button>
              <button class="mini-pill is-danger" type="button" data-action="play-exit">離開</button>
              <button class="mini-pill play-sfx-btn ${sfxMuted ? 'is-muted' : 'is-on'}" type="button" id="play-sfx-toggle" data-action="play-sfx-toggle" aria-pressed="${sfxMuted ? 'true' : 'false'}" aria-label="${sfxMuted ? '開啟音效' : '靜音'}" title="${sfxMuted ? '開啟音效' : '靜音'}">${sfxIconSvg}</button>
            </div>
          </div>
          <div class="play-notice-slot is-idle" id="play-notice-slot" aria-live="polite">
            <div class="play-notice-head"><span class="px-caret" aria-hidden="true">▶</span><span>告示</span></div>
            <div class="play-notice-body" id="play-notice-body">
              <div class="play-notice-idle ${idleNoticeTone}"><span class="play-notice-dot" aria-hidden="true"></span><span>${idleNoticeLabel}</span></div>
            </div>
          </div>
          <div class="play-log-head">
            <strong>對戰紀錄</strong>
            <div class="actions">
              ${s.logs.length > 14 ? `<button class="text-link" type="button" data-action="play-toggle-log">${uiState.battle.playShowFullLog ? '僅看最近' : `全部 (${s.logs.length})`}</button>` : ''}
              <button class="mini-reset play-log-close" type="button" data-action="play-toggle-drawer" aria-label="關閉戰報">關閉</button>
            </div>
          </div>
          <ol class="play-log-list">${logsHtml}</ol>
        </aside>
      </div>
      ${is3D ? '<canvas id="ptcgp-3d-models-canvas" class="ptcgp-3d-models-canvas" aria-hidden="true"></canvas><div id="ptcgp-3d-hud-layer" class="ptcgp-3d-hud-layer"></div><div id="ptcgp-3d-overlay-layer" class="ptcgp-3d-overlay-layer"></div><canvas id="ptcgp-3d-vfx-canvas" class="ptcgp-3d-vfx-canvas" aria-hidden="true"></canvas><svg id="ptcgp-drag-beam-svg" class="ptcgp-drag-beam is-stage-beam" aria-hidden="true"></svg>' : ''}
    </div>
  `;
}

// 5. 對戰測試 #battle
export function renderBattle() {
  const m = state.meta;
  const decks = state.decks;
  const selectedDeck = decks.find((d) => d.id === uiState.battle.deckId) || decks[0] || null;
  if (selectedDeck && uiState.battle.deckId !== selectedDeck.id) uiState.battle.deckId = selectedDeck.id;

  const modelList = state.modelManifest?.models || [];
  const preferredDefaultId = isAndroidOrMobileEnv()
    ? (state.modelManifest?.mobileDefaultModelId || 'lite-1m5q')
    : (state.modelManifest?.defaultModelId || 'v3');
  if (!uiState.battle.modelId || (modelList.length && !state.modelsById.has(uiState.battle.modelId))) {
    uiState.battle.modelId = state.modelsById.has(preferredDefaultId) ? preferredDefaultId : (modelList[0]?.id || 'v3');
  }
  const activeModel = state.modelsById.get(uiState.battle.modelId) || state.modelInfo;
  const activeModelMeta = activeModel?.metaEntry || modelList.find((x) => x.id === uiState.battle.modelId) || null;
  const activeModelVersion = activeModel?.version || 'selfplay-cem-v3';
  const activeModelProfile = resolveModelSimProfile(activeModel || activeModelMeta);
  const activeModelDisplay = activeModelMeta?.label || activeModelProfile.label || activeModelVersion;

  if (state.engineReady && state.runtimeFn) {
    const coverIds = [
      ...(m?.entries || []).slice(0, 20).flatMap((e) => (e.representative?.cards || []).map((c) => c.id)),
      ...(selectedDeck?.cards || []).map((c) => c.id)
    ];
    ensureCardCoverage(coverIds);
  }

  const lineup = resolveOpponentLineup(m, state.coverageMap);
  const deckIssues = selectedDeck && !state.cardsMissing ? validateDeck(selectedDeck, state.cardsById) : [];
  const unsupportedDeckCards = selectedDeck ? getUnsupportedCards(selectedDeck.cards) : [];
  const deckLegal = selectedDeck && (state.cardsMissing || deckIssues.length === 0) && deckTotalCount(selectedDeck) === 20;
  const engineSupported = unsupportedDeckCards.length === 0;

  // 匹配相同牌組 + 賽季 + 策略模型的測試紀錄（支援斷點續跑）
  const activeRun = (uiState.battle.activeRunId && state.runs.find((r) => r.runId === uiState.battle.activeRunId && r.deckId === selectedDeck?.id && (r.isDemo || r.modelVersion === activeModelVersion)))
    || (selectedDeck && state.runs.find((r) => r.deckId === selectedDeck.id && r.season === m?.season && !r.isDemo && r.modelVersion === activeModelVersion))
    || null;

  const cardEvalCount = activeModel?.cardPoolEvaluated?.totalDistinctCards;
  const modelBadge = activeModel
    ? `${activeModelVersion} · 訓練 ${(activeModel.cumulativeTrainingGames || activeModel.trainedGames || 0).toLocaleString('zh-TW')} 局${cardEvalCount ? ` · 全 ${cardEvalCount} 卡千次評估` : ''}${activeModelMeta?.vsBaseline?.score ? ` · 對基線 ${(activeModelMeta.vsBaseline.score * 100).toFixed(1)}%` : ''}`
    : '規則基線 v0（未發現模型檔案）';

  const modelOptions = modelList.length
    ? modelList.map((entry) => ({ value: entry.id, label: entry.label || entry.version }))
    : [{ value: 'current', label: activeModelVersion }];

  const canRunReal = Boolean(state.engineReady && selectedDeck && deckLegal && engineSupported && lineup.selected.length === 10);
  const expDone = activeRun?.exploreStats?.completed ?? activeRun?.winningStrategy?.exploreTotal ?? 0;
  const testDone = activeRun?.compactResults
    ? Object.values(activeRun.compactResults).reduce((s, r) => s + (r?.total || 0), 0)
    : (activeRun?.events?.length || 0);
  const gtgDoneOpps = Number(activeRun?.gtgMeta?.opponentsDone || 0);
  const hasIncompleteRun = Boolean(
    activeRun
    && !activeRun.isDemo
    && (activeModelProfile.mode === 'gtg'
      ? (gtgDoneOpps > 0 && gtgDoneOpps < lineup.selected.length)
      : ((expDone > 0 || testDone > 0) && (expDone < activeModelProfile.exploreTotalGames || testDone < activeModelProfile.totalBatchGames)))
  );
  const primaryBtnLabel = hasIncompleteRun
    ? '繼續勝率模擬'
    : '開始勝率模擬';

  const battleTab = uiState.battle.tab === 'play'
    ? 'play'
    : (uiState.battle.tab === 'my-duel' ? 'my-duel' : 'meta');
  const duelDeckA = decks.find((d) => d.id === uiState.battle.duelDeckAId) || selectedDeck || decks[0] || null;
  if (duelDeckA && uiState.battle.duelDeckAId !== duelDeckA.id) uiState.battle.duelDeckAId = duelDeckA.id;
  const fallbackDeckB = decks.find((d) => d.id !== duelDeckA?.id) || duelDeckA || null;
  const duelDeckB = decks.find((d) => d.id === uiState.battle.duelDeckBId) || fallbackDeckB;
  if (duelDeckB && uiState.battle.duelDeckBId !== duelDeckB.id) uiState.battle.duelDeckBId = duelDeckB.id;

  const duelALegal = duelDeckA && (state.cardsMissing || validateDeck(duelDeckA, state.cardsById).length === 0) && deckTotalCount(duelDeckA) === 20;
  const duelBLegal = duelDeckB && (state.cardsMissing || validateDeck(duelDeckB, state.cardsById).length === 0) && deckTotalCount(duelDeckB) === 20;
  const duelUnsupportedA = duelDeckA ? getUnsupportedCards(duelDeckA.cards) : [];
  const duelUnsupportedB = duelDeckB ? getUnsupportedCards(duelDeckB.cards) : [];
  const canRunDuel = Boolean(
    state.engineReady
    && duelDeckA
    && duelDeckB
    && duelALegal
    && duelBLegal
    && duelUnsupportedA.length === 0
    && duelUnsupportedB.length === 0
    && !uiState.battle.duelRunning
    && !uiState.battle.running
  );
  const duelIsMirror = Boolean(duelDeckA && duelDeckB && areDecksIdentical(duelDeckA, duelDeckB));
  const duelDiffCount = duelDeckA && duelDeckB ? countDeckDifferences(duelDeckA, duelDeckB) : 0;

  const renderDuelDeckPreviewCard = (deck, roleLabel, cls) => {
    if (!deck) {
      return `<div class="duel-preview-card ${cls}"><div class="duel-preview-role">${roleLabel}</div><p class="muted">尚未選擇牌組</p></div>`;
    }
    const tokens = (deck.energy || []).map((e) => renderEnergyToken(e, 'sm')).join('');
    const sprites = renderPokemonSprites(resolveFeaturedPokemon(deck, state.cardsById, state.spriteMap), 'md');
    const totalCards = deckTotalCount(deck);
    return `
      <div class="duel-preview-card ${cls}">
        <div class="duel-preview-head">
          <span class="duel-preview-role">${roleLabel}</span>
          <span class="duel-preview-cnt">${totalCards}/20 張</span>
        </div>
        <div class="duel-preview-title">
          <span class="tokens-inline">${tokens}</span>
          ${sprites}
          <strong>${esc(deck.name)}</strong>
        </div>
      </div>
    `;
  };

  const renderDuelDiffSummary = () => {
    if (!duelDeckA || !duelDeckB) return '';
    if (duelIsMirror) {
      return `<div class="duel-diff-note"><strong>完全相同的牌組（鏡像對局）</strong></div>`;
    }
    const mapA = getCardMapCount(duelDeckA);
    const mapB = getCardMapCount(duelDeckB);
    const allIds = new Set([...mapA.keys(), ...mapB.keys()]);
    const onlyA = [];
    const onlyB = [];
    for (const id of allIds) {
      const a = mapA.get(id) || 0;
      const b = mapB.get(id) || 0;
      const nm = state.cardsById.get(id)?.name || id;
      if (a > b) onlyA.push(`${nm} ×${a - b}`);
      else if (b > a) onlyB.push(`${nm} ×${b - a}`);
    }
    return `
      <div class="duel-diff-note">
        <strong>相異卡牌 ${duelDiffCount} 張</strong>
        <div class="duel-diff-cols">
          <div><span>我方獨有：</span>${esc(onlyA.slice(0, 6).join('、') || '無')}${onlyA.length > 6 ? ' 等' : ''}</div>
          <div><span>對手獨有：</span>${esc(onlyB.slice(0, 6).join('、') || '無')}${onlyB.length > 6 ? ' 等' : ''}</div>
        </div>
      </div>
    `;
  };

  const modeTabsHtml = `
    <div class="battle-mode-tabs" role="tablist" aria-label="對戰測試模式">
      <button class="battle-mode-tab ${battleTab === 'meta' ? 'is-active' : ''}" type="button" role="tab" aria-selected="${battleTab === 'meta'}" data-action="battle-tab" data-tab="meta">對陣前十熱門</button>
      <button class="battle-mode-tab ${battleTab === 'my-duel' ? 'is-active' : ''}" type="button" role="tab" aria-selected="${battleTab === 'my-duel'}" data-action="battle-tab" data-tab="my-duel">我的牌組互打 (GTG)</button>
      <button class="battle-mode-tab ${battleTab === 'play' ? 'is-active' : ''}" type="button" role="tab" aria-selected="${battleTab === 'play'}" data-action="battle-tab" data-tab="play">實戰試玩 (VS AI)</button>
    </div>
  `;

  if (battleTab === 'play') {
    if (uiState.battle.playSession) {
      return renderPlayArenaSection();
    }

    const plan = resolvePlayPlan();
    const { playerDeck: playPlayerDeck, single, pool, ready, complete, issue } = plan;
    if (playPlayerDeck) uiState.battle.playPlayerDeckId = playPlayerDeck.id;
    const playAiDeck = single?.aiDeck;
    uiState.battle.playAiDeckKey = playAiDeck?.id || RANDOM_TOP_TEN;

    const playPlayerOptions = [];
    if (state.draft?.cards?.length) {
      playPlayerOptions.push({
        value: '__draft__',
        label: `目前草稿：${state.draft.name || '未命名'} (${deckTotalCount(state.draft)}/20)`
      });
    }
    for (const d of decks) {
      playPlayerOptions.push({ value: d.id, label: `${d.name} (${deckTotalCount(d)}/20)` });
    }
    if (!playPlayerOptions.length) {
      playPlayerOptions.push({ value: '', label: '尚無可用牌組' });
    }

    const playAiOptions = [
      { value: RANDOM_TOP_TEN, label: '環境前十 · 隨機對戰' },
      { isGroup: true, label: '賽事前十熱門 · 指定對手' },
      ...pool.map(({ rank, aiDeck }) => ({ value: aiDeck.id, label: `#${rank} ${aiDeck.name}` }))
    ];
    const canTrainOrPlay = state.engineReady && !issue && !uiState.battle.playTrainRunning
      && !uiState.battle.running && !uiState.battle.duelRunning;
    const trainedStrategy = single && uiState.battle.playStrategies[single.key];
    const startLabel = complete
      ? (single ? '開始實戰對戰' : '開始隨機對戰')
      : (single ? '訓練 AI 策略並開始試玩' : ready ? '繼續訓練並隨機對戰' : '訓練前十並隨機對戰');
    const firstMode = uiState.battle.playFirstMode || 'random';
    const animMode = uiState.battle.playAnimMode === 'fast' ? 'fast' : 'anim';

    return `
      <div class="page-head">
        <h1>對戰測試與勝率模擬</h1>
      </div>

      ${modeTabsHtml}

      <div class="battle-setup-grid">
        <section class="panel">
          <h2>實戰設定</h2>
          <div class="field-stack">
            <div class="field-label">
              <span>玩家牌組</span>
              ${renderSwissSelect({
                id: 'play-player-deck',
                title: '選擇玩家牌組',
                value: playPlayerDeck?.id || '',
                fullWidth: true,
                disabled: uiState.battle.playTrainRunning,
                options: playPlayerOptions
              })}
              ${renderBattleDeckEnergyBar(playPlayerDeck, '玩家能量區')}
            </div>

            <div class="field-label">
              <span>對手</span>
              ${renderSwissSelect({
                id: 'play-ai-deck',
                title: '選擇對手',
                value: uiState.battle.playAiDeckKey,
                fullWidth: true,
                disabled: uiState.battle.playTrainRunning,
                options: playAiOptions
              })}
              ${playAiDeck ? renderBattleDeckEnergyBar(playAiDeck, 'AI 能量區') : ''}
            </div>

            <div class="field-label">
              <span>先攻順序</span>
              <div class="seg-group" role="group" aria-label="先攻順序">
                <button class="seg-btn ${firstMode === 'random' ? 'is-active' : ''}" type="button" ${uiState.battle.playTrainRunning ? 'disabled' : ''} data-action="play-set-first" data-mode="random">隨機決定</button>
                <button class="seg-btn ${firstMode === '0' ? 'is-active' : ''}" type="button" ${uiState.battle.playTrainRunning ? 'disabled' : ''} data-action="play-set-first" data-mode="0">玩家先攻</button>
                <button class="seg-btn ${firstMode === '1' ? 'is-active' : ''}" type="button" ${uiState.battle.playTrainRunning ? 'disabled' : ''} data-action="play-set-first" data-mode="1">AI 先攻</button>
              </div>
            </div>

            <div class="field-label">
              <span>播放速度</span>
              <div class="seg-group" role="group" aria-label="播放速度">
                <button class="seg-btn ${animMode === 'anim' ? 'is-active' : ''}" type="button" data-action="play-set-anim" data-mode="anim">動畫模式</button>
                <button class="seg-btn ${animMode === 'fast' ? 'is-active' : ''}" type="button" data-action="play-set-anim" data-mode="fast">快速模式</button>
              </div>
            </div>

            ${issue ? `<div class="status-note is-warn">${esc(issue)}</div>` : ''}
            ${renderDeckEnergyMismatchWarn(playPlayerDeck, '玩家能量區')}
            ${playAiDeck ? renderDeckEnergyMismatchWarn(playAiDeck, 'AI 能量區') : ''}
            ${!state.engineReady ? '<div class="status-note">對戰準備中…</div>' : ''}
          </div>

          <div class="block-gap" id="play-train-progress-area">
            ${renderPlayTrainProgress(uiState.battle.playTrainProgress)}
          </div>
          ${!uiState.battle.playTrainRunning ? `
            <div class="actions block-gap">
              <button class="btn btn-primary" type="button" data-action="${complete ? 'start-play-match' : 'start-play-strategy-train'}" ${canTrainOrPlay ? '' : 'disabled'}>
                ${icon('play', 15)}<span>${startLabel}</span>
              </button>
              ${complete ? `<button class="btn btn-outline" type="button" data-action="start-play-strategy-train" data-retrain="1" ${canTrainOrPlay ? '' : 'disabled'}>重新訓練 AI 策略</button>` : ''}
            </div>
          ` : ''}
        </section>

        <section class="panel">
          <h2>${single ? '雙方陣容' : '環境前十'}${single ? '' : ` <span class="play-ready-count">${ready} / 10 已就緒</span>`}</h2>
          ${!single ? renderPlayRoster(pool) : `
            <div class="duel-preview-stack">
              ${renderDuelDeckPreviewCard(playPlayerDeck, '玩家', 'is-me')}
              <div class="duel-vs-divider" aria-hidden="true"><span>VS</span></div>
              ${renderDuelDeckPreviewCard(playAiDeck, 'AI 對手', 'is-opp')}
            </div>
            ${trainedStrategy ? `
              <div class="play-strategy-ready block-gap">
                <strong>AI 策略已就緒</strong>
                <div class="play-strategy-kpis">
                  <span>玩家勝率 <b>${(trainedStrategy.winRate * 100).toFixed(1)}%</b></span>
                  <span>AI 勝率 <b>${(trainedStrategy.aiWinRate * 100).toFixed(1)}%</b></span>
                </div>
              </div>
            ` : ''}
          `}
        </section>
      </div>
    `;
  }

  if (battleTab === 'my-duel') {
    const gtgModels = modelList.filter((x) => x.simProfile?.mode === 'gtg' || String(x.id || '').includes('gtg'));
    const duelModelOptions = gtgModels.length
      ? gtgModels.map((entry) => ({ value: entry.id, label: entry.label || entry.version }))
      : [
          { value: 'gtg-elite-lite', label: 'GTG精英轻量模型' },
          { value: 'gtg-full', label: 'GTG全量模型' }
        ];
    if (!uiState.battle.duelModelId || !duelModelOptions.some((o) => o.value === uiState.battle.duelModelId)) {
      uiState.battle.duelModelId = duelModelOptions[0]?.value || 'gtg-elite-lite';
    }
    const activeDuelModelId = uiState.battle.duelModelId;
    const deckOptions = decks.length
      ? decks.map((d) => ({ value: d.id, label: `${d.name} (${deckTotalCount(d)}/20)` }))
      : [{ value: '', label: '尚無已儲存牌組（可下方匯入熱門牌組）' }];

    const matchedDuelResult = uiState.battle.duelResult
      && uiState.battle.duelResult.deckA?.id === duelDeckA?.id
      && uiState.battle.duelResult.deckB?.id === duelDeckB?.id
      && (uiState.battle.duelResult.profile?.id || 'gtg-elite-lite') === activeDuelModelId
      ? uiState.battle.duelResult
      : null;

    return `
      <div class="page-head">
        <h1>對戰測試與勝率模擬</h1>
      </div>

      ${modeTabsHtml}

      <div class="battle-setup-grid">
        <section class="panel">
          <h2>1. 選擇互打牌組與模式</h2>
          <div class="field-stack">
            <div class="field-label">
              <span>模擬模式</span>
              ${renderSwissSelect({
                id: 'battle-duel-model',
                title: '選擇模擬模式',
                value: activeDuelModelId,
                fullWidth: true,
                disabled: uiState.battle.duelRunning,
                options: duelModelOptions
              })}
            </div>
            <div class="field-label">
              <span>我方牌組（A）</span>
              ${renderSwissSelect({
                id: 'battle-duel-deck-a',
                title: '選擇我方牌組（A）',
                value: duelDeckA?.id || '',
                fullWidth: true,
                disabled: !decks.length || uiState.battle.duelRunning,
                options: deckOptions
              })}
              ${renderBattleDeckEnergyBar(duelDeckA, '我方能量區')}
            </div>
            <div class="field-label">
              <span>對手牌組（B）</span>
              ${renderSwissSelect({
                id: 'battle-duel-deck-b',
                title: '選擇對手牌組（B）',
                value: duelDeckB?.id || '',
                fullWidth: true,
                disabled: !decks.length || uiState.battle.duelRunning,
                options: deckOptions
              })}
              ${renderBattleDeckEnergyBar(duelDeckB, '對手能量區')}
            </div>
            ${duelDeckA && !duelALegal ? `<div class="status-note is-warn">我方牌組未符合 20 張合法規則，請先至「卡牌圖鑑」補齊。</div>` : ''}
            ${duelDeckB && !duelBLegal ? `<div class="status-note is-warn">對手牌組未符合 20 張合法規則，請先至「卡牌圖鑑」補齊。</div>` : ''}
            ${renderDeckEnergyMismatchWarn(duelDeckA, '我方牌組能量區')}
            ${renderDeckEnergyMismatchWarn(duelDeckB, '對手牌組能量區')}
            ${duelUnsupportedA.length ? `<div class="status-note is-warn">我方牌組含暫不支援對戰模擬的卡牌：${duelUnsupportedA.map((c) => esc(c.id)).join('、')}</div>` : ''}
            ${duelUnsupportedB.length ? `<div class="status-note is-warn">對手牌組含暫不支援對戰模擬的卡牌：${duelUnsupportedB.map((c) => esc(c.id)).join('、')}</div>` : ''}
            ${!state.engineReady ? `<div class="status-note">${esc(state.engineError || '對戰模擬功能載入中…')}</div>` : ''}
          </div>
          <div class="actions block-gap">
            <button class="btn btn-primary" type="button" data-action="start-custom-duel" ${canRunDuel ? '' : 'disabled'}>
              ${icon('play', 15)}<span>開始 GTG 互打</span>
            </button>
            <button class="btn btn-outline" type="button" data-action="swap-custom-duel-decks" ${decks.length >= 2 && !uiState.battle.duelRunning ? '' : 'disabled'}>交換雙方</button>
            ${uiState.battle.duelRunning ? `<button class="btn btn-outline" type="button" data-action="cancel-custom-duel">${icon('pause', 15)}取消</button>` : ''}
            ${(decks.length < 2 && m?.entries?.length && !uiState.battle.duelRunning) ? `<button class="btn btn-outline" type="button" data-action="quick-load-meta-deck-pair">${icon('plus', 15)}匯入熱門牌組試測</button>` : ''}
            ${matchedDuelResult && !uiState.battle.duelRunning ? `<button class="btn btn-outline" type="button" data-action="reset-custom-duel">清空重測</button>` : ''}
          </div>
        </section>

        <section class="panel">
          <h2>2. 雙方陣容對照</h2>
          <div class="duel-preview-stack">
            ${renderDuelDeckPreviewCard(duelDeckA, '我方（A）', 'is-me')}
            <div class="duel-vs-divider" aria-hidden="true"><span>VS</span></div>
            ${renderDuelDeckPreviewCard(duelDeckB, '對手（B）', 'is-opp')}
          </div>
          ${renderDuelDiffSummary()}
        </section>
      </div>

      <section class="panel block-gap" id="custom-duel-report-area">
        ${renderCustomDuelReport(matchedDuelResult, uiState.battle.duelProgress, { canReplay: state.engineReady })}
      </section>
    `;
  }

  return `
    <div class="page-head">
      <h1>對戰測試與勝率模擬</h1>
    </div>

    ${modeTabsHtml}

    <div class="battle-setup-grid">
      <section class="panel">
        <h2>1. 參戰牌組與模式</h2>
        <div class="field-stack">
          <div class="field-label">
            <span>參戰牌組</span>
            ${renderSwissSelect({
              id: 'battle-deck-select',
              title: '選擇參戰牌組',
              value: selectedDeck?.id || '',
              fullWidth: true,
              disabled: !decks.length || uiState.battle.running,
              options: decks.length
                ? decks.map((d) => ({ value: d.id, label: `${d.name} (${deckTotalCount(d)}/20)` }))
                : [{ value: '', label: '尚無已儲存牌組（可下方一鍵匯入榜首）' }]
            })}
            ${renderBattleDeckEnergyBar(selectedDeck, '目前能量區')}
          </div>
          <div class="field-label">
            <span>模擬模式</span>
            ${renderSwissSelect({
              id: 'battle-model-select',
              title: '選擇模擬模式',
              value: uiState.battle.modelId || '',
              fullWidth: true,
              disabled: uiState.battle.running,
              options: modelOptions
            })}
          </div>
          ${selectedDeck && !deckLegal ? `<div class="status-note is-warn">目前選中的牌組未符合 20 張合法規則，請先至「卡牌圖鑑」補齊。</div>` : ''}
          ${renderDeckEnergyMismatchWarn(selectedDeck, '目前能量區')}
          ${unsupportedDeckCards.length ? `<div class="status-note is-warn">以下卡牌暫不支援對戰模擬：${unsupportedDeckCards.map((c) => esc(c.id)).join('、')}</div>` : ''}
          ${!state.engineReady ? `<div class="status-note">${esc(state.engineError || '對戰模擬功能載入中…')}</div>` : ''}
        </div>
        <div class="actions block-gap">
          <button class="btn btn-primary" type="button" data-action="start-real-battle" ${canRunReal && !uiState.battle.running ? '' : 'disabled'}>
            ${icon('play', 15)}<span>${primaryBtnLabel}</span>
          </button>
          <button class="btn btn-outline" type="button" data-action="open-deck-optimizer" data-id="${esc(selectedDeck?.id || '')}" ${selectedDeck && deckLegal && !uiState.battle.running ? '' : 'disabled'}>牌組 AI 優化</button>
          ${uiState.battle.running ? `<button class="btn btn-outline" type="button" data-action="pause-battle">${icon('pause', 15)}暫停</button>` : ''}
          ${(m?.entries?.length && !uiState.battle.running) ? `<button class="btn btn-outline" type="button" data-action="quick-load-meta-deck">${icon('plus', 15)}${decks.length ? '匯入榜首試測' : '匯入榜首並測試'}</button>` : ''}
          ${state.fixture ? `<button class="btn btn-outline" type="button" data-action="run-fixture-preview" ${uiState.battle.running ? 'disabled' : ''}>展示點陣預覽</button>` : ''}
          ${activeRun ? `<button class="btn btn-outline" type="button" data-action="reset-battle-run" ${uiState.battle.running ? 'disabled' : ''}>清空重測</button>` : ''}
        </div>
      </section>

      <section class="panel">
        <h2>2. 當前前十熱門對手（${lineup.selected.length}/10）</h2>
        <ol class="opponent-preview-list">
          ${lineup.selected.map((x) => `
            <li>
              <span class="rank-num">#${x.rank}</span>
              <span class="tokens-inline">${(x.entry.representative?.energy || []).map((e) => renderEnergyToken(e, 'sm')).join('')}</span>
              ${renderPokemonSprites(resolveFeaturedPokemon(x.entry.representative, state.cardsById, state.spriteMap), 'sm')}
              <span class="opp-name">${esc(x.entry.name)}</span>
              <span class="opp-share">${(x.entry.share * 100).toFixed(1)}%</span>
            </li>
          `).join('')}
        </ol>
      </section>
    </div>

    <section class="panel block-gap" id="battle-report-area">
      ${activeRun
        ? renderBattleReport(activeRun, lineup.selected, { canReplay: state.engineReady || state.fixture })
        : `<div class="empty-box is-dashed"><strong>尚無測試紀錄</strong></div>`}
    </section>
  `;
}

// 6. 資料來源 #sources
export function renderSources() {
  const m = state.meta;
  const eventsList = (m?.sources || []).slice(0, 65).map((s) =>
    `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a> <span class="muted">(${formatDate(s.date)} · ${s.players} 人 / ${s.matches} 局)</span></li>`
  ).join('');

  return `
    <div class="page-head">
      <h1>資料來源與授權</h1>
    </div>
    <div class="sources-grid">
      <section class="panel">
        <h2>卡牌與圖素來源</h2>
        <p class="desc"><strong>52Poké 神奇寶貝百科</strong>（CC BY-NC-SA 3.0）</p>
        <p class="desc">收錄卡牌：<b>${state.cardsMissing ? '0' : state.cards.length}</b> 張</p>
      </section>
      <section class="panel">
        <h2>開源授權</h2>
        <p class="desc">AGPL-3.0 授權</p>
      </section>
      <section class="panel is-span2">
        <div class="section-head">
          <div>
            <h2>本季納入標準賽事（${m?.events || 0} 場）</h2>
          </div>
          ${m?.truncated ? '<button class="btn btn-outline" type="button" data-action="load-full-meta">載入全部賽事列表</button>' : ''}
        </div>
        <ul class="source-event-list">${eventsList || '<li>暫無賽事列表</li>'}</ul>
      </section>
    </div>
  `;
}

export function buildVariantPickerModal(card, mode = 'add') {
  const effIdx = getEffectIndex();
  const variants = findExactEffectVariants(card);
  const ek = effIdx.keyOf(card);
  const draftEntry = (state.draft?.cards || []).find((entry) => effIdx.keyOf(entry.id) === ek) || null;
  const currentId = mode === 'swap-draft' ? card.id : (draftEntry?.id || card.id);
  const hasInDraft = Boolean(draftEntry);

  const cardsHtml = variants.map((v) => {
    const isCur = v.id === currentId && (hasInDraft || mode === 'swap-draft');
    const owned = Number(state.collection?.[v.id] || 0);
    const btnLabel = isCur ? '目前版本' : (hasInDraft ? '換成這張' : '+ 加入草稿');
    return `
      <div class="variant-card ${isCur ? 'is-current' : ''}">
        <button class="variant-card-preview" type="button" data-action="inspect-card" data-id="${esc(v.id)}" aria-label="檢視 ${esc(v.id)}">
          ${renderCardImgTag(v, 'variant-card-thumb', { eager: true })}
        </button>
        <div class="variant-card-meta">
          <strong>${esc(v.id)}</strong>
          <span>${esc(v.rarity || '—')} · ${esc(v.setName || v.set)}</span>
          ${state.showMissingBadges ? `<span class="variant-card-own ${owned > 0 ? 'is-owned' : 'is-missing'}">${owned > 0 ? `持有 ×${owned}` : '未持有'}</span>` : ''}
        </div>
        <button
          class="btn ${isCur ? 'btn-outline' : 'btn-primary'} variant-card-act"
          type="button"
          data-action="choose-card-variant"
          data-from-id="${esc(hasInDraft ? (draftEntry?.id || card.id) : card.id)}"
          data-to-id="${esc(v.id)}"
          data-mode="${esc(hasInDraft ? 'swap-draft' : mode)}"
          ${isCur ? 'disabled' : ''}
        >${btnLabel}</button>
      </div>
    `;
  }).join('');

  return `
    <div class="variant-picker-wrap">
      <div class="variant-grid">${cardsHtml}</div>
    </div>
  `;
}

// 弹窗内容：单卡详情
export function buildCardDetailModal(card) {
  const effIdx = getEffectIndex();
  const exactVariants = findExactEffectVariants(card);
  const sameNameDiff = findSameNameDifferentEffectCards(card);
  const ek = effIdx.keyOf(card);
  const draftEntry = (state.draft?.cards || []).find((entry) => effIdx.keyOf(entry.id) === ek) || null;
  const owned = state.collection[card.id] || 0;
  const pokeCats = card.type === 'pokemon'
    ? (card._pokeCats || getPokemonCategories(card))
    : [];
  const pokeTagsHtml = pokeCats.length
    ? `<div class="card-cat-tags">${pokeCats.map((id) => `<span class="card-cat-pill ${id === 'ultra_beast' || id === 'ancient' || id === 'future' || id === 'mega' ? 'is-special' : ''}">${esc(getPokemonCategoryLabel(id))}</span>`).join('')}</div>`
    : '';
  const attacksHtml = (card.attacks || []).map((a) => `
    <div class="modal-move">
      <div class="modal-move-head">
        <strong>${esc(a.name)}</strong>
        <span class="move-cost-dmg">${(a.cost || []).length ? (a.cost || []).map((c) => renderEnergyToken(c, 'sm')).join('') : '<span class="cost-zero-badge">0能</span>'} <b>${esc(a.damage || '')}</b></span>
      </div>
      ${a.effect ? `<p class="desc">${esc(a.effect)}</p>` : ''}
    </div>
  `).join('');
  const abHtml = (card.abilities || []).map((a) => `
    <div class="modal-move">
      <div class="modal-move-head"><span class="tag-opp">特性</span><strong>${esc(a.name)}</strong></div>
      <p class="desc">${esc(a.effect || '')}</p>
    </div>
  `).join('');

  const modal3DView = uiState.battle.playModal3DView === 'back' ? 'back' : 'front';
  const modal3DSlug = card.type === 'pokemon' ? getPokemonSpriteSlug(card, state.spriteMap) : '';
  const modal3DStageHtml = (card.type === 'pokemon' && modal3DSlug)
    ? `
      <div class="modal-3d-stage" data-view="${esc(modal3DView)}">
        <div class="modal-3d-viewport">
          <canvas class="modal-3d-glb-canvas" data-glb-slug="${esc(modal3DSlug)}" width="340" height="270" aria-label="${esc(card.name)} 3D 模型"></canvas>
          <div class="modal-3d-pedestal" aria-hidden="true"></div>
        </div>
        <div class="modal-3d-controls" role="group" aria-label="視角切換">
          <button class="${modal3DView === 'front' ? 'is-active' : ''}" type="button" data-action="toggle-modal-3d-view" data-id="${esc(card.id)}" data-view="front" aria-pressed="${modal3DView === 'front' ? 'true' : 'false'}">正面</button>
          <button class="${modal3DView === 'back' ? 'is-active' : ''}" type="button" data-action="toggle-modal-3d-view" data-id="${esc(card.id)}" data-view="back" aria-pressed="${modal3DView === 'back' ? 'true' : 'false'}">背面</button>
          <button class="is-active" type="button" data-action="modal-3d-spin" aria-pressed="true">自動旋轉</button>
          <button class="btn-mini modal-3d-btn" type="button" data-action="modal-3d-anim" data-anim="idle">待機</button>
        </div>
      </div>
    `
    : '';

  return `
    <div class="modal-card-layout ${modal3DStageHtml ? 'has-3d-stage' : ''}">
      <div class="modal-card-preview">${renderCardFace(card, { showDeckAction: false, hiRes: true })}</div>
      ${modal3DStageHtml}
      <div class="modal-card-info">
        <p class="desc">系列：<b>${esc(card.set)} ${esc(card.setName || '')}</b> · 卡包：${esc(card.pack || '—')} · 稀有度：${esc(card.rarity || '—')}</p>
        ${pokeTagsHtml}
        ${card.nameEn ? `<p class="desc">原名：${esc(card.nameEn)}</p>` : ''}
        ${abHtml}
        ${attacksHtml}
        ${card.type === 'trainer' && card.effect ? `<div class="modal-move"><p>${esc(card.effect)}</p></div>` : ''}
        ${card.type === 'pokemon' ? `<p class="desc">弱點：${card.weakness ? renderEnergyToken(card.weakness, 'sm') : '無'} · 撤退費用：${card.retreat ?? '—'}</p>` : ''}
        <div class="modal-own-bar">
          <span>我的收藏持有量：</span>
          <div class="draft-stepper">
            <button type="button" data-action="own-delta" data-id="${esc(card.id)}" data-delta="-1">−</button>
            <span id="modal-own-val" class="draft-qty">${owned}</span>
            <button type="button" data-action="own-delta" data-id="${esc(card.id)}" data-delta="1">+</button>
          </div>
        </div>
        ${exactVariants.length > 1 ? `
          <div class="detail-section">
            <strong>完全相同效果 · 切換版本（${exactVariants.length}）</strong>
            <div class="variant-grid is-inline">
              ${exactVariants.map((v) => {
                const isSelf = v.id === card.id;
                const isInDraft = draftEntry?.id === v.id;
                const vOwned = Number(state.collection?.[v.id] || 0);
                return `
                  <div class="variant-card is-compact ${isSelf ? 'is-current' : ''}">
                    <button class="variant-card-preview" type="button" data-action="inspect-card" data-id="${esc(v.id)}" aria-label="檢視 ${esc(v.id)}">
                      ${renderCardImgTag(v, 'variant-card-thumb', { eager: true })}
                    </button>
                    <div class="variant-card-meta">
                      <strong>${esc(v.id)}</strong>
                      <span>${esc(v.rarity || '—')}</span>
                      ${state.showMissingBadges ? `<span class="variant-card-own ${vOwned > 0 ? 'is-owned' : 'is-missing'}">${vOwned > 0 ? `×${vOwned}` : '0'}</span>` : ''}
                    </div>
                    <button
                      class="btn ${isInDraft ? 'btn-outline' : 'btn-primary'} variant-card-act"
                      type="button"
                      data-action="choose-card-variant"
                      data-from-id="${esc(draftEntry?.id || card.id)}"
                      data-to-id="${esc(v.id)}"
                      data-mode="${esc(draftEntry ? 'swap-draft' : 'add')}"
                      data-keep-modal="1"
                      ${isInDraft ? 'disabled' : ''}
                    >${isInDraft ? '草稿中' : (draftEntry ? '換入' : '+ 加入')}</button>
                  </div>
                `;
              }).join('')}
            </div>
          </div>` : ''}
        ${sameNameDiff.length ? `
          <div class="detail-section variant-diff-section">
            <strong>同名不同效果（共用同名 2 張上限）</strong>
            <div class="variant-chips">
              ${sameNameDiff.map((v) => `<button class="mini" type="button" data-action="inspect-card" data-id="${esc(v.id)}">${esc(v.id)} · ${esc(v.hp ? `HP ${v.hp}` : (v.subtype || ''))}${v.abilities?.[0]?.name ? ` · ${esc(v.abilities[0].name)}` : ''}</button>`).join('')}
            </div>
          </div>` : ''}
        <div class="actions block-gap">
          <button class="btn btn-primary" type="button" data-action="add-card" data-id="${esc(card.id)}">+ 加入目前草稿</button>
          <span class="muted">來源：${esc(typeof card.source === 'string' ? card.source : card.source?.title || '52Poké')}</span>
        </div>
      </div>
    </div>
  `;
}

// 彈窗內容：賽事代表牌表
export function buildMetaDetailModal(entry) {
  const rep = entry.representative;
  const repCards = rep?.cards ? sortDeckEntriesPtcgpDefault(rep.cards, state.cardsById) : [];
  const ownership = evaluateDeckOwnership({ cards: repCards }, state.collection, state.cardsById);
  const rows = repCards.map((c, idx) => {
    const card = state.cardsById.get(c.id);
    const thumb = card ? renderCardImgTag(card, 'rep-thumb', { useAtlas: true }) : '';
    const own = ownership.byEntryIndex[idx];
    const missHtml = state.showMissingBadges && own && own.missing > 0
      ? `<span class="miss-pill ${own.ownedForSlot === 0 ? 'is-none' : 'is-short'}">${own.ownedForSlot === 0 ? '未持有' : `缺 ${own.missing}`}</span>`
      : '';
    return `
      <li class="rep-row ${card ? '' : 'is-missing'}">
        ${thumb ? `<span class="rep-thumb-wrap">${thumb}</span>` : ''}
        <span class="rep-id">${esc(c.id)}</span>
        <span class="rep-name">${card ? esc(card.name) : '卡庫缺失'}${missHtml}</span>
        ${card ? `<span class="tokens-inline">${cardPrimaryTypes(card).map((t) => renderEnergyToken(t.key, 'sm')).join('')}</span>` : ''}
        <strong class="rep-qty">×${c.count}</strong>
      </li>
    `;
  }).join('');

  return `
    <div class="detail-meta-head">
      <div>
        <p class="desc">參賽 ${entry.count} 套（使用率 ${(entry.share * 100).toFixed(2)}%）· ${entry.wins}勝 ${entry.draws}和 ${entry.losses}敗（勝率 ${entry.winRate != null ? (entry.winRate * 100).toFixed(2) + '%' : '—'}）· 冠軍 ${entry.champions} 次 / 八強 ${entry.top8} 次</p>
        ${rep ? `<p class="desc">代表牌表出處：<a href="${esc(rep.url)}" target="_blank" rel="noopener">${esc(rep.event)}</a>（第 ${esc(rep.placing)} 名 · 該構築出現 ${rep.frequency} 次${state.showMissingBadges ? ` · 持卡進度 ${ownership.totalOwned}/20${ownership.totalMissing ? `（缺 ${ownership.totalMissing} 張）` : '（已集齊）'}` : ''}）</p>` : ''}
      </div>
    </div>
    ${rep ? `
      <div class="detail-section">
        <div class="actions spaced">
          <strong>完整 20 張代表牌表 · 能量：${(rep.energy || []).map((e) => renderEnergyToken(e, 'sm')).join(' ')}</strong>
          <div class="actions">
            <button class="btn btn-outline" type="button" data-action="open-meta-showcase" data-id="${esc(entry.id)}">展開 20 張陳列預覽</button>
            <button class="btn btn-primary" type="button" data-action="clone-meta-deck" data-id="${esc(entry.id)}">複製到我的牌組</button>
          </div>
        </div>
        <ul class="rep-list">${rows}</ul>
      </div>
    ` : '<div class="empty-box">該原型暫無完整 20 張代表牌表。</div>'}
  `;
}

export function buildCatalogAuditModal() {
  const sets = state.catalog?.sets || [];
  return `
    <div class="audit-table">
      ${sets.map((s) => `
        <div class="audit-row">
          <strong>${esc(s.id)} ${esc(s.name || '')}</strong>
          <span>${s.count}${s.expected ? ` / ${s.expected}` : ''} 張</span>
          <small class="muted">${(s.missing || []).length ? esc(s.missing.join('、')) : '無缺口'}</small>
        </div>
      `).join('')}
    </div>
  `;
}

export function buildDeckShowcaseModal(deck, opts = {}) {
  const issues = state.cardsMissing ? ['等待卡庫'] : validateDeck(deck, state.cardsById);
  const valid = !state.cardsMissing && issues.length === 0;
  return `
    ${renderDeckShowcase(deck, state.cardsById, {
      valid,
      hiRes: true,
      immersive: true,
      spriteMap: state.spriteMap,
      collection: state.collection,
      showMissing: state.showMissingBadges
    })}
    <div class="actions spaced block-gap">
      <span class="muted">${valid ? '' : esc(issues[0] || '')}</span>
      <div class="actions">
        ${opts.saveDraftButton ? '<button class="btn btn-primary" type="button" data-action="save-draft">儲存為我的牌組</button>' : ''}
        ${opts.cloneMetaId ? `<button class="btn btn-primary" type="button" data-action="clone-meta-deck" data-id="${esc(opts.cloneMetaId)}">複製到我的牌組</button>` : ''}
        ${opts.battleDeckId ? `<button class="btn btn-primary" type="button" data-action="deck-to-battle" data-id="${esc(opts.battleDeckId)}">前往對戰測試</button>` : ''}
      </div>
    </div>
  `;
}

export function buildCollectionToolsModal() {
  const filtered = filterCatalogCards();
  const ownedKinds = Object.values(state.collection || {}).filter((n) => n > 0).length;
  const ownedCopies = Object.values(state.collection || {}).reduce((s, n) => s + (Number(n) || 0), 0);
  return `
    <div class="modal-stack">
      <div class="status-note">已標記持有 <b>${ownedKinds}</b> 種卡牌（共 <b>${ownedCopies}</b> 張），目前圖鑑篩選結果共 <b>${filtered.length}</b> 張。</div>
      <div class="detail-section">
        <strong>批次標記目前篩選範圍（共 ${filtered.length} 張）</strong>
        <div class="actions block-gap">
          <button class="btn btn-outline" type="button" data-action="batch-collection-add1" ${filtered.length ? '' : 'disabled'}>全部各 +1 張</button>
          <button class="btn btn-outline" type="button" data-action="batch-collection-fill2" ${filtered.length ? '' : 'disabled'}>全部補滿 ×2</button>
          <button class="btn btn-danger" type="button" data-action="batch-collection-clear" ${filtered.length ? '' : 'disabled'}>清空此篩選持有</button>
        </div>
      </div>
      <div class="detail-section">
        <strong>帳號／全庫備份匯入匯出</strong>
        <div class="actions block-gap">
          <button class="btn btn-outline" type="button" data-action="export-full-backup">匯出全部牌組與收藏 JSON</button>
          <button class="btn btn-outline" type="button" data-action="import-deck-trigger">匯入備份或單副牌表 JSON</button>
        </div>
      </div>
    </div>
  `;
}

export function buildAccountModal() {
  const configured = isCloudConfigured();
  const cfg = getCloudConfig();
  const session = state.cloudSession;
  const mode = uiState.auth.mode === 'signup' ? 'signup' : 'login';
  const decksCnt = state.decks.length;
  const ownedCnt = Object.values(state.collection || {}).filter((n) => n > 0).length;

  if (session?.user) {
    const syncLabel = state.cloudSyncAt ? new Date(state.cloudSyncAt).toLocaleString('zh-TW') : '尚未同步';
    return `
      <div class="modal-stack">
        <div class="account-card">
          <div class="account-card-head">
            <div>
              <strong>${esc(session.user.email || session.user.id)}</strong>
              <p class="sub">雲端狀態：${esc(state.cloudSyncMessage || '已連線')} · 上次同步：${esc(syncLabel)}</p>
            </div>
            <span class="tag-opp">已登入</span>
          </div>
          <div class="account-stats">
            <div><b>${decksCnt}</b><span>已存牌組</span></div>
            <div><b>${ownedCnt}</b><span>已標記持有卡</span></div>
          </div>
        </div>
        <div class="actions">
          <button class="btn btn-primary" type="button" data-action="cloud-sync-now">立即雙向同步</button>
          <button class="btn btn-outline" type="button" data-action="cloud-pull-overwrite">下載雲端覆蓋本機</button>
          <button class="btn btn-outline" type="button" data-action="cloud-push-overwrite">上傳本機覆蓋雲端</button>
        </div>
        <div class="detail-section">
          <strong>完整資料備份</strong>
          <div class="actions block-gap">
            <button class="btn btn-outline" type="button" data-action="export-full-backup">匯出全部牌組與收藏 JSON</button>
            <button class="btn btn-outline" type="button" data-action="import-deck-trigger">匯入備份 JSON</button>
            <button class="btn btn-danger" type="button" data-action="cloud-signout">登出帳號</button>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="modal-stack">
      ${!configured ? `
        <div class="status-note is-warn">尚未連結雲端伺服器</div>
      ` : ''}
      <div class="seg-group auth-tabs" role="group" aria-label="帳號模式切換">
        <button class="seg-btn ${mode === 'login' ? 'is-active' : ''}" type="button" data-action="switch-auth-tab" data-mode="login">登入帳號</button>
        <button class="seg-btn ${mode === 'signup' ? 'is-active' : ''}" type="button" data-action="switch-auth-tab" data-mode="signup">註冊新帳號</button>
      </div>
      <form id="cloud-auth-form" class="auth-form">
        <label class="field-label">
          <span>電子郵件（Email）</span>
          <input id="auth-email" type="email" required autocomplete="email" placeholder="you@example.com" ${configured ? '' : 'disabled'}>
        </label>
        <label class="field-label">
          <span>密碼（至少 6 碼）</span>
          <input id="auth-password" type="password" required minlength="6" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" placeholder="輸入密碼" ${configured ? '' : 'disabled'}>
        </label>
        ${mode === 'signup' ? `
          <label class="field-label">
            <span>確認密碼</span>
            <input id="auth-password2" type="password" required minlength="6" autocomplete="new-password" placeholder="再次輸入密碼" ${configured ? '' : 'disabled'}>
          </label>
        ` : ''}
        <div class="actions">
          <button class="btn btn-primary" type="submit" ${configured ? '' : 'disabled'}>${mode === 'signup' ? '建立新帳號並同步' : '登入帳號'}</button>
          <button class="btn btn-outline" type="button" data-action="cloud-google-login" ${configured ? '' : 'disabled'}>使用 Google 帳號登入</button>
        </div>
      </form>
      <div class="detail-section">
        <strong>本機資料備份（目前本機：${decksCnt} 套牌組 · ${ownedCnt} 種持有卡）</strong>
        <div class="actions block-gap">
          <button class="btn btn-outline" type="button" data-action="export-full-backup">匯出全部資料 JSON</button>
          <button class="btn btn-outline" type="button" data-action="import-deck-trigger">匯入備份 JSON</button>
        </div>
      </div>
      ${!cfg.fromRepo ? `
        <details class="cloud-setup-details">
          <summary>管理員：設定本機測試用 Supabase 連線</summary>
          <form id="cloud-config-form" class="auth-form">
            <label class="field-label">
              <span>Supabase Project URL</span>
              <input id="cfg-sb-url" type="url" value="${esc(cfg.supabaseUrl)}" placeholder="https://xxxx.supabase.co">
            </label>
            <label class="field-label">
              <span>Supabase Anon Key（公開金鑰）</span>
              <input id="cfg-sb-key" type="text" value="${esc(cfg.supabaseAnonKey)}" placeholder="貼上 anon public key">
            </label>
            <div class="actions">
              <button class="btn btn-outline" type="submit">套用連線設定</button>
              ${cfg.supabaseUrl ? '<button class="btn btn-danger" type="button" data-action="cloud-clear-override">清除設定</button>' : ''}
            </div>
          </form>
        </details>
      ` : ''}
    </div>
  `;
}

export function buildQrImportModal() {
  const qs = uiState.qrImport;
  const res = qs.result;

  if (res) {
    const ownership = evaluateDeckOwnership(res, state.collection, state.cardsById);
    const rows = (res.cards || []).map((c, idx) => {
      const card = state.cardsById.get(c.id);
      const thumb = card ? renderCardImgTag(card, 'rep-thumb', { useAtlas: true }) : '';
      const miss = ownership.byEntryIndex[idx]?.missing || 0;
      const missHtml = state.showMissingBadges && miss > 0
        ? `<span class="rep-miss-tag">缺 ${miss}</span>`
        : '';
      return `
        <li class="rep-row ${card ? '' : 'is-missing'}">
          ${thumb ? `<span class="rep-thumb-wrap">${thumb}</span>` : ''}
          <span class="rep-id">${esc(c.id)}</span>
          <span class="rep-name">${card ? esc(card.name) : esc(c.id)}${missHtml}</span>
          ${card ? `<span class="tokens-inline">${cardPrimaryTypes(card).map((t) => renderEnergyToken(t.key, 'sm')).join('')}</span>` : ''}
          <strong class="rep-qty">×${c.count}</strong>
        </li>
      `;
    }).join('');
    const warnUnknown = res.unknownEntities?.length
      ? `<div class="status-note is-warn">有 ${res.unknownEntities.length} 張卡牌編號尚未收錄於目前卡庫，已略過。</div>`
      : '';

    return `
      <div class="modal-stack qr-modal">
        <div class="status-note">已成功識別遊戲牌組（共 <b>${res.totalCards}</b> 張 · 能量 ${(res.energy || []).map((e) => renderEnergyToken(e, 'sm')).join(' ')}）</div>
        ${warnUnknown}
        <label class="field-label">
          <span>牌組名稱</span>
          <input id="qr-deck-name-input" type="text" maxlength="150" value="${esc(res.name || '掃碼匯入牌組')}" placeholder="輸入牌組名稱">
        </label>
        <div class="actions">
          <button class="btn btn-primary" type="button" data-action="qr-confirm-save">${icon('check', 16)}加入我的牌組</button>
          <button class="btn btn-outline" type="button" data-action="qr-confirm-battle">${icon('battle', 16)}加入並前往對戰測試</button>
          <button class="btn btn-outline" type="button" data-action="qr-reset">重新掃描</button>
        </div>
        <div class="detail-section">
          <strong>識別結果預覽（${res.totalCards}/20）</strong>
          <ul class="rep-list qr-preview-list">${rows}</ul>
        </div>
      </div>
    `;
  }

  return `
    <div class="modal-stack qr-modal">
      ${qs.error ? `<div class="status-note is-warn">${esc(qs.error)}</div>` : ''}
      ${qs.statusText ? `<div class="status-note">${esc(qs.statusText)}</div>` : ''}

      <div class="actions">
        ${qs.scanning
          ? `<button class="btn btn-danger" type="button" data-action="qr-stop-camera">關閉相機</button>`
          : `<button class="btn btn-primary" type="button" data-action="qr-start-camera">${icon('camera', 16)}開啟相機掃碼</button>`
        }
        <button class="btn btn-outline" type="button" data-action="qr-pick-image">${icon('upload', 16)}選擇遊戲截圖</button>
      </div>

      <div id="qr-camera-box" class="qr-camera-wrap" ${qs.scanning ? '' : 'hidden'}>
        <video id="qr-video" autoplay playsinline muted></video>
        <div class="qr-scan-frame" aria-hidden="true"></div>
      </div>

      <div class="qr-dropzone" id="qr-dropzone" data-action="qr-pick-image" role="button" tabindex="0">
        ${icon('qr', 28)}
        <strong>${qs.decoding ? '正在辨識卡組碼…' : '選擇截圖、拖曳或按 Ctrl+V 貼上'}</strong>
      </div>

      <div class="detail-section">
        <strong>卡組代碼</strong>
        <div class="qr-code-row">
          <input id="qr-raw-code-input" type="text" value="${esc(qs.rawText || '')}" placeholder="貼上卡組代碼…" autocomplete="off">
          <button class="btn btn-outline" type="button" data-action="qr-parse-text">解析代碼</button>
        </div>
      </div>
    </div>
  `;
}

export function buildQrExportModal(deck, qrRes) {
  return `
    <div class="modal-stack qr-export-box">
      <div class="qr-export-head">
        <strong>${esc(deck.name)}</strong>
        <span class="tokens-inline">${(deck.energy || []).map((e) => renderEnergyToken(e, 'sm')).join(' ')}</span>
      </div>
      <div class="qr-svg-frame">${qrRes.svg}</div>
      <div class="actions qr-export-actions">
        <button class="btn btn-primary" type="button" data-action="qr-download-png" data-id="${esc(deck.id)}">${icon('download', 16)}下載二維碼圖片</button>
        <button class="btn btn-outline" type="button" data-action="qr-copy-code">${icon('copy', 15)}複製卡組代碼</button>
      </div>
      <div class="detail-section">
        <span class="field-caption">遊戲卡組代碼</span>
        <input id="qr-export-code-val" class="qr-code-readonly" type="text" readonly value="${esc(qrRes.payload)}">
      </div>
    </div>
  `;
}

export { deckFingerprint };
