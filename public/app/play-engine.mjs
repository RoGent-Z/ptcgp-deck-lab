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
const ST_PREVENT_DAMAGE = 1 << 28;

const ST_LEAVE_ACTIVE_CLEAR = ST_SPECIAL_MASK
  | ST_CANT_RETREAT | ST_CANT_ATK_SELF | ST_CANT_ATK_OPP
  | ST_CANT_USE_A1 | ST_CANT_USE_A2
  | ST_OPP_MISS_FLIP | ST_PERM_MISS_FLIP
  | ST_NO_WEAKNESS | ST_NO_ABILITY | ST_ATTACH_SLEEP | ST_NO_ENERGY_ATTACH
  | ST_IMMUNE_BASIC | ST_IMMUNE_LE40 | ST_PREVENT_DAMAGE | ST_RETREAT_TRAP;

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
const H_MESPRIT = 3814;
const H_SILCOON = 38335;
const H_CASCOON = 25922;
const H_POLIWHIRL = 4322;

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
    occ: false, card: null, prevCards: [], hp: 0, maxHp: 0, hpAuraBonus: 0,
    energy: 0, ePack: 0,
    tool: 0, tool2: 0, toolName1: '', toolName2: '', toolCard1: null, toolCard2: null,
    status: 0, shield: 0, shieldEx: 0, vulnSelf: 0, vulnFoeNext: 0, vulnFoeTurn: -99, counter: 0,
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

// The packed counters retain 4 bits per type for compatibility. Only slots
// above that limit need overflow storage.
function slotEnergyCount(sl, type) {
  return eCnt(sl.ePack, type) + (sl.extraEnergy?.[type] || 0);
}

function setSlotEnergyCount(sl, type, count) {
  const shift = type * 4;
  sl.ePack = ((sl.ePack & ~(15 << shift)) | (Math.min(15, count) << shift)) >>> 0;
  if (count > 15 || sl.extraEnergy) {
    sl.extraEnergy ??= Array(8).fill(0);
    sl.extraEnergy[type] = Math.max(0, count - 15);
  }
}

function slotTypedTotal(sl) {
  let total = 0;
  for (let t = 0; t < 8; t++) total += slotEnergyCount(sl, t);
  return total;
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
    const cnt = slotEnergyCount(slot, t);
    for (let k = 0; k < cnt; k++) { out.push(ENERGY_KEYS[t]); typed++; }
  }
  const cCount = Math.max(0, slot.energy - typed);
  for (let k = 0; k < cCount; k++) out.push('colorless');
  return out;
}

function slotAddE(sl, etype, n = 1) {
  if (n <= 0) return;
  const added = Math.min(n, 255 - sl.energy);
  sl.energy += added;
  if (etype >= 0 && etype < 8) setSlotEnergyCount(sl, etype, slotEnergyCount(sl, etype) + added);
}

function resolveZoneAttachment(session, side, slot, etype) {
  const { board, libs } = session;
  const foe = 1 - side;
  const sl = board[side][slot];
  if (abActive(board, side, slot, session.stadium, session.turn) && sl.card.abOp === 7 && (sl.card.abTrnEtype === 255 || sl.card.abTrnEtype === etype)) {
    const av = sl.card.abVal;
    if (av < 100 && board[foe][0].occ) {
      board[foe][0].hp -= av;
      pushLog(session, side, `「${sl.card.name}」特性造成對手戰鬥寶可夢 ${av} 點傷害！`, 'ability');
      pushBattleFx(session, {
        kind: 'ability',
        side,
        slot,
        uid: sl.card?.uid || '',
        cardId: sl.card.cardId || '',
        monName: sl.card.name || '',
        name: getAbilityName(sl.card),
        energyType: getCardEnergyKey(sl.card),
        abilityMode: 'damage',
        targetSide: foe,
        targetSlot: 0,
        targetUid: board[foe][0].card?.uid || '',
        damage: av,
        isKo: board[foe][0].hp <= 0
      });
      handleActiveKo(session, foe, side, false, 0);
    } else if (av >= 100 && av < 200 && !healingBlocked(board)) {
      healSlotWithFx(session, side, slot, av - 100);
    } else if (av === 200 && slot === 0) applyStatus(board, side, 0, ST_SLEEP, session.stadium, session.turn, false);
    else if (av === 201) {
      const matches = libs[side].filter((evc) => evc.isPokemon === 1 && evc.stage === sl.card.stage + 1 && evoGroupMatches(evc, sl.card));
      if (matches.length) {
        const chosen = matches[session.rng.nextU32() % matches.length];
        libs[side].splice(libs[side].indexOf(chosen), 1);
        applyEvolutionToSlot(session, side, slot, chosen, false);
      }
    }
  }
  if (board[side][slot] === sl) applyElectromagneticWall(session, side, slot);
}

// Only Energy Zone attachments trigger Electromagnetic Wall, not transfers
// or recovery from the discard pile. Resolve the attachment before damage.
function applyElectromagneticWall(session, side, slot) {
  const { board, stadium, turn } = session;
  const foe = 1 - side;
  const wall = board[foe][0];
  const target = board[side][slot];
  if (!wall.occ || wall.card.abOp !== 20 || !target?.occ || !abActive(board, foe, 0, stadium, turn)
      || benchDmgBlocked(board, side, slot, false, stadium, turn)) return;
  const damage = wall.card.abVal;
  target.hp -= damage;
  pushLog(session, foe, `「${wall.card.name}」的電磁牆對「${target.card.name}」造成 ${damage} 點傷害！`, 'ability');
  pushBattleFx(session, {
    kind: 'ability',
    side: foe,
    slot: 0,
    uid: wall.card?.uid || '',
    cardId: wall.card.cardId || '',
    monName: wall.card.name || '',
    name: getAbilityName(wall.card),
    energyType: getCardEnergyKey(wall.card, 'lightning'),
    abilityMode: 'damage',
    targetSide: side,
    targetSlot: slot,
    targetUid: target.card?.uid || '',
    damage,
    isKo: target.hp <= 0
  });
  if (slot === 0) handleActiveKo(session, side, foe, false, 0);
  else handleBenchKo(session, side, foe, slot, false);
}

function slotClearE(sl) {
  sl.energy = 0;
  sl.ePack = 0;
  sl.extraEnergy = null;
}

function slotRemTypedE(sl, etype, n = 1) {
  if (etype < 0 || etype >= 8 || n <= 0 || sl.energy === 0) return 0;
  const have = slotEnergyCount(sl, etype);
  const take = Math.min(have, n, sl.energy);
  if (take <= 0) return 0;
  setSlotEnergyCount(sl, etype, have - take);
  sl.energy = Math.max(0, sl.energy - take);
  return take;
}

function slotRemAnyE(sl, n = 1, keepEcost = 0) {
  if (n <= 0 || sl.energy === 0) return 0;
  let rem = Math.min(n, sl.energy);
  let removed = 0;
  const cSurp = Math.max(0, sl.energy - slotTypedTotal(sl));
  if (cSurp > 0) {
    const tk = Math.min(rem, cSurp);
    sl.energy -= tk; rem -= tk; removed += tk;
  }
  for (let t = 0; t < 8 && rem > 0; t++) {
    const have = slotEnergyCount(sl, t);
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
    const cnt = slotEnergyCount(src, t);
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

function moveOneEnergy(src, dst, type) {
  if (type < 8) return slotMoveTypedE(src, dst, type, 1);
  if (type !== 9 || !decodeSlotEnergyList(src).includes('colorless')) return 0;
  src.energy--;
  slotAddE(dst, 9, 1);
  return 1;
}

function moveRandomEnergy(session, src, dst, count) {
  let moved = 0;
  while (moved < count && src.energy > 0) {
    const pool = decodeSlotEnergyList(src);
    const type = ENERGY_KEYS.indexOf(pool[session.rng.nextU32() % pool.length]);
    if (!moveOneEnergy(src, dst, type)) break;
    moved++;
  }
  return moved;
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
        const want = cardMaxReqT(dst.card, t) > slotEnergyCount(dst, t);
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
      const want = cardMaxReqT(dst.card, t) > slotEnergyCount(dst, t);
      if (pass === 0 && !want) continue;
      const tk = slotRemTypedE(src, t, maxN - moved);
      if (tk > 0) { slotAddE(dst, t, tk); moved += tk; }
    }
  }
  if (moved < maxN) {
    const cSurp = Math.max(0, src.energy - slotTypedTotal(src));
    const tk = Math.min(cSurp, maxN - moved);
    if (tk > 0) { src.energy -= tk; slotAddE(dst, 9, tk); moved += tk; }
  }
  return moved;
}

function recordDiscardedEnergy(session, side, etype, count = 1) {
  if (!session || count <= 0) return;
  if (!session.discardedEnergies) session.discardedEnergies = [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]];
  let t = etype;
  if (t < 0 || t >= 8) {
    const m = session.deckEmask?.[side] || 0;
    t = 0;
    for (let k = 0; k < 8; k++) { if (m & (1 << k)) { t = k; break; } }
  }
  session.discardedEnergies[side][t] += count;
  session.energyDiscarded[side] = 1;
}

function recordDiscardedSlotEnergies(session, side, sl) {
  if (!session || !sl || sl.energy <= 0) return;
  let typed = 0;
  for (let t = 0; t < 8; t++) {
    const cnt = slotEnergyCount(sl, t);
    if (cnt > 0) {
      recordDiscardedEnergy(session, side, t, cnt);
      typed += cnt;
    }
  }
  const cSurp = Math.max(0, sl.energy - typed);
  if (cSurp > 0) recordDiscardedEnergy(session, side, 9, cSurp);
}

function totalDiscardedEnergyCount(session, side, etype = -1) {
  const arr = session?.discardedEnergies?.[side];
  if (!arr) return 0;
  if (etype >= 0 && etype < 8) return arr[etype] || 0;
  let s = 0;
  for (let t = 0; t < 8; t++) s += arr[t] || 0;
  return s;
}

function syncEnergyDiscardedFlag(session, side) {
  session.energyDiscarded[side] = totalDiscardedEnergyCount(session, side) > 0 ? 1 : 0;
}

function takeDiscardedEnergy(session, side, modeOrType = -1, count = 1) {
  const arr = session?.discardedEnergies?.[side];
  if (!arr || count <= 0) return [];
  const out = [];
  if (modeOrType >= 0 && modeOrType < 8) {
    const take = Math.min(count, arr[modeOrType] || 0);
    if (take > 0) {
      arr[modeOrType] -= take;
      for (let i = 0; i < take; i++) out.push(modeOrType);
    }
  } else if (modeOrType === -2) {
    // Up to `count` DISTINCT energy types (e.g. Professor Sada / 奧琳博士)
    const avail = [];
    for (let t = 0; t < 8; t++) if ((arr[t] || 0) > 0) avail.push(t);
    shuffleArr(avail, session.rng);
    for (let i = 0; i < Math.min(count, avail.length); i++) {
      const t = avail[i];
      arr[t] -= 1;
      out.push(t);
    }
  } else {
    // Random energy from discard pool (e.g. Lusamine / 露莎米奈)
    for (let k = 0; k < count; k++) {
      const pool = [];
      for (let t = 0; t < 8; t++) {
        for (let c = 0; c < (arr[t] || 0); c++) pool.push(t);
      }
      if (!pool.length) break;
      const pick = pool[session.rng.nextU32() % pool.length];
      arr[pick] -= 1;
      out.push(pick);
    }
  }
  syncEnergyDiscardedFlag(session, side);
  return out;
}

function discardSlotTypedE(session, side, sl, etype, n = 1) {
  const tk = slotRemTypedE(sl, etype, n);
  if (tk > 0) recordDiscardedEnergy(session, side, etype, tk);
  return tk;
}

function discardRandomEnergy(session, sides, n, onlySlot = null) {
  let removed = 0;
  while (removed < n) {
    const pool = [];
    for (const side of sides) {
      for (const sl of onlySlot ? [onlySlot] : session.board[side]) {
        if (!sl?.occ) continue;
        for (let k = 0; k < sl.energy; k++) pool.push([side, sl, k]);
      }
    }
    if (!pool.length) break;
    const [owner, slot, index] = pool[session.rng.nextU32() % pool.length];
    let offset = index;
    let type = 0;
    for (; type < 8; type++) {
      const count = slotEnergyCount(slot, type);
      if (offset < count) break;
      offset -= count;
    }
    if (type < 8) discardSlotTypedE(session, owner, slot, type);
    else {
      slot.energy--;
      recordDiscardedEnergy(session, owner, 9, 1);
    }
    removed++;
  }
  return removed;
}

function discardSlotAnyE(session, side, sl, n = 1, keepEcost = 0) {
  if (!sl || n <= 0 || sl.energy === 0) return 0;
  let rem = Math.min(n, sl.energy);
  let removed = 0;
  const cSurp = Math.max(0, sl.energy - slotTypedTotal(sl));
  if (cSurp > 0) {
    const tk = Math.min(rem, cSurp);
    sl.energy -= tk; rem -= tk; removed += tk;
    recordDiscardedEnergy(session, side, 9, tk);
  }
  for (let t = 0; t < 8 && rem > 0; t++) {
    const have = slotEnergyCount(sl, t);
    const keep = eCnt(keepEcost, t);
    if (have > keep) {
      const tk = slotRemTypedE(sl, t, Math.min(have - keep, rem));
      if (tk > 0) { recordDiscardedEnergy(session, side, t, tk); rem -= tk; removed += tk; }
    }
  }
  for (let t = 0; t < 8 && rem > 0; t++) {
    const tk = slotRemTypedE(sl, t, rem);
    if (tk > 0) { recordDiscardedEnergy(session, side, t, tk); rem -= tk; removed += tk; }
  }
  return removed;
}

function discardSlotAllE(session, side, sl) {
  if (!sl || sl.energy <= 0) return 0;
  const tot = sl.energy;
  recordDiscardedSlotEnergies(session, side, sl);
  slotClearE(sl);
  return tot;
}

function countDistinctBoardTypes(boardSide) {
  const types = new Set();
  for (let s = 0; s < 4; s++) {
    if (!boardSide[s]?.occ) continue;
    const c = boardSide[s].card;
    if (c.typeCode >= 0 && c.typeCode < 10) types.add(c.typeCode);
    if (c.type2Code >= 0 && c.type2Code < 10) types.add(c.type2Code);
  }
  return types.size;
}

function recordCoinBatch(session, actor, sourceName, flips, extra = {}) {
  if (!session || !Array.isArray(flips) || !flips.length) return;
  const heads = flips.filter(Boolean).length;
  session.lastCoinFlip = {
    id: ++session.coinSeq,
    sourceName: sourceName || '投擲硬幣',
    flips: [...flips],
    rerollBy: extra.rerollBy || '',
    prevFlips: Array.isArray(extra.prevFlips) && extra.prevFlips.length ? [...extra.prevFlips] : null
  };
  const seqText = flips.map((h) => (h ? '正' : '反')).join('・');
  const rrText = extra.rerollBy ? `（${extra.rerollBy}重擲）` : '';
  pushLog(session, actor, `「${sourceName || '擲硬幣'}」${rrText}擲硬幣：${seqText}（${heads}/${flips.length} 正）`, 'coin');
}

function rollCoinBatch(session, { count = 1, untilTails = false, maxFlips = 12, noGuaranteed = false } = {}) {
  const flips = [];
  const ctx = noGuaranteed ? null : session;
  if (untilTails) {
    const cap = Math.max(1, maxFlips || 10);
    for (let k = 0; k < cap; k++) {
      const h = session.rng.flipCoin(ctx);
      flips.push(h);
      if (!h) break;
    }
  } else {
    const n = Math.max(0, Math.min(maxFlips || 12, count));
    for (let k = 0; k < n; k++) {
      flips.push(session.rng.flipCoin(ctx));
    }
  }
  return flips;
}

function canUseVictini(session, side, atkC) {
  if (!session || session.victiniUsed || !atkC || !hasType(atkC, 1)) return false;
  return session.board[side].some((x, s) => abActive(session.board, side, s, session.stadium, session.turn) && x.card.abOp === 15 && x.card.abVal === 12);
}

function canUseGholdengo(session, side) {
  if (!session || session.gholdengoUsed) return false;
  return session.board[side].some((x, s) => abActive(session.board, side, s, session.stadium, session.turn) && x.card.abOp === 15 && x.card.abVal === (12 | (1 << 8)));
}

function resolveCoinBatchWithReroll(session, opts, onResolved) {
  const { actor = session.cur, sourceName = '投擲硬幣', count = 1, untilTails = false, maxFlips = 12, rerollKind = null, preFlips = null, endTurnAfter = false } = opts || {};
  if (Array.isArray(preFlips)) {
    onResolved(preFlips);
    return true;
  }
  const flips = rollCoinBatch(session, { count, untilTails, maxFlips });
  const hasTails = flips.some((f) => !f);
  const canReroll = (rerollKind === 'victini' && !session.victiniUsed) || (rerollKind === 'gholdengo' && !session.gholdengoUsed);

  if (canReroll && hasTails) {
    if (actor === 0 && !session.autoPromotePlayer) {
      recordCoinBatch(session, 0, sourceName, flips);
      const isVic = rerollKind === 'victini';
      const abLabel = isVic ? '比克提尼・勝利之星' : '賽富豪・輝煌金幣';
      const btnLabel = isVic ? '發動「勝利之星」重擲' : '發動「輝煌金幣」重擲';
      const heads = flips.filter(Boolean).length;
      if (endTurnAfter) session.pendingEndTurnCheckup = true;
      session.pendingChoice = {
        kind: isVic ? 'victini_reroll' : 'gholdengo_reroll',
        sourceName: abLabel,
        label: `「${abLabel}」— 「${sourceName}」擲出 ${heads}/${flips.length} 正面，是否發動特性重擲？`,
        coins: [...flips],
        options: [
          { id: 'reroll', label: btnLabel },
          { id: 'keep', label: '保留目前結果' }
        ],
        onSelect: (sess, choiceId) => {
          let finalFlips = flips;
          if (choiceId === 'reroll') {
            if (isVic) sess.victiniUsed = true;
            else sess.gholdengoUsed = true;
            finalFlips = rollCoinBatch(sess, { count, untilTails, maxFlips });
            recordCoinBatch(sess, 0, sourceName, finalFlips, {
              rerollBy: isVic ? '勝利之星' : '輝煌金幣',
              prevFlips: flips
            });
          }
          onResolved(finalFlips);
        }
      };
      return false;
    }
    // AI / autoPromotePlayer smart EV reroll
    const heads = flips.filter(Boolean).length;
    const shouldReroll = untilTails ? heads === 0 : (heads * 2 < flips.length);
    if (shouldReroll) {
      const isVic = rerollKind === 'victini';
      if (isVic) session.victiniUsed = true;
      else session.gholdengoUsed = true;
      const newFlips = rollCoinBatch(session, { count, untilTails, maxFlips });
      recordCoinBatch(session, actor, sourceName, newFlips, {
        rerollBy: isVic ? '勝利之星' : '輝煌金幣',
        prevFlips: flips
      });
      onResolved(newFlips);
      return true;
    }
  }

  recordCoinBatch(session, actor, sourceName, flips);
  onResolved(flips);
  return true;
}

function cureOneRandomStatus(sl, rng) {
  if (!sl?.occ) return false;
  const active = [];
  if (sl.status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) active.push(ST_POISON | ST_TOXIC20 | ST_TOXIC40);
  if (sl.status & ST_BURN) active.push(ST_BURN);
  if (sl.status & (ST_SLEEP | ST_DEEP_SLEEP)) active.push(ST_SLEEP | ST_DEEP_SLEEP);
  if (sl.status & ST_PARALYZE) active.push(ST_PARALYZE);
  if (sl.status & ST_CONFUSE) active.push(ST_CONFUSE);
  if (!active.length) return false;
  const pick = active[rng.nextU32() % active.length];
  sl.status &= ~pick;
  return true;
}

function changeMaxHp(slot, delta) {
  const oldMax = slot.maxHp;
  slot.maxHp = Math.max(10, oldMax + delta);
  if (slot.hp > 0) {
    slot.hp += slot.maxHp - oldMax;
    if (slot.hp <= 0) slot.lostHpBonus = true;
  }
}

function removeStadium(session) {
  if (session.stadium === 3) {
    for (const team of session.board) for (const sl of team) {
      if (sl.occ && sl.card.stage === 0) changeMaxHp(sl, -20);
    }
  }
  if (session.stadiumCard && session.stadiumOwner >= 0) {
    recordDiscardCard(session, session.stadiumCard, session.stadiumOwner);
  }
  session.stadium = 0;
  session.stadiumName = '';
  session.stadiumCardId = '';
  session.stadiumOwner = -1;
  session.stadiumCard = null;
}

function syncDynamicHpAuras(session, side) {
  if (!session?.board?.[side]) return;
  const { board, stadium, turn } = session;
  let lilligantBonus = 0;
  for (let k = 0; k < 4; k++) {
    if (abActive(board, side, k, stadium, turn) && board[side][k].card.abOp === 18 && board[side][k].card.abVal === 20) {
      lilligantBonus += 20;
    }
  }
  for (let s = 0; s < 4; s++) {
    const sl = board[side][s];
    if (!sl?.occ) continue;
    let want = 0;
    if (hasType(sl.card, 0)) want += lilligantBonus;
    if (abActive(board, side, s, stadium, turn) && sl.card.abOp === 18 && sl.card.abVal === 99) {
      const cntHp = sl.card.abTrnEtype < 8
        ? effTypedEnergy(board, side, s, sl.card.abTrnEtype, stadium, turn)
        : effEnergy(board, side, s, stadium, turn);
      want += cntHp * 30;
    }
    const prev = sl.hpAuraBonus || 0;
    const delta = want - prev;
    if (delta !== 0) {
      sl.hpAuraBonus = want;
      changeMaxHp(sl, delta);
    }
  }
}

function cureImmuneStatuses(session, side) {
  if (!session?.board?.[side]) return;
  const { board, stadium, turn } = session;
  for (let s = 0; s < 4; s++) {
    const sl = board[side][s];
    if (!sl?.occ || !(sl.status & ST_SPECIAL_MASK)) continue;
    if (hasStatusImmunity(board, side, s, stadium, turn, false)) {
      sl.status &= ~ST_SPECIAL_MASK;
    } else if (abActive(board, side, s, stadium, turn) && sl.card.abOp === 17 && sl.card.abVal === 8) {
      sl.status &= ~(ST_SLEEP | ST_DEEP_SLEEP);
    }
  }
}

function calcBenchDmgBonus(session, cur) {
  const atkC = session?.board?.[cur]?.[0]?.card;
  if (!atkC) return 0;
  if (session.namedBoostBench && session.namedBoost > 0 && matchesTrnHashes(atkC, session.namedBoostH1, session.namedBoostH2)) {
    return session.namedBoost;
  }
  return 0;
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
    case 11: return board[p].some((x, k) => k !== s && x.occ && x.card.nameHash === H_UNOWN && x.card.abOp !== sl.card.abOp);
    case 12: return sl.energy > 0;
    case 13: return s > 0;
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
  const cnt = slotEnergyCount(board[p][s], etype);
  if (etype === 0 && hasType(board[p][s].card, 0) && hasSerperior(board, p, stadium, turn)) return cnt * 2;
  return cnt;
}

function effEnergy(board, p, s, stadium, turn) {
  const e = board[p][s].energy;
  if (hasType(board[p][s].card, 0) && hasSerperior(board, p, stadium, turn)) {
    return e + slotEnergyCount(board[p][s], 0);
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
    if ((m & (1 << t)) && cardMaxReqT(sl.card, t) > slotEnergyCount(sl, t)) return t;
  }
  for (let t = 0; t < 8; t++) {
    if (cardMaxReqT(sl.card, t) > slotEnergyCount(sl, t)) return t;
  }
  for (let t = 0; t < 8; t++) if (m & (1 << t)) return t;
  return 1;
}

function hasStatusImmunity(board, p, s, stadium, turn, byAttack = false) {
  const sl = board[p][s];
  if (!sl.occ) return true;
  if (hasTool(sl, 12) && hasType(sl.card, 7)) return true;
  if (byAttack && hasTool(sl, 15)) return true;
  if (abActive(board, p, s, stadium, turn)) {
    if (sl.card.abOp === 17 && sl.card.abVal === 1) return true;
    if (byAttack && sl.card.abOp === 11 && ((sl.card.abVal >>> 8) & 0xff) === 7) return true;
  }
  if (sl.energy > 0) {
    for (let k = 0; k < 4; k++) {
      if (abActive(board, p, k, stadium, turn) && board[p][k].card.abOp === 17 && board[p][k].card.abVal === 2) {
        const et = board[p][k].card.abTrnEtype;
        if (et >= 8 || slotEnergyCount(sl, et) > 0) return true;
      }
    }
  }
  return false;
}

function applyStatus(board, p, s, mask, stadium, turn, byAttack) {
  const sl = board[p][s];
  if (!sl.occ) return 0;
  if (hasStatusImmunity(board, p, s, stadium, turn, byAttack)) return 0;
  if (byAttack && (sl.status & ST_INVULN)) return 0;
  if (abActive(board, p, s, stadium, turn) && sl.card.abOp === 17 && sl.card.abVal === 8) {
    mask &= ~(ST_SLEEP | ST_DEEP_SLEEP);
    if (!mask) return 0;
  }
  if (mask & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE)) {
    sl.status &= ~(ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE);
  }
  const isT30 = (mask & (ST_POISON | ST_TOXIC20)) === (ST_POISON | ST_TOXIC20);
  if (mask & ST_TOXIC40) sl.status &= ~(ST_POISON | ST_TOXIC20);
  else if (isT30) {
    if (sl.status & ST_TOXIC40) {
      mask &= ~(ST_POISON | ST_TOXIC20);
      if (!mask) return 1;
    }
  } else if (mask & ST_TOXIC20) {
    if ((sl.status & ST_TOXIC40) || ((sl.status & (ST_POISON | ST_TOXIC20)) === (ST_POISON | ST_TOXIC20))) {
      mask &= ~ST_TOXIC20;
      if (!mask) return 1;
    } else {
      sl.status &= ~ST_POISON;
    }
  } else if ((mask & ST_POISON) && (sl.status & (ST_TOXIC20 | ST_TOXIC40))) {
    mask &= ~ST_POISON;
    if (!mask) return 1;
  }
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
  if (stadium === 15) return true;
  if (hasTool(board[p][s], 14)) return true;
  if (byAttack && abActive(board, p, s, stadium, turn) && board[p][s].card.abOp === 11 && ((board[p][s].card.abVal >>> 8) & 0xff) === 6) {
    return true;
  }
  return false;
}

function toolAttachBlocked(board, stadium, turn) {
  for (let p = 0; p < 2; p++) {
    for (let s = 0; s < 4; s++) {
      if (abActive(board, p, s, stadium, turn) && board[p][s].card.abOp === 17 && board[p][s].card.abVal === 9) return true;
    }
  }
  return false;
}

// Attack damage protection follows the target, including a Benched Pokémon.
// Weakness and bonuses limited to the Active Spot are applied separately.
function damageReduction(session, foe, target, atkC) {
  const { board, stadium, turn, teamShield, teamShieldType } = session;
  const defSlot = board[foe][target], defC = defSlot.card;
  let red = 0;
  red += defSlot.shield;
  red -= ((defSlot.vulnSelf || 0) + (defSlot.vulnFoeNext || 0));
  if (isEx(atkC)) red += defSlot.shieldEx;
  if (teamShield[foe] > 0) {
    const tt = teamShieldType[foe];
    if (tt === 255 || (tt === 254 && isUb(defC)) || (tt === 253 && defC.stage === 0) || (tt < 10 && hasType(defC, tt))) red += teamShield[foe];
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
      if (mode === 0 || mode === 8) { if (k === target) red += amt; }
      else if (mode === 1) {
        if (tf === 7) { if (hasType(defC, 7) && !metalApplied) { red += amt; metalApplied = true; } }
        else if (tf === 255 || hasType(defC, tf)) red += amt;
      } else if (mode === 2 && k === 0) red += amt;
      else if (mode === 3 && k === target && (hasType(atkC, 1) || hasType(atkC, 2))) red += amt;
      else if (mode === 4 && k === target && hasType(atkC, 5)) red += amt;
    }
  }
  return red;
}

function blocksAttackEffects(board, p, slot, stadium, turn) {
  const sl = board[p][slot];
  return !sl.occ || !!(sl.status & ST_INVULN) || hasTool(sl, 15) ||
    (abActive(board, p, slot, stadium, turn) && sl.card.abOp === 11 && ((sl.card.abVal >>> 8) & 0xff) === 7);
}

function calcPassiveDmgMods(session, cur, foe, atkFlags, rawD) {
  const {
    board, dmgBoost, dmgBoostEx, dmgBoostFire = 0, dmgBoostFightEx = 0,
    namedBoost, namedBoostH1, namedBoostH2, namedBoostExOnly = false,
    eeveeBoost, nextTeamBoost, nextTeamBoostType = [255, 255],
    points, stadium, turn
  } = session;
  const atkSlot = board[cur][0];
  const defSlot = board[foe][0];
  // Dual Type grants a second type only while the ability works. Printed types persist.
  const atkC = atkSlot.card.abOp === 22 && !abActive(board, cur, 0, stadium, turn)
    ? { ...atkSlot.card, typeCode: ENERGY_KEYS.indexOf(atkSlot.card.card.types[0]), type2Code: 255 }
    : atkSlot.card;
  const defC = defSlot.occ ? defSlot.card : null;
  const ignWeak = (atkFlags & AF_IGNORE_WEAKNESS) !== 0 || (defSlot.occ && (defSlot.status & ST_NO_WEAKNESS) !== 0);
  const ignEff = (atkFlags & AF_IGNORE_EFFECTS) !== 0;

  const teamBoostOk = (nextTeamBoost[cur] || 0) > 0 && (nextTeamBoostType[cur] === 255 || hasType(atkC, nextTeamBoostType[cur]));
  let add = dmgBoost + (teamBoostOk ? nextTeamBoost[cur] : 0) + atkSlot.nextAtkMod + atkSlot.stackBoost;
  if (dmgBoostFire > 0 && hasType(atkC, 1)) add += dmgBoostFire;
  if (defC && isEx(defC)) {
    add += dmgBoostEx;
    if (dmgBoostFightEx > 0 && hasType(atkC, 5)) add += dmgBoostFightEx;
  }
  if (namedBoost > 0 && matchesTrnHashes(atkC, namedBoostH1, namedBoostH2) && (!namedBoostExOnly || (defC && isEx(defC)))) {
    add += namedBoost;
  }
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
      else if (mode === 4 && atkC.stage === 0) add += amt;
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
    red += damageReduction(session, foe, 0, atkC);
  }
  return { modNet: add - red, weakB };
}

function canPayAttack(session, cur, foe, atkIdx, atkCardOverride = null) {
  const { board, barryDisc, barryH1, barryH2, libs, hands, stadium, turn } = session;
  const act = board[cur][0];
  if (!act.occ) return false;
  const c = act.card;
  const moveC = atkCardOverride || c;
  const baseCost = atkIdx === 0 ? moveC.a1Cost : moveC.a2Cost;
  const baseEcost = atkIdx === 0 ? moveC.a1Ecost : moveC.a2Ecost;
  const atkFlags = atkIdx === 0 ? moveC.a1Flags : moveC.a2Flags;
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
    case 15: return foeS.occ && foeS.card.abOp !== 0 && !(foeS.status & ST_NO_ABILITY) && !(foeS.card.stage === 0 && basicAbBlocked(board));
    case 16: return foeS.occ && toolCount(foeS) > 0;
    case 17: return toolCount(act) > 0;
    case 18: return extra > 0 ? ((session.koLastTurnTypeMask?.[cur] || 0) & (1 << (extra - 1))) !== 0 : koLastTurn[cur] !== 0;
    case 19: return supporterUsed;
    case 20: return foeS.occ && foeS.hp > act.hp;
    case 21: return foeS.occ && foeS.hp < act.hp;
    case 22: return (act.status & ST_SWITCHED_IN) !== 0;
    case 23: return act.card.stage > 0 && act.turnPlaced === turn;
    case 24: return (act.status & ST_HAS_ATTACKED) === 0;
    case 25: return stadium !== 0;
    case 26: return effEnergy(board, cur, 0, stadium, turn) + (foeS.occ ? effEnergy(board, foe, 0, stadium, turn) : 0) >= extra;
    case 27: {
      let tot = 0;
      for (let s = 0; s < 4; s++) {
        if (!board[cur][s].occ) continue;
        tot += effEtype < 8 ? effTypedEnergy(board, cur, s, effEtype, stadium, turn) : effEnergy(board, cur, s, stadium, turn);
      }
      return tot >= extra;
    }
    case 28: return foeS.occ && effEnergy(board, cur, 0, stadium, turn) > effEnergy(board, foe, 0, stadium, turn);
    case 29: return foeS.occ && effEnergy(board, cur, 0, stadium, turn) === effEnergy(board, foe, 0, stadium, turn);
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
      if (extra >= 20) {
        let m = 0;
        for (let s = 0; s < 4; s++) if (board[cur][s].occ) m |= eTypeMask(board[cur][s].ePack);
        let cnt = 0;
        while (m) { cnt += m & 1; m >>>= 1; }
        return cnt >= (extra - 20);
      }
      if (extra >= 10) return slotEnergyCount(act, extra - 10) > 0;
      return eDistinctTypes(act.ePack) >= extra;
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
    case 7: return board[foe][0].occ ? effEnergy(board, foe, 0, stadium, turn) : 0;
    case 8: return board[foe].reduce((a, x, s) => a + (x.occ ? effEnergy(board, foe, s, stadium, turn) : 0), 0);
    case 9: return board[foe][0].occ ? effRetreatCost(session, foe) : 0;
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
    case 20: return board[foe].filter((x) => x.occ && x.card.abOp !== 0 && !(x.status & ST_NO_ABILITY) && !(x.card.stage === 0 && basicAbBlocked(board))).length;
    case 21: {
      if (!board[foe][0].occ) return 0;
      const st = board[foe][0].status;
      return ((st & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) ? 1 : 0) + ((st & ST_BURN) ? 1 : 0) + ((st & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE)) ? 1 : 0);
    }
    case 22: return sweetsTotal[cur];
    case 23: return board[cur].filter((x) => x.occ && hasPuppy(x.card)).length + hands[cur].filter((x) => hasPuppy(x)).length;
    case 24: return board[cur].filter((x, s) => s > 0 && x.occ && (extra === 1 ? (x.card.nameHash === H_WISHIWASHI || x.card.nameHash === H_WISHIWASHI_EX) : x.card.nameHash === aux)).length;
    case 25: return eDistinctTypes(board[cur][0].ePack);
    case 26: return slotEnergyCount(board[cur][0], 1) + slotEnergyCount(board[cur][0], 3);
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
    case 34: return hands[foe].filter((x) => x.isPokemon === 0 || isFossil(x)).length;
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
        else if (b0 === 12) est = (b2 === 1 || b2 === 3) ? 140 : b1;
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

function discardPokemonWithoutKo(session, side, index) {
  const source = session.board[side][index];
  if (!source.occ) return;
  if (source.energy > 0) recordDiscardedSlotEnergies(session, side, source);
  recordDiscardCard(session, source.card, side);
  for (const previous of source.prevCards || []) recordDiscardCard(session, previous, side);
  recordDiscardCard(session, source.toolCard1, side);
  recordDiscardCard(session, source.toolCard2, side);
  session.board[side][index] = makeEmptySlot();
}

function recordDiscardCard(session, c, p) {
  if (!c) return;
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

function removeDiscardCardAt(session, p, idx) {
  if (idx < 0 || idx >= session.discards[p].length) return null;
  const [c] = session.discards[p].splice(idx, 1);
  if (c.isPokemon === 1 && !isFossil(c)) {
    session.discPoke[p] = Math.max(0, session.discPoke[p] - 1);
    if (hasType(c, 4)) session.discPokeP[p] = Math.max(0, session.discPokeP[p] - 1);
    if (c.stage === 0) {
      session.discBasicAny[p] = Math.max(0, session.discBasicAny[p] - 1);
      if (hasType(c, 2)) session.discBasicW[p] = Math.max(0, session.discBasicW[p] - 1);
    }
    if (c.nameHash === H_VOLBEAT) {
      session.discVolbeat[p] = session.discards[p].some((x) => x.isPokemon === 1 && x.nameHash === H_VOLBEAT) ? 1 : 0;
    }
  } else if (c.isPokemon === 0) {
    if (isItem(c)) {
      session.discItem[p] = Math.max(0, session.discItem[p] - 1);
      if (c.trnKind === 6 && c.trnSub === 2 && c.trnVal === 0) {
        session.discQuickGrow[p] = session.discards[p].some((x) => isItem(x) && x.trnKind === 6 && x.trnSub === 2 && x.trnVal === 0) ? 1 : 0;
      }
    } else if (isSupporter(c)) session.discSupp[p] = Math.max(0, session.discSupp[p] - 1);
    else if (isTool(c)) session.discTool[p] = Math.max(0, session.discTool[p] - 1);
  }
  return c;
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

function getAbilityName(card) {
  return card?.card?.abilities?.[0]?.name || card?.abilities?.[0]?.name || '特性';
}

function getCardEnergyKey(card, fallback = 'colorless') {
  if (card && typeof card.typeCode === 'number' && ENERGY_KEYS[card.typeCode]) return ENERGY_KEYS[card.typeCode];
  const rawType = card?.card?.types?.[0] || card?.types?.[0];
  return rawType ? String(rawType).toLowerCase() : fallback;
}

function pushBattleFx(session, ev) {
  if (!session || !ev) return;
  if (!Array.isArray(session.fxQueue)) session.fxQueue = [];
  session.fxQueue.push({ id: ++session.fxSeq, ...ev });
  if (session.fxQueue.length > 24) {
    session.fxQueue = session.fxQueue.slice(-24);
  }
}

function healSlotWithFx(session, side, slotIdx, amount) {
  const sl = session?.board?.[side]?.[slotIdx];
  if (!sl?.occ || amount <= 0) return 0;
  const before = sl.hp;
  sl.hp = Math.min(sl.maxHp, sl.hp + amount);
  const healed = sl.hp - before;
  if (healed > 0) pushBattleFx(session, { kind: 'heal', side, slot: slotIdx, amount: healed });
  return healed;
}

const HAND_LIMIT = 10;

function drawOne(session, p, silent = false) {
  if (session.libs[p].length > 0 && session.hands[p].length < HAND_LIMIT) {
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
  if (session.hands[p].length >= HAND_LIMIT || session.libs[p].length === 0) return null;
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
      case 15: ok = c.isPokemon === 1 && c.stage === 0 && !isFossil(c) && hasType(c, h1); break;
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

// The offered card has already left the hand. A failed search cancels the
// exchange without adding the offer to the search pool or shuffling the deck.
function exchangeOfferedCard(session, side, offered, mode) {
  const found = searchDeckToHand(session, side, mode);
  if (!found) {
    session.hands[side].push(offered);
    return null;
  }
  session.libs[side].push(offered);
  shuffleArr(session.libs[side], session.rng);
  return found;
}

function swapActiveWithBench(board, side, benchSlot) {
  board[side][0].status &= ~ST_LEAVE_ACTIVE_CLEAR;
  board[side][0].weaken = 0;
  board[side][0].costTax = 0;
  board[side][0].retreatTax = 0;
  board[side][0].nextAtkMod = 0;
  board[side][0].delayedEffect = false;
  board[side][0].stackBoost = 0;
  board[side][0].vulnSelf = 0;
  board[side][0].vulnFoeNext = 0;
  board[side][0].vulnFoeTurn = -99;
  const tmp = board[side][0];
  board[side][0] = board[side][benchSlot];
  board[side][benchSlot] = tmp;
  board[side][0].status = (board[side][0].status | ST_SWITCHED_IN) & ~ST_HAS_ATTACKED;
}

function handleActiveKo(session, victim, winner, byAttack, extraPt = 0) {
  const { board, stadium, turn, points, ptsLastTurn, koCount, koLastTurn, libs, hands, rng } = session;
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
      const h = rng.flipCoin(session);
      recordCoinBatch(session, victim, `${vCard.name}・毅力`, [h]);
      if (h) {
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
      const h = rng.flipCoin(session);
      recordCoinBatch(session, victim, vCard.name, [h]);
      if (h) zeroPts = true;
    } else if (byAttack) {
      if (mode === 3) {
        recDmg = amt;
        if (board[winner]?.[0]?.occ) {
          pushBattleFx(session, {
            kind: 'ability',
            side: victim,
            slot: 0,
            uid: vCard?.uid || '',
            cardId: vCard?.cardId || '',
            monName: vCard?.name || '',
            name: getAbilityName(vCard),
            energyType: getCardEnergyKey(vCard),
            abilityMode: 'damage',
            targetSide: winner,
            targetSlot: 0,
            targetUid: board[winner][0].card?.uid || '',
            damage: amt,
            isKo: board[winner][0].hp - amt <= 0
          });
        }
      } else if (mode === 4) {
        let emitted = false;
        for (let s = 0; s < 4; s++) {
          if (board[winner][s].occ && !benchDmgBlocked(board, winner, s, false, stadium, turn)) {
            board[winner][s].hp -= 10;
            pushBattleFx(session, {
              kind: 'ability',
              side: victim,
              slot: 0,
              uid: vCard?.uid || '',
              cardId: vCard?.cardId || '',
              monName: vCard?.name || '',
              name: getAbilityName(vCard),
              energyType: getCardEnergyKey(vCard),
              abilityMode: 'damage',
              skipCutin: emitted,
              targetSide: winner,
              targetSlot: s,
              targetUid: board[winner][s].card?.uid || '',
              damage: 10,
              isKo: board[winner][s].hp <= 0
            });
            emitted = true;
            if (s > 0 && board[winner][s].hp <= 0) handleBenchKo(session, winner, victim, s, false);
          }
        }
      } else if (mode === 5) {
        const fCnt = slotEnergyCount(vSlot, 5);
        const benchOpts = [1, 2, 3].filter((s) => board[victim][s].occ);
        if (fCnt > 0 && benchOpts.length > 0) {
          if (victim === 0 && !session.autoPromotePlayer && benchOpts.length >= 2) {
            slotRemTypedE(vSlot, 5, fCnt);
            session.pendingEnergyPick = {
              sourceName: vCard.name,
              queue: [{ etype: 5, count: fCnt }],
              options: benchOpts
            };
          } else {
            const prom = bestBenchPromote(board[victim]);
            if (prom > 0) slotMoveTypedE(vSlot, board[victim][prom], 5, fCnt);
          }
        }
      } else if (mode === 7) {
        const h = rng.flipCoin(session);
        recordCoinBatch(session, victim, vCard.name, [h]);
        if (h) cursolaKo = true;
      }
    }
  }

  if (byAttack && hasTool(vSlot, 25) && hasType(vCard, 3)) {
    const left = Math.min(2, slotEnergyCount(vSlot, 3));
    const benchOpts = [1, 2, 3].filter((s) => board[victim][s].occ);
    if (left > 0 && benchOpts.length > 0) {
      if (victim === 0 && !session.autoPromotePlayer && benchOpts.length >= 2) {
        slotRemTypedE(vSlot, 3, left);
        session.pendingEnergyPick = {
          sourceName: vSlot.toolName1 === '電線' ? '電線' : (vSlot.toolName2 || '電線'),
          queue: Array.from({ length: left }, () => ({ etype: 3, count: 1 })),
          options: benchOpts
        };
      } else {
        let rem = left;
        for (let s = 1; s < 4 && rem > 0; s++) {
          if (board[victim][s].occ) { slotMoveTypedE(vSlot, board[victim][s], 3, 1); rem--; }
        }
      }
    }
  }
  const hadLuckyEgg = byAttack && hasTool(vSlot, 23);
  const hadRescueScarf = byAttack && hasTool(vSlot, 27);
  if (vSlot.energy > 0) recordDiscardedSlotEnergies(session, victim, vSlot);
  recordDiscardCard(session, vSlot.toolCard1, victim);
  recordDiscardCard(session, vSlot.toolCard2, victim);
  for (const previous of vSlot.prevCards || []) recordDiscardCard(session, previous, victim);

  const noPts = (session.noPointsLock?.[winner] || 0) === turn;
  const gained = (zeroPts || noPts) ? 0 : (vCard.prize + extraPt);
  points[winner] = Math.min(3, points[winner] + gained);
  ptsLastTurn[winner] += gained;
  koCount[victim]++;
  if (byAttack) {
    koLastTurn[victim] = 1;
    if (!session.koLastTurnTypeMask) session.koLastTurnTypeMask = [0, 0];
    if (vCard.typeCode < 10) session.koLastTurnTypeMask[victim] |= (1 << vCard.typeCode);
    if (vCard.type2Code < 10) session.koLastTurnTypeMask[victim] |= (1 << vCard.type2Code);
  }

  pushLog(session, winner, `${victim === 0 ? '我方' : 'AI '}戰鬥場「${vCard.name}」昏厥！${winner === 0 ? '玩家' : 'AI'} 獲得 ${gained} 分（總分 ${points[winner]}/3）`, 'ko');
  pushBattleFx(session, { kind: 'ko', side: victim, slot: 0, uid: vCard?.uid || '' });

  if (hadRescueScarf && hands[victim].length < 12) hands[victim].push(vCard);
  else recordDiscardCard(session, vCard, victim);

  if (byAttack && board[winner][0].occ && hasTool(board[winner][0], 24)) drawOne(session, winner);
  if (byAttack && board[winner][0].occ && abActive(board, winner, 0, stadium, turn) && board[winner][0].card.abOp === 21 && board[winner][0].card.abVal === 3) {
    board[winner][0].status |= ST_INVULN;
  }

  board[victim][0] = makeEmptySlot();
  syncDynamicHpAuras(session, victim);
  settleLostHpBonuses(session, victim);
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
  const { board, stadium, turn, points, ptsLastTurn, koCount, koLastTurn, libs, hands, rng } = session;
  const vSlot = board[victim][slotS];
  if (!vSlot.occ || vSlot.hp > 0) return false;
  const vCard = vSlot.card;
  let zeroPts = false;
  if (abActive(board, victim, slotS, stadium, turn) && vCard.abOp === 13 && ((vCard.abVal >>> 8) & 0xff) === 6) {
    const h = rng.flipCoin(session);
    recordCoinBatch(session, victim, vCard.name, [h]);
    if (h) zeroPts = true;
  }
  if (vSlot.energy > 0) recordDiscardedSlotEnergies(session, victim, vSlot);
  recordDiscardCard(session, vSlot.toolCard1, victim);
  recordDiscardCard(session, vSlot.toolCard2, victim);
  for (const previous of vSlot.prevCards || []) recordDiscardCard(session, previous, victim);
  const noPts = (session.noPointsLock?.[winner] || 0) === turn;
  const gained = (zeroPts || noPts) ? 0 : vCard.prize;
  points[winner] = Math.min(3, points[winner] + gained);
  ptsLastTurn[winner] += gained;
  koCount[victim]++;
  if (byAttack) {
    koLastTurn[victim] = 1;
    if (!session.koLastTurnTypeMask) session.koLastTurnTypeMask = [0, 0];
    if (vCard.typeCode < 10) session.koLastTurnTypeMask[victim] |= (1 << vCard.typeCode);
    if (vCard.type2Code < 10) session.koLastTurnTypeMask[victim] |= (1 << vCard.type2Code);
  }
  pushLog(session, winner, `${victim === 0 ? '我方' : 'AI '}備戰區「${vCard.name}」昏厥！${winner === 0 ? '玩家' : 'AI'} 獲得 ${gained} 分`, 'ko');
  pushBattleFx(session, { kind: 'ko', side: victim, slot: slotS, uid: vCard?.uid || '' });

  if (byAttack && hasTool(vSlot, 27) && hands[victim].length < 12) hands[victim].push(vCard);
  else recordDiscardCard(session, vCard, victim);

  if (byAttack && board[winner][0].occ && hasTool(board[winner][0], 24)) drawOne(session, winner);
  if (byAttack && hasTool(vSlot, 23)) {
    while (hands[victim].length < 5 && libs[victim].length > 0) drawOne(session, victim);
  }
  board[victim][slotS] = makeEmptySlot();
  syncDynamicHpAuras(session, victim);
  settleLostHpBonuses(session, victim);
  return true;
}

// Handle only knockouts caused by a lost bonus. Direct hits have their own
// timing for survival effects, retaliation and extra points.
function settleLostHpBonuses(session, side) {
  const team = session.board[side];
  for (;;) {
    const index = team.findLastIndex(sl => sl.occ && sl.lostHpBonus && sl.hp <= 0);
    if (index < 0) return;
    if (index > 0) handleBenchKo(session, side, 1 - side, index, false);
    else handleActiveKo(session, side, 1 - side, false);
  }
}

function checkGameOutcome(session) {
  if (session.phase === 'finished') return true;
  settleLostHpBonuses(session, 0);
  settleLostHpBonuses(session, 1);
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
    session.pendingHandPick = null;
    session.pendingChoice = null;
    session.pendingSlotPick = null;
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
    cardById,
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
    koLastTurnTypeMask: [0, 0],
    itemLock: [0, 0],
    noPointsLock: [0, 0],
    trainerLock: [0, 0],
    suppLock: [0, 0],
    evoLock: [0, 0],
    teamShield: [0, 0],
    teamShieldType: [255, 255],
    nextTeamBoost: [0, 0],
    nextTeamBoostType: [255, 255],
    nextTeamBoostTurn: [-99, -99],
    nextEnergyOverride: [255, 255],
    sweetsUsedLast: [0, 0],
    sweetsTotal: [0, 0],
    energyDiscarded: [0, 0],
    discardedEnergies: [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]],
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
    delayedByPosition: [false, false],
    delayedDmg: [0, 0],
    stadium: 0,
    stadiumName: '',
    stadiumCardId: '',
    stadiumOwner: -1,
    stadiumUsedThisTurn: false,
    lastCoinFlip: null,
    coinSeq: 0,
    victiniUsed: false,
    turn: 0,
    sideTurns: [0, 0],
    cur: firstPlayer === 1 ? 1 : 0,
    phase: 'setup',
    winner: null,
    pendingPromoteSide: null,
    pendingGust: null,
    pendingEnergyPick: null,
    pendingHandPick: null,
    pendingChoice: null,
    pendingSlotPick: null,
    pendingNextTurnSide: null,
    pendingEndTurnCheckup: false,
    autoPromotePlayer: false,
    energyAttached: false,
    turnEnergyType: 255,
    nextEnergyType: [pickDeckEtype(pDeck.energyMask, rng), pickDeckEtype(aDeck.energyMask, rng)],
    supporterUsed: false,
    retreated: false,
    dmgBoost: 0,
    dmgBoostEx: 0,
    dmgBoostFire: 0,
    dmgBoostFightEx: 0,
    namedBoost: 0,
    namedBoostH1: 0,
    namedBoostH2: 0,
    namedBoostExOnly: false,
    namedBoostBench: false,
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
    logSeq: 0,
    fxQueue: [],
    fxSeq: 0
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
    sl.vulnSelf = 0;
    sl.shieldEx = 0;
    sl.counter = 0;
    sl.status &= ~(ST_INVULN | ST_PREVENT_DAMAGE | ST_NO_WEAKNESS | ST_IMMUNE_BASIC | ST_IMMUNE_LE40 | ST_SURVIVE_10 | ST_RETREAT_TRAP);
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

  // Active Stadiums: AI uses automatically at turn start; human triggers manually once per turn via `use_stadium`
  session.stadiumUsedThisTurn = false;
  if (side === 1) {
    if (session.stadium === 9) searchDeckToHand(session, side, 9);
    else if (session.stadium === 10) {
      const fl = rollCoinBatch(session, { count: 1, noGuaranteed: true });
      recordCoinBatch(session, side, session.stadiumName || '桌臺市', fl);
      if (fl[0]) searchDeckToHand(session, side, 1);
    } else if (session.stadium === 11) {
      const fl = rollCoinBatch(session, { count: 1, noGuaranteed: true });
      recordCoinBatch(session, side, session.stadiumName || '蕭條的休息站', fl);
      if (fl[0]) drawOne(session, side);
    } else if (session.stadium === 12) {
      const fl = rollCoinBatch(session, { count: 3, noGuaranteed: true });
      recordCoinBatch(session, side, session.stadiumName || '電子遊樂場', fl);
      if (fl.every(Boolean)) while (session.hands[side].length < 7 && session.libs[side].length > 0) drawOne(session, side);
    } else if (session.stadium === 13 && countBench(session.board[side]) >= 2 && session.libs[side].length > 0) {
      const bi = session.hands[side].findIndex((c) => c.isPokemon === 1 && c.stage === 0 && !isFossil(c));
      if (bi >= 0) {
        const [b] = session.hands[side].splice(bi, 1);
        if (session.libs[side].length < 20) {
          session.libs[side].push(b);
          shuffleArr(session.libs[side], session.rng);
        }
        drawOne(session, side);
      }
    }
  }

  // Energy Zone setup: Global Turn 1 cannot attach energy in PTCG Pocket
  if (session.turn === 1) {
    session.energyAttached = true;
    session.turnEnergyType = 255;
  } else {
    session.energyAttached = false;
    let et = session.nextEnergyOverride?.[side] < 8 ? session.nextEnergyOverride[side] : session.nextEnergyType[side];
    if (session.nextEnergyOverride) session.nextEnergyOverride[side] = 255;
    if (et == null || et >= 8) et = pickDeckEtype(session.deckEmask[side], session.rng);
    session.turnEnergyType = et;
    session.nextEnergyType[side] = pickDeckEtype(session.deckEmask[side], session.rng);
  }

  session.supporterUsed = false;
  session.retreated = false;
  session.dmgBoost = 0;
  session.dmgBoostEx = 0;
  session.dmgBoostFire = 0;
  session.dmgBoostFightEx = 0;
  session.namedBoost = 0;
  session.namedBoostH1 = 0;
  session.namedBoostH2 = 0;
  session.namedBoostExOnly = false;
  session.namedBoostBench = false;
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
  session.victiniUsed = false;

  session.phase = side === 0 ? 'player_turn' : 'ai_turn';
  void foe;
}

export function getLegalActions(session, side = session.cur) {
  if (
    session.phase === 'finished'
    || session.phase === 'setup'
    || session.phase === 'need_promote'
    || session.phase === 'need_gust_pick'
    || session.phase === 'need_energy_pick'
    || session.phase === 'need_hand_pick'
    || session.phase === 'need_choice'
    || session.phase === 'need_slot_pick'
  ) return [];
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
        if (isFossil(c) && (session.trainerLock[side] || itemLock[side] === 1)) continue;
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
        if (side === 1 && abActive(board, side, s, stadium, turn) && bc.abOp === 3 && bc.abVal === 1 && board[side][s].abilityUsedTurn !== turn) continue;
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
    if (!abActive(board, side, s, stadium, turn) || board[side][s].abilityUsedTurn === turn) continue;
    const ac = board[side][s].card;
    const op = ac.abOp, val = ac.abVal;
    let valid = false;
    let targets = null;
    if (op === 3) {
      if (val === 1) valid = true;
      else if (val === 2) valid = board[side][s].hp > 20 && (session.discardedEnergies?.[side]?.[ac.abTrnEtype < 8 ? ac.abTrnEtype : 1] || 0) > 0;
      else if (val === 3) valid = board[side][s].hp > 30;
      else if (val === 4) {
        const canAtkNow = turn >= 2 && canPayAttack(session, side, foe, 0);
        valid = side === 0 ? true : (!canAtkNow || turn === 1);
      }
    } else if (op === 4) {
      if (val === 2) valid = board[side][0].occ && hasType(board[side][0].card, 8) && totalDiscardedEnergyCount(session, side) > 0;
      else if (val === 3) {
        targets = [0, 1, 2, 3].filter((k) => board[side][k].occ && hasType(board[side][k].card, 0));
        valid = targets.length > 0;
      } else {
        const et = ac.abTrnEtype;
        valid = board[side][0].occ && (et >= 8 || hasType(board[side][0].card, et));
      }
    } else if (op === 8) {
      const mode = (val >>> 8) & 0xff;
      if (mode === 2) {
        valid = [0, 1, 2, 3].some((k) => board[foe][k].occ && board[foe][k].hp < board[foe][k].maxHp && (k === 0 || !benchDmgBlocked(board, foe, k, false, stadium, turn)));
        targets = null;
      } else {
        const activeOnly = mode !== 0;
        targets = [0, 1, 2, 3].filter((k) => (k === 0 || !activeOnly) && board[foe][k].occ && !benchDmgBlocked(board, foe, k, false, stadium, turn));
        valid = targets.length > 0;
      }
    } else if (op === 12 && ((val >>> 8) & 0xff) === 2) {
      valid = slotEnergyCount(board[side][s], 1) > 0 && turn >= 2;
    } else if (op === 14) {
      const mode = (val >>> 8) & 0xff;
      if (mode === 6) valid = board[side][0].occ && (board[side][0].status & ST_SPECIAL_MASK) !== 0;
      else if (!healBlocked || mode === 4 || mode === 5) {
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
        } else if (mode === 4) valid = s > 0 && board[side][0].occ && board[side][0].hp < board[side][0].maxHp && board[side][s].hp > 0;
        else if (mode === 5) {
          targets = [0, 1, 2, 3].filter((k) => k !== s && board[side][k].occ && board[side][k].hp < board[side][k].maxHp);
          valid = board[side][s].hp > 0 && targets.length > 0;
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
        valid = board[side][0].occ && hasType(board[side][0].card, 7) && targets.length > 0;
      } else if (val === 2) {
        const pBench = [1, 2, 3].filter((bs) => board[side][bs].occ && hasType(board[side][bs].card, 4) && slotEnergyCount(board[side][bs], 4) > 0);
        valid = board[side][0].occ && pBench.length > 0;
        if (valid && side === 0) targets = pBench;
      } else if (val === 3) {
        const wBench = [1, 2, 3].filter((bs) => board[side][bs].occ && hasType(board[side][bs].card, 2) && slotEnergyCount(board[side][bs], 2) > 0);
        valid = board[side][0].occ && hasType(board[side][0].card, 2) && wBench.length > 0;
        if (valid && side === 0) targets = wBench;
      } else if (val === 4) valid = board[side].some((x, k) => k !== s && x.occ && slotEnergyCount(x, 6) > 0);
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
    if (c.isPokemon !== 0 || c.trnKind === 0 || session.trainerLock[side]) continue;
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
        else if (sub === 3) playable = hands[foe].length > 0 || hands[side].length > 1;
        else if (sub === 5) {
          if (c.trnVal === 2) {
            // 小遙 (May): draws up to 2 Pokémon first, then returns that many — does NOT require Pokémon already in hand
            playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => x.isPokemon === 1 && !isFossil(x));
          } else {
            // 寶可夢通信: requires >=1 Pokémon in hand AND deck cards
            playable = hands[side].some((x, k) => k !== hi && x.isPokemon === 1 && !isFossil(x)) && (side === 0 ? libs[side].length > 0 : libs[side].some((x) => x.isPokemon === 1 && !isFossil(x)));
          }
        }
        else if (sub === 6) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => x.isPokemon === 1 && x.stage === 0 && !isFossil(x) && x.hp <= 50);
        else if (sub === 7) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => x.isPokemon === 1 && x.stage === 2);
        else if (sub === 8) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => x.isPokemon === 1 && isMega(x));
        else if (sub === 12) playable = board.some((sd) => sd.some((x) => x.occ && isMega(x.card))) && libs[side].length > 0;
        else if (sub === 13) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => isStadium(x));
        else if (sub === 18) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => matchesTrnHashes(x, c.trnH1, c.trnH2));
        else if (sub === 20) {
          playable = session.discards[side].some((x) => {
            if (x.isPokemon !== 1 || isFossil(x)) return false;
            if (c.trnVal === 1) return x.stage === 0;
            if (c.trnVal === 2) return x.stage === 0 && hasType(x, 2);
            return hasType(x, 2); // 釣魚者 (val=3): ANY Water Pokémon (Basic/Stage 1/Stage 2)
          });
        }
        else if (sub === 21) playable = session.discards[foe].some((x) => isItem(x) && !(x.trnKind === 1 && x.trnSub === 21));
        else if (sub === 22) playable = hands[side].length >= 3 && libs[side].length > 0;
        else if (sub === 24) playable = side === 0 ? libs[side].length > 0 : libs[side].some((x) => x.isPokemon === 1 && x.stage === 0 && !isFossil(x) && hasType(x, c.trnCond - 1));
        else playable = libs[side].length > 0;
        break;
      }
      case 2: {
        const sub = c.trnSub;
        if (sub === 6) playable = board[side][0].occ && (board[side][0].status & ST_SPECIAL_MASK) !== 0;
        else if (sub === 15) playable = side === 0 ? board[side][0].occ : (board[side].some((x) => x.occ && isEeveeEvo(x.card)) && (turn >= 2 || !healBlocked));
        else if (sub === 16) {
          targets = [0, 1, 2, 3].filter((s) => board[side][s].occ && board[side][s].hp < board[side][s].maxHp && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2));
          playable = board[foe][0].occ && targets.length > 0;
          if (playable) targetType = 'ally';
        }
        else if (!board[side][0].occ || (healBlocked && ![5, 7, 13].includes(sub))) playable = false;
        else {
          const validSlots = [];
          for (let s = 0; s < 4; s++) {
            if (!board[side][s].occ) continue;
            const sc = board[side][s].card;
            let okT = true;
            if (sub === 2) okT = hasType(sc, c.trnCond - 1);
            else if (sub === 3) okT = slotEnergyCount(board[side][s], 2) > 0;
            else if (sub === 4) okT = sc.stage === 2;
            else if (sub === 7 || sub === 8) okT = s === 0;
            else if (sub === 10) okT = board[side][s].energy > 0;
            else if (sub === 11) okT = hasType(sc, 4) && slotEnergyCount(board[side][s], 4) >= 2;
            else if (sub === 12 || sub === 13 || sub === 14) okT = matchesTrnHashes(sc, c.trnH1, c.trnH2);
            const hasSt = [5, 7, 13].includes(sub) && s === 0 && (board[side][0].status & ST_SPECIAL_MASK) !== 0;
            if (okT && ((!healBlocked && board[side][s].hp < board[side][s].maxHp) || hasSt)) validSlots.push(s);
          }
          playable = validSlots.length > 0;
          if (playable && sub !== 3) {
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
        else if (sub === 8) playable = hands[foe].length > 0;
        else if (sub === 9) playable = hands[side].length > 1 || hands[foe].length > 0;
        else if (sub === 10) playable = board[foe].some((x) => x.occ && toolCount(x) > 0) || (c.trnVal === 2 && board[side].some((x) => x.occ && toolCount(x) > 0));
        else if (sub === 11) playable = stadium !== 0 || board[foe].some((x) => x.occ && toolCount(x) > 0) || board[side].some((x) => x.occ && toolCount(x) > 0);
        else if (sub === 12) playable = c.trnVal === 1 && c.abTrnEtype < 8 ? (board[foe][0].occ && slotEnergyCount(board[foe][0], c.abTrnEtype) > 0) : (board[foe][0].occ && board[foe][0].energy > 0);
        else if (sub === 13) playable = board[side].some((x) => x.occ && matchesTrnHashes(x.card, c.trnH1, c.trnH2)) && board[foe][0].occ && board[foe][0].energy > 0;
        else if (sub === 14) playable = board[foe].some((x) => x.occ && x.card.abOp !== 0 && x.energy > 0);
        else if (sub === 15) playable = board[foe][0].occ && !hasStatusImmunity(board, foe, 0, stadium, turn);
        else if (sub === 16) playable = board[foe][0].occ;
        else if (sub === 17) playable = countBench(board[foe]) < 3 && session.discards[foe].some((x) => x.isPokemon === 1 && x.stage === 0 && !isFossil(x));
        else if (sub === 18) playable = countBench(board[foe]) < 3 && hands[foe].length > 0;
        else if (sub === 19) {
          targets = [1, 2, 3].filter((s) => board[foe][s].occ && board[foe][s].energy > 0);
          playable = board[side][0].occ && hasPsychicTag(board[side][0].card) && targets.length > 0;
          if (playable) targetType = 'enemy_bench';
        }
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
        else if (sub === 14) playable = canAtkPhase && board[side][0].occ && matchesTrnHashes(board[side][0].card, c.trnH1, c.trnH2) && board[foe][0].occ;
        else playable = false;
        break;
      }
      case 5: {
        if (toolAttachBlocked(board, stadium, turn)) { playable = false; break; }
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
            else if (tv === 28) ok = sc.stage > 0 && Array.isArray(board[side][s].prevCards) && board[side][s].prevCards.length > 0;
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
                  pairs.push({
                    s,
                    stage2Uid: evc.uid,
                    stage2CardId: evc.cardId,
                    stage2Name: evc.name,
                    basicName: board[side][s].card.name,
                    label: `${board[side][s].card.name} → ${evc.name}`
                  });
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
          let condOk = benchOpts.length > 0 && board[side][0].occ;
          if (condOk) {
            if (c.trnVal === 1) condOk = board[side][0].hp < board[side][0].maxHp; // 琴音: Active damaged
            else if (c.trnVal === 2) condOk = board[side][0].card.stage === 1; // 風露: Active Stage 1
            else if (c.trnVal === 3) condOk = countDistinctBoardTypes(board[side]) >= 3; // 新星訓練家: >=3 distinct types on own board
          }
          playable = condOk;
          if (playable && side === 0) { targetType = 'ally'; targets = benchOpts; }
        } else if (sub === 5 || sub === 6) {
          const tf = Math.max(0, c.trnCond - 1);
          const stS = sub === 6 ? 1 : 0;
          targets = [0, 1, 2, 3].filter((s) => s >= stS && board[side][s].occ && hasType(board[side][s].card, tf));
          playable = targets.length > 0;
          if (playable) targetType = 'ally';
        } else if (sub === 7) {
          targets = [0, 1, 2, 3].filter((s) => board[side][s].occ && board[side][s].card.stage === 2);
          playable = targets.length > 0;
          if (playable) targetType = 'ally';
        } else if (sub === 8) {
          playable = board[side][0].occ && hasType(board[side][0].card, 1) && (session.discardedEnergies?.[side]?.[1] || 0) > 0;
        } else if (sub === 9) {
          targets = [0, 1, 2, 3].filter((s) => board[side][s].occ && isUb(board[side][s].card));
          playable = points[foe] >= 1 && targets.length > 0 && totalDiscardedEnergyCount(session, side) > 0;
          if (playable) targetType = 'ally';
        } else if (sub === 10) {
          const et = c.abTrnEtype < 8 ? c.abTrnEtype : 3;
          const candSlots = c.trnCond === 1 ? [0] : [0, 1, 2, 3];
          targets = candSlots.filter((s) => board[side][s].occ && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2));
          playable = targets.length > 0 && (session.discardedEnergies?.[side]?.[et] || 0) > 0;
          if (playable && c.trnCond !== 1) targetType = 'ally';
        } else if (sub === 11) {
          playable = board[side].some((x) => x.occ && isAncient(x.card)) && totalDiscardedEnergyCount(session, side) > 0;
        } else if (sub === 12 || sub === 13) {
          targets = [0, 1, 2, 3].filter((s) => board[side][s].occ && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2));
          playable = targets.length > 0 && (side === 0 || sub === 12 || turn === 1 || board[side][0].energy < 2);
          if (playable && !(sub === 12 && (c.trnCond === 1 || c.name.includes('梅麗莎')))) targetType = 'ally';
          else targets = null;
        } else if (sub === 14) {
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
            const benchMatches = [1, 2, 3].filter((s) => board[side][s].occ && !(et === 4 && !hasType(board[side][s].card, 4)) && (et < 8 ? slotEnergyCount(board[side][s], et) > 0 : board[side][s].energy > 0));
            playable = board[side][0].occ && matchesTrnHashes(board[side][0].card, c.trnH1, c.trnH2) && benchMatches.length > 0;
            if (playable && et === 4) { targetType = 'bench_energy'; targets = benchMatches; }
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

  // The other AI stadium effects run automatically at turn start.
  if (!session.stadiumUsedThisTurn && (side === 0 ? [1, 9, 10, 11, 12, 13, 14] : [1, 14]).includes(stadium)) {
    let stOk = false;
    if (stadium === 1) stOk = !energyAttached && turnEnergyType < 8; // 虹色洞窟
    else if (stadium === 9 || stadium === 10 || stadium === 11 || stadium === 12) stOk = libs[0].length > 0;
    else if (stadium === 13) stOk = hands[0].some((x) => x.isPokemon === 1 && x.stage === 0 && !isFossil(x)) && libs[0].length > 0; // 第零區
    else if (stadium === 14) stOk = hands[side].length > 0 && libs[side].length > 0; // 兒童房
    if (stOk) {
      actions.push({
        kind: 'use_stadium',
        key: 'stadium:use',
        stadiumId: stadium,
        label: `發動場地「${session.stadiumName || '競技場'}」`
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
  if (!retreated && board[side][0].occ && !cantRet && effEnergy(board, side, 0, stadium, turn) >= rCost) {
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

  // 7. Attacks (including Memory Light Tool 28 / Celebi Time Recall abOp=15 val=10 pre-evolution attacks)
  const activeExBlocked = board[side][0].occ && board[foe][0].occ
    && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 10 && isEx(board[side][0].card);
  const cantAtk = board[side][0].occ && (board[side][0].status & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CANT_ATK_SELF | ST_CANT_ATK_OPP)) !== 0;
  // No regular attachment on turn one, but a payable attack is legal.
  if (board[side][0].occ && !cantAtk) {
    const atkC = board[side][0].card;
    const hasMemory = hasTool(board[side][0], 28)
      || board[side].some((x, k) => abActive(board, side, k, stadium, turn) && x.card.abOp === 15 && x.card.abVal === 10);
    const moveSources = [{ moveC: atkC, prevIdx: -1 }];
    if (hasMemory && Array.isArray(board[side][0].prevCards) && board[side][0].prevCards.length) {
      for (let pi = board[side][0].prevCards.length - 1; pi >= 0; pi--) {
        moveSources.push({ moveC: board[side][0].prevCards[pi], prevIdx: pi });
      }
    }
    for (const { moveC, prevIdx } of moveSources) {
      for (let ai = 0; ai < 2; ai++) {
        if (prevIdx < 0 && ai === 0 && (board[side][0].status & ST_CANT_USE_A1)) continue;
        if (prevIdx < 0 && ai === 1 && (board[side][0].status & ST_CANT_USE_A2)) continue;
        if (!canPayAttack(session, side, foe, ai, moveC)) continue;
        const ac = ai === 0 ? moveC.a1Cost : moveC.a2Cost;
        const aec = ai === 0 ? moveC.a1Ecost : moveC.a2Ecost;
        const aet = ai === 0 ? moveC.a1EffEtype : moveC.a2EffEtype;
        const af = ai === 0 ? moveC.a1Flags : moveC.a2Flags;
        const ad = ai === 0 ? moveC.a1Dmg : moveC.a2Dmg;
        const ao1 = ai === 0 ? moveC.a1Op1 : moveC.a2Op1;
        const av1 = ai === 0 ? moveC.a1Val1 : moveC.a2Val1;
        const aaux = ai === 0 ? moveC.a1Aux : moveC.a2Aux;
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

        const rawAtkMeta = moveC.card?.attacks?.[ai];
        const moveName = rawAtkMeta?.name || `招式 ${ai + 1}`;
        actions.push({
          kind: 'attack',
          key: prevIdx < 0 ? `atk:${ai}` : `atk:prev:${prevIdx}:${ai}`,
          atkIdx: ai,
          atkCard: prevIdx < 0 ? null : moveC,
          name: prevIdx < 0 ? moveName : `${moveName}（${moveC.name}）`,
          rawDmgText: rawAtkMeta?.damage || '',
          rawD,
          estDmg,
          isSpecial,
          ao1,
          av1,
          ao2: ai === 0 ? moveC.a1Op2 : moveC.a2Op2,
          av2: ai === 0 ? moveC.a1Val2 : moveC.a2Val2,
          af,
          activeExBlocked,
          targets: targetSlots,
          label: `攻擊：${prevIdx < 0 ? moveName : `${moveName}（${moveC.name}）`}`
        });
      }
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
    case 'use_stadium': return w(1) + 40;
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

function chooseEnergyType(session, name, available, resolve) {
  const types = [...new Set(available)];
  if (!types.length) return;
  if (types.length === 1 || session.autoPromotePlayer) return resolve(session, types[0]);
  session.pendingChoice = {
    kind: 'energy_type', sourceName: name, label: `「${name}」— 請選擇能量屬性`,
    options: types.map(t => ({ id: String(t), label: ENERGY_ZH[t], energyKey: ENERGY_KEYS[t] })),
    onSelect: (sess, choice) => resolve(sess, Number(choice))
  };
}

function reorderTop(session, side, owner, count, name) {
  const deck = session.libs[owner];
  const top = count > 0 ? deck.slice(-count).reverse() : [];
  if (!top.length || side !== 0) return;
  pushLog(session, side, `「${name}」查看牌庫上方：${top.map(x => x.name).join('、')}`, 'trainer');
  if (top.length < 2 || session.autoPromotePlayer) return;
  const ordered = [];
  const prompt = sess => {
    sess.pendingChoice = {
      kind: 'deck_order', sourceName: name,
      label: `「${name}」— 選擇從牌庫頂端算起第 ${ordered.length + 1} 張卡`,
      options: top.map(c => ({ id: String(c.uid), label: c.name, cardId: c.cardId })),
      onSelect: (s, id) => {
        ordered.push(...top.splice(top.findIndex(c => String(c.uid) === id), 1));
        if (top.length > 1) return prompt(s);
        const cards = ordered.concat(top).reverse();
        s.libs[owner].splice(-cards.length, cards.length, ...cards);
      }
    };
  };
  prompt(session);
}

function copySupporterEffect(session, side, supporter) {
  // Determine valid targets without putting the opponent's physical card in our hand.
  const hands = session.hands.slice();
  hands[side] = [...hands[side], supporter];
  const view = { ...session, hands, supporterUsed: false, suppLock: [0, 0], trainerLock: [0, 0] };
  const effect = getLegalActions(view, side).find(a => a.kind === 'trainer' && a.card === supporter);
  if (!effect) return;
  const resolve = (sess, slot) => applyPlayAction(sess, side, { ...effect, kind: 'copy_supporter', targetSlot: slot });
  if (side === 0 && !session.autoPromotePlayer && effect.targets?.length > 1) {
    session.pendingSlotPick = {
      kind: 'copy_target', sourceName: supporter.name,
      label: `「${supporter.name}」— 請選擇目標`,
      side: effect.targetType === 'enemy_bench' ? 1 : 0,
      options: effect.targets, remaining: 1, optional: false, selectedSlots: [],
      onEachPick: resolve
    };
  } else resolve(session, effect.targets?.[0]);
}

function offerOptionalAbility(session, side, card, resolve) {
  if (side !== 0 || session.autoPromotePlayer) {
    resolve(session);
    return;
  }
  const name = card.card?.abilities?.[0]?.name || '特性';
  session.pendingChoice = {
    kind: card.abOp === 5 ? 'evolution_ability' : 'entry_ability',
    sourceName: card.name,
    label: `是否使用「${card.name}」的特性「${name}」？`,
    options: [{ id: 'activate', label: '使用特性' }, { id: 'skip', label: '不使用' }],
    onSelect: (sess, choice) => {
      if (choice === 'activate') resolve(sess);
    }
  };
}

function inspectOpponentHand(session, cur, sourceName, discardSupporter) {
  const foe = 1 - cur;
  const hand = session.hands[foe];
  if (!hand.length) return;
  const candidates = discardSupporter ? hand.filter(isSupporter) : hand;
  if (cur === 0) pushLog(session, cur, `「${sourceName}」查看對手手牌：${hand.map(c => c.name).join('、')}`, 'effect');
  if (!candidates.length) return;
  const take = (sess, id) => {
    const index = sess.hands[foe].findIndex(c => String(c.uid) === id);
    if (index < 0) return;
    const [selected] = sess.hands[foe].splice(index, 1);
    if (discardSupporter) recordDiscardCard(sess, selected, foe);
    else {
      sess.libs[foe].push(selected);
      shuffleArr(sess.libs[foe], sess.rng);
    }
    pushLog(sess, cur, `「${sourceName}」將「${selected.name}」${discardSupporter ? '丟棄' : '洗回牌庫'}`, 'effect');
  };
  if (cur === 0 && !session.autoPromotePlayer) {
    session.pendingChoice = {
      kind: 'attack_hand_choice', sourceName,
      label: discardSupporter ? '選擇對手的 1 張支援者卡丟棄' : '選擇對手的 1 張手牌洗回牌庫',
      options: candidates.map(c => ({ id: String(c.uid), cardId: c.cardId, label: c.name })),
      onSelect: take
    };
  } else {
    take(session, String(candidates[0].uid));
  }
}

function applyEvolutionToSlot(session, side, slotIdx, evoCard, fromHand = true) {
  const sl = session.board[side][slotIdx];
  const dmgTaken = Math.max(0, sl.maxHp - sl.hp);
  const bhp = toolHpBonus(sl.tool, evoCard) + toolHpBonus(sl.tool2, evoCard);
  const prevCard = sl.card;
  const prevName = prevCard.name;
  sl.prevCards = [...(sl.prevCards || []), prevCard];
  sl.card = evoCard;
  sl.hpAuraBonus = 0;
  sl.maxHp = evoCard.hp + bhp;
  sl.hp = sl.maxHp;
  sl.status &= ~(ST_SWITCHED_IN | ST_SPECIAL_MASK | ST_CANT_RETREAT | ST_CANT_ATK_SELF | ST_CANT_ATK_OPP | ST_CANT_USE_A1 | ST_CANT_USE_A2 | ST_OPP_MISS_FLIP | ST_PERM_MISS_FLIP | ST_NO_ABILITY | ST_NO_ENERGY_ATTACH | ST_ATTACH_SLEEP | ST_RETREAT_TRAP);
  sl.weaken = 0;
  sl.costTax = 0;
  sl.retreatTax = 0;
  sl.nextAtkMod = 0;
  sl.delayedEffect = false;
  sl.stackBoost = 0;
  sl.turnPlaced = session.turn;
  sl.abilityUsedTurn = null;
  pushLog(session, side, `${side === 0 ? '你' : 'AI '}將「${prevName}」進化成「${evoCard.name}」！`, 'evolve');
  pushBattleFx(session, { kind: 'evolve', side, slot: slotIdx, cardId: evoCard.cardId, name: evoCard.name });

  syncDynamicHpAuras(session, side);
  sl.hp = sl.maxHp - dmgTaken;
  cureImmuneStatuses(session, side);

  const foe = 1 - side;
  // Only the evolved card's final HP bonuses count toward surviving evolution.
  if (sl.hp <= 0) {
    if (slotIdx === 0) handleActiveKo(session, side, foe, false);
    else handleBenchKo(session, side, foe, slotIdx, false);
    return;
  }
  if (!fromHand || evoCard.abOp !== 5) return;
  offerOptionalAbility(session, side, evoCard, sess => resolveEvolutionAbility(sess, side, slotIdx, evoCard));
}

function resolveEvolutionAbility(session, side, slotIdx, evoCard) {
  const foe = 1 - side;
  const healBlocked = healingBlocked(session.board);
  const v = evoCard.abVal;
  if (v === 1 && session.board[side][0].occ && hasType(session.board[side][0].card, 1)) {
    slotAddE(session.board[side][0], evoCard.abTrnEtype, 1);
    syncDynamicHpAuras(session, side);
    cureImmuneStatuses(session, side);
    pushLog(session, side, `進化特性為戰鬥場附著 1 顆[${ENERGY_ZH[evoCard.abTrnEtype] || '火'}]能量`, 'ability');
    resolveZoneAttachment(session, side, 0, evoCard.abTrnEtype);
  } else if (v === 2) { drawOne(session, side); drawOne(session, side); }
  else if (v === 3) {
    const bs = [1, 2, 3].find((k) => !session.board[side][k].occ);
    if (bs !== undefined) {
      const li = session.libs[side].findIndex((x) => x.isPokemon === 1 && x.stage === 1 && evoGroupMatches(evoCard, x));
      if (li >= 0) {
        const [cloneC] = session.libs[side].splice(li, 1);
        session.board[side][bs] = { ...makeEmptySlot(), occ: true, card: cloneC, hp: cloneC.hp, maxHp: cloneC.hp, turnPlaced: session.turn };
        syncDynamicHpAuras(session, side);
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
  } else if (v === 7) {
    // 伽勒爾喵頭目:抓取 — recover up to 2 random Tools from discard pile
    let got = 0;
    for (let k = 0; k < 2 && session.hands[side].length < HAND_LIMIT; k++) {
      const toolIdx = [];
      for (let di = 0; di < session.discards[side].length; di++) {
        if (isTool(session.discards[side][di])) toolIdx.push(di);
      }
      if (!toolIdx.length) break;
      const pickDi = toolIdx[session.rng.nextU32() % toolIdx.length];
      const rec = removeDiscardCardAt(session, side, pickDi);
      if (rec) {
        session.hands[side].push(rec);
        got++;
        pushLog(session, side, `${side === 0 ? '你' : 'AI '}透過「${evoCard.name}」從棄牌區回收道具「${rec.name}」`, 'ability');
      }
    }
    void got;
  } else if (v === 8 && session.board[foe][0].occ) {
    const h = session.rng.flipCoin(session);
    recordCoinBatch(session, side, evoCard.name, [h]);
    if (h) applyStatus(session.board, foe, 0, ST_PARALYZE, session.stadium, session.turn, false);
  } else if (v === 9) {
    // 拉達:集寶 — inspect at most top 4 cards, take Items, shuffle remaining back into deck
    const inspectN = Math.min(4, session.libs[side].length);
    const top = [];
    for (let k = 0; k < inspectN; k++) top.push(session.libs[side].pop());
    for (const tc of top) {
      if (isItem(tc) && session.hands[side].length < HAND_LIMIT) session.hands[side].push(tc);
      else if (session.libs[side].length < 20) session.libs[side].push(tc);
    }
    shuffleArr(session.libs[side], session.rng);
  } else if (v === 10 && session.board[foe][0].occ && session.board[foe][0].energy > 0) {
    discardRandomEnergy(session, [foe], 1, session.board[foe][0]);
    syncDynamicHpAuras(session, foe);
  } else if (v === 11 && session.hands[side].length < HAND_LIMIT) {
    const supIndices = [];
    for (let i = 0; i < session.discards[side].length; i++) {
      if (isSupporter(session.discards[side][i])) supIndices.push(i);
    }
    if (supIndices.length > 0) {
      if (side === 0 && !session.autoPromotePlayer) {
        session.pendingChoice = {
          kind: 'discard_supporter_pick',
          sourceName: evoCard.name,
          label: `「${evoCard.name}」— 請從棄牌區選擇 1 張支援者卡加入手牌`,
          options: supIndices.map((di) => ({
            id: String(di),
            label: session.discards[0][di].name,
            cardId: session.discards[0][di].cardId
          })),
          onSelect: (sess, choiceId) => {
            const pickIdx = Number(choiceId);
            const recovered = removeDiscardCardAt(sess, 0, pickIdx);
            if (recovered && sess.hands[0].length < HAND_LIMIT) {
              sess.hands[0].push(recovered);
              pushLog(sess, 0, `透過「${evoCard.name}」從棄牌區回收了「${recovered.name}」`, 'ability');
            }
          }
        };
      } else {
        const recovered = removeDiscardCardAt(session, side, supIndices[supIndices.length - 1]);
        if (recovered) {
          session.hands[side].push(recovered);
          pushLog(session, side, `${side === 0 ? '你' : 'AI '}透過「${evoCard.name}」從棄牌區回收了「${recovered.name}」`, 'ability');
        }
      }
    }
  } else if (v === 12 && !healBlocked) {
    const cand = [0, 1, 2, 3].filter((s) => session.board[side][s].occ && hasType(session.board[side][s].card, 2) && session.board[side][s].hp < session.board[side][s].maxHp);
    if (cand.length > 0) {
      if (side === 0 && !session.autoPromotePlayer && cand.length >= 2) {
        session.pendingSlotPick = {
          kind: 'evolve_heal_water',
          sourceName: evoCard.name,
          label: `「${evoCard.name}」— 請選擇 1 隻[水]寶可夢回復 60 HP`,
          side: 0,
          options: cand,
          remaining: 1,
          optional: false,
          selectedSlots: [],
          onEachPick: (sess, pickedSlot) => {
            const tgt = sess.board[0][pickedSlot];
            if (tgt?.occ) {
              healSlotWithFx(sess, 0, pickedSlot, 60);
              pushLog(sess, 0, `「${evoCard.name}」為「${tgt.card.name}」回復 60 HP`, 'heal');
            }
          }
        };
      } else {
        const ts = cand[0];
        healSlotWithFx(session, side, ts, 60);
        pushLog(session, side, `「${evoCard.name}」為「${session.board[side][ts].card.name}」回復 60 HP`, 'heal');
      }
    }
  } else if (v === 13) applyStatus(session.board, foe, 0, ST_POISON | ST_BURN, session.stadium, session.turn, false);
  else if (v === 14 && session.board[foe][0].occ && session.board[foe][0].energy > 0) {
    slotMoveTypedE(session.board[foe][0], session.board[side][slotIdx], 255, 1);
  } else if (v === 15) session.board[side][slotIdx].status |= ST_INVULN;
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
    case 'use_stadium': {
      if (session.stadiumUsedThisTurn) break;
      const st = session.stadium;
      session.stadiumUsedThisTurn = true;
      const stName = session.stadiumName || '競技場';
      pushBattleFx(session, { kind: 'stadium_use', side, cardId: session.stadiumCardId || '', name: stName });
      if (st === 1) {
        if (!session.energyAttached && session.turnEnergyType < 8) {
          const dropped = session.turnEnergyType;
          recordDiscardedEnergy(session, side, dropped, 1);
          let nxt = session.nextEnergyType[side];
          if (nxt == null || nxt >= 8) nxt = pickDeckEtype(session.deckEmask[side], session.rng);
          session.turnEnergyType = nxt;
          session.nextEnergyType[side] = pickDeckEtype(session.deckEmask[side], session.rng);
          pushLog(session, side, `發動「${stName}」：丟棄 [${ENERGY_ZH[dropped]}] 能量，抽出下一個 [${ENERGY_ZH[nxt]}] 能量！`, 'energy');
        }
      } else if (st === 9) {
        const f = searchDeckToHand(session, side, 9);
        pushLog(session, side, f ? `發動「${stName}」：找到 [草] 基礎寶可夢「${f.name}」` : `發動「${stName}」：牌庫中沒有 [草] 基礎寶可夢`, 'trainer');
      } else if (st === 10) {
        resolveCoinBatchWithReroll(session, {
          actor: side, sourceName: stName, count: 1, rerollKind: canUseGholdengo(session, side) ? 'gholdengo' : null
        }, (flips) => {
          if (flips[0]) {
            const f = searchDeckToHand(session, side, 1);
            pushLog(session, side, f ? `發動「${stName}」：找到寶可夢「${f.name}」` : `發動「${stName}」：牌庫中沒有寶可夢`, 'trainer');
          }
        });
      } else if (st === 11) {
        resolveCoinBatchWithReroll(session, {
          actor: side, sourceName: stName, count: 1, rerollKind: canUseGholdengo(session, side) ? 'gholdengo' : null
        }, (flips) => {
          if (flips[0]) drawOne(session, side);
        });
      } else if (st === 12) {
        resolveCoinBatchWithReroll(session, {
          actor: side, sourceName: stName, count: 3, rerollKind: canUseGholdengo(session, side) ? 'gholdengo' : null
        }, (flips) => {
          if (flips.every(Boolean)) {
            let cnt = 0;
            while (hands[side].length < 7 && libs[side].length > 0) { drawOne(session, side, true); cnt++; }
            pushLog(session, side, `發動「${stName}」3 次皆為正面，抽了 ${cnt} 張卡！`, 'draw');
          }
        });
      } else if (st === 13) {
        const basicUids = hands[side].filter((x) => x.isPokemon === 1 && x.stage === 0 && !isFossil(x)).map((x) => x.uid);
        if (basicUids.length > 0 && libs[side].length > 0) {
          if (side === 0 && !session.autoPromotePlayer) {
            session.pendingHandPick = {
              kind: 'stadium_area_zero',
              sourceName: stName,
              label: `「${stName}」— 請從手牌選擇 1 張基礎寶可夢洗入牌庫並抽 1 張卡`,
              eligibleUids: basicUids,
              remaining: 1,
              optional: false,
              selectedCards: [],
              onComplete: (sess, chosen) => {
                for (const bc of chosen) {
                  if (sess.libs[0].length < 20) sess.libs[0].push(bc);
                  pushLog(sess, 0, `透過「${stName}」將「${bc.name}」洗入牌庫`, 'trainer');
                }
                shuffleArr(sess.libs[0], sess.rng);
                drawOne(sess, 0);
              }
            };
          } else {
            const bi = hands[side].findIndex((x) => x.isPokemon === 1 && x.stage === 0 && !isFossil(x));
            if (bi >= 0) {
              const [b] = hands[side].splice(bi, 1);
              if (libs[side].length < 20) { libs[side].push(b); shuffleArr(libs[side], session.rng); }
              drawOne(session, side);
            }
          }
        }
      } else if (st === 14) {
        if (hands[side].length > 0 && libs[side].length > 0) {
          if (side === 0 && !session.autoPromotePlayer) {
            session.pendingHandPick = {
              kind: 'stadium_nursery',
              sourceName: stName,
              label: `「${stName}」— 請從手牌選擇 1 張卡，與牌庫隨機 1 張寶可夢道具交換`,
              eligibleUids: hands[0].map((x) => x.uid),
              remaining: 1,
              optional: false,
              selectedCards: [],
              onComplete: (sess, chosen) => {
                const found = exchangeOfferedCard(sess, 0, chosen[0], 6);
                pushLog(sess, 0, found ? `透過「${stName}」交換獲得道具「${found.name}」` : `「${stName}」未找到道具，原卡留在手牌`, 'trainer');
              }
            };
          } else {
            const [hc] = hands[side].splice(0, 1);
            exchangeOfferedCard(session, side, hc, 6);
          }
        }
      }
      break;
    }
    case 'place_basic': {
      const hi = hands[side].findIndex((x) => x.uid === action.uid);
      if (hi < 0 || board[side][action.benchSlot].occ) break;
      const [c] = hands[side].splice(hi, 1);
      let bonusHp = (session.stadium === 3 && c.stage === 0) ? 20 : 0;
      board[side][action.benchSlot] = { ...makeEmptySlot(), occ: true, card: c, hp: c.hp + bonusHp, maxHp: c.hp + bonusHp, turnPlaced: session.turn };
      syncDynamicHpAuras(session, side);
      cureImmuneStatuses(session, side);
      pushLog(session, side, `${side === 0 ? '你' : 'AI '}將「${c.name}」放上備戰區`, 'bench');
      pushBattleFx(session, { kind: 'play_basic', side, slot: action.benchSlot, cardId: c.cardId, name: c.name });
      if (abActive(board, side, action.benchSlot, session.stadium, session.turn) && c.abOp === 6) {
        if (c.abVal === 1) {
          const wallingEx = board[side][0].occ && abActive(board, side, 0, session.stadium, session.turn) && board[side][0].card.abOp === 10 && board[foe][0].occ && isEx(board[foe][0].card);
          const totE = board[side].reduce((a, x, k) => a + (x.occ && k !== action.benchSlot ? x.energy : 0), 0);
          const needE = c.a1Cost !== 255 ? Math.max(2, c.a1Cost) : 3;
          if (side === 0 && !session.autoPromotePlayer && board[0][0].occ) {
            const bSlot = action.benchSlot;
            session.pendingChoice = {
              kind: 'miraidon_swap',
              sourceName: c.name,
              label: `「${c.name}」發動特性 — 是否與戰鬥寶可夢互換並聚集能量？`,
              options: [
                { id: 'swap', label: '交換上場並集能' },
                { id: 'skip', label: '留在備戰區' }
              ],
              onSelect: (sess, choiceId) => {
                if (choiceId === 'swap' && sess.board[0][bSlot]?.occ) {
                  for (let k = 0; k < 4; k++) if (sess.board[0][k].occ && k !== bSlot) slotMoveAllE(sess.board[0][k], sess.board[0][bSlot]);
                  swapActiveWithBench(sess.board, 0, bSlot);
                  pushLog(sess, 0, `「${c.name}」聚集場上能量直接出戰！`, 'ability');
                }
              }
            };
          } else if (!wallingEx && totE >= needE) {
            for (let k = 0; k < 4; k++) if (board[side][k].occ && k !== action.benchSlot) slotMoveAllE(board[side][k], board[side][action.benchSlot]);
            swapActiveWithBench(board, side, action.benchSlot);
            pushLog(session, side, `「${c.name}」聚集場上能量直接出戰！`, 'ability');
          }
        } else if (c.abVal === 2 && countBench(board[foe]) > 0) {
          offerOptionalAbility(session, side, c, sess => {
            if (foe === 0 && !sess.autoPromotePlayer && countBench(sess.board[0]) > 1) {
              sess.pendingGust = { by: 1, cardName: c.name, options: [1, 2, 3].filter((bs) => sess.board[0][bs].occ) };
            } else {
              const pick = bestBenchPromote(sess.board[foe]);
              if (pick > 0) swapActiveWithBench(sess.board, foe, pick);
            }
          });
        } else if (c.abVal === 3 && !healBlocked && board[side][0].occ && hasType(board[side][0].card, 0)
            && board[side][0].hp < board[side][0].maxHp) {
          offerOptionalAbility(session, side, c, sess => {
            healSlotWithFx(sess, side, 0, 20);
          });
        } else if (c.abVal === 4 && side === 0 && hands[foe].length) {
          offerOptionalAbility(session, side, c, sess => {
            pushLog(sess, side, `「${c.name}」查看對手手牌：${sess.hands[foe].map(x => x.name).join('、')}`, 'ability');
          });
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
      // The slot object moves with the Pokémon when it switches or is promoted.
      if (!unlimitedAbility) {
        if (sl.abilityUsedTurn === session.turn) break;
        sl.abilityUsedTurn = session.turn;
      }
      pushLog(session, side, `${side === 0 ? '你' : 'AI '}發動「${ac.name}」特性`, 'ability');
      const abName = action.abilityName || getAbilityName(ac);
      const abEnergyKey = getCardEnergyKey(ac);
      if (op !== 8) {
        pushBattleFx(session, {
          kind: 'ability',
          side,
          slot: action.boardSlot,
          uid: sl.card?.uid || '',
          cardId: ac.cardId,
          monName: ac.name,
          name: abName,
          energyType: abEnergyKey,
          abilityMode: 'active'
        });
      }
      if (op === 3) {
        if (val === 1) slotAddE(sl, et, 1);
        else if (val === 2) {
          const drawn = takeDiscardedEnergy(session, side, et < 8 ? et : 1, 1);
          if (drawn.length > 0) { slotAddE(sl, drawn[0], 1); sl.hp = Math.max(10, sl.hp - 20); }
        }
        else if (val === 3) { slotAddE(sl, et, 2); sl.hp = Math.max(10, sl.hp - 30); }
        else if (val === 4) { slotAddE(sl, et, 1); endTurnNow = true; pushLog(session, side, '「破空吶喊」附著 [超] 能量後直接結束回合', 'ability'); }
        if (val === 1 || val === 3 || val === 4) {
          syncDynamicHpAuras(session, side);
          resolveZoneAttachment(session, side, action.boardSlot, et);
        }
      } else if (op === 4) {
        if (val === 2 && board[side][0].occ) {
          const types = ENERGY_KEYS.slice(0, 8).map((_, i) => i).filter(t => session.discardedEnergies[side][t] > 0);
          const recover = (sess, type) => {
            const drawn = takeDiscardedEnergy(sess, side, type, 1);
            if (drawn.length) slotAddE(sess.board[side][0], drawn[0], 1);
            syncDynamicHpAuras(sess, side);
            cureImmuneStatuses(sess, side);
          };
          if (side === 0) chooseEnergyType(session, ac.name, types, recover);
          else recover(session, -1);
        } else if (val === 3) {
          const tSlot = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((k) => board[side][k].occ && hasType(board[side][k].card, 0));
          if (tSlot != null && board[side][tSlot]?.occ) {
            slotAddE(board[side][tSlot], 0, 1);
            syncDynamicHpAuras(session, side);
            resolveZoneAttachment(session, side, tSlot, 0);
          }
        } else if (board[side][0].occ && (et >= 8 || hasType(board[side][0].card, et))) {
          slotAddE(board[side][0], et, 1);
          syncDynamicHpAuras(session, side);
          resolveZoneAttachment(session, side, 0, et);
        }
      } else if (op === 8) {
        const dmgS = val & 0xff;
        const mode = (val >>> 8) & 0xff;
        if (mode === 2) {
          const hitSlots = [0, 1, 2, 3].filter((k) => board[foe][k].occ && board[foe][k].hp < board[foe][k].maxHp && (k === 0 || !benchDmgBlocked(board, foe, k, false, session.stadium, session.turn)));
          if (!hitSlots.length) {
            pushBattleFx(session, { kind: 'ability', side, slot: action.boardSlot, uid: sl.card?.uid || '', cardId: ac.cardId, monName: ac.name, name: abName, energyType: abEnergyKey, abilityMode: 'damage' });
          }
          let emitted = false;
          for (const k of hitSlots) {
            board[foe][k].hp -= dmgS;
            pushLog(session, side, `特性對「${board[foe][k].card.name}」造成 ${dmgS} 點傷害`, 'ability');
            pushBattleFx(session, {
              kind: 'ability',
              side,
              slot: action.boardSlot,
              uid: sl.card?.uid || '',
              cardId: ac.cardId,
              monName: ac.name,
              name: abName,
              energyType: abEnergyKey,
              abilityMode: 'damage',
              skipCutin: emitted,
              targetSide: foe,
              targetSlot: k,
              targetUid: board[foe][k].card?.uid || '',
              damage: dmgS,
              isKo: board[foe][k].hp <= 0
            });
            emitted = true;
          }
          for (const k of hitSlots) {
            if (k > 0 && board[foe][k].occ && board[foe][k].hp <= 0) handleBenchKo(session, foe, side, k, false);
          }
          if (hitSlots.includes(0) && board[foe][0].occ && board[foe][0].hp <= 0) handleActiveKo(session, foe, side, false, 0);
        } else {
          const activeOnly = mode !== 0;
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
            pushBattleFx(session, {
              kind: 'ability',
              side,
              slot: action.boardSlot,
              uid: sl.card?.uid || '',
              cardId: ac.cardId,
              monName: ac.name,
              name: abName,
              energyType: abEnergyKey,
              abilityMode: 'damage',
              targetSide: foe,
              targetSlot: ts,
              targetUid: board[foe][ts].card?.uid || '',
              damage: dmgS,
              isKo: board[foe][ts].hp <= 0
            });
            if (ts === 0) handleActiveKo(session, foe, side, false, 0);
            else handleBenchKo(session, foe, side, ts, false);
          } else {
            pushBattleFx(session, { kind: 'ability', side, slot: action.boardSlot, uid: sl.card?.uid || '', cardId: ac.cardId, monName: ac.name, name: abName, energyType: abEnergyKey, abilityMode: 'damage' });
          }
        }
      } else if (op === 12 && discardSlotTypedE(session, side, sl, 1, 1) > 0) {
        session.dmgBoostFire += 50;
        syncDynamicHpAuras(session, side);
      } else if (op === 14) {
        const amt = val & 0xff, mode = (val >>> 8) & 0xff;
        if (mode === 0 && !healBlocked && board[side][0].occ) {
          healSlotWithFx(session, side, 0, amt);
        } else if (mode === 1 && !healBlocked) {
          const ts = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((k) => board[side][k].occ && board[side][k].hp < board[side][k].maxHp);
          if (ts != null && board[side][ts]?.occ) healSlotWithFx(session, side, ts, amt);
        } else if (mode === 2 && !healBlocked) {
          const tf = (val >>> 16) & 0xff;
          for (let s = 0; s < 4; s++) if (board[side][s].occ && (tf === 255 || hasType(board[side][s].card, tf))) healSlotWithFx(session, side, s, amt);
        } else if (mode === 3 && !healBlocked) {
          const ts = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((k) => board[side][k].occ && isEx(board[side][k].card) && board[side][k].energy > 0 && board[side][k].hp < board[side][k].maxHp);
          if (ts != null && board[side][ts]?.occ && board[side][ts].energy > 0) {
            healSlotWithFx(session, side, ts, 60);
            discardRandomEnergy(session, [side], 1, board[side][ts]);
            syncDynamicHpAuras(session, side);
          }
        } else if (mode === 4 && board[side][0].occ && action.boardSlot > 0) {
          const mv = Math.max(0, Math.min(board[side][0].maxHp - board[side][0].hp, 30));
          healSlotWithFx(session, side, 0, mv); sl.hp -= mv;
          if (sl.hp <= 0) handleBenchKo(session, side, foe, action.boardSlot, false);
        } else if (mode === 5) {
          const ts = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((k) => k !== action.boardSlot && board[side][k].occ && board[side][k].hp < board[side][k].maxHp);
          if (ts != null && ts !== action.boardSlot && board[side][ts]?.occ) {
            const mv = Math.max(0, board[side][ts].maxHp - board[side][ts].hp);
            healSlotWithFx(session, side, ts, mv); sl.hp -= mv;
            if (sl.hp <= 0) {
              if (action.boardSlot === 0) handleActiveKo(session, side, foe, false, 0);
              else handleBenchKo(session, side, foe, action.boardSlot, false);
            }
          }
        } else if (mode === 6 && board[side][0].occ) cureOneRandomStatus(board[side][0], session.rng);
      } else if (op === 16) {
        if (val === 1) {
          if (action.boardSlot > 0 && board[side][action.boardSlot]?.occ) swapActiveWithBench(board, side, action.boardSlot);
        } else if ([5, 6, 7].includes(val)) {
          const prom = action.targetSlot > 0 ? action.targetSlot : [1, 2, 3].find((bs) => board[side][bs].occ && (val !== 5 || isUb(board[side][bs].card)));
          if (prom && prom > 0 && board[side][prom]?.occ) swapActiveWithBench(board, side, prom);
        } else if (val === 2) {
          const srcBs = action.targetSlot > 0 ? action.targetSlot : [1, 2, 3].find((bs) => board[side][bs].occ && hasType(board[side][bs].card, 4) && slotEnergyCount(board[side][bs], 4) > 0);
          if (srcBs && board[side][srcBs]?.occ && slotEnergyCount(board[side][srcBs], 4) > 0) slotMoveTypedE(board[side][srcBs], board[side][0], 4, 99);
        } else if (val === 3 && board[side][0].occ && hasType(board[side][0].card, 2)) {
          const srcBs = action.targetSlot > 0 ? action.targetSlot : [1, 2, 3].find((bs) => board[side][bs].occ && hasType(board[side][bs].card, 2) && slotEnergyCount(board[side][bs], 2) > 0);
          if (srcBs && board[side][srcBs]?.occ && slotEnergyCount(board[side][srcBs], 2) > 0) slotMoveTypedE(board[side][srcBs], board[side][0], 2, 1);
        } else if (val === 4) {
          for (let k = 0; k < 4; k++) if (k !== action.boardSlot && board[side][k].occ && slotEnergyCount(board[side][k], 6) > 0) slotMoveTypedE(board[side][k], sl, 6, 99);
        }
      } else if (op === 19) {
        if (val === 1 || val === 4) {
          if (foe === 0 && !session.autoPromotePlayer && countBench(board[0]) > 1) {
            session.pendingGust = { by: 1, cardName: ac.name, options: [1, 2, 3].filter((bs) => board[0][bs].occ) };
          } else {
            const pick = bestBenchPromote(board[foe]);
            if (pick > 0) swapActiveWithBench(board, foe, pick);
          }
        } else if (val === 5) {
          const h = session.rng.flipCoin(session);
          recordCoinBatch(session, side, ac.name, [h]);
          if (h) {
            const cand = [1, 2, 3].filter((bs) => board[foe][bs].occ);
            if (side === 0 && !session.autoPromotePlayer && action.targetSlot == null && cand.length >= 2) {
              session.pendingSlotPick = {
                kind: 'ability_gust_enemy',
                sourceName: ac.name,
                label: `「${ac.name}」擲出正面 — 請選擇對手備戰區要換上場的寶可夢`,
                side: 1,
                options: cand,
                remaining: 1,
                optional: false,
                selectedSlots: [],
                onEachPick: (sess, pickedSlot) => {
                  if (sess.board[1][pickedSlot]?.occ) {
                    swapActiveWithBench(sess.board, 1, pickedSlot);
                    pushLog(sess, 0, `將對手的「${sess.board[1][0].card.name}」拉上戰鬥場！`, 'switch');
                  }
                }
              };
            } else {
              const pick = action.targetSlot > 0 ? action.targetSlot : bestBenchPromote(board[foe]);
              if (pick > 0 && board[foe][pick]?.occ) swapActiveWithBench(board, foe, pick);
            }
          }
        } else if (val === 2 || val === 3) {
          const cand = [1, 2, 3].filter((bs) => board[foe][bs].occ && (val === 2 ? board[foe][bs].hp < board[foe][bs].maxHp : board[foe][bs].card.stage === 0));
          if (side === 0 && !session.autoPromotePlayer && action.targetSlot == null && cand.length >= 2) {
            session.pendingSlotPick = {
              kind: 'ability_gust_enemy',
              sourceName: ac.name,
              label: `「${ac.name}」— 請選擇對手備戰區要拉上戰鬥場的寶可夢`,
              side: 1,
              options: cand,
              remaining: 1,
              optional: false,
              selectedSlots: [],
              onEachPick: (sess, pickedSlot) => {
                if (sess.board[1][pickedSlot]?.occ) {
                  swapActiveWithBench(sess.board, 1, pickedSlot);
                  pushLog(sess, 0, `將對手的「${sess.board[1][0].card.name}」拉上戰鬥場！`, 'switch');
                }
              }
            };
          } else {
            const p = action.targetSlot > 0 && cand.includes(action.targetSlot) ? action.targetSlot : cand[0];
            if (p) swapActiveWithBench(board, foe, p);
          }
        } else if (val === 6) searchDeckToHand(session, side, 1);
        else if (val === 7) searchDeckToHand(session, side, 6);
        else if (val === 8) drawOne(session, side);
        else if (val === 10) {
          // 蝶結萌虻:採蜜 — add a rental Sweet Honey (C1-119) card to hand
          const rawHoney = session.cardById?.get ? session.cardById.get('C1-119') : null;
          if (hands[side].length < 12) {
            const honeyCard = rawHoney
              ? buildCompactCard(rawHoney, 0, session.cardById, session.deckEmask[side], 2000 + (++session.logSeq))
              : { uid: 2000 + (++session.logSeq), cardId: 'C1-119', name: '甜甜蜜', isPokemon: 0, metaHi: 2, trnKind: 2, trnSub: 9, trnVal: 20, trnCond: 0, trnH1: 0, trnH2: 0, abTrnEtype: 255, nameHash: H_SWEET_HONEY, powerQ: 0, bonusQ: 0 };
            hands[side].push(honeyCard);
            pushLog(session, side, `「${ac.name}」將「甜甜蜜」加入手牌！`, 'ability');
          }
        } else if (val === 19) {
          // 圖圖犬:肖像畫 — copy a random Supporter from opponent's hand
          const foeSups = hands[foe].filter((x) => isSupporter(x));
          if (foeSups.length > 0) {
            const pickedSup = foeSups[session.rng.nextU32() % foeSups.length];
            pushLog(session, side, `「${ac.name}」複製了對手手牌的支援者「${pickedSup.name}」！`, 'ability');
            copySupporterEffect(session, side, pickedSup);
          } else {
            pushLog(session, side, `「${ac.name}」查看對手手牌，沒有可複製的支援者`, 'ability');
          }
        } else if (val === 9 && hands[side].length > 0) {
          if (side === 0 && !session.autoPromotePlayer) {
            session.pendingHandPick = {
              kind: 'garchomp_discard_draw',
              sourceName: ac.name,
              label: `「${ac.name}」— 請從手牌選擇 1 張卡丟棄並抽 1 張卡`,
              eligibleUids: hands[0].map((x) => x.uid),
              remaining: 1,
              optional: false,
              selectedCards: [],
              onComplete: (sess, chosen) => {
                for (const dc of chosen) {
                  recordDiscardCard(sess, dc, 0);
                  pushLog(sess, 0, `捨棄手牌「${dc.name}」`, 'ability');
                }
                drawOne(sess, 0);
              }
            };
          } else {
            recordDiscardCard(session, hands[side].pop(), side);
            drawOne(session, side);
          }
        }
        else if (val === 11) applyStatus(board, foe, 0, ST_POISON, session.stadium, session.turn, false);
        else if (val === 12) applyStatus(board, foe, 0, ST_BURN, session.stadium, session.turn, false);
        else if (val === 13) {
          const h = session.rng.flipCoin(session);
          recordCoinBatch(session, side, ac.name, [h]);
          if (h) applyStatus(board, foe, 0, ST_SLEEP, session.stadium, session.turn, false);
        } else if (val === 14) {
          const h = session.rng.flipCoin(session);
          recordCoinBatch(session, side, ac.name, [h]);
          if (h) applyStatus(board, foe, 0, ST_POISON, session.stadium, session.turn, false);
        } else if (val === 15) applyStatus(board, foe, 0, ST_CONFUSE, session.stadium, session.turn, false);
        else if (val === 16) {
          const curSt = board[foe][0].occ ? board[foe][0].status : 0;
          const pool = [];
          if (!(curSt & ST_BURN)) pool.push(ST_BURN);
          if (!(curSt & ST_CONFUSE)) pool.push(ST_CONFUSE);
          if (!(curSt & (ST_POISON | ST_TOXIC20 | ST_TOXIC40))) pool.push(ST_POISON);
          if (pool.length > 0) applyStatus(board, foe, 0, pool[session.rng.nextU32() % pool.length], session.stadium, session.turn, false);
        } else if (val === 17 && libs[foe].length > 0) recordDiscardCard(session, libs[foe].pop(), foe);
        else if (val === 18 && board[foe][0].occ) {
          const hb = toolHpBonus(board[foe][0].tool, board[foe][0].card) + toolHpBonus(board[foe][0].tool2, board[foe][0].card);
          recordDiscardCard(session, board[foe][0].toolCard1, foe);
          recordDiscardCard(session, board[foe][0].toolCard2, foe);
          board[foe][0].tool = 0; board[foe][0].tool2 = 0;
          board[foe][0].toolName1 = ''; board[foe][0].toolName2 = '';
          board[foe][0].toolCard1 = null; board[foe][0].toolCard2 = null;
          if (hb > 0) changeMaxHp(board[foe][0], -hb);
          if (sl.energy > 0) recordDiscardedSlotEnergies(session, side, sl);
          recordDiscardCard(session, ac, side);
          board[side][action.boardSlot] = makeEmptySlot();
          syncDynamicHpAuras(session, side);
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
    case 'copy_supporter':
    case 'trainer': {
      let c = action.card;
      if (action.kind === 'trainer') {
        const hi = hands[side].findIndex((x) => x.uid === action.uid);
        if (hi < 0) break;
        [c] = hands[side].splice(hi, 1);
        if (isSupporter(c)) session.supporterUsed = true;
        const deferredDiscard = c.trnKind === 2 && c.trnSub === 8;
        if (!isTool(c) && !isStadium(c) && !deferredDiscard) recordDiscardCard(session, c, side);
        pushLog(session, side, `${side === 0 ? '你' : 'AI '}使用了「${c.name}」`, 'trainer');
        if (isSupporter(c)) {
          pushBattleFx(session, { kind: 'supporter', side, cardId: c.cardId, name: c.name, nameEn: c.nameEn || '', copied: false });
        } else {
          pushBattleFx(session, { kind: 'trainer', subType: isTool(c) ? 'tool' : (isStadium(c) ? 'stadium' : 'item'), side, cardId: c.cardId, name: c.name });
        }
      } else if (action.kind === 'copy_supporter' && c) {
        pushBattleFx(session, { kind: 'supporter', side, cardId: c.cardId, name: c.name, nameEn: c.nameEn || '', copied: true });
      }

      const gholdengoKind = canUseGholdengo(session, side) ? 'gholdengo' : null;
      const sub = c.trnSub;
      if (c.trnKind === 1) {
        if (sub === 1) for (let k = 0; k < Math.max(1, Math.min(3, c.trnVal)); k++) drawOne(session, side);
        else if (sub === 2) { const f = searchDeckToHand(session, side, 0); if (f) pushLog(session, side, side === 0 ? `找到基礎寶可夢「${f.name}」` : 'AI 檢索到 1 隻基礎寶可夢', 'trainer'); }
        else if (sub === 3) { const want = hands[foe].length; shuffleHandIntoDeck(session, side); for (let k = 0; k < want; k++) drawOne(session, side, true); }
        else if (sub === 4) { const mn = hands[side].length, fn = hands[foe].length; shuffleHandIntoDeck(session, side); shuffleHandIntoDeck(session, foe); for (let k = 0; k < mn; k++) drawOne(session, side, true); for (let k = 0; k < fn; k++) drawOne(session, foe, true); }
        else if (sub === 5) {
          if (c.trnVal === 2) {
            // 小遙 (May): draw up to 2 random Pokémon first, then pick N Pokémon from hand to shuffle back into deck
            let got = 0;
            const drawnNames = [];
            for (let k = 0; k < 2; k++) {
              const f = searchDeckToHand(session, side, 1);
              if (f) { got++; drawnNames.push(f.name); }
            }
            if (got > 0) {
              if (side === 0) pushLog(session, 0, `「${c.name}」從牌庫抽到：${drawnNames.join('、')}`, 'trainer');
              const eligibleUids = hands[side].filter((x) => x.isPokemon === 1 && !isFossil(x)).map((x) => x.uid);
              const needRet = Math.min(got, eligibleUids.length);
              if (side === 0 && !session.autoPromotePlayer && needRet > 0) {
                session.pendingHandPick = {
                  kind: 'may_return_pokemon',
                  sourceName: c.name,
                  label: `「${c.name}」— 請從手牌選擇 ${needRet} 張寶可夢卡放回牌庫`,
                  makeLabel: (p) => `「${c.name}」— 請從手牌選擇 ${p.remaining} 張寶可夢卡放回牌庫`,
                  eligibleUids,
                  remaining: needRet,
                  optional: false,
                  selectedCards: [],
                  onComplete: (sess, chosen) => {
                    for (const retC of chosen) {
                      if (sess.libs[0].length < 20) sess.libs[0].push(retC);
                      pushLog(sess, 0, `將「${retC.name}」放回牌庫`, 'trainer');
                    }
                    shuffleArr(sess.libs[0], sess.rng);
                  }
                };
              } else {
                for (let k = 0; k < needRet; k++) {
                  const pi = hands[side].findIndex((x) => x.isPokemon === 1 && !isFossil(x));
                  if (pi >= 0 && libs[side].length < 20) libs[side].push(hands[side].splice(pi, 1)[0]);
                }
                shuffleArr(libs[side], session.rng);
              }
            } else {
              pushLog(session, side, `「${c.name}」：牌庫中沒有寶可夢卡`, 'trainer');
            }
          } else {
            // 寶可夢通信: choose 1 Pokémon from hand FIRST -> remove -> search random Pokémon from deck (excluding returned) -> push returned -> shuffleArr
            const eligibleUids = hands[side].filter((x) => x.isPokemon === 1 && !isFossil(x)).map((x) => x.uid);
            if (eligibleUids.length > 0) {
              if (side === 0 && !session.autoPromotePlayer) {
                session.pendingHandPick = {
                  kind: 'pokemon_comm',
                  sourceName: c.name,
                  label: `「${c.name}」— 請從手牌選擇 1 張寶可夢卡與牌庫互換`,
                  eligibleUids,
                  remaining: 1,
                  optional: false,
                  selectedCards: [],
                  onComplete: (sess, chosen) => {
                    const retC = chosen[0];
                    const found = exchangeOfferedCard(sess, 0, retC, 1);
                    pushLog(sess, 0, found
                      ? `「${c.name}」將「${retC?.name || ''}」放回牌庫，換得「${found.name}」！`
                      : `「${c.name}」未找到寶可夢，原卡留在手牌`, 'trainer');
                  }
                };
              } else {
                const pi = hands[side].findIndex((x) => x.isPokemon === 1 && !isFossil(x));
                const [retC] = hands[side].splice(pi, 1);
                exchangeOfferedCard(session, side, retC, 1);
              }
            }
          }
        } else if (sub === 6) { searchDeckToHand(session, side, 2); searchDeckToHand(session, side, 2); }
        else if (sub === 7) searchDeckToHand(session, side, 3);
        else if (sub === 8) searchDeckToHand(session, side, 4);
        else if (sub === 9) {
          // 莎莉娜的選擇: peek top 3 cards, pick 1 to hand, shuffle remaining back into deck
          const top = [];
          for (let k = 0; k < 3 && libs[side].length > 0; k++) top.push(libs[side].pop());
          if (top.length > 0) {
            if (side === 0 && !session.autoPromotePlayer && top.length >= 2) {
              session.pendingChoice = {
                kind: 'peek_top3_pick',
                sourceName: c.name,
                label: `「${c.name}」— 請從牌庫上方 ${top.length} 張卡中選擇 1 張加入手牌`,
                options: top.map((tc, idx) => ({ id: String(idx), label: tc.name, cardId: tc.cardId })),
                onSelect: (sess, choiceId) => {
                  const pickIdx = Number(choiceId);
                  for (let i = 0; i < top.length; i++) {
                    if (i === pickIdx && sess.hands[0].length < 12) {
                      sess.hands[0].push(top[i]);
                      pushLog(sess, 0, `「${c.name}」選擇將「${top[i].name}」加入手牌`, 'trainer');
                    } else if (sess.libs[0].length < 20) {
                      sess.libs[0].push(top[i]);
                    }
                  }
                  shuffleArr(sess.libs[0], sess.rng);
                }
              };
            } else {
              const picked = top.shift();
              if (picked && hands[side].length < 12) hands[side].push(picked);
              for (const rem of top) if (libs[side].length < 20) libs[side].push(rem);
              shuffleArr(libs[side], session.rng);
            }
          }
        } else if (sub === 23) {
          // 牡丹 (Penny): copy a random non-Penny Supporter from opponent's deck
          const foeSups = libs[foe].filter((x) => isSupporter(x) && x.cardId !== c.cardId && !(x.trnKind === 1 && x.trnSub === 23));
          if (foeSups.length > 0) {
            const pickedSup = foeSups[session.rng.nextU32() % foeSups.length];
            pushLog(session, side, `「${c.name}」隨機複製了對手牌庫中的支援者「${pickedSup.name}」！`, 'trainer');
            copySupporterEffect(session, side, pickedSup);
          } else {
            pushLog(session, side, `「${c.name}」查看對手牌庫：沒有其他支援者卡`, 'trainer');
          }
        } else if (sub === 10) {
          resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, count: 1, rerollKind: gholdengoKind }, (flips) => {
            searchDeckToHand(session, side, flips[0] ? 5 : 6);
          });
        } else if (sub === 11) {
          resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, count: 1, rerollKind: gholdengoKind }, (flips) => {
            if (flips[0]) searchDeckToHand(session, side, 5);
          });
        } else if (sub === 12) {
          const mc = board.reduce((a, sd) => a + sd.filter((x) => x.occ && isMega(x.card)).length, 0);
          for (let k = 0; k < mc; k++) drawOne(session, side);
        } else if (sub === 13) searchDeckToHand(session, side, 7);
        else if (sub === 14 || sub === 15 || sub === 16) {
          const inspectN = Math.min(4, libs[side].length);
          const top = [];
          for (let k = 0; k < inspectN; k++) top.push(libs[side].pop());
          for (const tc of top) {
            const ok = sub === 14 ? (tc.isPokemon === 1 && tc.stage === 1) : sub === 15 ? isTool(tc) : hasPuppy(tc);
            if (ok && hands[side].length < 12) hands[side].push(tc);
            else if (libs[side].length < 20) libs[side].push(tc);
          }
          shuffleArr(libs[side], session.rng);
        } else if (sub === 17 && libs[side].length > 0) {
          const top = libs[side].pop();
          if (top.isPokemon === 1 && hasType(top, 4) && hands[side].length < 12) {
            hands[side].push(top);
            pushLog(session, side, `「${c.name}」翻出 [超] 寶可夢「${top.name}」加入手牌！`, 'trainer');
          } else {
            libs[side].unshift(top); // Official rule: put non-Psychic card on BOTTOM of deck
            pushLog(session, side, `「${c.name}」翻出「${top.name}」，放回牌庫最下方`, 'trainer');
          }
        } else if (sub === 18) for (let k = 0; k < Math.max(1, Math.min(2, c.trnVal)); k++) searchDeckToHand(session, side, 10, c.trnH1, c.trnH2);
        else if (sub === 19) {
          resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, untilTails: true, maxFlips: 6, rerollKind: gholdengoKind }, (flips) => {
            const h = flips.filter(Boolean).length;
            for (let k = 0; k < h; k++) searchDeckToHand(session, side, 11);
          });
        } else if (sub === 20) {
          const matchFn = (rc) => {
            if (rc.isPokemon !== 1 || isFossil(rc)) return false;
            if (c.trnVal === 1) return rc.stage === 0;
            if (c.trnVal === 2) return rc.stage === 0 && hasType(rc, 2);
            return hasType(rc, 2);
          };
          const doRecover = (wantN) => {
            // Each successful draw removes a uniformly chosen eligible card.
            for (let got = 0; got < wantN && hands[side].length < HAND_LIMIT; got++) {
              const matches = [];
              session.discards[side].forEach((rc, index) => { if (matchFn(rc)) matches.push(index); });
              if (!matches.length) break;
              const pick = matches[session.rng.nextU32() % matches.length];
              const rec = removeDiscardCardAt(session, side, pick);
              hands[side].push(rec);
              pushLog(session, side, (side === 0 ? '你' : 'AI ') + '從棄牌區回收了「' + rec.name + '」', 'trainer');
            }
          };
          if (c.trnVal === 3) {
            resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, count: 3, rerollKind: gholdengoKind }, (flips) => {
              doRecover(flips.filter(Boolean).length);
            });
          } else {
            doRecover(1);
          }
        } else if (sub === 21) {
          const itemIndices = [];
          for (let di = 0; di < session.discards[foe].length; di++) {
            const item = session.discards[foe][di];
            if (isItem(item) && !(item.trnKind === 1 && item.trnSub === 21)) itemIndices.push(di);
          }
          if (itemIndices.length > 0 && hands[side].length < HAND_LIMIT) {
            const pickDi = itemIndices[session.rng.nextU32() % itemIndices.length];
            const rec = removeDiscardCardAt(session, foe, pickDi);
            if (rec) {
              hands[side].push(rec);
              pushLog(session, side, `${side === 0 ? '你' : 'AI '}從對手棄牌區取得物品卡「${rec.name}」`, 'trainer');
            }
          }
        } else if (sub === 22) {
          if (side === 0 && !session.autoPromotePlayer && hands[0].length >= 2) {
            session.pendingHandPick = {
              kind: 'maintenance_return',
              sourceName: c.name,
              label: `「${c.name}」— 請從手牌選擇 2 張卡放回牌庫並抽 1 張卡`,
              makeLabel: (p) => `「${c.name}」— 請從手牌選擇 ${p.remaining} 張卡放回牌庫並抽 1 張卡`,
              eligibleUids: hands[0].map((x) => x.uid),
              remaining: 2,
              optional: false,
              selectedCards: [],
              onComplete: (sess, chosen) => {
                for (const hc of chosen) {
                  if (sess.libs[0].length < 20) sess.libs[0].push(hc);
                }
                shuffleArr(sess.libs[0], sess.rng);
                pushLog(sess, 0, `「${c.name}」將 ${chosen.map((x) => `「${x.name}」`).join('、')} 放回牌庫並重洗`, 'trainer');
                drawOne(sess, 0);
              }
            };
          } else {
            for (let k = 0; k < 2 && hands[side].length > 0; k++) {
              if (libs[side].length < 20) libs[side].push(hands[side].pop());
            }
            shuffleArr(libs[side], session.rng);
            drawOne(session, side);
          }
        } else if (sub === 24) {
          const tf = Math.max(0, c.trnCond - 1);
          const cnt = Math.max(1, c.trnVal || 2);
          const names = [];
          for (let k = 0; k < cnt; k++) {
            const f = searchDeckToHand(session, side, 15, tf, 0);
            if (f) names.push(f.name);
          }
          if (names.length > 0) {
            shuffleArr(libs[side], session.rng);
            pushLog(session, side, side === 0 ? `找到「${names.join('」、「')}」` : `AI 檢索到 ${names.length} 隻基礎[${ENERGY_ZH[tf] || ''}]寶可夢`, 'trainer');
          }
        }
      } else if (c.trnKind === 2) {
        if (sub === 3 && !healBlocked) {
          for (let s = 0; s < 4; s++) if (board[side][s].occ && slotEnergyCount(board[side][s], 2) > 0) healSlotWithFx(session, side, s, 40);
        } else if (sub === 6 && board[side][0].occ) board[side][0].status &= ~ST_SPECIAL_MASK;
        else if (sub === 7 && board[side][0].occ) { if (!healBlocked) healSlotWithFx(session, side, 0, 10); cureOneRandomStatus(board[side][0], session.rng); }
        else if (sub === 8) {
          if (!healBlocked && board[side][0].occ) {
            healSlotWithFx(session, side, 0, 20);
          }
          resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, count: 1, rerollKind: gholdengoKind }, (flips) => {
            if (flips[0] && hands[side].length < 12) {
              hands[side].push(c);
              pushLog(session, side, `「${c.name}」擲出正面，放回手牌！`, 'trainer');
            } else {
              recordDiscardCard(session, c, side);
            }
          });
        } else if (sub === 9 && !healBlocked) {
          const tgt = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((s) => board[side][s].occ && board[side][s].hp < board[side][s].maxHp);
          if (tgt != null && board[side][tgt]?.occ) {
            resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, untilTails: true, maxFlips: 8, rerollKind: gholdengoKind }, (flips) => {
              const h = flips.filter(Boolean).length * 20;
              if (h > 0 && board[side][tgt]?.occ) {
                healSlotWithFx(session, side, tgt, h);
                pushLog(session, side, `「${c.name}」為「${board[side][tgt].card.name}」回復了 ${h} HP`, 'heal');
              }
            });
          }
        } else if (sub === 15) {
          if (side === 0 && !session.autoPromotePlayer) {
            session.pendingChoice = {
              kind: 'eevee_bag_mode',
              sourceName: c.name,
              label: `「${c.name}」— 請選擇 1 種效果`,
              options: [
                { id: 'dmg', label: '本回合伊布進化形招式傷害 +10' },
                { id: 'heal', label: '回復所有伊布進化形 20 HP' }
              ],
              onSelect: (sess, choiceId) => {
                if (choiceId === 'heal') {
                  if (!healingBlocked(sess.board)) {
                    for (let s = 0; s < 4; s++) {
                      if (sess.board[0][s].occ && isEeveeEvo(sess.board[0][s].card)) {
                        healSlotWithFx(sess, 0, s, 20);
                      }
                    }
                    pushLog(sess, 0, `「${c.name}」回復了所有伊布進化形 20 HP`, 'heal');
                  } else {
                    pushLog(sess, 0, `「${c.name}」回復效果被封鎖`, 'effect');
                  }
                } else {
                  sess.eeveeBoost += 10;
                  pushLog(sess, 0, `「${c.name}」本回合伊布進化形招式傷害 +10！`, 'trainer');
                }
              }
            };
          } else {
            const anyDmg = board[side].some((x) => x.occ && isEeveeEvo(x.card) && x.hp < x.maxHp);
            if (anyDmg && !healBlocked) {
              for (let s = 0; s < 4; s++) if (board[side][s].occ && isEeveeEvo(board[side][s].card)) healSlotWithFx(session, side, s, 20);
            } else session.eeveeBoost += 10;
          }
        } else if (sub === 16) {
          const tgt = action.targetSlot != null
            ? action.targetSlot
            : [0, 1, 2, 3].find((s) => board[side][s].occ && board[side][s].hp < board[side][s].maxHp && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2));
          if (tgt != null && board[side][tgt]?.occ && board[side][tgt].hp < board[side][tgt].maxHp) {
            const mv = Math.min(40, board[side][tgt].maxHp - board[side][tgt].hp);
            healSlotWithFx(session, side, tgt, mv);
            if (board[foe][0].occ) { board[foe][0].hp -= mv; handleActiveKo(session, foe, side, false, 0); }
            pushLog(session, side, `「${c.name}」將「${board[side][tgt].card.name}」的 ${mv} 點傷害轉移至對手戰鬥寶可夢！`, 'effect');
          }
        } else {
          let tgt = action.targetSlot;
          if (tgt == null) {
            let bestMiss = -1;
            for (let s = 0; s < 4; s++) {
              if (!board[side][s].occ) continue;
              const sc = board[side][s].card;
              const ok = sub === 2 ? hasType(sc, c.trnCond - 1) : sub === 4 ? sc.stage === 2 : sub === 10 ? board[side][s].energy > 0 : sub === 11 ? (hasType(sc, 4) && slotEnergyCount(board[side][s], 4) >= 2) : (sub >= 12 && sub <= 14 ? matchesTrnHashes(sc, c.trnH1, c.trnH2) : true);
              if (ok) {
                const miss = board[side][s].maxHp - board[side][s].hp;
                if (miss > bestMiss) { bestMiss = miss; tgt = s; }
              }
            }
          }
          if (tgt != null && board[side][tgt]?.occ) {
            if (!healBlocked) {
              const h = Math.min(c.trnVal || 20, board[side][tgt].maxHp);
              healSlotWithFx(session, side, tgt, h);
              if (sub === 10) discardRandomEnergy(session, [side], 1, board[side][tgt]);
              else if (sub === 11) discardSlotTypedE(session, side, board[side][tgt], 4, 2);
              else if (sub === 12) discardSlotAllE(session, side, board[side][tgt]);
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
        } else if (sub === 7) {
          const dropN = Math.max(0, hands[foe].length - 4);
          if (dropN > 0) {
            if (foe === 0 && !session.autoPromotePlayer) {
              session.pendingHandPick = {
                kind: 'prank_letter_discard',
                sourceName: c.name,
                label: `對手使用「${c.name}」— 請選擇 ${dropN} 張手牌丟棄（剩餘至 4 張）`,
                makeLabel: (p) => `對手使用「${c.name}」— 請選擇 ${p.remaining} 張手牌丟棄`,
                eligibleUids: hands[0].map((x) => x.uid),
                remaining: dropN,
                optional: false,
                selectedCards: [],
                onComplete: (sess, chosen) => {
                  for (const dc of chosen) recordDiscardCard(sess, dc, 0);
                  pushLog(sess, 0, `依「${c.name}」丟棄了 ${chosen.length} 張手牌`, 'effect');
                }
              };
            } else {
              while (hands[foe].length > 4) recordDiscardCard(session, hands[foe].pop(), foe);
            }
          }
        } else if (sub === 8) {
          const sups = hands[foe].filter((x) => isSupporter(x));
          if (side === 0) pushLog(session, side, `「${c.name}」查看對手手牌：${hands[foe].map(x => x.name).join('、')}`, 'trainer');
          if (side === 0 && !session.autoPromotePlayer && sups.length >= 1) {
            session.pendingChoice = {
              kind: 'silver_pick_supporter',
              sourceName: c.name,
              label: `「${c.name}」— 請從對手手牌選擇 1 張支援者卡放回對手牌庫`,
              options: sups.map((sc) => ({ id: String(sc.uid), label: sc.name, cardId: sc.cardId })),
              onSelect: (sess, choiceId) => {
                const uidNum = Number(choiceId);
                const idx = sess.hands[1].findIndex((x) => x.uid === uidNum);
                if (idx >= 0) {
                  const [ret] = sess.hands[1].splice(idx, 1);
                  if (sess.libs[1].length < 20) sess.libs[1].push(ret);
                  shuffleArr(sess.libs[1], sess.rng);
                  pushLog(sess, 0, `「${c.name}」將對手的「${ret.name}」洗回對手牌庫`, 'trainer');
                }
              }
            };
          } else {
            const si = hands[foe].findIndex((x) => isSupporter(x));
            if (si >= 0 && libs[foe].length < 20) {
              const [ret] = hands[foe].splice(si, 1);
              libs[foe].push(ret);
              shuffleArr(libs[foe], session.rng);
              pushLog(session, side, `「${c.name}」將「${ret.name}」洗回牌庫`, 'trainer');
            } else if (side === 0) {
              pushLog(session, 0, `「${c.name}」查看對手手牌：沒有支援者卡`, 'trainer');
            }
          }
        } else if (sub === 9) {
          // The played item has already left the hand. Draw once across both hands.
          const own = hands[side].length;
          const total = own + hands[foe].length;
          if (total > 0) {
            const roll = session.rng.nextU32() % total;
            const owner = roll < own ? side : foe;
            const [chosen] = hands[owner].splice(owner === side ? roll : roll - own, 1);
            pushLog(session, side, `「${c.name}」公開了「${chosen.name}」，洗回${owner === 0 ? '我方' : '對手'}牌庫`, 'trainer');
            libs[owner].push(chosen);
            shuffleArr(libs[owner], session.rng);
          }
        } else if (sub === 10) {
          const sides = c.trnVal === 2 ? [foe, side] : [foe];
          for (const pp of sides) {
            for (let s = 0; s < 4; s++) {
              const sl = board[pp][s];
              if (!sl.occ || toolCount(sl) === 0) continue;
              const hb = toolHpBonus(sl.tool, sl.card) + toolHpBonus(sl.tool2, sl.card);
              if (c.trnVal === 2) {
                // 小菊兒: return Tools to owners' hands!
                if (sl.toolCard1 && hands[pp].length < 12) hands[pp].push(sl.toolCard1);
                if (sl.toolCard2 && hands[pp].length < 12) hands[pp].push(sl.toolCard2);
              } else {
                recordDiscardCard(session, sl.toolCard1, pp);
                recordDiscardCard(session, sl.toolCard2, pp);
              }
              sl.tool = 0; sl.tool2 = 0;
              sl.toolName1 = ''; sl.toolName2 = '';
              sl.toolCard1 = null; sl.toolCard2 = null;
              if (hb > 0) changeMaxHp(sl, -hb);
            }
          }
        } else if (sub === 11) {
          const removeOneTarget = (sess, targetId) => {
            if (targetId === 'stadium') {
              const oldName = sess.stadiumName || '競技場';
              removeStadium(sess);
              pushLog(sess, side, `「${c.name}」丟棄了競技場「${oldName}」`, 'trainer');
            } else if (targetId.startsWith('tool:')) {
              const [, ppStr, sStr, idxStr] = targetId.split(':');
              const pp = Number(ppStr), s = Number(sStr), tidx = Number(idxStr);
              const sl = sess.board[pp]?.[s];
              if (sl?.occ) {
                const tv = tidx === 1 ? sl.tool : sl.tool2;
                const tName = tidx === 1 ? (sl.toolName1 || '道具') : (sl.toolName2 || '道具');
                const hb = toolHpBonus(tv, sl.card);
                recordDiscardCard(sess, tidx === 1 ? sl.toolCard1 : sl.toolCard2, pp);
                if (tidx === 1) { sl.tool = 0; sl.toolName1 = ''; sl.toolCard1 = null; } else { sl.tool2 = 0; sl.toolName2 = ''; sl.toolCard2 = null; }
                if (hb > 0) changeMaxHp(sl, -hb);
                pushLog(sess, side, `「${c.name}」丟棄了「${sl.card.name}」身上的「${tName}」`, 'trainer');
              }
            }
          };
          const opts = [];
          for (const pp of [foe, side]) {
            for (let s = 0; s < 4; s++) {
              const sl = board[pp][s];
              if (!sl.occ) continue;
              if (sl.tool) opts.push({ id: `tool:${pp}:${s}:1`, label: `${pp === 0 ? '我方' : '對手'}「${sl.card.name}」· ${sl.toolName1 || '道具'}` });
              if (sl.tool2) opts.push({ id: `tool:${pp}:${s}:2`, label: `${pp === 0 ? '我方' : '對手'}「${sl.card.name}」· ${sl.toolName2 || '道具'}` });
            }
          }
          if (session.stadium !== 0) {
            opts.push({ id: 'stadium', label: `競技場「${session.stadiumName || '競技場'}」`, cardId: session.stadiumCardId || undefined });
          }
          if (side === 0 && !session.autoPromotePlayer && opts.length >= 2) {
            session.pendingChoice = {
              kind: 'field_blower_pick',
              sourceName: c.name,
              label: `「${c.name}」— 請選擇 1 張道具或競技場丟棄`,
              options: opts,
              onSelect: (sess, choiceId) => removeOneTarget(sess, choiceId)
            };
          } else if (opts.length >= 1) {
            removeOneTarget(session, opts[0].id);
          }
        } else if (sub === 12 && board[foe][0].occ && board[foe][0].energy > 0) {
          if (c.trnVal === 99) {
            resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, untilTails: true, maxFlips: 8, rerollKind: gholdengoKind }, (flips) => {
              const h = flips.filter(Boolean).length;
              if (h > 0 && board[foe][0]?.occ) {
                const disc = discardRandomEnergy(session, [foe], h, board[foe][0]);
                syncDynamicHpAuras(session, foe);
                if (disc > 0) pushLog(session, side, `丟棄了對手「${board[foe][0].card.name}」的 ${disc} 顆能量！`, 'effect');
              }
            });
          } else if (c.trnVal === 2) {
            resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, count: 2, rerollKind: gholdengoKind }, (flips) => {
              if (flips.every(Boolean) && board[foe][0]?.occ) {
                const disc = discardRandomEnergy(session, [foe], 1, board[foe][0]);
                syncDynamicHpAuras(session, foe);
                if (disc > 0) pushLog(session, side, `丟棄了對手「${board[foe][0].card.name}」的 ${disc} 顆能量！`, 'effect');
              }
            });
          } else {
            const disc = c.trnVal === 1 && c.abTrnEtype < 8
              ? discardSlotTypedE(session, foe, board[foe][0], c.abTrnEtype, 1)
              : discardRandomEnergy(session, [foe], 1, board[foe][0]);
            syncDynamicHpAuras(session, foe);
            if (disc > 0) pushLog(session, side, `丟棄了對手「${board[foe][0].card.name}」的 ${disc} 顆能量！`, 'effect');
          }
        } else if (sub === 13 && board[foe][0].occ && board[foe][0].energy > 0) {
          discardRandomEnergy(session, [foe], 2, board[foe][0]);
          syncDynamicHpAuras(session, foe);
        } else if (sub === 14) {
          const ts = [0, 1, 2, 3].find((s) => board[foe][s].occ && board[foe][s].card.abOp !== 0 && board[foe][s].energy > 0);
          if (ts != null) { discardRandomEnergy(session, [foe], 1, board[foe][ts]); syncDynamicHpAuras(session, foe); }
        } else if (sub === 15) {
          applyStatus(board, foe, 0, ST_CONFUSE, session.stadium, session.turn, false);
          resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, count: 1, rerollKind: gholdengoKind }, (flips) => {
            if (!flips[0]) applyStatus(board, side, 0, ST_CONFUSE, session.stadium, session.turn, false);
          });
        } else if (sub === 16 && board[foe][0].occ) board[foe][0].retreatTax += 1;
        else if (sub === 17) {
          // 寶可夢之笛: place 1 Basic Pokémon from opponent's discard pile onto opponent's Bench
          const emptyBs = [1, 2, 3].find((s) => !board[foe][s].occ);
          const basicIndices = [];
          for (let di = 0; di < session.discards[foe].length; di++) {
            const dc = session.discards[foe][di];
            if (dc.isPokemon === 1 && dc.stage === 0 && !isFossil(dc)) basicIndices.push(di);
          }
          const placeFromDiscard = (sess, di) => {
            const bs = [1, 2, 3].find((s) => !sess.board[foe][s].occ);
            if (bs == null) return;
            const pc = removeDiscardCardAt(sess, foe, di);
            if (!pc) return;
            const bonusHp = sess.stadium === 3 ? 20 : 0;
            sess.board[foe][bs] = { ...makeEmptySlot(), occ: true, card: pc, hp: pc.hp + bonusHp, maxHp: pc.hp + bonusHp, turnPlaced: sess.turn };
            pushLog(sess, side, `「${c.name}」將對手棄牌區的「${pc.name}」放上對手備戰區！`, 'trainer');
          };
          if (emptyBs != null && basicIndices.length > 0) {
            if (side === 0 && !session.autoPromotePlayer) {
              session.pendingChoice = {
                kind: 'poke_flute_pick',
                sourceName: c.name,
                label: `「${c.name}」— 請從對手棄牌區選擇 1 張基礎寶可夢放上對手備戰區`,
                options: basicIndices.map((di) => ({
                  id: String(di),
                  label: session.discards[foe][di].name,
                  cardId: session.discards[foe][di].cardId
                })),
                onSelect: (sess, choiceId) => placeFromDiscard(sess, Number(choiceId))
              };
            } else {
              basicIndices.sort((a, b) => session.discards[foe][a].hp - session.discards[foe][b].hp);
              placeFromDiscard(session, basicIndices[0]);
            }
          }
        } else if (sub === 18) {
          // 火箭隊的老大: peek opponent hand, place any number of Basic Pokémon onto opponent Bench
          if (side === 0) pushLog(session, side, `「${c.name}」查看對手手牌：${hands[foe].map(x => x.name).join('、')}`, 'trainer');
          const promptNextRocketBasic = (sess) => {
            const bs = [1, 2, 3].find((s) => !sess.board[foe][s].occ);
            const basics = sess.hands[foe].filter((x) => x.isPokemon === 1 && x.stage === 0 && !isFossil(x));
            if (bs == null || !basics.length) return;
            sess.pendingChoice = {
              kind: 'rocket_boss_pick',
              sourceName: c.name,
              label: `「${c.name}」— 選擇對手手牌中的基礎寶可夢放置於對手備戰區`,
              options: [
                ...basics.map((bc) => ({ id: String(bc.uid), label: bc.name, cardId: bc.cardId })),
                { id: 'done', label: '完成放置' }
              ],
              onSelect: (s2, choiceId) => {
                if (choiceId === 'done') return;
                const uidNum = Number(choiceId);
                const idx = s2.hands[foe].findIndex((x) => x.uid === uidNum);
                const emptySlot = [1, 2, 3].find((s) => !s2.board[foe][s].occ);
                if (idx >= 0 && emptySlot != null) {
                  const [pc] = s2.hands[foe].splice(idx, 1);
                  const bonusHp = s2.stadium === 3 ? 20 : 0;
                  s2.board[foe][emptySlot] = { ...makeEmptySlot(), occ: true, card: pc, hp: pc.hp + bonusHp, maxHp: pc.hp + bonusHp, turnPlaced: s2.turn };
                  pushLog(s2, side, `「${c.name}」將對手手牌的「${pc.name}」放上對手備戰區！`, 'trainer');
                }
                promptNextRocketBasic(s2);
              }
            };
          };
          const oppBasics = hands[foe].filter((x) => x.isPokemon === 1 && x.stage === 0 && !isFossil(x));
          if (side === 0 && !session.autoPromotePlayer) {
            if (oppBasics.length > 0 && countBench(board[foe]) < 3) promptNextRocketBasic(session);
            else pushLog(session, 0, `「${c.name}」查看對手手牌：沒有可放置的基礎寶可夢`, 'trainer');
          } else {
            for (const bc of oppBasics) {
              const bs = [1, 2, 3].find((s) => !board[foe][s].occ);
              if (bs == null) break;
              const idx = hands[foe].findIndex((x) => x.uid === bc.uid);
              if (idx >= 0) {
                const [pc] = hands[foe].splice(idx, 1);
                const bonusHp = session.stadium === 3 ? 20 : 0;
                board[foe][bs] = { ...makeEmptySlot(), occ: true, card: pc, hp: pc.hp + bonusHp, maxHp: pc.hp + bonusHp, turnPlaced: session.turn };
              }
            }
          }
        } else if (sub === 19 && board[side][0].occ) {
          const bs = action.targetSlot > 0 ? action.targetSlot : [1, 2, 3].find((s) => board[foe][s].occ && board[foe][s].energy > 0);
          if (bs && board[foe][bs]?.occ && board[foe][bs].energy > 0) {
            const src = board[foe][bs], dst = board[foe][0];
            moveRandomEnergy(session, src, dst, 1);
            syncDynamicHpAuras(session, foe);
            cureImmuneStatuses(session, foe);
            pushLog(session, side, `「${c.name}」將對手「${board[foe][bs].card.name}」的 1 顆能量改附至對手戰鬥寶可夢`, 'trainer');
          }
        } else if (sub === 20) {
          const ts = c.trnVal === 1 ? 0 : (action.targetSlot != null ? action.targetSlot : (action.targets?.[0] ?? 0));
          if (board[side][ts]?.occ) {
            const source = board[side][ts];
            const line = [source.card, ...(source.prevCards || [])];
            if (source.energy > 0) recordDiscardedSlotEnergies(session, side, source);
            recordDiscardCard(session, source.toolCard1, side);
            recordDiscardCard(session, source.toolCard2, side);
            board[side][ts] = makeEmptySlot();
            if (ts === 0) {
              if (side === 0 && !session.autoPromotePlayer && countBench(board[0]) >= 2) {
                session.pendingPromoteSide = 0;
              } else {
                const prom = bestBenchPromote(board[side]);
                if (prom > 0) { board[side][0] = board[side][prom]; board[side][prom] = makeEmptySlot(); board[side][0].status &= ~ST_HAS_ATTACKED; }
              }
            }
            if (c.trnVal === 4) {
              libs[side].push(...line);
              shuffleArr(libs[side], session.rng);
            } else {
              for (const returned of line) {
                if (hands[side].length < HAND_LIMIT) hands[side].push(returned);
                else recordDiscardCard(session, returned, side);
              }
            }
            syncDynamicHpAuras(session, side);
          }
        }
      } else if (c.trnKind === 4) {
        if (sub === 1) session.dmgBoost += c.trnVal;
        else if (sub === 2) session.dmgBoostEx += c.trnVal;
        else if (sub === 3) session.dmgBoostFightEx += c.trnVal;
        else if (sub === 4 || sub === 5) {
          session.namedBoost += c.trnVal;
          session.namedBoostH1 = c.trnH1;
          session.namedBoostH2 = c.trnH2;
          if (sub === 5) session.namedBoostExOnly = true;
          if (sub === 4 && c.trnCond === 1) session.namedBoostBench = true;
        }
        else if (sub === 6) { session.teamShield[side] += c.trnVal; session.teamShieldType[side] = c.trnCond === 253 ? 253 : (c.trnCond > 0 ? c.trnCond - 1 : 255); }
        else if (sub === 7) { session.teamShield[side] += 20; session.teamShieldType[side] = 254; }
        else if (sub === 8 || sub === 9 || sub === 12) {
          for (const target of board[side]) {
            if (!target.occ || !matchesTrnHashes(target.card, c.trnH1, c.trnH2)) continue;
            if (sub === 8) target.shield += 50;
            else if (sub === 9) target.shieldEx += 100;
            else target.status |= ST_SURVIVE_10;
          }
        }
        else if (sub === 10) session.guaranteedHeads = true;
        else if (sub === 11) { session.irisActive = true; session.irisH1 = c.trnH1; }
        else if (sub === 13) session.draydenBonus += 1;
        else if (sub === 14) {
          resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, count: 1, rerollKind: gholdengoKind }, (flips) => {
            if (flips[0]) {
              session.namedBoost += c.trnVal;
              session.namedBoostH1 = c.trnH1;
              session.namedBoostH2 = c.trnH2;
              pushLog(session, side, `「${c.name}」擲出正面，本回合指定寶可夢招式傷害 +${c.trnVal}！`, 'trainer');
            } else {
              pushLog(session, side, `「${c.name}」擲出反面，未獲得傷害加成`, 'trainer');
            }
          });
        }
      } else if (c.trnKind === 5) {
        const tv = c.trnVal;
        const tgtSlot = action.targetSlot != null ? action.targetSlot : (action.targets?.[0] ?? 0);
        const sl = board[side][tgtSlot];
        if (sl?.occ) {
          if (sl.tool === 0) { sl.tool = tv; sl.toolName1 = c.name; sl.toolCard1 = c; } else { sl.tool2 = tv; sl.toolName2 = c.name; sl.toolCard2 = c; }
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
              applyEvolutionToSlot(session, side, pickPair.s, evc, true);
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
              applyEvolutionToSlot(session, side, s, evc, false);
              evolved = true;
              break;
            }
          }
          if (!evolved) pushLog(session, side, '牌庫中沒有可進化的寶可夢', 'trainer');
        } else if (sub === 3) session.retreatDiscount[side] += c.trnVal;
        else if (sub === 4) { const p = action.targetSlot > 0 ? action.targetSlot : bestBenchPromote(board[side]); if (p > 0 && board[side][p]?.occ) swapActiveWithBench(board, side, p); }
        else if (sub === 5) {
          const ts = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((s) => board[side][s].occ && hasType(board[side][s].card, 2));
          resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, untilTails: true, maxFlips: 10, rerollKind: gholdengoKind }, (flips) => {
            const h = flips.filter(Boolean).length;
            if (h > 0 && ts != null && board[side][ts]?.occ) {
              slotAddE(board[side][ts], 2, h);
              syncDynamicHpAuras(session, side);
              cureImmuneStatuses(session, side);
              pushLog(session, side, `小霞擲出 ${h} 次正面，附加 ${h} 顆[水]能量給「${board[side][ts].card.name}」！`, 'energy');
              resolveZoneAttachment(session, side, ts, 2);
            } else pushLog(session, side, '小霞擲出反面，未附著能量', 'energy');
          });
        } else if (sub === 6) {
          const bs = action.targetSlot != null ? action.targetSlot : [1, 2, 3].find((s) => board[side][s].occ && hasType(board[side][s].card, 3));
          resolveCoinBatchWithReroll(session, { actor: side, sourceName: c.name, count: 1, rerollKind: gholdengoKind }, (flips) => {
            if (flips[0] && bs != null && board[side][bs]?.occ) {
              slotAddE(board[side][bs], 3, 1);
              syncDynamicHpAuras(session, side);
              cureImmuneStatuses(session, side);
              pushLog(session, side, `「${c.name}」為「${board[side][bs].card.name}」附著了 1 顆[雷]能量`, 'energy');
              resolveZoneAttachment(session, side, bs, 3);
            }
          });
        } else if (sub === 7) {
          const s = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((k) => board[side][k].occ && board[side][k].card.stage === 2);
          if (s != null && board[side][s]?.occ) {
            slotAddE(board[side][s], 9, 1);
            syncDynamicHpAuras(session, side);
            cureImmuneStatuses(session, side);
            pushLog(session, side, `「${c.name}」為「${board[side][s].card.name}」附著了 1 顆[無色]能量`, 'energy');
            resolveZoneAttachment(session, side, s, 9);
          }
        } else if (sub === 8 && board[side][0].occ && hasType(board[side][0].card, 1)) {
          const drawn = takeDiscardedEnergy(session, side, 1, 1);
          if (drawn.length > 0) {
            slotAddE(board[side][0], 1, 1);
            syncDynamicHpAuras(session, side);
            cureImmuneStatuses(session, side);
            pushLog(session, side, `「${c.name}」從棄牌區為「${board[side][0].card.name}」附著了 1 顆[火]能量`, 'energy');
          }
        } else if (sub === 9) {
          const s = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((k) => board[side][k].occ && isUb(board[side][k].card));
          if (s != null && board[side][s]?.occ) {
            const drawn = takeDiscardedEnergy(session, side, -1, 2);
            for (const et of drawn) slotAddE(board[side][s], et, 1);
            syncDynamicHpAuras(session, side);
            cureImmuneStatuses(session, side);
            if (drawn.length > 0) pushLog(session, side, `「${c.name}」從棄牌區為「${board[side][s].card.name}」附著了 ${drawn.map((t) => `[${ENERGY_ZH[t]}]`).join('')} 能量`, 'energy');
          }
        } else if (sub === 10) {
          const et = c.abTrnEtype < 8 ? c.abTrnEtype : 3;
          const candSlots = c.trnCond === 1 ? [0] : [0, 1, 2, 3];
          const s = (action.targetSlot != null && candSlots.includes(action.targetSlot))
            ? action.targetSlot
            : candSlots.find((k) => board[side][k].occ && matchesTrnHashes(board[side][k].card, c.trnH1, c.trnH2));
          if (s != null && board[side][s]?.occ) {
            const drawn = takeDiscardedEnergy(session, side, et, Math.max(1, c.trnVal || 2));
            if (drawn.length > 0) {
              slotAddE(board[side][s], et, drawn.length);
              syncDynamicHpAuras(session, side);
              cureImmuneStatuses(session, side);
              pushLog(session, side, `「${c.name}」從棄牌區為「${board[side][s].card.name}」附著了 ${drawn.length} 顆[${ENERGY_ZH[et]}]能量`, 'energy');
            }
          }
        } else if (sub === 11) {
          // 奧琳博士: up to 3 distinct energy types from discard attached in any way to own Ancient Pokémon
          const eligible = [0, 1, 2, 3].filter((k) => board[side][k].occ && isAncient(board[side][k].card));
          const drawn = takeDiscardedEnergy(session, side, -2, 3);
          if (eligible.length > 0 && drawn.length > 0) {
            if (side === 0 && !session.autoPromotePlayer && eligible.length >= 2) {
              session.pendingEnergyPick = {
                sourceName: c.name,
                queue: drawn.map((et) => ({ etype: et, count: 1 })),
                options: eligible
              };
            } else {
              const tgt = eligible[0];
              for (const et of drawn) slotAddE(board[side][tgt], et, 1);
              syncDynamicHpAuras(session, side);
              cureImmuneStatuses(session, side);
              pushLog(session, side, `「${c.name}」從棄牌區為「${board[side][tgt].card.name}」附著了 ${drawn.map((t) => `[${ENERGY_ZH[t]}]`).join('')} 能量`, 'energy');
            }
          }
        } else if (sub === 12 || sub === 13) {
          const et = sub === 13 ? 1 : c.abTrnEtype;
          const cnt = sub === 13 ? 2 : c.trnVal;
          if (sub === 12 && (c.trnCond === 1 || c.name.includes('梅麗莎'))) {
            for (let s = 0; s < 4; s++) if (board[side][s].occ && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2)) slotAddE(board[side][s], et, cnt);
          } else {
            const tgt = action.targetSlot != null ? action.targetSlot : [0, 1, 2, 3].find((s) => board[side][s].occ && matchesTrnHashes(board[side][s].card, c.trnH1, c.trnH2));
            if (tgt != null && board[side][tgt]?.occ) {
              slotAddE(board[side][tgt], et, cnt);
              pushLog(session, side, `「${c.name}」為「${board[side][tgt].card.name}」附著了 ${cnt} 顆[${ENERGY_ZH[et] || '無'}]能量`, 'energy');
            }
          }
          syncDynamicHpAuras(session, side);
          cureImmuneStatuses(session, side);
          if (sub === 13) { endTurnNow = true; pushLog(session, side, '使用「卡奇」附能後直接結束回合', 'turn'); }
        } else if (sub === 14) {
          const mvEt = c.trnVal === 2 ? 250 : 255;
          const srcSlot = action.targetSlot != null ? action.targetSlot : [1, 2, 3].find((s) => board[side][s].occ && board[side][s].energy > 0 && (c.trnVal !== 2 || (eTypeMask(board[side][s].ePack) & 0x0e) !== 0));
          if (srcSlot && board[side][srcSlot]?.occ) {
            const allowedTypes = c.trnVal === 2 ? [1, 2, 3] : [0, 1, 2, 3, 4, 5, 6, 7];
            const presentTypes = allowedTypes.filter((t) => slotEnergyCount(board[side][srcSlot], t) > 0);
            if (side === 0 && !session.autoPromotePlayer && presentTypes.length >= 2) {
              const sIdx = srcSlot;
              session.pendingChoice = {
                kind: 'dawn_pick_energy_type',
                sourceName: c.name,
                label: `「${c.name}」— 請選擇要從「${board[0][sIdx].card.name}」移至戰鬥場的能量類型`,
                options: presentTypes.map((t) => ({
                  id: String(t),
                  label: `移動 [${ENERGY_ZH[t]}] 能量`,
                  energyKey: ENERGY_KEYS[t]
                })),
                onSelect: (sess, choiceId) => {
                  const chosenT = Number(choiceId);
                  if (sess.board[0][sIdx]?.occ && sess.board[0][0]?.occ) {
                    const mv = slotMoveTypedE(sess.board[0][sIdx], sess.board[0][0], chosenT, 1);
                    if (mv > 0) pushLog(sess, 0, `「${c.name}」將 [${ENERGY_ZH[chosenT]}] 能量從「${sess.board[0][sIdx].card.name}」改附至「${sess.board[0][0].card.name}」`, 'energy');
                  }
                }
              };
            } else {
              slotMoveTypedE(board[side][srcSlot], board[side][0], mvEt, 1);
            }
          }
        } else if (sub === 15) {
          const mvEt = c.trnVal === 2 ? 255 : c.abTrnEtype;
          if (c.trnVal === 1 && mvEt === 4 && action.targetSlot != null && board[side][action.targetSlot]?.occ) {
            slotMoveTypedE(board[side][action.targetSlot], board[side][0], 4, 99);
          } else {
            for (let s = 1; s < 4; s++) {
              if (!board[side][s].occ || board[side][s].energy === 0) continue;
              if (c.trnVal === 1 && mvEt === 4 && !hasType(board[side][s].card, 4)) continue;
              slotMoveTypedE(board[side][s], board[side][0], mvEt, 99);
              if (c.trnVal === 1 && mvEt === 4) break;
            }
          }
        } else if (sub === 16) { session.barryDisc = 2; session.barryH1 = c.trnH1; session.barryH2 = c.trnH2; }
      } else if (c.trnKind === 7) {
        const newSt = c.trnVal;
        removeStadium(session);
        if (newSt === 3) {
          for (let pp = 0; pp < 2; pp++) for (let ss = 0; ss < 4; ss++) if (board[pp][ss].occ && board[pp][ss].card.stage === 0) { board[pp][ss].maxHp += 20; board[pp][ss].hp += 20; }
        }
        session.stadium = newSt;
        session.stadiumName = c.name;
        session.stadiumCardId = c.cardId;
        session.stadiumCard = c;
        session.stadiumOwner = side;
        session.stadiumUsedThisTurn = false;
      } else if (c.trnKind === 8) {
        if (c.name.includes('窺手鏡')) {
          const names = hands[foe].map((x) => x.name).join('、');
          pushLog(session, side, hands[foe].length ? `查看對手手牌：${names}` : '對手手牌目前為空', 'trainer');
        } else if (c.name.includes('帥哥')) {
          const sups = libs[foe].filter((x) => isSupporter(x)).map((x) => x.name);
          pushLog(session, side, sups.length ? `對手牌庫的支援者：${sups.join('、')}` : '對手牌庫內沒有支援者卡', 'trainer');
        } else if (c.name.includes('松葉')) {
          reorderTop(session, side, foe, board[side].filter(x => x.occ && hasType(x.card, 4)).length, c.name);
        } else if (c.name.includes('登山男')) {
          reorderTop(session, side, side, board[side].filter(x => x.occ && hasType(x.card, 5)).length, c.name);
        } else if (c.name.includes('洛託姆')) {
          const topCard = libs[side][libs[side].length - 1];
          if (topCard && side === 0 && !session.autoPromotePlayer) {
            pushLog(session, 0, `「${c.name}」查看牌庫上方 1 張：「${topCard.name}」`, 'trainer');
            session.pendingChoice = {
              kind: 'rotom_dex_shuffle',
              sourceName: c.name,
              label: `「${c.name}」— 牌庫頂為「${topCard.name}」，是否洗勻牌庫？`,
              options: [
                { id: 'keep', label: `保持原狀（${topCard.name}）`, cardId: topCard.cardId },
                { id: 'shuffle', label: '洗勻牌庫' }
              ],
              onSelect: (sess, choiceId) => {
                if (choiceId === 'shuffle') {
                  shuffleArr(sess.libs[0], sess.rng);
                  pushLog(sess, 0, `「${c.name}」重洗了我方牌庫`, 'trainer');
                }
              }
            };
          } else {
            pushLog(session, side, topCard ? `查看牌庫上方 1 張：${topCard.name}` : '我方牌庫已空', 'trainer');
          }
        } else {
          const top = libs[side].slice(-3).reverse().map((x) => x.name);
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
      syncDynamicHpAuras(session, side);
      cureImmuneStatuses(session, side);
      pushBattleFx(session, { kind: 'energy', side, slot: action.boardSlot, energyType: ENERGY_KEYS[action.etype] || 'colorless' });
      pushLog(session, side, `${side === 0 ? '你' : 'AI '}為「${sl.card.name}」附著了 1 顆[${ENERGY_ZH[action.etype]}]能量`, 'energy');
      if (action.boardSlot === 0 && (sl.status & ST_ATTACH_SLEEP)) applyStatus(board, side, 0, ST_SLEEP, session.stadium, session.turn, false);
      resolveZoneAttachment(session, side, action.boardSlot, action.etype);
      break;
    }
    case 'retreat': {
      if (!board[side][action.benchSlot]?.occ) break;
      session.retreated = true;
      const oldName = board[side][0].card.name;
      const newName = board[side][action.benchSlot].card.name;
      const pay = Math.max(0, effRetreatCost(session, side));
      const hadTrap = (board[foe][0].status & ST_RETREAT_TRAP) !== 0;
      if (pay > 0) {
        const actSl = board[side][0];
        const keepEcost = actSl.card.a1Ecost | actSl.card.a2Ecost;
        if (hasType(actSl.card, 0) && hasSerperior(board, side, session.stadium, session.turn)) {
          let rem = pay;
          const gTwo = Math.min(Math.floor(rem / 2), slotEnergyCount(actSl, 0));
          if (gTwo > 0) {
            const tkG = slotRemTypedE(actSl, 0, gTwo);
            if (tkG > 0) { recordDiscardedEnergy(session, side, 0, tkG); rem -= tkG * 2; }
          }
          if (rem > 0) {
            const cSurp = Math.max(0, actSl.energy - slotTypedTotal(actSl));
            if (cSurp > 0) {
              const tkC = Math.min(rem, cSurp);
              actSl.energy -= tkC; rem -= tkC;
              recordDiscardedEnergy(session, side, 9, tkC);
            }
          }
          for (let t = 1; t < 8 && rem > 0; t++) {
            const have = slotEnergyCount(actSl, t);
            const keep = eCnt(keepEcost, t);
            if (have > keep) {
              const tk = slotRemTypedE(actSl, t, Math.min(have - keep, rem));
              if (tk > 0) { recordDiscardedEnergy(session, side, t, tk); rem -= tk; }
            }
          }
          for (let t = 1; t < 8 && rem > 0; t++) {
            const tk = slotRemTypedE(actSl, t, rem);
            if (tk > 0) { recordDiscardedEnergy(session, side, t, tk); rem -= tk; }
          }
          if (rem > 0) {
            const tkG = slotRemTypedE(actSl, 0, Math.min(slotEnergyCount(actSl, 0), rem));
            if (tkG > 0) recordDiscardedEnergy(session, side, 0, tkG);
          }
        } else {
          discardSlotAnyE(session, side, actSl, pay, keepEcost);
        }
      }
      swapActiveWithBench(board, side, action.benchSlot);
      syncDynamicHpAuras(session, side);
      pushLog(session, side, `${side === 0 ? '你' : 'AI '}花費 ${pay} 顆能量撤退「${oldName}」，換上「${newName}」`, 'retreat');
      pushBattleFx(session, { kind: 'retreat', side, fromSlot: 0, toSlot: action.benchSlot, fromName: oldName, toName: newName });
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
  if (
    session.pendingHandPick
    || session.pendingChoice
    || session.pendingSlotPick
    || session.pendingEnergyPick
    || session.pendingGust
    || session.pendingPromoteSide != null
  ) {
    if (endTurnNow) session.pendingEndTurnCheckup = true;
    resumeAfterInteractivePick(session);
    return { endedTurn: false };
  }
  if (endTurnNow) finishTurnCheckup(session);
  return { endedTurn: endTurnNow };
}

function executeAttackAction(session, cur, foe, action) {
  const { board, stadium, turn } = session;
  const healBlocked = healingBlocked(board);
  const atkSlot = board[cur][0];
  if (!atkSlot?.occ) return;
  const atkC = atkSlot.card;
  const moveC = action.atkCard || atkC;
  const atkIdx = action.atkIdx;
  const pre = action.preAttackData || null;
  const preCoins = pre?.coinMap ? { ...pre.coinMap } : {};
  const manualPlayer = cur === 0 && !session.autoPromotePlayer;
  const atkSrcName = action.name || atkC.name;
  let ac = atkIdx === 0 ? moveC.a1Cost : moveC.a2Cost;
  let aec = atkIdx === 0 ? moveC.a1Ecost : moveC.a2Ecost;
  let aet = atkIdx === 0 ? moveC.a1EffEtype : moveC.a2EffEtype;
  let af = atkIdx === 0 ? moveC.a1Flags : moveC.a2Flags;
  let ad = atkIdx === 0 ? moveC.a1Dmg : moveC.a2Dmg;
  let ao1 = atkIdx === 0 ? moveC.a1Op1 : moveC.a2Op1;
  let av1 = atkIdx === 0 ? moveC.a1Val1 : moveC.a2Val1;
  let ao2 = atkIdx === 0 ? moveC.a1Op2 : moveC.a2Op2;
  let av2 = atkIdx === 0 ? moveC.a1Val2 : moveC.a2Val2;
  let aaux = atkIdx === 0 ? moveC.a1Aux : moveC.a2Aux;

  const needPreCoins = (stepKey, coinOpts) => {
    if (Array.isArray(preCoins[stepKey])) return preCoins[stepKey];
    let resolved = null;
    let isSync = true;
    const sync = resolveCoinBatchWithReroll(session, {
      actor: cur,
      sourceName: atkSrcName,
      rerollKind: canUseVictini(session, cur, atkC) ? 'victini' : null,
      endTurnAfter: true,
      ...coinOpts
    }, (flips) => {
      resolved = flips;
      preCoins[stepKey] = flips;
      if (!isSync) {
        executeAttackAction(session, cur, foe, {
          ...action,
          preAttackData: { ...(pre || {}), coinMap: { ...preCoins } }
        });
      }
    });
    isSync = false;
    return sync ? resolved : null;
  };

  let copyFailed = false;
  if (ao1 === 20 && (av1 & 0xff) === 6) {
    const cMode = (av1 >>> 8) & 0xff;
    let copyCoinOk = true;
    if (cMode === 1) {
      const fl = needPreCoins('copy_coin', { count: 1 });
      if (!fl) return;
      copyCoinOk = Boolean(fl[0]);
    }
    if (!copyCoinOk) copyFailed = true;
    else {
      const candMoves = [];
      const addMovesFrom = (card, checkCost) => {
        if (!card) return;
        for (let mi = 0; mi < 2; mi++) {
          const mCost = mi === 0 ? card.a1Cost : card.a2Cost;
          const mOp1 = mi === 0 ? card.a1Op1 : card.a2Op1;
          const mVal1 = mi === 0 ? card.a1Val1 : card.a2Val1;
          if (mCost === 255 || (mOp1 === 20 && (mVal1 & 0xff) === 6)) continue;
          if (checkCost && !canPayAttack(session, cur, foe, mi, card)) continue;
          const mDmg = mi === 0 ? card.a1Dmg : card.a2Dmg;
          const mName = card.card?.attacks?.[mi]?.name || `招式 ${mi + 1}`;
          candMoves.push({ card, mi, dmg: mDmg, label: `${card.name}・${mName}${mDmg ? `（${mDmg}）` : ''}` });
        }
      };
      if (cMode === 2) {
        // A1-205 Ditto Copy Anything: any opponent Pokémon in play, MUST pay copied move's energy cost
        for (let s = 0; s < 4; s++) if (board[foe][s].occ) addMovesFrom(board[foe][s].card, true);
      } else if (cMode === 3) {
        // B1a-055 Ditto Copy a Friend: own non-ex Bench Pokémon, MUST pay copied move's energy cost
        for (let s = 1; s < 4; s++) if (board[cur][s].occ && !isEx(board[cur][s].card)) addMovesFrom(board[cur][s].card, true);
      } else if (cMode === 4) {
        // B2b-030 Mew Miraculous Memory: random attack from Pokémon in opponent's hand & deck
        for (const hc of [...session.hands[foe], ...session.libs[foe]]) {
          if (hc.isPokemon === 1) addMovesFrom(hc, false);
        }
      } else {
        // Mew ex / Zoroark: opponent Active
        if (board[foe][0].occ) addMovesFrom(board[foe][0].card, false);
      }

      if (!candMoves.length) copyFailed = true;
      else {
        let chosenMove = null;
        if (cMode === 4) {
          chosenMove = candMoves[session.rng.nextU32() % candMoves.length];
        } else if (manualPlayer && candMoves.length >= 2 && pre?.chosenCopyMoveIdx == null) {
          session.pendingEndTurnCheckup = true;
          session.pendingChoice = {
            kind: 'copy_attack_pick',
            sourceName: atkC.name,
            label: `「${atkC.name}」— 請選擇要複製的招式`,
            options: candMoves.map((m, idx) => ({ id: String(idx), label: m.label })),
            onSelect: (sess, choiceId) => {
              executeAttackAction(sess, cur, foe, {
                ...action,
                preAttackData: { ...(pre || {}), coinMap: { ...preCoins }, chosenCopyMoveIdx: Number(choiceId) }
              });
            }
          };
          return;
        } else if (pre?.chosenCopyMoveIdx != null && candMoves[pre.chosenCopyMoveIdx]) {
          chosenMove = candMoves[pre.chosenCopyMoveIdx];
        } else {
          candMoves.sort((a, b) => b.dmg - a.dmg);
          chosenMove = candMoves[0];
        }
        const src = chosenMove.card;
        if (chosenMove.mi === 1) {
          ac = src.a2Cost; aec = src.a2Ecost; aet = src.a2EffEtype; af = src.a2Flags; ad = src.a2Dmg;
          ao1 = src.a2Op1; av1 = src.a2Val1; ao2 = src.a2Op2; av2 = src.a2Val2; aaux = src.a2Aux;
        } else {
          ac = src.a1Cost; aec = src.a1Ecost; aet = src.a1EffEtype; af = src.a1Flags; ad = src.a1Dmg;
          ao1 = src.a1Op1; av1 = src.a1Val1; ao2 = src.a1Op2; av2 = src.a1Val2; aaux = src.a1Aux;
        }
      }
    }
  }

  // Pre-attack human hand discard (AF_DISCARD_HAND_1 / AF_DISCARD_HAND_2)
  if ((af & (AF_DISCARD_HAND_1 | AF_DISCARD_HAND_2)) && !pre?.handDiscardDone) {
    const wantD = (af & AF_DISCARD_HAND_2) ? 2 : 1;
    const actualD = Math.min(wantD, session.hands[cur].length);
    if (manualPlayer && session.hands[0].length > actualD && actualD > 0) {
      session.pendingEndTurnCheckup = true;
      session.pendingHandPick = {
        kind: 'attack_discard_hand',
        sourceName: action.name || atkC.name,
        label: `「${action.name || atkC.name}」— 請選擇 ${actualD} 張手牌丟棄`,
        makeLabel: (p) => `「${action.name || atkC.name}」— 請選擇 ${p.remaining} 張手牌丟棄`,
        eligibleUids: session.hands[0].map((x) => x.uid),
        remaining: actualD,
        optional: false,
        selectedCards: [],
        onComplete: (sess, chosen) => {
          for (const dc of chosen) recordDiscardCard(sess, dc, 0);
          executeAttackAction(sess, cur, foe, {
            ...action,
            preAttackData: { ...(pre || {}), handDiscardDone: true }
          });
        }
      };
      return;
    }
    for (let k = 0; k < actualD; k++) recordDiscardCard(session, session.hands[cur].pop(), cur);
  }

  // Pre-attack optional Tool discard from hand (呆呆王:隨地丟棄 op=6 b0=27)
  if (!copyFailed && ao1 === 6 && (av1 & 0xff) === 27 && manualPlayer && pre?.toolDiscards == null) {
    const toolUids = session.hands[0].filter((x) => isTool(x)).map((x) => x.uid);
    if (toolUids.length > 0) {
      session.pendingEndTurnCheckup = true;
      session.pendingHandPick = {
        kind: 'slowking_discard_tools',
        sourceName: action.name || atkC.name,
        label: `「${action.name || atkC.name}」— 可從手牌選擇最多 2 張寶可夢道具丟棄（每張 50 傷）`,
        makeLabel: (p) => `「${action.name || atkC.name}」— 可再選擇 ${p.remaining} 張寶可夢道具丟棄`,
        eligibleUids: toolUids,
        remaining: Math.min(2, toolUids.length),
        optional: true,
        selectedCards: [],
        onComplete: (sess, chosen) => {
          for (const tc of chosen) recordDiscardCard(sess, tc, 0);
          executeAttackAction(sess, cur, foe, {
            ...action,
            preAttackData: { ...(pre || {}), toolDiscards: chosen.length }
          });
        }
      };
      return;
    }
  }

  // Pre-attack optional own Bench discard (暴鯉龍 op=6 b0=28, 蜂女王ex op=7 b0=36)
  if (!copyFailed && ((ao1 === 6 && (av1 & 0xff) === 28) || (ao1 === 7 && (av1 & 0xff) === 36)) && manualPlayer && pre?.benchDiscards == null) {
    const isGyara = ao1 === 6;
    const eligBench = [1, 2, 3].filter((s) => (
      board[0][s].occ
      && (isGyara ? hasType(board[0][s].card, 2) : (board[0][s].card.stage === 0 && hasType(board[0][s].card, 0)))
    ));
    if (eligBench.length > 0) {
      session.pendingEndTurnCheckup = true;
      session.pendingSlotPick = {
        kind: 'attack_discard_bench',
        sourceName: action.name || atkC.name,
        label: isGyara
          ? `「${action.name || atkC.name}」— 可選擇要丟棄的[水]備戰寶可夢（每隻 +40 傷）`
          : `「${action.name || atkC.name}」— 是否丟棄 1 隻[草]基礎備戰寶可夢（+70 傷）？`,
        side: 0,
        options: eligBench,
        remaining: isGyara ? eligBench.length : 1,
        optional: true,
        selectedSlots: [],
        onComplete: (sess, selectedSlots) => {
          let disc = 0;
          for (const bs of selectedSlots) {
            if (sess.board[0][bs]?.occ) {
              discardPokemonWithoutKo(sess, 0, bs);
              disc++;
            }
          }
          executeAttackAction(sess, cur, foe, {
            ...action,
            preAttackData: { ...(pre || {}), benchDiscards: disc }
          });
        }
      };
      return;
    }
  }

  if (hasSweets(atkC)) { session.sweetsUsedThisTurn = 1; session.sweetsTotal[cur]++; }

  let missFlag = 0;
  if (copyFailed) missFlag = 1;
  else if (atkSlot.status & ST_CONFUSE) {
    // Official PTCGP rule: Confusion flip is a Special Condition check, NOT rerollable by Victini
    let confFlips = preCoins.confuse;
    if (!Array.isArray(confFlips)) {
      confFlips = rollCoinBatch(session, { count: 1, noGuaranteed: true });
      preCoins.confuse = confFlips;
      recordCoinBatch(session, cur, `${atkC.name}・混亂判定`, confFlips);
    }
    if (!confFlips[0]) { missFlag = 1; pushLog(session, cur, `「${atkC.name}」因混亂擲出反面，招式失敗！`, 'attack'); }
  }
  if (missFlag === 0 && (atkSlot.status & (ST_OPP_MISS_FLIP | ST_PERM_MISS_FLIP))) {
    const fl = needPreCoins('opp_miss', { count: 1 });
    if (!fl) return;
    if (!fl[0]) { missFlag = 1; pushLog(session, cur, `「${atkC.name}」因對手干擾效果未命中！`, 'attack'); }
  }
  if (missFlag === 0 && ao1 === 3 && (av1 & 0xff) === 1) {
    const fl = needPreCoins('op3_hit', { count: 1 });
    if (!fl) return;
    if (!fl[0]) missFlag = 1;
  }
  if (missFlag === 0 && ao1 === 14 && ((av1 >>> 8) & 0xff) === 8) {
    const fl = needPreCoins('op14_invuln', { count: 1 });
    if (!fl) return;
    if (!fl[0]) missFlag = 1;
  }
  if (missFlag === 0 && (af & AF_FLIP_2_BOTH_TAILS_FAIL) && ao1 !== 11) {
    const fl = needPreCoins('af_flip2', { count: 2 });
    if (!fl) return;
    if (fl.every((h) => !h)) missFlag = 1;
  }

  // Pre-resolve primary damage coin flips BEFORE applying any board state mutation (so Victini manual reroll never double-executes)
  let preOp3Flips = null, preOp4Flips = null, preOp5Flips = null, preOp11Flips = null, preOp20Flips = null;
  if (missFlag === 0 && board[foe][0].occ) {
    const b0 = av1 & 0xff, b1 = (av1 >>> 8) & 0xff, b2 = (av1 >>> 16) & 0xff;
    if (ao1 === 3 && (b0 === 3 || b0 === 4)) {
      preOp3Flips = needPreCoins('op3_dmg', { count: 1 });
      if (!preOp3Flips) return;
    } else if (ao1 === 4) {
      let flips = b0;
      if (b2 & 8) flips = Math.min(12, aet < 8 ? effTypedEnergy(board, cur, 0, aet, stadium, turn) : effEnergy(board, cur, 0, stadium, turn));
      else if (b2 & 2) flips = 1 + countBench(board[cur]);
      else if (b2 & 4) flips = board[cur].filter((x) => x.occ && (x.card.nameHash === H_TANDEMAUS || x.card.nameHash === H_MAUSHOLD)).length;
      else {
        if ((b2 & 1) && hasTool(atkSlot, 24)) flips = 4;
        if (b2 & 16) flips += board[cur].filter((x) => x.occ && x.card.nameHash === H_RABOOT).length * 3;
      }
      if (flips === 99) {
        preOp4Flips = needPreCoins('op4_coins', { untilTails: true, maxFlips: 12 });
      } else if (flips > 0) {
        preOp4Flips = needPreCoins('op4_coins', { count: Math.min(12, flips), untilTails: false });
      } else {
        preOp4Flips = [];
      }
      if (!preOp4Flips) return;
    } else if (ao1 === 5) {
      if (b0 === 97) preOp5Flips = needPreCoins('op5_coins', { count: 3, untilTails: false });
      else if (b0 === 98) preOp5Flips = needPreCoins('op5_coins', { count: 2, untilTails: false });
      else if (b0 === 99) preOp5Flips = needPreCoins('op5_coins', { untilTails: true, maxFlips: 12 });
      else if (b2 === 2) {
        const n = Math.min(10, aet < 8 ? effTypedEnergy(board, cur, 0, aet, stadium, turn) : effEnergy(board, cur, 0, stadium, turn));
        preOp5Flips = n > 0 ? needPreCoins('op5_coins', { count: n, untilTails: false }) : [];
      } else if (b2 === 3) preOp5Flips = needPreCoins('op5_coins', { count: 3, untilTails: false });
      else preOp5Flips = needPreCoins('op5_coins', { count: Math.max(1, Math.min(8, b0)), untilTails: false });
      if (!preOp5Flips) return;
    } else if (ao1 === 11 && (b0 === 4 || b0 === 5)) {
      preOp11Flips = needPreCoins('op11_coins', { count: b0 === 5 ? 3 : 2, untilTails: false });
      if (!preOp11Flips) return;
    } else if (ao1 === 20 && (b0 === 2 || b0 === 3 || b0 === 5)) {
      const cnt = b0 === 3 ? 2 : (b0 === 2 && b1 >= 2 ? 2 : 1);
      preOp20Flips = needPreCoins('op20_coins', { count: cnt, untilTails: false });
      if (!preOp20Flips) return;
    }
  }

  const curNextMod = atkSlot.nextAtkMod;
  atkSlot.nextAtkMod = 0;

  if (missFlag === 0 && board[foe][0].occ && ao1 === 17 && (av1 & 0xff) === 9) {
    const allOpp = ((av1 >>> 8) & 0xff) !== 0;
    let shuffledBack = false;
    for (let s = 0; s < (allOpp ? 4 : 1); s++) {
      if (board[foe][s].occ && toolCount(board[foe][s]) > 0) {
        const slF = board[foe][s];
        const hb = toolHpBonus(slF.tool, slF.card) + toolHpBonus(slF.tool2, slF.card);
        for (const tc of [slF.toolCard1, slF.toolCard2]) {
          if (!tc) continue;
          if (allOpp && session.libs[foe].length < 20) { session.libs[foe].push(tc); shuffledBack = true; }
          else recordDiscardCard(session, tc, foe);
        }
        slF.tool = 0; slF.tool2 = 0;
        slF.toolName1 = ''; slF.toolName2 = '';
        slF.toolCard1 = null; slF.toolCard2 = null;
        if (hb > 0) changeMaxHp(slF, -hb);
      }
    }
    if (shuffledBack) shuffleArr(session.libs[foe], session.rng);
    syncDynamicHpAuras(session, foe);
  }

  let totalDmg = 0;
  let activeTookDmg = false;
  let lastActiveHitDmg = 0;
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
    const benchBonus = calcBenchDmgBonus(session, cur);
    const atkEnergyKey = ENERGY_KEYS[atkC.typeCode] || 'colorless';
    const atkUid = atkSlot?.card?.uid || '';
    const initialFoeUid = board[foe][0]?.card?.uid || '';
    const curBenchSlots = [1, 2, 3].filter((s) => board[cur][s]?.occ);
    let emittedBenchAttackFx = false;
    let activeHitDmgTotal = 0;
    const hitOpponentBench = (index, amount) => {
      const sl = board[foe][index];
      if (!sl?.occ || index === 0 || amount <= 0) return 0;
      let dealt = amount;
      if (!ignEff) {
        if (benchDmgBlocked(board, foe, index, true, stadium, turn)) return 0;
        const enabled = abActive(board, foe, index, stadium, turn);
        const { abOp, abVal } = sl.card;
        if (enabled && abOp === 10 && isEx(atkC)) return 0;
        dealt = Math.max(0, dealt - damageReduction(session, foe, index, atkC));
        if (dealt && enabled && abOp === 21 && abVal === 1 && !(sl.status & ST_DISGUISE_USED)) {
          sl.status |= ST_DISGUISE_USED;
          return 0;
        }
        if (dealt && enabled && ((abOp === 21 && abVal === 2) || (abOp === 11 && ((abVal >>> 8) & 0xff) === 5))) {
          const flips = rollCoinBatch(session, { count: 1, noGuaranteed: true });
          recordCoinBatch(session, foe, sl.card.name + '・防禦', flips);
          if (flips[0]) dealt = abOp === 21 ? 0 : Math.max(0, dealt - (abVal & 0xff));
        }
      }
      sl.hp -= dealt;
      if (dealt > 0) {
        emittedBenchAttackFx = true;
        pushBattleFx(session, {
          kind: 'attack',
          attackerSide: cur,
          attackerSlot: 0,
          attackerUid: atkUid,
          targetSide: foe,
          targetSlot: index,
          targetUid: sl.card?.uid || '',
          energyType: atkEnergyKey,
          damage: dealt,
          isKo: sl.hp <= 0,
          attackerCardId: atkC.cardId || '',
          attackerName: atkC.name || '',
          benchSlots: curBenchSlots,
          moveName: action.name || ''
        });
      }
      return dealt;
    };

    // Unified Active-hit protection & damage pipeline (used by direct Active, op=8 active snipes, op=17 b0=3 Sandy Shocks, op=19 b0=8 2nd hit)
    const applyProtectedActiveHit = (baseHit, { usePassiveMods = false, addNextMod = 0 } = {}) => {
      if (!board[foe][0].occ || baseHit <= 0) return 0;
      const curExBlk = abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 10 && isEx(atkC);
      const invuln = !ignEff && (board[foe][0].status & (ST_INVULN | ST_PREVENT_DAMAGE)) !== 0;
      const immBasic = !ignEff && (board[foe][0].status & ST_IMMUNE_BASIC) !== 0 && atkC.stage === 0;
      const disguise = !ignEff && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 21 && board[foe][0].card.abVal === 1 && !(board[foe][0].status & ST_DISGUISE_USED);
      let dodge = false;
      if (!ignEff && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 21 && board[foe][0].card.abVal === 2) {
        const fl = rollCoinBatch(session, { count: 1, noGuaranteed: true });
        recordCoinBatch(session, foe, `${board[foe][0].card.name}・閃避`, fl);
        dodge = Boolean(fl[0]);
      }
      if (invuln || (!ignEff && curExBlk) || immBasic || disguise || dodge) {
        if (disguise) board[foe][0].status |= ST_DISGUISE_USED;
        // Only this hit was prevented. Other targets and self-effects still resolve.
        pushLog(session, cur, `「${atkC.name}」的攻擊被對手防護效果完全擋下！`, 'attack');
        return 0;
      }
      let dFinal = baseHit;
      if (usePassiveMods) {
        const { modNet } = calcPassiveDmgMods(session, cur, foe, af, baseHit);
        dFinal = Math.max(0, baseHit + modNet + addNextMod);
      } else if (!ignEff) {
        const red = damageReduction(session, foe, 0, atkC);
        dFinal = Math.max(0, baseHit - red);
      }
      if (!ignEff && abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 11 && ((board[foe][0].card.abVal >>> 8) & 0xff) === 5) {
        const fl = rollCoinBatch(session, { count: 1, noGuaranteed: true });
        recordCoinBatch(session, foe, `${board[foe][0].card.name}・防禦`, fl);
        if (fl[0]) dFinal = Math.max(0, dFinal - (board[foe][0].card.abVal & 0xff));
      }
      if (!ignEff && (board[foe][0].status & ST_IMMUNE_LE40) && dFinal <= 40) dFinal = 0;
      if (dFinal > 0) {
        board[foe][0].hp -= dFinal;
        board[foe][0].status |= ST_DAMAGED_LAST;
        activeTookDmg = true;
        lastActiveHitDmg = dFinal;
        activeHitDmgTotal += dFinal;
      }
      return dFinal;
    };

    if (ao1 === 3) {
      if (b0 === 3) {
        if (preOp3Flips?.[0]) rawD = ad + b1;
        else atkSlot.hp -= b2;
      } else if (b0 === 4) {
        if (preOp3Flips?.[0]) rawD = 70;
        else { directActive = false; if (!healBlocked) board[foe][0].hp = Math.min(board[foe][0].maxHp, board[foe][0].hp + 30); }
      }
    } else if (ao1 === 4) {
      const heads = (preOp4Flips || []).filter(Boolean).length;
      op1Heads = heads;
      if (b2 & 32) {
        const disc = aet < 8 ? discardSlotTypedE(session, cur, atkSlot, aet, heads) : discardRandomEnergy(session, [cur], heads, atkSlot);
        syncDynamicHpAuras(session, cur);
        rawD = ad + disc * b1;
      } else rawD = b1 * heads;
    } else if (ao1 === 5) {
      const heads = (preOp5Flips || []).filter(Boolean).length;
      op1Heads = heads;
      if (b0 === 97) rawD = ad + (heads === 1 ? 20 : heads === 2 ? 50 : heads === 3 ? 120 : 0);
      else if (b0 === 98) rawD = ad + (heads === 2 ? b1 : 0);
      else if (b2 === 3) {
        const bd = b1 * heads;
        if (bd > 0) for (let s = 1; s < 4; s++) if (board[foe][s].occ && !benchDmgBlocked(board, foe, s, true, stadium, turn)) { hitOpponentBench(s, bd + benchBonus); handleBenchKo(session, foe, cur, s, true); }
      } else rawD = ad + b1 * heads;
    } else if (ao1 === 6) {
      const cnt = evalCountOp6(session, b0, b2, aaux, aet, cur, foe);
      if (b0 === 23 || b0 === 29) {
        const shown = session.hands[cur].filter(c => b0 === 23 ? hasPuppy(c) : c.nameHash === H_SWEET_HONEY);
        if (shown.length) pushLog(session, cur, `「${atkSrcName}」展示手牌：${shown.map(c => c.name).join('、')}`, 'effect');
      }
      if (b0 === 30) {
        const top = session.libs[cur].slice(-(b2 & 0xf)).reverse();
        if (top.length) pushLog(session, cur, `「${atkSrcName}」翻開：${top.map(c => c.name).join('、')}`, 'effect');
        shuffleArr(session.libs[cur], session.rng);
      }
      if (b0 === 26) {
        const disc = discardSlotTypedE(session, cur, atkSlot, 1, 99) + discardSlotTypedE(session, cur, atkSlot, 3, 99);
        syncDynamicHpAuras(session, cur);
        rawD = disc * b1;
      } else if (b0 === 27) {
        if (pre?.toolDiscards != null) {
          rawD = pre.toolDiscards * b1;
        } else {
          let disc = 0;
          for (let i = session.hands[cur].length - 1; i >= 0 && disc < 2; i--) {
            if (isTool(session.hands[cur][i])) { recordDiscardCard(session, session.hands[cur].splice(i, 1)[0], cur); disc++; }
          }
          rawD = disc * b1;
        }
      } else if (b0 === 28) {
        if (pre?.benchDiscards != null) {
          rawD = ad + pre.benchDiscards * b1;
        } else {
          let disc = 0;
          for (let s = 1; s < 4; s++) if (board[cur][s].occ && hasType(board[cur][s].card, 2)) {
            discardPokemonWithoutKo(session, cur, s);
            disc++;
          }
          syncDynamicHpAuras(session, cur);
          rawD = ad + disc * b1;
        }
      } else if (b0 === 33) rawD = Math.max(0, ad + cnt);
      else rawD = ad + cnt * b1;
    } else if (ao1 === 7) {
      if (b0 === 36) {
        if (pre?.benchDiscards != null) {
          rawD = ad + (pre.benchDiscards > 0 ? b1 : 0);
        } else {
          const bs = [1, 2, 3].find((s) => board[cur][s].occ && board[cur][s].card.stage === 0 && hasType(board[cur][s].card, 0));
          if (bs) {
            discardPokemonWithoutKo(session, cur, bs);
            syncDynamicHpAuras(session, cur);
            rawD = ad + b1;
          }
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
          if (ts === 0) totalDmg = applyProtectedActiveHit(b1);
          else {
            totalDmg = hitOpponentBench(ts, b1 + benchBonus);
            handleBenchKo(session, foe, cur, ts, true);
          }
          pushLog(session, cur, `狙擊對對手「${board[foe][ts]?.card?.name || '目標'}」造成 ${totalDmg} 點傷害！`, 'attack');
        }
      } else if (b0 === 6) {
        directActive = false;
        const per = b1 + curNextMod;
        for (let s = 0; s < 4; s++) {
          if (!board[foe][s].occ || (s > 0 && benchDmgBlocked(board, foe, s, true, stadium, turn))) continue;
          if (s === 0) totalDmg = applyProtectedActiveHit(per);
          else { hitOpponentBench(s, per + benchBonus); handleBenchKo(session, foe, cur, s, true); }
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
          if (pick > 0 && benchDmgBlocked(board, foe, pick, true, stadium, turn)) continue;
          if (pick === 0) thit += applyProtectedActiveHit(b1);
          else { thit += hitOpponentBench(pick, b1 + benchBonus); handleBenchKo(session, foe, cur, pick, true); }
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
          if (tp === foe && ts > 0 && benchDmgBlocked(board, foe, ts, true, stadium, turn)) continue;
          if (tp === foe && ts === 0) totalDmg += applyProtectedActiveHit(b1);
          else {
            if (tp === foe) totalDmg += hitOpponentBench(ts, b1 + benchBonus);
            else board[tp][ts].hp -= b1;
            if (ts > 0) handleBenchKo(session, tp, 1 - tp, ts, tp === foe);
          }
        }
      } else if (b0 === 11) {
        directActive = false;
        const cand = [0, 1, 2, 3].filter((s) => board[foe][s].occ && (s === 0 || !benchDmgBlocked(board, foe, s, true, stadium, turn)));
        if (manualPlayer && cand.length >= 2) {
          session.pendingSlotPick = {
            kind: 'attack_snipe_energy_scale',
            sourceName: atkSrcName,
            label: `「${atkSrcName}」— 請選擇 1 隻對手寶可夢造成其能量數×${b1}點傷害`,
            side: 1,
            options: cand,
            remaining: 1,
            optional: false,
            selectedSlots: [],
            onEachPick: (sess, ts) => {
              if (!sess.board[1][ts]?.occ) return;
              const sd = effEnergy(sess.board, 1, ts, stadium, turn) * b1;
              if (ts === 0) {
                const defUid = sess.board[1][0]?.card?.uid || '';
                const dealt = applyProtectedActiveHit(sd);
                pushBattleFx(sess, { kind: 'attack', attackerSide: 0, attackerSlot: 0, attackerUid: atkUid, attackerCardId: atkC.cardId || '', attackerName: atkC.name || '', targetSide: 1, targetSlot: 0, targetUid: defUid, energyType: atkEnergyKey, damage: dealt, isKo: Boolean(sess.board[1][0]?.occ && sess.board[1][0].hp <= 0), benchSlots: curBenchSlots, moveName: action.name || '' });
                pushLog(sess, 0, `對對手「${sess.board[1][0].card.name}」造成 ${dealt} 點傷害！`, 'attack');
                handleActiveKo(sess, 1, 0, true, extraPt);
              } else {
                const dealt = hitOpponentBench(ts, sd + benchBonus);
                pushLog(sess, 0, `對對手「${sess.board[1][ts].card.name}」造成 ${dealt} 點傷害！`, 'attack');
                handleBenchKo(sess, 1, 0, ts, true);
              }
            }
          };
        } else {
          let ts = 0;
          for (let s = 1; s < 4; s++) if (board[foe][s].occ && !benchDmgBlocked(board, foe, s, true, stadium, turn) && board[foe][s].energy > board[foe][ts].energy) ts = s;
          const sd = effEnergy(board, foe, ts, stadium, turn) * b1;
          if (ts === 0) totalDmg = applyProtectedActiveHit(sd);
          else { hitOpponentBench(ts, sd + benchBonus); handleBenchKo(session, foe, cur, ts, true); }
        }
      } else if (b0 === 12) {
        directActive = false;
        const cand = [0, 1, 2, 3].filter((s) => board[foe][s].occ);
        // Mismagius targets the Pokémon. Armaldo and Meowscarada ex target the position.
        session.delayedByPosition[foe] = b2 === 1 || b2 === 2;
        if (manualPlayer && (b2 === 1 || b2 === 2) && cand.length >= 2) {
          session.pendingSlotPick = {
            kind: 'attack_delayed_target',
            sourceName: atkSrcName,
            label: `「${atkSrcName}」— 請選擇對手 1 隻寶可夢設定延遲效果`,
            side: 1,
            options: cand,
            remaining: 1,
            optional: false,
            selectedSlots: [],
            onEachPick: (sess, ts) => {
              sess.delayedSlot[1] = ts;
              sess.delayedDmg[1] = b2 === 1 ? 9999 : b1;
              pushLog(sess, 0, `鎖定對手「${sess.board[1][ts]?.card?.name || ''}」下回合結算延遲效果！`, 'attack');
            }
          };
        } else {
          session.delayedSlot[foe] = 0;
          if (b2 === 0 || b2 === 3) board[foe][0].delayedEffect = !blocksAttackEffects(board, foe, 0, stadium, turn);
          session.delayedDmg[foe] = (b2 === 1 || b2 === 3) ? 9999 : b1;
        }
      } else if (b0 === 14) {
        directActive = false;
        const cand = [0, 1, 2, 3].filter((s) => board[foe][s].occ && !(s > 0 && benchDmgBlocked(board, foe, s, true, stadium, turn)));
        if (manualPlayer && cand.length > 2) {
          session.pendingSlotPick = {
            kind: 'attack_snipe_two',
            sourceName: atkSrcName,
            label: `「${atkSrcName}」— 請選擇 2 隻對手寶可夢各造成 ${b1} 點傷害`,
            makeLabel: (p) => `「${atkSrcName}」— 請再選擇 ${p.remaining} 隻對手寶可夢`,
            side: 1,
            options: cand,
            remaining: 2,
            optional: false,
            selectedSlots: [],
            onEachPick: (sess, ts) => {
              if (!sess.board[1][ts]?.occ) return;
              if (ts === 0) {
                const defUid = sess.board[1][0]?.card?.uid || '';
                const dealt = applyProtectedActiveHit(b1);
                pushBattleFx(sess, { kind: 'attack', attackerSide: 0, attackerSlot: 0, attackerUid: atkUid, attackerCardId: atkC.cardId || '', attackerName: atkC.name || '', targetSide: 1, targetSlot: 0, targetUid: defUid, energyType: atkEnergyKey, damage: dealt, isKo: Boolean(sess.board[1][0]?.occ && sess.board[1][0].hp <= 0), benchSlots: curBenchSlots, moveName: action.name || '' });
                pushLog(sess, 0, `對對手「${sess.board[1][0].card.name}」造成 ${dealt} 點傷害！`, 'attack');
                handleActiveKo(sess, 1, 0, true, extraPt);
              } else {
                const dealt = hitOpponentBench(ts, b1 + benchBonus);
                pushLog(sess, 0, `對對手「${sess.board[1][ts].card.name}」造成 ${dealt} 點傷害！`, 'attack');
                handleBenchKo(sess, 1, 0, ts, true);
              }
            }
          };
        } else {
          let hits = 0;
          for (const s of cand) {
            if (hits >= 2) break;
            hits++;
            if (s === 0) totalDmg = applyProtectedActiveHit(b1);
            else { hitOpponentBench(s, b1 + benchBonus); handleBenchKo(session, foe, cur, s, true); }
          }
        }
      }
    } else if (ao1 === 11 && (b0 === 4 || b0 === 5)) {
      const heads = (preOp11Flips || []).filter(Boolean).length;
      op1Heads = heads;
      if (heads === 0 && ((af & AF_FLIP_2_BOTH_TAILS_FAIL) || (af & AF_FLIP_3_ALL_TAILS_FAIL))) {
        directActive = false; missFlag = 1;
      } else if (heads > 0 && board[foe][0].energy > 0 && !blocksAttackEffects(board, foe, 0, stadium, turn)) {
        discardRandomEnergy(session, [foe], heads, board[foe][0]);
        syncDynamicHpAuras(session, foe);
      }
    } else if (ao1 === 17 && b0 === 3 && b1 >= 10) {
      directActive = false;
      const cand = [1, 2, 3].filter((s) => board[foe][s].occ);
      if (manualPlayer && action.targetSlot == null && cand.length >= 2) {
        session.pendingSlotPick = {
          kind: 'attack_gust_hit',
          sourceName: atkSrcName,
          label: `「${atkSrcName}」— 請選擇對手備戰區 1 隻寶可夢拉上場並攻擊`,
          side: 1,
          options: cand,
          remaining: 1,
          optional: false,
          selectedSlots: [],
          onEachPick: (sess, ts) => {
            if (!sess.board[1][ts]?.occ) return;
            swapActiveWithBench(sess.board, 1, ts);
            const defUid = sess.board[1][0]?.card?.uid || '';
            const dealt = applyProtectedActiveHit(b1, { usePassiveMods: true, addNextMod: curNextMod });
            pushBattleFx(sess, { kind: 'attack', attackerSide: 0, attackerSlot: 0, attackerUid: atkUid, attackerCardId: atkC.cardId || '', attackerName: atkC.name || '', targetSide: 1, targetSlot: 0, targetUid: defUid, energyType: atkEnergyKey, damage: dealt, isKo: Boolean(sess.board[1][0]?.occ && sess.board[1][0].hp <= 0), benchSlots: curBenchSlots, moveName: action.name || '' });
            pushLog(sess, 0, `將對手「${sess.board[1][0].card.name}」拉上場並造成 ${dealt} 點傷害！`, 'attack');
            handleActiveKo(sess, 1, 0, true, extraPt);
          }
        };
      } else {
        const pick = action.targetSlot > 0 ? action.targetSlot : bestBenchPromote(board[foe]);
        if (pick > 0) {
          swapActiveWithBench(board, foe, pick);
          totalDmg = applyProtectedActiveHit(b1, { usePassiveMods: true, addNextMod: curNextMod });
        }
      }
    } else if (ao1 === 20) {
      directActive = false;
      if (b0 === 1) { totalDmg = board[foe][0].hp; board[foe][0].hp = 0; }
      else if (b0 === 2) {
        // Guzzlord Breakcore / Scream Tail: DISCARD opponent's Active (not shuffle into deck!)
        const ok = (preOp20Flips || []).length > 0 && (preOp20Flips || []).every(Boolean);
        if (ok && board[foe][0].occ && !blocksAttackEffects(board, foe, 0, stadium, turn)) {
          discardPokemonWithoutKo(session, foe, 0);
          syncDynamicHpAuras(session, foe);
          if (countBench(board[foe]) > 0) {
            if (foe === 0 && !session.autoPromotePlayer) session.pendingPromoteSide = 0;
            else { const prom = bestBenchPromote(board[foe]); if (prom > 0) { board[foe][0] = board[foe][prom]; board[foe][prom] = makeEmptySlot(); } }
          }
        } else missFlag = 1;
      } else if (b0 === 3) {
        if ((preOp20Flips || []).length >= 2 && preOp20Flips.every(Boolean)) { totalDmg = board[foe][0].hp; board[foe][0].hp = 0; } else missFlag = 1;
      } else if (b0 === 4 && !blocksAttackEffects(board, foe, 0, stadium, turn)) {
        const hp = board[foe][0].hp;
        board[foe][0].hp = Math.floor(hp / 20) * 10;
        totalDmg = hp - board[foe][0].hp;
      } else if (b0 === 5) {
        if (preOp20Flips?.[0]) {
          const dealt = Math.max(0, board[foe][0].hp - 10);
          board[foe][0].hp = Math.min(board[foe][0].hp, 10); totalDmg = dealt; activeTookDmg = dealt > 0;
        } else missFlag = 1;
      }
    }

    if (directActive && rawD > 0 && missFlag === 0) {
      totalDmg = applyProtectedActiveHit(rawD, { usePassiveMods: true, addNextMod: curNextMod });
    }

    if (ao1 === 19 && (av1 & 0xff) === 8 && missFlag === 0) {
      const d2Raw = (av1 >>> 8) & 0xff;
      reactToActiveHit();
      if (board[foe][0].occ && board[foe][0].hp <= 0) {
        const k1 = handleActiveKo(session, foe, cur, true, extraPt);
        if (k1.recoil > 0) atkSlot.hp -= k1.recoil;
        if (k1.cursolaKo) atkSlot.hp = 0;
      }
      if (board[foe][0].occ && session.points[cur] < 3 && atkSlot.hp > 0) {
        totalDmg += applyProtectedActiveHit(d2Raw, { usePassiveMods: true });
      } else if (session.pendingPromoteSide === foe && session.points[cur] < 3 && atkSlot.hp > 0) {
        session.afterPromotionHit = () => {
          const defUid = board[foe][0]?.card?.uid || '';
          const hit = applyProtectedActiveHit(d2Raw, { usePassiveMods: true });
          pushBattleFx(session, { kind: 'attack', attackerSide: cur, attackerSlot: 0, attackerUid: atkUid, attackerCardId: atkC.cardId || '', attackerName: atkC.name || '', targetSide: foe, targetSlot: 0, targetUid: defUid, energyType: atkEnergyKey, damage: hit, isKo: Boolean(board[foe][0]?.occ && board[foe][0].hp <= 0), benchSlots: curBenchSlots, moveName: action.name || '' });
          pushLog(session, cur, '「' + action.name + '」第 2 擊造成 ' + hit + ' 點傷害！', 'attack');
          reactToActiveHit();
          settleAttackKnockouts();
        };
      }
    }

    pushLog(session, cur, `${cur === 0 ? '你' : 'AI '}的「${atkC.name}」使用「${action.name}」${totalDmg > 0 ? `，造成 ${totalDmg} 點傷害！` : ''}`, 'attack');
    if (directActive || activeHitDmgTotal > 0 || !emittedBenchAttackFx) {
      pushBattleFx(session, {
        kind: 'attack',
        attackerSide: cur,
        attackerSlot: 0,
        attackerUid: atkUid,
        targetSide: foe,
        targetSlot: 0,
        targetUid: board[foe][0]?.card?.uid || initialFoeUid,
        energyType: atkEnergyKey,
        damage: emittedBenchAttackFx ? activeHitDmgTotal : totalDmg,
        isKo: Boolean(board[foe][0]?.occ && board[foe][0].hp <= 0),
        attackerCardId: atkC.cardId || '',
        attackerName: atkC.name || '',
        benchSlots: curBenchSlots,
        moveName: action.name || ''
      });
    }

    reactToActiveHit();

    function reactToActiveHit() {
      const hitDmg = lastActiveHitDmg;
      lastActiveHitDmg = 0;
      if (!activeTookDmg || !board[foe][0].occ) return;
      activeTookDmg = false;
      if (hasTool(board[foe][0], 5)) { atkSlot.hp -= 20; pushLog(session, foe, '對手凹凸頭盔反彈 20 點傷害！', 'effect'); }
      if (hasTool(board[foe][0], 6)) applyStatus(board, cur, 0, ST_POISON, stadium, turn, false);
      if (hasTool(board[foe][0], 29) && hitDmg >= 120) { atkSlot.hp -= 80; pushLog(session, foe, '對手「巨大炸彈」爆炸，對攻擊寶可夢造成 80 點傷害！', 'effect'); }
      if (hasTool(board[foe][0], 26) && hasType(board[foe][0].card, 6) && session.hands[cur].length > 0) {
        const ri = session.rng.nextU32() % session.hands[cur].length;
        const [returned] = session.hands[cur].splice(ri, 1);
        pushLog(session, foe, `「暗黑吊墜」查看「${returned.name}」並洗回對手牌庫`, 'effect');
        session.libs[cur].push(returned);
        shuffleArr(session.libs[cur], session.rng);
      }
      if (board[foe][0].counter > 0) atkSlot.hp -= board[foe][0].counter;
      if (abActive(board, foe, 0, stadium, turn) && board[foe][0].card.abOp === 13) {
        const amt = board[foe][0].card.abVal & 0xff, mode = (board[foe][0].card.abVal >>> 8) & 0xff;
        const rCard = board[foe][0].card;
        if (mode === 0) {
          atkSlot.hp -= amt;
          pushBattleFx(session, {
            kind: 'ability',
            side: foe,
            slot: 0,
            uid: rCard?.uid || '',
            cardId: rCard?.cardId || '',
            monName: rCard?.name || '',
            name: getAbilityName(rCard),
            energyType: getCardEnergyKey(rCard),
            abilityMode: 'damage',
            targetSide: cur,
            targetSlot: 0,
            targetUid: atkSlot.card?.uid || '',
            damage: amt,
            isKo: atkSlot.hp <= 0
          });
        } else if (mode === 1) {
          applyStatus(board, cur, 0, ST_POISON, stadium, turn, false);
          pushBattleFx(session, {
            kind: 'ability',
            side: foe,
            slot: 0,
            uid: rCard?.uid || '',
            cardId: rCard?.cardId || '',
            monName: rCard?.name || '',
            name: getAbilityName(rCard),
            energyType: getCardEnergyKey(rCard),
            abilityMode: 'triggered',
            targetSide: cur,
            targetSlot: 0,
            targetUid: atkSlot.card?.uid || '',
            appliedStatus: 'poison'
          });
        }
        else if (mode === 2) {
          const bOpts = [1, 2, 3].filter((s) => board[foe][s].occ);
          if (foe === 0 && !session.autoPromotePlayer && bOpts.length >= 2) {
            session.pendingEnergyPick = {
              sourceName: board[foe][0].card.name,
              queue: [{ etype: 2, count: 1 }],
              options: bOpts
            };
          } else if (bOpts.length > 0) {
            const bs = bOpts.includes(bestBenchPromote(board[foe])) ? bestBenchPromote(board[foe]) : bOpts[0];
            slotAddE(board[foe][bs], 2, 1);
            syncDynamicHpAuras(session, foe);
            cureImmuneStatuses(session, foe);
          }
        }
      }
    }

    const resolvePostCoins = (coinOpts, onResolved) => {
      let postSync = true;
      resolveCoinBatchWithReroll(session, {
        actor: cur,
        sourceName: atkSrcName,
        rerollKind: canUseVictini(session, cur, atkC) ? 'victini' : null,
        endTurnAfter: true,
        ...coinOpts
      }, (flips) => {
        onResolved(flips);
        syncDynamicHpAuras(session, cur);
        syncDynamicHpAuras(session, foe);
        cureImmuneStatuses(session, cur);
        cureImmuneStatuses(session, foe);
        if (!postSync) {
          if (board[foe][0].occ && board[foe][0].hp <= 0) {
            const koRes = handleActiveKo(session, foe, cur, true, extraPt);
            if (koRes.recoil > 0 && board[cur][0].occ) board[cur][0].hp -= koRes.recoil;
            if (koRes.cursolaKo && board[cur][0].occ) board[cur][0].hp = 0;
          }
          if (board[cur][0].occ && board[cur][0].hp <= 0) {
            handleActiveKo(session, cur, foe, false, 0);
          }
        }
      });
      postSync = false;
    };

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
        const mask0 = p0 & 0xff;
        if (p1 === 1) {
          if (board[foe][0].occ && board[foe][0].hp > 0) {
            resolvePostCoins({ count: 1 }, (fl) => {
              if (fl[0] && board[foe][0].occ) applyStatus(board, foe, 0, mask0, stadium, turn, true);
            });
          }
        } else if (p1 === 2) {
          if (board[foe][0].occ && board[foe][0].hp > 0) {
            const allSt = [ST_SLEEP, ST_BURN, ST_CONFUSE, ST_PARALYZE, ST_POISON];
            const avail = allSt.filter((st) => !(board[foe][0].status & st));
            const pool = avail.length ? avail : allSt;
            applyStatus(board, foe, 0, pool[session.rng.nextU32() % pool.length], stadium, turn, true);
          }
        } else if (p1 === 3) {
          resolvePostCoins({ count: 1 }, (fl) => {
            if (fl[0]) { if (board[foe][0].occ) applyStatus(board, foe, 0, ST_CONFUSE, stadium, turn, true); }
            else if (board[cur][0].occ) applyStatus(board, cur, 0, ST_CONFUSE, stadium, turn, false);
          });
        } else if (p1 === 4) {
          if (board[foe][0].occ && board[foe][0].hp > 0) {
            resolvePostCoins({ count: 1 }, (fl) => {
              if (board[foe][0].occ) applyStatus(board, foe, 0, fl[0] ? ST_PARALYZE : ST_CONFUSE, stadium, turn, true);
            });
          }
        } else if (p1 === 5) {
          if (board[foe][0].occ && board[foe][0].hp > 0) {
            if (manualPlayer) {
              session.pendingChoice = {
                kind: 'dustox_status',
                sourceName: atkSrcName,
                label: `「${atkSrcName}」— 請選擇要賦予對手的特殊狀態`,
                options: [
                  { id: 'poison', label: '中毒' },
                  { id: 'confuse', label: '混亂' }
                ],
                onSelect: (sess, cid) => {
                  if (sess.board[1][0].occ) {
                    applyStatus(sess.board, 1, 0, cid === 'poison' ? ST_POISON : ST_CONFUSE, sess.stadium, sess.turn, true);
                  }
                }
              };
            } else {
              const pickSt = !(board[foe][0].status & ST_POISON) ? ST_POISON : ST_CONFUSE;
              applyStatus(board, foe, 0, pickSt, stadium, turn, true);
            }
          }
        } else if (p1 === 6) {
          if (op1Heads >= 2 && board[foe][0].occ) applyStatus(board, foe, 0, mask0, stadium, turn, true);
        } else if (p1 === 7) {
          if (op1Heads >= 1 && board[foe][0].occ) applyStatus(board, foe, 0, mask0, stadium, turn, true);
        } else if (p1 === 8) {
          if (board[foe][0].occ && !blocksAttackEffects(board, foe, 0, stadium, turn)) board[foe][0].status |= ST_ATTACH_SLEEP;
        } else if (p1 === 9) {
          if (board[foe][0].occ && (atkSlot.status & ST_SWITCHED_IN)) applyStatus(board, foe, 0, mask0, stadium, turn, true);
        } else if (board[foe][0].occ) {
          applyStatus(board, foe, 0, mask0, stadium, turn, true);
        }
      } else if (op === 2) {
        if (p0 === 1) applyStatus(board, cur, 0, ST_SLEEP, stadium, turn, false);
        else if (p0 === 2) applyStatus(board, cur, 0, ST_CONFUSE, stadium, turn, false);
        else if (p0 === 3) { applyStatus(board, cur, 0, ST_CONFUSE, stadium, turn, false); applyStatus(board, foe, 0, ST_CONFUSE, stadium, turn, true); }
        else if (p0 === 4) { applyStatus(board, cur, 0, ST_SLEEP, stadium, turn, false); applyStatus(board, foe, 0, ST_SLEEP, stadium, turn, true); }
        else if (p0 === 5) board[cur][0].status &= ~ST_SPECIAL_MASK;
      } else if (op === 8) {
        const hitBench = p1 + benchBonus;
        if (p0 === 0) {
          const doOp8P0 = () => {
            const cand = [1, 2, 3].filter((k) => board[foe][k].occ && !benchDmgBlocked(board, foe, k, true, stadium, turn));
            if (manualPlayer && cand.length >= 2) {
              session.pendingSlotPick = {
                kind: 'attack_post_snipe',
                sourceName: atkSrcName,
                label: `「${atkSrcName}」— 請選擇對手 1 隻備戰寶可夢造成 ${hitBench} 點傷害`,
                side: 1,
                options: cand,
                remaining: 1,
                optional: false,
                selectedSlots: [],
                onEachPick: (sess, ts) => {
                  if (sess.board[1][ts]?.occ) {
                    const dealt = hitOpponentBench(ts, hitBench);
                    pushLog(sess, 0, `對對手備戰區「${sess.board[1][ts].card.name}」造成 ${dealt} 點傷害！`, 'attack');
                    handleBenchKo(sess, 1, 0, ts, true);
                  }
                }
              };
            } else if (cand.length > 0) {
              const s = cand[0];
              hitOpponentBench(s, hitBench); handleBenchKo(session, foe, cur, s, true);
            }
          };
          if (p2 > 0) resolvePostCoins({ count: 1 }, (fl) => { if (fl[0]) doOp8P0(); });
          else doOp8P0();
        } else if (p0 === 1 && (p2 !== 1 || board[cur].some((x, s) => s > 0 && x.occ && x.card.nameHash === aaux))) {
          for (let s = 1; s < 4; s++) if (board[foe][s].occ && !benchDmgBlocked(board, foe, s, true, stadium, turn)) { hitOpponentBench(s, hitBench); handleBenchKo(session, foe, cur, s, true); }
        } else if (p0 === 5) {
          const cand = [1, 2, 3].filter((s) => board[foe][s].occ && !benchDmgBlocked(board, foe, s, true, stadium, turn) && (p2 === 2 ? board[foe][s].energy > 0 : board[foe][s].hp < board[foe][s].maxHp));
          if (p2 === 1 && manualPlayer && cand.length >= 2) {
            session.pendingSlotPick = {
              kind: 'attack_post_snipe_cond',
              sourceName: atkSrcName,
              label: `「${atkSrcName}」— 請選擇對手 1 隻符合條件的備戰寶可夢造成 ${hitBench} 點傷害`,
              side: 1,
              options: cand,
              remaining: 1,
              optional: false,
              selectedSlots: [],
              onEachPick: (sess, ts) => {
                if (sess.board[1][ts]?.occ) {
                  hitOpponentBench(ts, hitBench);
                  handleBenchKo(sess, 1, 0, ts, true);
                }
              }
            };
          } else {
            for (const s of cand) {
              hitOpponentBench(s, hitBench); handleBenchKo(session, foe, cur, s, true); if (p2 === 1) break;
            }
          }
        } else if (p0 === 7 || p0 === 13) {
          const ok = effEnergy(board, cur, 0, stadium, turn) >= ac + p2 && (aet >= 8 || effTypedEnergy(board, cur, 0, aet, stadium, turn) >= eCnt(aec, aet) + p2);
          if (ok) {
            const maxT = p0 === 7 ? 2 : 1;
            const cand = [1, 2, 3].filter((s) => board[foe][s].occ && !benchDmgBlocked(board, foe, s, true, stadium, turn));
            if (manualPlayer && cand.length > maxT) {
              session.pendingSlotPick = {
                kind: 'attack_post_snipe_multi',
                sourceName: atkSrcName,
                label: `「${atkSrcName}」— 請選擇對手 ${maxT} 隻備戰寶可夢造成 ${hitBench} 點傷害`,
                makeLabel: (p) => `「${atkSrcName}」— 請再選擇對手 ${p.remaining} 隻備戰寶可夢`,
                side: 1,
                options: cand,
                remaining: maxT,
                optional: false,
                selectedSlots: [],
                onEachPick: (sess, ts) => {
                  if (sess.board[1][ts]?.occ) {
                    hitOpponentBench(ts, hitBench);
                    handleBenchKo(sess, 1, 0, ts, true);
                  }
                }
              };
            } else {
              let cnt = 0;
              for (const s of cand) {
                if (cnt >= maxT) break;
                hitOpponentBench(s, hitBench); cnt++; handleBenchKo(session, foe, cur, s, true);
              }
            }
          }
        } else if (p0 === 9) {
          for (let k = 0; k < Math.max(1, p2); k++) {
            const bIdx = [1, 2, 3].filter((s) => board[foe][s].occ && board[foe][s].hp > 0);
            if (!bIdx.length) break;
            const pk = bIdx[session.rng.nextU32() % bIdx.length];
            if (!benchDmgBlocked(board, foe, pk, true, stadium, turn)) { hitOpponentBench(pk, hitBench); handleBenchKo(session, foe, cur, pk, true); }
          }
        }
      } else if (op === 9) {
        const onlyKo = (af & AF_ONLY_IF_KO_RECOIL) !== 0;
        const willKo = board[foe][0].occ && board[foe][0].hp <= 0;
        if (!onlyKo || willKo) {
          if (p1 === 0) atkSlot.hp -= p0;
          else if (p1 === 1 || p1 === 5) {
            const scanSlots = p1 === 5 ? [0, 1, 2, 3] : [1, 2, 3];
            const cand = scanSlots.filter((k) => board[cur][k].occ);
            if (manualPlayer && cand.length >= 2) {
              session.pendingSlotPick = {
                kind: 'attack_self_bench_recoil',
                sourceName: atkSrcName,
                label: p1 === 5
                  ? `「${atkSrcName}」— 請選擇自己 1 隻寶可夢承受 ${p0} 點傷害`
                  : `「${atkSrcName}」— 請選擇自己 1 隻備戰寶可夢承受 ${p0} 點反作用力傷害`,
                side: 0,
                options: cand,
                remaining: 1,
                optional: false,
                selectedSlots: [],
                onEachPick: (sess, ts) => {
                  if (sess.board[0][ts]?.occ) {
                    sess.board[0][ts].hp -= p0;
                    if (ts === 0) { if (sess.board[0][0].hp <= 0) handleActiveKo(sess, 0, 1, false, 0); }
                    else handleBenchKo(sess, 0, 1, ts, false);
                  }
                }
              };
            } else if (cand.length > 0) {
              const s = cand[0];
              board[cur][s].hp -= p0;
              if (s > 0) handleBenchKo(session, cur, foe, s, false);
            }
          } else if (p1 === 2) { for (let s = 1; s < 4; s++) if (board[cur][s].occ) { board[cur][s].hp -= p0; handleBenchKo(session, cur, foe, s, false); } }
          else if (p1 === 3) resolvePostCoins({ count: 1 }, (fl) => { if (!fl[0] && board[cur][0].occ) board[cur][0].hp -= p0; });
          else if (p1 === 4) {
            atkSlot.hp -= 100;
            for (let pp = 0; pp < 2; pp++) for (let s = 1; s < 4; s++) if (board[pp][s].occ && !(pp === foe && benchDmgBlocked(board, foe, s, true, stadium, turn))) { if (pp === foe) hitOpponentBench(s, 50 + benchBonus); else board[pp][s].hp -= 50; handleBenchKo(session, pp, 1 - pp, s, pp === foe); }
          }
        }
      } else if (op === 10) {
        if (p1 === 0) {
          if (aet === 250) { discardSlotTypedE(session, cur, atkSlot, 1, 1); discardSlotTypedE(session, cur, atkSlot, 2, 1); discardSlotTypedE(session, cur, atkSlot, 3, 1); }
          else if (aet === 251) { discardSlotTypedE(session, cur, atkSlot, 2, 1); discardSlotTypedE(session, cur, atkSlot, 3, 1); }
          else if (aet < 8) discardSlotTypedE(session, cur, atkSlot, aet, p0 >= 99 ? 99 : p0);
          else if (p0 >= 99) discardSlotAllE(session, cur, atkSlot);
          else discardRandomEnergy(session, [cur], p0, atkSlot);
          syncDynamicHpAuras(session, cur);
        } else if (p1 === 1) {
          resolvePostCoins({ count: 1 }, (fl) => { if (!fl[0] && board[cur][0].occ) discardRandomEnergy(session, [cur], p0, board[cur][0]); });
        } else if (p1 === 2 || p1 === 3) {
          discardRandomEnergy(session, [0, 1], p1 === 3 ? 2 : 1);
          syncDynamicHpAuras(session, cur);
          syncDynamicHpAuras(session, foe);
        } else if (p1 === 4) {
          discardRandomEnergy(session, [cur], Math.max(1, p0 || 2));
          syncDynamicHpAuras(session, cur);
        } else if (p1 === 5) {
          if (atkSlot.energy > 0) discardRandomEnergy(session, [cur], 1, atkSlot);
          if (board[foe][0].occ && board[foe][0].energy > 0) discardRandomEnergy(session, [foe], 1, board[foe][0]);
          syncDynamicHpAuras(session, cur);
          syncDynamicHpAuras(session, foe);
        }
      } else if (op === 11 && p0 !== 4 && p0 !== 5 && board[foe][0].occ && board[foe][0].hp > 0 && board[foe][0].energy > 0 && !blocksAttackEffects(board, foe, 0, stadium, turn)) {
        if (p0 === 1) { if (aet < 8) discardSlotTypedE(session, foe, board[foe][0], aet, 1); else discardRandomEnergy(session, [foe], 1, board[foe][0]); syncDynamicHpAuras(session, foe); }
        else if (p0 === 2) resolvePostCoins({ count: 1 }, (fl) => { if (fl[0] && board[foe][0].occ && board[foe][0].energy > 0) discardRandomEnergy(session, [foe], 1, board[foe][0]); });
        else if (p0 === 3) resolvePostCoins({ untilTails: true, maxFlips: 10 }, (fl) => { const h = fl.filter(Boolean).length; if (h > 0 && board[foe][0].occ && board[foe][0].energy > 0) discardRandomEnergy(session, [foe], h, board[foe][0]); });
        else if (p0 === 6) { discardRandomEnergy(session, [foe], 2, board[foe][0]); syncDynamicHpAuras(session, foe); }
      } else if (op === 12 && !healBlocked) {
        const amtRaw = val & 0xfff, mode = (val >>> 12) & 0xf, p2Heal = (val >>> 16) & 0xff;
        const h = amtRaw === 999 ? totalDmg : amtRaw;
        if (h > 0) {
          if (mode === 0 || (mode === 6 && board[foe][0].occ && (board[foe][0].status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)))) {
            healSlotWithFx(session, cur, 0, h);
          } else if (mode === 5) {
            resolvePostCoins({ count: 1 }, (fl) => { if (fl[0] && board[cur][0].occ) healSlotWithFx(session, cur, 0, h); });
          } else if (mode === 1 || mode === 2) {
            const scanSlots = mode === 1 ? [0, 1, 2, 3] : [1, 2, 3];
            const cand = scanSlots.filter((k) => board[cur][k].occ && board[cur][k].hp < board[cur][k].maxHp);
            if (manualPlayer && cand.length >= 2) {
              session.pendingSlotPick = {
                kind: mode === 1 ? 'attack_heal_any' : 'attack_heal_bench',
                sourceName: atkSrcName,
                label: mode === 1
                  ? `「${atkSrcName}」— 請選擇 1 隻己方寶可夢回復 ${h} HP`
                  : `「${atkSrcName}」— 請選擇 1 隻備戰寶可夢回復 ${h} HP`,
                side: 0,
                options: cand,
                remaining: 1,
                optional: false,
                selectedSlots: [],
                onEachPick: (sess, ts) => {
                  if (sess.board[0][ts]?.occ) {
                    healSlotWithFx(sess, 0, ts, h);
                    pushLog(sess, 0, `為「${sess.board[0][ts].card.name}」回復 ${h} HP`, 'heal');
                  }
                }
              };
            } else if (cand.length > 0) {
              healSlotWithFx(session, cur, cand[0], h);
            }
          } else if (mode === 3) {
            for (let s = 0; s < 4; s++) {
              if (board[cur][s].occ && (p2Heal !== 1 || aet >= 8 || hasType(board[cur][s].card, aet))) {
                healSlotWithFx(session, cur, s, h);
              }
            }
          } else if (mode === 4) {
            for (let s = 1; s < 4; s++) {
              if (board[cur][s].occ && (p2Heal !== 2 || board[cur][s].card.stage === 0)) {
                healSlotWithFx(session, cur, s, h);
              }
            }
          }
        }
      } else if (op === 13) {
        const cnt = p0;
        const atkEff = moveC.card?.attacks?.[atkIdx]?.effect || '';
        const manualBenchPick = cur === 0 && !session.autoPromotePlayer;
        const pickBestEligible = (opts) => {
          if (!opts.length) return -1;
          const pref = bestBenchPromote(board[cur]);
          return opts.includes(pref) ? pref : opts[0];
        };
        if (p1 === 0) {
          if (aet === 251) { slotAddE(atkSlot, 2, 1); slotAddE(atkSlot, 3, 1); }
          else slotAddE(atkSlot, aet === 255 ? pickNeededEtype(atkSlot, session.deckEmask[cur]) : aet, cnt);
          syncDynamicHpAuras(session, cur);
          cureImmuneStatuses(session, cur);
        } else if (p1 === 1 || p1 === 6) {
          const doOp13BenchAttach = () => {
            const needLakeTrio = p2 === 3 || atkEff.includes('艾姆利多') || atkEff.includes('亞克諾姆');
            const needBasic = p2 === 2 || atkEff.includes('基礎寶可夢');
            const needTyped = p2 === 1 || (p2 === 0 && aet < 8 && (
              atkEff.includes('備戰區的[')
              || atkEff.includes('備戰區的1隻[')
              || atkEff.includes('備戰區的水寶可夢')
              || atkEff.includes('備戰區的超寶可夢')
            ));
            const scanSlots = needLakeTrio ? [0, 1, 2, 3] : [1, 2, 3];
            const eligible = scanSlots.filter((s) => (
              board[cur][s].occ
              && (!needLakeTrio || board[cur][s].card.nameHash === H_MESPRIT || board[cur][s].card.nameHash === H_AZELF || board[cur][s].card.name.includes('艾姆利多') || board[cur][s].card.name.includes('亞克諾姆'))
              && (!needBasic || board[cur][s].card.stage === 0)
              && (!needTyped || aet >= 8 || hasType(board[cur][s].card, aet))
            ));
            if (eligible.length > 0) {
              const isRandom8 = aet === 252 || (aet === 255 && atkEff.includes('隨機抽出1個'));
              const etVal = isRandom8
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
                syncDynamicHpAuras(session, cur);
                cureImmuneStatuses(session, cur);
                pushLog(session, cur, `${cur === 0 ? '你' : 'AI '}透過「${atkC.name}」為「${board[cur][tgt].card.name}」附著了 ${addCnt} 顆[${ENERGY_ZH[etVal] || '無'}]能量`, 'energy');
              }
            }
          };
          if (p1 === 6) resolvePostCoins({ count: 1 }, (fl) => { if (fl[0]) doOp13BenchAttach(); });
          else doOp13BenchAttach();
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
            syncDynamicHpAuras(session, cur);
            cureImmuneStatuses(session, cur);
          }
        } else if (p1 === 3 || p1 === 4) {
          resolvePostCoins({ count: 3, untilTails: false }, (fl) => {
            const h = fl.filter(Boolean).length;
            if (h <= 0) return;
            if (p1 === 4) {
              if (board[cur][0].occ) {
                const etVal = aet === 255 ? pickNeededEtype(board[cur][0], session.deckEmask[cur]) : aet;
                slotAddE(board[cur][0], etVal, h);
              }
            } else {
              const needTyped = p2 === 1;
              const eligible = [1, 2, 3].filter((s) => board[cur][s].occ && (!needTyped || aet >= 8 || hasType(board[cur][s].card, aet)));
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
          });
        } else if (p1 === 5) {
          resolvePostCoins({ count: 1 }, (fl) => {
            if (fl[0] && board[cur][0].occ) {
              slotAddE(board[cur][0], aet === 255 ? pickNeededEtype(board[cur][0], session.deckEmask[cur]) : aet, cnt);
            }
          });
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
              syncDynamicHpAuras(session, cur);
              cureImmuneStatuses(session, cur);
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
              syncDynamicHpAuras(session, cur);
              cureImmuneStatuses(session, cur);
              pushLog(session, cur, `${cur === 0 ? '你' : 'AI '}透過「${atkC.name}」為「${board[cur][tgt].card.name}」附著了 ${Math.max(1, cnt)} 顆[${ENERGY_ZH[etVal] || '無'}]能量`, 'energy');
            }
          }
        } else if (p1 === 8) {
          const eligible = [1, 2, 3].filter((s) => board[cur][s].occ);
          if (eligible.length > 0 && atkSlot.energy > 0) {
            const text = moveC.card?.attacks?.[atkIdx]?.effect || '';
            const split = text.includes('任意方式');
            const random = text.includes('隨機');
            if (manualBenchPick && eligible.length >= 2 && atkSlot.hp > 0) {
              if (split) {
                const eList = decodeSlotEnergyList(atkSlot);
                const queue = eList
                  .map((k) => ENERGY_KEYS.indexOf(k))
                  .filter((et) => et >= 0 && (aet >= 8 || et === aet))
                  .map((et) => ({ etype: et, count: 1, fromSlot: 0, moveEtype: et < 8 ? et : 255 }));
                if (queue.length > 0) {
                  session.pendingEnergyPick = {
                    sourceName: atkC.name,
                    queue,
                    options: eligible
                  };
                }
              } else {
                const dispEt = aet < 8 ? aet : 9;
                session.pendingEnergyPick = {
                  sourceName: atkC.name,
                  queue: [{ etype: dispEt, count: Math.min(cnt, aet < 8 ? slotEnergyCount(atkSlot, aet) : atkSlot.energy), fromSlot: 0, moveEtype: aet, random }],
                  options: eligible
                };
              }
            } else {
              const tgt = pickBestEligible(eligible);
              if (tgt > 0) {
                if (random) moveRandomEnergy(session, atkSlot, board[cur][tgt], cnt);
                else slotMoveTypedE(atkSlot, board[cur][tgt], aet, cnt);
                syncDynamicHpAuras(session, cur);
                cureImmuneStatuses(session, cur);
              }
            }
          }
        } else if (p1 === 9) {
          const withE = [0, 1, 2, 3].filter((s) => board[cur][s].occ && board[cur][s].energy > 0);
          const allOcc = [0, 1, 2, 3].filter((s) => board[cur][s].occ);
          if (withE.length > 0 && allOcc.length >= 2) {
            if (manualBenchPick) {
              const promptMixSource = (sess) => {
                const srcs = [0, 1, 2, 3].filter((s) => sess.board[0][s].occ && sess.board[0][s].energy > 0);
                const occ = [0, 1, 2, 3].filter((s) => sess.board[0][s].occ);
                if (!srcs.length || occ.length < 2) return;
                sess.pendingSlotPick = {
                  kind: 'energy_mix_src',
                  sourceName: atkC.name,
                  label: `「${atkC.name}」— 選擇要移出 1 顆能量的己方寶可夢（或按跳過結束）`,
                  side: 0,
                  options: srcs,
                  remaining: 1,
                  optional: true,
                  selectedSlots: [],
                  onComplete: (s2, picked) => {
                    if (!picked.length) return;
                    const srcSlot = picked[0];
                    const dsts = [0, 1, 2, 3].filter((s) => s !== srcSlot && s2.board[0][s].occ);
                    if (!dsts.length) return;
                    s2.pendingSlotPick = {
                      kind: 'energy_mix_dst',
                      sourceName: atkC.name,
                      label: `「${atkC.name}」— 選擇要接收來自「${s2.board[0][srcSlot].card.name}」能量的目標`,
                      side: 0,
                      options: dsts,
                      remaining: 1,
                      optional: true,
                      selectedSlots: [],
                      onComplete: (s3, dstPicked) => {
                        if (dstPicked.length) {
                          const dstSlot = dstPicked[0];
                          if (s3.board[0][srcSlot]?.occ && s3.board[0][dstSlot]?.occ && s3.board[0][srcSlot].energy > 0) {
                            const types = decodeSlotEnergyList(s3.board[0][srcSlot]).map(key => ENERGY_KEYS.indexOf(key));
                            chooseEnergyType(s3, atkC.name, types, (s4, type) => {
                              const from = s4.board[0][srcSlot], to = s4.board[0][dstSlot];
                              moveOneEnergy(from, to, type);
                              syncDynamicHpAuras(s4, 0);
                              cureImmuneStatuses(s4, 0);
                              pushLog(s4, 0, `「${atkC.name}」將 1 顆[${ENERGY_ZH[type]}]能量從「${from.card.name}」改附至「${to.card.name}」`, 'energy');
                              promptMixSource(s4);
                            });
                            return;
                          }
                          promptMixSource(s3);
                        }
                      }
                    };
                  }
                };
              };
              promptMixSource(session);
            } else if (board[cur][0].occ) {
              const donor = [1, 2, 3].find((s) => board[cur][s].occ && board[cur][s].energy > 0);
              if (donor) {
                slotMoveTypedE(board[cur][donor], board[cur][0], 255, 1);
                syncDynamicHpAuras(session, cur);
                cureImmuneStatuses(session, cur);
              }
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
        else if (p1 === 7) {
          // Defense Curl and Iron Defense share Dig's opcode but only prevent damage.
          const damageOnly = moveC.card?.attacks?.[atkIdx]?.effect?.includes('不會受到招式的傷害。');
          resolvePostCoins({ count: 1 }, (fl) => {
            if (fl[0] && board[cur][0].occ) board[cur][0].status |= damageOnly ? ST_PREVENT_DAMAGE : ST_INVULN;
          });
        }
        else if (p1 === 8) atkSlot.status |= ST_INVULN;
        else if (p1 === 9) resolvePostCoins({ count: 1 }, (fl) => { if (fl[0] && board[cur][0].occ) board[cur][0].shield += p0; });
        else if (p1 === 10) atkSlot.vulnSelf = (atkSlot.vulnSelf || 0) + p0;
        else if (p1 === 11 && board[foe][0].occ) {
          board[foe][0].vulnFoeNext = (board[foe][0].vulnFoeNext || 0) + p0;
          board[foe][0].vulnFoeTurn = turn;
        } else if (p1 === 12) atkSlot.status |= ST_RETREAT_TRAP;
      } else if (op === 15 && board[foe][0].occ && !blocksAttackEffects(board, foe, 0, stadium, turn)) {
        if (p1 === 0) board[foe][0].weaken += p0;
        else if (p1 === 1) board[foe][0].status |= ST_OPP_MISS_FLIP;
        else if (p1 === 2) board[foe][0].status |= ST_PERM_MISS_FLIP;
        else if (p1 === 3 || (p1 === 5 && board[foe][0].card.stage === 0)) board[foe][0].status |= ST_CANT_ATK_OPP;
        else if (p1 === 4 && board[foe][0].hp > 0) {
          resolvePostCoins({ count: 1 }, (fl) => { if (fl[0] && board[foe][0].occ) board[foe][0].status |= ST_CANT_ATK_OPP; });
        } else if (p1 === 6) board[foe][0].costTax += p0;
        else if (p1 === 7) { board[foe][0].costTax += p0; board[foe][0].retreatTax += p0; }
        else if (p1 === 8) board[foe][0].status |= (board[foe][0].card.a2Cost !== 255 && (session.rng.nextU32() & 1)) ? ST_CANT_USE_A2 : ST_CANT_USE_A1;
        else if (p1 === 9) { board[foe][0].status |= ST_NO_ABILITY; syncDynamicHpAuras(session, foe); }
        else if (p1 === 10) board[foe][0].status |= ST_NO_ENERGY_ATTACH;
        else if (p1 === 11) {
          if (p0 === 1) {
            const newEt = session.rng.nextU32() % 8;
            session.nextEnergyOverride[foe] = newEt;
            pushLog(session, cur, `「${atkSrcName}」將對手下回合能量區屬性竄改為 [${ENERGY_ZH[newEt]}]！`, 'effect');
          } else if (board[foe][0].energy > 0) {
            const curList = [];
            for (let t = 0; t < 8; t++) { const n = slotEnergyCount(board[foe][0], t); for (let k = 0; k < n; k++) curList.push(t); }
            if (curList.length > 0) {
              const oldEt = curList[session.rng.nextU32() % curList.length];
              const newEt = (oldEt + 1 + (session.rng.nextU32() % 7)) % 8;
              slotRemTypedE(board[foe][0], oldEt, 1);
              slotAddE(board[foe][0], newEt, 1);
              syncDynamicHpAuras(session, foe);
              cureImmuneStatuses(session, foe);
              pushLog(session, cur, `「${atkSrcName}」將對手 1 顆[${ENERGY_ZH[oldEt]}]改為[${ENERGY_ZH[newEt]}]！`, 'effect');
            }
          }
        }
      } else if (op === 16) {
        const benchOpts = [1, 2, 3].filter((s) => board[cur][s].occ && (p1 !== 1 || aet >= 8 || hasType(board[cur][s].card, aet)));
        if (benchOpts.length > 0 && atkSlot.hp > 0) {
          const atkEff16 = moveC.card?.attacks?.[atkIdx]?.effect || '';
          const isOptional16 = p2 === 1 || atkEff16.includes('若希望');
          if (p0 === 1) {
            const doShuffleSelf = (sess) => {
              const sl0 = sess.board[cur][0];
              if (!sl0?.occ) return;
              const shC = sl0.card;
              if (sl0.energy > 0) recordDiscardedSlotEnergies(sess, cur, sl0);
              for (const pc of (sl0.prevCards || [])) { if (sess.libs[cur].length < 20) sess.libs[cur].push(pc); }
              for (const tc of [sl0.toolCard1, sl0.toolCard2]) { if (tc && sess.libs[cur].length < 20) sess.libs[cur].push(tc); }
              sess.board[cur][0] = makeEmptySlot();
              if (sess.libs[cur].length < 20) sess.libs[cur].push(shC);
              shuffleArr(sess.libs[cur], sess.rng);
              const bNow = [1, 2, 3].filter((s) => sess.board[cur][s].occ);
              if (manualPlayer && bNow.length >= 2) {
                sess.pendingPromoteSide = 0;
              } else {
                const prom = bestBenchPromote(sess.board[cur]);
                if (prom > 0) { sess.board[cur][0] = sess.board[cur][prom]; sess.board[cur][prom] = makeEmptySlot(); sess.board[cur][0].status &= ~ST_HAS_ATTACKED; }
              }
              syncDynamicHpAuras(sess, cur);
            };
            if (manualPlayer && isOptional16) {
              session.pendingChoice = {
                kind: 'attack_shuffle_self',
                sourceName: atkSrcName,
                label: `「${atkSrcName}」— 是否將「${atkC.name}」洗回牌庫？`,
                options: [
                  { id: 'yes', label: '洗回牌庫' },
                  { id: 'no', label: '留在場上' }
                ],
                onSelect: (sess, cid) => { if (cid === 'yes') doShuffleSelf(sess); }
              };
            } else {
              doShuffleSelf(session);
            }
          } else if (manualPlayer && (benchOpts.length >= 2 || isOptional16)) {
            session.pendingSlotPick = {
              kind: 'attack_self_switch',
              sourceName: atkSrcName,
              label: isOptional16
                ? `「${atkSrcName}」— 可選擇 1 隻備戰寶可夢互換上場（或跳過）`
                : `「${atkSrcName}」— 請選擇 1 隻備戰寶可夢互換上場`,
              side: 0,
              options: benchOpts,
              remaining: 1,
              optional: isOptional16,
              selectedSlots: [],
              onEachPick: (sess, ts) => {
                if (sess.board[0][ts]?.occ) {
                  swapActiveWithBench(sess.board, 0, ts);
                  pushLog(sess, 0, `換上了備戰區的「${sess.board[0][0].card.name}」`, 'switch');
                }
              }
            };
          } else {
            const pref = bestBenchPromote(board[cur]);
            const prom = benchOpts.includes(pref) ? pref : benchOpts[0];
            if (prom > 0) swapActiveWithBench(board, cur, prom);
          }
        }
      } else if (op === 17) {
        if (p0 === 1 && board[foe][0].occ && board[foe][0].hp > 0 && !blocksAttackEffects(board, foe, 0, stadium, turn)) board[foe][0].status |= ST_CANT_RETREAT;
        else if (p0 === 3 && p1 === 1 && board[foe][0].occ && board[foe][0].hp > 0 && countBench(board[foe]) > 0) {
          resolvePostCoins({ count: 1 }, (fl) => {
            if (!fl[0] || !board[foe][0].occ || countBench(board[foe]) === 0) return;
            const cand = [1, 2, 3].filter((bs) => board[foe][bs].occ);
            if (manualPlayer && cand.length >= 2) {
              session.pendingSlotPick = {
                kind: 'attack_gust_enemy_post',
                sourceName: atkSrcName,
                label: `「${atkSrcName}」— 請選擇對手 1 隻備戰寶可夢換上戰鬥場`,
                side: 1,
                options: cand,
                remaining: 1,
                optional: false,
                selectedSlots: [],
                onEachPick: (sess, ts) => {
                  if (sess.board[1][ts]?.occ) {
                    swapActiveWithBench(sess.board, 1, ts);
                    pushLog(sess, 0, `將對手「${sess.board[1][0].card.name}」換上戰鬥場！`, 'switch');
                  }
                }
              };
            } else {
              const pick = bestBenchPromote(board[foe]);
              if (pick > 0) swapActiveWithBench(board, foe, pick);
            }
          });
        } else if (p0 === 2 && board[foe][0].occ && board[foe][0].hp > 0 && countBench(board[foe]) > 0) {
          if (foe === 0 && !session.autoPromotePlayer && countBench(board[0]) > 1) {
            session.pendingGust = { by: 1, cardName: atkSrcName, options: [1, 2, 3].filter((bs) => board[0][bs].occ) };
          } else {
            const pick = bestBenchPromote(board[foe]);
            if (pick > 0) swapActiveWithBench(board, foe, pick);
          }
        } else if (p0 === 4) session.itemLock[foe] = 1;
        else if (p0 === 5) session.suppLock[foe] = 1;
        else if (p0 === 6) session.trainerLock[foe] = 1;
        else if (p0 === 7) session.evoLock[foe] = 1;
        else if (p0 === 8) {
          const doDiscSupp = () => inspectOpponentHand(session, cur, atkSrcName, true);
          if (p1 > 0) resolvePostCoins({ count: 1 }, (fl) => { if (fl[0]) doDiscSupp(); });
          else doDiscSupp();
        } else if (p0 === 10 && session.hands[foe].length > 0) {
          const doDiscHand = () => {
            const idxs = [];
            for (let hi = 0; hi < session.hands[foe].length; hi++) {
              const hc = session.hands[foe][hi];
              if (p1 === 2 && !isItem(hc)) continue;
              if (p1 === 3 && !isTool(hc)) continue;
              idxs.push(hi);
            }
            if (idxs.length > 0) {
              const pick = idxs[session.rng.nextU32() % idxs.length];
              recordDiscardCard(session, session.hands[foe].splice(pick, 1)[0], foe);
            }
          };
          if (p1 === 1) resolvePostCoins({ count: 1 }, (fl) => { if (fl[0]) doDiscHand(); });
          else doDiscHand();
        } else if (p0 === 11 && moveC.card?.attacks?.[atkIdx]?.effect?.includes('選擇其中')) {
          inspectOpponentHand(session, cur, atkSrcName, false);
        } else if (p0 === 11) {
          const doShufBack = (cnt) => {
            let moved = 0;
            for (let k = 0; k < cnt && session.hands[foe].length > 0; k++) {
              const ri = session.rng.nextU32() % session.hands[foe].length;
              const [returned] = session.hands[foe].splice(ri, 1);
              pushLog(session, cur, `「${atkSrcName}」查看「${returned.name}」並洗回對手牌庫`, 'effect');
              session.libs[foe].push(returned);
              moved++;
            }
            if (moved > 0) shuffleArr(session.libs[foe], session.rng);
          };
          if (p1 === 99) resolvePostCoins({ count: 1 }, (fl) => { if (fl[0]) doShufBack(1); });
          else if (p1 === 98) resolvePostCoins({ count: 3, untilTails: false }, (fl) => { doShufBack(fl.filter(Boolean).length); });
          else doShufBack(p1);
        } else if (p0 === 12 && board[foe][0].occ && board[foe][0].hp > 0 && !blocksAttackEffects(board, foe, 0, stadium, turn)) {
          resolvePostCoins({ count: 1 }, (fl) => {
            if (!fl[0] || !board[foe][0].occ) return;
            const bouncedSlot = board[foe][0];
            const bounced = bouncedSlot.card;
            if (bouncedSlot.energy > 0) recordDiscardedSlotEnergies(session, foe, bouncedSlot);
            const extras = [...(bouncedSlot.prevCards || []), bouncedSlot.toolCard1, bouncedSlot.toolCard2].filter(Boolean);
            board[foe][0] = makeEmptySlot();
            syncDynamicHpAuras(session, foe);
            if (p1 === 1) {
              session.hands[foe].push(bounced, ...extras);
              pushLog(session, cur, `「${atkSrcName}」將對手「${bounced.name}」彈回手牌！`, 'effect');
            } else {
              for (const c of [bounced, ...extras]) if (session.libs[foe].length < 20) session.libs[foe].push(c);
              shuffleArr(session.libs[foe], session.rng);
              pushLog(session, cur, `「${atkSrcName}」將對手「${bounced.name}」洗回牌庫！`, 'effect');
            }
            if (countBench(board[foe]) > 0) {
              if (foe === 0 && !session.autoPromotePlayer && countBench(board[0]) >= 2) {
                session.pendingPromoteSide = 0;
              } else {
                const prom = bestBenchPromote(board[foe]);
                if (prom > 0) { board[foe][0] = board[foe][prom]; board[foe][prom] = makeEmptySlot(); }
              }
            }
          });
        } else if (p0 === 13) {
          if (p1 === 99) {
            resolvePostCoins({ untilTails: true, maxFlips: 10 }, (fl) => {
              const h = fl.filter(Boolean).length;
              for (let k = 0; k < h && session.libs[foe].length > 0; k++) recordDiscardCard(session, session.libs[foe].pop(), foe);
            });
          } else {
            for (let k = 0; k < Math.max(1, p1) && session.libs[foe].length > 0; k++) recordDiscardCard(session, session.libs[foe].pop(), foe);
          }
        } else if (p0 === 14) {
          for (let k = 0; k < Math.max(1, p1) && session.libs[cur].length > 0; k++) recordDiscardCard(session, session.libs[cur].pop(), cur);
        } else if (p0 === 15) {
          for (let k = 0; k < Math.max(1, p1); k++) {
            if (session.libs[cur].length > 0) recordDiscardCard(session, session.libs[cur].pop(), cur);
            if (session.libs[foe].length > 0) recordDiscardCard(session, session.libs[foe].pop(), foe);
          }
        } else if (p0 === 16) {
          if (session.stadium > 0 && (p1 !== 1 || session.stadiumOwner === foe)) {
            removeStadium(session);
          }
        } else if (p0 === 17 && board[foe][0].occ && board[foe][0].hp > 0 && board[foe][0].card.stage > 0 && !blocksAttackEffects(board, foe, 0, stadium, turn)) {
          const slF = board[foe][0];
          const dmgOn = Math.max(0, slF.maxHp - slF.hp);
          const evolvedCard = slF.card;
          if (Array.isArray(slF.prevCards) && slF.prevCards.length > 0) {
            const prevC = slF.prevCards.pop();
            session.hands[foe].push(evolvedCard);
            const tBonus = toolHpBonus(slF.tool, prevC) + toolHpBonus(slF.tool2, prevC);
            slF.card = prevC;
            slF.maxHp = prevC.hp + tBonus + (slF.hpAuraBonus || 0);
            slF.hp = slF.maxHp - dmgOn;
          } else {
            slF.maxHp = Math.max(50, slF.maxHp - 50);
            slF.hp = slF.maxHp - dmgOn;
            slF.card = { ...slF.card, stage: slF.card.stage - 1 };
          }
          syncDynamicHpAuras(session, foe);
        } else if (p0 === 18 && cur === 0) {
          pushLog(session, cur, `「${atkSrcName}」查看對手手牌：${session.hands[foe].map(c => c.name).join('、') || '無'}`, 'effect');
        }
      } else if (op === 18) {
        if (p0 === 1) for (let k = 0; k < Math.max(1, p1); k++) drawOne(session, cur);
        else if (p0 === 2) {
          if (p1 === 0) searchDeckToHand(session, cur, 1);
          else {
            const matches = [];
            for (let li = 0; li < session.libs[cur].length; li++) {
              const x = session.libs[cur][li];
              if (x.isPokemon !== 1 || isFossil(x)) continue;
              if (p1 === 1 && aet < 10 && !hasType(x, aet)) continue;
              if (p1 === 2 && aaux && x.evolvesFromHash !== aaux) continue;
              matches.push(li);
            }
            if (matches.length > 0) {
              const idx = matches[session.rng.nextU32() % matches.length];
              const [found] = session.libs[cur].splice(idx, 1);
              session.hands[cur].push(found);
              shuffleArr(session.libs[cur], session.rng);
            }
          }
        } else if (p0 === 3) {
          let put = 0;
          const wantN = Math.max(1, p1);
          for (let bs = 1; bs < 4 && put < wantN; bs++) if (!board[cur][bs].occ) {
            const matches = [];
            for (let li = 0; li < session.libs[cur].length; li++) {
              const x = session.libs[cur][li];
              if (x.isPokemon !== 1 || isFossil(x)) continue;
              if (p2 === 0 && x.stage !== 0) continue;
              if (p2 === 1 && (x.stage !== 0 || (aaux && x.nameHash !== aaux))) continue;
              if (p2 === 2 && x.nameHash !== H_WISHIWASHI && x.nameHash !== H_WISHIWASHI_EX) continue;
              if (p2 === 3 && x.nameHash !== H_TANDEMAUS && x.nameHash !== H_MAUSHOLD) continue;
              if (p2 === 4 && x.nameHash !== H_SILCOON && x.nameHash !== H_CASCOON) continue;
              matches.push(li);
            }
            if (matches.length > 0) {
              const idx = matches[session.rng.nextU32() % matches.length];
              const [bc] = session.libs[cur].splice(idx, 1);
              board[cur][bs] = { ...makeEmptySlot(), occ: true, card: bc, hp: bc.hp, maxHp: bc.hp, turnPlaced: turn };
              put++;
            }
          }
          if (put > 0) { shuffleArr(session.libs[cur], session.rng); syncDynamicHpAuras(session, cur); }
        } else if (p0 === 4) { const want = session.hands[foe].length; shuffleHandIntoDeck(session, cur); for (let k = 0; k < want; k++) drawOne(session, cur, true); }
        else if (p0 === 5) { while (session.hands[cur].length < Math.min(HAND_LIMIT, session.hands[foe].length) && session.libs[cur].length > 0) drawOne(session, cur); }
        else if (p0 === 6) {
          const nPooch = board[cur].filter((sl) => sl.occ && sl.card.nameHash === H_POOCHYENA).length;
          for (let k = 0; k < nPooch; k++) drawOne(session, cur);
        } else if (p0 === 7) searchDeckToHand(session, cur, 8);
        else if (p0 === 8) {
          const idxs = [];
          for (let di = 0; di < session.discards[cur].length; di++) if (isItem(session.discards[cur][di])) idxs.push(di);
          if (idxs.length > 0) {
            const pick = idxs[session.rng.nextU32() % idxs.length];
            const [item] = session.discards[cur].splice(pick, 1);
            session.hands[cur].push(item);
            pushLog(session, cur, `「${atkSrcName}」從棄牌區回收了「${item.name}」！`, 'effect');
          }
        } else if (p0 === 9 && board[cur][0].occ) {
          const curC = board[cur][0].card;
          const matches = [];
          for (let li = 0; li < session.libs[cur].length; li++) {
            const x = session.libs[cur][li];
            if (x.isPokemon === 1 && x.stage === curC.stage + 1 && evoGroupMatches(x, curC)) matches.push(li);
          }
          if (matches.length > 0) {
            const [evc] = session.libs[cur].splice(matches[session.rng.nextU32() % matches.length], 1);
            shuffleArr(session.libs[cur], session.rng);
            applyEvolutionToSlot(session, cur, 0, evc, false);
          }
        } else if (p0 === 10) {
          drawOne(session, cur);
          drawOne(session, foe);
        } else if (p0 === 11) {
          resolvePostCoins({ count: 1 }, (fl) => {
            if (fl[0] && session.discards[cur].length > 0 && session.hands[cur].length < HAND_LIMIT) {
              const pickDi = session.rng.nextU32() % session.discards[cur].length;
              const rec = removeDiscardCardAt(session, cur, pickDi);
              if (rec) {
                session.hands[cur].push(rec);
                pushLog(session, cur, `「${atkSrcName}」從棄牌區回收了「${rec.name}」！`, 'effect');
              }
            }
          });
        }
      } else if (op === 19) {
        if (p0 === 1) atkSlot.status |= ST_CANT_ATK_SELF;
        else if (p0 === 2) atkSlot.status |= (atkIdx === 0 ? ST_CANT_USE_A1 : ST_CANT_USE_A2);
        else if (p0 === 3) resolvePostCoins({ count: 1 }, (fl) => { if (!fl[0] && board[cur][0].occ) board[cur][0].status |= ST_CANT_ATK_SELF; });
        else if (p0 === 4) { atkSlot.nextAtkMod = p1; atkSlot.nextAtkModTurn = turn + 2; }
        else if (p0 === 5) {
          session.nextTeamBoost[cur] = p1;
          session.nextTeamBoostType[cur] = p2 === 1 ? aet : 255;
          session.nextTeamBoostTurn[cur] = turn;
        } else if (p0 === 6) atkSlot.stackBoost = Math.min(180, atkSlot.stackBoost + p1);
        else if (p0 === 7) { atkSlot.nextAtkMod = -p1; atkSlot.nextAtkModTurn = turn + 2; }
        else if (p0 === 9) { session.noPointsLock[foe] = turn + 1; }
      }
    }
  } else if (missFlag === 0) {
    pushLog(session, cur, `${cur === 0 ? '你' : 'AI '}的「${atkC.name}」使用「${action.name}」`, 'attack');
  }

  atkSlot.status |= ST_HAS_ATTACKED;
  settleAttackKnockouts();

  function settleAttackKnockouts() {
    if (board[foe][0].occ && board[foe][0].hp <= 0) {
      const byAttack = !board[foe][0].lostHpBonus;
      const koRes = handleActiveKo(session, foe, cur, byAttack, byAttack ? extraPt : 0);
      if (koRes.recoil > 0 && board[cur][0].occ) board[cur][0].hp -= koRes.recoil;
      if (koRes.cursolaKo && board[cur][0].occ) board[cur][0].hp = 0;
    }
    if (board[cur][0].occ && board[cur][0].hp <= 0) {
      handleActiveKo(session, cur, foe, false, 0);
    }
  }
}

function finishTurnCheckup(session) {
  if (checkGameOutcome(session)) return;
  const cur = session.cur;
  const foe = 1 - cur;
  const { board, stadium, turn } = session;
  const healBlocked = healingBlocked(board);

  session.sweetsUsedLast[cur] = session.sweetsUsedThisTurn;
  for (const sl of board[cur]) {
    if (sl.nextAtkModTurn <= turn) sl.nextAtkMod = 0;
  }
  if (session.delayedSlot[cur] < 4 && session.delayedDmg[cur] > 0) {
    const ds = session.delayedSlot[cur], dd = session.delayedDmg[cur];
    session.delayedSlot[cur] = 4; session.delayedDmg[cur] = 0;
    const byPosition = session.delayedByPosition[cur];
    session.delayedByPosition[cur] = false;
    if (board[cur][ds].occ && (byPosition || board[cur][ds].delayedEffect)) {
      board[cur][ds].delayedEffect = false;
      if (dd >= 9000) board[cur][ds].hp = 0; else board[cur][ds].hp -= dd;
      if (ds === 0) handleActiveKo(session, cur, foe, false, 0);
      else handleBenchKo(session, cur, foe, ds, false);
      if (checkGameOutcome(session)) return;
    }
  }

  for (let s = 0; s < 4; s++) {
    if (!board[foe][s].occ) continue;
    if (board[foe][s].tool === 13 || board[foe][s].tool === 29) { if (board[foe][s].toolCard1) recordDiscardCard(session, board[foe][s].toolCard1, foe); board[foe][s].tool = 0; board[foe][s].toolName1 = ''; board[foe][s].toolCard1 = null; }
    if (board[foe][s].tool2 === 13 || board[foe][s].tool2 === 29) { if (board[foe][s].toolCard2) recordDiscardCard(session, board[foe][s].toolCard2, foe); board[foe][s].tool2 = 0; board[foe][s].toolName2 = ''; board[foe][s].toolCard2 = null; }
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
  }
  if (board[foe][0].occ && (board[foe][0].vulnFoeTurn ?? -99) < turn) {
    board[foe][0].vulnFoeNext = 0;
  }
  if ((session.nextTeamBoostTurn?.[cur] ?? -99) < turn) {
    session.nextTeamBoost[cur] = 0;
    session.nextTeamBoostType[cur] = 255;
  }

  if (stadium === 7 && !healBlocked) {
    for (let s = 0; s < 4; s++) if (board[cur][s].occ && slotEnergyCount(board[cur][s], 2) > 0) board[cur][s].hp = Math.min(board[cur][s].maxHp, board[cur][s].hp + 20);
  } else if (stadium === 8) {
    while (session.hands[cur].length < 3 && session.libs[cur].length > 0) drawOne(session, cur);
  }

  for (let pp = 0; pp < 2; pp++) {
    for (let s = 0; s < 4; s++) {
      const sl = board[pp][s];
      if (!sl.occ) continue;
      if (!healBlocked && hasTool(sl, 21) && sl.hp * 2 <= sl.maxHp) {
        sl.hp = Math.min(sl.maxHp, sl.hp + 30);
        if (sl.tool === 21) { if (sl.toolCard1) recordDiscardCard(session, sl.toolCard1, pp); sl.tool = 0; sl.toolName1 = ''; sl.toolCard1 = null; }
        else { if (sl.toolCard2) recordDiscardCard(session, sl.toolCard2, pp); sl.tool2 = 0; sl.toolName2 = ''; sl.toolCard2 = null; }
      }
      if (hasTool(sl, 22) && (sl.status & ST_SPECIAL_MASK)) {
        sl.status &= ~ST_SPECIAL_MASK;
        if (sl.tool === 22) { if (sl.toolCard1) recordDiscardCard(session, sl.toolCard1, pp); sl.tool = 0; sl.toolName1 = ''; sl.toolCard1 = null; }
        else { if (sl.toolCard2) recordDiscardCard(session, sl.toolCard2, pp); sl.tool2 = 0; sl.toolName2 = ''; sl.toolCard2 = null; }
      }
    }
  }

  if (turn <= 2) {
    for (let s = 0; s < 4; s++) {
      if (board[cur][s].occ && abActive(board, cur, s, stadium, turn) && board[cur][s].card.abOp === 9 && board[cur][s].card.abVal === 5) {
        slotAddE(board[cur][s], 3, 1);
        resolveZoneAttachment(session, cur, s, 3);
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
      applyEvolutionToSlot(session, foe, 0, evc, false);
    }
  }

  session.itemLock[cur] = 0;
  session.noPointsLock[cur] = 0;
  session.trainerLock[cur] = 0;
  session.suppLock[cur] = 0;
  session.evoLock[cur] = 0;
  session.koLastTurn[cur] = 0;
  if (session.koLastTurnTypeMask) session.koLastTurnTypeMask[cur] = 0;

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
      let pdmg = (board[p][0].status & ST_TOXIC40) ? 40 : ((board[p][0].status & (ST_POISON | ST_TOXIC20)) === (ST_POISON | ST_TOXIC20)) ? 30 : (board[p][0].status & ST_TOXIC20) ? 20 : 10;
      for (let s = 0; s < 4; s++) if (abActive(board, opp, s, stadium, turn) && board[opp][s].card.abOp === 17 && board[opp][s].card.abVal === 3) pdmg += 10;
      board[p][0].hp -= pdmg;
      pushLog(session, p, `寶可夢檢查：${p === 0 ? '我方' : 'AI '}「${board[p][0].card.name}」受中毒傷害 ${pdmg} 點`, 'status');
      handleActiveKo(session, p, opp, false, 0);
      if (!board[p][0].occ) continue;
    }
    if (board[p][0].status & ST_BURN) {
      board[p][0].hp -= 20;
      const burnFlips = rollCoinBatch(session, { count: 1, noGuaranteed: true });
      recordCoinBatch(session, p, `${board[p][0].card.name}・灼傷檢查`, burnFlips);
      const cured = Boolean(burnFlips[0]);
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
      const sleepFlips = rollCoinBatch(session, { count: deep ? 2 : 1, noGuaranteed: true });
      recordCoinBatch(session, p, `${board[p][0].card.name}・睡眠檢查`, sleepFlips);
      const woke = sleepFlips.every(Boolean);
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

function resumeAfterInteractivePick(session) {
  if (checkGameOutcome(session)) return;
  if (session.pendingHandPick) { session.phase = 'need_hand_pick'; return; }
  if (session.pendingChoice) { session.phase = 'need_choice'; return; }
  if (session.pendingSlotPick) { session.phase = 'need_slot_pick'; return; }
  if (session.pendingEnergyPick) { session.phase = 'need_energy_pick'; return; }
  if (session.pendingPromoteSide != null) { session.phase = 'need_promote'; return; }
  if (session.pendingGust) { session.phase = 'need_gust_pick'; return; }

  if (session.pendingNextTurnSide != null) {
    const nxt = session.pendingNextTurnSide;
    session.pendingNextTurnSide = null;
    session.pendingEndTurnCheckup = false;
    if (session.turn >= 50) {
      session.phase = 'finished'; session.winner = 2;
      pushLog(session, -1, '已達最大回合上限（50 回合），本局以平手結束', 'result');
      return;
    }
    beginTurn(session, nxt);
    return;
  }
  if (session.pendingEndTurnCheckup) {
    session.pendingEndTurnCheckup = false;
    finishTurnCheckup(session);
    return;
  }
  session.phase = session.cur === 0 ? 'player_turn' : 'ai_turn';
}

export function resolvePromoteChoice(session, benchSlot) {
  if (session.phase !== 'need_promote' || session.pendingPromoteSide !== 0) return false;
  if (!session.board[0][benchSlot]?.occ) return false;
  session.board[0][0] = session.board[0][benchSlot];
  session.board[0][benchSlot] = makeEmptySlot();
  session.board[0][0].status &= ~ST_HAS_ATTACKED;
  session.pendingPromoteSide = null;
  pushLog(session, 0, `你派出「${session.board[0][0].card.name}」接替出戰`, 'switch');
  const followUp = session.afterPromotionHit;
  session.afterPromotionHit = null;
  if (followUp) followUp();
  resumeAfterInteractivePick(session);
  return true;
}

export function resolveGustChoice(session, benchSlot) {
  if (!session.pendingGust || !session.board[0][benchSlot]?.occ) return false;
  swapActiveWithBench(session.board, 0, benchSlot);
  pushLog(session, 0, `你選擇讓「${session.board[0][0].card.name}」換上戰鬥場`, 'switch');
  session.pendingGust = null;
  resumeAfterInteractivePick(session);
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
      const moved = item.random ? moveRandomEnergy(session, srcSlot, sl, item.count)
        : slotMoveTypedE(srcSlot, sl, item.moveEtype ?? item.etype, item.count);
      if (moved > 0) pushBattleFx(session, { kind: 'energy', side: 0, slot: slotIdx, energyType: ENERGY_KEYS[item.etype] || 'colorless' });
      pushLog(session, 0, `你透過「${srcName}」將 ${moved} 顆能量改附給「${sl.card.name}」`, 'energy');
    }
  } else {
    slotAddE(sl, item.etype, item.count);
    pushBattleFx(session, { kind: 'energy', side: 0, slot: slotIdx, energyType: ENERGY_KEYS[item.etype] || 'colorless' });
    pushLog(session, 0, `你透過「${srcName}」為「${sl.card.name}」附著了 ${item.count} 顆[${ENERGY_ZH[item.etype] || '無'}]能量`, 'energy');
  }
  syncDynamicHpAuras(session, 0);
  cureImmuneStatuses(session, 0);

  pick.options = pick.options.filter((s) => session.board[0][s]?.occ && (!pick.uniqueSlots || s !== slotIdx));
  if (pick.queue.length > 0 && pick.options.length > 0) {
    return true;
  }

  session.pendingEnergyPick = null;
  resumeAfterInteractivePick(session);
  return true;
}

export function applyPlayerHandPick(session, uid) {
  const pick = session?.pendingHandPick;
  if (!pick || session.phase !== 'need_hand_pick') return false;
  const uidNum = Number(uid);
  if (!Array.isArray(pick.eligibleUids) || !pick.eligibleUids.includes(uidNum)) return false;
  const hIdx = session.hands[0].findIndex((c) => c.uid === uidNum);
  if (hIdx < 0) return false;

  const [chosen] = session.hands[0].splice(hIdx, 1);
  if (!Array.isArray(pick.selectedCards)) pick.selectedCards = [];
  pick.selectedCards.push(chosen);
  pick.eligibleUids = pick.eligibleUids.filter((id) => id !== uidNum);
  pick.remaining = Math.max(0, (pick.remaining ?? 1) - 1);
  if (typeof pick.makeLabel === 'function') pick.label = pick.makeLabel(pick);

  if (pick.remaining > 0 && pick.eligibleUids.length > 0) {
    return true;
  }

  session.pendingHandPick = null;
  if (typeof pick.onComplete === 'function') pick.onComplete(session, pick.selectedCards, pick);
  resumeAfterInteractivePick(session);
  return true;
}

export function finishPlayerHandPick(session) {
  const pick = session?.pendingHandPick;
  if (!pick || session.phase !== 'need_hand_pick' || !pick.optional) return false;
  session.pendingHandPick = null;
  if (typeof pick.onComplete === 'function') pick.onComplete(session, pick.selectedCards || [], pick);
  resumeAfterInteractivePick(session);
  return true;
}

export function applyPlayerChoice(session, choiceId) {
  const pick = session?.pendingChoice;
  if (!pick || session.phase !== 'need_choice') return false;
  const cid = String(choiceId);
  const opt = Array.isArray(pick.options) ? pick.options.find((o) => String(o.id) === cid) : null;
  if (!opt) return false;

  session.pendingChoice = null;
  if (typeof pick.onSelect === 'function') pick.onSelect(session, cid, pick);
  resumeAfterInteractivePick(session);
  return true;
}

export function applyPlayerSlotPick(session, side, slotIdx) {
  const pick = session?.pendingSlotPick;
  if (!pick || session.phase !== 'need_slot_pick') return false;
  const sSide = Number(side);
  const sSlot = Number(slotIdx);
  if (sSide !== pick.side || !Array.isArray(pick.options) || !pick.options.includes(sSlot)) return false;

  if (!Array.isArray(pick.selectedSlots)) pick.selectedSlots = [];
  pick.selectedSlots.push(sSlot);
  if (pick.uniqueSlots !== false) pick.options = pick.options.filter((s) => s !== sSlot);
  pick.remaining = Math.max(0, (pick.remaining ?? 1) - 1);
  if (typeof pick.makeLabel === 'function') pick.label = pick.makeLabel(pick);
  if (typeof pick.onEachPick === 'function') pick.onEachPick(session, sSlot, pick);

  if (pick.remaining > 0 && pick.options.length > 0) {
    return true;
  }

  session.pendingSlotPick = null;
  if (typeof pick.onComplete === 'function') pick.onComplete(session, pick.selectedSlots, pick);
  resumeAfterInteractivePick(session);
  return true;
}

export function finishPlayerSlotPick(session) {
  const pick = session?.pendingSlotPick;
  if (!pick || session.phase !== 'need_slot_pick' || !pick.optional) return false;
  session.pendingSlotPick = null;
  if (typeof pick.onComplete === 'function') pick.onComplete(session, pick.selectedSlots || [], pick);
  resumeAfterInteractivePick(session);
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
    || session.phase === 'need_energy_pick'
    || session.phase === 'need_hand_pick'
    || session.phase === 'need_choice'
    || session.phase === 'need_slot_pick'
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
              label: act.trnKind === 3 && act.trnSub === 19 ? '移轉能量' : '強制上場',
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
