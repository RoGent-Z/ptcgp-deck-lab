import { encodeCardForFastSim } from './core.mjs';

export const ENERGY_KEYS = [
  'grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal', 'dragon', 'colorless'
];
export const ENERGY_ZH = ['草', '火', '水', '雷', '超', '鬥', '惡', '鋼', '龍', '無色'];

const AF_IGNORE_WEAKNESS = 1 << 0;
const AF_IGNORE_EFFECTS = 1 << 1;
const AF_NEED_SWITCHED_IN = 1 << 2;
const AF_DISCARD_HAND_1 = 1 << 3;
const AF_DISCARD_HAND_2 = 1 << 4;
const AF_REQUIRE_HP_OVER_60 = 1 << 5;
const AF_REQUIRE_LAKE_TRIO = 1 << 6;
const AF_COST_1_IF_DAMAGED = 1 << 7;
const AF_COST_1_IF_DECK_EMPTY = 1 << 8;
const AF_FLIP_2_BOTH_TAILS_FAIL = 1 << 9;
const AF_FLIP_3_ALL_TAILS_FAIL = 1 << 10;
const AF_FIRST_ATTACK_ONLY_EFF = 1 << 11;
const AF_ONLY_IF_KO_RECOIL = 1 << 12;
const AF_ONLY_IF_STADIUM_EFF = 1 << 13;
const AF_ONLY_IF_KO_LAST_TURN_EFF = 1 << 14;
const AF_ONLY_IF_EVOLVED_THIS_TURN_EFF = 1 << 15;

export const ST_POISON = 1 << 0;
export const ST_TOXIC20 = 1 << 1;
export const ST_BURN = 1 << 2;
export const ST_SLEEP = 1 << 3;
export const ST_PARALYZE = 1 << 4;
export const ST_CONFUSE = 1 << 5;
export const ST_TOXIC40 = 1 << 6;
export const ST_DEEP_SLEEP = 1 << 7;
export const ST_SPECIAL_MASK = 0xff;
const ST_CANT_RETREAT = 1 << 8;
const ST_CANT_ATK_SELF = 1 << 9;
const ST_CANT_ATK_OPP = 1 << 10;
const ST_CANT_USE_A1 = 1 << 11;
const ST_CANT_USE_A2 = 1 << 12;
const ST_OPP_MISS_FLIP = 1 << 13;
const ST_PERM_MISS_FLIP = 1 << 14;
const ST_INVULN = 1 << 15;
const ST_DISGUISE_USED = 1 << 16;
const ST_HAS_ATTACKED = 1 << 17;
const ST_SWITCHED_IN = 1 << 18;
const ST_NO_WEAKNESS = 1 << 19;
const ST_NO_ABILITY = 1 << 20;
const ST_ATTACH_SLEEP = 1 << 21;
const ST_NO_ENERGY_ATTACH = 1 << 22;
const ST_IMMUNE_BASIC = 1 << 23;
const ST_IMMUNE_LE40 = 1 << 24;
const ST_SURVIVE_10 = 1 << 25;
const ST_RETREAT_TRAP = 1 << 26;
const ST_DAMAGED_LAST = 1 << 27;

const ST_LEAVE_ACTIVE_CLEAR = ST_SPECIAL_MASK
  | ST_CANT_RETREAT | ST_CANT_ATK_SELF | ST_CANT_ATK_OPP
  | ST_CANT_USE_A1 | ST_CANT_USE_A2
  | ST_OPP_MISS_FLIP | ST_PERM_MISS_FLIP
  | ST_NO_WEAKNESS | ST_NO_ABILITY | ST_ATTACH_SLEEP | ST_NO_ENERGY_ATTACH
  | ST_IMMUNE_BASIC | ST_IMMUNE_LE40 | ST_RETREAT_TRAP;

const H_ARCEUS = 1861;
const H_ARCEUS_EX = 7482;
const H_LATIAS = 49426;
const H_REGIROCK = 28242;
const H_REGICE = 49745;
const H_REGISTEEL = 4900;
const H_UXIE = 56213;
const H_AZELF = 51274;
const H_TANDEMAUS = 30786;
const H_MAUSHOLD = 61523;
const H_WISHIWASHI = 39722;
const H_WISHIWASHI_EX = 30145;
const H_POOCHYENA = 39334;
const H_SWEET_HONEY = 64227;
const H_RABOOT = 29145;
const H_UNOWN = 30635;
const H_PIKACHU_EX = 10636;
const H_VOLBEAT = 46637;

export class Rng32 {
  constructor(seed = 1) {
    let s = (Number(seed) ^ 0x9e3779b9) >>> 0;
    s = (s ^ (s >>> 16)) >>> 0;
    s = Math.imul(s, 0x7feb352d) >>> 0;
    s = (s ^ (s >>> 15)) >>> 0;
    s = Math.imul(s, 0x846ca68b) >>> 0;
    s = (s ^ (s >>> 16)) >>> 0;
    this.state = (s | 1) >>> 0;
  }

  nextU32() {
    let x = this.state >>> 0;
    x ^= (x << 13) >>> 0;
    x ^= x >>> 17;
    x ^= (x << 5) >>> 0;
    this.state = x >>> 0;
    return Math.imul(x, 0x27d4eb2d) >>> 0;
  }

  flipCoin(ctx) {
    if (ctx && ctx.guaranteedHeads) {
      ctx.guaranteedHeads = false;
      return true;
    }
    return (this.nextU32() & 1) === 1;
  }
}

function estAtkPowerV3(dmg, op1, val1) {
  let d = dmg | 0;
  const b0 = val1 & 0xff;
  const b1 = (val1 >>> 8) & 0xff;
  const b2 = (val1 >>> 16) & 0xff;
  switch (op1) {
    case 3: d = b0 === 3 ? d + ((b1 / 2) | 0) : b0 === 4 ? 35 : ((d / 2) | 0); break;
    case 4:
      if (b2 & 32) d += (((b1 * 3) / 2) | 0);
      else if (b2 & 8) d = b1 * 2;
      else if (b2 & 6) d = (((b1 * 3) / 2) | 0);
      else d = b0 === 99 ? b1 : (((b1 * b0) / 2) | 0);
      break;
    case 5:
      if (b0 === 97) d += 45;
      else if (b0 === 98) d += (b1 / 4) | 0;
      else if (b0 === 99) d += b1;
      else if (b2 === 2 || b2 === 3) d += b1 * 2;
      else d += ((b1 * b0) / 2) | 0;
      break;
    case 6:
      if (b0 === 26) d = b1 * 3;
      else if (b0 === 31 || b0 === 32) d += 50;
      else if (b0 === 33) d = Math.max(20, d - 30);
      else if (b0 === 2 || b0 === 5) d += b1 * 4;
      else d += b1 * 2;
      break;
    case 7: d = b0 === 3 ? Math.max(20, d - ((b1 / 3) | 0)) : d + ((b1 / 2) | 0); break;
    case 8:
      if (b0 === 2 || b0 === 3 || b0 === 4) d = b1;
      else if (b0 === 6) d = b1 * 3;
      else if (b0 === 8) d = b1 * (b2 === 99 ? 3 : Math.max(1, b2));
      else if (b0 === 10) d = ((b1 * Math.max(1, b2)) / 2) | 0;
      else if (b0 === 11 || b0 === 14) d = b1 * 2;
      else if (b0 === 12) d = b2 === 1 ? 140 : b1;
      else d += (b1 / 2) | 0;
      break;
    case 19: if (b0 === 8) d += b1; break;
    case 20: d = b0 === 1 ? 150 : b0 === 6 ? 80 : 60; break;
    default: break;
  }
  return d;
}

function buildCompactCard(rawCard, bonus, cardById, deckEnergyMask, uid) {
  const enc = encodeCardForFastSim(rawCard, bonus, cardById);
  const v3 = Array.isArray(enc.v3Tpl) && enc.v3Tpl.length >= 23 ? enc.v3Tpl : null;
  const meta = v3 ? (v3[1] >>> 0) : (
    (enc.stage & 0xff)
    | (((enc.evoGroup || 0) & 0xffff) << 8)
    | ((enc.isSupporter ? 1 : 0) << 24)
    | ((enc.isItem ? 1 : 0) << 25)
    | ((enc.isFossil ? 1 : 0) << 26)
    | ((enc.trainerKind === 5 ? 1 : 0) << 27)
    | ((enc.trainerKind === 7 ? 1 : 0) << 28)
    | (((enc.prize || 1) >= 3 ? 1 : 0) << 29)
    | (((enc.prize || 1) >= 2 ? 1 : 0) << 30)
  );
  const tags = v3 ? (v3[2] >>> 0) : (255 << 24);
  const rp = v3 ? (v3[6] >>> 0) : (((enc.retreat ?? 1) & 0xff) | (((enc.prize || 1) & 0xff) << 8));
  const a1Cf = v3 ? (v3[7] >>> 0) : (enc.a1Cost ?? 255);
  const a1Ops = v3 ? (v3[9] >>> 0) : (enc.a1Op1 || enc.a1Op || 0);
  const a2Cf = v3 ? (v3[12] >>> 0) : (enc.a2Cost ?? 255);
  const a2Ops = v3 ? (v3[14] >>> 0) : (enc.a2Op1 || enc.a2Op || 0);
  const abPk = v3 ? (v3[17] >>> 0) : (enc.abOp || 0);
  const trnPk = v3 ? (v3[19] >>> 0) : ((enc.trainerKind || 0) | ((enc.trainerSub || 1) << 8));
  const effEtypes = v3 && v3.length >= 26 ? (v3[25] >>> 0) : ((enc.effEtypes ?? 0xffffff) >>> 0);

  const a1Cost = a1Cf & 0xff;
  const a1Op1 = a1Ops & 0xff;
  const a1Dmg = v3 ? (v3[8] | 0) : (enc.a1Dmg || 0);
  const a1Val1 = v3 ? (v3[10] | 0) : (enc.a1Val1 ?? enc.a1Val ?? 0);
  const a2Cost = a2Cf & 0xff;
  const a2Op1 = a2Ops & 0xff;
  const a2Dmg = v3 ? (v3[13] | 0) : (enc.a2Dmg || 0);
  const a2Val1 = v3 ? (v3[15] | 0) : (enc.a2Val1 ?? enc.a2Val ?? 0);

  const p1 = a1Cost !== 255 ? estAtkPowerV3(a1Dmg, a1Op1, a1Val1) : 0;
  const p2 = a2Cost !== 255 ? estAtkPowerV3(a2Dmg, a2Op1, a2Val1) : 0;
  const bestP = Math.max(p1, p2);

  return {
    uid,
    cardId: rawCard?.id || `card-${uid}`,
    name: rawCard?.name || rawCard?.nameEn || `卡牌 #${uid + 1}`,
    card: rawCard || null,
    isPokemon: v3 ? (v3[0] | 0) : (enc.isPokemon | 0),
    stage: meta & 0xff,
    evoGroup: (meta >>> 8) & 0xffff,
    metaHi: (meta >>> 24) & 0xff,
    tagBits: tags & 0xff,
    nameHash: (tags >>> 8) & 0xffff,
    typeCode: v3 ? (v3[3] & 0xff) : (enc.typeCode ?? 9),
    type2Code: (tags >>> 24) & 0xff,
    weakCode: v3 ? (v3[4] & 0xff) : (enc.weakCode ?? 255),
    hp: v3 ? (v3[5] | 0) : (enc.hp ?? 60),
    retreat: rp & 0xff,
    prize: Math.max(1, (rp >>> 8) & 0xff),
    evolvesFromHash: (rp >>> 16) & 0xffff,

    a1Cost,
    a1Flags: (a1Cf >>> 8) & 0xffff,
    a1Dmg,
    a1Op1,
    a1Op2: (a1Ops >>> 8) & 0xff,
    a1Aux: (a1Ops >>> 16) & 0xffff,
    a1Val1,
    a1Val2: v3 ? (v3[11] | 0) : (enc.a1Val2 || 0),
    a1Ecost: v3 && v3.length >= 26 ? (v3[23] >>> 0) : ((enc.a1Ecost || 0) >>> 0),
    a1EffEtype: (effEtypes >>> 8) & 0xff,

    a2Cost,
    a2Flags: (a2Cf >>> 8) & 0xffff,
    a2Dmg,
    a2Op1,
    a2Op2: (a2Ops >>> 8) & 0xff,
    a2Aux: (a2Ops >>> 16) & 0xffff,
    a2Val1,
    a2Val2: v3 ? (v3[16] | 0) : (enc.a2Val2 || 0),
    a2Ecost: v3 && v3.length >= 26 ? (v3[24] >>> 0) : ((enc.a2Ecost || 0) >>> 0),
    a2EffEtype: (effEtypes >>> 16) & 0xff,

    abOp: abPk & 0xff,
    abCond: (abPk >>> 8) & 0xff,
    abAux: (abPk >>> 16) & 0xffff,
    abVal: v3 ? (v3[18] | 0) : (enc.abVal || 0),
    abTrnEtype: effEtypes & 0xff,
    deckEmask: deckEnergyMask || 0x02,

    trnKind: trnPk & 0xff,
    trnSub: (trnPk >>> 8) & 0xff,
    trnCond: (trnPk >>> 16) & 0xffff,
    trnVal: v3 ? (v3[20] | 0) : (enc.effectVal || 0),
    trnH1: v3 ? (v3[21] | 0) : 0,
    trnH2: v3 ? (v3[22] | 0) : 0,

    powerQ: ((bestP * 1024) / 100) | 0,
    bonusQ: Math.round(Number(bonus || 0) * 1024)
  };
}

function isSupporter(c) { return (c.metaHi & 1) !== 0; }
function isItem(c) { return (c.metaHi & 2) !== 0; }
function isFossil(c) { return (c.metaHi & 4) !== 0; }
function isTool(c) { return (c.metaHi & 8) !== 0; }
function isStadium(c) { return (c.metaHi & 16) !== 0; }
function isMega(c) { return (c.metaHi & 32) !== 0; }
function isEx(c) { return (c.metaHi & 64) !== 0 || c.prize >= 2; }
function isUb(c) { return (c.metaHi & 128) !== 0; }
function isAncient(c) { return (c.tagBits & 1) !== 0; }
function isFuture(c) { return (c.tagBits & 2) !== 0; }
function isTeamRocket(c) { return (c.tagBits & 4) !== 0; }
function hasSweets(c) { return (c.tagBits & 8) !== 0; }
function hasPuppy(c) { return (c.tagBits & 16) !== 0; }
function hasPsychicTag(c) { return (c.tagBits & 32) !== 0; }
function hasDraco(c) { return (c.tagBits & 64) !== 0; }
function isEeveeEvo(c) { return (c.tagBits & 128) !== 0; }
function hasType(c, tc) { return c.typeCode === tc || c.type2Code === tc; }

function matchesTrnHashes(c, h1, h2) {
  const nh = c.nameHash;
  if (!nh) return false;
  const a = h1 & 0xffff;
  const b = (h1 >>> 16) & 0xffff;
  const cc = h2 & 0xffff;
  const d = (h2 >>> 16) & 0xffff;
  return (a !== 0 && nh === a) || (b !== 0 && nh === b) || (cc !== 0 && nh === cc) || (d !== 0 && nh === d);
}

function normEvoKey(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g, '');
}

const MISSING_PRE_EVO = {
  鱗甲龍: ['心鱗寶'],
  hakamoo: ['jangmoo'],
  杖尾鱗甲龍: ['鱗甲龍', '心鱗寶'],
  kommoo: ['hakamoo', 'jangmoo']
};

function evoGroupMatches(evc, bc) {
  if (!evc || !bc) return false;
  if (evc.evoGroup === 0 || bc.evoGroup === 0 || bc.evoGroup === evc.evoGroup) return true;
  const pre = normEvoKey(evc.card?.evolvesFrom);
  const bcEn = normEvoKey(bc.card?.nameEn);
  const bcZh = normEvoKey(bc.card?.name);
  if (pre) return pre === bcEn || pre === bcZh;
  const fallbacks = MISSING_PRE_EVO[normEvoKey(evc.card?.name)] || MISSING_PRE_EVO[normEvoKey(evc.card?.nameEn)];
  return Boolean(fallbacks && (fallbacks.includes(bcZh) || fallbacks.includes(bcEn)));
}

function makeEmptySlot() {
  return {
    occ: false, card: null, hp: 0, maxHp: 0,
    energy: 0, ePack: 0,
    tool: 0, tool2: 0, toolName1: '', toolName2: '',
    status: 0, shield: 0, shieldEx: 0, counter: 0,
    weaken: 0, costTax: 0, retreatTax: 0, nextAtkMod: 0, stackBoost: 0, turnPlaced: 0
  };
}

function hasTool(sl, t) { return sl.tool === t || sl.tool2 === t; }
function toolCount(sl) { return (sl.tool ? 1 : 0) + (sl.tool2 ? 1 : 0); }

function toolHpBonus(tool, c) {
  if (tool === 1) return 20;
  if (tool === 2) return hasType(c, 0) ? 30 : 0;
  if (tool === 3) return c.stage === 1 ? 30 : 0;
  if (tool === 4) return isAncient(c) ? 40 : 0;
  return 0;
}

function eCnt(ePack, t) {
  return t >= 0 && t < 8 ? ((ePack >>> (t * 4)) & 15) : 0;
}

function eSumTyped(ePack) {
  let s = 0;
  for (let t = 0; t < 8; t++) s += (ePack >>> (t * 4)) & 15;
  return s;
}

function eTypeMask(ePack) {
  let m = 0;
  for (let t = 0; t < 8; t++) {
    if (((ePack >>> (t * 4)) & 15) !== 0) m |= (1 << t);
  }
  return m >>> 0;
}

function eDistinctTypes(ePack) {
  let m = eTypeMask(ePack);
  let c = 0;
  while (m) { c += m & 1; m >>>= 1; }
  return c;
}

export function decodeSlotEnergyList(slot) {
  if (!slot?.occ || !slot.energy) return [];
  const out = [];
  let typed = 0;
  for (let t = 0; t < 8; t++) {
    const cnt = eCnt(slot.ePack, t);
    for (let k = 0; k < cnt; k++) { out.push(ENERGY_KEYS[t]); typed++; }
  }
  const cCount = Math.max(0, slot.energy - typed);
  for (let k = 0; k < cCount; k++) out.push('colorless');
  return out;
}

function slotAddE(sl, etype, n = 1) {
  if (n <= 0) return;
  sl.energy = Math.min(255, sl.energy + n);
  if (etype >= 0 && etype < 8) {
    const sh = etype * 4;
    const cur = (sl.ePack >>> sh) & 15;
    const nxt = Math.min(15, cur + n);
    sl.ePack = ((sl.ePack & ~(15 << sh)) | (nxt << sh)) >>> 0;
  }
}

function slotClearE(sl) {
  sl.energy = 0;
  sl.ePack = 0;
}

function slotRemTypedE(sl, etype, n = 1) {
  if (etype < 0 || etype >= 8 || n <= 0 || sl.energy === 0) return 0;
  const sh = etype * 4;
  const have = (sl.ePack >>> sh) & 15;
  const take = Math.min(have, n, sl.energy);
  if (take <= 0) return 0;
  sl.ePack = ((sl.ePack & ~(15 << sh)) | ((have - take) << sh)) >>> 0;
  sl.energy = Math.max(0, sl.energy - take);
  return take;
}

function slotRemAnyE(sl, n = 1, keepEcost = 0) {
  if (n <= 0 || sl.energy === 0) return 0;
  let rem = Math.min(n, sl.energy);
  let removed = 0;
  const cSurp = Math.max(0, sl.energy - eSumTyped(sl.ePack));
  if (cSurp > 0) {
    const tk = Math.min(rem, cSurp);
    sl.energy -= tk; rem -= tk; removed += tk;
  }
  for (let t = 0; t < 8 && rem > 0; t++) {
    const have = eCnt(sl.ePack, t);
    const keep = eCnt(keepEcost, t);
    if (have > keep) {
      const tk = slotRemTypedE(sl, t, Math.min(have - keep, rem));
      rem -= tk; removed += tk;
    }
  }
  for (let t = 0; t < 8 && rem > 0; t++) {
    const tk = slotRemTypedE(sl, t, rem);
    rem -= tk; removed += tk;
  }
  return removed;
}

function slotMoveAllE(src, dst) {
  const tot = src.energy;
  if (tot <= 0) return 0;
  let typed = 0;
  for (let t = 0; t < 8; t++) {
    const cnt = eCnt(src.ePack, t);
    if (cnt > 0) { slotAddE(dst, t, cnt); typed += cnt; }
  }
  const cCnt = Math.max(0, tot - typed);
  if (cCnt > 0) slotAddE(dst, 9, cCnt);
  slotClearE(src);
  return tot;
}

function cardMaxReqT(c, t) {
  const r1 = c.a1Cost !== 255 ? eCnt(c.a1Ecost, t) : 0;
  const r2 = c.a2Cost !== 255 ? eCnt(c.a2Ecost, t) : 0;
  return Math.max(r1, r2);
}

function slotMoveTypedE(src, dst, etype, maxN) {
  if (maxN <= 0 || src.energy === 0) return 0;
  if (etype < 8) {
    const mv = slotRemTypedE(src, etype, maxN);
    if (mv > 0) slotAddE(dst, etype, mv);
    return mv;
  }
  if (etype === 250) {
    let moved = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let t = 1; t <= 3 && moved < maxN; t++) {
        const want = cardMaxReqT(dst.card, t) > eCnt(dst.ePack, t);
        if (pass === 0 && !want) continue;
        const tk = slotRemTypedE(src, t, maxN - moved);
        if (tk > 0) { slotAddE(dst, t, tk); moved += tk; }
      }
    }
    return moved;
  }
  if (maxN >= 99) return slotMoveAllE(src, dst);
  let moved = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let t = 0; t < 8 && moved < maxN; t++) {
      const want = cardMaxReqT(dst.card, t) > eCnt(dst.ePack, t);
      if (pass === 0 && !want) continue;
      const tk = slotRemTypedE(src, t, maxN - moved);
      if (tk > 0) { slotAddE(dst, t, tk); moved += tk; }
    }
  }
  if (moved < maxN) {
    const cSurp = Math.max(0, src.energy - eSumTyped(src.ePack));
    const tk = Math.min(cSurp, maxN - moved);
    if (tk > 0) { src.energy -= tk; slotAddE(dst, 9, tk); moved += tk; }
  }
  return moved;
}

function basicAbBlocked(board) {
  for (let p = 0; p < 2; p++) {
    for (let s = 0; s < 4; s++) {
      const sl = board[p][s];
      if (sl.occ && !(sl.status & ST_NO_ABILITY) && sl.card.abOp === 17 && sl.card.abVal === 7) return true;
    }
  }
  return false;
}

function healingBlocked(board) {
  const blkBas = basicAbBlocked(board);
  for (let p = 0; p < 2; p++) {
    for (let s = 0; s < 4; s++) {
      const sl = board[p][s];
      if (sl.occ && !(sl.status & ST_NO_ABILITY) && sl.card.abOp === 17 && sl.card.abVal === 6 && !(blkBas && sl.card.stage === 0)) {
        return true;
      }
    }
  }
  return false;
}

function abActive(board, p, s, stadium, turn) {
  const sl = board[p][s];
  if (!sl.occ || sl.card.abOp === 0) return false;
  if (sl.status & ST_NO_ABILITY) return false;
  if (sl.card.stage === 0 && basicAbBlocked(board)) return false;
  switch (sl.card.abCond) {
    case 0: return true;
    case 1: return s === 0;
    case 2: return s > 0;
    case 3: return board[p].some((x) => x.occ && (x.card.nameHash === H_ARCEUS || x.card.nameHash === H_ARCEUS_EX));
    case 4: return board[p].some((x, k) => k !== s && x.occ && x.card.nameHash === sl.card.nameHash);
    case 5: return board[p].some((x) => x.occ && x.card.nameHash === H_LATIAS);
    case 6: return sl.tool !== 0 || sl.tool2 !== 0;
    case 7: return sl.hp >= sl.maxHp;
    case 8: return sl.hp <= 50;
    case 9: return stadium !== 0;
    case 10: return turn <= 2;
    case 11: return board[p].some((x, k) => k !== s && x.occ && x.card.nameHash === H_UNOWN);
    case 12: return sl.energy > 0;
    default: return true;
  }
}

function countBench(side) {
  let n = 0;
  for (let s = 1; s < 4; s++) if (side[s].occ) n++;
  return n;
}

function hasSerperior(board, p, stadium, turn) {
  for (let k = 0; k < 4; k++) {
    if (abActive(board, p, k, stadium, turn) && board[p][k].card.abOp === 15 && board[p][k].card.abVal === 8) return true;
  }
  return false;
}

function effTypedEnergy(board, p, s, etype, stadium, turn) {
  const cnt = eCnt(board[p][s].ePack, etype);
  if (etype === 0 && hasType(board[p][s].card, 0) && hasSerperior(board, p, stadium, turn)) return cnt * 2;
  return cnt;
}

function effEnergy(board, p, s, stadium, turn) {
  const e = board[p][s].energy;
  if (hasType(board[p][s].card, 0) && hasSerperior(board, p, stadium, turn)) {
    return e + eCnt(board[p][s].ePack, 0);
  }
  return e;
}

export function effRetreatCost(session, p) {
  const { board, stadium, turn, retreatDiscount } = session;
  const act = board[p][0];
  if (!act.occ) return 99;
  const foe = 1 - p;
  if (act.card.stage === 2 && hasTool(act, 9)) return 0;
  if (abActive(board, p, 0, stadium, turn) && act.card.abOp === 15 && (act.card.abVal & 0xff) === 7 && ((act.card.abVal >>> 8) & 0xff) === 0) {
    return 0;
  }
  for (let k = 0; k < 4; k++) {
    if (abActive(board, p, k, stadium, turn) && board[p][k].card.abOp === 15 && (board[p][k].card.abVal & 0xff) === 7) {
      const sub = (board[p][k].card.abVal >>> 8) & 0xff;
      if (sub === 2) return 0;
      if (sub === 5 && act.card.nameHash === board[p][k].card.abAux) return 0;
    }
  }
  let r = act.card.retreat + act.retreatTax;
  for (let k = 0; k < 4; k++) {
    if (abActive(board, foe, k, stadium, turn) && board[foe][k].card.abOp === 15 && board[foe][k].card.abVal === 6) r += 1;
  }
  for (let k = 1; k < 4; k++) {
    if (abActive(board, p, k, stadium, turn) && board[p][k].card.abOp === 15 && (board[p][k].card.abVal & 0xff) === 7) {
      const sub = (board[p][k].card.abVal >>> 8) & 0xff;
      if (sub === 1 && act.card.stage === 0) r -= 1;
      else if (sub === 3 && hasType(act.card, 6)) r -= 1;
    }
  }
  if (abActive(board, p, 0, stadium, turn) && act.card.abOp === 15 && (act.card.abVal & 0xff) === 7 && ((act.card.abVal >>> 8) & 0xff) === 4) {
    r -= 2;
  }
  if (act.card.stage === 0 && hasTool(act, 7)) r -= 1;
  if (hasType(act.card, 2) && hasTool(act, 8)) r -= 1;
  if (stadium === 4 && hasType(act.card, 4)) r -= 2;
  r -= (retreatDiscount[p] || 0);
  return Math.max(0, r);
}

function bestBenchPromote(side) {
  let best = -1;
  let bestSc = -99999;
  for (let s = 1; s < 4; s++) {
    if (side[s].occ) {
      const sc = side[s].hp + side[s].energy * 35 + (side[s].card.powerQ >> 4);
      if (sc > bestSc) { bestSc = sc; best = s; }
    }
  }
  return best;
}

function pickDeckEtype(emask, rng) {
  const m = emask || 2;
  const avail = [];
  for (let t = 0; t < 8; t++) if (m & (1 << t)) avail.push(t);
  if (!avail.length) return 1;
  if (avail.length === 1) return avail[0];
  return avail[rng.nextU32() % avail.length];
}

function pickNeededEtype(sl, emask) {
  const m = emask || 2;
  for (let t = 0; t < 8; t++) {
    if ((m & (1 << t)) && cardMaxReqT(sl.card, t) > eCnt(sl.ePack, t)) return t;
  }
  for (let t = 0; t < 8; t++) {
    if (cardMaxReqT(sl.card, t) > eCnt(sl.ePack, t)) return t;
  }
  for (let t = 0; t < 8; t++) if (m & (1 << t)) return t;
  return 1;
}

function hasStatusImmunity(board, p, s, stadium, turn) {
  const sl = board[p][s];
  if (!sl.occ) return true;
  if (hasTool(sl, 12) && hasType(sl.card, 7)) return true;
  if (hasTool(sl, 15)) return true;
  if (abActive(board, p, s, stadium, turn)) {
    if (sl.card.abOp === 17 && sl.card.abVal === 1) return true;
    if (sl.card.abOp === 11 && ((sl.card.abVal >>> 8) & 0xff) === 7) return true;
  }
  if (sl.energy > 0) {
    for (let k = 0; k < 4; k++) {
      if (abActive(board, p, k, stadium, turn) && board[p][k].card.abOp === 17 && board[p][k].card.abVal === 2) {
        const et = board[p][k].card.abTrnEtype;
        if (et >= 8 || eCnt(sl.ePack, et) > 0) return true;
      }
    }
  }
  return false;
}

function applyStatus(board, p, s, mask, stadium, turn, byAttack) {
  const sl = board[p][s];
  if (!sl.occ) return 0;
  if (hasStatusImmunity(board, p, s, stadium, turn)) return 0;
  if (byAttack && (sl.status & ST_INVULN)) return 0;
  if (mask & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE)) {
    sl.status &= ~(ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE);
  }
  if (mask & ST_TOXIC40) sl.status &= ~(ST_POISON | ST_TOXIC20);
  else if ((mask & ST_TOXIC20) && !(sl.status & ST_TOXIC40)) sl.status &= ~ST_POISON;
  else if ((mask & ST_POISON) && (sl.status & (ST_TOXIC20 | ST_TOXIC40))) return 1;
  sl.status |= mask;
  if (mask & ST_PARALYZE) return 4;
  if (mask & (ST_SLEEP | ST_DEEP_SLEEP)) return 3;
  if (mask & ST_CONFUSE) return 5;
  if (mask & ST_BURN) return 2;
  if (mask & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) return 1;
  return 0;
}

function benchDmgBlocked(board, p, s, byAttack, stadium, turn) {
  if (s === 0) return false;
  if (hasTool(board[p][s], 14)) return true;
  if (byAttack && abActive(board, p, s, stadium, turn) && board[p][s].card.abOp === 11 && ((board[p][s].card.abVal >>> 8) & 0xff) === 6) {
    return true;
  }
  return false;
}

function calcPassiveDmgMods(session, cur, foe, atkFlags, rawD) {
  const { board, dmgBoost, dmgBoostEx, namedBoost, namedBoostH1, namedBoostH2, eeveeBoost, nextTeamBoost, points, stadium, teamShield, teamShieldType, turn } = session;
  const atkSlot = board[cur][0];
  const defSlot = board[foe][0];
  const atkC = atkSlot.card;
  const defC = defSlot.occ ? defSlot.card : null;
  const ignWeak = (atkFlags & AF_IGNORE_WEAKNESS) !== 0 || (defSlot.occ && (defSlot.status & ST_NO_WEAKNESS) !== 0);
  const ignEff = (atkFlags & AF_IGNORE_EFFECTS) !== 0;

  let add = dmgBoost + (nextTeamBoost[cur] || 0) + atkSlot.nextAtkMod + atkSlot.stackBoost;
  if (defC && isEx(defC)) add += dmgBoostEx;
  if (namedBoost > 0 && matchesTrnHashes(atkC, namedBoostH1, namedBoostH2)) add += namedBoost;
  if (eeveeBoost > 0 && isEeveeEvo(atkC)) add += eeveeBoost;
  if (hasTool(atkSlot, 16) && isFuture(atkC)) add += 20;
  if (hasTool(atkSlot, 17) && atkC.nameHash === H_PIKACHU_EX) add += 30;
  if (hasTool(atkSlot, 18) && isUb(atkC)) add += points[cur] * 10;

  for (let k = 0; k < 4; k++) {
    if (!abActive(board, cur, k, stadium, turn)) continue;
    const ac = board[cur][k].card;
    if (ac.abOp === 12) {
      const amt = ac.abVal & 0xff;
      const mode = (ac.abVal >>> 8) & 0xff;
      const tf = (ac.abVal >>> 16) & 0xff;
      if (mode === 0) {
        if (ac.abCond === 13) { if (atkC.evolvesFromHash === ac.abAux) add += amt; }
        else if (tf === 255 || hasType(atkC, tf)) add += amt;
      } else if (mode === 1 && k === 0) add += amt;
      else if (mode === 3 && (hasType(atkC, 4) || hasType(atkC, 7))) add += amt;
    } else if (k === 0 && ac.abOp === 11 && ((ac.abVal >>> 8) & 0xff) === 8) {
      add += 20;
    }
  }
  if (stadium === 2 && atkC.stage === 1) add += 10;
  if (stadium === 5 && hasType(atkC, 5) && defC && isEx(defC)) add += 20;

  const isWeak = !ignWeak && defC && defC.weakCode !== 255 && hasType(atkC, defC.weakCode);
  const weakB = isWeak ? (stadium === 6 && !isMega(atkC) ? Math.max(0, rawD + add) : 20) : 0;
  add += weakB;

  let red = atkSlot.weaken;
  if (defSlot.occ && !ignEff) {
    red += defSlot.shield;
    if (isEx(atkC)) red += defSlot.shieldEx;
    if (teamShield[foe] > 0) {
      const tt = teamShieldType[foe];
      if (tt === 255 || (tt === 254 && isUb(defC)) || hasType(defC, tt)) red += teamShield[foe];
    }
    if (hasTool(defSlot, 10) && defC.stage === 0) red += 20;
    if (hasTool(defSlot, 11) && defC.retreat >= 3) red += 20;
    if (hasTool(defSlot, 12) && hasType(defC, 7)) red += 10;
    if (hasTool(defSlot, 13) && hasType(defC, 7)) red += 50;

    let metalApplied = false;
    for (let k = 0; k < 4; k++) {
      if (!abActive(board, foe, k, stadium, turn)) continue;
      const dc = board[foe][k].card;
      if (dc.abOp === 11) {
        const amt = dc.abVal & 0xff;
        const mode = (dc.abVal >>> 8) & 0xff;
        const tf = (dc.abVal >>> 16) & 0xff;
        if (mode === 0 || mode === 8) { if (k === 0) red += amt; }
        else if (mode === 1) {
          if (tf === 7) { if (hasType(defC, 7) && !metalApplied) { red += amt; metalApplied = true; } }
          else if (tf === 255 || hasType(defC, tf)) red += amt;
        } else if (mode === 2 && k === 0) red += amt;
        else if (mode === 3 && k === 0 && (hasType(atkC, 1) || hasType(atkC, 2))) red += amt;
        else if (mode === 4 && k === 0 && hasType(atkC, 5)) red += amt;
      }
    }
  }
  return { modNet: add - red, weakB };
}

function canPayAttack(session, cur, foe, atkIdx) {
  const { board, barryDisc, barryH1, barryH2, libs, hands, stadium, turn } = session;
  const act = board[cur][0];
  if (!act.occ) return false;
  const c = act.card;
  const baseCost = atkIdx === 0 ? c.a1Cost : c.a2Cost;
  const baseEcost = atkIdx === 0 ? c.a1Ecost : c.a2Ecost;
  const atkFlags = atkIdx === 0 ? c.a1Flags : c.a2Flags;
  if (baseCost === 255) return false;

  if (abActive(board, cur, 0, stadium, turn) && c.abOp === 15 && c.abVal === 11) {
    let r1 = false, r2 = false, r3 = false;
    for (let s = 1; s < 4; s++) {
      if (!board[cur][s].occ) continue;
      const nh = board[cur][s].card.nameHash;
      if (nh === H_REGIROCK) r1 = true;
      else if (nh === H_REGICE) r2 = true;
      else if (nh === H_REGISTEEL) r3 = true;
    }
    if (!(r1 && r2 && r3)) return false;
  }
  if ((atkFlags & AF_NEED_SWITCHED_IN) && !(act.status & ST_SWITCHED_IN)) return false;
  if ((atkFlags & AF_DISCARD_HAND_1) && hands[cur].length < 1) return false;
  if ((atkFlags & AF_DISCARD_HAND_2) && hands[cur].length < 2) return false;
  if ((atkFlags & AF_REQUIRE_HP_OVER_60) && act.hp <= 60) return false;
  if (atkFlags & AF_REQUIRE_LAKE_TRIO) {
    let u = false, a = false;
    for (let s = 1; s < 4; s++) {
      if (!board[cur][s].occ) continue;
      if (board[cur][s].card.nameHash === H_UXIE) u = true;
      if (board[cur][s].card.nameHash === H_AZELF) a = true;
    }
    if (!(u && a)) return false;
  }

  let needTotal = baseCost;
  let reqEcost = baseEcost;
  if ((atkFlags & AF_COST_1_IF_DAMAGED) && act.hp < act.maxHp) { needTotal = 1; reqEcost = 1 << (3 * 4); }
  if ((atkFlags & AF_COST_1_IF_DECK_EMPTY) && libs[cur].length === 0) { needTotal = 1; reqEcost = 1 << (2 * 4); }

  let coloredSum = eSumTyped(reqEcost);
  let cNeed = Math.max(0, needTotal - coloredSum);

  for (let k = 0; k < 4; k++) {
    if (abActive(board, cur, k, stadium, turn) && board[cur][k].card.abOp === 15 && (board[cur][k].card.abVal & 0xff) === 4) {
      const sub = (board[cur][k].card.abVal >>> 8) & 0xff;
      if (sub === 1 && isFuture(c)) cNeed = Math.max(0, cNeed - 1);
      else if (sub === 0 && k === 0) {
        const redT = board[cur][k].card.abTrnEtype;
        if (redT < 8) {
          const curR = eCnt(reqEcost, redT);
          if (curR > 0) {
            const sh = redT * 4;
            reqEcost = ((reqEcost & ~(15 << sh)) | ((curR - 1) << sh)) >>> 0;
            coloredSum -= 1;
          }
        } else cNeed = Math.max(0, cNeed - 1);
      }
    }
  }
  const myBarry = barryDisc > 0 && matchesTrnHashes(c, barryH1, barryH2) ? barryDisc : 0;
  cNeed = Math.max(0, cNeed - myBarry) + act.costTax;
  if (board[foe][0].occ && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 15 && board[foe][0].card.abVal === 5) {
    cNeed += 1;
  }

  for (let t = 0; t < 8; t++) {
    const reqT = eCnt(reqEcost, t);
    if (reqT > 0 && effTypedEnergy(board, cur, 0, t, stadium, turn) < reqT) return false;
  }
  return effEnergy(board, cur, 0, stadium, turn) >= coloredSum + cNeed;
}

function evalCondOp7(session, condId, extra, aux, cur, foe, cost, ecost, effEtype) {
  const { board, hands, supporterUsed, koLastTurn, points, sweetsUsedLast, discQuickGrow, discVolbeat, stadium, turn } = session;
  const act = board[cur][0];
  const foeS = board[foe][0];
  switch (condId) {
    case 0: {
      if (effEnergy(board, cur, 0, stadium, turn) < cost + extra) return false;
      if (effEtype < 8) {
        return effTypedEnergy(board, cur, 0, effEtype, stadium, turn) >= eCnt(ecost, effEtype) + extra;
      }
      return true;
    }
    case 1: return foeS.occ && foeS.hp < foeS.maxHp;
    case 2: case 3: return act.hp < act.maxHp;
    case 4: return act.hp >= act.maxHp;
    case 5: return act.hp <= extra;
    case 6: return board[cur].some((x, s) => s > 0 && x.occ && x.hp < x.maxHp);
    case 7: return foeS.occ && (foeS.status & ST_SPECIAL_MASK) !== 0;
    case 8: return foeS.occ && (foeS.status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) !== 0;
    case 9: return foeS.occ && (foeS.status & ST_BURN) !== 0;
    case 10: return foeS.occ && (foeS.status & (ST_SLEEP | ST_DEEP_SLEEP)) !== 0;
    case 11: return foeS.occ && (foeS.status & ST_CONFUSE) !== 0;
    case 12: return foeS.occ && isEx(foeS.card);
    case 13: return foeS.occ && foeS.card.stage === 0;
    case 14: return foeS.occ && foeS.card.stage > 0;
    case 15: return foeS.occ && foeS.card.abOp !== 0;
    case 16: return foeS.occ && toolCount(foeS) > 0;
    case 17: return toolCount(act) > 0;
    case 18: return koLastTurn[cur] !== 0;
    case 19: return supporterUsed;
    case 20: return foeS.occ && foeS.hp > act.hp;
    case 21: return foeS.occ && foeS.hp < act.hp;
    case 22: return (act.status & ST_SWITCHED_IN) !== 0;
    case 23: return act.card.stage > 0 && act.turnPlaced === turn;
    case 24: return (act.status & ST_HAS_ATTACKED) === 0;
    case 25: return stadium !== 0;
    case 26: return act.energy + (foeS.occ ? foeS.energy : 0) >= extra;
    case 27: {
      let tot = 0;
      for (let s = 0; s < 4; s++) {
        if (!board[cur][s].occ) continue;
        tot += effEtype < 8 ? effTypedEnergy(board, cur, s, effEtype, stadium, turn) : effEnergy(board, cur, s, stadium, turn);
      }
      return tot >= extra;
    }
    case 28: return foeS.occ && act.energy > foeS.energy;
    case 29: return foeS.occ && act.energy === foeS.energy;
    case 30: return foeS.occ && (eTypeMask(act.ePack) & eTypeMask(foeS.ePack)) !== 0;
    case 31: {
      if (extra === 0) return [1, 3, 5].includes(hands[cur].length);
      if (extra === 1) return [2, 4, 6].includes(hands[cur].length);
      if (extra === 2) return [2, 4, 6].includes(hands[foe].length);
      return hands[cur].length === hands[foe].length;
    }
    case 32: {
      const t1 = extra & 0xf, t2 = (extra >>> 4) & 0xf;
      if (t2 === 14) return board[foe].some((x) => x.occ && hasType(x.card, t1));
      return foeS.occ && (hasType(foeS.card, t1) || (t2 < 10 && hasType(foeS.card, t2)));
    }
    case 33:
      if (extra === 0) return board[cur].some((x, s) => s > 0 && x.occ && x.card.nameHash === aux);
      if (extra === 1) return board[cur].some((x, s) => s > 0 && x.occ && x.card.stage === 2);
      if (extra === 2) return foeS.occ && foeS.card.nameHash === aux;
      if (extra === 3) return foeS.occ && isTeamRocket(foeS.card);
      if (extra === 4) return countBench(board[cur]) < countBench(board[foe]);
      return false;
    case 34: return sweetsUsedLast[cur] !== 0;
    case 35: return extra === 0 ? points[cur] === 0 : points[foe] === 1;
    case 36: return board[cur].some((x, s) => s > 0 && x.occ && x.card.stage === 0 && hasType(x.card, 0));
    case 37: return (act.status & ST_DAMAGED_LAST) !== 0;
    case 38: return false;
    case 39: return extra === 1 ? discVolbeat[cur] !== 0 : discQuickGrow[cur] !== 0;
    case 40:
      if (extra >= 10) return eCnt(act.ePack, extra - 10) > 0;
      {
        let m = 0;
        for (let s = 0; s < 4; s++) if (board[cur][s].occ) m |= eTypeMask(board[cur][s].ePack);
        let cnt = 0;
        while (m) { cnt += m & 1; m >>>= 1; }
        return cnt >= extra;
      }
    default: return false;
  }
}

function evalCountOp6(session, sub, extra, aux, effEtype, cur, foe) {
  const { board, hands, libs, points, ptsLastTurn, koCount, sweetsTotal, discPoke, discPokeP, discItem, discSupp, stadium, turn } = session;
  switch (sub) {
    case 0: return countBench(board[cur]);
    case 1: return countBench(board[foe]);
    case 2: return countBench(board[cur]) + countBench(board[foe]);
    case 3: return board[cur].filter((x, s) => s > 0 && x.occ && hasType(x.card, extra)).length;
    case 4: return board[cur].filter((x, s) => s > 0 && x.occ && x.card.stage > 0).length;
    case 5: return effEtype < 8 ? effTypedEnergy(board, cur, 0, effEtype, stadium, turn) : effEnergy(board, cur, 0, stadium, turn);
    case 6: {
      let n = 0;
      for (let s = 0; s < 4; s++) {
        if (!board[cur][s].occ) continue;
        n += extra < 8 ? effTypedEnergy(board, cur, s, extra, stadium, turn) : effEnergy(board, cur, s, stadium, turn);
      }
      return n;
    }
    case 7: return board[foe][0].occ ? board[foe][0].energy : 0;
    case 8: return board[foe].reduce((a, x) => a + (x.occ ? x.energy : 0), 0);
    case 9: return board[foe][0].occ ? board[foe][0].card.retreat : 0;
    case 10: return points[cur];
    case 11: return points[foe];
    case 12: return koCount[cur];
    case 13: return ptsLastTurn[foe];
    case 14: return board[cur].reduce((a, x) => a + (x.occ ? toolCount(x) : 0), 0);
    case 15: return hands[cur].length;
    case 16: return extra === 4 ? discPokeP[cur] : discPoke[cur];
    case 17: return discItem[cur];
    case 18: return discSupp[cur];
    case 19: return libs[foe].filter((x) => x.isPokemon === 0).length;
    case 20: return board[foe].filter((x) => x.occ && x.card.abOp !== 0).length;
    case 21: {
      if (!board[foe][0].occ) return 0;
      const st = board[foe][0].status;
      return ((st & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) ? 1 : 0) + ((st & ST_BURN) ? 1 : 0) + ((st & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE)) ? 1 : 0);
    }
    case 22: return sweetsTotal[cur];
    case 23: return board[cur].filter((x) => x.occ && hasPuppy(x.card)).length + hands[cur].filter((x) => hasPuppy(x)).length;
    case 24: return board[cur].filter((x, s) => s > 0 && x.occ && (extra === 1 ? (x.card.nameHash === H_WISHIWASHI || x.card.nameHash === H_WISHIWASHI_EX) : x.card.nameHash === aux)).length;
    case 25: return eDistinctTypes(board[cur][0].ePack);
    case 26: return eCnt(board[cur][0].ePack, 1) + eCnt(board[cur][0].ePack, 3);
    case 27: return Math.min(2, hands[cur].filter((x) => isTool(x)).length);
    case 28: return board[cur].filter((x, s) => s > 0 && x.occ && hasType(x.card, 2)).length;
    case 29: return hands[cur].filter((x) => x.nameHash === H_SWEET_HONEY).length;
    case 30: {
      const topN = Math.min(extra & 0xf, libs[cur].length);
      const filt = (extra >>> 4) & 0xf;
      let n = 0;
      for (let k = 0; k < topN; k++) {
        const c = libs[cur][libs[cur].length - 1 - k];
        if (filt === 1 ? (c.isPokemon === 1 && isTeamRocket(c)) : (c.isPokemon === 1 && c.retreat >= 3)) n++;
      }
      return n;
    }
    case 31: return Math.max(0, board[cur][0].maxHp - board[cur][0].hp);
    case 32: return Math.max(0, board[cur][0].hp);
    case 33: return -Math.max(0, board[cur][0].maxHp - board[cur][0].hp);
    default: return 0;
  }
}

function evalLiveAttackDmgV3(session, cur, foe, cost, ecost, effEtype, baseDmg, op1, val1, aux) {
  const { board, stadium, turn } = session;
  const b0 = val1 & 0xff, b1 = (val1 >>> 8) & 0xff, b2 = (val1 >>> 16) & 0xff;
  const scaleE = effEtype < 8 ? effTypedEnergy(board, cur, 0, effEtype, stadium, turn) : effEnergy(board, cur, 0, stadium, turn);
  switch (op1) {
    case 3: return { rawD: b0 === 3 ? baseDmg + ((b1 / 2) | 0) : b0 === 4 ? 35 : ((baseDmg / 2) | 0), isSpecial: false };
    case 4: {
      if (b2 & 32) return { rawD: baseDmg + (((b1 * Math.min(3, scaleE)) / 2) | 0), isSpecial: false };
      if (b2 & 8) return { rawD: ((scaleE * b1) / 2) | 0, isSpecial: false };
      if (b2 & 2) return { rawD: (((1 + countBench(board[cur])) * b1) / 2) | 0, isSpecial: false };
      if (b2 & 4) {
        const n = board[cur].filter((x) => x.occ && (x.card.nameHash === H_TANDEMAUS || x.card.nameHash === H_MAUSHOLD)).length;
        return { rawD: ((n * b1) / 2) | 0, isSpecial: false };
      }
      let n = b0 === 99 ? 2 : b0;
      if ((b2 & 1) && hasTool(board[cur][0], 24)) n = 4;
      if (b2 & 16) for (let s = 0; s < 4; s++) if (board[cur][s].occ && board[cur][s].card.nameHash === H_RABOOT) n += 3;
      return { rawD: ((b1 * n) / 2) | 0, isSpecial: false };
    }
    case 5:
      if (b0 === 97) return { rawD: baseDmg + 45, isSpecial: false };
      if (b0 === 98) return { rawD: baseDmg + ((b1 / 4) | 0), isSpecial: false };
      if (b0 === 99) return { rawD: baseDmg + b1, isSpecial: false };
      if (b2 === 2) return { rawD: baseDmg + (((scaleE * b1) / 2) | 0), isSpecial: false };
      if (b2 === 3) return { rawD: baseDmg, isSpecial: false };
      return { rawD: baseDmg + (((b1 * b0) / 2) | 0), isSpecial: false };
    case 6: {
      const cnt = evalCountOp6(session, b0, b2, aux, effEtype, cur, foe);
      return { rawD: b0 === 33 ? Math.max(0, baseDmg + cnt) : baseDmg + cnt * b1, isSpecial: false };
    }
    case 7: {
      const ok = evalCondOp7(session, b0, b2, aux, cur, foe, cost, ecost, effEtype);
      return { rawD: b0 === 3 ? (ok ? Math.max(0, baseDmg - b1) : baseDmg) : (baseDmg + (ok ? b1 : 0)), isSpecial: false };
    }
    case 8:
      if ([2, 3, 4, 6, 8, 10, 11, 12, 14].includes(b0)) {
        let est = b1;
        if (b0 === 8) est = b1 * (b2 === 99 ? scaleE : Math.max(1, b2));
        else if (b0 === 11) est = Math.max(0, ...board[foe].map((x) => x.occ ? x.energy : 0)) * b1;
        else if (b0 === 12) est = b2 === 1 ? 140 : b1;
        else if (b0 === 14) est = b1 * 2;
        return { rawD: est, isSpecial: true };
      }
      return { rawD: baseDmg, isSpecial: false };
    case 19: return { rawD: b0 === 8 ? baseDmg + b1 : baseDmg, isSpecial: b0 !== 8 && baseDmg === 0 };
    case 20: {
      const fhp = board[foe][0].occ ? board[foe][0].hp : 100;
      if (b0 === 1) return { rawD: fhp, isSpecial: true };
      if (b0 >= 2 && b0 <= 5) return { rawD: (fhp / 2) | 0, isSpecial: true };
      return { rawD: 70, isSpecial: true };
    }
    default: return { rawD: baseDmg, isSpecial: baseDmg === 0 && op1 !== 0 };
  }
}

function recordDiscardCard(session, c, p) {
  session.discards[p].push(c);
  if (c.isPokemon === 1 && !isFossil(c)) {
    session.discPoke[p]++;
    if (hasType(c, 4)) session.discPokeP[p]++;
    if (c.stage === 0) {
      session.discBasicAny[p]++;
      if (hasType(c, 2)) session.discBasicW[p]++;
    }
    if (c.nameHash === H_VOLBEAT) session.discVolbeat[p] = 1;
  } else if (c.isPokemon === 0) {
    if (isItem(c)) {
      session.discItem[p]++;
      if (c.trnKind === 6 && c.trnSub === 2 && c.trnVal === 0) session.discQuickGrow[p] = 1;
    } else if (isSupporter(c)) session.discSupp[p]++;
    else if (isTool(c)) session.discTool[p]++;
  }
}

function pushLog(session, actor, text, kind = 'info') {
  session.logs.push({
    id: ++session.logSeq,
    turn: session.turn,
    actor,
    kind,
    text
  });
}

function drawOne(session, p, silent = false) {
  if (session.libs[p].length > 0 && session.hands[p].length < 12) {
    const c = session.libs[p].pop();
    session.hands[p].push(c);
    if (!silent) {
      pushLog(session, p, p === 0 ? `你抽了「${c.name}」` : 'AI 從牌庫抽了 1 張牌', 'draw');
    }
    return c;
  }
  return null;
}

function shuffleArr(arr, rng) {
  for (let i = arr.length - 1; i >= 1; i--) {
    const j = rng.nextU32() % (i + 1);
    const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
  }
}

function shuffleHandIntoDeck(session, p) {
  while (session.hands[p].length > 0 && session.libs[p].length < 20) {
    session.libs[p].push(session.hands[p].pop());
  }
  shuffleArr(session.libs[p], session.rng);
}

function searchDeckToHand(session, p, mode, h1 = 0, h2 = 0) {
  if (session.hands[p].length >= 12 || session.libs[p].length === 0) return null;
  const matches = [];
  for (let i = 0; i < session.libs[p].length; i++) {
    const c = session.libs[p][i];
    let ok = false;
    switch (mode) {
      case 0: ok = c.isPokemon === 1 && c.stage === 0 && !isFossil(c); break;
      case 1: ok = c.isPokemon === 1 && !isFossil(c); break;
      case 2: ok = c.isPokemon === 1 && c.stage === 0 && !isFossil(c) && c.hp <= 50; break;
      case 3: ok = c.isPokemon === 1 && c.stage === 2; break;
      case 4: ok = c.isPokemon === 1 && isMega(c); break;
      case 5: ok = c.isPokemon === 0 && isItem(c); break;
      case 6: ok = c.isPokemon === 0 && isTool(c); break;
      case 7: ok = c.isPokemon === 0 && isStadium(c); break;
      case 8: ok = c.isPokemon === 0 && isSupporter(c); break;
      case 9: ok = c.isPokemon === 1 && c.stage === 0 && !isFossil(c) && hasType(c, 0); break;
      case 10: ok = matchesTrnHashes(c, h1, h2); break;
      case 11: ok = c.isPokemon === 1 && isTeamRocket(c); break;
      case 12: ok = c.isPokemon === 1 && !isFossil(c) && hasType(c, 4); break;
      default: break;
    }
    if (ok) matches.push(i);
  }
  if (!matches.length) return null;
  const pickIdx = matches[session.rng.nextU32() % matches.length];
  const [found] = session.libs[p].splice(pickIdx, 1);
  session.hands[p].push(found);
  return found;
}

function swapActiveWithBench(board, side, benchSlot) {
  board[side][0].status &= ~ST_LEAVE_ACTIVE_CLEAR;
  board[side][0].weaken = 0;
  board[side][0].costTax = 0;
  board[side][0].retreatTax = 0;
  board[side][0].nextAtkMod = 0;
  board[side][0].stackBoost = 0;
  const tmp = board[side][0];
  board[side][0] = board[side][benchSlot];
  board[side][benchSlot] = tmp;
  board[side][0].status = (board[side][0].status | ST_SWITCHED_IN) & ~ST_HAS_ATTACKED;
}

function handleActiveKo(session, victim, winner, byAttack, extraPt = 0) {
  const { board, stadium, turn, points, ptsLastTurn, koCount, koLastTurn, libs, hands, energyDiscarded, rng } = session;
  const vSlot = board[victim][0];
  if (!vSlot.occ || vSlot.hp > 0) return { ko: false, recoil: 0, cursolaKo: false };
  const vCard = vSlot.card;

  if (byAttack) {
    if (vSlot.status & ST_SURVIVE_10) {
      vSlot.hp = 10; vSlot.status &= ~ST_SURVIVE_10;
      pushLog(session, victim, `「${vCard.name}」以 10 HP 撐住了致命一擊！`, 'effect');
      return { ko: false, recoil: 0, cursolaKo: false };
    }
    if (abActive(board, victim, 0, stadium, turn) && vCard.abOp === 13 && ((vCard.abVal >>> 8) & 0xff) === 8) {
      if (rng.flipCoin(session)) {
        vSlot.hp = 10;
        pushLog(session, victim, `「${vCard.name}」毅力擲出正面，以 10 HP 存活！`, 'effect');
        return { ko: false, recoil: 0, cursolaKo: false };
      }
    }
  }

  let recDmg = 0;
  let cursolaKo = false;
  let zeroPts = false;
  if (abActive(board, victim, 0, stadium, turn) && vCard.abOp === 13) {
    const amt = vCard.abVal & 0xff;
    const mode = (vCard.abVal >>> 8) & 0xff;
    if (mode === 6) {
      if (rng.flipCoin(session)) zeroPts = true;
    } else if (byAttack) {
      if (mode === 3) recDmg = amt;
      else if (mode === 4) {
        for (let s = 0; s < 4; s++) {
          if (board[winner][s].occ && !benchDmgBlocked(board, winner, s, false, stadium, turn)) {
            board[winner][s].hp -= 10;
            if (s > 0 && board[winner][s].hp <= 0) handleBenchKo(session, winner, victim, s, false);
          }
        }
      } else if (mode === 5) {
        const prom = bestBenchPromote(board[victim]);
        const fCnt = eCnt(vSlot.ePack, 5);
        if (prom > 0 && fCnt > 0) slotAddE(board[victim][prom], 5, fCnt);
      } else if (mode === 7 && rng.flipCoin(session)) cursolaKo = true;
    }
  }

  if (byAttack && hasTool(vSlot, 25) && hasType(vCard, 3)) {
    let left = Math.min(2, eCnt(vSlot.ePack, 3));
    for (let s = 1; s < 4 && left > 0; s++) {
      if (board[victim][s].occ) { slotAddE(board[victim][s], 3, 1); left--; }
    }
  }
  const hadLuckyEgg = byAttack && hasTool(vSlot, 23);
  const hadRescueScarf = byAttack && hasTool(vSlot, 27);
  if (vSlot.energy > 0) energyDiscarded[victim] = 1;

  const gained = zeroPts ? 0 : (vCard.prize + extraPt);
  points[winner] = Math.min(3, points[winner] + gained);
  ptsLastTurn[winner] += gained;
  koCount[victim]++;
  if (byAttack) koLastTurn[victim] = 1;

  pushLog(session, winner, `${victim === 0 ? '我方' : 'AI '}戰鬥場「${vCard.name}」昏厥！${winner === 0 ? '玩家' : 'AI'} 獲得 ${gained} 分（總分 ${points[winner]}/3）`, 'ko');

  if (hadRescueScarf && hands[victim].length < 12) hands[victim].push(vCard);
  else recordDiscardCard(session, vCard, victim);

  if (byAttack && board[winner][0].occ && hasTool(board[winner][0], 24)) drawOne(session, winner);
  if (byAttack && board[winner][0].occ && abActive(board, winner, 0, stadium, turn) && board[winner][0].card.abOp === 21 && board[winner][0].card.abVal === 3) {
    board[winner][0].status |= ST_INVULN;
  }

  board[victim][0] = makeEmptySlot();
  const benchCount = countBench(board[victim]);
  if (benchCount > 0 && points[winner] < 3) {
    if (victim === 0 && !session.autoPromotePlayer) {
      session.pendingPromoteSide = 0;
    } else {
      const prom = bestBenchPromote(board[victim]);
      if (prom > 0) {
        board[victim][0] = board[victim][prom];
        board[victim][prom] = makeEmptySlot();
        board[victim][0].status &= ~ST_HAS_ATTACKED;
        pushLog(session, victim, `${victim === 0 ? '你' : 'AI '}派出「${board[victim][0].card.name}」接替出戰`, 'switch');
      }
    }
  }
  if (hadLuckyEgg) {
    while (hands[victim].length < 5 && libs[victim].length > 0) drawOne(session, victim);
  }
  return { ko: true, recoil: recDmg, cursolaKo };
}

function handleBenchKo(session, victim, winner, slotS, byAttack) {
  const { board, stadium, turn, points, ptsLastTurn, koCount, koLastTurn, libs, hands, energyDiscarded, rng } = session;
  const vSlot = board[victim][slotS];
  if (!vSlot.occ || vSlot.hp > 0) return false;
  const vCard = vSlot.card;
  let zeroPts = false;
  if (abActive(board, victim, slotS, stadium, turn) && vCard.abOp === 13 && ((vCard.abVal >>> 8) & 0xff) === 6) {
    if (rng.flipCoin(session)) zeroPts = true;
  }
  if (vSlot.energy > 0) energyDiscarded[victim] = 1;
  const gained = zeroPts ? 0 : vCard.prize;
  points[winner] = Math.min(3, points[winner] + gained);
  ptsLastTurn[winner] += gained;
  koCount[victim]++;
  if (byAttack) koLastTurn[victim] = 1;
  pushLog(session, winner, `${victim === 0 ? '我方' : 'AI '}備戰區「${vCard.name}」昏厥！${winner === 0 ? '玩家' : 'AI'} 獲得 ${gained} 分`, 'ko');

  if (byAttack && hasTool(vSlot, 27) && hands[victim].length < 12) hands[victim].push(vCard);
  else recordDiscardCard(session, vCard, victim);

  if (byAttack && board[winner][0].occ && hasTool(board[winner][0], 24)) drawOne(session, winner);
  if (byAttack && hasTool(vSlot, 23)) {
    while (hands[victim].length < 5 && libs[victim].length > 0) drawOne(session, victim);
  }
  board[victim][slotS] = makeEmptySlot();
  return true;
}

function checkGameOutcome(session) {
  if (session.phase === 'finished') return true;
  const { points, board } = session;
  points[0] = Math.min(3, Math.max(0, points[0]));
  points[1] = Math.min(3, Math.max(0, points[1]));
  const p0HasPoke = board[0][0].occ || countBench(board[0]) > 0;
  const p1HasPoke = board[1][0].occ || countBench(board[1]) > 0;
  const conds0 = (points[0] >= 3 ? 1 : 0) + (!p1HasPoke ? 1 : 0);
  const conds1 = (points[1] >= 3 ? 1 : 0) + (!p0HasPoke ? 1 : 0);
  if (conds0 > 0 || conds1 > 0) {
    session.phase = 'finished';
    session.pendingPromoteSide = null;
    session.pendingGust = null;
    session.pendingEnergyPick = null;
    session.pendingNextTurnSide = null;
    session.pendingEndTurnCheckup = false;
    if (conds0 > conds1) {
      session.winner = 0;
      pushLog(session, 0, `恭喜獲勝！（分數 ${points[0]} : ${points[1]}）`, 'result');
    } else if (conds1 > conds0) {
      session.winner = 1;
      pushLog(session, 1, `AI 獲勝！（分數 ${points[0]} : ${points[1]}）`, 'result');
    } else {
      session.winner = 2;
      pushLog(session, -1, `雙方同時達成勝利條件，本局以平手結束！（分數 ${points[0]} : ${points[1]}）`, 'result');
    }
    return true;
  }
  if (!board[1][0].occ && countBench(board[1]) > 0) {
    const prom = bestBenchPromote(board[1]);
    if (prom > 0) {
      board[1][0] = board[1][prom];
      board[1][prom] = makeEmptySlot();
      board[1][0].status &= ~ST_HAS_ATTACKED;
      pushLog(session, 1, `AI 派出「${board[1][0].card.name}」接替出戰`, 'switch');
    }
  }
  if (!board[0][0].occ && countBench(board[0]) > 0) {
    if (session.autoPromotePlayer) {
      const prom = bestBenchPromote(board[0]);
      if (prom > 0) {
        board[0][0] = board[0][prom];
        board[0][prom] = makeEmptySlot();
        board[0][0].status &= ~ST_HAS_ATTACKED;
        session.pendingPromoteSide = null;
        pushLog(session, 0, `你派出「${board[0][0].card.name}」接替出戰`, 'switch');
      }
    } else {
      session.pendingPromoteSide = 0;
    }
  }
  if (session.pendingPromoteSide === 0) {
    session.phase = 'need_promote';
  }
  return false;
}

function resolveDeckEnergyMask(deck, deckCards) {
  if (Array.isArray(deck?.energy) && deck.energy.length) {
    let m = 0;
    for (const en of deck.energy) {
      const code = ENERGY_KEYS.indexOf(String(en).toLowerCase());
      if (code >= 0 && code < 8) m |= (1 << code);
    }
    if (m) return m & 0xff;
  }
  const score = Array(8).fill(0);
  for (const c of deckCards) {
    for (let t = 0; t < 8; t++) {
      const n = eCnt(c.a1Ecost, t) + eCnt(c.a2Ecost, t);
      if (n > 0) score[t] += n * 4;
    }
    if (c.isPokemon && c.typeCode >= 0 && c.typeCode < 8) score[c.typeCode] += 1;
  }
  let mask = 0;
  score.map((s, t) => ({ t, s })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 3).forEach((x) => { mask |= (1 << x.t); });
  return (mask || 0x02) & 0xff;
}

function buildDeckPool(deck, cardById, bonusesMap, uidOffset) {
  const mask = resolveDeckEnergyMask(deck, []);
  const expanded = [];
  let idx = 0;
  for (const entry of deck?.cards || []) {
    const raw = cardById?.get ? cardById.get(entry.id) : null;
    const bonus = bonusesMap instanceof Map
      ? Number(bonusesMap.get(entry.id) || 0)
      : Number(bonusesMap?.[entry.id] || 0);
    const cnt = Number(entry.count || 1);
    for (let k = 0; k < cnt; k++) {
      if (expanded.length >= 20) break;
      expanded.push(buildCompactCard(raw, bonus, cardById, mask, uidOffset + idx++));
    }
  }
  const finalMask = resolveDeckEnergyMask(deck, expanded);
  for (const c of expanded) c.deckEmask = finalMask;
  return { cards: expanded, energyMask: finalMask };
}

export function createPlaySession({
  playerDeck,
  aiDeck,
  firstPlayer = 0,
  playerWeights = Array(22).fill(0),
  aiWeights = Array(22).fill(0),
  cardById = new Map(),
  playerBonuses = {},
  aiBonuses = {},
  seed = Date.now() >>> 0,
  autoSetup = false
} = {}) {
  const rng = new Rng32(seed);
  const pDeck = buildDeckPool(playerDeck, cardById, playerBonuses, 1);
  const aDeck = buildDeckPool(aiDeck, cardById, aiBonuses, 21);
  const libs = [[...pDeck.cards], [...aDeck.cards]];

  // Shuffle & guarantee >=1 non-fossil Basic in opening 5 (at end of libs stack)
  for (let p = 0; p < 2; p++) {
    shuffleArr(libs[p], rng);
    const n = libs[p].length;
    let basicPos = -1;
    for (let i = n - 1; i >= 0; i--) {
      if (libs[p][i].isPokemon === 1 && libs[p][i].stage === 0 && !isFossil(libs[p][i])) {
        basicPos = i; break;
      }
    }
    if (basicPos >= 0 && basicPos < n - 5) {
      const tmp = libs[p][n - 1]; libs[p][n - 1] = libs[p][basicPos]; libs[p][basicPos] = tmp;
    }
  }

  const hands = [[], []];
  for (let p = 0; p < 2; p++) {
    for (let k = 0; k < 5 && libs[p].length > 0; k++) hands[p].push(libs[p].pop());
  }

  const board = [[makeEmptySlot(), makeEmptySlot(), makeEmptySlot(), makeEmptySlot()], [makeEmptySlot(), makeEmptySlot(), makeEmptySlot(), makeEmptySlot()]];

  // Auto-setup AI opening field (pick strongest basic for Active, others for Bench)
  const aiBasics = hands[1]
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.isPokemon === 1 && c.stage === 0 && !isFossil(c))
    .sort((a, b) => (b.c.hp + (b.c.powerQ >> 4)) - (a.c.hp + (a.c.powerQ >> 4)));
  if (aiBasics.length) {
    const activeChoice = aiBasics[0].c;
    hands[1] = hands[1].filter((x) => x.uid !== activeChoice.uid);
    board[1][0] = { ...makeEmptySlot(), occ: true, card: activeChoice, hp: activeChoice.hp, maxHp: activeChoice.hp, turnPlaced: 0 };
    let bSlot = 1;
    for (let k = 1; k < aiBasics.length && bSlot < 4; k++) {
      const bc = aiBasics[k].c;
      hands[1] = hands[1].filter((x) => x.uid !== bc.uid);
      board[1][bSlot++] = { ...makeEmptySlot(), occ: true, card: bc, hp: bc.hp, maxHp: bc.hp, turnPlaced: 0 };
    }
  }

  const session = {
    seed,
    rng,
    firstPlayer: firstPlayer === 1 ? 1 : 0,
    playerDeckName: playerDeck?.name || '我方牌組',
    aiDeckName: aiDeck?.name || 'AI 牌組',
    playerWeights: [...playerWeights],
    aiWeights: [...aiWeights],
    deckEmask: [pDeck.energyMask, aDeck.energyMask],
    originDecks: [pDeck.cards, aDeck.cards],
    libs,
    hands,
    discards: [[], []],
    board,
    points: [0, 0],
    ptsLastTurn: [0, 0],
    koCount: [0, 0],
    koLastTurn: [0, 0],
    itemLock: [0, 0],
    suppLock: [0, 0],
    evoLock: [0, 0],
    teamShield: [0, 0],
    teamShieldType: [255, 255],
    nextTeamBoost: [0, 0],
    sweetsUsedLast: [0, 0],
    sweetsTotal: [0, 0],
    energyDiscarded: [0, 0],
    discPoke: [0, 0],
    discPokeP: [0, 0],
    discItem: [0, 0],
    discSupp: [0, 0],
    discTool: [0, 0],
    discBasicW: [0, 0],
    discBasicAny: [0, 0],
    discQuickGrow: [0, 0],
    discVolbeat: [0, 0],
    delayedSlot: [4, 4],
    delayedDmg: [0, 0],
    stadium: 0,
    stadiumName: '',
    stadiumCardId: '',
    turn: 0,
    sideTurns: [0, 0],
    cur: firstPlayer === 1 ? 1 : 0,
    phase: 'setup',
    winner: null,
    pendingPromoteSide: null,
    pendingGust: null,
    pendingEnergyPick: null,
    pendingNextTurnSide: null,
    pendingEndTurnCheckup: false,
    autoPromotePlayer: false,
    energyAttached: false,
    turnEnergyType: 255,
    nextEnergyType: [pickDeckEtype(pDeck.energyMask, rng), pickDeckEtype(aDeck.energyMask, rng)],
    supporterUsed: false,
    retreated: false,
    abilityUsedMask: 0,
    dmgBoost: 0,
    dmgBoostEx: 0,
    namedBoost: 0,
    namedBoostH1: 0,
    namedBoostH2: 0,
    eeveeBoost: 0,
    retreatDiscount: [0, 0],
    barryDisc: 0,
    barryH1: 0,
    barryH2: 0,
    irisActive: false,
    irisH1: 0,
    draydenBonus: 0,
    guaranteedHeads: false,
    gholdengoUsed: false,
    sweetsUsedThisTurn: 0,
    hadCantAtkSelf: false,
    hadCantA1: false,
    hadCantA2: false,
    aiStepsTaken: 0,
    logs: [],
    logSeq: 0
  };

  pushLog(session, -1, `對戰準備開始（${session.firstPlayer === 0 ? '玩家先攻' : 'AI 先攻'}）`, 'setup');
  if (autoSetup) {
    autoSetupPlayer(session);
    confirmPlayerSetup(session);
  }
  return session;
}

export function playerSetupSetActive(session, uid) {
  if (session.phase !== 'setup') return false;
  const idx = session.hands[0].findIndex((c) => c.uid === uid && c.isPokemon === 1 && c.stage === 0 && !isFossil(c));
  if (idx < 0) return false;
  const prev = session.board[0][0];
  const chosen = session.hands[0][idx];
  session.hands[0].splice(idx, 1);
  if (prev.occ) session.hands[0].push(prev.card);
  session.board[0][0] = { ...makeEmptySlot(), occ: true, card: chosen, hp: chosen.hp, maxHp: chosen.hp, turnPlaced: 0 };
  return true;
}

export function playerSetupToggleBench(session, uid) {
  if (session.phase !== 'setup') return false;
  for (let s = 1; s < 4; s++) {
    if (session.board[0][s].occ && session.board[0][s].card.uid === uid) {
      session.hands[0].push(session.board[0][s].card);
      session.board[0][s] = makeEmptySlot();
      return true;
    }
  }
  const idx = session.hands[0].findIndex((c) => c.uid === uid && c.isPokemon === 1 && c.stage === 0 && !isFossil(c));
  if (idx < 0) return false;
  if (!session.board[0][0].occ) return playerSetupSetActive(session, uid);
  for (let s = 1; s < 4; s++) {
    if (!session.board[0][s].occ) {
      const chosen = session.hands[0][idx];
      session.hands[0].splice(idx, 1);
      session.board[0][s] = { ...makeEmptySlot(), occ: true, card: chosen, hp: chosen.hp, maxHp: chosen.hp, turnPlaced: 0 };
      return true;
    }
  }
  return false;
}

export function autoSetupPlayer(session) {
  if (session.phase !== 'setup') return false;
  const basics = session.hands[0]
    .filter((c) => c.isPokemon === 1 && c.stage === 0 && !isFossil(c))
    .sort((a, b) => (b.hp + (b.powerQ >> 4)) - (a.hp + (a.powerQ >> 4)));
  if (!session.board[0][0].occ && basics.length) {
    playerSetupSetActive(session, basics[0].uid);
  }
  for (const bc of basics) {
    if (session.board[0][0].occ && session.board[0][0].card.uid === bc.uid) continue;
    playerSetupToggleBench(session, bc.uid);
  }
  return session.board[0][0].occ;
}

export function playerSetupPlaceAtSlot(session, uid, targetSlot) {
  if (session.phase !== 'setup' || targetSlot < 0 || targetSlot > 3) return false;
  for (let s = 0; s < 4; s++) {
    if (session.board[0][s].occ && session.board[0][s].card.uid === uid) {
      if (s === targetSlot) return false;
      const tmp = session.board[0][s];
      session.board[0][s] = session.board[0][targetSlot];
      session.board[0][targetSlot] = tmp;
      return true;
    }
  }
  const idx = session.hands[0].findIndex((c) => c.uid === uid && c.isPokemon === 1 && c.stage === 0 && !isFossil(c));
  if (idx < 0) return false;
  const chosen = session.hands[0][idx];
  session.hands[0].splice(idx, 1);
  if (session.board[0][targetSlot].occ) {
    session.hands[0].push(session.board[0][targetSlot].card);
  }
  session.board[0][targetSlot] = { ...makeEmptySlot(), occ: true, card: chosen, hp: chosen.hp, maxHp: chosen.hp, turnPlaced: 0 };
  return true;
}

export function playerSetupReturnToHand(session, srcSlot) {
  if (session.phase !== 'setup' || srcSlot < 0 || srcSlot > 3) return false;
  if (!session.board[0][srcSlot]?.occ) return false;
  session.hands[0].push(session.board[0][srcSlot].card);
  session.board[0][srcSlot] = makeEmptySlot();
  return true;
}

export function confirmPlayerSetup(session) {
  if (session.phase !== 'setup') return false;
  if (!session.board[0][0].occ) return false;
  pushLog(session, 0, `你派出「${session.board[0][0].card.name}」作為首發戰鬥寶可夢`, 'setup');
  if (session.board[1][0].occ) {
    pushLog(session, 1, `AI 派出「${session.board[1][0].card.name}」作為首發戰鬥寶可夢`, 'setup');
  }
  session.turn = 0;
  session.cur = session.firstPlayer;
  beginTurn(session, session.firstPlayer);
  return true;
}

function beginTurn(session, side) {
  if (session.phase === 'finished') return;
  session.turn += 1;
  session.cur = side;
  session.sideTurns[side] += 1;
  session.aiStepsTaken = 0;
  const foe = 1 - side;

  session.hadCantAtkSelf = session.board[side][0].occ && (session.board[side][0].status & ST_CANT_ATK_SELF) !== 0;
  session.hadCantA1 = session.board[side][0].occ && (session.board[side][0].status & ST_CANT_USE_A1) !== 0;
  session.hadCantA2 = session.board[side][0].occ && (session.board[side][0].status & ST_CANT_USE_A2) !== 0;
  session.nextTeamBoost[side] = session.nextTeamBoost[side] || 0;

  session.teamShield[side] = 0;
  session.teamShieldType[side] = 255;
  for (let s = 0; s < 4; s++) {
    const sl = session.board[side][s];
    if (!sl.occ) continue;
    if (sl.shield > 0) sl.shield = 0;
    sl.shieldEx = 0;
    sl.counter = 0;
    sl.status &= ~(ST_INVULN | ST_NO_WEAKNESS | ST_IMMUNE_BASIC | ST_IMMUNE_LE40 | ST_SURVIVE_10 | ST_RETREAT_TRAP);
  }
  session.ptsLastTurn[side] = 0;
  session.sweetsUsedThisTurn = 0;

  pushLog(session, side, `─── 第 ${session.turn} 回合 · ${side === 0 ? '玩家回合' : 'AI 回合'} ───`, 'turn');
  drawOne(session, side);

  // Active Start-of-Turn Abilities (Meloetta)
  if (session.board[side][0].occ && abActive(session.board, side, 0, session.stadium, session.turn) && session.board[side][0].card.abOp === 2) {
    const fnd = searchDeckToHand(session, side, 12);
    if (fnd) pushLog(session, side, `「${session.board[side][0].card.name}」發動特性找到寶可夢！`, 'ability');
  }

  // Stadium start-of-turn triggers
  if (session.stadium === 9) searchDeckToHand(session, side, 9);
  else if (session.stadium === 10 && session.rng.flipCoin(null)) searchDeckToHand(session, side, 1);
  else if (session.stadium === 11 && session.rng.flipCoin(null)) drawOne(session, side);
  else if (session.stadium === 12 && session.rng.flipCoin(null) && session.rng.flipCoin(null) && session.rng.flipCoin(null)) {
    while (session.hands[side].length < 7 && session.libs[side].length > 0) drawOne(session, side);
  } else if (session.stadium === 13 && countBench(session.board[side]) >= 2 && session.libs[side].length > 0) {
    const bi = session.hands[side].findIndex((c) => c.isPokemon === 1 && c.stage === 0 && !isFossil(c));
    if (bi >= 0) {
      const [b] = session.hands[side].splice(bi, 1);
      if (session.libs[side].length < 20) session.libs[side].unshift(b);
      drawOne(session, side);
    }
  }

  // Energy Zone setup: Global Turn 1 cannot attach energy in PTCG Pocket
  if (session.turn === 1) {
    session.energyAttached = true;
    session.turnEnergyType = 255;
  } else {
    session.energyAttached = false;
    let et = session.nextEnergyType[side];
    if (et == null || et >= 8) et = pickDeckEtype(session.deckEmask[side], session.rng);
    session.turnEnergyType = et;
    session.nextEnergyType[side] = pickDeckEtype(session.deckEmask[side], session.rng);
  }

  session.supporterUsed = false;
  session.retreated = false;
  session.abilityUsedMask = 0;
  session.dmgBoost = 0;
  session.dmgBoostEx = 0;
  session.namedBoost = 0;
  session.namedBoostH1 = 0;
  session.namedBoostH2 = 0;
  session.eeveeBoost = 0;
  session.retreatDiscount[side] = 0;
  session.barryDisc = 0;
  session.barryH1 = 0;
  session.barryH2 = 0;
  session.irisActive = false;
  session.irisH1 = 0;
  session.draydenBonus = 0;
  session.guaranteedHeads = false;
  session.gholdengoUsed = false;

  session.phase = side === 0 ? 'player_turn' : 'ai_turn';
  void foe;
}

export function getLegalActions(session, side = session.cur) {
  if (session.phase === 'finished' || session.phase === 'setup' || session.phase === 'need_energy_pick') return [];
  const { board, hands, libs, points, stadium, turn, supporterUsed, retreated, energyAttached, turnEnergyType, evoLock, itemLock, suppLock } = session;
  const foe = 1 - side;
  const healBlocked = healingBlocked(board);
  const oppGengarLock = board[foe][0].occ && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 17 && board[foe][0].card.abVal === 4;
  const oppStadLock = board[foe][0].occ && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 17 && board[foe][0].card.abVal === 5;
  const oppAeroLock = board[foe].some((x, s) => abActive(board, foe, s, stadium, turn) && x.card.abOp === 15 && x.card.abVal === 3);
  const actions = [];

  // 1. Place Basic onto Bench
  const emptyBench = [1, 2, 3].find((s) => !board[side][s].occ);
  if (emptyBench !== undefined) {
    const seen = new Set();
    for (let hi = 0; hi < hands[side].length; hi++) {
      const c = hands[side][hi];
      if (c.isPokemon === 1 && c.stage === 0) {
        if (side === 1 && seen.has(c.cardId)) continue;
        seen.add(c.cardId);
        actions.push({
          kind: 'place_basic',
          key: `place:${c.uid}:${emptyBench}`,
          handIdx: hi,
          uid: c.uid,
          benchSlot: emptyBench,
          card: c,
          label: `放置「${c.name}」至備戰區`
        });
      }
    }
  }

  // 2. Evolve from hand
  if (evoLock[side] === 0) {
    for (let hi = 0; hi < hands[side].length; hi++) {
      const c = hands[side][hi];
      if (c.isPokemon !== 1 || c.stage === 0 || c.stage >= 99) continue;
      for (let s = 0; s < 4; s++) {
        if (!board[side][s].occ) continue;
        if (s === 0 && oppAeroLock) continue;
        const bc = board[side][s].card;
        const canT1 = s === 0 && abActive(board, side, 0, stadium, turn) && bc.abOp === 15 && bc.abVal === 1;
        if (!canT1 && (session.sideTurns[side] < 2 || board[side][s].turnPlaced >= turn)) continue;
        if (side === 1 && abActive(board, side, s, stadium, turn) && bc.abOp === 3 && bc.abVal === 1 && !(session.abilityUsedMask & (1 << s))) continue;
        const evoOk = evoGroupMatches(c, bc);
        if (bc.stage + 1 === c.stage && evoOk) {
          actions.push({
            kind: 'evolve',
            key: `evolve:${c.uid}:${s}`,
            handIdx: hi,
            uid: c.uid,
            boardSlot: s,
            card: c,
            targetName: bc.name,
            label: `進化：「${bc.name}」→「${c.name}」`
          });
        }
      }
    }
  }

  // 3. Once-per-turn Active/Bench Abilities & Fossil Discard
  for (let s = 0; s < 4; s++) {
    if (side === 0 && board[side][s].occ && isFossil(board[side][s].card) && (s > 0 || countBench(board[side]) > 0)) {
      const fc = board[side][s].card;
      const promTargets = s === 0 ? [1, 2, 3].filter((bs) => board[side][bs].occ) : null;
      actions.push({
        kind: 'ability',
        key: `ab:fossil:${s}`,
        boardSlot: s,
        abOp: 99,
        abVal: 0,
        card: fc,
        targets: promTargets && promTargets.length > 1 ? promTargets : null,
        label: `捨棄化石（${fc.name}）`
      });
    }
    if (!abActive(board, side, s, stadium, turn) || (session.abilityUsedMask & (1 << s))) continue;
    const ac = board[side][s].card;
    const op = ac.abOp, val = ac.abVal;
    let valid = false;
    let targets = null;
    if (op === 3) {
      if (val === 1) valid = true;
      else if (val === 2) valid = board[side][s].hp > 20;
      else if (val === 3) valid = board[side][s].hp > 30;
      else if (val === 4) {
        const canAtkNow = turn >= 2 && canPayAttack(session, side, foe, 0);
        valid = side === 0 ? true : (!canAtkNow || turn === 1);
      }
    } else if (op === 4) {
      if (val === 2) valid = board[side][0].occ;
      else if (val === 3) {
        targets = [0, 1, 2, 3].filter((k) => board[side][k].occ && hasType(board[side][k].card, 0));
        valid = targets.length > 0;
      } else {
        const et = ac.abTrnEtype;
        valid = board[side][0].occ && (et >= 8 || hasType(board[side][0].card, et));
      }
    } else if (op === 8) {
      const activeOnly = ((val >>> 8) & 0xff) !== 0;
      targets = [0, 1, 2, 3].filter((k) => (k === 0 || !activeOnly) && board[foe][k].occ && !benchDmgBlocked(board, foe, k, false, stadium, turn));
      valid = targets.length > 0;
    } else if (op === 12 && ((val >>> 8) & 0xff) === 2) {
      valid = eCnt(board[side][s].ePack, 1) > 0 && turn >= 2;
    } else if (op === 14) {
      const mode = (val >>> 8) & 0xff;
      if (mode === 6) valid = board[side][0].occ && (board[side][0].status & ST_SPECIAL_MASK) !== 0;
      else if (!healBlocked) {
        if (mode === 0) valid = board[side][0].occ && board[side][0].hp < board[side][0].maxHp;
        else if (mode === 1) {
          targets = [0, 1, 2, 3].filter((k) => board[side][k].occ && board[side][k].hp < board[side][k].maxHp);
          valid = targets.length > 0;
        } else if (mode === 2) {
          const tf = (val >>> 16) & 0xff;
          valid = board[side].some((x) => x.occ && (tf === 255 || hasType(x.card, tf)) && x.hp < x.maxHp);
        } else if (mode === 3) {
          targets = [0, 1, 2, 3].filter((k) => board[side][k].occ && isEx(board[side][k].card) && board[side][k].energy > 0 && board[side][k].hp < board[side][k].maxHp);
          valid = targets.length > 0;
        } else if (mode === 4) valid = s > 0 && board[side][0].occ && board[side][0].hp < board[side][0].maxHp && board[side][s].hp > 10;
        else if (mode === 5) {
          targets = [0, 1, 2, 3].filter((k) => k !== s && board[side][k].occ && board[side][k].hp < board[side][k].maxHp);
          valid = board[side][s].hp > 10 && targets.length > 0;
        }
      }
    } else if (op === 16) {
      if (val === 1) {
        valid = s > 0 && board[side][0].occ;
      } else if (val === 5) {
        targets = [1, 2, 3].filter((bs) => board[side][bs].occ && isUb(board[side][bs].card));
        valid = board[side][0].occ && isUb(board[side][0].card) && targets.length > 0;
      } else if (val === 6) {
        targets = [1, 2, 3].filter((bs) => board[side][bs].occ);
        valid = board[side][0].occ && hasType(board[side][0].card, 2) && targets.length > 0;
      } else if (val === 7) {
        targets = [1, 2, 3].filter((bs) => board[side][bs].occ);
        valid = board[side][0].occ && hasType(board[side][0].card, 6) && targets.length > 0;
      } else if (val === 2) valid = board[side][0].occ && board[side].some((x, bs) => bs > 0 && x.occ && hasType(x.card, 4) && eCnt(x.ePack, 4) > 0);
      else if (val === 3) {
        const wBench = [1, 2, 3].filter((bs) => board[side][bs].occ && hasType(board[side][bs].card, 2) && eCnt(board[side][bs].ePack, 2) > 0);
        valid = board[side][0].occ && hasType(board[side][0].card, 2) && wBench.length > 0;
        if (valid && side === 0) targets = wBench;
      } else if (val === 4) valid = board[side].some((x, k) => k !== s && x.occ && eCnt(x.ePack, 6) > 0);
    } else if (op === 19) {
      if (val === 1 || val === 5) valid = countBench(board[foe]) > 0;
      else if (val === 2) valid = board[foe].some((x, bs) => bs > 0 && x.occ && x.hp < x.maxHp);
      else if (val === 3) valid = board[foe].some((x, bs) => bs > 0 && x.occ && x.card.stage === 0);
      else if (val === 4) valid = board[foe][0].occ && board[foe][0].card.stage === 0 && countBench(board[foe]) > 0;
      else if ([6, 7, 8, 10].includes(val)) valid = hands[side].length < 12 && (val === 10 || libs[side].length > 0);
      else if (val === 9) valid = hands[side].length >= 2 && libs[side].length > 0;
      else if (val >= 11 && val <= 16) valid = board[foe][0].occ && !hasStatusImmunity(board, foe, 0, stadium, turn);
      else if (val === 17) valid = libs[foe].length > 0;
      else if (val === 18) valid = board[foe][0].occ && toolCount(board[foe][0]) > 0;
      else if (val === 19) valid = hands[foe].length > 0;
      else if (val === 20) valid = ac.name.includes('變隱龍') ? hands[foe].length > 0 : (libs[side].length > 0 || libs[foe].length > 0);
    }
    if (valid) {
      const abTitle = ac.card?.abilities?.[0]?.name || '特性';
      actions.push({
        kind: 'ability',
        key: `ab:${s}`,
        boardSlot: s,
        abOp: op,
        abVal: val,
        card: ac,
        targets,
        label: `${abTitle}（${ac.name}）`
      });
    }
  }

  // 4. Play Trainers
  for (let hi = 0; hi < hands[side].length; hi++) {
    const c = hands[side][hi];
    if (c.isPokemon !== 0 || c.trnKind === 0) continue;
    if (isSupporter(c) && (supporterUsed || suppLock[side] === 1 || oppGengarLock)) continue;
    if (isItem(c) && itemLock[side] === 1) continue;
    if (isStadium(c) && oppStadLock) continue;

    let playable = true;
    let targetType = null; // 'ally', 'enemy_bench', 'rare_candy', 'bench_energy'
    let targets = null;
    const canAtkPhase = side === 0 || turn >= 2;

    switch (c.trnKind) {
      case 1: {
        const sub = c.trnSub;
        if (sub === 2) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => x.isPokemon === 1 && x.stage === 0 && !isFossil(x));
        else if (sub === 3) playable = hands[foe].length > 0;
        else if (sub === 5) playable = hands[side].some((x, k) => k !== hi && x.isPokemon === 1) && (side === 0 ? libs[side].length > 0 : libs[side].some((x) => x.isPokemon === 1));
        else if (sub === 6) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => x.isPokemon === 1 && x.stage === 0 && !isFossil(x) && x.hp <= 50);
        else if (sub === 7) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => x.isPokemon === 1 && x.stage === 2);
        else if (sub === 8) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => x.isPokemon === 1 && isMega(x));
        else if (sub === 12) playable = board.some((sd) => sd.some((x) => x.occ && isMega(x.card))) && libs[side].length > 0;
        else if (sub === 13) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => isStadium(x));
        else if (sub === 18) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => matchesTrnHashes(x, c.trnH1, c.trnH2));
        else if (sub === 20) playable = (c.trnVal === 1 ? session.discBasicAny[side] : session.discBasicW[side]) > 0;
        else if (sub === 21) playable = session.discItem[foe] > 0;
        else if (sub === 22) playable = hands[side].length >= 3 && libs[side].length > 0;
        else playable = libs[side].length > 0;
        break;
      }
      case 2: {
        const sub = c.trnSub;
        if (sub === 6) playable = board[side][0].occ && (board[side][0].status & ST_SPECIAL_MASK) !== 0;
        else if (sub === 15) playable = side === 0 ? board[side][0].occ : (board[side].some((x) => x.occ && isEeveeEvo(x.card)) && (turn >= 2 || !healBlocked));
        else if (sub === 16) playable = board[foe][0].occ && board[side].some((x) => x.occ && x.hp < x.maxHp && matchesTrnHashes(x.card, c.trnH1, c.trnH2));
        else if (!board[side][0].occ || (healBlocked && ![5, 7, 13].includes(sub))) playable = false;
        else {
          const validSlots = [];
          for (let s = 0; s < 4; s++) {
            if (!board[side][s].occ) continue;
            const sc = board[side][s].card;
            let okT = true;
            if (sub === 2) okT = hasType(sc, c.trnCond - 1);
            else if (sub === 3) okT = eCnt(board[side][s].ePack, 2) > 0;
            else if (sub === 4) okT = sc.stage === 2;
            else if (sub === 7 || sub === 8) okT = s === 0;
            else if (sub === 10) okT = board[side][s].energy > 0;
            else if (sub === 11) okT = hasType(sc, 4) && eCnt(board[side][s].ePack, 4) >= 2;
            else if (sub === 12 || sub === 13 || sub === 14) okT = matchesTrnHashes(sc, c.trnH1, c.trnH2);
            const hasSt = [5, 7, 13].includes(sub) && s === 0 && (board[side][0].status & ST_SPECIAL_MASK) !== 0;
            if (okT && ((!healBlocked && board[side][s].hp < board[side][s].maxHp) || hasSt)) validSlots.push(s);
          }
          playable = validSlots.length > 0;
          if (playable && ![3, 9].includes(sub)) {
            targetType = 'ally';
            targets = validSlots;
          }
        }
        break;
      }
      case 3: {
        const sub = c.trnSub;
        if (sub === 1) playable = countBench(board[foe]) > 0;
        else if (sub === 2) {
          targets = [1, 2, 3].filter((bs) => board[foe][bs].occ && board[foe][bs].hp < board[foe][bs].maxHp);
          playable = targets.length > 0;
          if (playable) targetType = 'enemy_bench';
        } else if (sub === 3) {
          targets = [1, 2, 3].filter((bs) => board[foe][bs].occ);
          playable = board[side].some((x) => x.occ && matchesTrnHashes(x.card, c.trnH1, c.trnH2)) && targets.length > 0;
          if (playable) targetType = 'enemy_bench';
        } else if (sub === 4) playable = board[foe][0].occ && board[foe][0].card.stage === c.trnVal && countBench(board[foe]) > 0;
        else if (sub === 5) playable = hands[foe].length > (side === 0 ? 0 : 3);
        else if (sub === 6) playable = hands[foe].length > (side === 0 ? 0 : Math.max(1, 3 - points[foe]));
        else if (sub === 7) playable = hands[foe].length > 4;
        else if (sub === 8 || sub === 9) playable = hands[foe].length > 0;
        else if (sub === 10) playable = board[foe].some((x) => x.occ && toolCount(x) > 0);
        else if (sub === 11) playable = stadium !== 0 || board[foe].some((x) => x.occ && toolCount(x) > 0) || board[side].some((x) => x.occ && toolCount(x) > 0);
        else if (sub === 12) playable = c.trnVal === 1 && c.abTrnEtype < 8 ? (board[foe][0].occ && eCnt(board[foe][0].ePack, c.abTrnEtype) > 0) : (board[foe][0].occ && board[foe][0].energy > 0);
        else if (sub === 13) playable = board[side].some((x) => x.occ && matchesTrnHashes(x.card, c.trnH1, c.trnH2)) && board[foe][0].occ && board[foe][0].energy > 0;
        else if (sub === 14) playable = board[foe].some((x) => x.occ && x.card.abOp !== 0 && x.energy > 0);
        else if (sub === 15) playable = board[foe][0].occ && !hasStatusImmunity(board, foe, 0, stadium, turn);
        else if (sub === 16) playable = board[foe][0].occ;
        else if (sub === 17) playable = session.discBasicAny[foe] > 0 && countBench(board[foe]) < 3;
        else if (sub === 18) playable = countBench(board[foe]) < 3 && hands[foe].length > 0;
        else if (sub === 19) playable = board[side][0].occ && hasPsychicTag(board[side][0].card) && board[foe].some((x, s) => s > 0 && x.occ && x.energy > 0);
        else if (sub === 20) {
          if (c.trnVal === 1) {
            playable = countBench(board[side]) > 0 && board[side][0].occ
              && matchesTrnHashes(board[side][0].card, c.trnH1, c.trnH2)
              && (side === 0 || board[side][0].hp <= 60);
          } else {
            const validBounce = [0, 1, 2, 3].filter((s) => {
              if (!board[side][s].occ) return false;
              if (s === 0 && countBench(board[side]) === 0) return false;
              const sc = board[side][s].card;
              if (c.trnVal === 2) return hasType(sc, 9) && board[side][s].hp < board[side][s].maxHp;
              if (c.trnVal === 3) return hasType(sc, 2) && !isEx(sc) && (side === 0 || board[side][s].hp <= 60);
              return isFuture(sc) && (side === 0 || board[side][s].hp <= 60);
            });
            playable = validBounce.length > 0;
            if (playable) { targetType = 'ally'; targets = validBounce; }
          }
        } else playable = false;
        break;
      }
      case 4: {
        const sub = c.trnSub;
        if (sub === 1) playable = canAtkPhase && board[foe][0].occ;
        else if (sub === 2) playable = canAtkPhase && board[foe][0].occ && isEx(board[foe][0].card);
        else if (sub === 3) playable = canAtkPhase && board[side][0].occ && hasType(board[side][0].card, 5) && board[foe][0].occ && isEx(board[foe][0].card);
        else if (sub === 4) playable = canAtkPhase && board[side][0].occ && matchesTrnHashes(board[side][0].card, c.trnH1, c.trnH2) && board[foe][0].occ;
        else if (sub === 5) playable = canAtkPhase && board[side][0].occ && matchesTrnHashes(board[side][0].card, c.trnH1, c.trnH2) && board[foe][0].occ && isEx(board[foe][0].card);
        else if (sub === 6) playable = true;
        else if (sub === 7) playable = points[foe] === 0;
        else if (sub === 8 || sub === 9 || sub === 12) playable = board[side].some((x) => x.occ && matchesTrnHashes(x.card, c.trnH1, c.trnH2));
        else if (sub === 10) playable = !session.guaranteedHeads;
        else if (sub === 11) playable = canAtkPhase && board[side][0].occ && matchesTrnHashes(board[side][0].card, c.trnH1, c.trnH2);
        else if (sub === 13) playable = canAtkPhase && board[side][0].occ && hasDraco(board[side][0].card);
        else playable = false;
        break;
      }
      case 5: {
        const tv = c.trnVal;
        targets = [];
        for (let s = 0; s < 4; s++) {
          if (!board[side][s].occ) continue;
          const maxT = abActive(board, side, s, stadium, turn) && board[side][s].card.abOp === 15 && board[side][s].card.abVal === 9 ? 2 : 1;
          if (toolCount(board[side][s]) >= maxT) continue;
          const sc = board[side][s].card;
          let ok = true;
          if (side === 1) {
            if (tv === 2) ok = hasType(sc, 0);
            else if (tv === 3) ok = sc.stage === 1;
            else if (tv === 4) ok = isAncient(sc);
            else if (tv === 7 || tv === 10) ok = sc.stage === 0;
            else if (tv === 8) ok = hasType(sc, 2);
            else if (tv === 9) ok = sc.stage === 2;
            else if (tv === 11) ok = sc.retreat >= 3;
            else if (tv === 12 || tv === 13) ok = hasType(sc, 7);
            else if (tv === 14) ok = s > 0;
            else if (tv === 16) ok = isFuture(sc);
            else if (tv === 17) ok = sc.nameHash === (c.trnH1 & 0xffff);
            else if (tv === 18) ok = isUb(sc);
            else if (tv === 19 || tv === 26) ok = hasType(sc, 6);
            else if (tv === 25) ok = hasType(sc, 3);
          }
          if (ok) targets.push(s);
        }
        playable = targets.length > 0;
        if (playable) targetType = 'ally';
        break;
      }
      case 6: {
        const sub = c.trnSub;
        if (sub === 1) {
          if (session.sideTurns[side] < 2 || evoLock[side] !== 0) playable = false;
          else {
            const pairs = [];
            for (let hi2 = 0; hi2 < hands[side].length; hi2++) {
              const evc = hands[side][hi2];
              if (evc.isPokemon !== 1 || evc.stage !== 2) continue;
              for (let s = 0; s < 4; s++) {
                if (!board[side][s].occ || (s === 0 && oppAeroLock)) continue;
                const evoOk = evoGroupMatches(evc, board[side][s].card);
                if (board[side][s].card.stage === 0 && evoOk && board[side][s].turnPlaced < turn) {
                  pairs.push({ s, stage2Uid: evc.uid, label: `${board[side][s].card.name} → ${evc.name}` });
                }
              }
            }
            playable = pairs.length > 0;
            if (playable) { targetType = 'rare_candy'; targets = pairs; }
          }
        } else if (sub === 2) {
          const tf = Math.max(0, c.trnCond - 1);
          const maxHpLim = c.trnVal > 0 ? c.trnVal : 999;
          const needPrevTurn = c.trnVal === 0;
          if (evoLock[side] !== 0 || libs[side].length === 0 || (needPrevTurn && session.sideTurns[side] < 2)) {
            playable = false;
          } else {
            const validSlots = [0, 1, 2, 3].filter((s) => {
              if (!board[side][s].occ) return false;
              if (needPrevTurn && board[side][s].turnPlaced >= turn) return false;
              const bc = board[side][s].card;
              if (!hasType(bc, tf) || board[side][s].maxHp > maxHpLim) return false;
              if (side === 1) {
                return libs[side].some((x) => x.isPokemon === 1 && x.stage === bc.stage + 1 && hasType(x, tf) && evoGroupMatches(x, bc));
              }
              return true;
            });
            playable = validSlots.length > 0;
            if (playable) {
              targetType = 'ally';
              targets = validSlots;
            }
          }
        }
        else if (sub === 3) playable = side === 0 ? board[side][0].occ : (!retreated && countBench(board[side]) > 0 && effRetreatCost(session, side) > 0);
        else if (sub === 4) {
          const benchOpts = [1, 2, 3].filter((s) => board[side][s].occ);
          playable = benchOpts.length > 0 && board[side][0].occ;
          if (playable && side === 0) { targetType = 'ally'; targets = benchOpts; }
        } else if (sub === 5 || sub === 6) {
          const tf = Math.max(0, c.trnCond - 1);
          const stS = sub === 6 ? 1 : 0;
          targets = [0, 1, 2, 3].filter((s) => s >= stS && board[side][s].occ && hasType(board[side][s].card, tf));
          playable = targets.length > 0;
          if (playable && sub === 5) targetType = 'ally';
        } else if (sub === 7) playable = board[side].some((x) => x.occ && x.card.stage === 2);
        else if (sub === 8) playable = board[side][0].occ && hasType(board[side][0].card, 1) && (side === 0 || session.energyDiscarded[side] > 0 || points[foe] > 0 || turn >= 5);
        else if (sub === 9) playable = points[foe] >= 1 && board[side].some((x) => x.occ && isUb(x.card));
        else if (sub === 10) playable = board[side].some((x) => x.occ && matchesTrnHashes(x.card, c.trnH1, c.trnH2));
        else if (sub === 11) playable = board[side].some((x) => x.occ && isAncient(x.card));
        else if (sub === 12 || sub === 13) playable = board[side].some((x) => x.occ && matchesTrnHashes(x.card, c.trnH1, c.trnH2)) && (side === 0 || sub === 12 || turn === 1 || board[side][0].energy < 2);
        else if (sub === 14) {
          targets = [1, 2, 3].filter((s) => board[side][s].occ && board[side][s].energy > 0 && (c.trnVal !== 2 || (eTypeMask(board[side][s].ePack) & 0x0e) !== 0));
          playable = board[side][0].occ && targets.length > 0;
          if (playable) targetType = 'bench_energy';
        } else if (sub === 15) {
          if (c.trnVal === 2) {
            let bm = 0;
            for (let s = 0; s < 4; s++) if (board[side][s].occ) bm |= eTypeMask(board[side][s].ePack);
            let cnt = 0; while (bm) { cnt += bm & 1; bm >>>= 1; }
            playable = board[side][0].occ && cnt >= 3 && board[side].some((x, s) => s > 0 && x.occ && x.energy > 0);
          } else {
            const et = c.abTrnEtype;
            playable = board[side][0].occ && matchesTrnHashes(board[side][0].card, c.trnH1, c.trnH2)
              && board[side].some((x, s) => s > 0 && x.occ && !(et === 4 && !hasType(x.card, 4)) && (et < 8 ? eCnt(x.ePack, et) > 0 : x.energy > 0));
          }
        } else if (sub === 16) playable = canAtkPhase && board[side][0].occ && matchesTrnHashes(board[side][0].card, c.trnH1, c.trnH2);
        else playable = false;
        break;
      }
      case 7: playable = stadium !== c.trnVal; break;
      case 8: playable = side === 0; break;
      default: playable = false; break;
    }

    if (playable) {
      actions.push({
        kind: 'trainer',
        key: `trn:${c.uid}`,
        handIdx: hi,
        uid: c.uid,
        trnKind: c.trnKind,
        trnSub: c.trnSub,
        card: c,
        targetType,
        targets,
        label: `使用「${c.name}」`
      });
    }
  }

  // 5. Energy Attach from Energy Zone
  if (!energyAttached && turnEnergyType < 8) {
    for (let s = 0; s < 4; s++) {
      if (!board[side][s].occ) continue;
      if (s === 0 && (board[side][0].status & ST_NO_ENERGY_ATTACH)) continue;
      actions.push({
        kind: 'attach_energy',
        key: `energy:${s}`,
        boardSlot: s,
        etype: turnEnergyType,
        targetCard: board[side][s].card,
        label: `對「${board[side][s].card.name}」附著 [${ENERGY_ZH[turnEnergyType]}]`
      });
    }
  }

  // 6. Retreat
  const rCost = effRetreatCost(session, side);
  const cantRet = board[side][0].occ && (isFossil(board[side][0].card) || (board[side][0].status & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CANT_RETREAT)) !== 0);
  if (!retreated && board[side][0].occ && !cantRet && board[side][0].energy >= rCost) {
    for (let s = 1; s < 4; s++) {
      if (!board[side][s].occ) continue;
      actions.push({
        kind: 'retreat',
        key: `retreat:${s}`,
        benchSlot: s,
        cost: rCost,
        targetCard: board[side][s].card,
        label: `撤退換上「${board[side][s].card.name}」（需 ${rCost} 能）`
      });
    }
  }

  // 7. Attacks
  const activeExBlocked = board[side][0].occ && board[foe][0].occ
    && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 10 && isEx(board[side][0].card);
  const cantAtk = board[side][0].occ && (board[side][0].status & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CANT_ATK_SELF | ST_CANT_ATK_OPP)) !== 0;
  if (turn >= 2 && board[side][0].occ && !cantAtk) {
    const atkC = board[side][0].card;
    for (let ai = 0; ai < 2; ai++) {
      if (ai === 0 && (board[side][0].status & ST_CANT_USE_A1)) continue;
      if (ai === 1 && (board[side][0].status & ST_CANT_USE_A2)) continue;
      if (!canPayAttack(session, side, foe, ai)) continue;
      const ac = ai === 0 ? atkC.a1Cost : atkC.a2Cost;
      const aec = ai === 0 ? atkC.a1Ecost : atkC.a2Ecost;
      const aet = ai === 0 ? atkC.a1EffEtype : atkC.a2EffEtype;
      const af = ai === 0 ? atkC.a1Flags : atkC.a2Flags;
      const ad = ai === 0 ? atkC.a1Dmg : atkC.a2Dmg;
      const ao1 = ai === 0 ? atkC.a1Op1 : atkC.a2Op1;
      const av1 = ai === 0 ? atkC.a1Val1 : atkC.a2Val1;
      const aaux = ai === 0 ? atkC.a1Aux : atkC.a2Aux;
      const { rawD, isSpecial } = evalLiveAttackDmgV3(session, side, foe, ac, aec, aet, ad, ao1, av1, aaux);
      const { modNet } = calcPassiveDmgMods(session, side, foe, af, rawD);
      const estDmg = isSpecial ? rawD : (rawD > 0 ? Math.max(0, rawD + modNet) : 0);

      let targetSlots = null;
      if (ao1 === 8) {
        const b0 = av1 & 0xff;
        if (b0 === 2 || b0 === 3 || b0 === 4) {
          targetSlots = [0, 1, 2, 3].filter((k) => {
            if (!board[foe][k].occ) return false;
            if (b0 === 3 && k === 0) return false;
            if (b0 === 4 && board[foe][k].hp >= board[foe][k].maxHp) return false;
            if (k > 0 && benchDmgBlocked(board, foe, k, true, stadium, turn)) return false;
            return true;
          });
          if ((b0 === 3 || b0 === 4) && targetSlots.length === 0) continue;
        }
      }

      const rawAtkMeta = atkC.card?.attacks?.[ai];
      actions.push({
        kind: 'attack',
        key: `atk:${ai}`,
        atkIdx: ai,
        name: rawAtkMeta?.name || `招式 ${ai + 1}`,
        rawDmgText: rawAtkMeta?.damage || '',
        rawD,
        estDmg,
        isSpecial,
        ao1,
        av1,
        ao2: ai === 0 ? atkC.a1Op2 : atkC.a2Op2,
        av2: ai === 0 ? atkC.a1Val2 : atkC.a2Val2,
        af,
        activeExBlocked,
        targets: targetSlots,
        label: `攻擊：${rawAtkMeta?.name || `招式 ${ai + 1}`}`
      });
    }
  }

  // 8. End Turn (always available during active turn)
  actions.push({ kind: 'end_turn', key: 'end_turn', label: '結束回合' });
  return actions;
}

export function scoreActionForSide(session, side, action, weights = session.aiWeights) {
  const w = (i) => Math.round(Number(weights[i] || 0) * 1024);
  const { board, hands, stadium, turn, points } = session;
  const foe = 1 - side;
  switch (action.kind) {
    case 'end_turn': return w(0);
    case 'place_basic': {
      const c = action.card;
      let sc = w(2) + ((((c.powerQ * w(3)) >> 10) * 15) / 100 | 0) + (((c.bonusQ * 35) / 100) | 0);
      if (c.abOp === 6 && c.abVal === 1) {
        const totE = board[side].reduce((a, x) => a + (x.occ ? x.energy : 0), 0);
        if (totE >= 2) sc += w(13) + w(14);
      }
      return sc;
    }
    case 'evolve': {
      const c = action.card;
      const pShift = action.boardSlot === 0 ? c.powerQ : (c.powerQ >> 1);
      return w(4) + ((pShift * w(5)) >> 10) + (((c.bonusQ * 45) / 100) | 0);
    }
    case 'ability': {
      const op = action.abOp, val = action.abVal;
      let extra = 0;
      if (op === 3) extra = val === 3 ? w(15) : val === 4 ? (turn === 1 ? w(15) : ((w(15) >> 1) - (w(9) >> 2))) : (w(15) >> 1);
      else if (op === 4) extra = w(14) >> 1;
      else if (op === 8) extra = ((w(21) * 35) / 100) | 0;
      else if (op === 12) extra = w(10) >> 1;
      else if (op === 14) extra = w(20) >> 1;
      else if (op === 16) extra = [1, 5, 6, 7].includes(val) ? (w(18) >> 1) : w(14);
      else if (op === 19) {
        if ([6, 7, 8, 9, 10, 19].includes(val)) extra = w(8);
        else if (val >= 11 && val <= 16) extra = w(12) >> 1;
        else extra = w(19) >> 1;
      }
      return w(6) + extra + (((action.card.bonusQ * 35) / 100) | 0);
    }
    case 'trainer': {
      const c = action.card;
      let sc = w(7) + (((c.bonusQ * 40) / 100) | 0);
      if (c.trnKind === 1) sc += (((5120 / (5 + hands[side].length)) | 0) * w(8)) >> 10;
      else if (c.trnKind === 2) sc += ((w(20) * 35) / 50) | 0;
      else if (c.trnKind === 3) sc += (((w(19) * 45) + (w(21) * 25)) / 100) | 0;
      else if (c.trnKind === 4) sc += (((w(10) * 35) + (w(11) * 25)) / 100) | 0;
      else if (c.trnKind === 5) sc += w(20);
      else if (c.trnKind === 6) sc += w(14);
      else if (c.trnKind === 7) sc += w(6) >> 1;
      return sc;
    }
    case 'attach_energy': {
      const s = action.boardSlot;
      const bc = board[side][s].card;
      const maxC = (bc.a2Cost !== 255 && bc.a2Cost > bc.a1Cost) ? bc.a2Cost : (bc.a1Cost !== 255 ? bc.a1Cost : 1);
      const et = action.etype;
      const haveT = effTypedEnergy(board, side, s, et, stadium, turn);
      const reqT = cardMaxReqT(bc, et);
      const colorShortfall = haveT < reqT;
      const needB = effEnergy(board, side, s, stadium, turn) < maxC;
      const chipB = abActive(board, side, s, stadium, turn) && bc.abOp === 7 && bc.abVal < 100 && (bc.abTrnEtype === 255 || bc.abTrnEtype === et)
        ? (((w(21) * 45) / 100) | 0)
        : 0;
      const demandSc = colorShortfall ? (w(15) + (w(15) >> 1)) : needB ? w(15) : 0;
      return w(13) + (s === 0 ? w(14) : 0) + demandSc + chipB + ((bc.powerQ * w(16)) >> 10) + (((bc.bonusQ * 25) / 100) | 0);
    }
    case 'retreat': {
      const s = action.benchSlot;
      const foeDmg = board[foe][0].occ ? ((board[foe][0].card.powerQ * 100) >> 10) : 0;
      const activeExBlocked = board[side][0].occ && board[foe][0].occ && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 10 && isEx(board[side][0].card);
      const endgB = (board[side][0].hp <= foeDmg && board[side][s].hp > board[side][0].hp) || (activeExBlocked && !isEx(board[side][s].card));
      return w(17) + (endgB ? w(18) : 0);
    }
    case 'attack': {
      const ignEff = (action.af & AF_IGNORE_EFFECTS) !== 0;
      if (action.activeExBlocked && !ignEff && !action.isSpecial && ![8, 13, 18, 1].includes(action.ao1) && action.ao2 === 0) return -999999;
      if (action.rawD <= 0 && !action.isSpecial && action.ao1 === 0 && action.ao2 === 0) return -999999;
      const koB = board[foe][0].occ && action.estDmg >= board[foe][0].hp;
      const effB = (action.ao1 !== 0 || action.ao2 !== 0) ? w(12) : 0;
      const snipeB = (action.ao1 === 8 || action.ao2 === 8) ? (w(21) >> 1) : 0;
      const hasDisc = action.ao1 === 10 || action.ao2 === 10;
      const heavyRec = (action.ao1 === 9 && (action.av1 & 0xff) >= 40) || (action.ao2 === 9 && (action.av2 & 0xff) >= 40);
      const pen = hasDisc && !koB ? Math.max(0, w(15) >> 2) : (heavyRec && board[side][0].hp <= 50 ? (w(11) >> 1) : 0);
      const actC = board[side][0].card;
      return w(9) + (((action.estDmg * w(10)) / 100) | 0) + (koB ? w(11) : 0) + effB + snipeB + (((actC.bonusQ * 40) / 100) | 0) - pen;
    }
    default: return -999999;
  }
}

export function getRecommendedAction(session, side = session.cur, weights = session.playerWeights) {
  const actions = getLegalActions(session, side);
  let best = null;
  let bestScore = -1e15;
  for (const act of actions) {
    const sc = scoreActionForSide(session, side, act, weights);
    if (sc > bestScore) { bestScore = sc; best = act; }
  }
  return best;
}

function applyEvolutionToSlot(session, side, slotIdx, evoCard) {
  const sl = session.board[side][slotIdx];
  const dmgTaken = Math.max(0, sl.maxHp - sl.hp);
  const bhp = toolHpBonus(sl.tool, evoCard) + toolHpBonus(sl.tool2, evoCard);
  let extraAbHp = 0;
  if (hasType(evoCard, 0)) {
    for (let k = 0; k < 4; k++) {
      if (abActive(session.board, side, k, session.stadium, session.turn) && session.board[side][k].card.abOp === 18 && session.board[side][k].card.abVal === 20) {
        extraAbHp += 20;
      }
    }
  }
  if (evoCard.abOp === 18 && evoCard.abVal === 99) {
    const cntHp = evoCard.abTrnEtype < 8 ? eCnt(sl.ePack, evoCard.abTrnEtype) : sl.energy;
    extraAbHp += cntHp * 30;
  }
  const prevName = sl.card.name;
  sl.card = evoCard;
  sl.maxHp = evoCard.hp + bhp + extraAbHp;
  sl.hp = Math.max(10, sl.maxHp - dmgTaken);
  sl.status &= ~(ST_SPECIAL_MASK | ST_CANT_RETREAT | ST_CANT_ATK_SELF | ST_CANT_ATK_OPP | ST_CANT_USE_A1 | ST_CANT_USE_A2 | ST_OPP_MISS_FLIP | ST_PERM_MISS_FLIP | ST_NO_ABILITY | ST_NO_ENERGY_ATTACH | ST_ATTACH_SLEEP | ST_RETREAT_TRAP);
  sl.weaken = 0;
  sl.costTax = 0;
  sl.retreatTax = 0;
  sl.nextAtkMod = 0;
  sl.stackBoost = 0;
  sl.turnPlaced = session.turn;
  session.abilityUsedMask &= ~(1 << slotIdx);
  pushLog(session, side, `${side === 0 ? '你' : 'AI '}將「${prevName}」進化成「${evoCard.name}」！`, 'evolve');

  if (evoCard.abOp === 18 && evoCard.abVal === 20) {
    for (let k = 0; k < 4; k++) {
      if (session.board[side][k].occ && hasType(session.board[side][k].card, 0)) {
        session.board[side][k].maxHp += 20;
        session.board[side][k].hp += 20;
      }
    }
  }

  const foe = 1 - side;
  const healBlocked = healingBlocked(session.board);
  if (evoCard.abOp === 5) {
    const v = evoCard.abVal;
    if (v === 1 && session.board[side][0].occ && hasType(session.board[side][0].card, 1)) {
      slotAddE(session.board[side][0], evoCard.abTrnEtype, 1);
      pushLog(session, side, `進化特性為戰鬥場附著 1 顆[${ENERGY_ZH[evoCard.abTrnEtype] || '火'}]能量`, 'ability');
    } else if (v === 2) { drawOne(session, side); drawOne(session, side); }
    else if (v === 3) {
      const bs = [1, 2, 3].find((k) => !session.board[side][k].occ);
      if (bs !== undefined) {
        const li = session.libs[side].findIndex((x) => x.isPokemon === 1 && x.stage === 1 && evoGroupMatches(evoCard, x));
        if (li >= 0) {
          const [cloneC] = session.libs[side].splice(li, 1);
          session.board[side][bs] = { ...makeEmptySlot(), occ: true, card: cloneC, hp: cloneC.hp, maxHp: cloneC.hp, turnPlaced: session.turn };
        }
      }
    } else if (v === 4 || v === 5) {
      const dAmt = v === 5 ? 30 : 20;
      if (session.board[foe][0].occ) {
        session.board[foe][0].hp -= dAmt;
        handleActiveKo(session, foe, side, false, 0);
      }
    } else if (v === 6) {
      shuffleHandIntoDeck(session, foe);
      const want = Math.max(1, 3 - session.points[foe]);
      for (let k = 0; k < want; k++) drawOne(session, foe, true);
    } else if (v === 8 && session.board[foe][0].occ && session.rng.flipCoin(session)) {
      applyStatus(session.board, foe, 0, ST_PARALYZE, session.stadium, session.turn, false);
    } else if (v === 9) {
      let checked = 0;
      while (checked < 4 && session.libs[side].length > checked) {
        const idx = session.libs[side].length - 1 - checked;
        const top = session.libs[side][idx];
        if (isItem(top) && session.hands[side].length < 12) {
          session.libs[side].splice(idx, 1);
          session.hands[side].push(top);
        } else checked++;
      }
    } else if (v === 10 && session.board[foe][0].occ && session.board[foe][0].energy > 0) {
      slotRemAnyE(session.board[foe][0], 1, 0); session.energyDiscarded[foe] = 1;
    } else if (v === 12 && !healBlocked) {
      const ts = [0, 1, 2, 3].find((s) => session.board[side][s].occ && hasType(session.board[side][s].card, 2) && session.board[side][s].hp < session.board[side][s].maxHp);
      if (ts !== undefined) session.board[side][ts].hp = Math.min(session.board[side][ts].maxHp, session.board[side][ts].hp + 60);
    } else if (v === 13) applyStatus(session.board, foe, 0, ST_POISON | ST_BURN, session.stadium, session.turn, false);
    else if (v === 14 && session.board[foe][0].occ && session.board[foe][0].energy > 0) {
      slotMoveTypedE(session.board[foe][0], session.board[side][slotIdx], 255, 1);
    } else if (v === 15) session.board[side][slotIdx].status |= ST_INVULN;
  }
}

export function applyPlayAction(session, side, action) {
  if (!action || session.phase === 'finished') return { endedTurn: false };
  const foe = 1 - side;
  const { board, hands, libs } = session;
  const healBlocked = healingBlocked(board);
  let endTurnNow = false;

  switch (action.kind) {
    case 'end_turn': {
      endTurnNow = true;
      break;
    }
    case 'place_basic': {
      const hi = hands[side].findIndex((x) => x.uid === action.uid);
      if (hi < 0 || board[side][action.benchSlot].occ) break;
      const [c] = hands[side].splice(hi, 1);
      let bonusHp = (session.stadium === 3 && c.stage === 0) ? 20 : 0;
      if (hasType(c, 0)) {
        for (let k = 0; k < 4; k++) {
          if (abActive(board, side, k, session.stadium, session.turn) && board[side][k].card.abOp === 18 && board[side][k].card.abVal === 20) bonusHp += 20;
        }
      }
      board[side][action.benchSlot] = { ...makeEmptySlot(), occ: true, card: c, hp: c.hp + bonusHp, maxHp: c.hp + bonusHp, turnPlaced: session.turn };
      pushLog(session, side, `${side === 0 ? '你' : 'AI '}將「${c.name}」放上備戰區`, 'bench');
      if (abActive(board, side, action.benchSlot, session.stadium, session.turn) && c.abOp === 6) {
        if (c.abVal === 1) {
          const wallingEx = board[side][0].occ && abActive(board, side, 0, session.stadium, session.turn) && board[side][0].card.abOp === 10 && board[foe][0].occ && isEx(board[foe][0].card);
          const totE = board[side].reduce((a, x, k) => a + (x.occ && k !== action.benchSlot ? x.energy : 0), 0);
          const needE = c.a1Cost !== 255 ? Math.max(2, c.a1Cost) : 3;
          if (!wallingEx && totE >= needE) {
            for (let k = 0; k < 4; k++) if (board[side][k].occ && k !== action.benchSlot) slotMoveAllE(board[side][k], board[side][action.benchSlot]);
            swapActiveWithBench(board, side, action.benchSlot);
            pushLog(session, side, `「${c.name}」聚集場上能量直接出戰！`, 'ability');
          }
        } else if (c.abVal === 2 && countBench(board[foe]) > 0) {
          const pick = bestBenchPromote(board[foe]);
          if (pick > 0) swapActiveWithBench(board, foe, pick);
        } else if (c.abVal === 3 && !healBlocked && board[side][0].occ && hasType(board[side][0].card, 0)) {
          board[side][0].hp = Math.min(board[side][0].maxHp, board[side][0].hp + 20);
        }
      }
      break;
    }
    case 'evolve': {
      const hi = hands[side].findIndex((x) => x.uid === action.uid);
      if (hi < 0 || !board[side][action.boardSlot].occ) break;
      const [c] = hands[side].splice(hi, 1);
      applyEvolutionToSlot(session, side, action.boardSlot, c);
      break;
    }
    case 'ability': {
      const sl = board[side][action.boardSlot];
      if (!sl?.occ) break;
      const ac = sl.card;
      if (action.abOp === 99 && isFossil(ac)) {
        recordDiscardCard(session, ac, side);
        if (action.boardSlot === 0) {
          const prom = action.targetSlot > 0 ? action.targetSlot : bestBenchPromote(board[side]);
          if (prom > 0 && board[side][prom]?.occ) {
            board[side][0] = board[side][prom];
            board[side][prom] = makeEmptySlot();
            board[side][0].status &= ~ST_HAS_ATTACKED;
          } else {
            board[side][0] = makeEmptySlot();
          }
        } else {
          board[side][action.boardSlot] = makeEmptySlot();
        }
        pushLog(session, side, `捨棄了場上的化石「${ac.name}」`, 'effect');
        break;
      }
      const op = ac.abOp, val = ac.abVal, et = ac.abTrnEtype;
      const unlimitedAbility = side === 0 && ((op === 16 && val === 3) || (op === 14 && ((val >>> 8) & 0xff) === 5));
      if (!unlimitedAbility) session.abilityUsedMask |= (1 << action.boardSlot);
      pushLog(session, side, `${side === 0 ? '你' : 'AI '}發動「${ac.name}」特性`, 'ability');
      if (op === 3) {
        if (val === 1) slotAddE(sl, et, 1);
        else if (val === 2) { slotAddE(sl, et, 1); sl.hp = Math.max(10, sl.hp - 20); }
        else if (val === 3) { slotAddE(sl, et, 2); sl.hp = Math.max(10, sl.hp - 30); }
        else if (val === 4) { slotAddE(sl, et, 1); endTurnNow = true; pushLog(session, side, '「破空咆哮」附著 [超] 能量後直接結束回合', 'ability'); }
      } else if (op === 4) {
        if (val === 2 && board[side][0].occ) slotAddE(board[side][0], pickNeededEtype(board[side][0], session.deckEmask[side]), 1);
        else if (val === 3) {
          const tSlot = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((k) => board[side][k].occ && hasType(board[side][k].card, 0));
          if (tSlot != null && board[side][tSlot]?.occ) slotAddE(board[side][tSlot], 0, 1);
        } else if (board[side][0].occ && (et >= 8 || hasType(board[side][0].card, et))) {
          slotAddE(board[side][0], et, 1);
        }
      } else if (op === 8) {
        const dmgS = val & 0xff;
        const activeOnly = ((val >>> 8) & 0xff) !== 0;
        let ts = action.targetSlot;
        if (ts == null) {
          ts = 0;
          if (!activeOnly) {
            for (let s = 1; s < 4; s++) {
              if (board[foe][s].occ && !benchDmgBlocked(board, foe, s, false, session.stadium, session.turn)
                && (!board[foe][ts].occ || board[foe][s].hp < board[foe][ts].hp)) ts = s;
            }
          }
        }
        if (board[foe][ts]?.occ && !benchDmgBlocked(board, foe, ts, false, session.stadium, session.turn)) {
          board[foe][ts].hp -= dmgS;
          pushLog(session, side, `特性對「${board[foe][ts].card.name}」造成 ${dmgS} 點傷害`, 'ability');
          if (ts === 0) handleActiveKo(session, foe, side, false, 0);
          else handleBenchKo(session, foe, side, ts, false);
        }
      } else if (op === 12 && slotRemTypedE(sl, 1, 1) > 0) {
        session.energyDiscarded[side] = 1; session.dmgBoost += 50;
      } else if (op === 14) {
        const amt = val & 0xff, mode = (val >>> 8) & 0xff;
        if (mode === 0 && !healBlocked && board[side][0].occ) {
          board[side][0].hp = Math.min(board[side][0].maxHp, board[side][0].hp + amt);
        } else if (mode === 1 && !healBlocked) {
          const ts = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((k) => board[side][k].occ && board[side][k].hp < board[side][k].maxHp);
          if (ts != null && board[side][ts]?.occ) board[side][ts].hp = Math.min(board[side][ts].maxHp, board[side][ts].hp + amt);
        } else if (mode === 2 && !healBlocked) {
          const tf = (val >>> 16) & 0xff;
          for (let s = 0; s < 4; s++) if (board[side][s].occ && (tf === 255 || hasType(board[side][s].card, tf))) board[side][s].hp = Math.min(board[side][s].maxHp, board[side][s].hp + amt);
        } else if (mode === 3 && !healBlocked) {
          const ts = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((k) => board[side][k].occ && isEx(board[side][k].card) && board[side][k].energy > 0 && board[side][k].hp < board[side][k].maxHp);
          if (ts != null && board[side][ts]?.occ && board[side][ts].energy > 0) {
            board[side][ts].hp = Math.min(board[side][ts].maxHp, board[side][ts].hp + 60);
            slotRemAnyE(board[side][ts], 1, board[side][ts].card.a1Ecost | board[side][ts].card.a2Ecost);
            session.energyDiscarded[side] = 1;
          }
        } else if (mode === 4 && board[side][0].occ && action.boardSlot > 0) {
          const mv = Math.max(0, Math.min(board[side][0].maxHp - board[side][0].hp, 30, sl.hp - 10));
          board[side][0].hp += mv; sl.hp -= mv;
        } else if (mode === 5) {
          const ts = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((k) => k !== action.boardSlot && board[side][k].occ && board[side][k].hp < board[side][k].maxHp);
          if (ts != null && ts !== action.boardSlot && board[side][ts]?.occ) {
            const mv = Math.max(0, Math.min(board[side][ts].maxHp - board[side][ts].hp, sl.hp - 10));
            board[side][ts].hp += mv; sl.hp -= mv;
          }
        } else if (mode === 6 && board[side][0].occ) board[side][0].status &= ~ST_SPECIAL_MASK;
      } else if (op === 16) {
        if (val === 1) {
          if (action.boardSlot > 0 && board[side][action.boardSlot]?.occ) swapActiveWithBench(board, side, action.boardSlot);
        } else if ([5, 6, 7].includes(val)) {
          const prom = action.targetSlot > 0 ? action.targetSlot : [1, 2, 3].find((bs) => board[side][bs].occ && (val !== 5 || isUb(board[side][bs].card)));
          if (prom && prom > 0 && board[side][prom]?.occ) swapActiveWithBench(board, side, prom);
        } else if (val === 2) {
          for (let bs = 1; bs < 4; bs++) {
            if (board[side][bs].occ && hasType(board[side][bs].card, 4) && eCnt(board[side][bs].ePack, 4) > 0) {
              slotMoveTypedE(board[side][bs], board[side][0], 4, 99); break;
            }
          }
        } else if (val === 3 && board[side][0].occ && hasType(board[side][0].card, 2)) {
          const srcBs = action.targetSlot > 0 ? action.targetSlot : [1, 2, 3].find((bs) => board[side][bs].occ && hasType(board[side][bs].card, 2) && eCnt(board[side][bs].ePack, 2) > 0);
          if (srcBs && board[side][srcBs]?.occ && eCnt(board[side][srcBs].ePack, 2) > 0) slotMoveTypedE(board[side][srcBs], board[side][0], 2, 1);
        } else if (val === 4) {
          for (let k = 0; k < 4; k++) if (k !== action.boardSlot && board[side][k].occ && eCnt(board[side][k].ePack, 6) > 0) slotMoveTypedE(board[side][k], sl, 6, 99);
        }
      } else if (op === 19) {
        if (val === 1 || val === 4 || (val === 5 && session.rng.flipCoin(session))) {
          const pick = bestBenchPromote(board[foe]);
          if (pick > 0) swapActiveWithBench(board, foe, pick);
        } else if (val === 2) {
          const p = [1, 2, 3].find((bs) => board[foe][bs].occ && board[foe][bs].hp < board[foe][bs].maxHp);
          if (p) swapActiveWithBench(board, foe, p);
        } else if (val === 3) {
          const p = [1, 2, 3].find((bs) => board[foe][bs].occ && board[foe][bs].card.stage === 0);
          if (p) swapActiveWithBench(board, foe, p);
        } else if (val === 6) searchDeckToHand(session, side, 1);
        else if (val === 7) searchDeckToHand(session, side, 6);
        else if (val === 8 || val === 19) drawOne(session, side);
        else if (val === 9 && hands[side].length > 0) { hands[side].pop(); drawOne(session, side); }
        else if (val === 11) applyStatus(board, foe, 0, ST_POISON, session.stadium, session.turn, false);
        else if (val === 12) applyStatus(board, foe, 0, ST_BURN, session.stadium, session.turn, false);
        else if (val === 13 && session.rng.flipCoin(session)) applyStatus(board, foe, 0, ST_SLEEP, session.stadium, session.turn, false);
        else if (val === 14 && session.rng.flipCoin(session)) applyStatus(board, foe, 0, ST_POISON, session.stadium, session.turn, false);
        else if (val === 15) applyStatus(board, foe, 0, ST_CONFUSE, session.stadium, session.turn, false);
        else if (val === 16) applyStatus(board, foe, 0, [ST_BURN, ST_CONFUSE, ST_POISON][session.rng.nextU32() % 3], session.stadium, session.turn, false);
        else if (val === 17 && libs[foe].length > 0) libs[foe].pop();
        else if (val === 18 && board[foe][0].occ) {
          const hb = toolHpBonus(board[foe][0].tool, board[foe][0].card) + toolHpBonus(board[foe][0].tool2, board[foe][0].card);
          board[foe][0].tool = 0; board[foe][0].tool2 = 0;
          board[foe][0].toolName1 = ''; board[foe][0].toolName2 = '';
          if (hb > 0) { board[foe][0].maxHp = Math.max(10, board[foe][0].maxHp - hb); board[foe][0].hp = Math.min(board[foe][0].hp, board[foe][0].maxHp); }
          recordDiscardCard(session, ac, side);
          board[side][action.boardSlot] = makeEmptySlot();
        } else if (val === 20) {
          if (ac.name.includes('變隱龍') && hands[foe].length > 0) {
            const seenCard = hands[foe][session.rng.nextU32() % hands[foe].length];
            pushLog(session, side, `查看了對手手牌：「${seenCard.name}」`, 'ability');
          } else {
            const topOwn = libs[side][libs[side].length - 1];
            const topFoe = libs[foe][libs[foe].length - 1];
            if (topOwn && !ac.name.includes('未知圖騰')) {
              pushLog(session, side, `查看了自己牌庫頂：「${topOwn.name}」`, 'ability');
            } else {
              const parts = [];
              if (topOwn) parts.push(`我方牌庫頂「${topOwn.name}」`);
              if (topFoe) parts.push(`對手牌庫頂「${topFoe.name}」`);
              if (parts.length) pushLog(session, side, `查看了 ${parts.join('、')}`, 'ability');
            }
          }
        }
      }
      break;
    }
    case 'trainer': {
      const hi = hands[side].findIndex((x) => x.uid === action.uid);
      if (hi < 0) break;
      const [c] = hands[side].splice(hi, 1);
      if (isSupporter(c)) session.supporterUsed = true;
      const deferredDiscard = c.trnKind === 2 && c.trnSub === 8;
      if (!isTool(c) && !isStadium(c) && !deferredDiscard) recordDiscardCard(session, c, side);
      pushLog(session, side, `${side === 0 ? '你' : 'AI '}使用了「${c.name}」`, 'trainer');

      let hasGholdengo = false;
      if (!session.gholdengoUsed) {
        hasGholdengo = board[side].some((x, s) => abActive(board, side, s, session.stadium, session.turn) && x.card.abOp === 15 && x.card.abVal === (12 | (1 << 8)));
      }
      const flipTrnCoin = () => {
        let h = session.rng.flipCoin(session);
        if (!h && hasGholdengo) { session.gholdengoUsed = true; hasGholdengo = false; h = session.rng.flipCoin(session); }
        return h;
      };

      const sub = c.trnSub;
      if (c.trnKind === 1) {
        if (sub === 1) for (let k = 0; k < Math.max(1, Math.min(3, c.trnVal)); k++) drawOne(session, side);
        else if (sub === 2) { const f = searchDeckToHand(session, side, 0); if (f) pushLog(session, side, side === 0 ? `找到基礎寶可夢「${f.name}」` : 'AI 檢索到 1 隻基礎寶可夢', 'trainer'); }
        else if (sub === 3) { const want = hands[foe].length; shuffleHandIntoDeck(session, side); for (let k = 0; k < want; k++) drawOne(session, side, true); }
        else if (sub === 4) { const mn = hands[side].length, fn = hands[foe].length; shuffleHandIntoDeck(session, side); shuffleHandIntoDeck(session, foe); for (let k = 0; k < mn; k++) drawOne(session, side, true); for (let k = 0; k < fn; k++) drawOne(session, foe, true); }
        else if (sub === 5) {
          let got = 0;
          for (let k = 0; k < Math.max(1, Math.min(2, c.trnVal)); k++) if (searchDeckToHand(session, side, 1)) got++;
          for (let k = 0; k < got; k++) {
            const pi = hands[side].findIndex((x) => x.isPokemon === 1);
            if (pi >= 0 && libs[side].length < 20) libs[side].unshift(hands[side].splice(pi, 1)[0]);
          }
        } else if (sub === 6) { searchDeckToHand(session, side, 2); searchDeckToHand(session, side, 2); }
        else if (sub === 7) searchDeckToHand(session, side, 3);
        else if (sub === 8) searchDeckToHand(session, side, 4);
        else if (sub === 9 || sub === 23) drawOne(session, side);
        else if (sub === 10) searchDeckToHand(session, side, flipTrnCoin() ? 5 : 6);
        else if (sub === 11 && flipTrnCoin()) searchDeckToHand(session, side, 5);
        else if (sub === 12) {
          const mc = board.reduce((a, sd) => a + sd.filter((x) => x.occ && isMega(x.card)).length, 0);
          for (let k = 0; k < mc; k++) drawOne(session, side);
        } else if (sub === 13) searchDeckToHand(session, side, 7);
        else if (sub === 14 || sub === 15 || sub === 16) {
          let skip = 0;
          for (let k = 0; k < 4 && libs[side].length > skip; k++) {
            const idx = libs[side].length - 1 - skip;
            const top = libs[side][idx];
            const ok = sub === 14 ? (top.isPokemon === 1 && top.stage === 1) : sub === 15 ? isTool(top) : hasPuppy(top);
            if (ok && hands[side].length < 12) { libs[side].splice(idx, 1); hands[side].push(top); }
            else skip++;
          }
        } else if (sub === 17 && libs[side].length > 0) {
          const top = libs[side][libs[side].length - 1];
          if (top.isPokemon === 1 && hasType(top, 4) && hands[side].length < 12) hands[side].push(libs[side].pop());
        } else if (sub === 18) for (let k = 0; k < Math.max(1, Math.min(2, c.trnVal)); k++) searchDeckToHand(session, side, 10, c.trnH1, c.trnH2);
        else if (sub === 19) for (let k = 0; k < 5 && session.rng.flipCoin(session); k++) searchDeckToHand(session, side, 11);
        else if (sub === 20) {
          const wantN = c.trnVal === 3 ? [0, 1, 2].filter(() => session.rng.flipCoin(session)).length : 1;
          let got = 0;
          for (const rc of session.originDecks[side]) {
            if (got >= wantN || hands[side].length >= 12) break;
            const ok = c.trnVal === 1 ? (rc.isPokemon === 1 && rc.stage === 0 && !isFossil(rc)) : (rc.isPokemon === 1 && hasType(rc, 2) && (c.trnVal === 3 || rc.stage === 0));
            if (ok) { hands[side].push({ ...rc, uid: 1000 + session.logSeq * 10 + got }); got++; }
          }
        } else if (sub === 21) {
          const found = session.originDecks[foe].find((x) => isItem(x));
          if (found && hands[side].length < 12) hands[side].push({ ...found, uid: 1000 + session.logSeq * 10 + 9 });
        } else if (sub === 22) {
          for (let k = 0; k < 2 && hands[side].length > 0; k++) { if (libs[side].length < 20) libs[side].unshift(hands[side].pop()); }
          drawOne(session, side);
        }
      } else if (c.trnKind === 2) {
        if (sub === 3 && !healBlocked) {
          for (let s = 0; s < 4; s++) if (board[side][s].occ && eCnt(board[side][s].ePack, 2) > 0) board[side][s].hp = Math.min(board[side][s].maxHp, board[side][s].hp + 40);
        } else if (sub === 6 && board[side][0].occ) board[side][0].status &= ~ST_SPECIAL_MASK;
        else if (sub === 7 && board[side][0].occ) { if (!healBlocked) board[side][0].hp = Math.min(board[side][0].maxHp, board[side][0].hp + 10); board[side][0].status &= ~ST_SPECIAL_MASK; }
        else if (sub === 8) {
          if (!healBlocked && board[side][0].occ) {
            board[side][0].hp = Math.min(board[side][0].maxHp, board[side][0].hp + 20);
          }
          if (flipTrnCoin() && hands[side].length < 12) {
            hands[side].push(c);
            pushLog(session, side, `「${c.name}」擲出正面，放回手牌！`, 'trainer');
          } else {
            recordDiscardCard(session, c, side);
          }
        } else if (sub === 9 && !healBlocked && board[side][0].occ) {
          let h = 0;
          for (let k = 0; k < 6 && session.rng.flipCoin(session); k++) h += 20;
          if (h > 0) board[side][0].hp = Math.min(board[side][0].maxHp, board[side][0].hp + h);
        } else if (sub === 15) {
          const anyDmg = board[side].some((x) => x.occ && isEeveeEvo(x.card) && x.hp < x.maxHp);
          if (anyDmg && !healBlocked) {
            for (let s = 0; s < 4; s++) if (board[side][s].occ && isEeveeEvo(board[side][s].card)) board[side][s].hp = Math.min(board[side][s].maxHp, board[side][s].hp + 20);
          } else session.eeveeBoost += 10;
        } else if (sub === 16) {
          for (let s = 0; s < 4; s++) {
            if (board[side][s].occ && board[side][s].hp < board[side][s].maxHp && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2)) {
              const mv = Math.min(40, board[side][s].maxHp - board[side][s].hp);
              board[side][s].hp += mv;
              if (board[foe][0].occ) { board[foe][0].hp -= mv; handleActiveKo(session, foe, side, false, 0); }
              break;
            }
          }
        } else {
          let tgt = action.targetSlot;
          if (tgt == null) {
            let bestMiss = -1;
            for (let s = 0; s < 4; s++) {
              if (!board[side][s].occ) continue;
              const sc = board[side][s].card;
              const ok = sub === 2 ? hasType(sc, c.trnCond - 1) : sub === 4 ? sc.stage === 2 : sub === 10 ? board[side][s].energy > 0 : sub === 11 ? (hasType(sc, 4) && eCnt(board[side][s].ePack, 4) >= 2) : (sub >= 12 && sub <= 14 ? matchesTrnHashes(sc, c.trnH1, c.trnH2) : true);
              if (ok) {
                const miss = board[side][s].maxHp - board[side][s].hp;
                if (miss > bestMiss) { bestMiss = miss; tgt = s; }
              }
            }
          }
          if (tgt != null && board[side][tgt]?.occ) {
            if (!healBlocked) {
              const h = Math.min(c.trnVal || 20, board[side][tgt].maxHp);
              board[side][tgt].hp = Math.min(board[side][tgt].maxHp, board[side][tgt].hp + h);
              if (sub === 10) { slotRemAnyE(board[side][tgt], 1, board[side][tgt].card.a1Ecost | board[side][tgt].card.a2Ecost); session.energyDiscarded[side] = 1; }
              else if (sub === 11) { slotRemTypedE(board[side][tgt], 4, 2); session.energyDiscarded[side] = 1; }
              else if (sub === 12) { if (board[side][tgt].energy > 0) session.energyDiscarded[side] = 1; slotClearE(board[side][tgt]); }
              pushLog(session, side, `為「${board[side][tgt].card.name}」回復至 ${board[side][tgt].hp}/${board[side][tgt].maxHp} HP`, 'heal');
            }
            if (sub === 5) board[side][tgt].status &= ~ST_SPECIAL_MASK;
            else if (sub === 13) board[side][tgt].status &= ~(ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE);
          }
        }
      } else if (c.trnKind === 3) {
        if (sub === 1 || sub === 4) {
          if (side === 1 && countBench(board[0]) > 1) {
            session.pendingGust = { by: 1, cardName: c.name, options: [1, 2, 3].filter((bs) => board[0][bs].occ) };
          } else {
            const pick = bestBenchPromote(board[foe]);
            if (pick > 0) {
              swapActiveWithBench(board, foe, pick);
              pushLog(session, side, `${foe === 0 ? '你' : 'AI '}換上了「${board[foe][0].card.name}」`, 'switch');
            }
          }
        } else if (sub === 2 || sub === 3) {
          let pick = action.targetSlot;
          if (pick == null) {
            const cand = [1, 2, 3].filter((bs) => board[foe][bs].occ && (sub === 3 || board[foe][bs].hp < board[foe][bs].maxHp)).sort((a, b) => board[foe][a].hp - board[foe][b].hp);
            pick = cand[0] ?? -1;
          }
          if (pick > 0 && board[foe][pick]?.occ) {
            swapActiveWithBench(board, foe, pick);
            pushLog(session, side, `將對手的「${board[foe][0].card.name}」拉上戰鬥場！`, 'switch');
          }
        } else if (sub === 5 || sub === 6) {
          shuffleHandIntoDeck(session, foe);
          const want = sub === 5 ? 3 : Math.max(1, 3 - session.points[foe]);
          for (let k = 0; k < want; k++) drawOne(session, foe, true);
        } else if (sub === 7) { while (hands[foe].length > 4) hands[foe].pop(); }
        else if (sub === 8) {
          const si = hands[foe].findIndex((x) => isSupporter(x));
          if (si >= 0 && libs[foe].length < 20) libs[foe].unshift(hands[foe].splice(si, 1)[0]);
        } else if (sub === 9 && hands[foe].length > 0) {
          const ri = session.rng.nextU32() % hands[foe].length;
          if (libs[foe].length < 20) libs[foe].unshift(hands[foe].splice(ri, 1)[0]);
        } else if (sub === 10 || sub === 11) {
          const sides = (sub === 11 || c.trnVal === 2) ? [foe, side] : [foe];
          let removedAny = false;
          for (const pp of sides) {
            for (let s = 0; s < 4; s++) {
              if (!board[pp][s].occ || toolCount(board[pp][s]) === 0) continue;
              const hb = toolHpBonus(board[pp][s].tool, board[pp][s].card) + toolHpBonus(board[pp][s].tool2, board[pp][s].card);
              board[pp][s].tool = 0; board[pp][s].tool2 = 0;
              board[pp][s].toolName1 = ''; board[pp][s].toolName2 = '';
              if (hb > 0) { board[pp][s].maxHp = Math.max(10, board[pp][s].maxHp - hb); board[pp][s].hp = Math.min(board[pp][s].hp, board[pp][s].maxHp); }
              removedAny = true;
              if (sub === 11) break;
            }
            if (sub === 11 && removedAny) break;
          }
          if (sub === 11 && !removedAny) {
            if (session.stadium === 3) {
              for (let pp = 0; pp < 2; pp++) for (let ss = 0; ss < 4; ss++) if (board[pp][ss].occ && board[pp][ss].card.stage === 0) { board[pp][ss].maxHp = Math.max(10, board[pp][ss].maxHp - 20); board[pp][ss].hp = Math.min(board[pp][ss].hp, board[pp][ss].maxHp); }
            }
            session.stadium = 0; session.stadiumName = ''; session.stadiumCardId = '';
          }
        } else if (sub === 12 && board[foe][0].occ && board[foe][0].energy > 0) {
          let disc = 0;
          if (c.trnVal === 99) for (let k = 0; k < 6 && board[foe][0].energy > 0 && session.rng.flipCoin(session); k++) disc += slotRemAnyE(board[foe][0], 1, 0);
          else if (c.trnVal === 2 && session.rng.flipCoin(session) && session.rng.flipCoin(session)) disc = slotRemAnyE(board[foe][0], 1, 0);
          else if (c.trnVal === 1 && c.abTrnEtype < 8) disc = slotRemTypedE(board[foe][0], c.abTrnEtype, 1);
          else if (c.trnVal !== 2) disc = slotRemAnyE(board[foe][0], 1, 0);
          if (disc > 0) { session.energyDiscarded[foe] = 1; pushLog(session, side, `丟棄了對手「${board[foe][0].card.name}」的 ${disc} 顆能量！`, 'effect'); }
        } else if (sub === 13 && board[foe][0].occ && board[foe][0].energy > 0) {
          slotRemAnyE(board[foe][0], 2, 0); session.energyDiscarded[foe] = 1;
        } else if (sub === 14) {
          const ts = [0, 1, 2, 3].find((s) => board[foe][s].occ && board[foe][s].card.abOp !== 0 && board[foe][s].energy > 0);
          if (ts != null) { slotRemAnyE(board[foe][ts], 1, 0); session.energyDiscarded[foe] = 1; }
        } else if (sub === 15) {
          applyStatus(board, foe, 0, ST_CONFUSE, session.stadium, session.turn, false);
          if (!session.rng.flipCoin(session)) applyStatus(board, side, 0, ST_CONFUSE, session.stadium, session.turn, false);
        } else if (sub === 16 && board[foe][0].occ) board[foe][0].retreatTax += 1;
        else if (sub === 19 && board[side][0].occ) {
          const bs = [1, 2, 3].find((s) => board[foe][s].occ && board[foe][s].energy > 0);
          if (bs) slotMoveTypedE(board[foe][bs], board[foe][0], 255, 1);
        } else if (sub === 20) {
          const ts = c.trnVal === 1 ? 0 : (action.targetSlot != null ? action.targetSlot : (action.targets?.[0] ?? 0));
          if (board[side][ts]?.occ) {
            const bounced = board[side][ts].card;
            if (board[side][ts].energy > 0) session.energyDiscarded[side] = 1;
            board[side][ts] = makeEmptySlot();
            if (ts === 0) {
              const prom = bestBenchPromote(board[side]);
              if (prom > 0) { board[side][0] = board[side][prom]; board[side][prom] = makeEmptySlot(); board[side][0].status &= ~ST_HAS_ATTACKED; }
            }
            if (c.trnVal === 4) libs[side].unshift(bounced);
            else if (hands[side].length < 12) hands[side].push(bounced);
          }
        }
      } else if (c.trnKind === 4) {
        if (sub === 1) session.dmgBoost += c.trnVal;
        else if (sub === 2 || sub === 3) session.dmgBoostEx += c.trnVal;
        else if (sub === 4 || sub === 5) { session.namedBoost += c.trnVal; session.namedBoostH1 = c.trnH1; session.namedBoostH2 = c.trnH2; }
        else if (sub === 6) { session.teamShield[side] += c.trnVal; session.teamShieldType[side] = c.trnCond > 0 ? c.trnCond - 1 : 255; }
        else if (sub === 7) { session.teamShield[side] += 20; session.teamShieldType[side] = 254; }
        else if (sub === 8) for (let s = 0; s < 4; s++) if (board[side][s].occ && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2)) board[side][s].shield += 50;
        else if (sub === 9) for (let s = 0; s < 4; s++) if (board[side][s].occ && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2)) board[side][s].shieldEx += 100;
        else if (sub === 10) session.guaranteedHeads = true;
        else if (sub === 11) { session.irisActive = true; session.irisH1 = c.trnH1; }
        else if (sub === 12) for (let s = 0; s < 4; s++) if (board[side][s].occ && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2)) board[side][s].status |= ST_SURVIVE_10;
        else if (sub === 13) session.draydenBonus += 1;
      } else if (c.trnKind === 5) {
        const tv = c.trnVal;
        const tgtSlot = action.targetSlot != null ? action.targetSlot : (action.targets?.[0] ?? 0);
        const sl = board[side][tgtSlot];
        if (sl?.occ) {
          if (sl.tool === 0) { sl.tool = tv; sl.toolName1 = c.name; } else { sl.tool2 = tv; sl.toolName2 = c.name; }
          const hb = toolHpBonus(tv, sl.card);
          if (hb > 0) { sl.maxHp += hb; sl.hp += hb; }
          if (tv === 12 && hasType(sl.card, 7)) sl.status &= ~ST_SPECIAL_MASK;
          pushLog(session, side, `為「${sl.card.name}」裝備了「${c.name}」`, 'tool');
        }
      } else if (c.trnKind === 6) {
        if (sub === 1) {
          const pickPair = action.rareCandyPair || action.targets?.[0];
          if (pickPair) {
            const hi2 = hands[side].findIndex((x) => x.uid === pickPair.stage2Uid);
            if (hi2 >= 0 && board[side][pickPair.s]?.occ) {
              const [evc] = hands[side].splice(hi2, 1);
              applyEvolutionToSlot(session, side, pickPair.s, evc);
            }
          }
        } else if (sub === 2) {
          const tf = Math.max(0, c.trnCond - 1);
          const maxHpLim = c.trnVal > 0 ? c.trnVal : 999;
          const needPrevTurn = c.trnVal === 0;
          const candSlots = action.targetSlot != null ? [action.targetSlot] : [0, 1, 2, 3];
          let evolved = false;
          for (const s of candSlots) {
            if (!board[side][s]?.occ) continue;
            if (needPrevTurn && (session.sideTurns[side] < 2 || board[side][s].turnPlaced >= session.turn)) continue;
            const bc = board[side][s].card;
            if (!hasType(bc, tf) || board[side][s].maxHp > maxHpLim) continue;
            const matches = [];
            for (let li = 0; li < libs[side].length; li++) {
              const x = libs[side][li];
              if (x.isPokemon === 1 && x.stage === bc.stage + 1 && hasType(x, tf) && evoGroupMatches(x, bc)) matches.push(li);
            }
            if (matches.length > 0) {
              const pickLi = matches[session.rng.nextU32() % matches.length];
              const [evc] = libs[side].splice(pickLi, 1);
              applyEvolutionToSlot(session, side, s, evc);
              evolved = true;
              break;
            }
          }
          if (!evolved) pushLog(session, side, '牌庫中沒有可進化的寶可夢', 'trainer');
        } else if (sub === 3) session.retreatDiscount[side] += c.trnVal;
        else if (sub === 4) { const p = action.targetSlot > 0 ? action.targetSlot : bestBenchPromote(board[side]); if (p > 0 && board[side][p]?.occ) swapActiveWithBench(board, side, p); }
        else if (sub === 5) {
          let h = 0; for (let k = 0; k < 8 && session.rng.flipCoin(session); k++) h++;
          const ts = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((s) => board[side][s].occ && hasType(board[side][s].card, 2));
          if (h > 0 && ts != null && board[side][ts]?.occ) {
            slotAddE(board[side][ts], 2, h);
            pushLog(session, side, `小霞擲出 ${h} 次正面，附加 ${h} 顆[水]能量給「${board[side][ts].card.name}」！`, 'energy');
          } else pushLog(session, side, '小霞擲出反面，未附著能量', 'energy');
        } else if (sub === 6 && flipTrnCoin()) {
          const bs = [1, 2, 3].find((s) => board[side][s].occ && hasType(board[side][s].card, 3));
          if (bs) slotAddE(board[side][bs], 3, 1);
        } else if (sub === 7) { const s = [0, 1, 2, 3].find((k) => board[side][k].occ && board[side][k].card.stage === 2); if (s != null) slotAddE(board[side][s], 9, 1); }
        else if (sub === 8 && board[side][0].occ && hasType(board[side][0].card, 1)) slotAddE(board[side][0], 1, 1);
        else if (sub === 9) {
          const s = [0, 1, 2, 3].find((k) => board[side][k].occ && isUb(board[side][k].card));
          if (s != null) { slotAddE(board[side][s], pickNeededEtype(board[side][s], session.deckEmask[side]), 1); slotAddE(board[side][s], pickNeededEtype(board[side][s], session.deckEmask[side]), 1); }
        } else if (sub === 10) {
          for (let s = 0; s < 4; s++) if (board[side][s].occ && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2)) { slotAddE(board[side][s], 3, 2); break; }
        } else if (sub === 12 || sub === 13) {
          const et = sub === 13 ? 1 : c.abTrnEtype;
          const cnt = sub === 13 ? 2 : c.trnVal;
          for (let s = 0; s < 4; s++) if (board[side][s].occ && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2)) { slotAddE(board[side][s], et, cnt); if (sub === 13) break; }
          if (sub === 13) { endTurnNow = true; pushLog(session, side, '使用「卡奇」附能後直接結束回合', 'turn'); }
        } else if (sub === 14) {
          const mvEt = c.trnVal === 2 ? 250 : 255;
          const srcSlot = action.targetSlot != null ? action.targetSlot : [1, 2, 3].find((s) => board[side][s].occ && board[side][s].energy > 0 && (c.trnVal !== 2 || (eTypeMask(board[side][s].ePack) & 0x0e) !== 0));
          if (srcSlot && board[side][srcSlot]?.occ) slotMoveTypedE(board[side][srcSlot], board[side][0], mvEt, 1);
        } else if (sub === 15) {
          const mvEt = c.trnVal === 2 ? 255 : c.abTrnEtype;
          for (let s = 1; s < 4; s++) {
            if (!board[side][s].occ || board[side][s].energy === 0) continue;
            if (c.trnVal === 1 && mvEt === 4 && !hasType(board[side][s].card, 4)) continue;
            slotMoveTypedE(board[side][s], board[side][0], mvEt, 99);
            if (c.trnVal === 1 && mvEt === 4) break;
          }
        } else if (sub === 16) { session.barryDisc = 2; session.barryH1 = c.trnH1; session.barryH2 = c.trnH2; }
      } else if (c.trnKind === 7) {
        const newSt = c.trnVal;
        if (session.stadium === 3 && newSt !== 3) {
          for (let pp = 0; pp < 2; pp++) for (let ss = 0; ss < 4; ss++) if (board[pp][ss].occ && board[pp][ss].card.stage === 0) { board[pp][ss].maxHp = Math.max(10, board[pp][ss].maxHp - 20); board[pp][ss].hp = Math.min(board[pp][ss].hp, board[pp][ss].maxHp); }
        } else if (session.stadium !== 3 && newSt === 3) {
          for (let pp = 0; pp < 2; pp++) for (let ss = 0; ss < 4; ss++) if (board[pp][ss].occ && board[pp][ss].card.stage === 0) { board[pp][ss].maxHp += 20; board[pp][ss].hp += 20; }
        }
        session.stadium = newSt;
        session.stadiumName = c.name;
        session.stadiumCardId = c.cardId;
      } else if (c.trnKind === 8) {
        if (c.name.includes('窺手鏡')) {
          const names = hands[foe].map((x) => x.name).join('、');
          pushLog(session, side, hands[foe].length ? `查看對手手牌：${names}` : '對手手牌目前為空', 'trainer');
        } else if (c.name.includes('帥哥')) {
          const sups = libs[foe].filter((x) => isSupporter(x)).map((x) => x.name);
          pushLog(session, side, sups.length ? `對手牌庫的支援者：${sups.join('、')}` : '對手牌庫內沒有支援者卡', 'trainer');
        } else if (c.name.includes('松葉')) {
          const n = Math.max(1, board[side].filter((x) => x.occ && hasType(x.card, 4)).length);
          const top = libs[foe].slice(-n).reverse().map((x) => x.name);
          pushLog(session, side, top.length ? `查看對手牌庫上方 ${top.length} 張：${top.join('、')}` : '對手牌庫已空', 'trainer');
        } else if (c.name.includes('登山男')) {
          const n = Math.max(1, board[side].filter((x) => x.occ && hasType(x.card, 5)).length);
          const top = libs[side].slice(-n).reverse().map((x) => x.name);
          pushLog(session, side, top.length ? `查看我方牌庫上方 ${top.length} 張：${top.join('、')}` : '我方牌庫已空', 'trainer');
        } else {
          const n = c.name.includes('洛託姆') ? 1 : 3;
          const top = libs[side].slice(-n).reverse().map((x) => x.name);
          pushLog(session, side, top.length ? `查看牌庫上方 ${top.length} 張：${top.join('、')}` : '我方牌庫已空', 'trainer');
        }
      }
      break;
    }
    case 'attach_energy': {
      session.energyAttached = true;
      const sl = board[side][action.boardSlot];
      if (!sl?.occ) break;
      slotAddE(sl, action.etype, 1);
      pushLog(session, side, `${side === 0 ? '你' : 'AI '}為「${sl.card.name}」附著了 1 顆[${ENERGY_ZH[action.etype]}]能量`, 'energy');
      if (abActive(board, side, action.boardSlot, session.stadium, session.turn) && sl.card.abOp === 18 && sl.card.abVal === 99 && (sl.card.abTrnEtype === 255 || sl.card.abTrnEtype === action.etype)) {
        sl.maxHp += 30; sl.hp += 30;
      }
      if (action.boardSlot === 0 && (sl.status & ST_ATTACH_SLEEP)) applyStatus(board, side, 0, ST_SLEEP, session.stadium, session.turn, false);
      if (abActive(board, side, action.boardSlot, session.stadium, session.turn) && sl.card.abOp === 7 && (sl.card.abTrnEtype === 255 || sl.card.abTrnEtype === action.etype)) {
        const av = sl.card.abVal;
        if (av < 100 && board[foe][0].occ) {
          board[foe][0].hp -= av;
          pushLog(session, side, `「${sl.card.name}」特性造成對手戰鬥寶可夢 ${av} 點傷害！`, 'ability');
          handleActiveKo(session, foe, side, false, 0);
        } else if (av >= 100 && av < 200 && !healBlocked) {
          sl.hp = Math.min(sl.maxHp, sl.hp + (av - 100));
        } else if (av === 200 && action.boardSlot === 0) applyStatus(board, side, 0, ST_SLEEP, session.stadium, session.turn, false);
        else if (av === 201) {
          const li = libs[side].findIndex((evc) => evc.isPokemon === 1 && evc.stage === sl.card.stage + 1 && evoGroupMatches(evc, sl.card));
          if (li >= 0) applyEvolutionToSlot(session, side, action.boardSlot, libs[side].splice(li, 1)[0]);
        }
      }
      if (board[foe][0].occ && abActive(board, foe, 0, session.stadium, session.turn) && board[foe][0].card.abOp === 20) {
        const jdmg = board[foe][0].card.abVal;
        if (!benchDmgBlocked(board, side, action.boardSlot, false, session.stadium, session.turn)) {
          sl.hp -= jdmg;
          pushLog(session, foe, `對手「${board[foe][0].card.name}」特性對附能對象反擊 ${jdmg} 點傷害！`, 'ability');
          if (action.boardSlot === 0) handleActiveKo(session, side, foe, false, 0);
          else handleBenchKo(session, side, foe, action.boardSlot, false);
        }
      }
      break;
    }
    case 'retreat': {
      if (!board[side][action.benchSlot]?.occ) break;
      session.retreated = true;
      const oldName = board[side][0].card.name;
      const newName = board[side][action.benchSlot].card.name;
      const pay = Math.max(0, effRetreatCost(session, side));
      const hadTrap = (board[side][0].status & ST_RETREAT_TRAP) !== 0;
      if (pay > 0) {
        slotRemAnyE(board[side][0], pay, board[side][0].card.a1Ecost | board[side][0].card.a2Ecost);
        session.energyDiscarded[side] = 1;
      }
      swapActiveWithBench(board, side, action.benchSlot);
      pushLog(session, side, `${side === 0 ? '你' : 'AI '}花費 ${pay} 顆能量撤退「${oldName}」，換上「${newName}」`, 'retreat');
      if (hadTrap) {
        board[side][0].hp -= 40;
        handleActiveKo(session, side, foe, false, 0);
      }
      break;
    }
    case 'attack': {
      executeAttackAction(session, side, foe, action);
      endTurnNow = true;
      break;
    }
    default: break;
  }

  if (checkGameOutcome(session)) return { endedTurn: false };
  if (session.pendingEnergyPick || session.pendingGust || session.pendingPromoteSide != null) {
    if (endTurnNow) session.pendingEndTurnCheckup = true;
    if (session.pendingEnergyPick) session.phase = 'need_energy_pick';
    else if (session.pendingGust) session.phase = 'need_gust_pick';
    return { endedTurn: false };
  }
  if (endTurnNow) finishTurnCheckup(session);
  return { endedTurn: endTurnNow };
}

function executeAttackAction(session, cur, foe, action) {
  const { board, stadium, turn } = session;
  const healBlocked = healingBlocked(board);
  const atkSlot = board[cur][0];
  const atkC = atkSlot.card;
  const atkIdx = action.atkIdx;
  let ac = atkIdx === 0 ? atkC.a1Cost : atkC.a2Cost;
  let aec = atkIdx === 0 ? atkC.a1Ecost : atkC.a2Ecost;
  let aet = atkIdx === 0 ? atkC.a1EffEtype : atkC.a2EffEtype;
  let af = atkIdx === 0 ? atkC.a1Flags : atkC.a2Flags;
  let ad = atkIdx === 0 ? atkC.a1Dmg : atkC.a2Dmg;
  let ao1 = atkIdx === 0 ? atkC.a1Op1 : atkC.a2Op1;
  let av1 = atkIdx === 0 ? atkC.a1Val1 : atkC.a2Val1;
  let ao2 = atkIdx === 0 ? atkC.a1Op2 : atkC.a2Op2;
  let av2 = atkIdx === 0 ? atkC.a1Val2 : atkC.a2Val2;
  let aaux = atkIdx === 0 ? atkC.a1Aux : atkC.a2Aux;

  let copyFailed = false;
  if (ao1 === 20 && (av1 & 0xff) === 6) {
    const cMode = (av1 >>> 8) & 0xff;
    if (cMode === 1 && !session.rng.flipCoin(session)) copyFailed = true;
    else {
      let src = null;
      if (cMode === 3) {
        src = board[cur].find((x, s) => s > 0 && x.occ && !isEx(x.card) && x.card.a1Cost !== 255)?.card || null;
      } else if (board[foe][0].occ) src = board[foe][0].card;
      if (!src) copyFailed = true;
      else if (src.a2Cost !== 255 && (src.a2Dmg >= src.a1Dmg || src.a1Cost === 255)) {
        ac = src.a2Cost; aec = src.a2Ecost; aet = src.a2EffEtype; af = src.a2Flags; ad = src.a2Dmg;
        ao1 = src.a2Op1; av1 = src.a2Val1; ao2 = src.a2Op2; av2 = src.a2Val2; aaux = src.a2Aux;
      } else if (src.a1Cost !== 255) {
        ac = src.a1Cost; aec = src.a1Ecost; aet = src.a1EffEtype; af = src.a1Flags; ad = src.a1Dmg;
        ao1 = src.a1Op1; av1 = src.a1Val1; ao2 = src.a1Op2; av2 = src.a1Val2; aaux = src.a1Aux;
      } else copyFailed = true;
      if (ao1 === 20 && (av1 & 0xff) === 6) copyFailed = true;
    }
  }

  if (af & AF_DISCARD_HAND_2) {
    for (let k = 0; k < 2 && session.hands[cur].length > 0; k++) recordDiscardCard(session, session.hands[cur].pop(), cur);
  } else if ((af & AF_DISCARD_HAND_1) && session.hands[cur].length > 0) {
    recordDiscardCard(session, session.hands[cur].pop(), cur);
  }

  if (hasSweets(atkC)) { session.sweetsUsedThisTurn = 1; session.sweetsTotal[cur]++; }
  let hasVictini = hasType(atkC, 1) && board[cur].some((x, s) => abActive(board, cur, s, stadium, turn) && x.card.abOp === 15 && x.card.abVal === 12);
  const flipAtkCoin = () => {
    let h = session.rng.flipCoin(session);
    if (!h && hasVictini) { hasVictini = false; h = session.rng.flipCoin(session); }
    return h;
  };

  let missFlag = 0;
  if (copyFailed) missFlag = 1;
  else if ((atkSlot.status & ST_CONFUSE) && !session.rng.flipCoin(session)) { missFlag = 1; pushLog(session, cur, `「${atkC.name}」因混亂擲出反面，招式失敗！`, 'attack'); }
  else if ((atkSlot.status & (ST_OPP_MISS_FLIP | ST_PERM_MISS_FLIP)) && !session.rng.flipCoin(session)) { missFlag = 1; pushLog(session, cur, `「${atkC.name}」因對手干擾效果未命中！`, 'attack'); }
  else if (ao1 === 3 && (av1 & 0xff) === 1 && !flipAtkCoin()) missFlag = 1;
  else if (ao1 === 14 && ((av1 >>> 8) & 0xff) === 8 && !flipAtkCoin()) missFlag = 1;
  else if ((af & AF_FLIP_2_BOTH_TAILS_FAIL) && ao1 !== 11 && !session.rng.flipCoin(session) && !session.rng.flipCoin(session)) missFlag = 1;

  const curNextMod = atkSlot.nextAtkMod;
  atkSlot.nextAtkMod = 0;

  if (missFlag === 0 && board[foe][0].occ && ao1 === 17 && (av1 & 0xff) === 9) {
    const allOpp = ((av1 >>> 8) & 0xff) !== 0;
    for (let s = 0; s < (allOpp ? 4 : 1); s++) {
      if (board[foe][s].occ && toolCount(board[foe][s]) > 0) {
        const hb = toolHpBonus(board[foe][s].tool, board[foe][s].card) + toolHpBonus(board[foe][s].tool2, board[foe][s].card);
        board[foe][s].tool = 0; board[foe][s].tool2 = 0;
        board[foe][s].toolName1 = ''; board[foe][s].toolName2 = '';
        if (hb > 0) { board[foe][s].maxHp = Math.max(10, board[foe][s].maxHp - hb); board[foe][s].hp = Math.min(board[foe][s].hp, board[foe][s].maxHp); }
      }
    }
  }

  let totalDmg = 0;
  let activeTookDmg = false;
  let op1Heads = 0;
  const activeExBlocked = board[foe][0].occ && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 10 && isEx(atkC);
  const extraPt = (session.irisActive && matchesTrnHashes(atkC, session.irisH1, 0)) ? 1 : 0;
  const isFirstAtk = (atkSlot.status & ST_HAS_ATTACKED) === 0;
  const wasEvolvedTurn = atkC.stage > 0 && atkSlot.turnPlaced === turn;

  if (missFlag === 0 && board[foe][0].occ) {
    let rawD = ad;
    let directActive = true;
    const ignEff = (af & AF_IGNORE_EFFECTS) !== 0;
    const b0 = av1 & 0xff, b1 = (av1 >>> 8) & 0xff, b2 = (av1 >>> 16) & 0xff;

    if (ao1 === 3) {
      if (b0 === 3) {
        if (flipAtkCoin()) rawD = ad + b1;
        else atkSlot.hp -= b2;
      } else if (b0 === 4) {
        if (session.rng.flipCoin(session)) rawD = 70;
        else { directActive = false; if (!healBlocked) board[foe][0].hp = Math.min(board[foe][0].maxHp, board[foe][0].hp + 30); }
      }
    } else if (ao1 === 4) {
      let heads = 0;
      let flips = b0;
      if (b2 & 8) flips = Math.min(12, aet < 8 ? effTypedEnergy(board, cur, 0, aet, stadium, turn) : effEnergy(board, cur, 0, stadium, turn));
      else if (b2 & 2) flips = 1 + countBench(board[cur]);
      else if (b2 & 4) flips = board[cur].filter((x) => x.occ && (x.card.nameHash === H_TANDEMAUS || x.card.nameHash === H_MAUSHOLD)).length;
      else {
        if ((b2 & 1) && hasTool(atkSlot, 24)) flips = 4;
        if (b2 & 16) flips += board[cur].filter((x) => x.occ && x.card.nameHash === H_RABOOT).length * 3;
      }
      if (flips === 99) {
        for (let k = 0; k < 10 && session.rng.flipCoin(session); k++) heads++;
        if (heads === 0 && hasVictini) { hasVictini = false; for (let k = 0; k < 10 && session.rng.flipCoin(session); k++) heads++; }
      } else {
        for (let k = 0; k < Math.min(12, flips) && session.rng.flipCoin(session); k++) heads++;
        if (heads === 0 && flips > 0 && hasVictini) { hasVictini = false; for (let k = 0; k < Math.min(12, flips) && session.rng.flipCoin(session); k++) heads++; }
      }
      op1Heads = heads;
      if (b2 & 32) {
        const disc = aet < 8 ? slotRemTypedE(atkSlot, aet, heads) : slotRemAnyE(atkSlot, heads, 0);
        if (disc > 0) session.energyDiscarded[cur] = 1;
        rawD = ad + disc * b1;
      } else rawD = b1 * heads;
      pushLog(session, cur, `擲出 ${heads} 次正面！`, 'coin');
    } else if (ao1 === 5) {
      let heads = 0;
      if (b0 === 97) {
        for (let k = 0; k < 3 && session.rng.flipCoin(session); k++) heads++;
        rawD = ad + (heads === 1 ? 20 : heads === 2 ? 50 : heads === 3 ? 120 : 0);
      } else if (b0 === 98) {
        const h1 = session.rng.flipCoin(session), h2 = session.rng.flipCoin(session);
        heads = (h1 ? 1 : 0) + (h2 ? 1 : 0);
        rawD = ad + (heads === 2 ? b1 : 0);
      } else if (b0 === 99) {
        for (let k = 0; k < 10 && session.rng.flipCoin(session); k++) heads++;
        rawD = ad + b1 * heads;
      } else if (b2 === 2) {
        const n = Math.min(10, aet < 8 ? effTypedEnergy(board, cur, 0, aet, stadium, turn) : effEnergy(board, cur, 0, stadium, turn));
        for (let k = 0; k < n && session.rng.flipCoin(session); k++) heads++;
        rawD = ad + b1 * heads;
      } else if (b2 === 3) {
        for (let k = 0; k < 3 && session.rng.flipCoin(session); k++) heads++;
        const bd = b1 * heads;
        if (bd > 0) for (let s = 1; s < 4; s++) if (board[foe][s].occ && !benchDmgBlocked(board, foe, s, true, stadium, turn)) { board[foe][s].hp -= bd; handleBenchKo(session, foe, cur, s, true); }
      } else {
        for (let k = 0; k < Math.max(1, Math.min(8, b0)) && session.rng.flipCoin(session); k++) heads++;
        if (heads === 0 && hasVictini) { hasVictini = false; for (let k = 0; k < Math.max(1, Math.min(8, b0)) && session.rng.flipCoin(session); k++) heads++; }
        rawD = ad + b1 * heads;
      }
      op1Heads = heads;
      pushLog(session, cur, `擲出 ${heads} 次正面！`, 'coin');
    } else if (ao1 === 6) {
      const cnt = evalCountOp6(session, b0, b2, aaux, aet, cur, foe);
      if (b0 === 26) {
        const disc = slotRemTypedE(atkSlot, 1, 99) + slotRemTypedE(atkSlot, 3, 99);
        if (disc > 0) session.energyDiscarded[cur] = 1;
        rawD = disc * b1;
      } else if (b0 === 27) {
        let disc = 0;
        for (let i = session.hands[cur].length - 1; i >= 0 && disc < 2; i--) {
          if (isTool(session.hands[cur][i])) { session.discTool[cur]++; session.hands[cur].splice(i, 1); disc++; }
        }
        rawD = disc * b1;
      } else if (b0 === 28) {
        let disc = 0;
        for (let s = 1; s < 4; s++) if (board[cur][s].occ && hasType(board[cur][s].card, 2)) {
          if (board[cur][s].energy > 0) session.energyDiscarded[cur] = 1;
          session.discPoke[cur]++; board[cur][s] = makeEmptySlot(); disc++;
        }
        rawD = ad + disc * b1;
      } else if (b0 === 33) rawD = Math.max(0, ad + cnt);
      else rawD = ad + cnt * b1;
    } else if (ao1 === 7) {
      if (b0 === 36) {
        const bs = [1, 2, 3].find((s) => board[cur][s].occ && board[cur][s].card.stage === 0 && hasType(board[cur][s].card, 0));
        if (bs) {
          if (board[cur][bs].energy > 0) session.energyDiscarded[cur] = 1;
          session.discPoke[cur]++; board[cur][bs] = makeEmptySlot();
          rawD = ad + b1;
        }
      } else if (b0 === 38) {
        let ok = false;
        if (session.libs[cur].length > 0) {
          const tc = session.libs[cur].pop();
          recordDiscardCard(session, tc, cur);
          ok = b2 === 0 ? isItem(tc) : (tc.isPokemon === 1 && hasType(tc, 5));
        }
        rawD = ad + (ok ? b1 : 0);
      } else {
        const ok = evalCondOp7(session, b0, b2, aaux, cur, foe, ac, aec, aet);
        rawD = b0 === 3 ? (ok ? Math.max(0, ad - b1) : ad) : (ad + (ok ? b1 : 0));
      }
    } else if (ao1 === 8) {
      if (b0 === 2 || b0 === 3 || b0 === 4) {
        directActive = false;
        let ts = action.targetSlot;
        if (ts == null) {
          const startS = b0 === 3 ? 1 : 0;
          for (let s = startS; s < 4; s++) {
            if (!board[foe][s].occ || (s > 0 && benchDmgBlocked(board, foe, s, true, stadium, turn))) continue;
            if (b0 === 4 && board[foe][s].hp >= board[foe][s].maxHp) continue;
            if (s === 0 && activeExBlocked && !ignEff) continue;
            if (ts == null || board[foe][s].hp < board[foe][ts].hp) ts = s;
          }
        }
        if (ts != null && board[foe][ts]?.occ) {
          board[foe][ts].hp -= b1;
          if (ts === 0) totalDmg = b1; else handleBenchKo(session, foe, cur, ts, true);
          pushLog(session, cur, `狙擊對對手「${board[foe][ts]?.card?.name || '目標'}」造成 ${b1} 點傷害！`, 'attack');
        }
      } else if (b0 === 6) {
        directActive = false;
        const per = b1 + curNextMod;
        for (let s = 0; s < 4; s++) {
          if (!board[foe][s].occ || (s === 0 && activeExBlocked && !ignEff) || (s > 0 && benchDmgBlocked(board, foe, s, true, stadium, turn))) continue;
          board[foe][s].hp -= per;
          if (s === 0) totalDmg = per; else handleBenchKo(session, foe, cur, s, true);
        }
      } else if (b0 === 8) {
        directActive = false;
        let times = b2 === 99 ? Math.min(10, aet < 8 ? effTypedEnergy(board, cur, 0, aet, stadium, turn) : effEnergy(board, cur, 0, stadium, turn)) : Math.max(1, b2);
        if (hasDraco(atkC)) times += session.draydenBonus;
        let thit = 0;
        for (let t = 0; t < times; t++) {
          const occ = [0, 1, 2, 3].filter((s) => board[foe][s].occ && board[foe][s].hp > 0);
          if (!occ.length) break;
          const pick = occ[session.rng.nextU32() % occ.length];
          if ((pick === 0 && activeExBlocked && !ignEff) || (pick > 0 && benchDmgBlocked(board, foe, pick, true, stadium, turn))) continue;
          board[foe][pick].hp -= b1; thit += b1;
          if (pick > 0) handleBenchKo(session, foe, cur, pick, true);
        }
        totalDmg = thit;
      } else if (b0 === 10) {
        directActive = false;
        for (let t = 0; t < Math.max(1, b2); t++) {
          const pool = [];
          for (let s = 1; s < 4; s++) if (board[cur][s].occ && board[cur][s].hp > 0) pool.push([cur, s]);
          for (let s = 0; s < 4; s++) if (board[foe][s].occ && board[foe][s].hp > 0) pool.push([foe, s]);
          if (!pool.length) break;
          const [tp, ts] = pool[session.rng.nextU32() % pool.length];
          if ((tp === foe && ts === 0 && activeExBlocked && !ignEff) || (tp === foe && ts > 0 && benchDmgBlocked(board, foe, ts, true, stadium, turn))) continue;
          board[tp][ts].hp -= b1;
          if (tp === foe) totalDmg += b1;
          if (ts > 0) handleBenchKo(session, tp, 1 - tp, ts, tp === foe);
        }
      } else if (b0 === 11) {
        directActive = false;
        let ts = 0;
        for (let s = 1; s < 4; s++) if (board[foe][s].occ && !benchDmgBlocked(board, foe, s, true, stadium, turn) && board[foe][s].energy > board[foe][ts].energy) ts = s;
        const sd = board[foe][ts].energy * b1;
        board[foe][ts].hp -= sd;
        if (ts === 0) totalDmg = sd; else handleBenchKo(session, foe, cur, ts, true);
      } else if (b0 === 12) {
        directActive = false;
        session.delayedSlot[foe] = 0;
        session.delayedDmg[foe] = b2 === 1 ? 9999 : b1;
      } else if (b0 === 14) {
        directActive = false;
        let hits = 0;
        for (let s = 0; s < 4 && hits < 2; s++) {
          if (!board[foe][s].occ || (s === 0 && activeExBlocked && !ignEff) || (s > 0 && benchDmgBlocked(board, foe, s, true, stadium, turn))) continue;
          board[foe][s].hp -= b1; hits++;
          if (s === 0) totalDmg = b1; else handleBenchKo(session, foe, cur, s, true);
        }
      }
    } else if (ao1 === 11 && (b0 === 4 || b0 === 5)) {
      const nf = b0 === 5 ? 3 : 2;
      let heads = 0;
      for (let k = 0; k < nf; k++) if (session.rng.flipCoin(session)) heads++;
      op1Heads = heads;
      if (heads === 0 && ((af & AF_FLIP_2_BOTH_TAILS_FAIL) || (af & AF_FLIP_3_ALL_TAILS_FAIL))) {
        directActive = false; missFlag = 1;
      } else if (heads > 0 && board[foe][0].energy > 0) {
        if (slotRemAnyE(board[foe][0], heads, 0) > 0) session.energyDiscarded[foe] = 1;
      }
    } else if (ao1 === 17 && b0 === 3 && b1 >= 10) {
      directActive = false;
      const pick = action.targetSlot > 0 ? action.targetSlot : bestBenchPromote(board[foe]);
      if (pick > 0) {
        swapActiveWithBench(board, foe, pick);
        board[foe][0].hp -= b1; totalDmg = b1;
      }
    } else if (ao1 === 20) {
      directActive = false;
      if (b0 === 1) { totalDmg = board[foe][0].hp; board[foe][0].hp = 0; }
      else if (b0 === 2) {
        const ok = b1 >= 2 ? (session.rng.flipCoin(session) && session.rng.flipCoin(session)) : session.rng.flipCoin(session);
        if (ok && board[foe][0].occ) {
          const bounced = board[foe][0].card;
          if (board[foe][0].energy > 0) session.energyDiscarded[foe] = 1;
          board[foe][0] = makeEmptySlot();
          if (bounced && session.libs[foe].length < 20) session.libs[foe].unshift(bounced);
          if (countBench(board[foe]) > 0) {
            if (foe === 0 && !session.autoPromotePlayer) session.pendingPromoteSide = 0;
            else { const prom = bestBenchPromote(board[foe]); if (prom > 0) { board[foe][0] = board[foe][prom]; board[foe][prom] = makeEmptySlot(); } }
          }
        } else missFlag = 1;
      } else if (b0 === 3) {
        if (session.rng.flipCoin(session) && session.rng.flipCoin(session)) { totalDmg = board[foe][0].hp; board[foe][0].hp = 0; } else missFlag = 1;
      } else if (b0 === 4) {
        const dealt = Math.max(10, Math.floor((board[foe][0].hp / 2) / 10) * 10);
        board[foe][0].hp -= dealt; totalDmg = dealt;
      } else if (b0 === 5) {
        if (session.rng.flipCoin(session)) {
          const dealt = Math.max(0, board[foe][0].hp - 10);
          board[foe][0].hp = Math.min(board[foe][0].hp, 10); totalDmg = dealt;
        } else missFlag = 1;
      }
    }

    if (directActive && rawD > 0 && missFlag === 0) {
      const invuln = !ignEff && (board[foe][0].status & ST_INVULN) !== 0;
      const immBasic = !ignEff && (board[foe][0].status & ST_IMMUNE_BASIC) !== 0 && atkC.stage === 0;
      const disguise = !ignEff && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 21 && board[foe][0].card.abVal === 1 && !(board[foe][0].status & ST_DISGUISE_USED);
      const dodge = !ignEff && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 21 && board[foe][0].card.abVal === 2 && session.rng.flipCoin(null);
      if (invuln || (!ignEff && activeExBlocked) || immBasic || disguise || dodge) {
        if (disguise) board[foe][0].status |= ST_DISGUISE_USED;
        totalDmg = 0;
        if (invuln || immBasic || disguise || dodge) missFlag = 1;
        pushLog(session, cur, `「${atkC.name}」的攻擊被對手防護效果完全擋下！`, 'attack');
      } else {
        const { modNet } = calcPassiveDmgMods(session, cur, foe, af, rawD);
        let dFinal = Math.max(0, rawD + modNet + curNextMod);
        if (!ignEff && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 11 && ((board[foe][0].card.abVal >>> 8) & 0xff) === 5 && session.rng.flipCoin(null)) {
          dFinal = Math.max(0, dFinal - (board[foe][0].card.abVal & 0xff));
        }
        if (!ignEff && (board[foe][0].status & ST_IMMUNE_LE40) && dFinal <= 40) dFinal = 0;
        totalDmg = dFinal;
        if (totalDmg > 0) {
          board[foe][0].hp -= totalDmg;
          board[foe][0].status |= ST_DAMAGED_LAST;
          activeTookDmg = true;
        }
      }
    } else if (!directActive && totalDmg > 0 && board[foe][0].occ) activeTookDmg = true;

    if (ao1 === 19 && (av1 & 0xff) === 8 && missFlag === 0) {
      const d2Raw = (av1 >>> 8) & 0xff;
      if (board[foe][0].occ && board[foe][0].hp <= 0) {
        const k1 = handleActiveKo(session, foe, cur, true, extraPt);
        if (k1.recoil > 0) atkSlot.hp -= k1.recoil;
        if (k1.cursolaKo) atkSlot.hp = 0;
      }
      if (board[foe][0].occ && session.points[cur] < 3 && atkSlot.hp > 0) {
        const { modNet } = calcPassiveDmgMods(session, cur, foe, af, d2Raw);
        const d2 = Math.max(0, d2Raw + modNet);
        if (!(abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 10 && isEx(atkC)) && d2 > 0) {
          board[foe][0].hp -= d2; totalDmg += d2;
        }
      }
    }

    pushLog(session, cur, `${cur === 0 ? '你' : 'AI '}的「${atkC.name}」使用「${action.name}」${totalDmg > 0 ? `，造成 ${totalDmg} 點傷害！` : ''}`, 'attack');

    if (activeTookDmg && board[foe][0].occ) {
      if (hasTool(board[foe][0], 5)) { atkSlot.hp -= 20; pushLog(session, foe, '對手凹凸頭盔反彈 20 點傷害！', 'effect'); }
      if (hasTool(board[foe][0], 6)) applyStatus(board, cur, 0, ST_POISON, stadium, turn, false);
      if (hasTool(board[foe][0], 26) && hasType(board[foe][0].card, 6) && session.hands[cur].length > 0) {
        const ri = session.rng.nextU32() % session.hands[cur].length;
        session.libs[cur].unshift(session.hands[cur].splice(ri, 1)[0]);
      }
      if (board[foe][0].counter > 0) atkSlot.hp -= board[foe][0].counter;
      if (abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 13) {
        const amt = board[foe][0].card.abVal & 0xff, mode = (board[foe][0].card.abVal >>> 8) & 0xff;
        if (mode === 0) atkSlot.hp -= amt;
        else if (mode === 1) applyStatus(board, cur, 0, ST_POISON, stadium, turn, false);
        else if (mode === 2) { const bs = [1, 2, 3].find((s) => board[foe][s].occ); if (bs) slotAddE(board[foe][bs], 2, 1); }
      }
    }

    // Post-effect slots (op1 + op2)
    for (const [op, val, isSecond] of [[ao1, av1, false], [ao2, av2, true]]) {
      if (op === 0 || missFlag !== 0) continue;
      const condSlot = isSecond || ao2 === 0;
      if (condSlot && (af & AF_FIRST_ATTACK_ONLY_EFF) && !isFirstAtk && (op === 1 || op === 17)) continue;
      if (condSlot && (af & AF_ONLY_IF_STADIUM_EFF) && stadium === 0 && (op === 1 || op === 12)) continue;
      if (condSlot && (af & AF_ONLY_IF_KO_LAST_TURN_EFF) && session.koLastTurn[cur] === 0 && op === 1) continue;
      if (condSlot && (af & AF_ONLY_IF_EVOLVED_THIS_TURN_EFF) && !wasEvolvedTurn && op === 11) continue;

      const p0 = val & 0xff, p1 = (val >>> 8) & 0xff, p2 = (val >>> 16) & 0xff;
      if (op === 1) {
        let doSt = true, mask = p0 & 0xff;
        if (p1 === 1) doSt = session.rng.flipCoin(session);
        else if (p1 === 2) mask = [ST_SLEEP, ST_BURN, ST_CONFUSE, ST_PARALYZE, ST_POISON][session.rng.nextU32() % 5];
        else if (p1 === 3) { if (session.rng.flipCoin(session)) mask = ST_CONFUSE; else { doSt = false; applyStatus(board, cur, 0, ST_CONFUSE, stadium, turn, false); } }
        else if (p1 === 4) mask = session.rng.flipCoin(session) ? ST_PARALYZE : ST_CONFUSE;
        else if (p1 === 5) mask = ST_CONFUSE;
        else if (p1 === 6) doSt = op1Heads >= 2;
        else if (p1 === 7) doSt = op1Heads >= 1;
        else if (p1 === 8) { doSt = false; if (!hasStatusImmunity(board, foe, 0, stadium, turn)) board[foe][0].status |= ST_ATTACH_SLEEP; }
        if (doSt && board[foe][0].occ) applyStatus(board, foe, 0, mask, stadium, turn, true);
      } else if (op === 2) {
        if (p0 === 1) applyStatus(board, cur, 0, ST_SLEEP, stadium, turn, false);
        else if (p0 === 2) applyStatus(board, cur, 0, ST_CONFUSE, stadium, turn, false);
        else if (p0 === 3) { applyStatus(board, cur, 0, ST_CONFUSE, stadium, turn, false); applyStatus(board, foe, 0, ST_CONFUSE, stadium, turn, true); }
        else if (p0 === 4) { applyStatus(board, cur, 0, ST_SLEEP, stadium, turn, false); applyStatus(board, foe, 0, ST_SLEEP, stadium, turn, true); }
        else if (p0 === 5) board[cur][0].status &= ~ST_SPECIAL_MASK;
      } else if (op === 8) {
        if (p0 === 0 && (p2 === 0 || session.rng.flipCoin(session))) {
          const s = [1, 2, 3].find((k) => board[foe][k].occ && !benchDmgBlocked(board, foe, k, true, stadium, turn));
          if (s) { board[foe][s].hp -= p1; handleBenchKo(session, foe, cur, s, true); }
        } else if (p0 === 1 && (p2 !== 1 || board[cur].some((x, s) => s > 0 && x.occ && x.card.nameHash === aaux))) {
          for (let s = 1; s < 4; s++) if (board[foe][s].occ && !benchDmgBlocked(board, foe, s, true, stadium, turn)) { board[foe][s].hp -= p1; handleBenchKo(session, foe, cur, s, true); }
        } else if (p0 === 5) {
          for (let s = 1; s < 4; s++) if (board[foe][s].occ && !benchDmgBlocked(board, foe, s, true, stadium, turn) && (p2 === 2 ? board[foe][s].energy > 0 : board[foe][s].hp < board[foe][s].maxHp)) {
            board[foe][s].hp -= p1; handleBenchKo(session, foe, cur, s, true); if (p2 === 1) break;
          }
        } else if (p0 === 7 || p0 === 13) {
          const ok = effEnergy(board, cur, 0, stadium, turn) >= ac + p2 && (aet >= 8 || effTypedEnergy(board, cur, 0, aet, stadium, turn) >= eCnt(aec, aet) + p2);
          if (ok) {
            let cnt = 0; const maxT = p0 === 7 ? 2 : 1;
            for (let s = 1; s < 4 && cnt < maxT; s++) if (board[foe][s].occ && !benchDmgBlocked(board, foe, s, true, stadium, turn)) { board[foe][s].hp -= p1; cnt++; handleBenchKo(session, foe, cur, s, true); }
          }
        } else if (p0 === 9) {
          for (let k = 0; k < Math.max(1, p2); k++) {
            const bIdx = [1, 2, 3].filter((s) => board[foe][s].occ && board[foe][s].hp > 0);
            if (!bIdx.length) break;
            const pk = bIdx[session.rng.nextU32() % bIdx.length];
            if (!benchDmgBlocked(board, foe, pk, true, stadium, turn)) { board[foe][pk].hp -= p1; handleBenchKo(session, foe, cur, pk, true); }
          }
        }
      } else if (op === 9) {
        const onlyKo = (af & AF_ONLY_IF_KO_RECOIL) !== 0;
        const willKo = board[foe][0].occ && board[foe][0].hp <= 0;
        if (!onlyKo || willKo) {
          if (p1 === 0) atkSlot.hp -= p0;
          else if (p1 === 1 || p1 === 5) { const s = [1, 2, 3].find((k) => board[cur][k].occ); if (s) { board[cur][s].hp -= p0; handleBenchKo(session, cur, foe, s, false); } }
          else if (p1 === 2) { for (let s = 1; s < 4; s++) if (board[cur][s].occ) { board[cur][s].hp -= p0; handleBenchKo(session, cur, foe, s, false); } }
          else if (p1 === 3 && !session.rng.flipCoin(session)) atkSlot.hp -= p0;
          else if (p1 === 4) {
            atkSlot.hp -= 100;
            for (let pp = 0; pp < 2; pp++) for (let s = 1; s < 4; s++) if (board[pp][s].occ && !(pp === foe && benchDmgBlocked(board, foe, s, true, stadium, turn))) { board[pp][s].hp -= 50; handleBenchKo(session, pp, 1 - pp, s, pp === foe); }
          }
        }
      } else if (op === 10) {
        if (p1 === 0) {
          let dc = 0;
          if (aet === 250) dc = slotRemTypedE(atkSlot, 1, 1) + slotRemTypedE(atkSlot, 2, 1) + slotRemTypedE(atkSlot, 3, 1);
          else if (aet === 251) dc = slotRemTypedE(atkSlot, 2, 1) + slotRemTypedE(atkSlot, 3, 1);
          else if (aet < 8) dc = slotRemTypedE(atkSlot, aet, p0 >= 99 ? 99 : p0);
          else if (p0 >= 99) { dc = atkSlot.energy; slotClearE(atkSlot); }
          else dc = slotRemAnyE(atkSlot, p0, 0);
          if (dc > 0) session.energyDiscarded[cur] = 1;
        } else if (p1 === 1 && !session.rng.flipCoin(session)) { if (slotRemAnyE(atkSlot, p0, 0) > 0) session.energyDiscarded[cur] = 1; }
        else if (p1 === 2 || p1 === 3) {
          for (let t = 0; t < (p1 === 3 ? 2 : 1); t++) {
            if ((session.rng.nextU32() & 1) === 0 && atkSlot.energy > 0) { slotRemAnyE(atkSlot, 1, 0); session.energyDiscarded[cur] = 1; }
            else if (board[foe][0].energy > 0) { slotRemAnyE(board[foe][0], 1, 0); session.energyDiscarded[foe] = 1; }
          }
        } else if (p1 === 4) {
          let rem = 2;
          for (let s = 0; s < 4 && rem > 0; s++) if (board[cur][s].occ && board[cur][s].energy > 0) { const tk = slotRemAnyE(board[cur][s], rem, 0); if (tk > 0) { session.energyDiscarded[cur] = 1; rem -= tk; } }
        } else if (p1 === 5) {
          if (atkSlot.energy > 0) { slotRemAnyE(atkSlot, 1, 0); session.energyDiscarded[cur] = 1; }
          if (board[foe][0].energy > 0) { slotRemAnyE(board[foe][0], 1, 0); session.energyDiscarded[foe] = 1; }
        }
      } else if (op === 11 && p0 !== 4 && p0 !== 5 && board[foe][0].occ && board[foe][0].energy > 0 && !hasStatusImmunity(board, foe, 0, stadium, turn)) {
        let dc = 0;
        if (p0 === 1) dc = aet < 8 ? slotRemTypedE(board[foe][0], aet, 1) : slotRemAnyE(board[foe][0], 1, 0);
        else if (p0 === 2 && session.rng.flipCoin(session)) dc = slotRemAnyE(board[foe][0], 1, 0);
        else if (p0 === 3) for (let k = 0; k < 6 && board[foe][0].energy > 0 && session.rng.flipCoin(session); k++) dc += slotRemAnyE(board[foe][0], 1, 0);
        else if (p0 === 6) dc = slotRemAnyE(board[foe][0], 2, 0);
        if (dc > 0) session.energyDiscarded[foe] = 1;
      } else if (op === 12 && !healBlocked) {
        const amtRaw = val & 0xfff, mode = (val >>> 12) & 0xf;
        const h = amtRaw === 999 ? totalDmg : amtRaw;
        if ((mode <= 1 || (mode === 5 && session.rng.flipCoin(session)) || (mode === 6 && board[foe][0].occ && (board[foe][0].status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)))) && h > 0) {
          atkSlot.hp = Math.min(atkSlot.maxHp, atkSlot.hp + h);
        } else if (mode === 2) {
          const s = [1, 2, 3].find((k) => board[cur][k].occ && board[cur][k].hp < board[cur][k].maxHp);
          if (s) board[cur][s].hp = Math.min(board[cur][s].maxHp, board[cur][s].hp + h);
        } else if (mode === 3) { for (let s = 0; s < 4; s++) if (board[cur][s].occ) board[cur][s].hp = Math.min(board[cur][s].maxHp, board[cur][s].hp + h); }
        else if (mode === 4) { for (let s = 1; s < 4; s++) if (board[cur][s].occ) board[cur][s].hp = Math.min(board[cur][s].maxHp, board[cur][s].hp + h); }
      } else if (op === 13) {
        const cnt = p0;
        const atkEff = atkC.card?.attacks?.[atkIdx]?.effect || '';
        const manualBenchPick = cur === 0 && !session.autoPromotePlayer;
        const pickBestEligible = (opts) => {
          if (!opts.length) return -1;
          const pref = bestBenchPromote(board[cur]);
          return opts.includes(pref) ? pref : opts[0];
        };
        if (p1 === 0) {
          if (aet === 251) { slotAddE(atkSlot, 2, 1); slotAddE(atkSlot, 3, 1); }
          else slotAddE(atkSlot, aet === 255 ? pickNeededEtype(atkSlot, session.deckEmask[cur]) : aet, cnt);
        } else if (p1 === 1 || p1 === 6) {
          if (p1 === 1 || session.rng.flipCoin(session)) {
            const needBasic = atkEff.includes('基礎寶可夢');
            const needTyped = aet < 8 && (
              atkEff.includes('備戰區的[')
              || atkEff.includes('備戰區的1隻[')
              || atkEff.includes('備戰區的水寶可夢')
              || atkEff.includes('備戰區的超寶可夢')
            );
            const eligible = [1, 2, 3].filter((s) => (
              board[cur][s].occ
              && (!needBasic || board[cur][s].card.stage === 0)
              && (!needTyped || hasType(board[cur][s].card, aet))
            ));
            if (eligible.length > 0) {
              const etVal = aet === 252
                ? (session.rng.nextU32() % 8)
                : (aet === 255 ? pickNeededEtype(board[cur][eligible[0]], session.deckEmask[cur]) : aet);
              if (manualBenchPick && eligible.length >= 2) {
                session.pendingEnergyPick = {
                  sourceName: atkC.name,
                  queue: [{ etype: etVal, count: Math.max(1, cnt) }],
                  options: eligible
                };
              } else {
                const tgt = pickBestEligible(eligible);
                const addCnt = Math.max(1, cnt);
                slotAddE(board[cur][tgt], etVal, addCnt);
                pushLog(session, cur, `${cur === 0 ? '你' : 'AI '}透過「${atkC.name}」為「${board[cur][tgt].card.name}」附著了 ${addCnt} 顆[${ENERGY_ZH[etVal] || '無'}]能量`, 'energy');
              }
            }
          }
        } else if (p1 === 2) {
          const eligible = [1, 2, 3].filter((s) => board[cur][s].occ);
          if (manualBenchPick && eligible.length >= 3) {
            const etVal = aet === 255 ? pickNeededEtype(board[cur][eligible[0]], session.deckEmask[cur]) : aet;
            session.pendingEnergyPick = {
              sourceName: atkC.name,
              queue: [{ etype: etVal, count: 1 }, { etype: etVal, count: 1 }],
              options: eligible,
              uniqueSlots: true
            };
          } else {
            let added = 0;
            for (const s of eligible) {
              if (added >= 2) break;
              const etVal = aet === 255 ? pickNeededEtype(board[cur][s], session.deckEmask[cur]) : aet;
              slotAddE(board[cur][s], etVal, 1);
              added++;
            }
          }
        } else if (p1 === 3 || p1 === 4) {
          let h = 0; for (let k = 0; k < 3 && session.rng.flipCoin(session); k++) h++;
          if (h === 0 && hasVictini) { hasVictini = false; for (let k = 0; k < 3 && session.rng.flipCoin(session); k++) h++; }
          pushLog(session, cur, `「${atkC.name}」擲出 ${h} 次正面`, 'coin');
          if (h > 0) {
            if (p1 === 4) {
              if (board[cur][0].occ) {
                const etVal = aet === 255 ? pickNeededEtype(board[cur][0], session.deckEmask[cur]) : aet;
                slotAddE(board[cur][0], etVal, h);
              }
            } else {
              const eligible = [1, 2, 3].filter((s) => board[cur][s].occ && (aet >= 8 || hasType(board[cur][s].card, aet)));
              if (manualBenchPick && eligible.length >= 2) {
                const etVal = aet === 255 ? pickNeededEtype(board[cur][eligible[0]], session.deckEmask[cur]) : aet;
                session.pendingEnergyPick = {
                  sourceName: atkC.name,
                  queue: Array.from({ length: h }, () => ({ etype: etVal, count: 1 })),
                  options: eligible
                };
              } else if (eligible.length >= 1) {
                const tgt = pickBestEligible(eligible);
                const etVal = aet === 255 ? pickNeededEtype(board[cur][tgt], session.deckEmask[cur]) : aet;
                slotAddE(board[cur][tgt], etVal, h);
                pushLog(session, cur, `${cur === 0 ? '你' : 'AI '}透過「${atkC.name}」為「${board[cur][tgt].card.name}」附著了 ${h} 顆[${ENERGY_ZH[etVal] || '無'}]能量`, 'energy');
              }
            }
          }
        } else if (p1 === 5 && session.rng.flipCoin(session)) {
          slotAddE(atkSlot, aet === 255 ? pickNeededEtype(atkSlot, session.deckEmask[cur]) : aet, cnt);
        } else if (p1 === 7) {
          if (aet === 250) {
            const eligible = [1, 2, 3].filter((s) => board[cur][s].occ && board[cur][s].card.stage === 0);
            if (manualBenchPick && eligible.length >= 2) {
              session.pendingEnergyPick = {
                sourceName: atkC.name,
                queue: [{ etype: 1, count: 1 }, { etype: 2, count: 1 }, { etype: 3, count: 1 }],
                options: eligible
              };
            } else if (eligible.length === 1 || (!manualBenchPick && eligible.length >= 1)) {
              const tgt = pickBestEligible(eligible);
              slotAddE(board[cur][tgt], 1, 1);
              slotAddE(board[cur][tgt], 2, 1);
              slotAddE(board[cur][tgt], 3, 1);
              pushLog(session, cur, `${cur === 0 ? '你' : 'AI '}透過「${atkC.name}」為「${board[cur][tgt].card.name}」附著了 [火]、[水]、[雷] 能量各 1 顆`, 'energy');
            } else {
              pushLog(session, cur, `備戰區沒有基礎寶可夢可供「${atkC.name}」附著能量`, 'energy');
            }
          } else {
            const eligible = [0, 1, 2, 3].filter((s) => board[cur][s].occ && (aet >= 8 || hasType(board[cur][s].card, aet)));
            if (manualBenchPick && eligible.length >= 2) {
              const etVal = aet === 255 ? pickNeededEtype(board[cur][eligible[0]], session.deckEmask[cur]) : aet;
              session.pendingEnergyPick = {
                sourceName: atkC.name,
                queue: Array.from({ length: Math.max(1, cnt) }, () => ({ etype: etVal, count: 1 })),
                options: eligible
              };
            } else if (eligible.length >= 1) {
              const tgt = pickBestEligible(eligible);
              const etVal = aet === 255 ? pickNeededEtype(board[cur][tgt], session.deckEmask[cur]) : aet;
              slotAddE(board[cur][tgt], etVal, Math.max(1, cnt));
              pushLog(session, cur, `${cur === 0 ? '你' : 'AI '}透過「${atkC.name}」為「${board[cur][tgt].card.name}」附著了 ${Math.max(1, cnt)} 顆[${ENERGY_ZH[etVal] || '無'}]能量`, 'energy');
            }
          }
        } else if (p1 === 8) {
          const eligible = [1, 2, 3].filter((s) => board[cur][s].occ);
          if (eligible.length > 0 && atkSlot.energy > 0) {
            if (manualBenchPick && eligible.length >= 2 && atkSlot.hp > 0) {
              const dispEt = aet < 8 ? aet : 9;
              session.pendingEnergyPick = {
                sourceName: atkC.name,
                queue: [{ etype: dispEt, count: cnt, fromSlot: 0, moveEtype: aet }],
                options: eligible
              };
            } else {
              const tgt = pickBestEligible(eligible);
              if (tgt > 0) slotMoveTypedE(atkSlot, board[cur][tgt], aet, cnt);
            }
          }
        }
      } else if (op === 14) {
        if (p1 === 0) atkSlot.shield += p0;
        else if (p1 === 1) { atkSlot.shield += p0; atkSlot.status |= ST_NO_WEAKNESS; }
        else if (p1 === 2) atkSlot.status |= ST_NO_WEAKNESS;
        else if (p1 === 3) atkSlot.shieldEx += p0;
        else if (p1 === 4) atkSlot.status |= ST_IMMUNE_LE40;
        else if (p1 === 5) atkSlot.status |= ST_IMMUNE_BASIC;
        else if (p1 === 6) atkSlot.counter = p0;
        else if (p1 === 7 && session.rng.flipCoin(session)) atkSlot.status |= ST_INVULN;
        else if (p1 === 8) atkSlot.status |= ST_INVULN;
        else if (p1 === 9 && session.rng.flipCoin(session)) atkSlot.shield += p0;
        else if (p1 === 10) atkSlot.shield -= p0;
        else if (p1 === 11 && board[foe][0].occ) board[foe][0].shield -= p0;
        else if (p1 === 12 && board[foe][0].occ) board[foe][0].status |= ST_RETREAT_TRAP;
      } else if (op === 15 && board[foe][0].occ && !hasStatusImmunity(board, foe, 0, stadium, turn)) {
        if (p1 === 0) board[foe][0].weaken += p0;
        else if (p1 === 1) board[foe][0].status |= ST_OPP_MISS_FLIP;
        else if (p1 === 2) board[foe][0].status |= ST_PERM_MISS_FLIP;
        else if (p1 === 3 || (p1 === 4 && session.rng.flipCoin(session)) || (p1 === 5 && board[foe][0].card.stage === 0)) board[foe][0].status |= ST_CANT_ATK_OPP;
        else if (p1 === 6) board[foe][0].costTax += p0;
        else if (p1 === 7) { board[foe][0].costTax += p0; board[foe][0].retreatTax += p0; }
        else if (p1 === 8) board[foe][0].status |= (board[foe][0].card.a2Cost !== 255 && (session.rng.nextU32() & 1)) ? ST_CANT_USE_A2 : ST_CANT_USE_A1;
        else if (p1 === 9) board[foe][0].status |= ST_NO_ABILITY;
        else if (p1 === 10) board[foe][0].status |= ST_NO_ENERGY_ATTACH;
      } else if (op === 16) {
        const prom = bestBenchPromote(board[cur]);
        if (prom > 0 && atkSlot.hp > 0) {
          if (p0 === 1) {
            const shC = atkSlot.card;
            if (atkSlot.energy > 0) session.energyDiscarded[cur] = 1;
            board[cur][0] = board[cur][prom]; board[cur][prom] = makeEmptySlot(); board[cur][0].status &= ~ST_HAS_ATTACKED;
            if (session.libs[cur].length < 20) session.libs[cur].unshift(shC);
          } else swapActiveWithBench(board, cur, prom);
        }
      } else if (op === 17) {
        if (p0 === 1 && board[foe][0].occ && board[foe][0].hp > 0 && !hasStatusImmunity(board, foe, 0, stadium, turn)) board[foe][0].status |= ST_CANT_RETREAT;
        else if ((p0 === 2 || (p0 === 3 && p1 === 1 && session.rng.flipCoin(session))) && board[foe][0].occ && board[foe][0].hp > 0 && countBench(board[foe]) > 0) {
          if (foe === 0 && !session.autoPromotePlayer && countBench(board[0]) > 1) {
            session.pendingGust = { by: 1, cardName: action.name || atkC.name, options: [1, 2, 3].filter((bs) => board[0][bs].occ) };
          } else {
            const pick = bestBenchPromote(board[foe]);
            if (pick > 0) swapActiveWithBench(board, foe, pick);
          }
        } else if (p0 === 4) session.itemLock[foe] = 1;
        else if (p0 === 5) session.suppLock[foe] = 1;
        else if (p0 === 6) { session.itemLock[foe] = 1; session.suppLock[foe] = 1; }
        else if (p0 === 7) session.evoLock[foe] = 1;
        else if (p0 === 8 && (p1 === 0 || session.rng.flipCoin(session))) {
          const si = session.hands[foe].findIndex((x) => isSupporter(x)); if (si >= 0) session.hands[foe].splice(si, 1);
        } else if (p0 === 10 && session.hands[foe].length > 0 && (p1 !== 1 || session.rng.flipCoin(session))) {
          session.hands[foe].splice(session.rng.nextU32() % session.hands[foe].length, 1);
        } else if (p0 === 11) {
          const cnt = p1 === 99 ? (session.rng.flipCoin(session) ? 1 : 0) : p1 === 98 ? [0, 1, 2].filter(() => session.rng.flipCoin(session)).length : p1;
          for (let k = 0; k < cnt && session.hands[foe].length > 0; k++) {
            const ri = session.rng.nextU32() % session.hands[foe].length;
            session.libs[foe].unshift(session.hands[foe].splice(ri, 1)[0]);
          }
        } else if (p0 === 12 && session.rng.flipCoin(session) && board[foe][0].occ && board[foe][0].hp > 0 && countBench(board[foe]) > 0) {
          const bounced = board[foe][0].card;
          board[foe][0] = makeEmptySlot();
          const prom = bestBenchPromote(board[foe]);
          if (prom > 0) { board[foe][0] = board[foe][prom]; board[foe][prom] = makeEmptySlot(); }
          if (session.libs[foe].length < 20) session.libs[foe].unshift(bounced);
        } else if (p0 === 13) {
          const cnt = p1 === 99 ? 1 : p1;
          for (let k = 0; k < cnt && session.libs[foe].length > 0; k++) recordDiscardCard(session, session.libs[foe].pop(), foe);
        } else if (p0 === 16) { session.stadium = 0; session.stadiumName = ''; session.stadiumCardId = ''; }
        else if (p0 === 17 && board[foe][0].occ && board[foe][0].hp > 0 && board[foe][0].card.stage > 0) {
          const dmgOn = Math.max(0, board[foe][0].maxHp - board[foe][0].hp);
          board[foe][0].maxHp = Math.max(50, board[foe][0].maxHp - 50);
          board[foe][0].hp = board[foe][0].maxHp - dmgOn;
          board[foe][0].card = { ...board[foe][0].card, stage: board[foe][0].card.stage - 1 };
        }
      } else if (op === 18) {
        if (p0 === 1) for (let k = 0; k < Math.max(1, p1); k++) drawOne(session, cur);
        else if (p0 === 2) searchDeckToHand(session, cur, 1);
        else if (p0 === 3) {
          let put = 0;
          for (let bs = 1; bs < 4 && put < Math.max(1, p1); bs++) if (!board[cur][bs].occ) {
            const li = session.libs[cur].findIndex((x) => x.isPokemon === 1 && x.stage === 0 && !isFossil(x));
            if (li >= 0) { const [bc] = session.libs[cur].splice(li, 1); board[cur][bs] = { ...makeEmptySlot(), occ: true, card: bc, hp: bc.hp, maxHp: bc.hp, turnPlaced: turn }; put++; }
          }
        } else if (p0 === 4) { const want = session.hands[foe].length; shuffleHandIntoDeck(session, cur); for (let k = 0; k < want; k++) drawOne(session, cur, true); }
        else if (p0 === 5) { while (session.hands[cur].length < session.hands[foe].length && session.libs[cur].length > 0) drawOne(session, cur); }
        else if (p0 === 7) searchDeckToHand(session, cur, 8);
      } else if (op === 19) {
        if (p0 === 1) atkSlot.status |= ST_CANT_ATK_SELF;
        else if (p0 === 2) atkSlot.status |= (atkIdx === 0 ? ST_CANT_USE_A1 : ST_CANT_USE_A2);
        else if (p0 === 3 && !session.rng.flipCoin(session)) atkSlot.status |= ST_CANT_ATK_SELF;
        else if (p0 === 4) atkSlot.nextAtkMod = p1;
        else if (p0 === 5) session.nextTeamBoost[cur] = p1;
        else if (p0 === 6) atkSlot.stackBoost = Math.min(180, atkSlot.stackBoost + p1);
        else if (p0 === 7) atkSlot.nextAtkMod = -p1;
      }
    }
  } else if (missFlag === 0) {
    pushLog(session, cur, `${cur === 0 ? '你' : 'AI '}的「${atkC.name}」使用「${action.name}」`, 'attack');
  }

  atkSlot.status |= ST_HAS_ATTACKED;
  if (board[foe][0].occ && board[foe][0].hp <= 0) {
    const koRes = handleActiveKo(session, foe, cur, true, extraPt);
    if (koRes.recoil > 0 && board[cur][0].occ) board[cur][0].hp -= koRes.recoil;
    if (koRes.cursolaKo && board[cur][0].occ) board[cur][0].hp = 0;
  }
  if (board[cur][0].occ && board[cur][0].hp <= 0) {
    handleActiveKo(session, cur, foe, false, 0);
  }
}

function finishTurnCheckup(session) {
  if (checkGameOutcome(session)) return;
  const cur = session.cur;
  const foe = 1 - cur;
  const { board, stadium, turn } = session;
  const healBlocked = healingBlocked(board);

  session.sweetsUsedLast[cur] = session.sweetsUsedThisTurn;
  if (session.delayedSlot[cur] < 4 && session.delayedDmg[cur] > 0) {
    const ds = session.delayedSlot[cur], dd = session.delayedDmg[cur];
    session.delayedSlot[cur] = 4; session.delayedDmg[cur] = 0;
    if (board[cur][ds].occ) {
      if (dd >= 9000) board[cur][ds].hp = 0; else board[cur][ds].hp -= dd;
      if (ds === 0) handleActiveKo(session, cur, foe, false, 0);
      else handleBenchKo(session, cur, foe, ds, false);
      if (checkGameOutcome(session)) return;
    }
  }

  for (let s = 0; s < 4; s++) {
    if (!board[foe][s].occ) continue;
    if (board[foe][s].tool === 13) { board[foe][s].tool = 0; board[foe][s].toolName1 = ''; }
    if (board[foe][s].tool2 === 13) { board[foe][s].tool2 = 0; board[foe][s].toolName2 = ''; }
  }

  if (board[cur][0].occ) {
    if (abActive(board, cur, 0, stadium, turn) && board[cur][0].card.abOp === 1) drawOne(session, cur);
    if (hasTool(board[cur][0], 19) && hasType(board[cur][0].card, 6) && board[foe][0].occ) {
      board[foe][0].hp -= 10; handleActiveKo(session, foe, cur, false, 0);
      if (checkGameOutcome(session)) return;
    }
    if (!healBlocked && hasTool(board[cur][0], 20) && board[cur][0].hp < board[cur][0].maxHp) {
      board[cur][0].hp = Math.min(board[cur][0].maxHp, board[cur][0].hp + 10);
    }
    if (!healBlocked && abActive(board, cur, 0, stadium, turn) && board[cur][0].card.abOp === 9 && board[cur][0].card.abVal === 4 && board[cur][0].hp < board[cur][0].maxHp) {
      board[cur][0].hp = Math.min(board[cur][0].maxHp, board[cur][0].hp + 20);
    }
    if (board[cur][0].status & ST_PARALYZE) board[cur][0].status &= ~ST_PARALYZE;
    board[cur][0].status &= ~(ST_CANT_RETREAT | ST_CANT_ATK_OPP | ST_OPP_MISS_FLIP | ST_SWITCHED_IN | ST_ATTACH_SLEEP | ST_NO_ENERGY_ATTACH | ST_DAMAGED_LAST);
    if (session.hadCantAtkSelf) board[cur][0].status &= ~ST_CANT_ATK_SELF;
    if (session.hadCantA1) board[cur][0].status &= ~ST_CANT_USE_A1;
    if (session.hadCantA2) board[cur][0].status &= ~ST_CANT_USE_A2;
    board[cur][0].weaken = 0;
    board[cur][0].costTax = 0;
    board[cur][0].retreatTax = 0;
    if (board[cur][0].shield < 0) board[cur][0].shield = 0;
  }

  if (stadium === 7 && !healBlocked) {
    for (let s = 0; s < 4; s++) if (board[cur][s].occ && eCnt(board[cur][s].ePack, 2) > 0) board[cur][s].hp = Math.min(board[cur][s].maxHp, board[cur][s].hp + 20);
  } else if (stadium === 8) {
    while (session.hands[cur].length < 3 && session.libs[cur].length > 0) drawOne(session, cur);
  }

  for (let pp = 0; pp < 2; pp++) {
    for (let s = 0; s < 4; s++) {
      const sl = board[pp][s];
      if (!sl.occ) continue;
      if (!healBlocked && hasTool(sl, 21) && sl.hp * 2 <= sl.maxHp) {
        sl.hp = Math.min(sl.maxHp, sl.hp + 30);
        if (sl.tool === 21) { sl.tool = 0; sl.toolName1 = ''; } else { sl.tool2 = 0; sl.toolName2 = ''; }
      }
      if (hasTool(sl, 22) && (sl.status & ST_SPECIAL_MASK)) {
        sl.status &= ~ST_SPECIAL_MASK;
        if (sl.tool === 22) { sl.tool = 0; sl.toolName1 = ''; } else { sl.tool2 = 0; sl.toolName2 = ''; }
      }
    }
  }

  if (turn <= 2) {
    for (let s = 0; s < 4; s++) {
      if (board[cur][s].occ && abActive(board, cur, s, stadium, turn) && board[cur][s].card.abOp === 9 && board[cur][s].card.abVal === 5) {
        slotAddE(board[cur][s], 3, 1);
      }
    }
  }
  if (board[foe][0].occ && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 9 && board[foe][0].card.abVal === 7 && session.libs[foe].length > 0) {
    const fc = board[foe][0].card;
    const matches = [];
    for (let li = 0; li < session.libs[foe].length; li++) {
      const x = session.libs[foe][li];
      if (x.isPokemon === 1 && x.stage === fc.stage + 1 && evoGroupMatches(x, fc)) matches.push(li);
    }
    if (matches.length > 0) {
      const [evc] = session.libs[foe].splice(matches[session.rng.nextU32() % matches.length], 1);
      applyEvolutionToSlot(session, foe, 0, evc);
    }
  }

  session.itemLock[cur] = 0;
  session.suppLock[cur] = 0;
  session.evoLock[cur] = 0;
  session.koLastTurn[cur] = 0;

  // Pokémon Checkup between turns
  for (let p = 0; p < 2; p++) {
    const opp = 1 - p;
    if (!healBlocked) {
      for (let k = 0; k < 4; k++) if (abActive(board, p, k, stadium, turn) && board[p][k].card.abOp === 9 && board[p][k].card.abVal === 6) {
        for (let s = 0; s < 4; s++) if (board[p][s].occ) board[p][s].hp = Math.min(board[p][s].maxHp, board[p][s].hp + 10);
      }
    }
    if (!board[p][0].occ) continue;
    if (board[p][0].status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) {
      let pdmg = (board[p][0].status & ST_TOXIC40) ? 40 : (board[p][0].status & ST_TOXIC20) ? 20 : 10;
      for (let s = 0; s < 4; s++) if (abActive(board, opp, s, stadium, turn) && board[opp][s].card.abOp === 17 && board[opp][s].card.abVal === 3) pdmg += 10;
      board[p][0].hp -= pdmg;
      pushLog(session, p, `寶可夢檢查：${p === 0 ? '我方' : 'AI '}「${board[p][0].card.name}」受中毒傷害 ${pdmg} 點`, 'status');
      handleActiveKo(session, p, opp, false, 0);
      if (!board[p][0].occ) continue;
    }
    if (board[p][0].status & ST_BURN) {
      board[p][0].hp -= 20;
      const cured = session.rng.flipCoin(null);
      if (cured) board[p][0].status &= ~ST_BURN;
      pushLog(session, p, `寶可夢檢查：${p === 0 ? '我方' : 'AI '}「${board[p][0].card.name}」受灼傷 20 點${cured ? '（擲出正面治癒！）' : ''}`, 'status');
      handleActiveKo(session, p, opp, false, 0);
      if (!board[p][0].occ) continue;
    }
    if (board[p][0].status & (ST_SLEEP | ST_DEEP_SLEEP)) {
      let nm = 0;
      for (let s = 0; s < 4; s++) if (abActive(board, opp, s, stadium, turn) && board[opp][s].card.abOp === 9 && board[opp][s].card.abVal === 1) nm += 20;
      if (nm > 0) {
        board[p][0].hp -= nm;
        handleActiveKo(session, p, opp, false, 0);
        if (!board[p][0].occ) continue;
      }
      const deep = (board[p][0].status & ST_DEEP_SLEEP) !== 0;
      const woke = deep ? (session.rng.flipCoin(null) && session.rng.flipCoin(null)) : session.rng.flipCoin(null);
      if (woke) {
        board[p][0].status &= ~(ST_SLEEP | ST_DEEP_SLEEP);
        pushLog(session, p, `「${board[p][0].card.name}」清醒了！`, 'status');
      }
    }
    if (board[opp][0].occ && abActive(board, opp, 0, stadium, turn) && board[opp][0].card.abOp === 9) {
      const gv = board[opp][0].card.abVal;
      if (gv === 2 || gv === 3) {
        board[p][0].hp -= 10;
        handleActiveKo(session, p, opp, false, 0);
        if (gv === 3) {
          for (let bs = 1; bs < 4; bs++) if (board[p][bs].occ && !benchDmgBlocked(board, p, bs, false, stadium, turn)) { board[p][bs].hp -= 10; handleBenchKo(session, p, opp, bs, false); }
        }
      }
    }
  }

  if (checkGameOutcome(session)) return;
  if (session.pendingPromoteSide != null) {
    session.pendingNextTurnSide = foe;
    return;
  }
  if (session.turn >= 50) {
    session.phase = 'finished'; session.winner = 2;
    pushLog(session, -1, '已達最大回合上限（50 回合），本局以平手結束', 'result');
    return;
  }
  beginTurn(session, foe);
}

export function resolvePromoteChoice(session, benchSlot) {
  if (session.phase !== 'need_promote' || session.pendingPromoteSide !== 0) return false;
  if (!session.board[0][benchSlot]?.occ) return false;
  session.board[0][0] = session.board[0][benchSlot];
  session.board[0][benchSlot] = makeEmptySlot();
  session.board[0][0].status &= ~ST_HAS_ATTACKED;
  session.pendingPromoteSide = null;
  pushLog(session, 0, `你派出「${session.board[0][0].card.name}」接替出戰`, 'switch');
  if (checkGameOutcome(session)) return true;

  if (session.pendingNextTurnSide != null) {
    const nxt = session.pendingNextTurnSide;
    session.pendingNextTurnSide = null;
    session.pendingEndTurnCheckup = false;
    if (session.turn >= 50) {
      session.phase = 'finished'; session.winner = 2;
      pushLog(session, -1, '已達最大回合上限（50 回合），本局以平手結束', 'result');
      return true;
    }
    beginTurn(session, nxt);
  } else if (session.pendingEndTurnCheckup) {
    session.pendingEndTurnCheckup = false;
    finishTurnCheckup(session);
  } else {
    session.phase = session.cur === 0 ? 'player_turn' : 'ai_turn';
  }
  return true;
}

export function resolveGustChoice(session, benchSlot) {
  if (!session.pendingGust || !session.board[0][benchSlot]?.occ) return false;
  swapActiveWithBench(session.board, 0, benchSlot);
  pushLog(session, 0, `你選擇讓「${session.board[0][0].card.name}」換上戰鬥場`, 'switch');
  session.pendingGust = null;
  if (session.pendingEndTurnCheckup) {
    session.pendingEndTurnCheckup = false;
    finishTurnCheckup(session);
  } else {
    session.phase = session.cur === 0 ? 'player_turn' : 'ai_turn';
  }
  return true;
}

export function applyPlayerEnergyPick(session, slotIdx) {
  const pick = session?.pendingEnergyPick;
  if (!pick || session.phase !== 'need_energy_pick') return false;
  if (!Array.isArray(pick.options) || !pick.options.includes(slotIdx)) return false;
  const sl = session.board[0][slotIdx];
  if (!sl?.occ || !Array.isArray(pick.queue) || !pick.queue.length) return false;

  const item = pick.queue.shift();
  const srcName = pick.sourceName || '招式效果';
  if (item.fromSlot != null) {
    const srcSlot = session.board[0][item.fromSlot];
    if (srcSlot?.occ && srcSlot.energy > 0) {
      const moved = slotMoveTypedE(srcSlot, sl, item.moveEtype ?? item.etype, item.count);
      pushLog(session, 0, `你透過「${srcName}」將 ${moved} 顆能量改附給「${sl.card.name}」`, 'energy');
    }
  } else {
    slotAddE(sl, item.etype, item.count);
    pushLog(session, 0, `你透過「${srcName}」為「${sl.card.name}」附著了 ${item.count} 顆[${ENERGY_ZH[item.etype] || '無'}]能量`, 'energy');
  }

  pick.options = pick.options.filter((s) => session.board[0][s]?.occ && (!pick.uniqueSlots || s !== slotIdx));
  if (pick.queue.length > 0 && pick.options.length > 0) {
    return true;
  }

  session.pendingEnergyPick = null;
  if (checkGameOutcome(session)) return true;
  if (session.pendingPromoteSide != null) {
    session.phase = 'need_promote';
    return true;
  }
  if (session.pendingGust) {
    session.phase = 'need_gust_pick';
    return true;
  }
  if (session.pendingEndTurnCheckup) {
    session.pendingEndTurnCheckup = false;
    finishTurnCheckup(session);
  } else {
    session.phase = session.cur === 0 ? 'player_turn' : 'ai_turn';
  }
  return true;
}

export function stepAiTurn(session) {
  if (session.phase !== 'ai_turn' || session.cur !== 1) return { doneTurn: false, action: null };
  if (session.aiStepsTaken >= 10) {
    finishTurnCheckup(session);
    return { doneTurn: true, action: { kind: 'end_turn', label: '結束回合' } };
  }
  const best = getRecommendedAction(session, 1, session.aiWeights) || { kind: 'end_turn', key: 'end_turn', label: '結束回合' };
  session.aiStepsTaken++;
  const res = applyPlayAction(session, 1, best);
  if (session.pendingGust) {
    session.phase = 'need_gust_pick';
  }
  const doneTurn = Boolean(
    res.endedTurn
    || session.phase === 'finished'
    || session.phase === 'player_turn'
    || session.phase === 'need_promote'
    || session.phase === 'need_gust_pick'
  );
  return { doneTurn, action: best };
}

export function computePlayDropZones(session, dragSpec) {
  if (!session || !dragSpec) return [];
  const { phase, cur, board, hands } = session;

  if (phase === 'setup') {
    if (dragSpec.kind === 'hand') {
      const uid = Number(dragSpec.uid);
      const basicOk = hands[0].some((c) => c.uid === uid && c.isPokemon === 1 && c.stage === 0 && !isFossil(c));
      if (!basicOk) return [];
      return [0, 1, 2, 3].map((s) => ({
        zoneType: 'board',
        side: 0,
        slot: s,
        label: s === 0 ? '設為首發' : `放備戰 ${s}`,
        tone: 'green',
        setupOp: 'place'
      }));
    }
    if (dragSpec.kind === 'setup-board') {
      const srcSlot = Number(dragSpec.slot);
      if (srcSlot < 0 || srcSlot > 3 || !board[0][srcSlot]?.occ) return [];
      const out = [0, 1, 2, 3]
        .filter((s) => s !== srcSlot)
        .map((s) => ({
          zoneType: 'board',
          side: 0,
          slot: s,
          label: s === 0 ? '換為首發' : `移至備戰 ${s}`,
          tone: 'green',
          setupOp: 'place'
        }));
      out.push({ zoneType: 'setup-hand', srcSlot, label: '收回合手牌', tone: 'green', setupOp: 'return' });
      return out;
    }
    return [];
  }

  if (phase !== 'player_turn' || cur !== 0) return [];
  const legal = getLegalActions(session, 0);

  if (dragSpec.kind === 'hand') {
    const uid = Number(dragSpec.uid);
    const acts = legal.filter((a) => a.uid === uid);
    if (!acts.length) return [];
    const drops = [];
    for (const act of acts) {
      if (act.kind === 'place_basic') {
        for (let s = 1; s < 4; s++) {
          if (!board[0][s].occ) {
            drops.push({
              zoneType: 'board',
              side: 0,
              slot: s,
              label: `放備戰 ${s}`,
              tone: 'green',
              action: { ...act, benchSlot: s }
            });
          }
        }
      } else if (act.kind === 'evolve') {
        drops.push({
          zoneType: 'board',
          side: 0,
          slot: act.boardSlot,
          label: `進化為「${act.card.name}」`,
          tone: 'gold',
          action: act
        });
      } else if (act.kind === 'trainer') {
        if (act.targetType === 'ally' || act.targetType === 'bench_energy') {
          for (const s of act.targets || []) {
            drops.push({
              zoneType: 'board',
              side: 0,
              slot: s,
              label: act.trnKind === 5 ? '裝備道具' : (act.trnKind === 6 && act.trnSub === 2 ? '從牌庫進化' : '對其使用'),
              tone: (act.trnKind === 6 && act.trnSub === 2) ? 'gold' : 'cyan',
              action: { ...act, targetSlot: s }
            });
          }
        } else if (act.targetType === 'enemy_bench') {
          for (const s of act.targets || []) {
            drops.push({
              zoneType: 'board',
              side: 1,
              slot: s,
              label: '強制上場',
              tone: 'cyan',
              action: { ...act, targetSlot: s }
            });
          }
        } else if (act.targetType === 'rare_candy') {
          const bySlot = new Map();
          for (const pair of act.targets || []) {
            if (!bySlot.has(pair.s)) bySlot.set(pair.s, []);
            bySlot.get(pair.s).push(pair);
          }
          for (const [s, pairs] of bySlot.entries()) {
            drops.push({
              zoneType: 'board',
              side: 0,
              slot: s,
              label: '奇異糖果進化',
              tone: 'gold',
              rareCandyAction: act,
              rareCandyPairs: pairs
            });
          }
        } else {
          drops.push({
            zoneType: 'field',
            label: act.trnKind === 7 ? '發動競技場' : `使用「${act.card.name}」`,
            tone: 'cyan',
            action: act
          });
        }
      }
    }
    return drops;
  }

  if (dragSpec.kind === 'energy') {
    return legal
      .filter((a) => a.kind === 'attach_energy')
      .map((act) => ({
        zoneType: 'board',
        side: 0,
        slot: act.boardSlot,
        label: `附著 [${ENERGY_ZH[act.etype]}]`,
        tone: 'cyan',
        action: act
      }));
  }

  if (dragSpec.kind === 'board-active') {
    const drops = [];
    for (const ret of legal.filter((a) => a.kind === 'retreat')) {
      drops.push({
        zoneType: 'board',
        side: 0,
        slot: ret.benchSlot,
        label: '撤退換人',
        tone: 'cyan',
        action: ret
      });
    }
    const atks = legal.filter((a) => a.kind === 'attack');
    if (atks.length === 1) {
      const a = atks[0];
      if (a.targets?.length) {
        for (const ts of a.targets) {
          drops.push({
            zoneType: 'board',
            side: 1,
            slot: ts,
            label: `攻擊「${a.name}」`,
            tone: 'cyan',
            action: { ...a, targetSlot: ts }
          });
        }
      } else if (board[1][0]?.occ) {
        drops.push({
          zoneType: 'board',
          side: 1,
          slot: 0,
          label: `攻擊「${a.name}」`,
          tone: 'cyan',
          action: a
        });
      }
    } else if (atks.length >= 2 && board[1][0]?.occ) {
      drops.push({
        zoneType: 'board',
        side: 1,
        slot: 0,
        label: '選擇招式攻擊',
        tone: 'cyan',
        openActiveMenu: true
      });
    }
    return drops;
  }

  if (dragSpec.kind === 'board-bench') {
    const srcSlot = Number(dragSpec.slot);
    const ret = legal.find((a) => a.kind === 'retreat' && a.benchSlot === srcSlot);
    if (!ret) return [];
    return [{
      zoneType: 'board',
      side: 0,
      slot: 0,
      label: '撤退上場',
      tone: 'cyan',
      action: ret
    }];
  }

  return [];
}
