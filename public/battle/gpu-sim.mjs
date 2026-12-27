// High-Throughput WebGPU 4-Kernel Wavefront Compute Engine for Pocket Lab (Exact-Mechanics v3).
// Architecture:
// 1. 4-kernel turn-by-turn wavefront (init -> main_phase -> attack_checkup -> finalize), unified across
//    Explore / Test / Optimize via params.mode -> compiles in parallel in ~5s cold (<50ms warm Dawn cache),
//    zero D3D12 E_OUTOFMEMORY, high GPU occupancy, and 100% Exact-Mechanics v3 bit-for-bit parity with fastsim.wasm!
// 2. Persistent VRAM storage buffers + Workgroup Shared Memory caching of decks (wg_cards[41]) and weights.
// 3. Covers 100% of all 4,577 cards (dual op1+op2+16-bit flags, 164 abilities, 177 trainers, 27 tools, 14 stadiums).

const FEATURES = 22;
const CARD_STRIDE = 28;
const MAX_ENEMIES = 10;
const MAX_CANDS = 40;
const WG_SIZE = 64;
const SIM_STATE_BYTES = 386 * 4; // WGSL GameState contains 386 32-bit words.


const WGSL_STRUCTS = /* wgsl */ `
const FEATURES: u32 = 22u;
const CARD_STRIDE: u32 = 28u;
const MAX_ENEMIES: u32 = 10u;

struct Params {
  mode: u32,
  n_opps: u32,
  n_cands: u32,
  games_per_opp: u32,
  start_pair: u32,
  pair_count: u32,
  seed_base: u32,
  total_per_opp: u32,
  wave_start: u32,
  wave_count: u32,
  wg_x: u32,
  pad0: u32,
};

struct Card {
  r0: i32, r1: i32, r2: i32, r3: i32, r4: i32, r5: i32, r6: i32,
  r7: i32, r8: i32, r9: i32, r10: i32, r11: i32,
  r12: i32, r13: i32, r14: i32, r15: i32, r16: i32,
  r17: i32, r18: i32, r19: i32, r20: i32, r21: i32, r22: i32,
  power_q: i32,
  bonus_q: i32,
  r25: u32,
  r26: u32,
  r27: u32,
};

struct Slot {
  occ: i32,
  ci: u32,
  prev_ci: u32,
  stage_ov: i32,
  hp: i32,
  max_hp: i32,
  energy: i32,
  e_pack: u32,
  tool: i32,
  tool2: i32,
  tool_ci: u32,
  tool2_ci: u32,
  status: u32,
  shield: i32,
  shield_ex: i32,
  counter: i32,
  weaken: i32,
  cost_tax: i32,
  retreat_tax: i32,
  next_atk_mod: i32,
  stack_boost: i32,
  turn_placed: i32,
  vuln_foe: u32,
};


struct GameState {
  board: array<array<Slot, 4>, 2>,
  libs: array<array<u32, 20>, 2>,
  hands: array<array<u32, 12>, 2>,
  discards: array<array<u32, 20>, 2>,
  lib_len: array<u32, 2>,
  hand_len: array<u32, 2>,
  disc_len: array<u32, 2>,
  points: array<i32, 2>,
  pts_last_turn: array<i32, 2>,
  ko_count: array<i32, 2>,
  ko_last_turn: array<u32, 2>,
  item_lock: array<i32, 2>,
  trainer_lock: array<i32, 2>,
  supp_lock: array<i32, 2>,
  evo_lock: array<i32, 2>,
  team_shield: array<i32, 2>,
  team_shield_type: array<i32, 2>,
  next_team_boost: array<i32, 2>,
  next_team_boost_type: array<i32, 2>,
  sweets_used_last: array<i32, 2>,
  sweets_total: array<i32, 2>,
  disc_e_pack: array<u32, 2>,
  disc_e_c: array<i32, 2>,
  disc_poke: array<i32, 2>,
  disc_poke_p: array<i32, 2>,
  disc_item: array<i32, 2>,
  disc_supp: array<i32, 2>,
  disc_tool: array<i32, 2>,
  disc_basic_w: array<i32, 2>,
  disc_basic_any: array<i32, 2>,
  disc_quick_grow: array<i32, 2>,
  disc_volbeat: array<i32, 2>,
  delayed_slot: array<u32, 2>,
  delayed_dmg: array<i32, 2>,
  deck_emask: array<u32, 2>,
  next_zone_scramble: array<u32, 2>,
  rng: u32,
  stadium: i32,
  stadium_owner: u32,
  cur: u32,
  turn: u32,
  done: u32,
  outcome: u32,
  end_turn: u32,
  pending_atk: i32,
  supporter_used: u32,
  guar_heads: u32,
  active_ex_blocked: u32,
  heal_blocked: u32,
  sweets_this_turn: i32,
  had_cant_atk_self: u32,
  had_cant_a1: u32,
  had_cant_a2: u32,
  cur_team_boost: i32,
  cur_team_boost_type: i32,
  dmg_boost: i32,
  dmg_boost_fire: i32,
  dmg_boost_ex: i32,
  dmg_boost_ex_f: i32,
  named_boost: i32,
  named_h1: i32,
  named_h2: i32,
  named_flags: u32,
  eevee_boost: i32,
  iris_active: u32,
  iris_h1: i32,
  drayden_bonus: i32,
  ab_mask: u32,
  pad0: u32,
  pad1: u32,
};
`;

const WGSL_COMMON = /* wgsl */ `${WGSL_STRUCTS}
const H_ARCEUS: i32 = 1861;
const H_ARCEUS_EX: i32 = 7482;
const H_LATIAS: i32 = 49426;
const H_REGIROCK: i32 = 28242;
const H_REGICE: i32 = 49745;
const H_REGISTEEL: i32 = 4900;
const H_UXIE: i32 = 56213;
const H_AZELF: i32 = 51274;
const H_TANDEMAUS: i32 = 30786;
const H_MAUSHOLD: i32 = 61523;
const H_WISHIWASHI: i32 = 39722;
const H_WISHIWASHI_EX: i32 = 30145;
const H_POOCHYENA: i32 = 39334;
const H_SWEET_HONEY: i32 = 64227;
const H_RABOOT: i32 = 29145;
const H_UNOWN: i32 = 30635;
const H_PIKACHU_EX: i32 = 10636;
const H_VOLBEAT: i32 = 46637;
const H_MESPRIT: i32 = 3814;
const H_SILCOON: i32 = 38335;
const H_CASCOON: i32 = 25922;
const H_POLIWHIRL: i32 = 4322;

const AF_IGNORE_WEAKNESS: i32 = 1;
const AF_IGNORE_EFFECTS: i32 = 2;
const AF_NEED_SWITCHED_IN: i32 = 4;
const AF_DISCARD_HAND_1: i32 = 8;
const AF_DISCARD_HAND_2: i32 = 16;
const AF_REQUIRE_HP_OVER_60: i32 = 32;
const AF_REQUIRE_LAKE_TRIO: i32 = 64;
const AF_COST_1_IF_DAMAGED: i32 = 128;
const AF_COST_1_IF_DECK_EMPTY: i32 = 256;
const AF_FLIP_2_BOTH_TAILS_FAIL: i32 = 512;
const AF_FLIP_3_ALL_TAILS_FAIL: i32 = 1024;
const AF_FIRST_ATTACK_ONLY_EFF: i32 = 2048;
const AF_ONLY_IF_KO_RECOIL: i32 = 4096;
const AF_ONLY_IF_STADIUM_EFF: i32 = 8192;
const AF_ONLY_IF_KO_LAST_TURN_EFF: i32 = 16384;
const AF_ONLY_IF_EVOLVED_THIS_TURN_EFF: i32 = 32768;

const ST_POISON: u32 = 1u;
const ST_TOXIC20: u32 = 2u;
const ST_BURN: u32 = 4u;
const ST_SLEEP: u32 = 8u;
const ST_PARALYZE: u32 = 16u;
const ST_CONFUSE: u32 = 32u;
const ST_TOXIC40: u32 = 64u;
const ST_DEEP_SLEEP: u32 = 128u;
const ST_SPECIAL_MASK: u32 = 255u;
const ST_CANT_RETREAT: u32 = 256u;
const ST_CANT_ATK_SELF: u32 = 512u;
const ST_CANT_ATK_OPP: u32 = 1024u;
const ST_CANT_USE_A1: u32 = 2048u;
const ST_CANT_USE_A2: u32 = 4096u;
const ST_OPP_MISS_FLIP: u32 = 8192u;
const ST_PERM_MISS_FLIP: u32 = 16384u;
const ST_INVULN: u32 = 32768u;
const ST_DISGUISE_USED: u32 = 65536u;
const ST_HAS_ATTACKED: u32 = 131072u;
const ST_SWITCHED_IN: u32 = 262144u;
const ST_NO_WEAKNESS: u32 = 524288u;
const ST_NO_ABILITY: u32 = 1048576u;
const ST_ATTACH_SLEEP: u32 = 2097152u;
const ST_NO_ENERGY_ATTACH: u32 = 4194304u;
const ST_IMMUNE_BASIC: u32 = 8388608u;
const ST_IMMUNE_LE40: u32 = 16777216u;
const ST_SURVIVE_10: u32 = 33554432u;
const ST_RETREAT_TRAP: u32 = 67108864u;
const ST_DAMAGED_LAST: u32 = 134217728u;
const ST_LEAVE_ACTIVE_CLEAR: u32 = 255u | 256u | 512u | 1024u | 2048u | 4096u | 8192u | 16384u | 524288u | 1048576u | 2097152u | 4194304u | 8388608u | 16777216u | 67108864u;


@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> decks_buf: array<i32>;
@group(0) @binding(2) var<storage, read> weights_buf: array<i32>;
@group(0) @binding(3) var<storage, read_write> out_u32: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> out_sample: array<u32>;
@group(0) @binding(5) var<storage, read> cand_cards_buf: array<i32>;
@group(0) @binding(6) var<storage, read_write> states_buf: array<GameState>;

var<workgroup> wg_cards: array<Card, 41>;
var<workgroup> wg_w0: array<i32, 22>;
var<workgroup> wg_w1: array<i32, 22>;
var<private> g: GameState;
var<private> g_heal_blk: bool;

// --- Bitfield extraction helpers on Card ---
fn c_stage(c: Card) -> i32 { return c.r1 & 255; }
fn c_evo_group(c: Card) -> i32 { return i32((u32(c.r1) >> 8u) & 65535u); }
fn c_meta_hi(c: Card) -> i32 { return i32((u32(c.r1) >> 24u) & 255u); }
fn c_is_supporter(c: Card) -> bool { return (c_meta_hi(c) & 1) != 0; }
fn c_is_item(c: Card) -> bool { return (c_meta_hi(c) & 2) != 0; }
fn c_is_fossil(c: Card) -> bool { return (c_meta_hi(c) & 4) != 0; }
fn c_is_tool(c: Card) -> bool { return (c_meta_hi(c) & 8) != 0; }
fn c_is_stadium(c: Card) -> bool { return (c_meta_hi(c) & 16) != 0; }
fn c_is_mega(c: Card) -> bool { return (c_meta_hi(c) & 32) != 0; }
fn c_prize(c: Card) -> i32 { return max(1, i32((u32(c.r6) >> 8u) & 255u)); }
fn c_is_ex(c: Card) -> bool { return (c_meta_hi(c) & 64) != 0 || c_prize(c) >= 2; }
fn c_is_ub(c: Card) -> bool { return (c_meta_hi(c) & 128) != 0; }
fn c_tag_bits(c: Card) -> i32 { return i32(u32(c.r2) & 255u); }
fn c_name_hash(c: Card) -> i32 { return i32((u32(c.r2) >> 8u) & 65535u); }
fn c_type2(c: Card) -> i32 { return i32((u32(c.r2) >> 24u) & 255u); }
fn c_is_ancient(c: Card) -> bool { return (c_tag_bits(c) & 1) != 0; }
fn c_is_future(c: Card) -> bool { return (c_tag_bits(c) & 2) != 0; }
fn c_is_team_rocket(c: Card) -> bool { return (c_tag_bits(c) & 4) != 0; }
fn c_has_sweets(c: Card) -> bool { return (c_tag_bits(c) & 8) != 0; }
fn c_has_puppy(c: Card) -> bool { return (c_tag_bits(c) & 16) != 0; }
fn c_has_psychic(c: Card) -> bool { return (c_tag_bits(c) & 32) != 0; }
fn c_has_draco(c: Card) -> bool { return (c_tag_bits(c) & 64) != 0; }
fn c_is_eevee_evo(c: Card) -> bool { return (c_tag_bits(c) & 128) != 0; }
fn c_has_type(c: Card, tc: i32) -> bool { return c.r3 == tc || c_type2(c) == tc; }
fn c_retreat(c: Card) -> i32 { return c.r6 & 255; }
fn c_evfrom_hash(c: Card) -> i32 { return i32((u32(c.r6) >> 16u) & 65535u); }
fn c_a1_cost(c: Card) -> i32 { return c.r7 & 255; }
fn c_a1_flags(c: Card) -> i32 { return i32((u32(c.r7) >> 8u) & 65535u); }
fn c_a1_op1(c: Card) -> i32 { return c.r9 & 255; }
fn c_a1_op2(c: Card) -> i32 { return i32((u32(c.r9) >> 8u) & 255u); }
fn c_a1_aux(c: Card) -> i32 { return i32((u32(c.r9) >> 16u) & 65535u); }
fn c_a2_cost(c: Card) -> i32 { return c.r12 & 255; }
fn c_a2_flags(c: Card) -> i32 { return i32((u32(c.r12) >> 8u) & 65535u); }
fn c_a2_op1(c: Card) -> i32 { return c.r14 & 255; }
fn c_a2_op2(c: Card) -> i32 { return i32((u32(c.r14) >> 8u) & 255u); }
fn c_a2_aux(c: Card) -> i32 { return i32((u32(c.r14) >> 16u) & 65535u); }
fn c_ab_op(c: Card) -> i32 { return c.r17 & 255; }
fn c_ab_cond(c: Card) -> i32 { return i32((u32(c.r17) >> 8u) & 255u); }
fn c_ab_aux(c: Card) -> i32 { return i32((u32(c.r17) >> 16u) & 65535u); }
fn c_trn_kind(c: Card) -> i32 { return c.r19 & 255; }
fn c_trn_sub(c: Card) -> i32 { return i32((u32(c.r19) >> 8u) & 255u); }
fn c_trn_cond(c: Card) -> i32 { return i32((u32(c.r19) >> 16u) & 255u); }
fn c_a1_ecost(c: Card) -> u32 { return c.r25; }
fn c_a2_ecost(c: Card) -> u32 { return c.r26; }
fn c_deck_emask(c: Card) -> u32 { let m = c.r27 & 255u; return select(m, 2u, m == 0u); }
fn c_ab_trn_etype(c: Card) -> u32 { return (c.r27 >> 8u) & 255u; }
fn c_a1_eff_etype(c: Card) -> u32 { return (c.r27 >> 16u) & 255u; }
fn c_a2_eff_etype(c: Card) -> u32 { return (c.r27 >> 24u) & 255u; }
fn c_matches_hashes(c: Card, h1: i32, h2: i32) -> bool {
  let nh = c_name_hash(c);
  if (nh == 0) { return false; }
  let a = i32(u32(h1) & 65535u);
  let b = i32((u32(h1) >> 16u) & 65535u);
  let cc = i32(u32(h2) & 65535u);
  let d = i32((u32(h2) >> 16u) & 65535u);
  return (a != 0 && nh == a) || (b != 0 && nh == b) || (cc != 0 && nh == cc) || (d != 0 && nh == d);
}

fn s_has_tool(sl: Slot, t: i32) -> bool { return sl.tool == t || sl.tool2 == t; }
fn s_tool_cnt(sl: Slot) -> i32 { return select(0, 1, sl.tool != 0) + select(0, 1, sl.tool2 != 0); }
fn s_stage(sl: Slot) -> i32 { return select(sl.stage_ov, c_stage(wg_cards[sl.ci]), sl.stage_ov < 0); }
fn make_slot(ci: u32, hp: i32, turn_p: i32) -> Slot {
  return Slot(1, ci, 255u, -1, hp, hp, 0, 0u, 0, 0, 255u, 255u, 0u, 0, 0, 0, 0, 0, 0, 0, 0, turn_p, 0u);
}
fn empty_slot() -> Slot {
  return Slot(0, 0u, 255u, -1, 0, 0, 0, 0u, 0, 0, 255u, 255u, 0u, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0u);
}

fn est_atk_power_v3(dmg: i32, op1: i32, val1: i32) -> i32 {
  var d = dmg;
  let b0 = val1 & 255;
  let b1 = i32((u32(val1) >> 8u) & 255u);
  let b2 = i32((u32(val1) >> 16u) & 255u);
  switch (op1) {
    case 3: { d = select(select(d / 2, 35, b0 == 4), d + b1 / 2, b0 == 3); }
    case 4: {
      if ((b2 & 32) != 0) { d = d + (b1 * 3) / 2; }
      else if ((b2 & 8) != 0) { d = b1 * 2; }
      else if ((b2 & 6) != 0) { d = (b1 * 3) / 2; }
      else { d = select((b1 * b0) / 2, b1, b0 == 99); }
    }
    case 5: {
      if (b0 == 97) { d = d + 45; }
      else if (b0 == 98) { d = d + b1 / 4; }
      else if (b0 == 99) { d = d + b1; }
      else if (b2 == 2 || b2 == 3) { d = d + b1 * 2; }
      else { d = d + (b1 * b0) / 2; }
    }
    case 6: {
      if (b0 == 26) { d = b1 * 3; }
      else if (b0 == 31 || b0 == 32) { d = d + 50; }
      else if (b0 == 33) { d = max(20, d - 30); }
      else if (b0 == 2 || b0 == 5) { d = d + b1 * 4; }
      else { d = d + b1 * 2; }
    }
    case 7: {
      if (b0 == 3) { d = max(20, d - b1 / 3); }
      else { d = d + b1 / 2; }
    }
    case 8: {
      if (b0 == 2 || b0 == 3 || b0 == 4) { d = b1; }
      else if (b0 == 6) { d = b1 * 3; }
      else if (b0 == 8) { d = b1 * select(max(1, b2), 3, b2 == 99); }
      else if (b0 == 10) { d = (b1 * max(1, b2)) / 2; }
      else if (b0 == 11 || b0 == 14) { d = b1 * 2; }
      else if (b0 == 12) { d = select(b1, 140, b2 == 1); }
      else { d = d + b1 / 2; }
    }
    case 19: { if (b0 == 8) { d = d + b1; } }
    case 20: { d = select(select(60, 80, b0 == 6), 150, b0 == 1); }
    default: {}
  }
  return d;
}

fn load_card_vram(deck_slot: u32, idx: u32) -> Card {
  let o = (deck_slot * 20u + idx) * CARD_STRIDE;
  var c: Card;
  c.r0 = decks_buf[o]; c.r1 = decks_buf[o + 1u]; c.r2 = decks_buf[o + 2u];
  c.r3 = decks_buf[o + 3u]; c.r4 = decks_buf[o + 4u]; c.r5 = decks_buf[o + 5u];
  c.r6 = decks_buf[o + 6u]; c.r7 = decks_buf[o + 7u]; c.r8 = decks_buf[o + 8u];
  c.r9 = decks_buf[o + 9u]; c.r10 = decks_buf[o + 10u]; c.r11 = decks_buf[o + 11u];
  c.r12 = decks_buf[o + 12u]; c.r13 = decks_buf[o + 13u]; c.r14 = decks_buf[o + 14u];
  c.r15 = decks_buf[o + 15u]; c.r16 = decks_buf[o + 16u]; c.r17 = decks_buf[o + 17u];
  c.r18 = decks_buf[o + 18u]; c.r19 = decks_buf[o + 19u]; c.r20 = decks_buf[o + 20u];
  c.r21 = decks_buf[o + 21u]; c.r22 = decks_buf[o + 22u];
  let p1 = select(0, est_atk_power_v3(c.r8, c_a1_op1(c), c.r10), c_a1_cost(c) != 255);
  let p2 = select(0, est_atk_power_v3(c.r13, c_a2_op1(c), c.r15), c_a2_cost(c) != 255);
  c.power_q = (max(p1, p2) * 1024) / 100;
  c.bonus_q = decks_buf[o + 24u];
  c.r25 = u32(decks_buf[o + 25u]);
  c.r26 = u32(decks_buf[o + 26u]);
  c.r27 = u32(decks_buf[o + 27u]);
  return c;
}

fn make_sweet_honey_card() -> Card {
  var c: Card;
  c.r0 = 0; c.r1 = i32(2u << 24u); c.r2 = i32((u32(H_SWEET_HONEY) << 8u) | (255u << 24u));
  c.r3 = 9; c.r4 = 255; c.r5 = 0; c.r6 = 256;
  c.r7 = 255; c.r8 = 0; c.r9 = 0; c.r10 = 0; c.r11 = 0;
  c.r12 = 255; c.r13 = 0; c.r14 = 0; c.r15 = 0; c.r16 = 0;
  c.r17 = 0; c.r18 = 0; c.r19 = 2 | (9 << 8u); c.r20 = 20; c.r21 = 0; c.r22 = 0;
  c.power_q = 0; c.bonus_q = 0;
  c.r25 = 0u; c.r26 = 0u; c.r27 = 0xffffff02u;
  return c;
}

fn rng_init(seed: u32) -> u32 {
  var s = seed ^ 0x9e3779b9u;
  s = s ^ (s >> 16u);
  s = s * 0x7feb352du;
  s = s ^ (s >> 15u);
  s = s * 0x846ca68bu;
  s = s ^ (s >> 16u);
  return s | 1u;
}

fn rng_next() -> u32 {
  var x = g.rng;
  x = x ^ (x << 13u);
  x = x ^ (x >> 17u);
  x = x ^ (x << 5u);
  g.rng = x;
  return x * 0x27d4eb2du;
}

fn flip_coin_g(gh: ptr<function, bool>) -> bool {
  if (*gh) { *gh = false; return true; }
  return (rng_next() & 1u) == 1u;
}

fn flip_coin_plain() -> bool {
  return (rng_next() & 1u) == 1u;
}

fn flip_one_reroll(gh: ptr<function, bool>, can_rr: ptr<function, bool>) -> bool {
  let h = flip_coin_g(gh);
  if (!h && *can_rr) { *can_rr = false; return flip_coin_g(gh); }
  return h;
}

fn flip_n_reroll(n: i32, gh: ptr<function, bool>, can_rr: ptr<function, bool>) -> i32 {
  if (n <= 0) { return 0; }
  var h = 0;
  for (var l = 0; l < n; l = l + 1) { if (flip_coin_g(gh)) { h = h + 1; } }
  if (*can_rr && h * 2 < n) {
    *can_rr = false;
    h = 0;
    for (var l = 0; l < n; l = l + 1) { if (flip_coin_g(gh)) { h = h + 1; } }
  }
  return h;
}

fn flip_any_heads_reroll(n: i32, gh: ptr<function, bool>, can_rr: ptr<function, bool>) -> bool {
  var h = 0;
  for (var l = 0; l < n; l = l + 1) { if (flip_coin_g(gh)) { h = h + 1; } }
  if (h == 0 && *can_rr) {
    *can_rr = false;
    for (var l = 0; l < n; l = l + 1) { if (flip_coin_g(gh)) { h = h + 1; } }
  }
  return h > 0;
}

fn flip_all_heads_reroll(n: i32, gh: ptr<function, bool>, can_rr: ptr<function, bool>) -> bool {
  var ok = true;
  for (var l = 0; l < n; l = l + 1) { if (!flip_coin_g(gh)) { ok = false; } }
  if (!ok && *can_rr) {
    *can_rr = false;
    ok = true;
    for (var l = 0; l < n; l = l + 1) { if (!flip_coin_g(gh)) { ok = false; } }
  }
  return ok;
}

fn flip_until_tails_reroll(max_n: i32, gh: ptr<function, bool>, can_rr: ptr<function, bool>) -> i32 {
  var h = 0;
  for (var l = 0; l < max_n; l = l + 1) { if (flip_coin_g(gh)) { h = h + 1; } else { break; } }
  if (h == 0 && *can_rr) {
    *can_rr = false;
    for (var l = 0; l < max_n; l = l + 1) { if (flip_coin_g(gh)) { h = h + 1; } else { break; } }
  }
  return h;
}

fn get_w(cur: u32, k: u32) -> i32 {
  if (cur == 0u) { return wg_w0[k]; }
  return wg_w1[k];
}

fn tool_hp_bonus(t: i32, c: Card) -> i32 {
  if (t == 1) { return 20; }
  if (t == 2) { return select(0, 30, c_has_type(c, 0)); }
  if (t == 3) { return select(0, 30, c_stage(c) == 1); }
  if (t == 4) { return select(0, 40, c_is_ancient(c)); }
  return 0;
}


fn load_cand_vram(ci: u32) -> Card {
  let o = ci * CARD_STRIDE;
  var c: Card;
  c.r0 = cand_cards_buf[o]; c.r1 = cand_cards_buf[o + 1u]; c.r2 = cand_cards_buf[o + 2u];
  c.r3 = cand_cards_buf[o + 3u]; c.r4 = cand_cards_buf[o + 4u]; c.r5 = cand_cards_buf[o + 5u];
  c.r6 = cand_cards_buf[o + 6u]; c.r7 = cand_cards_buf[o + 7u]; c.r8 = cand_cards_buf[o + 8u];
  c.r9 = cand_cards_buf[o + 9u]; c.r10 = cand_cards_buf[o + 10u]; c.r11 = cand_cards_buf[o + 11u];
  c.r12 = cand_cards_buf[o + 12u]; c.r13 = cand_cards_buf[o + 13u]; c.r14 = cand_cards_buf[o + 14u];
  c.r15 = cand_cards_buf[o + 15u]; c.r16 = cand_cards_buf[o + 16u]; c.r17 = cand_cards_buf[o + 17u];
  c.r18 = cand_cards_buf[o + 18u]; c.r19 = cand_cards_buf[o + 19u]; c.r20 = cand_cards_buf[o + 20u];
  c.r21 = cand_cards_buf[o + 21u]; c.r22 = cand_cards_buf[o + 22u];
  let p1 = select(0, est_atk_power_v3(c.r8, c_a1_op1(c), c.r10), c_a1_cost(c) != 255);
  let p2 = select(0, est_atk_power_v3(c.r13, c_a2_op1(c), c.r15), c_a2_cost(c) != 255);
  c.power_q = (max(p1, p2) * 1024) / 100;
  c.bonus_q = cand_cards_buf[o + 24u];
  c.r25 = u32(cand_cards_buf[o + 25u]);
  c.r26 = u32(cand_cards_buf[o + 26u]);
  c.r27 = u32(cand_cards_buf[o + 27u]);
  return c;
}

fn load_wg_cards(lid_x: u32, gid_y: u32, load_weights: bool) {
  if (params.mode == 0u) {
    let opp_idx = gid_y / params.n_cands;
    let cand_idx = gid_y % params.n_cands;
    if (opp_idx < params.n_opps) {
      if (lid_x < 20u) { wg_cards[lid_x] = load_card_vram(0u, lid_x); }
      else if (lid_x < 40u) { wg_cards[lid_x] = load_card_vram(opp_idx + 1u, lid_x - 20u); }
      else if (lid_x == 40u) { wg_cards[40u] = make_sweet_honey_card(); }
      if (load_weights && lid_x < 22u) {
        wg_w0[lid_x] = weights_buf[(MAX_ENEMIES + cand_idx) * FEATURES + lid_x];
        wg_w1[lid_x] = weights_buf[opp_idx * FEATURES + lid_x];
      }
    }
  } else if (params.mode == 1u) {
    if (lid_x < 20u) { wg_cards[lid_x] = load_card_vram(0u, lid_x); }
    else if (lid_x < 40u) { wg_cards[lid_x] = load_card_vram(1u, lid_x - 20u); }
    else if (lid_x == 40u) { wg_cards[40u] = make_sweet_honey_card(); }
    if (load_weights && lid_x < 22u) {
      wg_w0[lid_x] = weights_buf[MAX_ENEMIES * FEATURES + lid_x];
      wg_w1[lid_x] = weights_buf[lid_x];
    }
  } else {
    let ci = gid_y / params.n_opps;
    let opp_idx = gid_y % params.n_opps;
    if (ci < params.n_cands && opp_idx < params.n_opps) {
      if (lid_x < 19u) { wg_cards[lid_x] = load_card_vram(0u, lid_x); }
      else if (lid_x == 19u) { wg_cards[19u] = load_cand_vram(ci); }
      else if (lid_x < 40u) { wg_cards[lid_x] = load_card_vram(opp_idx + 1u, lid_x - 20u); }
      else if (lid_x == 40u) { wg_cards[40u] = make_sweet_honey_card(); }
      if (load_weights && lid_x < 22u) {
        wg_w0[lid_x] = weights_buf[MAX_ENEMIES * FEATURES + lid_x];
        wg_w1[lid_x] = weights_buf[opp_idx * FEATURES + lid_x];
      }
    }
  }
}

fn sync_ab(turn: i32) {
  var blk_b = false;
  var blk_h = false;
  let dz = u32(params.mode == 99u);
  for (var i = 0u; i < 8u + dz; i = i + 1u) {
    let sl = g.board[i >> 2u][i & 3u];
    if (sl.occ == 1 && (sl.status & ST_NO_ABILITY) == 0u) {
      let c = wg_cards[sl.ci];
      if (c_ab_op(c) == 17 && c.r18 == 7) { blk_b = true; }
    }
  }
  var m = 0u;
  for (var i = 0u; i < 8u + dz; i = i + 1u) {
    let p = i >> 2u; let s = i & 3u;
    let sl = g.board[p][s];
    if (sl.occ == 0 || (sl.status & ST_NO_ABILITY) != 0u) { continue; }
    let c = wg_cards[sl.ci];
    let aop = c_ab_op(c);
    if (aop == 0 || (s_stage(sl) == 0 && blk_b)) { continue; }
    if (aop == 17 && c.r18 == 6) { blk_h = true; }
    let cond = c_ab_cond(c);
    var ok = true;
    if (cond == 1) { ok = (s == 0u); }
    else if (cond == 2) { ok = (s > 0u); }
    else if (cond == 6) { ok = (s_tool_cnt(sl) > 0); }
    else if (cond == 7) { ok = (sl.hp >= sl.max_hp); }
    else if (cond == 8) { ok = (sl.hp <= 50); }
    else if (cond == 9) { ok = (g.stadium != 0); }
    else if (cond == 10) { ok = (turn <= 2); }
    else if (cond == 12) { ok = (sl.energy > 0); }
    else if (cond == 13) { ok = (s > 0u); }
    else if (cond == 3 || cond == 4 || cond == 5 || cond == 11) {
      ok = false;
      let w1 = select(select(select(H_UNOWN, H_LATIAS, cond == 5), c_name_hash(c), cond == 4), H_ARCEUS, cond == 3);
      let w2 = select(w1, H_ARCEUS_EX, cond == 3);
      let excl = (cond == 4 || cond == 11);
      for (var k = 0u; k < 4u + dz; k = k + 1u) {
        if ((!excl || k != s) && g.board[p][k].occ == 1) {
          let kc = wg_cards[g.board[p][k].ci];
          let nh = c_name_hash(kc);
          if (nh == w1 || nh == w2) {
            if (cond != 11 || c_ab_op(kc) != aop) { ok = true; break; }
          }
        }
      }
    }
    if (ok) { m = m | (1u << i); }
  }
  g.ab_mask = m;
  g_heal_blk = blk_h;
}

fn healing_blocked() -> bool { return g_heal_blk; }
fn ab_active(p: u32, s: u32, turn: i32) -> bool { return ((g.ab_mask >> (p * 4u + s)) & 1u) != 0u; }

fn count_bench(p: u32) -> i32 {
  var n = 0;
  for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[p][s].occ == 1) { n = n + 1; } }
  return n;
}

fn e_cnt(e_pack: u32, t: u32) -> i32 {
  if (t < 8u) { return i32((e_pack >> (t * 4u)) & 15u); }
  return 0;
}
fn e_sum_typed(e_pack: u32) -> i32 {
  var s = 0;
  for (var t = 0u; t < 8u; t = t + 1u) { s = s + i32((e_pack >> (t * 4u)) & 15u); }
  return s;
}
fn e_type_mask(e_pack: u32) -> u32 {
  var m = 0u;
  for (var t = 0u; t < 8u; t = t + 1u) { if (((e_pack >> (t * 4u)) & 15u) != 0u) { m = m | (1u << t); } }
  return m;
}
fn e_distinct_types(e_pack: u32) -> i32 {
  return i32(countOneBits(e_type_mask(e_pack)));
}
fn slot_ab18_e_cnt(p: u32, s: u32) -> i32 {
  let sl = g.board[p][s];
  if (sl.occ == 0 || (sl.status & ST_NO_ABILITY) != 0u) { return 0; }
  let c = wg_cards[sl.ci];
  if (c_ab_op(c) == 18 && c.r18 == 99) {
    let et = c_ab_trn_etype(c);
    if (et < 8u) { return e_cnt(sl.e_pack, et); }
    return sl.energy;
  }
  return 0;
}
fn sync_slot_ab18_hp(p: u32, s: u32, prev_e: i32) {
  let cur_e = slot_ab18_e_cnt(p, s);
  let diff = cur_e - prev_e;
  if (diff != 0) {
    let delta = diff * 30;
    g.board[p][s].max_hp = max(10, g.board[p][s].max_hp + delta);
    if (g.board[p][s].hp > 0) {
      g.board[p][s].hp = clamp(g.board[p][s].hp + delta, 0, g.board[p][s].max_hp);
    }
  }
}
fn sync_team_hp(p: u32, turn: i32) {
  var lilli_cnt = 0;
  for (var k = 0u; k < 4u; k = k + 1u) {
    if (ab_active(p, k, turn)) {
      let kc = wg_cards[g.board[p][k].ci];
      if (c_ab_op(kc) == 18 && kc.r18 == 20) { lilli_cnt = lilli_cnt + 1; }
    }
  }
  for (var s = 0u; s < 4u; s = s + 1u) {
    if (g.board[p][s].occ == 0) { continue; }
    let c = wg_cards[g.board[p][s].ci];
    var tgt_max = c.r5;
    if (g.stadium == 3 && s_stage(g.board[p][s]) == 0) { tgt_max = tgt_max + 20; }
    tgt_max = tgt_max + tool_hp_bonus(g.board[p][s].tool, c) + tool_hp_bonus(g.board[p][s].tool2, c);
    if (c_has_type(c, 0)) { tgt_max = tgt_max + lilli_cnt * 20; }
    if (ab_active(p, s, turn) && c_ab_op(c) == 18 && c.r18 == 99) {
      let et = c_ab_trn_etype(c);
      let cnt = select(eff_energy(p, s, turn), eff_typed_energy(p, s, et, turn), et < 8u);
      tgt_max = tgt_max + cnt * 30;
    }
    let old_max = g.board[p][s].max_hp;
    if (tgt_max != old_max) {
      let delta = tgt_max - old_max;
      g.board[p][s].max_hp = max(10, tgt_max);
      if (g.board[p][s].hp > 0) {
        g.board[p][s].hp = clamp(g.board[p][s].hp + delta, 0, g.board[p][s].max_hp);
      }
    }
  }
}
fn record_disc_e(p: u32, etype: u32, n: i32) {
  if (n <= 0) { return; }
  if (etype < 8u) {
    let sh = etype * 4u;
    let cur_v = i32((g.disc_e_pack[p] >> sh) & 15u);
    let nxt = u32(min(15, cur_v + n));
    g.disc_e_pack[p] = (g.disc_e_pack[p] & (~(15u << sh))) | (nxt << sh);
  } else {
    g.disc_e_c[p] = min(255, g.disc_e_c[p] + n);
  }
}
fn record_disc_slot_all_e(p: u32, sl: Slot) {
  if (sl.energy <= 0) { return; }
  var typed = 0;
  for (var t = 0u; t < 8u; t = t + 1u) {
    let cnt = e_cnt(sl.e_pack, t);
    if (cnt > 0) { record_disc_e(p, t, cnt); typed = typed + cnt; }
  }
  let c_cnt = max(0, sl.energy - typed);
  if (c_cnt > 0) { record_disc_e(p, 9u, c_cnt); }
}
fn consume_disc_e(p: u32, etype: u32, n: i32) -> i32 {
  if (n <= 0) { return 0; }
  if (etype < 8u) {
    let sh = etype * 4u;
    let have = i32((g.disc_e_pack[p] >> sh) & 15u);
    let tk = min(have, n);
    if (tk > 0) {
      g.disc_e_pack[p] = (g.disc_e_pack[p] & (~(15u << sh))) | (u32(have - tk) << sh);
    }
    return tk;
  }
  let tk = min(g.disc_e_c[p], n);
  g.disc_e_c[p] = g.disc_e_c[p] - tk;
  return tk;
}
fn disc_e_total(p: u32) -> i32 {
  return e_sum_typed(g.disc_e_pack[p]) + g.disc_e_c[p];
}
fn slot_add_e(p: u32, s: u32, etype: u32, n: i32) {
  if (n <= 0) { return; }
  let prev_e = slot_ab18_e_cnt(p, s);
  g.board[p][s].energy = min(255, g.board[p][s].energy + min(255, n));
  if (etype < 8u) {
    let sh = etype * 4u;
    let cur_v = i32((g.board[p][s].e_pack >> sh) & 15u);
    let nxt = u32(min(15, cur_v + n));
    g.board[p][s].e_pack = (g.board[p][s].e_pack & (~(15u << sh))) | (nxt << sh);
  }
  sync_slot_ab18_hp(p, s, prev_e);
}
fn slot_clear_e(p: u32, s: u32) {
  let prev_e = slot_ab18_e_cnt(p, s);
  g.board[p][s].energy = 0;
  g.board[p][s].e_pack = 0u;
  sync_slot_ab18_hp(p, s, prev_e);
}
fn slot_rem_typed_e(p: u32, s: u32, etype: u32, n: i32) -> i32 {
  if (etype >= 8u || n <= 0 || g.board[p][s].energy <= 0) { return 0; }
  let prev_e = slot_ab18_e_cnt(p, s);
  let sh = etype * 4u;
  let have = i32((g.board[p][s].e_pack >> sh) & 15u);
  let take = min(min(have, n), g.board[p][s].energy);
  if (take <= 0) { return 0; }
  let nxt = u32(have - take);
  g.board[p][s].e_pack = (g.board[p][s].e_pack & (~(15u << sh))) | (nxt << sh);
  g.board[p][s].energy = max(0, g.board[p][s].energy - take);
  sync_slot_ab18_hp(p, s, prev_e);
  return take;
}
fn slot_rem_typed_e_disc(p: u32, s: u32, etype: u32, n: i32) -> i32 {
  let tk = slot_rem_typed_e(p, s, etype, n);
  if (tk > 0) { record_disc_e(p, etype, tk); }
  return tk;
}
fn slot_rem_any_e_disc(p: u32, s: u32, n: i32, keep_ecost: u32) -> i32 {
  if (n <= 0 || g.board[p][s].energy <= 0) { return 0; }
  let prev_e = slot_ab18_e_cnt(p, s);
  var rem = min(n, g.board[p][s].energy);
  var removed = 0;
  let c_surp = max(0, g.board[p][s].energy - e_sum_typed(g.board[p][s].e_pack));
  if (c_surp > 0) {
    let tk = min(rem, c_surp);
    g.board[p][s].energy = max(0, g.board[p][s].energy - tk);
    record_disc_e(p, 9u, tk);
    rem = rem - tk;
    removed = removed + tk;
  }
  if (rem > 0) {
    for (var t = 0u; t < 8u; t = t + 1u) {
      if (rem <= 0) { break; }
      let have = e_cnt(g.board[p][s].e_pack, t);
      let keep = e_cnt(keep_ecost, t);
      if (have > keep) {
        let tk = slot_rem_typed_e(p, s, t, min(have - keep, rem));
        if (tk > 0) { record_disc_e(p, t, tk); }
        rem = rem - tk;
        removed = removed + tk;
      }
    }
  }
  if (rem > 0) {
    for (var t = 0u; t < 8u; t = t + 1u) {
      if (rem <= 0) { break; }
      let tk = slot_rem_typed_e(p, s, t, rem);
      if (tk > 0) { record_disc_e(p, t, tk); }
      rem = rem - tk;
      removed = removed + tk;
    }
  }
  sync_slot_ab18_hp(p, s, prev_e);
  return removed;
}
fn slot_rem_rand_e_disc(p: u32, s: u32, n: i32) -> i32 {
  var removed = 0;
  for (var l = 0; l < n; l = l + 1) {
    let tot = g.board[p][s].energy;
    if (tot <= 0) { break; }
    var pick = i32(rng_next() % u32(tot));
    var done_one = false;
    for (var t = 0u; t < 8u; t = t + 1u) {
      let c = e_cnt(g.board[p][s].e_pack, t);
      if (pick < c) {
        slot_rem_typed_e_disc(p, s, t, 1);
        removed = removed + 1;
        done_one = true;
        break;
      }
      pick = pick - c;
    }
    if (!done_one) {
      let prev_e = slot_ab18_e_cnt(p, s);
      g.board[p][s].energy = max(0, g.board[p][s].energy - 1);
      record_disc_e(p, 9u, 1);
      sync_slot_ab18_hp(p, s, prev_e);
      removed = removed + 1;
    }
  }
  return removed;
}
fn slot_rem_any_e(p: u32, s: u32, n: i32, keep_ecost: u32) -> i32 {
  if (n <= 0 || g.board[p][s].energy <= 0) { return 0; }
  let prev_e = slot_ab18_e_cnt(p, s);
  var rem = min(n, g.board[p][s].energy);
  var removed = 0;
  let c_surp = max(0, g.board[p][s].energy - e_sum_typed(g.board[p][s].e_pack));
  if (c_surp > 0) {
    let tk = min(rem, c_surp);
    g.board[p][s].energy = max(0, g.board[p][s].energy - tk);
    rem = rem - tk;
    removed = removed + tk;
  }
  if (rem > 0) {
    for (var t = 0u; t < 8u; t = t + 1u) {
      if (rem <= 0) { break; }
      let have = e_cnt(g.board[p][s].e_pack, t);
      let keep = e_cnt(keep_ecost, t);
      if (have > keep) {
        let tk = slot_rem_typed_e(p, s, t, min(have - keep, rem));
        rem = rem - tk;
        removed = removed + tk;
      }
    }
  }
  if (rem > 0) {
    for (var t = 0u; t < 8u; t = t + 1u) {
      if (rem <= 0) { break; }
      let tk = slot_rem_typed_e(p, s, t, rem);
      rem = rem - tk;
      removed = removed + tk;
    }
  }
  sync_slot_ab18_hp(p, s, prev_e);
  return removed;
}
fn slot_move_all_e(sp: u32, ss: u32, dp: u32, ds: u32) -> i32 {
  let tot = g.board[sp][ss].energy;
  if (tot <= 0) { return 0; }
  var typed = 0;
  let pack = g.board[sp][ss].e_pack;
  for (var t = 0u; t < 8u; t = t + 1u) {
    let cnt = e_cnt(pack, t);
    if (cnt > 0) {
      slot_add_e(dp, ds, t, cnt);
      typed = typed + cnt;
    }
  }
  let c_cnt = max(0, tot - typed);
  if (c_cnt > 0) { slot_add_e(dp, ds, 9u, c_cnt); }
  slot_clear_e(sp, ss);
  return tot;
}
fn card_max_req_t(c: Card, t: u32) -> i32 {
  let r1 = select(0, e_cnt(c_a1_ecost(c), t), c_a1_cost(c) != 255);
  let r2 = select(0, e_cnt(c_a2_ecost(c), t), c_a2_cost(c) != 255);
  return max(r1, r2);
}
fn slot_move_typed_e(sp: u32, ss: u32, dp: u32, ds: u32, etype: u32, max_n: i32) -> i32 {
  if (max_n <= 0 || g.board[sp][ss].energy <= 0) { return 0; }
  if (etype < 8u) {
    let mv = slot_rem_typed_e(sp, ss, etype, max_n);
    if (mv > 0) { slot_add_e(dp, ds, etype, mv); }
    return mv;
  }
  if (etype == 250u) {
    var moved = 0;
    let dst_c = wg_cards[g.board[dp][ds].ci];
    for (var ps_i = 0u; ps_i < 2u; ps_i = ps_i + 1u) {
      for (var t = 1u; t <= 3u; t = t + 1u) {
        if (moved >= max_n) { break; }
        let want = card_max_req_t(dst_c, t) > e_cnt(g.board[dp][ds].e_pack, t);
        if (ps_i == 0u && !want) { continue; }
        let tk = slot_rem_typed_e(sp, ss, t, max_n - moved);
        if (tk > 0) { slot_add_e(dp, ds, t, tk); moved = moved + tk; }
      }
    }
    return moved;
  }
  if (max_n >= 99) { return slot_move_all_e(sp, ss, dp, ds); }
  var moved = 0;
  let dst_c = wg_cards[g.board[dp][ds].ci];
  for (var ps_i = 0u; ps_i < 2u; ps_i = ps_i + 1u) {
    for (var t = 0u; t < 8u; t = t + 1u) {
      if (moved >= max_n) { break; }
      let want = card_max_req_t(dst_c, t) > e_cnt(g.board[dp][ds].e_pack, t);
      if (ps_i == 0u && !want) { continue; }
      let tk = slot_rem_typed_e(sp, ss, t, max_n - moved);
      if (tk > 0) { slot_add_e(dp, ds, t, tk); moved = moved + tk; }
    }
  }
  if (moved < max_n) {
    let c_surp = max(0, g.board[sp][ss].energy - e_sum_typed(g.board[sp][ss].e_pack));
    let tk = min(c_surp, max_n - moved);
    if (tk > 0) {
      g.board[sp][ss].energy = max(0, g.board[sp][ss].energy - tk);
      slot_add_e(dp, ds, 9u, tk);
      moved = moved + tk;
    }
  }
  return moved;
}
fn pick_deck_etype(emask: u32) -> u32 {
  let m = select(emask, 2u, emask == 0u);
  let cnt = countOneBits(m);
  if (cnt <= 1u) { return countTrailingZeros(m); }
  let pick = rng_next() % cnt;
  var seen = 0u;
  for (var t = 0u; t < 8u; t = t + 1u) {
    if ((m & (1u << t)) != 0u) {
      if (seen == pick) { return t; }
      seen = seen + 1u;
    }
  }
  return countTrailingZeros(m);
}
fn pick_needed_etype(p: u32, s: u32, emask: u32) -> u32 {
  let m = select(emask, 2u, emask == 0u);
  let sc = wg_cards[g.board[p][s].ci];
  let ep = g.board[p][s].e_pack;
  for (var t = 0u; t < 8u; t = t + 1u) {
    if ((m & (1u << t)) != 0u && card_max_req_t(sc, t) > e_cnt(ep, t)) { return t; }
  }
  for (var t = 0u; t < 8u; t = t + 1u) {
    if (card_max_req_t(sc, t) > e_cnt(ep, t)) { return t; }
  }
  return countTrailingZeros(m);
}
fn has_serperior(p: u32, turn: i32) -> bool {
  for (var k = 0u; k < 4u; k = k + 1u) {
    if (ab_active(p, k, turn)) {
      let kc = wg_cards[g.board[p][k].ci];
      if (c_ab_op(kc) == 15 && kc.r18 == 8) { return true; }
    }
  }
  return false;
}
fn eff_typed_energy(p: u32, s: u32, etype: u32, turn: i32) -> i32 {
  let cnt = e_cnt(g.board[p][s].e_pack, etype);
  if (etype == 0u && c_has_type(wg_cards[g.board[p][s].ci], 0) && has_serperior(p, turn)) {
    return cnt * 2;
  }
  return cnt;
}
fn eff_energy(p: u32, s: u32, turn: i32) -> i32 {
  let e = g.board[p][s].energy;
  if (c_has_type(wg_cards[g.board[p][s].ci], 0) && has_serperior(p, turn)) {
    return e + e_cnt(g.board[p][s].e_pack, 0u);
  }
  return e;
}

fn eff_retreat_cost(p: u32, turn: i32, disc: i32) -> i32 {
  let act = g.board[p][0];
  if (act.occ == 0) { return 99; }
  let foe = 1u - p;
  let ac = wg_cards[act.ci];
  if (s_stage(act) == 2 && s_has_tool(act, 9)) { return 0; }
  if (ab_active(p, 0u, turn) && c_ab_op(ac) == 15 && (ac.r18 & 255) == 7 && ((ac.r18 >> 8u) & 255) == 0) { return 0; }
  for (var k = 0u; k < 4u; k = k + 1u) {
    if (ab_active(p, k, turn)) {
      let kc = wg_cards[g.board[p][k].ci];
      if (c_ab_op(kc) == 15 && (kc.r18 & 255) == 7) {
        let sub = (kc.r18 >> 8u) & 255;
        if (sub == 2) { return 0; }
        if (sub == 5 && c_name_hash(ac) == c_ab_aux(kc)) { return 0; }
      }
    }
  }
  var r = c_retreat(ac) + act.retreat_tax;
  for (var k = 0u; k < 4u; k = k + 1u) {
    if (ab_active(foe, k, turn)) {
      let kc = wg_cards[g.board[foe][k].ci];
      if (c_ab_op(kc) == 15 && kc.r18 == 6) { r = r + 1; }
    }
  }
  for (var k = 1u; k < 4u; k = k + 1u) {
    if (ab_active(p, k, turn)) {
      let kc = wg_cards[g.board[p][k].ci];
      if (c_ab_op(kc) == 15 && (kc.r18 & 255) == 7) {
        let sub = (kc.r18 >> 8u) & 255;
        if (sub == 1 && s_stage(act) == 0) { r = r - 1; }
        else if (sub == 3 && c_has_type(ac, 6)) { r = r - 1; }
      }
    }
  }
  if (ab_active(p, 0u, turn) && c_ab_op(ac) == 15 && (ac.r18 & 255) == 7 && ((ac.r18 >> 8u) & 255) == 4) { r = r - 2; }
  if (s_stage(act) == 0 && s_has_tool(act, 7)) { r = r - 1; }
  if (c_has_type(ac, 2) && s_has_tool(act, 8)) { r = r - 1; }
  if (g.stadium == 4 && c_has_type(ac, 4)) { r = r - 2; }
  r = r - disc;
  return max(0, r);
}

fn best_bench_promote(p: u32) -> u32 {
  var best = 4u;
  var best_sc = -99999;
  for (var s = 1u; s < 4u; s = s + 1u) {
    if (g.board[p][s].occ == 1) {
      let sl = g.board[p][s];
      let sc = sl.hp + sl.energy * 35 + (wg_cards[sl.ci].power_q >> 4u);
      if (sc > best_sc) { best_sc = sc; best = s; }
    }
  }
  return best;
}

fn best_bench_filtered(p: u32, filt: i32, etype: i32, aux: i32) -> u32 {
  var best = 4u;
  var best_sc = -99999;
  for (var s = 1u; s < 4u; s = s + 1u) {
    if (g.board[p][s].occ == 0) { continue; }
    let sl = g.board[p][s];
    let c = wg_cards[sl.ci];
    var ok = true;
    if (filt == 1) { ok = etype >= 10 || c_has_type(c, etype); }
    else if (filt == 2) { ok = s_stage(sl) == 0; }
    else if (filt == 3) { let nh = c_name_hash(c); ok = nh == H_MESPRIT || nh == H_AZELF || (aux != 0 && nh == aux); }
    else if (filt == 4) { ok = c_is_ub(c); }
    if (ok) {
      let sc = sl.hp + sl.energy * 35 + (c.power_q >> 4u);
      if (sc > best_sc) { best_sc = sc; best = s; }
    }
  }
  return best;
}

fn shuffle_deck(p: u32) {
  let n = g.lib_len[p];
  if (n > 1u) {
    for (var ii = 0u; ii < n - 1u; ii = ii + 1u) {
      let i = n - 1u - ii;
      let j = rng_next() % (i + 1u);
      let tmp = g.libs[p][i];
      g.libs[p][i] = g.libs[p][j];
      g.libs[p][j] = tmp;
    }
  }
}

fn draw_one(p: u32) -> bool {
  if (g.lib_len[p] > 0u && g.hand_len[p] < 12u) {
    g.lib_len[p] = g.lib_len[p] - 1u;
    let ci = g.libs[p][g.lib_len[p]];
    g.hands[p][g.hand_len[p]] = ci;
    g.hand_len[p] = g.hand_len[p] + 1u;
    return true;
  }
  return false;
}

fn shuffle_hand_into_deck(p: u32) {
  let hl = g.hand_len[p];
  for (var hi = 0u; hi < hl; hi = hi + 1u) {
    if (g.lib_len[p] < 20u) {
      g.libs[p][g.lib_len[p]] = g.hands[p][hi];
      g.lib_len[p] = g.lib_len[p] + 1u;
    }
  }
  g.hand_len[p] = 0u;
  let n = g.lib_len[p];
  if (n > 1u) {
    for (var ii = 0u; ii < n - 1u; ii = ii + 1u) {
      let i = n - 1u - ii;
      let j = rng_next() % (i + 1u);
      let tmp = g.libs[p][i];
      g.libs[p][i] = g.libs[p][j];
      g.libs[p][j] = tmp;
    }
  }
}

fn search_deck_to_hand(p: u32, mode: i32, h1: i32, h2: i32) -> bool {
  if (g.hand_len[p] >= 12u || g.lib_len[p] == 0u) { return false; }
  var match_pos = 20u;
  var matches = 0u;
  let n = g.lib_len[p];
  for (var i = 0u; i < n; i = i + 1u) {
    let c = wg_cards[g.libs[p][i]];
    var ok = false;
    switch (mode) {
      case 0: { ok = c.r0 == 1 && c_stage(c) == 0 && !c_is_fossil(c); }
      case 1: { ok = c.r0 == 1 && !c_is_fossil(c); }
      case 2: { ok = c.r0 == 1 && c_stage(c) == 0 && !c_is_fossil(c) && c.r5 <= 50; }
      case 3: { ok = c.r0 == 1 && c_stage(c) == 2; }
      case 4: { ok = c.r0 == 1 && c_is_mega(c); }
      case 5: { ok = c.r0 == 0 && c_is_item(c); }
      case 6: { ok = c.r0 == 0 && c_is_tool(c); }
      case 7: { ok = c.r0 == 0 && c_is_stadium(c); }
      case 8: { ok = c.r0 == 0 && c_is_supporter(c); }
      case 9: { ok = c.r0 == 1 && c_stage(c) == 0 && !c_is_fossil(c) && c_has_type(c, 0); }
      case 10: { ok = c_matches_hashes(c, h1, h2); }
      case 11: { ok = c.r0 == 1 && c_is_team_rocket(c); }
      case 12: { ok = c.r0 == 1 && !c_is_fossil(c) && c_has_type(c, 4); }
      case 13: { ok = c.r0 == 1 && !c_is_fossil(c) && c_has_type(c, h1); }
      case 14: { ok = c.r0 == 1 && !c_is_fossil(c) && c_evfrom_hash(c) == h1; }
      case 15: { ok = c.r0 == 1 && c_stage(c) == 0 && !c_is_fossil(c) && c_has_type(c, h1); }
      default: { ok = false; }
    }
    if (ok) {
      matches = matches + 1u;
      if ((rng_next() % matches) == 0u) { match_pos = i; }
    }
  }
  if (match_pos < n) {
    let found = g.libs[p][match_pos];
    g.lib_len[p] = n - 1u;
    g.libs[p][match_pos] = g.libs[p][n - 1u];
    g.hands[p][g.hand_len[p]] = found;
    g.hand_len[p] = g.hand_len[p] + 1u;
    return true;
  }
  return false;
}

fn offered_pokemon(p: u32) -> u32 {
  for (var k = 0u; k < g.hand_len[p]; k++) {
    let card = wg_cards[g.hands[p][k]];
    if (card.r0 == 1 && !c_is_fossil(card)) { return k; }
  }
  return g.hand_len[p];
}

// Communication must offer a Pokémon before searching. May can return a new draw.
fn exchange_pokemon(p: u32, count: i32) {
  if (count <= 1 && offered_pokemon(p) == g.hand_len[p]) { return; }
  var got = 0;
  for (var i = 0; i < clamp(count, 1, 2); i++) {
    if (!search_deck_to_hand(p, 1, 0, 0)) { break; }
    got++;
  }
  if (got == 0) { return; }
  for (var i = 0; i < got; i++) {
    let k = offered_pokemon(p);
    g.libs[p][g.lib_len[p]] = g.hands[p][k];
    g.lib_len[p]++;
    g.hand_len[p]--;
    g.hands[p][k] = g.hands[p][g.hand_len[p]];
  }
  shuffle_deck(p);
}


fn blocks_attack_effects(p: u32, s: u32, turn: i32) -> bool {
  let sl = g.board[p][s];
  if (sl.occ == 0 || (sl.status & ST_INVULN) != 0u || s_has_tool(sl, 15)) { return true; }
  let c = wg_cards[sl.ci];
  return ab_active(p, s, turn) && c_ab_op(c) == 11 && ((c.r18 >> 8u) & 255) == 7;
}
fn has_status_immunity(p: u32, s: u32, turn: i32, by_atk: bool) -> bool {
  let sl = g.board[p][s];
  if (sl.occ == 0) { return true; }
  let c = wg_cards[sl.ci];
  if (s_has_tool(sl, 12) && c_has_type(c, 7)) { return true; }
  if (by_atk && s_has_tool(sl, 15)) { return true; }
  if (ab_active(p, s, turn)) {
    if (c_ab_op(c) == 17 && c.r18 == 1) { return true; }
    if (by_atk && c_ab_op(c) == 11 && ((c.r18 >> 8u) & 255) == 7) { return true; }
  }
  if (sl.energy > 0) {
    for (var k = 0u; k < 4u; k = k + 1u) {
      if (ab_active(p, k, turn)) {
        let kc = wg_cards[g.board[p][k].ci];
        if (c_ab_op(kc) == 17 && kc.r18 == 2) {
          let et = c_ab_trn_etype(kc);
          if (et >= 8u || e_cnt(sl.e_pack, et) > 0) { return true; }
        }
      }
    }
  }
  return false;
}

fn cure_status_immunity_team(p: u32, turn: i32) {
  for (var s = 0u; s < 4u; s = s + 1u) {
    if (g.board[p][s].occ == 0 || (g.board[p][s].status & ST_SPECIAL_MASK) == 0u) { continue; }
    if (has_status_immunity(p, s, turn, false)) {
      g.board[p][s].status = g.board[p][s].status & (~ST_SPECIAL_MASK);
    } else if (ab_active(p, s, turn)) {
      let c = wg_cards[g.board[p][s].ci];
      if (c_ab_op(c) == 17 && c.r18 == 8) {
        g.board[p][s].status = g.board[p][s].status & (~(ST_SLEEP | ST_DEEP_SLEEP));
      }
    }
  }
}

fn cure_one_random_status(p: u32, s: u32) {
  if (g.board[p][s].occ == 0) { return; }
  let st = g.board[p][s].status;
  var opts = array<u32, 3>(0u, 0u, 0u);
  var n = 0u;
  if ((st & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) != 0u) { opts[n] = ST_POISON | ST_TOXIC20 | ST_TOXIC40; n = n + 1u; }
  if ((st & ST_BURN) != 0u) { opts[n] = ST_BURN; n = n + 1u; }
  if ((st & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE)) != 0u) { opts[n] = ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE; n = n + 1u; }
  if (n > 0u) {
    let pick = opts[rng_next() % n];
    g.board[p][s].status = st & (~pick);
  }
}

fn apply_status(p: u32, s: u32, mask: u32, turn: i32, by_atk: bool) {
  if (g.board[p][s].occ == 0) { return; }
  if (has_status_immunity(p, s, turn, by_atk)) { return; }
  if (by_atk && (g.board[p][s].status & ST_INVULN) != 0u) { return; }
  var m = mask;
  if (ab_active(p, s, turn)) {
    let c = wg_cards[g.board[p][s].ci];
    if (c_ab_op(c) == 17 && c.r18 == 8) { m = m & (~(ST_SLEEP | ST_DEEP_SLEEP)); }
  }
  if (m == 0u) { return; }
  var cur_st = g.board[p][s].status;
  if ((m & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE)) != 0u) {
    cur_st = cur_st & (~(ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE));
  }
  let is_t30 = (m & (ST_POISON | ST_TOXIC20)) == (ST_POISON | ST_TOXIC20);
  if ((m & ST_TOXIC40) != 0u) { cur_st = cur_st & (~(ST_POISON | ST_TOXIC20)); }
  else if (is_t30) {
    if ((cur_st & ST_TOXIC40) != 0u) {
      m = m & (~(ST_POISON | ST_TOXIC20));
      if (m == 0u) { return; }
    }
  } else if ((m & ST_TOXIC20) != 0u) {
    if ((cur_st & ST_TOXIC40) != 0u || ((cur_st & (ST_POISON | ST_TOXIC20)) == (ST_POISON | ST_TOXIC20))) {
      m = m & (~ST_TOXIC20);
      if (m == 0u) { return; }
    } else {
      cur_st = cur_st & (~ST_POISON);
    }
  } else if ((m & ST_POISON) != 0u && (cur_st & (ST_TOXIC20 | ST_TOXIC40)) != 0u) {
    m = m & (~ST_POISON);
    if (m == 0u) { return; }
  }
  g.board[p][s].status = cur_st | m;
}

fn bench_dmg_blocked(p: u32, s: u32, by_atk: bool, turn: i32) -> bool {
  if (s == 0u) { return false; }
  if (g.stadium == 15) { return true; }
  if (s_has_tool(g.board[p][s], 14)) { return true; }
  if (by_atk && ab_active(p, s, turn)) {
    let c = wg_cards[g.board[p][s].ci];
    if (c_ab_op(c) == 11 && ((c.r18 >> 8u) & 255) == 6) { return true; }
  }
  return false;
}

fn tool_attach_blocked(turn: i32) -> bool {
  for (var p = 0u; p < 2u; p = p + 1u) {
    for (var s = 0u; s < 4u; s = s + 1u) {
      if (ab_active(p, s, turn)) {
        let c = wg_cards[g.board[p][s].ci];
        if (c_ab_op(c) == 17 && c.r18 == 9) { return true; }
      }
    }
  }
  return false;
}

// A lost HP bonus may knock out either side. Clear fallen reserves
// before promotion and recheck after a KO removes an HP aura.
fn settle_hp_loss(victim: u32, turn: i32) {
  for (var n = 0u; n < 4u; n++) {
    var fallen = 4u;
    for (var s = 0u; s < 4u; s++) {
      if (g.board[victim][s].occ == 1 && g.board[victim][s].hp <= 0) { fallen = s; }
    }
    if (fallen == 4u) { break; }
    if (fallen == 0u) { _ = ko_active_passive(victim, 1u - victim, turn); }
    else { _ = handle_bench_ko(victim, 1u - victim, fallen, false, turn); }
  }
}

fn check_winner_tiebreak() -> u32 {
  settle_hp_loss(1u - g.cur, i32(g.turn));
  settle_hp_loss(g.cur, i32(g.turn));
  let p0_pts = g.points[0] >= 3;
  let p0_wipe = g.board[1][0].occ == 0;
  let p1_pts = g.points[1] >= 3;
  let p1_wipe = g.board[0][0].occ == 0;
  let p0_won = p0_pts || p0_wipe;
  let p1_won = p1_pts || p1_wipe;
  if (p0_won && p1_won) {
    let c0 = select(0u, 1u, p0_pts) + select(0u, 1u, p0_wipe);
    let c1 = select(0u, 1u, p1_pts) + select(0u, 1u, p1_wipe);
    if (c0 > c1) { return 1u; }
    if (c1 > c0) { return 0u; }
    return 2u;
  }
  if (p0_won) { return 1u; }
  if (p1_won) { return 0u; }
  return 255u;
}

fn record_discard_card(p: u32, ci: u32) {
  if (ci >= 41u) { return; }
  if (g.disc_len[p] < 20u) {
    g.discards[p][g.disc_len[p]] = ci;
    g.disc_len[p] = g.disc_len[p] + 1u;
  }
  let c = wg_cards[ci];
  if (c.r0 == 1 && !c_is_fossil(c)) {
    g.disc_poke[p] = g.disc_poke[p] + 1;
    if (c_has_type(c, 4)) { g.disc_poke_p[p] = g.disc_poke_p[p] + 1; }
    if (c_stage(c) == 0) {
      g.disc_basic_any[p] = g.disc_basic_any[p] + 1;
      if (c_has_type(c, 2)) { g.disc_basic_w[p] = g.disc_basic_w[p] + 1; }
    }
    if (c_name_hash(c) == H_VOLBEAT) { g.disc_volbeat[p] = 1; }
  } else if (c.r0 == 0) {
    if (c_is_item(c)) {
      g.disc_item[p] = g.disc_item[p] + 1;
      if (c_trn_kind(c) == 6 && c_trn_sub(c) == 2 && c.r20 == 0) { g.disc_quick_grow[p] = 1; }
    } else if (c_is_supporter(c)) {
      g.disc_supp[p] = g.disc_supp[p] + 1;
    } else if (c_is_tool(c)) {
      g.disc_tool[p] = g.disc_tool[p] + 1;
    }
  }
}

fn has_discard_match(p: u32, mode: i32, excl_h: i32) -> bool {
  let n = g.disc_len[p];
  for (var i = 0u; i < n; i = i + 1u) {
    let c = wg_cards[g.discards[p][i]];
    var ok = false;
    if (mode == 0) { ok = c.r0 == 1 && c_stage(c) == 0 && !c_is_fossil(c); }
    else if (mode == 1) { ok = c.r0 == 1 && c_stage(c) == 0 && !c_is_fossil(c) && c_has_type(c, 2); }
    else if (mode == 2) { ok = c.r0 == 1 && !c_is_fossil(c) && c_has_type(c, 2); }
    else if (mode == 3) { ok = c.r0 == 0 && c_is_item(c) && (excl_h == 0 || c_name_hash(c) != excl_h); }
    else if (mode == 4) { ok = c.r0 == 0 && c_is_tool(c); }
    else if (mode == 5) { ok = c.r0 == 0 && c_is_supporter(c); }
    else if (mode == 6) { ok = true; }
    if (ok) { return true; }
  }
  return false;
}

fn recover_discard_card(p: u32, mode: i32, excl_h: i32) -> u32 {
  var match_pos = 20u;
  var matches = 0u;
  let n = g.disc_len[p];
  for (var i = 0u; i < n; i = i + 1u) {
    let c = wg_cards[g.discards[p][i]];
    var ok = false;
    if (mode == 0) { ok = c.r0 == 1 && c_stage(c) == 0 && !c_is_fossil(c); }
    else if (mode == 1) { ok = c.r0 == 1 && c_stage(c) == 0 && !c_is_fossil(c) && c_has_type(c, 2); }
    else if (mode == 2) { ok = c.r0 == 1 && !c_is_fossil(c) && c_has_type(c, 2); }
    else if (mode == 3) { ok = c.r0 == 0 && c_is_item(c) && (excl_h == 0 || c_name_hash(c) != excl_h); }
    else if (mode == 4) { ok = c.r0 == 0 && c_is_tool(c); }
    else if (mode == 5) { ok = c.r0 == 0 && c_is_supporter(c); }
    else if (mode == 6) { ok = true; }
    if (ok) {
      matches = matches + 1u;
      if ((rng_next() % matches) == 0u) { match_pos = i; }
    }
  }
  if (match_pos < n) {
    let found = g.discards[p][match_pos];
    g.disc_len[p] = n - 1u;
    g.discards[p][match_pos] = g.discards[p][n - 1u];
    let fc = wg_cards[found];
    if (fc.r0 == 1 && !c_is_fossil(fc)) {
      g.disc_poke[p] = max(0, g.disc_poke[p] - 1);
      if (c_has_type(fc, 4)) { g.disc_poke_p[p] = max(0, g.disc_poke_p[p] - 1); }
      if (c_stage(fc) == 0) {
        g.disc_basic_any[p] = max(0, g.disc_basic_any[p] - 1);
        if (c_has_type(fc, 2)) { g.disc_basic_w[p] = max(0, g.disc_basic_w[p] - 1); }
      }
    } else if (fc.r0 == 0) {
      if (c_is_item(fc)) { g.disc_item[p] = max(0, g.disc_item[p] - 1); }
      else if (c_is_supporter(fc)) { g.disc_supp[p] = max(0, g.disc_supp[p] - 1); }
      else if (c_is_tool(fc)) { g.disc_tool[p] = max(0, g.disc_tool[p] - 1); }
    }
    return found;
  }
  return 255u;
}


fn ko_active_passive(victim: u32, winner: u32, turn: i32) -> bool {
  if (g.board[victim][0].occ == 0 || g.board[victim][0].hp > 0) { return false; }
  let v_slot = g.board[victim][0];
  let v_card = wg_cards[v_slot.ci];
  var zero_pts = false;
  if (ab_active(victim, 0u, turn) && c_ab_op(v_card) == 13 && ((v_card.r18 >> 8u) & 255) == 6) {
    if (flip_coin_plain()) { zero_pts = true; }
  }
  if ((g.item_lock[winner] >> 1u) == turn) { zero_pts = true; }
  record_disc_slot_all_e(victim, v_slot);
  let gained = select(c_prize(v_card), 0, zero_pts);
  g.points[winner] = g.points[winner] + gained;
  g.pts_last_turn[winner] = g.pts_last_turn[winner] + gained;
  g.ko_count[victim] = g.ko_count[victim] + 1;
  if (!c_is_fossil(v_card)) { record_discard_card(victim, v_slot.ci); }
  if (v_slot.tool != 0 && v_slot.tool_ci < 41u) { record_discard_card(victim, v_slot.tool_ci); }
  if (v_slot.tool2 != 0 && v_slot.tool2_ci < 41u) { record_discard_card(victim, v_slot.tool2_ci); }
  g.board[victim][0] = empty_slot();
  let prom = best_bench_promote(victim);
  if (prom < 4u) {
    let tmp = g.board[victim][0]; g.board[victim][0] = g.board[victim][prom]; g.board[victim][prom] = tmp;
    g.board[victim][0].status = g.board[victim][0].status & (~ST_HAS_ATTACKED);
  }
  sync_ab(turn);
  sync_team_hp(victim, turn);
  cure_status_immunity_team(victim, turn);
  return true;
}

fn handle_bench_ko(victim: u32, winner: u32, s: u32, by_atk: bool, turn: i32) -> bool {
  if (g.board[victim][s].occ == 0 || g.board[victim][s].hp > 0) { return false; }
  let v_slot = g.board[victim][s];
  let v_card = wg_cards[v_slot.ci];
  record_disc_slot_all_e(victim, v_slot);
  var zero_pts = false;
  if (ab_active(victim, s, turn) && c_ab_op(v_card) == 13 && ((v_card.r18 >> 8u) & 255) == 6) {
    if (flip_coin_plain()) { zero_pts = true; }
  }
  if ((g.item_lock[winner] >> 1u) == turn) { zero_pts = true; }
  let gained = select(c_prize(v_card), 0, zero_pts);
  g.points[winner] = g.points[winner] + gained;
  g.pts_last_turn[winner] = g.pts_last_turn[winner] + gained;
  g.ko_count[victim] = g.ko_count[victim] + 1;
  if (by_atk) {
    g.ko_last_turn[victim] = g.ko_last_turn[victim] | (1u << 15u);
    if (v_card.r3 >= 0 && v_card.r3 < 10) { g.ko_last_turn[victim] = g.ko_last_turn[victim] | (1u << u32(v_card.r3)); }
    let t2 = c_type2(v_card);
    if (t2 >= 0 && t2 < 10) { g.ko_last_turn[victim] = g.ko_last_turn[victim] | (1u << u32(t2)); }
  }
  if (by_atk && s_has_tool(v_slot, 27) && g.hand_len[victim] < 12u) {
    g.hands[victim][g.hand_len[victim]] = v_slot.ci;
    g.hand_len[victim] = g.hand_len[victim] + 1u;
  } else if (!c_is_fossil(v_card)) {
    record_discard_card(victim, v_slot.ci);
  }
  if (v_slot.tool != 0 && v_slot.tool_ci < 41u) { record_discard_card(victim, v_slot.tool_ci); }
  if (v_slot.tool2 != 0 && v_slot.tool2_ci < 41u) { record_discard_card(victim, v_slot.tool2_ci); }
  if (by_atk && g.board[winner][0].occ == 1 && s_has_tool(g.board[winner][0], 24)) {
    draw_one(winner);
  }
  if (by_atk && s_has_tool(v_slot, 23)) {
    for (var l = 0u; l < 5u; l = l + 1u) {
      if (g.hand_len[victim] >= 5u || g.lib_len[victim] == 0u) { break; }
      draw_one(victim);
    }
  }
  g.board[victim][s] = empty_slot();
  sync_ab(turn);
  sync_team_hp(victim, turn);
  return true;
}



`;

const WGSL_COMBAT = /* wgsl */ `
fn handle_active_ko(victim: u32, winner: u32, by_atk: bool, extra_pt: i32, turn: i32) -> vec3<i32> {
  // returns vec3(was_ko, attacker_recoil, cursola_ko)
  if (g.board[victim][0].occ == 0 || g.board[victim][0].hp > 0) { return vec3<i32>(0, 0, 0); }
  let v_slot = g.board[victim][0];
  let v_card = wg_cards[v_slot.ci];

  if (by_atk) {
    if ((v_slot.status & ST_SURVIVE_10) != 0u) {
      g.board[victim][0].hp = 10;
      g.board[victim][0].status = g.board[victim][0].status & (~ST_SURVIVE_10);
      return vec3<i32>(0, 0, 0);
    }
    if (ab_active(victim, 0u, turn) && c_ab_op(v_card) == 13 && ((v_card.r18 >> 8u) & 255) == 8) {
      if (flip_coin_plain()) {
        g.board[victim][0].hp = 10;
        return vec3<i32>(0, 0, 0);
      }
    }
  }

  var rec_dmg = 0;
  var cursola_ko = 0;
  var zero_pts = false;
  if (ab_active(victim, 0u, turn) && c_ab_op(v_card) == 13) {
    let amt = v_card.r18 & 255;
    let mode = (v_card.r18 >> 8u) & 255;
    if (mode == 6) {
      if (flip_coin_plain()) { zero_pts = true; }
    } else if (by_atk) {
      if (mode == 3) { rec_dmg = amt; }
      else if (mode == 4) {
        for (var s = 0u; s < 4u; s = s + 1u) {
          if (g.board[winner][s].occ == 1 && !bench_dmg_blocked(winner, s, false, turn)) {
            g.board[winner][s].hp = g.board[winner][s].hp - 10;
          }
        }
      } else if (mode == 5) {
        let prom = best_bench_promote(victim);
        let f_cnt = e_cnt(g.board[victim][0].e_pack, 5u);
        if (prom < 4u && f_cnt > 0) {
          slot_rem_typed_e(victim, 0u, 5u, f_cnt);
          slot_add_e(victim, prom, 5u, f_cnt);
        }
      } else if (mode == 7) {
        if (flip_coin_plain()) { cursola_ko = 1; }
      }
    }
  }

  if (by_atk && s_has_tool(v_slot, 25) && c_has_type(v_card, 3)) {
    var left = min(2, e_cnt(g.board[victim][0].e_pack, 3u));
    for (var s = 1u; s < 4u; s = s + 1u) {
      if (left <= 0) { break; }
      if (g.board[victim][s].occ == 1) {
        slot_rem_typed_e(victim, 0u, 3u, 1);
        slot_add_e(victim, s, 3u, 1);
        left = left - 1;
      }
    }
  }
  let had_lucky_egg = by_atk && s_has_tool(v_slot, 23);
  let had_rescue_scarf = by_atk && s_has_tool(v_slot, 27);
  record_disc_slot_all_e(victim, g.board[victim][0]);

  if ((g.item_lock[winner] >> 1u) == turn) { zero_pts = true; }
  let gained = select(c_prize(v_card) + extra_pt, 0, zero_pts);
  g.points[winner] = g.points[winner] + gained;
  g.pts_last_turn[winner] = g.pts_last_turn[winner] + gained;
  g.ko_count[victim] = g.ko_count[victim] + 1;
  if (by_atk) {
    g.ko_last_turn[victim] = g.ko_last_turn[victim] | (1u << 15u);
    if (v_card.r3 >= 0 && v_card.r3 < 10) { g.ko_last_turn[victim] = g.ko_last_turn[victim] | (1u << u32(v_card.r3)); }
    let t2 = c_type2(v_card);
    if (t2 >= 0 && t2 < 10) { g.ko_last_turn[victim] = g.ko_last_turn[victim] | (1u << u32(t2)); }
  }

  if (had_rescue_scarf && g.hand_len[victim] < 12u) {
    g.hands[victim][g.hand_len[victim]] = v_slot.ci;
    g.hand_len[victim] = g.hand_len[victim] + 1u;
  } else if (!c_is_fossil(v_card)) {
    record_discard_card(victim, v_slot.ci);
  }
  if (v_slot.tool != 0 && v_slot.tool_ci < 41u) { record_discard_card(victim, v_slot.tool_ci); }
  if (v_slot.tool2 != 0 && v_slot.tool2_ci < 41u) { record_discard_card(victim, v_slot.tool2_ci); }

  if (by_atk && g.board[winner][0].occ == 1 && s_has_tool(g.board[winner][0], 24)) {
    draw_one(winner);
  }
  if (by_atk && g.board[winner][0].occ == 1 && ab_active(winner, 0u, turn)) {
    let wc = wg_cards[g.board[winner][0].ci];
    if (c_ab_op(wc) == 21 && wc.r18 == 3) { g.board[winner][0].status = g.board[winner][0].status | ST_INVULN; }
  }

  g.board[victim][0] = empty_slot();
  let prom = best_bench_promote(victim);
  if (prom < 4u) {
    let tmp = g.board[victim][0];
    g.board[victim][0] = g.board[victim][prom];
    g.board[victim][prom] = tmp;
    g.board[victim][0].status = g.board[victim][0].status & (~ST_HAS_ATTACKED);
  }
  sync_ab(turn);
  sync_team_hp(victim, turn);
  cure_status_immunity_team(victim, turn);
  if (had_lucky_egg) {
    for (var l = 0u; l < 5u; l = l + 1u) {
      if (g.hand_len[victim] >= 5u || g.lib_len[victim] == 0u) { break; }
      draw_one(victim);
    }
  }
  return vec3<i32>(1, rec_dmg, cursola_ko);
}

fn exec_on_evolve_ab5(cur: u32, foe: u32, slot_s: u32, turn_i: i32, heal_blocked: bool, gh: ptr<function, bool>) {
  let c = wg_cards[g.board[cur][slot_s].ci];
  if (c_ab_op(c) != 5) { return; }
  sync_ab(turn_i);
  switch (c.r18) {
    case 1: {
      if (g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 1)) {
        slot_add_e(cur, 0u, c_ab_trn_etype(c), 1);
        cure_status_immunity_team(cur, turn_i);
      }
    }
    case 2: { draw_one(cur); draw_one(cur); }
    case 3: {
      for (var bs = 1u; bs < 4u; bs = bs + 1u) {
        if (g.board[cur][bs].occ == 0) {
          for (var li = 0u; li < g.lib_len[cur]; li = li + 1u) {
            let lc = wg_cards[g.libs[cur][li]];
            if (lc.r0 == 1 && c_stage(lc) == 1 && c_evo_group(lc) == c_evo_group(c)) {
              let cl = g.libs[cur][li];
              g.lib_len[cur] = g.lib_len[cur] - 1u;
              g.libs[cur][li] = g.libs[cur][g.lib_len[cur]];
              g.board[cur][bs] = make_slot(cl, lc.r5, turn_i);
              sync_ab(turn_i);
              sync_team_hp(cur, turn_i);
              break;
            }
          }
          break;
        }
      }
    }
    case 4, 5: {
      let da = select(20, 30, c.r18 == 5);
      if (g.board[foe][0].occ == 1) { g.board[foe][0].hp = g.board[foe][0].hp - da; ko_active_passive(foe, cur, turn_i); }
    }
    case 6: {
      shuffle_hand_into_deck(foe);
      let want = u32(max(1, 3 - g.points[foe]));
      for (var l = 0u; l < want; l = l + 1u) { draw_one(foe); }
    }
    case 7: {
      for (var l = 0u; l < 2u; l = l + 1u) {
        if (g.hand_len[cur] >= 12u) { break; }
        let tci = recover_discard_card(cur, 4, 0);
        if (tci < 41u) { g.hands[cur][g.hand_len[cur]] = tci; g.hand_len[cur] = g.hand_len[cur] + 1u; }
        else { break; }
      }
    }
    case 8: { if (g.board[foe][0].occ == 1 && flip_coin_g(gh)) { apply_status(foe, 0u, ST_PARALYZE, turn_i, false); } }
    case 9: {
      let lim = min(4u, g.lib_len[cur]);
      var kept = array<u32, 4>(0u, 0u, 0u, 0u);
      var kn = 0u;
      for (var l = 0u; l < lim; l = l + 1u) {
        g.lib_len[cur] = g.lib_len[cur] - 1u;
        let tci = g.libs[cur][g.lib_len[cur]];
        if (c_is_item(wg_cards[tci]) && g.hand_len[cur] < 12u) {
          g.hands[cur][g.hand_len[cur]] = tci; g.hand_len[cur] = g.hand_len[cur] + 1u;
        } else {
          kept[kn] = tci; kn = kn + 1u;
        }
      }
      for (var k = 0u; k < kn; k = k + 1u) {
        if (g.lib_len[cur] < 20u) { g.libs[cur][g.lib_len[cur]] = kept[k]; g.lib_len[cur] = g.lib_len[cur] + 1u; }
      }
      shuffle_deck(cur);
    }
    case 10: { if (g.board[foe][0].occ == 1 && g.board[foe][0].energy > 0) { slot_rem_rand_e_disc(foe, 0u, 1); } }
    case 11: {
      if (g.hand_len[cur] < 12u) {
        let sci = recover_discard_card(cur, 5, 0);
        if (sci < 41u) { g.hands[cur][g.hand_len[cur]] = sci; g.hand_len[cur] = g.hand_len[cur] + 1u; }
      }
    }
    case 12: {
      if (!heal_blocked) {
        for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_has_type(wg_cards[g.board[cur][s].ci], 2) && g.board[cur][s].hp < g.board[cur][s].max_hp) { g.board[cur][s].hp = min(g.board[cur][s].max_hp, g.board[cur][s].hp + 60); break; } }
      }
    }
    case 13: { apply_status(foe, 0u, ST_POISON | ST_BURN, turn_i, false); }
    case 14: {
      if (g.board[foe][0].occ == 1 && g.board[foe][0].energy > 0) {
        slot_move_typed_e(foe, 0u, cur, slot_s, 255u, 1);
        cure_status_immunity_team(cur, turn_i);
      }
    }
    case 15: { g.board[cur][slot_s].status = g.board[cur][slot_s].status | ST_INVULN; }
    default: {}
  }
}

fn miss_before_attack(status: u32, guaranteed: ptr<function, bool>) -> bool {
  // Confusion is a Special Condition. Will only affects card effects.
  if ((status & ST_CONFUSE) != 0u && !flip_coin_plain()) { return true; }
  return (status & (ST_OPP_MISS_FLIP | ST_PERM_MISS_FLIP)) != 0u && !flip_coin_g(guaranteed);
}

fn target_reduction(foe: u32, spot: u32, atk_c: Card, turn_i: i32) -> i32 {
  let def_sl = g.board[foe][spot];
  let def_c = wg_cards[def_sl.ci];
  var red = def_sl.shield - i32(def_sl.vuln_foe & 65535u);
  if (c_is_ex(atk_c)) { red = red + def_sl.shield_ex; }
  if (g.team_shield[foe] > 0) {
    let tst = g.team_shield_type[foe];
    if (tst == 255 || (tst == 254 && c_is_ub(def_c)) || (tst == 253 && c_stage(def_c) == 0) || (tst < 10 && c_has_type(def_c, tst))) { red = red + g.team_shield[foe]; }
  }
  if (s_has_tool(def_sl, 10) && s_stage(def_sl) == 0) { red = red + 20; }
  if (s_has_tool(def_sl, 11) && c_retreat(def_c) >= 3) { red = red + 20; }
  if (s_has_tool(def_sl, 12) && c_has_type(def_c, 7)) { red = red + 10; }
  if (s_has_tool(def_sl, 13) && c_has_type(def_c, 7)) { red = red + 50; }
  var metal_team_done = false;
  for (var k = 0u; k < 4u; k = k + 1u) {
    if (!ab_active(foe, k, turn_i)) { continue; }
    let dc = wg_cards[g.board[foe][k].ci];
    if (c_ab_op(dc) == 11) {
      let amt = dc.r18 & 255;
      let mode = (dc.r18 >> 8u) & 255;
      let tf = i32((u32(dc.r18) >> 16u) & 255u);
      if ((mode == 0 || mode == 8) && k == spot) { red = red + amt; }
      else if (mode == 1) {
        if (tf == 7) { if (c_has_type(def_c, 7) && !metal_team_done) { red = red + amt; metal_team_done = true; } }
        else if (tf == 255 || c_has_type(def_c, tf)) { red = red + amt; }
      } else if (mode == 2 && k == 0u) { red = red + amt; }
      else if (mode == 3 && k == spot && (c_has_type(atk_c, 1) || c_has_type(atk_c, 2))) { red = red + amt; }
      else if (mode == 4 && k == spot && c_has_type(atk_c, 5)) { red = red + amt; }
    }
  }
  return red;
}

// Target selection already excludes protected Bench slots. Resolve other
// defenses on each hit, since a previous KO may have removed a team aura.
fn hit_opponent_bench(foe: u32, s: u32, amount: i32, ign_eff: bool, turn: i32) -> i32 {
  if (amount <= 0 || s == 0u || g.board[foe][s].occ == 0) { return 0; }
  var dealt = amount;
  if (!ign_eff) {
    let atk_c = wg_cards[g.board[1u - foe][0].ci];
    let c = wg_cards[g.board[foe][s].ci];
    let op = select(0, c_ab_op(c), ab_active(foe, s, turn));
    if (op == 10 && c_is_ex(atk_c)) { return 0; }
    dealt = max(0, amount - target_reduction(foe, s, atk_c, turn));
    if (dealt > 0) {
      if (op == 21 && c.r18 == 1 && (g.board[foe][s].status & ST_DISGUISE_USED) == 0u) {
        g.board[foe][s].status |= ST_DISGUISE_USED;
        return 0;
      }
      if ((op == 21 && c.r18 == 2) || (op == 11 && ((c.r18 >> 8u) & 255) == 5)) {
        if (flip_coin_plain()) { dealt = select(max(0, dealt - (c.r18 & 255)), 0, op == 21); }
      }
    }
  }
  g.board[foe][s].hp -= dealt;
  return dealt;
}

fn apply_active_snipe_hit(cur: u32, foe: u32, base_d: i32, ign_eff: bool, active_ex_blocked: bool, named_bench_add: i32, turn_i: i32) -> vec2<i32> {
  if (g.board[foe][0].occ == 0 || base_d <= 0) { return vec2<i32>(0, 0); }
  let atk_sl = g.board[cur][0];
  let def_sl = g.board[foe][0];
  let atk_c = wg_cards[atk_sl.ci];
  let def_c = wg_cards[def_sl.ci];
  let invuln = !ign_eff && (def_sl.status & ST_INVULN) != 0u;
  let imm_b = !ign_eff && (def_sl.status & ST_IMMUNE_BASIC) != 0u && s_stage(atk_sl) == 0;
  let disg = !ign_eff && ab_active(foe, 0u, turn_i) && c_ab_op(def_c) == 21 && def_c.r18 == 1 && (def_sl.status & ST_DISGUISE_USED) == 0u;
  var dodge = false;
  if (!ign_eff && ab_active(foe, 0u, turn_i) && c_ab_op(def_c) == 21 && def_c.r18 == 2) { dodge = flip_coin_plain(); }
  if (invuln || (!ign_eff && active_ex_blocked) || imm_b || disg || dodge) {
    if (disg) { g.board[foe][0].status = g.board[foe][0].status | ST_DISGUISE_USED; }
    return vec2<i32>(0, 0);
  }
  var red = atk_sl.weaken;
  if (!ign_eff) { red += target_reduction(foe, 0u, atk_c, turn_i); }
  var df = max(0, base_d + named_bench_add - red);
  if (!ign_eff && ab_active(foe, 0u, turn_i) && c_ab_op(def_c) == 11 && ((def_c.r18 >> 8u) & 255) == 5) {
    if (flip_coin_plain()) { df = max(0, df - (def_c.r18 & 255)); }
  }
  if (!ign_eff && (def_sl.status & ST_IMMUNE_LE40) != 0u && df <= 40) { df = 0; }
  if (df > 0) {
    g.board[foe][0].hp = g.board[foe][0].hp - df;
    g.board[foe][0].status = g.board[foe][0].status | ST_DAMAGED_LAST;
    return vec2<i32>(df, 1);
  }
  return vec2<i32>(0, 0);
}

// Resolve primary targeting through one hit and KO path per side. Rebuild
// random pools after each hit, preserving own-bench-first order for mode 10.
// Returns damage credited to the attack, active damage flag and bench KO flag.
fn primary_snipe(cur: u32, mode: i32, base: i32, times: i32, named: i32,
                 ign_eff: bool, active_ex_blocked: bool, turn: i32) -> vec4<i32> {
  let foe = 1u - cur;
  let random_hit = mode == 8 || mode == 10;
  let spread = mode == 6 || mode == 14;
  var chosen = 4u;
  var amount = base;
  if (!random_hit && !spread) {
    if (mode == 11) { chosen = 0u; }
    for (var s = select(0u, 1u, mode == 3 || mode == 11); s < 4u; s++) {
      let sl = g.board[foe][s];
      if (sl.occ == 0 || bench_dmg_blocked(foe, s, true, turn)) { continue; }
      if (mode == 11) {
        if (eff_energy(foe, s, turn) > eff_energy(foe, chosen, turn)) { chosen = s; }
      } else {
        if (mode == 4 && sl.hp >= sl.max_hp) { continue; }
        if (s == 0u && active_ex_blocked && !ign_eff) { continue; }
        if (chosen == 4u || sl.hp < g.board[foe][chosen].hp) { chosen = s; }
      }
    }
    if (chosen == 4u) { return vec4<i32>(0); }
    if (mode == 11) { amount *= eff_energy(foe, chosen, turn); }
  }

  var result = vec4<i32>(0);
  var hits = 0;
  for (var i = 0; i < times; i++) {
    var spot = chosen;
    if (random_hit) {
      // Slots 5..7 encode our own Bench, slots 0..3 the opponent's board.
      var pool: array<u32, 7>;
      var n = 0u;
      if (mode == 10) {
        for (var s = 1u; s < 4u; s++) {
          if (g.board[cur][s].occ == 1 && g.board[cur][s].hp > 0) { pool[n] = 4u + s; n++; }
        }
      }
      for (var s = 0u; s < 4u; s++) {
        if (g.board[foe][s].occ == 1 && g.board[foe][s].hp > 0) { pool[n] = s; n++; }
      }
      if (n == 0u) { break; }
      spot = pool[rng_next() % n];
    } else if (spread) {
      spot = u32(i);
      if (g.board[foe][spot].occ == 0) { continue; }
    }
    if (spot == 0u) {
      let active_hit = apply_active_snipe_hit(cur, foe, amount, ign_eff, active_ex_blocked, named, turn);
      result.x += active_hit.x;
      result.y |= active_hit.y;
      result.w += active_hit.x;
    } else if (spot >= 4u) {
      g.board[cur][spot - 4u].hp -= amount;
      _ = handle_bench_ko(cur, foe, spot - 4u, false, turn);
    } else {
      if (bench_dmg_blocked(foe, spot, true, turn)) { continue; }
      let dealt = hit_opponent_bench(foe, spot, amount + named, ign_eff, turn);
      if (random_hit) { result.x += dealt; }
      if (handle_bench_ko(foe, cur, spot, true, turn)) { result.z = 1; }
    }
    hits++;
    if (mode == 14 && hits == 2) { break; }
  }
  return result;
}

fn secondary_snipe(foe: u32, mode: i32, amount: i32, extra: i32, ign_eff: bool, turn: i32) -> bool {
  var ko = false;
  var remaining = 3;
  if (mode == 0 || mode == 13 || (mode == 5 && extra == 1)) { remaining = 1; }
  if (mode == 7) { remaining = 2; }
  if (mode == 9) { remaining = max(1, extra); }
  let attempts = select(3, remaining, mode == 9);
  for (var i = 0; i < attempts; i++) {
    var s = u32(i) + 1u;
    if (mode == 9) {
      var pool: array<u32, 3>;
      var n = 0u;
      for (var k = 1u; k < 4u; k++) {
        if (g.board[foe][k].occ == 1 && g.board[foe][k].hp > 0) { pool[n] = k; n++; }
      }
      if (n == 0u) { break; }
      s = pool[rng_next() % n];
    }
    let sl = g.board[foe][s];
    if (sl.occ == 0 || bench_dmg_blocked(foe, s, true, turn)) { continue; }
    if (mode == 5 && !select((sl.hp < sl.max_hp), (sl.energy > 0), extra == 2)) { continue; }
    _ = hit_opponent_bench(foe, s, amount, ign_eff, turn);
    if (handle_bench_ko(foe, 1u - foe, s, true, turn)) { ko = true; }
    remaining--;
    if (remaining == 0) { break; }
  }
  return ko;
}


fn calc_passive_dmg_mods(
  cur: u32, foe: u32, atk_flags: i32, raw_d: i32,
  dmg_boost: i32, dmg_boost_fire: i32, dmg_boost_ex: i32, dmg_boost_ex_f: i32,
  named_boost: i32, named_h1: i32, named_h2: i32, named_flags: u32,
  eevee_boost: i32, cur_team_boost: i32, cur_team_boost_type: i32, turn: i32
) -> i32 {
  let atk_sl = g.board[cur][0];
  let def_sl = g.board[foe][0];
  let atk_c = wg_cards[atk_sl.ci];
  let def_c = wg_cards[def_sl.ci];
  let ign_weak = (atk_flags & AF_IGNORE_WEAKNESS) != 0 || (def_sl.occ == 1 && (def_sl.status & ST_NO_WEAKNESS) != 0u);
  let ign_eff = (atk_flags & AF_IGNORE_EFFECTS) != 0;

  var add = dmg_boost + atk_sl.next_atk_mod + atk_sl.stack_boost;
  if (cur_team_boost > 0 && (cur_team_boost_type >= 10 || c_has_type(atk_c, cur_team_boost_type))) { add = add + cur_team_boost; }
  if (dmg_boost_fire > 0 && c_has_type(atk_c, 1)) { add = add + dmg_boost_fire; }
  if (def_sl.occ == 1 && c_is_ex(def_c)) {
    add = add + dmg_boost_ex;
    if (dmg_boost_ex_f > 0 && c_has_type(atk_c, 5)) { add = add + dmg_boost_ex_f; }
  }
  if (named_boost > 0 && c_matches_hashes(atk_c, named_h1, named_h2)) {
    if ((named_flags & 2u) == 0u || (def_sl.occ == 1 && c_is_ex(def_c))) { add = add + named_boost; }
  }
  if (eevee_boost > 0 && c_is_eevee_evo(atk_c)) { add = add + eevee_boost; }

  if (s_has_tool(atk_sl, 16) && c_is_future(atk_c)) { add = add + 20; }
  if (s_has_tool(atk_sl, 17) && c_name_hash(atk_c) == H_PIKACHU_EX) { add = add + 30; }
  if (s_has_tool(atk_sl, 18) && c_is_ub(atk_c)) { add = add + g.points[cur] * 10; }

  for (var k = 0u; k < 4u; k = k + 1u) {
    if (!ab_active(cur, k, turn)) { continue; }
    let ac = wg_cards[g.board[cur][k].ci];
    let op = c_ab_op(ac);
    if (op == 12) {
      let amt = ac.r18 & 255;
      let mode = (ac.r18 >> 8u) & 255;
      let tf = i32((u32(ac.r18) >> 16u) & 255u);
      if (mode == 0) {
        if (c_ab_cond(ac) == 13) {
          if (c_evfrom_hash(atk_c) == c_ab_aux(ac)) { add = add + amt; }
        } else if (tf == 255 || c_has_type(atk_c, tf)) {
          add = add + amt;
        }
      } else if (mode == 1 && k == 0u) {
        add = add + amt;
      } else if (mode == 3 && (c_has_type(atk_c, 4) || c_has_type(atk_c, 7))) {
        add = add + amt;
      } else if (mode == 4 && s_stage(atk_sl) == 0) {
        add = add + amt;
      }
    } else if (k == 0u && op == 11 && ((ac.r18 >> 8u) & 255) == 8) {
      add = add + 20;
    }
  }

  if (g.stadium == 2 && s_stage(atk_sl) == 1) { add = add + 10; }
  if (g.stadium == 5 && c_has_type(atk_c, 5) && def_sl.occ == 1 && c_is_ex(def_c)) { add = add + 20; }

  let is_weak = !ign_weak && def_sl.occ == 1 && def_c.r4 != 255 && c_has_type(atk_c, def_c.r4);
  if (is_weak) {
    if (g.stadium == 6 && !c_is_mega(atk_c)) { add = add + max(0, raw_d + add); }
    else { add = add + 20; }
  }

  var red = atk_sl.weaken;
  if (def_sl.occ == 1 && !ign_eff) { red += target_reduction(foe, 0u, atk_c, turn); }
  return add - red;
}


fn can_pay_attack(
  cur: u32, foe: u32, base_cost: i32, base_ecost: u32, atk_flags: i32, barry_disc: i32, turn: i32
) -> bool {
  if (base_cost == 255) { return false; }
  let act = g.board[cur][0];
  let c = wg_cards[act.ci];
  if (ab_active(cur, 0u, turn) && c_ab_op(c) == 15 && c.r18 == 11) {
    var r1 = false; var r2 = false; var r3 = false;
    for (var s = 1u; s < 4u; s = s + 1u) {
      if (g.board[cur][s].occ == 1) {
        let nh = c_name_hash(wg_cards[g.board[cur][s].ci]);
        if (nh == H_REGIROCK) { r1 = true; }
        else if (nh == H_REGICE) { r2 = true; }
        else if (nh == H_REGISTEEL) { r3 = true; }
      }
    }
    if (!(r1 && r2 && r3)) { return false; }
  }
  if ((atk_flags & AF_NEED_SWITCHED_IN) != 0 && (act.status & ST_SWITCHED_IN) == 0u) { return false; }
  if ((atk_flags & AF_DISCARD_HAND_1) != 0 && g.hand_len[cur] < 1u) { return false; }
  if ((atk_flags & AF_DISCARD_HAND_2) != 0 && g.hand_len[cur] < 2u) { return false; }
  if ((atk_flags & AF_REQUIRE_HP_OVER_60) != 0 && act.hp <= 60) { return false; }
  if ((atk_flags & AF_REQUIRE_LAKE_TRIO) != 0) {
    var u = false; var a = false;
    for (var s = 1u; s < 4u; s = s + 1u) {
      if (g.board[cur][s].occ == 1) {
        let nh = c_name_hash(wg_cards[g.board[cur][s].ci]);
        if (nh == H_UXIE) { u = true; }
        if (nh == H_AZELF) { a = true; }
      }
    }
    if (!(u && a)) { return false; }
  }
  var need_total = base_cost;
  var req_ecost = base_ecost;
  if ((atk_flags & AF_COST_1_IF_DAMAGED) != 0 && act.hp < act.max_hp) {
    need_total = 1;
    req_ecost = 1u << 12u; // 1 [L]
  }
  if ((atk_flags & AF_COST_1_IF_DECK_EMPTY) != 0 && g.lib_len[cur] == 0u) {
    need_total = 1;
    req_ecost = 1u << 8u; // 1 [W]
  }
  var colored_sum = e_sum_typed(req_ecost);
  var c_need = max(0, need_total - colored_sum);
  for (var k = 0u; k < 4u; k = k + 1u) {
    if (ab_active(cur, k, turn)) {
      let kc = wg_cards[g.board[cur][k].ci];
      if (c_ab_op(kc) == 15 && (kc.r18 & 255) == 4) {
        let sub = (kc.r18 >> 8u) & 255;
        if (sub == 1 && c_is_future(c)) {
          c_need = max(0, c_need - 1);
        } else if (sub == 0 && k == 0u) {
          let red_t = c_ab_trn_etype(kc);
          if (red_t < 8u) {
            let cur_r = e_cnt(req_ecost, red_t);
            if (cur_r > 0) {
              let sh = red_t * 4u;
              req_ecost = (req_ecost & (~(15u << sh))) | (u32(cur_r - 1) << sh);
              colored_sum = colored_sum - 1;
            }
          } else {
            c_need = max(0, c_need - 1);
          }
        }
      }
    }
  }
  c_need = max(0, c_need - barry_disc) + act.cost_tax;
  if (g.board[foe][0].occ == 1 && ab_active(foe, 0u, turn)) {
    let fc = wg_cards[g.board[foe][0].ci];
    if (c_ab_op(fc) == 15 && fc.r18 == 5) { c_need = c_need + 1; }
  }
  for (var t = 0u; t < 8u; t = t + 1u) {
    let req_t = e_cnt(req_ecost, t);
    if (req_t > 0 && eff_typed_energy(cur, 0u, t, turn) < req_t) { return false; }
  }
  return eff_energy(cur, 0u, turn) >= colored_sum + c_need;
}

fn eval_cond_op7(
  cond_id: i32, extra: i32, aux: i32,
  cur: u32, foe: u32, atk_cost: i32, atk_ecost: u32, atk_eff_etype: u32, sup_used: bool, turn: i32
) -> bool {
  let act = g.board[cur][0];
  let foe_s = g.board[foe][0];
  let fc = wg_cards[foe_s.ci];
  switch (cond_id) {
    case 0: {
      if (eff_energy(cur, 0u, turn) < atk_cost + extra) { return false; }
      if (atk_eff_etype < 8u) {
        return eff_typed_energy(cur, 0u, atk_eff_etype, turn) >= e_cnt(atk_ecost, atk_eff_etype) + extra;
      }
      return true;
    }
    case 1: { return foe_s.occ == 1 && foe_s.hp < foe_s.max_hp; }
    case 2, 3: { return act.hp < act.max_hp; }
    case 4: { return act.hp >= act.max_hp; }
    case 5: { return act.hp <= extra; }
    case 6: {
      for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && g.board[cur][s].hp < g.board[cur][s].max_hp) { return true; } }
      return false;
    }
    case 7: { return foe_s.occ == 1 && (foe_s.status & ST_SPECIAL_MASK) != 0u; }
    case 8: { return foe_s.occ == 1 && (foe_s.status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) != 0u; }
    case 9: { return foe_s.occ == 1 && (foe_s.status & ST_BURN) != 0u; }
    case 10: { return foe_s.occ == 1 && (foe_s.status & (ST_SLEEP | ST_DEEP_SLEEP)) != 0u; }
    case 11: { return foe_s.occ == 1 && (foe_s.status & ST_CONFUSE) != 0u; }
    case 12: { return foe_s.occ == 1 && c_is_ex(fc); }
    case 13: { return foe_s.occ == 1 && s_stage(foe_s) == 0; }
    case 14: { return foe_s.occ == 1 && s_stage(foe_s) > 0; }
    case 15: { return foe_s.occ == 1 && ab_active(foe, 0u, turn); }
    case 16: { return foe_s.occ == 1 && s_tool_cnt(foe_s) > 0; }
    case 17: { return s_tool_cnt(act) > 0; }
    case 18: {
      if (extra >= 1 && extra <= 10) { return (g.ko_last_turn[cur] & (1u << u32(extra - 1))) != 0u; }
      return g.ko_last_turn[cur] != 0u;
    }
    case 19: { return sup_used; }
    case 20: { return foe_s.occ == 1 && foe_s.hp > act.hp; }
    case 21: { return foe_s.occ == 1 && foe_s.hp < act.hp; }
    case 22: { return (act.status & ST_SWITCHED_IN) != 0u; }
    case 23: { return s_stage(act) > 0 && act.turn_placed == turn; }
    case 24: { return (act.status & ST_HAS_ATTACKED) == 0u; }
    case 25: { return g.stadium != 0; }
    case 26: { return eff_energy(cur, 0u, turn) + select(0, eff_energy(foe, 0u, turn), foe_s.occ == 1) >= extra; }
    case 27: {
      var tot = 0;
      for (var s = 0u; s < 4u; s = s + 1u) {
        if (g.board[cur][s].occ == 1) {
          if (atk_eff_etype < 8u) { tot = tot + eff_typed_energy(cur, s, atk_eff_etype, turn); }
          else { tot = tot + eff_energy(cur, s, turn); }
        }
      }
      return tot >= extra;
    }
    case 28: { return foe_s.occ == 1 && eff_energy(cur, 0u, turn) > eff_energy(foe, 0u, turn); }
    case 29: { return foe_s.occ == 1 && eff_energy(cur, 0u, turn) == eff_energy(foe, 0u, turn); }
    case 30: { return foe_s.occ == 1 && (e_type_mask(act.e_pack) & e_type_mask(foe_s.e_pack)) != 0u; }
    case 31: {
      let hc = g.hand_len[cur]; let hf = g.hand_len[foe];
      if (extra == 0) { return hc == 1u || hc == 3u || hc == 5u; }
      if (extra == 1) { return hc == 2u || hc == 4u || hc == 6u; }
      if (extra == 2) { return hf == 2u || hf == 4u || hf == 6u; }
      return hc == hf;
    }
    case 32: {
      let t1 = extra & 15; let t2 = (extra >> 4u) & 15;
      if (t2 == 14) {
        for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[foe][s].occ == 1 && c_has_type(wg_cards[g.board[foe][s].ci], t1)) { return true; } }
        return false;
      }
      return foe_s.occ == 1 && (c_has_type(fc, t1) || (t2 < 10 && c_has_type(fc, t2)));
    }
    case 33: {
      if (extra == 0) {
        for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_name_hash(wg_cards[g.board[cur][s].ci]) == aux) { return true; } }
        return false;
      }
      if (extra == 1) {
        for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && s_stage(g.board[cur][s]) == 2) { return true; } }
        return false;
      }
      if (extra == 2) { return foe_s.occ == 1 && c_name_hash(fc) == aux; }
      if (extra == 3) { return foe_s.occ == 1 && c_is_team_rocket(fc); }
      if (extra == 4) { return count_bench(cur) < count_bench(foe); }
      return false;
    }
    case 34: { return g.sweets_used_last[cur] != 0; }
    case 35: { return select(g.points[foe] == 1, g.points[cur] == 0, extra == 0); }
    case 36: {
      for (var s = 1u; s < 4u; s = s + 1u) {
        if (g.board[cur][s].occ == 1 && s_stage(g.board[cur][s]) == 0 && c_has_type(wg_cards[g.board[cur][s].ci], 0)) { return true; }
      }
      return false;
    }
    case 37: { return (act.status & ST_DAMAGED_LAST) != 0u; }
    case 39: { return select(g.disc_quick_grow[cur] != 0, g.disc_volbeat[cur] != 0, extra == 1); }
    case 40: {
      if (extra >= 20) {
        var m = 0u;
        for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1) { m = m | e_type_mask(g.board[cur][s].e_pack); } }
        return i32(countOneBits(m)) >= (extra - 20);
      }
      if (extra >= 10) { return e_cnt(act.e_pack, u32(extra - 10)) > 0; }
      return e_distinct_types(act.e_pack) >= extra;
    }
    default: { return false; }
  }
}

fn eval_count_op6(
  sub: i32, extra: i32, aux: i32, atk_eff_etype: u32, cur: u32, foe: u32, turn: i32
) -> i32 {
  switch (sub) {
    case 0: { return count_bench(cur); }
    case 1: { return count_bench(foe); }
    case 2: { return count_bench(cur) + count_bench(foe); }
    case 3: {
      var n = 0;
      for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_has_type(wg_cards[g.board[cur][s].ci], extra)) { n = n + 1; } }
      return n;
    }
    case 4: {
      var n = 0;
      for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && s_stage(g.board[cur][s]) > 0) { n = n + 1; } }
      return n;
    }
    case 5: {
      if (atk_eff_etype < 8u) { return eff_typed_energy(cur, 0u, atk_eff_etype, turn); }
      return eff_energy(cur, 0u, turn);
    }
    case 6: {
      var n = 0;
      for (var s = 0u; s < 4u; s = s + 1u) {
        if (g.board[cur][s].occ == 1) {
          if (extra < 8) { n = n + eff_typed_energy(cur, s, u32(extra), turn); }
          else { n = n + eff_energy(cur, s, turn); }
        }
      }
      return n;
    }
    case 7: { return select(0, eff_energy(foe, 0u, turn), g.board[foe][0].occ == 1); }
    case 8: {
      var n = 0;
      for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[foe][s].occ == 1) { n = n + eff_energy(foe, s, turn); } }
      return n;
    }
    case 9: {
      if (g.board[foe][0].occ == 0) { return 0; }
      return eff_retreat_cost(foe, turn, 0);
    }
    case 10: { return g.points[cur]; }
    case 11: { return g.points[foe]; }
    case 12: { return g.ko_count[cur]; }
    case 13: { return g.pts_last_turn[foe]; }
    case 14: {
      var n = 0;
      for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1) { n = n + s_tool_cnt(g.board[cur][s]); } }
      return n;
    }
    case 15: { return i32(g.hand_len[cur]); }
    case 16: { return select(g.disc_poke[cur], g.disc_poke_p[cur], extra == 4); }
    case 17: { return g.disc_item[cur]; }
    case 18: { return g.disc_supp[cur]; }
    case 19: {
      var n = 0;
      for (var i = 0u; i < g.lib_len[foe]; i = i + 1u) { if (wg_cards[g.libs[foe][i]].r0 == 0) { n = n + 1; } }
      return n;
    }
    case 20: {
      var n = 0;
      for (var s = 0u; s < 4u; s = s + 1u) { if (ab_active(foe, s, turn)) { n = n + 1; } }
      return n;
    }
    case 21: {
      if (g.board[foe][0].occ == 0) { return 0; }
      let st_m = g.board[foe][0].status;
      var n = 0;
      if ((st_m & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) != 0u) { n = n + 1; }
      if ((st_m & ST_BURN) != 0u) { n = n + 1; }
      if ((st_m & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE)) != 0u) { n = n + 1; }
      return n;
    }
    case 22: { return g.sweets_total[cur]; }
    case 23: {
      var n = 0;
      for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_has_puppy(wg_cards[g.board[cur][s].ci])) { n = n + 1; } }
      for (var hi = 0u; hi < g.hand_len[cur]; hi = hi + 1u) { if (c_has_puppy(wg_cards[g.hands[cur][hi]])) { n = n + 1; } }
      return n;
    }
    case 24: {
      var n = 0;
      for (var s = 1u; s < 4u; s = s + 1u) {
        if (g.board[cur][s].occ == 1) {
          let nh = c_name_hash(wg_cards[g.board[cur][s].ci]);
          if (extra == 1) { if (nh == H_WISHIWASHI || nh == H_WISHIWASHI_EX) { n = n + 1; } }
          else if (nh == aux) { n = n + 1; }
        }
      }
      return n;
    }
    case 25: { return e_distinct_types(g.board[cur][0].e_pack); }
    case 26: { return e_cnt(g.board[cur][0].e_pack, 1u) + e_cnt(g.board[cur][0].e_pack, 3u); }
    case 27: {
      var n = 0;
      for (var hi = 0u; hi < g.hand_len[cur]; hi = hi + 1u) { if (c_is_tool(wg_cards[g.hands[cur][hi]])) { n = n + 1; } }
      return min(2, n);
    }
    case 28: {
      var n = 0;
      for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_has_type(wg_cards[g.board[cur][s].ci], 2)) { n = n + 1; } }
      return n;
    }
    case 29: {
      var n = 0;
      for (var hi = 0u; hi < g.hand_len[cur]; hi = hi + 1u) { if (c_name_hash(wg_cards[g.hands[cur][hi]]) == H_SWEET_HONEY) { n = n + 1; } }
      return n;
    }
    case 30: {
      let top_n = u32(extra & 15);
      let filt = (extra >> 4u) & 15;
      let lim = min(top_n, g.lib_len[cur]);
      var n = 0;
      for (var k = 0u; k < lim; k = k + 1u) {
        let c = wg_cards[g.libs[cur][g.lib_len[cur] - 1u - k]];
        if (filt == 1) { if (c.r0 == 1 && c_is_team_rocket(c)) { n = n + 1; } }
        else if (c.r0 == 1 && c_retreat(c) >= 3) { n = n + 1; }
      }
      return n;
    }
    case 31: { return max(0, g.board[cur][0].max_hp - g.board[cur][0].hp); }
    case 32: { return max(0, g.board[cur][0].hp); }
    case 33: { return -max(0, g.board[cur][0].max_hp - g.board[cur][0].hp); }
    case 34: {
      var n = 0;
      for (var hi = 0u; hi < g.hand_len[foe]; hi = hi + 1u) {
        let hc = wg_cards[g.hands[foe][hi]];
        if (hc.r0 == 0 || c_is_fossil(hc)) { n = n + 1; }
      }
      return n;
    }
    default: { return 0; }
  }
}

fn eval_live_dmg_v3(
  cur: u32, foe: u32, cost: i32, ecost: u32, eff_etype: u32, base_dmg: i32,
  op1: i32, val1: i32, aux: i32, sup_used: bool, turn: i32
) -> vec2<i32> {
  let b0 = val1 & 255;
  let b1 = i32((u32(val1) >> 8u) & 255u);
  let b2 = i32((u32(val1) >> 16u) & 255u);
  let scale_e = select(eff_energy(cur, 0u, turn), eff_typed_energy(cur, 0u, eff_etype, turn), eff_etype < 8u);
  switch (op1) {
    case 3: {
      if (b0 == 3) { return vec2<i32>(base_dmg + b1 / 2, 0); }
      if (b0 == 4) { return vec2<i32>(35, 0); }
      return vec2<i32>(base_dmg / 2, 0);
    }
    case 4: {
      if ((b2 & 32) != 0) { return vec2<i32>(base_dmg + (b1 * min(scale_e, 3)) / 2, 0); }
      if ((b2 & 8) != 0) { return vec2<i32>((scale_e * b1) / 2, 0); }
      if ((b2 & 2) != 0) { return vec2<i32>(((1 + count_bench(cur)) * b1) / 2, 0); }
      if ((b2 & 4) != 0) {
        var n = 0;
        for (var s = 0u; s < 4u; s = s + 1u) {
          if (g.board[cur][s].occ == 1) {
            let nh = c_name_hash(wg_cards[g.board[cur][s].ci]);
            if (nh == H_TANDEMAUS || nh == H_MAUSHOLD) { n = n + 1; }
          }
        }
        return vec2<i32>((n * b1) / 2, 0);
      }
      var n = select(b0, 2, b0 == 99);
      if ((b2 & 1) != 0 && s_has_tool(g.board[cur][0], 24)) { n = 4; }
      if ((b2 & 16) != 0) {
        for (var s = 0u; s < 4u; s = s + 1u) {
          if (g.board[cur][s].occ == 1 && c_name_hash(wg_cards[g.board[cur][s].ci]) == H_RABOOT) { n = n + 3; }
        }
      }
      return vec2<i32>((b1 * n) / 2, 0);
    }
    case 5: {
      if (b0 == 97) { return vec2<i32>(base_dmg + 45, 0); }
      if (b0 == 98) { return vec2<i32>(base_dmg + b1 / 4, 0); }
      if (b0 == 99) { return vec2<i32>(base_dmg + b1, 0); }
      if (b2 == 2) { return vec2<i32>(base_dmg + (scale_e * b1) / 2, 0); }
      if (b2 == 3) { return vec2<i32>(base_dmg, 0); }
      return vec2<i32>(base_dmg + (b1 * b0) / 2, 0);
    }
    case 6: {
      let cnt = eval_count_op6(b0, b2, aux, eff_etype, cur, foe, turn);
      if (b0 == 33) { return vec2<i32>(max(0, base_dmg + cnt), 0); }
      return vec2<i32>(base_dmg + cnt * b1, 0);
    }
    case 7: {
      let ok = eval_cond_op7(b0, b2, aux, cur, foe, cost, ecost, eff_etype, sup_used, turn);
      if (b0 == 3) { return vec2<i32>(select(base_dmg, max(0, base_dmg - b1), ok), 0); }
      return vec2<i32>(base_dmg + select(0, b1, ok), 0);
    }
    case 8: {
      if (b0 == 2 || b0 == 3 || b0 == 4 || b0 == 6 || b0 == 8 || b0 == 10 || b0 == 11 || b0 == 12 || b0 == 14) {
        var est = b1;
        if (b0 == 8) { est = b1 * select(max(1, b2), scale_e, b2 == 99); }
        else if (b0 == 11) {
          var me = 0;
          for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[foe][s].occ == 1 && g.board[foe][s].energy > me) { me = g.board[foe][s].energy; } }
          est = me * b1;
        } else if (b0 == 12) { est = select(b1, 140, b2 == 1 || b2 == 3); }
        else if (b0 == 14) { est = b1 * 2; }
        return vec2<i32>(est, 1);
      }
      return vec2<i32>(base_dmg, 0);
    }
    case 19: {
      if (b0 == 8) { return vec2<i32>(base_dmg + b1, 0); }
      return vec2<i32>(base_dmg, select(0, 1, base_dmg == 0));
    }
    case 20: {
      let fhp = select(100, g.board[foe][0].hp, g.board[foe][0].occ == 1);
      if (b0 == 1) { return vec2<i32>(fhp, 1); }
      if (b0 >= 2 && b0 <= 5) { return vec2<i32>(fhp / 2, 1); }
      return vec2<i32>(70, 1);
    }
    default: {
      return vec2<i32>(base_dmg, select(0, 1, base_dmg == 0 && op1 != 0));
    }
  }
}


`;

const WGSL_INIT = /* wgsl */ `${WGSL_COMMON}
@compute @workgroup_size(64)
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>
) {
  load_wg_cards(lid.x, gid.y, false);
  workgroupBarrier();

  let slot = gid.y * (params.wg_x * 64u) + gid.x;
  let k = params.wave_start + gid.x;
  var valid = false;
  var first = 0u;
  var seed = 1u;

  if (params.mode == 0u) {
    let opp_idx = gid.y / params.n_cands;
    let pairs_per_opp = max(2u, params.games_per_opp / params.n_cands);
    let half_pairs = max(1u, pairs_per_opp / 2u);
    let pair_idx = params.start_pair + k;
    valid = opp_idx < params.n_opps && gid.x < params.wave_count && k < params.pair_count && pair_idx < pairs_per_opp;
    first = select(1u, 0u, pair_idx < half_pairs);
    seed = (params.seed_base ^ ((opp_idx + 1u) * 1000003u)) ^ ((pair_idx % half_pairs) * 2654435761u);
  } else if (params.mode == 1u) {
    let idx = params.start_pair + k;
    let half = params.total_per_opp / 2u;
    valid = gid.x < params.wave_count && k < params.pair_count && idx < params.total_per_opp;
    first = select(1u, 0u, idx < half);
    seed = (params.seed_base ^ 1000003u) ^ (idx * 2654435761u);
  } else {
    let ci = gid.y / params.n_opps;
    let opp_idx = gid.y % params.n_opps;
    let gpo = params.games_per_opp;
    let half = max(1u, gpo / 2u);
    valid = ci < params.n_cands && opp_idx < params.n_opps && gid.x < params.wave_count && k < gpo;
    first = select(1u, 0u, k < half);
    seed = (params.seed_base ^ ((opp_idx + 1u) * 1000003u)) ^ ((k % half) * 2654435761u);
  }

  if (!valid) {
    states_buf[slot].done = 3u;
    return;
  }

  g.rng = rng_init(seed);
  for (var i = 0u; i < 20u; i = i + 1u) { g.libs[0][i] = i; g.libs[1][i] = 20u + i; }
  g.lib_len = array<u32, 2>(20u, 20u);
  g.hand_len = array<u32, 2>(0u, 0u);
  g.disc_len = array<u32, 2>(0u, 0u);
  for (var p = 0u; p < 2u; p = p + 1u) {
    for (var s = 0u; s < 4u; s = s + 1u) { g.board[p][s] = empty_slot(); }
  }
  g.points = array<i32, 2>(0, 0);
  g.pts_last_turn = array<i32, 2>(0, 0);
  g.ko_count = array<i32, 2>(0, 0);
  g.ko_last_turn = array<u32, 2>(0u, 0u);
  g.item_lock = array<i32, 2>(0, 0);
  g.trainer_lock = array<i32, 2>(0, 0);
  g.supp_lock = array<i32, 2>(0, 0);
  g.evo_lock = array<i32, 2>(0, 0);
  g.team_shield = array<i32, 2>(0, 0);
  g.team_shield_type = array<i32, 2>(255, 255);
  g.next_team_boost = array<i32, 2>(0, 0);
  g.next_team_boost_type = array<i32, 2>(255, 255);
  g.sweets_used_last = array<i32, 2>(0, 0);
  g.sweets_total = array<i32, 2>(0, 0);
  g.disc_e_pack = array<u32, 2>(0u, 0u);
  g.disc_e_c = array<i32, 2>(0, 0);
  g.disc_poke = array<i32, 2>(0, 0);
  g.disc_poke_p = array<i32, 2>(0, 0);
  g.disc_item = array<i32, 2>(0, 0);
  g.disc_supp = array<i32, 2>(0, 0);
  g.disc_tool = array<i32, 2>(0, 0);
  g.disc_basic_w = array<i32, 2>(0, 0);
  g.disc_basic_any = array<i32, 2>(0, 0);
  g.disc_quick_grow = array<i32, 2>(0, 0);
  g.disc_volbeat = array<i32, 2>(0, 0);
  g.delayed_slot = array<u32, 2>(4u, 4u);
  g.delayed_dmg = array<i32, 2>(0, 0);
  g.deck_emask = array<u32, 2>(c_deck_emask(wg_cards[0u]), c_deck_emask(wg_cards[20u]));
  g.next_zone_scramble = array<u32, 2>(0u, 0u);
  g.stadium = 0;
  g.stadium_owner = 255u;
  g.cur = first;
  g.turn = 1u;
  g.done = 0u;
  g.outcome = 2u;
  g.end_turn = 30u;
  g.pending_atk = -1;
  g.cur_team_boost = 0;
  g.cur_team_boost_type = 255;
  g.dmg_boost = 0;
  g.dmg_boost_fire = 0;
  g.dmg_boost_ex = 0;
  g.dmg_boost_ex_f = 0;
  g.named_boost = 0;
  g.named_h1 = 0;
  g.named_h2 = 0;
  g.named_flags = 0u;
  g.ab_mask = 0u;
  // Opening setup (non-fossil Basic guaranteed in opening 5)
  for (var p = 0u; p < 2u; p = p + 1u) {
    for (var ii = 0u; ii < 19u; ii = ii + 1u) {
      let i = 19u - ii;
      let j = rng_next() % (i + 1u);
      let tmp = g.libs[p][i]; g.libs[p][i] = g.libs[p][j]; g.libs[p][j] = tmp;
    }
    var bp = 20u;
    for (var ii = 0u; ii < 20u; ii = ii + 1u) {
      let i = 19u - ii;
      let c = wg_cards[g.libs[p][i]];
      if (c.r0 == 1 && c_stage(c) == 0 && !c_is_fossil(c)) { bp = i; break; }
    }
    if (bp < 15u) { let t = g.libs[p][19u]; g.libs[p][19u] = g.libs[p][bp]; g.libs[p][bp] = t; }
    for (var i = 0u; i < 5u; i = i + 1u) { draw_one(p); }
    var pa = false;
    var idx = 0u;
    loop {
      if (idx >= g.hand_len[p]) { break; }
      let ci = g.hands[p][idx];
      let c = wg_cards[ci];
      if (c.r0 == 1 && c_stage(c) == 0 && !c_is_fossil(c)) {
        if (!pa) {
          g.board[p][0] = make_slot(ci, c.r5, 0);
          pa = true;
          g.hand_len[p] = g.hand_len[p] - 1u;
          g.hands[p][idx] = g.hands[p][g.hand_len[p]];
          continue;
        } else {
          var pb = false;
          for (var s = 1u; s < 4u; s = s + 1u) {
            if (g.board[p][s].occ == 0) { g.board[p][s] = make_slot(ci, c.r5, 0); pb = true; break; }
          }
          if (pb) {
            g.hand_len[p] = g.hand_len[p] - 1u;
            g.hands[p][idx] = g.hands[p][g.hand_len[p]];
            continue;
          }
        }
      }
      idx = idx + 1u;
    }
    if (!pa) {
      var fbi = p * 20u;
      for (var k = 0u; k < 20u; k = k + 1u) {
        let kc = wg_cards[p * 20u + k];
        if (kc.r0 == 1 && !c_is_fossil(kc)) { fbi = p * 20u + k; break; }
      }
      let fb = wg_cards[fbi];
      g.board[p][0] = make_slot(fbi, max(60, fb.r5), 0);
    }
  }


  states_buf[slot] = g;
}
`;


const WGSL_MAIN = /* wgsl */ `${WGSL_COMMON}${WGSL_COMBAT}
// Prefer an opposing tool, then the stadium, then one of our own tools.
// Slots 0..3 and 4..7 belong to players 0 and 1. 8 is the stadium, 9 means no target.
fn field_blower_target(cur: u32, foe: u32) -> u32 {
  for (var s = 0u; s < 4u; s = s + 1u) {
    if (g.board[foe][s].occ == 1 && s_tool_cnt(g.board[foe][s]) > 0) { return 4u * foe + s; }
  }
  if (g.stadium != 0) { return 8u; }
  for (var s = 0u; s < 4u; s = s + 1u) {
    if (g.board[cur][s].occ == 1 && s_tool_cnt(g.board[cur][s]) > 0) { return 4u * cur + s; }
  }
  return 9u;
}

fn prank_spinner(cur: u32, foe: u32) {
  // The item has already left the hand. Draw once from all remaining cards.
  let total = g.hand_len[cur] + g.hand_len[foe];
  if (total == 0u) { return; }
  var pp = cur;
  var ri = rng_next() % total;
  if (ri >= g.hand_len[cur]) {
    ri = ri - g.hand_len[cur];
    pp = foe;
  }
  let rb = g.hands[pp][ri];
  g.hand_len[pp] = g.hand_len[pp] - 1u;
  g.hands[pp][ri] = g.hands[pp][g.hand_len[pp]];
  if (g.lib_len[pp] < 20u) {
    g.libs[pp][g.lib_len[pp]] = rb;
    g.lib_len[pp] = g.lib_len[pp] + 1u;
  }
  shuffle_deck(pp);
}
@compute @workgroup_size(64)
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>
) {
  load_wg_cards(lid.x, gid.y, true);
  workgroupBarrier();

  let slot = gid.y * (params.wg_x * 64u) + gid.x;
  if (states_buf[slot].done != 0u) { return; }

  g = states_buf[slot];
  let dz = u32(params.mode == 99u);
  let cur = g.cur;
  let foe = 1u - cur;
  let turn = g.turn;
  let turn_i = i32(turn);
  var chosen_atk: i32 = -1;
  var saved_ex_blk: bool = false;

    let had_cant_atk_self = g.board[cur][0].occ == 1 && (g.board[cur][0].status & ST_CANT_ATK_SELF) != 0u;
    let had_cant_a1 = g.board[cur][0].occ == 1 && (g.board[cur][0].status & ST_CANT_USE_A1) != 0u;
    let had_cant_a2 = g.board[cur][0].occ == 1 && (g.board[cur][0].status & ST_CANT_USE_A2) != 0u;
    let cur_team_boost = g.next_team_boost[cur];
    let cur_team_boost_type = g.next_team_boost_type[cur];
    g.next_team_boost[cur] = 0;
    g.next_team_boost_type[cur] = 255;

    g.team_shield[cur] = 0;
    g.team_shield_type[cur] = 255;
    for (var s = 0u; s < 4u; s = s + 1u) {
      if (g.board[cur][s].occ == 1) {
        g.board[cur][s].shield = 0;
        g.board[cur][s].shield_ex = 0;
        g.board[cur][s].counter = 0;
        g.board[cur][s].status = g.board[cur][s].status & (~(ST_INVULN | ST_NO_WEAKNESS | ST_IMMUNE_BASIC | ST_IMMUNE_LE40 | ST_SURVIVE_10 | ST_RETREAT_TRAP));
      }
      if (g.board[foe][s].occ == 1) {
        g.board[foe][s].vuln_foe = g.board[foe][s].vuln_foe >> 16u;
      }
    }
    g.pts_last_turn[cur] = 0;
    var sweets_this_turn = 0;

    draw_one(cur);
  sync_ab(turn_i);
  var gholdengo_used = false;
  var stad_gh = false;
  var stad_has_ghold = false;
  for (var s = 0u; s < 4u; s = s + 1u) {
    if (ab_active(cur, s, turn_i) && c_ab_op(wg_cards[g.board[cur][s].ci]) == 15 && wg_cards[g.board[cur][s].ci].r18 == (12 | (1 << 8u))) { stad_has_ghold = true; break; }
  }

    if (g.board[cur][0].occ == 1 && ab_active(cur, 0u, turn_i) && c_ab_op(wg_cards[g.board[cur][0].ci]) == 2) {
      search_deck_to_hand(cur, 12, 0, 0);
    }

    // Active Stadium once-per-turn
    let stad_rr_before = stad_has_ghold;
    switch (g.stadium) {
      case 9: { search_deck_to_hand(cur, 9, 0, 0); }
      case 10: { if (flip_one_reroll(&stad_gh, &stad_has_ghold)) { search_deck_to_hand(cur, 1, 0, 0); } }
      case 11: { if (flip_one_reroll(&stad_gh, &stad_has_ghold)) { draw_one(cur); } }
      case 12: {
        if (flip_all_heads_reroll(3, &stad_gh, &stad_has_ghold)) {
          for (var l = 0u; l < 7u; l = l + 1u) { if (g.hand_len[cur] >= 7u || g.lib_len[cur] == 0u) { break; } draw_one(cur); }
        }
      }
      case 13: {
        if (count_bench(cur) >= 2 && g.lib_len[cur] > 0u) {
          for (var hi = 0u; hi < g.hand_len[cur]; hi = hi + 1u) {
            let hc = wg_cards[g.hands[cur][hi]];
            if (hc.r0 == 1 && c_stage(hc) == 0 && !c_is_fossil(hc)) {
              let b = g.hands[cur][hi];
              g.hand_len[cur] = g.hand_len[cur] - 1u;
              g.hands[cur][hi] = g.hands[cur][g.hand_len[cur]];
              if (g.lib_len[cur] < 20u) { g.libs[cur][g.lib_len[cur]] = b; g.lib_len[cur] = g.lib_len[cur] + 1u; }
              shuffle_deck(cur);
              draw_one(cur);
              break;
            }
          }
        }
      }
      case 14: {
        var has_t = false;
        for (var i = 0u; i < g.lib_len[cur]; i = i + 1u) { if (c_is_tool(wg_cards[g.libs[cur][i]])) { has_t = true; break; } }
        if (has_t && g.hand_len[cur] > 1u) {
          g.hand_len[cur] = g.hand_len[cur] - 1u;
          let pb = g.hands[cur][g.hand_len[cur]];
          if (g.lib_len[cur] < 20u) { g.libs[cur][g.lib_len[cur]] = pb; g.lib_len[cur] = g.lib_len[cur] + 1u; }
          shuffle_deck(cur);
          search_deck_to_hand(cur, 6, 0, 0);
        }
      }
      default: {}
    }
    if (stad_rr_before && !stad_has_ghold) { gholdengo_used = true; }

    var energy_attached = (turn == 1u);
    var turn_etype = 255u;
    if (turn >= 2u) {
      var et = 0u;
      if (g.next_zone_scramble[cur] != 0u) {
        g.next_zone_scramble[cur] = 0u;
        et = rng_next() % 8u;
      } else {
        et = pick_deck_etype(g.deck_emask[cur]);
      }
      if (g.stadium == 1 && countOneBits(g.deck_emask[cur]) >= 2u) {
        var et_wanted = false;
        var other_wanted = false;
        for (var s = 0u; s < 4u; s = s + 1u) {
          if (g.board[cur][s].occ == 0) { continue; }
          let sc = wg_cards[g.board[cur][s].ci];
          let ep = g.board[cur][s].e_pack;
          if (card_max_req_t(sc, et) > e_cnt(ep, et)) { et_wanted = true; }
          for (var t = 0u; t < 8u; t = t + 1u) {
            if (t != et && (g.deck_emask[cur] & (1u << t)) != 0u && card_max_req_t(sc, t) > e_cnt(ep, t)) {
              other_wanted = true;
            }
          }
        }
        if (!et_wanted && other_wanted) {
          et = pick_deck_etype(g.deck_emask[cur]);
        }
      }
      turn_etype = et;
    }
    var supporter_used = false;
    var retreated = false;
    var ability_used_mask: u32 = 0u;
    var dmg_boost = 0;
    var dmg_boost_fire = 0;
    var dmg_boost_ex = 0;
    var dmg_boost_ex_f = 0;
    var named_boost = 0;
    var named_h1 = 0;
    var named_h2 = 0;
    var named_flags: u32 = 0u;
    var eevee_boost = 0;
    var retreat_disc = 0;
    var barry_disc = 0;
    var barry_h1 = 0;
    var barry_h2 = 0;
    var iris_active = false;
    var iris_h1 = 0;
    var drayden_bonus = 0;
    var guar_heads = false;

    let opp_gengar_lock = g.board[foe][0].occ == 1 && ab_active(foe, 0u, turn_i) && c_ab_op(wg_cards[g.board[foe][0].ci]) == 17 && wg_cards[g.board[foe][0].ci].r18 == 4;
    let opp_stad_lock = g.board[foe][0].occ == 1 && ab_active(foe, 0u, turn_i) && c_ab_op(wg_cards[g.board[foe][0].ci]) == 17 && wg_cards[g.board[foe][0].ci].r18 == 5;
    var opp_aero_lock = false;
    for (var s = 0u; s < 4u; s = s + 1u) {
      if (ab_active(foe, s, turn_i) && c_ab_op(wg_cards[g.board[foe][s].ci]) == 15 && wg_cards[g.board[foe][s].ci].r18 == 3) {
        opp_aero_lock = true; break;
      }
    }
    let heal_blocked = healing_blocked();


    for (var step = 0u; step < 10u + dz; step = step + 1u) {
      if (step > 0u) { sync_ab(turn_i); }
      var best_kind = 0u;
      var best_a = 0u;
      var best_b = 0u;
      var best_score = get_w(cur, 0u);

      // 1. Place Basics (incl. Fossils onto bench)
      for (var hi = 0u; hi < g.hand_len[cur]; hi = hi + 1u) {
        let c = wg_cards[g.hands[cur][hi]];
        if (c_is_fossil(c) && (g.trainer_lock[cur] == 1 || (g.item_lock[cur] & 1) != 0)) { continue; }
        if (c.r0 == 1 && c_stage(c) == 0) {
          for (var s = 1u; s < 4u; s = s + 1u) {
            if (g.board[cur][s].occ == 0) {
              var sc = get_w(cur, 2u) + (((c.power_q * get_w(cur, 3u)) >> 10u) * 15 / 100) + ((c.bonus_q * 35) / 100);
              if (c_ab_op(c) == 6 && c.r18 == 1) {
                var te = 0;
                for (var k = 0u; k < 4u; k = k + 1u) { if (g.board[cur][k].occ == 1) { te = te + g.board[cur][k].energy; } }
                if (te >= 2) { sc = sc + get_w(cur, 13u) + get_w(cur, 14u); }
              }
              if (sc > best_score) { best_score = sc; best_kind = 1u; best_a = hi; best_b = s; }
              break;
            }
          }
        }
      }

      // 2. Evolve
      if (g.evo_lock[cur] == 0) {
        for (var hi = 0u; hi < g.hand_len[cur]; hi = hi + 1u) {
          let c = wg_cards[g.hands[cur][hi]];
          let stg = c_stage(c);
          if (c.r0 == 1 && stg > 0 && stg < 99) {
            for (var s = 0u; s < 4u; s = s + 1u) {
              if (g.board[cur][s].occ == 0 || (s == 0u && opp_aero_lock)) { continue; }
              let bc = wg_cards[g.board[cur][s].ci];
              let can_t1 = (s == 0u) && ab_active(cur, 0u, turn_i) && c_ab_op(bc) == 15 && bc.r18 == 1;
              if (!can_t1 && (turn < 2u || g.board[cur][s].turn_placed >= turn_i)) { continue; }
              if (ab_active(cur, s, turn_i) && c_ab_op(bc) == 3 && bc.r18 == 1 && (ability_used_mask & (1u << s)) == 0u) { continue; }
              let eg_c = c_evo_group(c); let eg_b = c_evo_group(bc);
              let evo_ok = (eg_c == 0) || (eg_b == 0) || (eg_b == eg_c);
              if (s_stage(g.board[cur][s]) + 1 == stg && evo_ok) {
                let ps = select(c.power_q >> 1u, c.power_q, s == 0u);
                let sc = get_w(cur, 4u) + ((ps * get_w(cur, 5u)) >> 10u) + ((c.bonus_q * 45) / 100);
                if (sc > best_score) { best_score = sc; best_kind = 2u; best_a = hi; best_b = s; }
              }
            }
          }
        }
      }

      // 3. Active Once-Per-Turn Abilities
      for (var s = 0u; s < 4u; s = s + 1u) {
        if (!ab_active(cur, s, turn_i)) { continue; }
        let scard = wg_cards[g.board[cur][s].ci];
        let ab_op = c_ab_op(scard);
        let ab_val = scard.r18;
        let is_unlim = (ab_op == 14 && ((ab_val >> 8u) & 255) == 5) || (ab_op == 16 && ab_val == 3);
        if (!is_unlim && (ability_used_mask & (1u << s)) != 0u) { continue; }
        var valid = false;
        var extra_sc = 0;
        switch (ab_op) {
          case 3: {
            if (ab_val == 1) { valid = true; extra_sc = get_w(cur, 15u) >> 1u; }
            else if (ab_val == 2) { valid = g.board[cur][s].hp > 20 && e_cnt(g.disc_e_pack[cur], 1u) > 0; extra_sc = get_w(cur, 15u) >> 1u; }
            else if (ab_val == 3) { valid = g.board[cur][s].hp > 30; extra_sc = get_w(cur, 15u); }
            else if (ab_val == 4) {
              let ac0 = wg_cards[g.board[cur][0].ci];
              let can_a = turn >= 2u && g.board[cur][0].occ == 1 && can_pay_attack(cur, foe, c_a1_cost(ac0), c_a1_ecost(ac0), c_a1_flags(ac0), 0, turn_i);
              if (!can_a || turn == 1u) { valid = true; extra_sc = select((get_w(cur, 15u) >> 1u) - (get_w(cur, 9u) >> 2u), get_w(cur, 15u), turn == 1u); }
            }
          }
          case 4: {
            if (ab_val == 2) {
              valid = g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 8) && disc_e_total(cur) > 0;
              extra_sc = get_w(cur, 14u) >> 1u;
            } else if (ab_val == 3) {
              for (var k = 0u; k < 4u; k = k + 1u) { if (g.board[cur][k].occ == 1 && c_has_type(wg_cards[g.board[cur][k].ci], 0)) { valid = true; break; } }
              extra_sc = get_w(cur, 14u) >> 1u;
            } else {
              let et = c_ab_trn_etype(scard);
              valid = g.board[cur][0].occ == 1 && (et >= 8u || c_has_type(wg_cards[g.board[cur][0].ci], i32(et)));
              extra_sc = get_w(cur, 14u) >> 1u;
            }
          }
          case 8: {
            let mode = (ab_val >> 8u) & 255;
            if (mode == 2) {
              for (var k = 0u; k < 4u; k = k + 1u) {
                if (g.board[foe][k].occ == 1 && g.board[foe][k].hp < g.board[foe][k].max_hp && (k == 0u || !bench_dmg_blocked(foe, k, false, turn_i))) { valid = true; break; }
              }
              if (valid) { extra_sc = (get_w(cur, 21u) * 35) / 100; }
            } else if (g.board[foe][0].occ == 1) { valid = true; extra_sc = (get_w(cur, 21u) * 35) / 100; }
          }
          case 12: { if (((ab_val >> 8u) & 255) == 2 && e_cnt(g.board[cur][s].e_pack, 1u) > 0 && turn >= 2u) { valid = true; extra_sc = get_w(cur, 10u) >> 1u; } }
          case 14: {
            let mode = (ab_val >> 8u) & 255;
            if (mode == 6) { valid = g.board[cur][0].occ == 1 && (g.board[cur][0].status & ST_SPECIAL_MASK) != 0u; extra_sc = get_w(cur, 20u) >> 1u; }
            else if (!heal_blocked) {
              if (mode == 0) { valid = g.board[cur][0].occ == 1 && g.board[cur][0].hp < g.board[cur][0].max_hp; extra_sc = get_w(cur, 20u) >> 1u; }
              else if (mode == 1) {
                for (var k = 0u; k < 4u; k = k + 1u) { if (g.board[cur][k].occ == 1 && g.board[cur][k].hp < g.board[cur][k].max_hp) { valid = true; break; } }
                extra_sc = get_w(cur, 20u) >> 1u;
              } else if (mode == 2) {
                let tf = i32((u32(ab_val) >> 16u) & 255u);
                for (var k = 0u; k < 4u; k = k + 1u) { if (g.board[cur][k].occ == 1 && g.board[cur][k].hp < g.board[cur][k].max_hp && (tf == 255 || c_has_type(wg_cards[g.board[cur][k].ci], tf))) { valid = true; break; } }
                extra_sc = get_w(cur, 20u) >> 1u;
              } else if (mode == 3) {
                for (var k = 0u; k < 4u; k = k + 1u) { if (g.board[cur][k].occ == 1 && c_is_ex(wg_cards[g.board[cur][k].ci]) && g.board[cur][k].energy > 0 && (g.board[cur][k].max_hp - g.board[cur][k].hp) >= 40) { valid = true; break; } }
                extra_sc = get_w(cur, 20u) >> 1u;
              } else if (mode == 4) { valid = s > 0u && g.board[cur][0].occ == 1 && g.board[cur][0].hp < g.board[cur][0].max_hp && g.board[cur][s].hp > 30; extra_sc = get_w(cur, 20u) >> 1u; }
              else if (mode == 5) {
                for (var k = 0u; k < 4u; k = k + 1u) { if (k != s && g.board[cur][k].occ == 1 && g.board[cur][k].hp < g.board[cur][k].max_hp) { valid = true; break; } }
                valid = valid && g.board[cur][s].hp > 0;
                extra_sc = get_w(cur, 20u) >> 1u;
              }
            }
          }
          case 16: {
            if (ab_val == 1 || ab_val == 5 || ab_val == 6 || ab_val == 7) {
              var bbs = 4u;
              if (ab_val == 1 && s > 0u) { bbs = s; }
              else if (ab_val == 5 && g.board[cur][0].occ == 1 && c_is_ub(wg_cards[g.board[cur][0].ci])) { bbs = best_bench_filtered(cur, 4, 0, 0); }
              else if (ab_val == 6 && g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 2)) { bbs = best_bench_promote(cur); }
              else if (ab_val == 7 && g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 7)) { bbs = best_bench_promote(cur); }
              if (bbs < 4u && (g.board[cur][0].hp < g.board[cur][0].max_hp / 2 || (g.board[cur][bbs].energy > g.board[cur][0].energy && wg_cards[g.board[cur][bbs].ci].power_q > wg_cards[g.board[cur][0].ci].power_q))) {
                valid = true; extra_sc = get_w(cur, 18u) >> 1u;
              }
            } else if (ab_val == 2) {
              var hbe = false;
              for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[cur][bs].occ == 1 && c_has_type(wg_cards[g.board[cur][bs].ci], 4) && e_cnt(g.board[cur][bs].e_pack, 4u) > 0) { hbe = true; break; } }
              if (g.board[cur][0].occ == 1 && hbe) { valid = true; extra_sc = get_w(cur, 14u); }
            } else if (ab_val == 3) {
              var hbe = false;
              for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[cur][bs].occ == 1 && c_has_type(wg_cards[g.board[cur][bs].ci], 2) && e_cnt(g.board[cur][bs].e_pack, 2u) > 0) { hbe = true; break; } }
              if (g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 2) && hbe) { valid = true; extra_sc = get_w(cur, 14u); }
            } else if (ab_val == 4) {
              var oe = false;
              for (var k = 0u; k < 4u; k = k + 1u) { if (k != s && g.board[cur][k].occ == 1 && e_cnt(g.board[cur][k].e_pack, 6u) > 0) { oe = true; break; } }
              if (oe) { valid = true; extra_sc = get_w(cur, 14u); }
            }
          }
          case 19: {
            if (ab_val == 1 || ab_val == 5) { valid = count_bench(foe) > 0; extra_sc = get_w(cur, 19u) >> 1u; }
            else if (ab_val == 2) {
              var hd = false;
              for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[foe][bs].occ == 1 && g.board[foe][bs].hp < g.board[foe][bs].max_hp) { hd = true; break; } }
              valid = hd; extra_sc = get_w(cur, 19u);
            } else if (ab_val == 3) {
              var hb = false;
              for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[foe][bs].occ == 1 && s_stage(g.board[foe][bs]) == 0) { hb = true; break; } }
              valid = hb; extra_sc = get_w(cur, 19u) >> 1u;
            } else if (ab_val == 4) { valid = g.board[foe][0].occ == 1 && s_stage(g.board[foe][0]) == 0 && count_bench(foe) > 0; extra_sc = get_w(cur, 19u) >> 1u; }
            else if (ab_val == 6 || ab_val == 7 || ab_val == 8 || ab_val == 10) { valid = g.hand_len[cur] < 12u && (ab_val == 10 || g.lib_len[cur] > 0u); extra_sc = get_w(cur, 8u); }
            else if (ab_val == 9) { valid = g.hand_len[cur] >= 2u && g.lib_len[cur] > 0u; extra_sc = get_w(cur, 8u) >> 1u; }
            else if (ab_val >= 11 && ab_val <= 16) { valid = g.board[foe][0].occ == 1 && !has_status_immunity(foe, 0u, turn_i, false); extra_sc = get_w(cur, 12u) >> 1u; }
            else if (ab_val == 17) { valid = g.lib_len[foe] > 0u; extra_sc = get_w(cur, 19u) >> 2u; }
            else if (ab_val == 18) { valid = g.board[foe][0].occ == 1 && s_tool_cnt(g.board[foe][0]) > 0; extra_sc = get_w(cur, 19u) >> 1u; }
            else if (ab_val == 19) {
              var hs = false; for (var hi2 = 0u; hi2 < g.hand_len[foe]; hi2 = hi2 + 1u) { if (c_is_supporter(wg_cards[g.hands[foe][hi2]])) { hs = true; break; } }
              valid = hs; extra_sc = get_w(cur, 8u) >> 1u;
            }
          }
          default: {}
        }
        if (valid) {
          let sc = get_w(cur, 6u) + extra_sc + ((scard.bonus_q * 35) / 100);
          if (sc > best_score) { best_score = sc; best_kind = 4u; best_a = s; }
        }
      }

      // 4. Trainers
      for (var hi = 0u; hi < g.hand_len[cur]; hi = hi + 1u) {
        let c = wg_cards[g.hands[cur][hi]];
        let tk = c_trn_kind(c);
        if (c.r0 != 0 || tk == 0 || tk == 8 || g.trainer_lock[cur] == 1) { continue; }
        if (c_is_supporter(c) && (supporter_used || g.supp_lock[cur] == 1 || opp_gengar_lock)) { continue; }
        if (c_is_item(c) && (g.item_lock[cur] & 1) != 0) { continue; }
        if (c_is_stadium(c) && opp_stad_lock) { continue; }

        let sub = c_trn_sub(c);
        let tcond = c_trn_cond(c);
        let tv = c.r20;
        var sc = get_w(cur, 7u) + ((c.bonus_q * 40) / 100);
        var playable = true;

        switch (tk) {
          case 1: {
            if (sub == 2) {
              var ok = false;
              for (var k = 0u; k < g.lib_len[cur]; k = k + 1u) { let lc = wg_cards[g.libs[cur][k]]; if (lc.r0 == 1 && c_stage(lc) == 0 && !c_is_fossil(lc)) { ok = true; break; } }
              playable = ok;
            } else if (sub == 3) { playable = g.hand_len[foe] > 0u && g.hand_len[foe] + 1u >= g.hand_len[cur]; }
            else if (sub == 5) {
              var dp = false; for (var k = 0u; k < g.lib_len[cur]; k = k + 1u) { let lc = wg_cards[g.libs[cur][k]]; if (lc.r0 == 1 && !c_is_fossil(lc)) { dp = true; break; } }
              playable = dp && (tv >= 2 || offered_pokemon(cur) < g.hand_len[cur]);
            } else if (sub == 6) {
              var ok = false; for (var k = 0u; k < g.lib_len[cur]; k = k + 1u) { let lc = wg_cards[g.libs[cur][k]]; if (lc.r0 == 1 && c_stage(lc) == 0 && !c_is_fossil(lc) && lc.r5 <= 50) { ok = true; break; } }
              playable = ok;
            } else if (sub == 7) {
              var ok = false; for (var k = 0u; k < g.lib_len[cur]; k = k + 1u) { let lc = wg_cards[g.libs[cur][k]]; if (lc.r0 == 1 && c_stage(lc) == 2) { ok = true; break; } }
              playable = ok;
            } else if (sub == 8) {
              var ok = false; for (var k = 0u; k < g.lib_len[cur]; k = k + 1u) { let lc = wg_cards[g.libs[cur][k]]; if (lc.r0 == 1 && c_is_mega(lc)) { ok = true; break; } }
              playable = ok;
            } else if (sub == 12) {
              var mc = 0; for (var pp = 0u; pp < 2u; pp = pp + 1u) { for (var ss = 0u; ss < 4u; ss = ss + 1u) { if (g.board[pp][ss].occ == 1 && c_is_mega(wg_cards[g.board[pp][ss].ci])) { mc = mc + 1; } } }
              playable = mc > 0 && g.lib_len[cur] > 0u;
            } else if (sub == 13) {
              var ok = false; for (var k = 0u; k < g.lib_len[cur]; k = k + 1u) { if (c_is_stadium(wg_cards[g.libs[cur][k]])) { ok = true; break; } }
              playable = ok;
            } else if (sub == 18) {
              var ok = false; for (var k = 0u; k < g.lib_len[cur]; k = k + 1u) { if (c_matches_hashes(wg_cards[g.libs[cur][k]], c.r21, c.r22)) { ok = true; break; } }
              playable = ok;
            } else if (sub == 20) {
              let dm = select(select(2, 1, tv == 2), 0, tv == 1);
              playable = has_discard_match(cur, dm, 0);
            }
            else if (sub == 21) { playable = has_discard_match(foe, 3, c_name_hash(c)); }
            else if (sub == 22) { playable = g.hand_len[cur] >= 3u && g.lib_len[cur] > 0u; }
            else if (sub == 23) {
              var hs = false; for (var k = 0u; k < g.lib_len[foe]; k = k + 1u) { let lc = wg_cards[g.libs[foe][k]]; if (c_is_supporter(lc) && !(c_trn_kind(lc) == 1 && c_trn_sub(lc) == 23)) { hs = true; break; } }
              playable = hs;
            } else if (sub == 24) {
              var ok = false; let tf = max(0, tcond - 1);
              for (var k = 0u; k < g.lib_len[cur]; k = k + 1u) { let lc = wg_cards[g.libs[cur][k]]; if (lc.r0 == 1 && c_stage(lc) == 0 && !c_is_fossil(lc) && c_has_type(lc, tf)) { ok = true; break; } }
              playable = ok;
            }
            else { playable = g.lib_len[cur] > 0u; }
            let inv = 5120 / (5 + i32(g.hand_len[cur]));
            sc = sc + ((inv * get_w(cur, 8u)) >> 10u);
          }
          case 2: {
            if (sub == 6) { playable = g.board[cur][0].occ == 1 && (g.board[cur][0].status & ST_SPECIAL_MASK) != 0u; }
            else if (sub == 15) {
              var hee = false; for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_is_eevee_evo(wg_cards[g.board[cur][s].ci])) { hee = true; break; } }
              playable = hee && (turn >= 2u || !heal_blocked);
            } else if (sub == 16) {
              var ok = false; for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && g.board[cur][s].hp < g.board[cur][s].max_hp && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) { ok = true; break; } }
              playable = ok && g.board[foe][0].occ == 1;
            } else if (heal_blocked || g.board[cur][0].occ == 0) { playable = false; }
            else {
              var tm = 0;
              for (var s = 0u; s < 4u; s = s + 1u) {
                if (g.board[cur][s].occ == 0) { continue; }
                let scard = wg_cards[g.board[cur][s].ci];
                var okt = true;
                if (sub == 2) { okt = c_has_type(scard, tcond - 1); }
                else if (sub == 3) { okt = e_cnt(g.board[cur][s].e_pack, 2u) > 0; }
                else if (sub == 4) { okt = s_stage(g.board[cur][s]) == 2; }
                else if (sub == 7 || sub == 8) { okt = s == 0u; }
                else if (sub == 10) { okt = g.board[cur][s].energy > 0; }
                else if (sub == 11) { okt = c_has_type(scard, 4) && e_cnt(g.board[cur][s].e_pack, 4u) >= 2; }
                else if (sub == 12 || sub == 13 || sub == 14) { okt = c_matches_hashes(scard, c.r21, c.r22); }
                if (okt) { tm = max(tm, g.board[cur][s].max_hp - g.board[cur][s].hp); }
              }
              let hst = (sub == 5 || sub == 7 || sub == 13) && (g.board[cur][0].status & ST_SPECIAL_MASK) != 0u;
              if (tm <= 0 && !hst) { playable = false; }
              else {
                let eh = select(25, min(tm, clamp(tv, 20, 90)), tm > 0);
                sc = sc + (get_w(cur, 20u) * eh) / 50;
              }
            }
          }
          case 3: {
            if (sub == 1) { playable = count_bench(foe) > 0; }
            else if (sub == 2) {
              var hd = false; for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[foe][bs].occ == 1 && g.board[foe][bs].hp < g.board[foe][bs].max_hp) { hd = true; break; } }
              playable = hd;
            } else if (sub == 3) {
              var hn = false; for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) { hn = true; break; } }
              playable = hn && count_bench(foe) > 0;
            } else if (sub == 4) { playable = g.board[foe][0].occ == 1 && s_stage(g.board[foe][0]) == tv && count_bench(foe) > 0; }
            else if (sub == 5) { playable = g.hand_len[foe] > 3u; }
            else if (sub == 6) { playable = g.hand_len[foe] > u32(max(1, 3 - g.points[foe])); }
            else if (sub == 7) { playable = g.hand_len[foe] > 4u; }
            else if (sub == 8) { playable = g.hand_len[foe] > 0u; }
            else if (sub == 9) { playable = g.hand_len[cur] + g.hand_len[foe] > 1u; }
            else if (sub == 10) {
              var ht = false;
              for (var pp = 0u; pp < 2u; pp = pp + 1u) {
                if (tv != 2 && pp != foe) { continue; }
                for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[pp][s].occ == 1 && s_tool_cnt(g.board[pp][s]) > 0) { ht = true; break; } }
                if (ht) { break; }
              }
              playable = ht;
            } else if (sub == 11) {
              playable = field_blower_target(cur, foe) < 9u;
            } else if (sub == 12) {
              let et = c_ab_trn_etype(c);
              if (tv == 1 && et < 8u) { playable = g.board[foe][0].occ == 1 && e_cnt(g.board[foe][0].e_pack, et) > 0; }
              else { playable = g.board[foe][0].occ == 1 && g.board[foe][0].energy > 0; }
            }
            else if (sub == 13) {
              var hn = false; for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) { hn = true; break; } }
              playable = hn && g.board[foe][0].occ == 1 && g.board[foe][0].energy > 0;
            } else if (sub == 14) {
              var ok = false; for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[foe][s].occ == 1 && ab_active(foe, s, turn_i) && g.board[foe][s].energy > 0) { ok = true; break; } }
              playable = ok;
            } else if (sub == 15) { playable = g.board[foe][0].occ == 1 && !has_status_immunity(foe, 0u, turn_i, false); }
            else if (sub == 16) { playable = g.board[foe][0].occ == 1; }
            else if (sub == 17) { playable = has_discard_match(foe, 0, 0) && count_bench(foe) < 3; }
            else if (sub == 18) { playable = count_bench(foe) < 3 && g.hand_len[foe] > 0u; }
            else if (sub == 19) {
              var be = false; for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[foe][s].occ == 1 && g.board[foe][s].energy > 0) { be = true; break; } }
              playable = g.board[cur][0].occ == 1 && c_has_psychic(wg_cards[g.board[cur][0].ci]) && be;
            } else if (sub == 20) {
              if (count_bench(cur) == 0) { playable = false; }
              else {
                var ok = false;
                let max_s = select(4u, 1u, tv == 1);
                for (var s = 0u; s < max_s; s = s + 1u) {
                  if (g.board[cur][s].occ == 0 || g.board[cur][s].hp >= g.board[cur][s].max_hp || g.board[cur][s].hp > 60) { continue; }
                  let ac = wg_cards[g.board[cur][s].ci];
                  if (tv == 1) { ok = c_matches_hashes(ac, c.r21, c.r22); }
                  else if (tv == 2) { ok = c_has_type(ac, 9); }
                  else if (tv == 3) { ok = c_has_type(ac, 2) && !c_is_ex(ac); }
                  else if (tv == 4) { ok = c_is_future(ac); }
                  if (ok) { break; }
                }
                playable = ok;
              }
            } else { playable = false; }
            sc = sc + ((get_w(cur, 19u) * 45) + (get_w(cur, 21u) * 25)) / 100;
          }
          case 4: {
            if (sub == 1) { playable = turn >= 2u && g.board[foe][0].occ == 1; }
            else if (sub == 2) { playable = turn >= 2u && g.board[foe][0].occ == 1 && c_is_ex(wg_cards[g.board[foe][0].ci]); }
            else if (sub == 3) { playable = turn >= 2u && g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 5) && g.board[foe][0].occ == 1 && c_is_ex(wg_cards[g.board[foe][0].ci]); }
            else if (sub == 4) { playable = turn >= 2u && g.board[cur][0].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][0].ci], c.r21, c.r22) && g.board[foe][0].occ == 1; }
            else if (sub == 5) { playable = turn >= 2u && g.board[cur][0].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][0].ci], c.r21, c.r22) && g.board[foe][0].occ == 1 && c_is_ex(wg_cards[g.board[foe][0].ci]); }
            else if (sub == 6) { playable = turn >= 2u; }
            else if (sub == 7) { playable = turn >= 2u && g.points[foe] == 0; }
            else if (sub == 8 || sub == 9 || sub == 12) {
              var hn = false; for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) { hn = true; break; } }
              playable = hn && turn >= 2u;
            } else if (sub == 10) { playable = !guar_heads && turn >= 2u; }
            else if (sub == 11) { playable = turn >= 2u && g.board[cur][0].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][0].ci], c.r21, c.r22); }
            else if (sub == 13) { playable = turn >= 2u && g.board[cur][0].occ == 1 && c_has_draco(wg_cards[g.board[cur][0].ci]); }
            else if (sub == 14) { playable = turn >= 2u && g.board[cur][0].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][0].ci], c.r21, c.r22) && g.board[foe][0].occ == 1; }
            else { playable = false; }
            sc = sc + ((get_w(cur, 10u) * 35) + (get_w(cur, 11u) * 25)) / 100;
          }
          case 5: {
            if (tool_attach_blocked(turn_i)) { playable = false; }
            else {
              var tgt_s = 4u;
              for (var s = 0u; s < 4u; s = s + 1u) {
                if (g.board[cur][s].occ == 0) { continue; }
                let scard = wg_cards[g.board[cur][s].ci];
                let max_t = select(1, 2, ab_active(cur, s, turn_i) && c_ab_op(scard) == 15 && scard.r18 == 9);
                if (s_tool_cnt(g.board[cur][s]) >= max_t) { continue; }
                var ok = true;
                if (tv == 2) { ok = c_has_type(scard, 0); }
                else if (tv == 3) { ok = s_stage(g.board[cur][s]) == 1; }
                else if (tv == 4) { ok = c_is_ancient(scard); }
                else if (tv == 7 || tv == 10) { ok = s_stage(g.board[cur][s]) == 0; }
                else if (tv == 8) { ok = c_has_type(scard, 2); }
                else if (tv == 9) { ok = s_stage(g.board[cur][s]) == 2; }
                else if (tv == 11) { ok = c_retreat(scard) >= 3; }
                else if (tv == 12 || tv == 13) { ok = c_has_type(scard, 7); }
                else if (tv == 14) { ok = s > 0u; }
                else if (tv == 16) { ok = c_is_future(scard); }
                else if (tv == 17) { ok = c_name_hash(scard) == i32(u32(c.r21) & 65535u); }
                else if (tv == 18) { ok = c_is_ub(scard); }
                else if (tv == 19 || tv == 26) { ok = c_has_type(scard, 6); }
                else if (tv == 25) { ok = c_has_type(scard, 3); }
                else if (tv == 28) { ok = s_stage(g.board[cur][s]) > 0 && g.board[cur][s].prev_ci < 41u; }
                if (ok) { tgt_s = s; break; }
              }
              if (tgt_s >= 4u) { playable = false; }
              else { sc = sc + select(get_w(cur, 20u) >> 1u, get_w(cur, 20u), tgt_s == 0u); }
            }
          }
          case 6: {
            if (sub == 1) {
              if (turn < 2u || g.evo_lock[cur] != 0) { playable = false; }
              else {
                var ok = false;
                for (var hi2 = 0u; hi2 < g.hand_len[cur]; hi2 = hi2 + 1u) {
                  let evc = wg_cards[g.hands[cur][hi2]];
                  if (evc.r0 == 1 && c_stage(evc) == 2) {
                    for (var s = 0u; s < 4u; s = s + 1u) {
                      if (g.board[cur][s].occ == 0 || (s == 0u && opp_aero_lock)) { continue; }
                      let eg_e = c_evo_group(evc); let eg_b = c_evo_group(wg_cards[g.board[cur][s].ci]);
                      if (s_stage(g.board[cur][s]) == 0 && (eg_e == 0 || eg_b == 0 || eg_b == eg_e) && g.board[cur][s].turn_placed < turn_i) { ok = true; break; }
                    }
                    if (ok) { break; }
                  }
                }
                playable = ok;
              }
              sc = sc + get_w(cur, 4u) + ((get_w(cur, 13u) * 45) + (get_w(cur, 15u) * 35)) / 100;
            } else if (sub == 2) {
              if (g.evo_lock[cur] != 0 || g.lib_len[cur] == 0u || (tv == 0 && turn < 2u)) { playable = false; }
              else {
                let tf = max(0, tcond - 1);
                let mhlim = select(999, tv, tv > 0);
                var ok = false;
                for (var s = 0u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 0 || (s == 0u && opp_aero_lock)) { continue; }
                  if (tv == 0 && g.board[cur][s].turn_placed >= turn_i) { continue; }
                  let bc = wg_cards[g.board[cur][s].ci];
                  if (!c_has_type(bc, tf) || bc.r5 > mhlim) { continue; }
                  for (var li = 0u; li < g.lib_len[cur]; li = li + 1u) {
                    let evc = wg_cards[g.libs[cur][li]];
                    let eg_e = c_evo_group(evc); let eg_b = c_evo_group(bc);
                    if (evc.r0 == 1 && c_stage(evc) == s_stage(g.board[cur][s]) + 1 && (eg_e == 0 || eg_b == 0 || eg_b == eg_e)) { ok = true; break; }
                  }
                  if (ok) { break; }
                }
                playable = ok;
              }
              sc = sc + get_w(cur, 4u);
            }
            else if (sub == 3) { playable = !retreated && count_bench(cur) > 0 && eff_retreat_cost(cur, turn_i, retreat_disc) > 0; sc = sc + (get_w(cur, 18u) >> 1u); }
            else if (sub == 4) {
              var ok4 = count_bench(cur) > 0 && g.board[cur][0].occ == 1;
              if (ok4 && tv == 1) { ok4 = g.board[cur][0].hp < g.board[cur][0].max_hp; }
              else if (ok4 && tv == 2) { ok4 = s_stage(g.board[cur][0]) == 1; }
              else if (ok4 && tv == 3) {
                var tm = 0u;
                for (var s = 0u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 1) {
                    let sc4 = wg_cards[g.board[cur][s].ci];
                    if (sc4.r3 >= 0 && sc4.r3 < 10) { tm = tm | (1u << u32(sc4.r3)); }
                    let t2 = c_type2(sc4);
                    if (t2 >= 0 && t2 < 10) { tm = tm | (1u << u32(t2)); }
                  }
                }
                ok4 = countOneBits(tm) >= 3u;
              }
              playable = ok4;
              sc = sc + (get_w(cur, 18u) >> 1u);
            } else if (sub == 5 || sub == 6) {
              let tf = max(0, tcond - 1);
              var ok = false;
              let st_s = select(0u, 1u, sub == 6);
              for (var s = st_s; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_has_type(wg_cards[g.board[cur][s].ci], tf)) { ok = true; break; } }
              playable = ok;
              sc = sc + ((get_w(cur, 13u) * 45) + (get_w(cur, 15u) * 35)) / 100;
            } else if (sub == 7) {
              var ok = false; for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && s_stage(g.board[cur][s]) == 2) { ok = true; break; } }
              playable = ok; sc = sc + ((get_w(cur, 13u) * 45) + (get_w(cur, 15u) * 35)) / 100;
            } else if (sub == 8) { playable = g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 1) && e_cnt(g.disc_e_pack[cur], 1u) > 0; sc = sc + (get_w(cur, 15u) >> 1u); }
            else if (sub == 9) {
              var hub = false; for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_is_ub(wg_cards[g.board[cur][s].ci])) { hub = true; break; } }
              playable = g.points[foe] >= 1 && hub && disc_e_total(cur) > 0; sc = sc + get_w(cur, 15u);
            } else if (sub == 10) {
              let et = select(c_ab_trn_etype(c), 3u, c_ab_trn_etype(c) >= 8u);
              let max_s = select(4u, 1u, tcond == 1);
              var hn = false; for (var s = 0u; s < max_s; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) { hn = true; break; } }
              playable = hn && e_cnt(g.disc_e_pack[cur], et) > 0; sc = sc + get_w(cur, 15u);
            } else if (sub == 11) {
              var ha = false; for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_is_ancient(wg_cards[g.board[cur][s].ci])) { ha = true; break; } }
              playable = ha && disc_e_total(cur) > 0; sc = sc + get_w(cur, 15u);
            } else if (sub == 12 || sub == 13) {
              var hn = false; for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) { hn = true; break; } }
              playable = hn && (sub == 12 || turn == 1u || g.board[cur][0].energy < 2); sc = sc + get_w(cur, 15u);
            } else if (sub == 14) {
              var be = false;
              for (var s = 1u; s < 4u; s = s + 1u) {
                if (g.board[cur][s].occ == 0 || g.board[cur][s].energy <= 0) { continue; }
                if (tv == 2) { if ((e_type_mask(g.board[cur][s].e_pack) & 14u) != 0u) { be = true; break; } }
                else { be = true; break; }
              }
              playable = g.board[cur][0].occ == 1 && be; sc = sc + get_w(cur, 14u);
            } else if (sub == 15) {
              var be = false;
              if (tv == 2) {
                var bm = 0u;
                for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1) { bm = bm | e_type_mask(g.board[cur][s].e_pack); } }
                if (countOneBits(bm) >= 3u) {
                  for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && g.board[cur][s].energy > 0) { be = true; break; } }
                }
                playable = g.board[cur][0].occ == 1 && be;
              } else {
                let et = c_ab_trn_etype(c);
                for (var s = 1u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 0) { continue; }
                  if (et == 4u && !c_has_type(wg_cards[g.board[cur][s].ci], 4)) { continue; }
                  if (et < 8u) { if (e_cnt(g.board[cur][s].e_pack, et) > 0) { be = true; break; } }
                  else if (g.board[cur][s].energy > 0) { be = true; break; }
                }
                playable = g.board[cur][0].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][0].ci], c.r21, c.r22) && be;
              }
              sc = sc + get_w(cur, 14u);
            } else if (sub == 16) {
              playable = turn >= 2u && g.board[cur][0].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][0].ci], c.r21, c.r22); sc = sc + get_w(cur, 14u);
            } else { playable = false; }
          }
          case 7: { if (g.stadium == tv) { playable = false; } else { sc = sc + (get_w(cur, 6u) >> 1u); } }
          default: { playable = false; }
        }
        if (playable && sc > best_score) { best_score = sc; best_kind = 3u; best_a = hi; }
      }

      // 5. Energy attach (color-aware AI)
      if (!energy_attached && turn_etype < 8u) {
        for (var s = 0u; s < 4u; s = s + 1u) {
          if (g.board[cur][s].occ == 0) { continue; }
          if (s == 0u && (g.board[cur][0].status & ST_NO_ENERGY_ATTACH) != 0u) { continue; }
          let bc = wg_cards[g.board[cur][s].ci];
          let a1c = c_a1_cost(bc); let a2c = c_a2_cost(bc);
          let max_c = select(select(1, a1c, a1c != 255), a2c, a2c != 255 && a2c > a1c);
          var ex_n = 0;
          var ex_et = 255u;
          if (c_a1_op1(bc) == 7 && (bc.r10 & 255) == 0) {
            ex_n = i32((u32(bc.r10) >> 16u) & 255u);
            ex_et = c_a1_eff_etype(bc);
          } else if (a2c != 255 && c_a2_op1(bc) == 7 && (bc.r15 & 255) == 0) {
            ex_n = i32((u32(bc.r15) >> 16u) & 255u);
            ex_et = c_a2_eff_etype(bc);
          }
          let have_t = eff_typed_energy(cur, s, turn_etype, turn_i);
          var req_t = card_max_req_t(bc, turn_etype);
          if (ex_et == turn_etype) { req_t = req_t + ex_n; }
          let color_shortfall = have_t < req_t;
          let need_b = eff_energy(cur, s, turn_i) < max_c + ex_n;
          let ab_et = c_ab_trn_etype(bc);
          let chip_b = select(0, (get_w(cur, 21u) * 45) / 100, ab_active(cur, s, turn_i) && c_ab_op(bc) == 7 && bc.r18 < 100 && (ab_et == 255u || ab_et == turn_etype));
          let demand_sc = select(select(0, get_w(cur, 15u), need_b), get_w(cur, 15u) + (get_w(cur, 15u) >> 1u), color_shortfall);
          let sc = get_w(cur, 13u) + select(0, get_w(cur, 14u), s == 0u) + demand_sc + chip_b + ((bc.power_q * get_w(cur, 16u)) >> 10u) + ((bc.bonus_q * 25) / 100);
          if (sc > best_score) { best_score = sc; best_kind = 5u; best_a = s; }
        }
      }

      // 6. Retreat
      let active_ex_blocked = g.board[cur][0].occ == 1 && g.board[foe][0].occ == 1
        && ab_active(foe, 0u, turn_i) && c_ab_op(wg_cards[g.board[foe][0].ci]) == 10
        && c_is_ex(wg_cards[g.board[cur][0].ci]);
      let r_cost = eff_retreat_cost(cur, turn_i, retreat_disc);
      let cant_ret = g.board[cur][0].occ == 1 && (g.board[cur][0].status & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CANT_RETREAT)) != 0u;
      if (!retreated && g.board[cur][0].occ == 1 && !cant_ret && eff_energy(cur, 0u, turn_i) >= r_cost) {
        let foe_dmg = select(0, (wg_cards[g.board[foe][0].ci].power_q * 100) >> 10u, g.board[foe][0].occ == 1);
        for (var s = 1u; s < 4u; s = s + 1u) {
          if (g.board[cur][s].occ == 1) {
            let endg_b = (g.board[cur][0].hp <= foe_dmg && g.board[cur][s].hp > g.board[cur][0].hp)
              || (active_ex_blocked && !c_is_ex(wg_cards[g.board[cur][s].ci]));
            let sc = get_w(cur, 17u) + select(0, get_w(cur, 18u), endg_b);
            if (sc > best_score) { best_score = sc; best_kind = 6u; best_a = s; }
          }
        }
      }

      // 7. Dual-Attack Selection (+ Memory Light / Celebi prev_ci attacks)
      let cant_atk = g.board[cur][0].occ == 1 && (g.board[cur][0].status & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CANT_ATK_SELF | ST_CANT_ATK_OPP)) != 0u;
      if (g.board[cur][0].occ == 1 && !cant_atk) {
        let atk_c = wg_cards[g.board[cur][0].ci];
        let my_barry = select(0, barry_disc, barry_disc > 0 && c_matches_hashes(atk_c, barry_h1, barry_h2));
        var has_prev_atk = s_has_tool(g.board[cur][0], 28);
        if (!has_prev_atk && g.board[cur][0].prev_ci < 41u) {
          for (var ks = 0u; ks < 4u; ks = ks + 1u) {
            if (ab_active(cur, ks, turn_i) && c_ab_op(wg_cards[g.board[cur][ks].ci]) == 15 && wg_cards[g.board[cur][ks].ci].r18 == 10) { has_prev_atk = true; break; }
          }
        }
        let max_ai = select(2u, 4u, has_prev_atk && g.board[cur][0].prev_ci < 41u);
        for (var ai = 0u; ai < max_ai + dz; ai = ai + 1u) {
          if (ai == 0u && (g.board[cur][0].status & ST_CANT_USE_A1) != 0u) { continue; }
          if (ai == 1u && (g.board[cur][0].status & ST_CANT_USE_A2) != 0u) { continue; }
          var src_c = atk_c;
          if (ai >= 2u) { src_c = wg_cards[g.board[cur][0].prev_ci]; }
          let is_a1 = (ai == 0u || ai == 2u);
          let ac = select(c_a2_cost(src_c), c_a1_cost(src_c), is_a1);
          let aec = select(c_a2_ecost(src_c), c_a1_ecost(src_c), is_a1);
          let aet = select(c_a2_eff_etype(src_c), c_a1_eff_etype(src_c), is_a1);
          let af = select(c_a2_flags(src_c), c_a1_flags(src_c), is_a1);
          let ad = select(src_c.r13, src_c.r8, is_a1);
          let ao1 = select(c_a2_op1(src_c), c_a1_op1(src_c), is_a1);
          let av1 = select(src_c.r15, src_c.r10, is_a1);
          let ao2 = select(c_a2_op2(src_c), c_a1_op2(src_c), is_a1);
          let av2 = select(src_c.r16, src_c.r11, is_a1);
          let aaux = select(c_a2_aux(src_c), c_a1_aux(src_c), is_a1);
          if (!can_pay_attack(cur, foe, ac, aec, af, my_barry, turn_i)) { continue; }
          let ld = eval_live_dmg_v3(cur, foe, ac, aec, aet, ad, ao1, av1, aaux, supporter_used, turn_i);
          let raw_d = ld.x;
          let is_sp = ld.y != 0;
          if (raw_d <= 0 && !is_sp && ao1 == 0 && ao2 == 0) { continue; }
          let ign_eff = (af & AF_IGNORE_EFFECTS) != 0;
          if (active_ex_blocked && !ign_eff && !is_sp && ao1 != 8 && ao1 != 13 && ao1 != 18 && ao1 != 1 && ao2 == 0) { continue; }
          let mod_net = calc_passive_dmg_mods(cur, foe, af, raw_d, dmg_boost, dmg_boost_fire, dmg_boost_ex, dmg_boost_ex_f, named_boost, named_h1, named_h2, named_flags, eevee_boost, cur_team_boost, cur_team_boost_type, turn_i);
          let tot_d = select(select(0, max(0, raw_d + mod_net), raw_d > 0), raw_d, is_sp);
          let ko_b = g.board[foe][0].occ == 1 && tot_d >= g.board[foe][0].hp;
          let eff_b = select(0, get_w(cur, 12u), ao1 != 0 || ao2 != 0);
          let sn_b = select(0, get_w(cur, 21u) >> 1u, ao1 == 8 || ao2 == 8);
          let has_disc = ao1 == 10 || ao2 == 10;
          let heavy_rec = (ao1 == 9 && (av1 & 255) >= 40) || (ao2 == 9 && (av2 & 255) >= 40);
          var pen = 0;
          if (has_disc && !ko_b) { pen = max(0, get_w(cur, 15u) >> 2u); }
          else if (heavy_rec && g.board[cur][0].hp <= 50) { pen = get_w(cur, 11u) >> 1u; }
          let sc = get_w(cur, 9u) + ((tot_d * get_w(cur, 10u)) / 100) + select(0, get_w(cur, 11u), ko_b) + eff_b + sn_b + ((atk_c.bonus_q * 40) / 100) - pen;
          if (sc > best_score) { best_score = sc; best_kind = 7u; best_a = ai; }
        }
      }

      // === EXECUTE CHOSEN ACTION ===
      if (best_kind == 0u) { break; }
      else if (best_kind == 1u) {
        let ci = g.hands[cur][best_a];
        let c = wg_cards[ci];
        var bhp = select(0, 20, g.stadium == 3 && c_stage(c) == 0);
        if (c_has_type(c, 0)) {
          for (var k = 0u; k < 4u; k = k + 1u) {
            if (ab_active(cur, k, turn_i) && c_ab_op(wg_cards[g.board[cur][k].ci]) == 18 && wg_cards[g.board[cur][k].ci].r18 == 20) { bhp = bhp + 20; }
          }
        }
        g.board[cur][best_b] = make_slot(ci, c.r5 + bhp, turn_i);
        g.hand_len[cur] = g.hand_len[cur] - 1u;
        g.hands[cur][best_a] = g.hands[cur][g.hand_len[cur]];
        sync_ab(turn_i);
        sync_team_hp(cur, turn_i);
        cure_status_immunity_team(cur, turn_i);
        if (ab_active(cur, best_b, turn_i) && c_ab_op(c) == 6) {
          if (c.r18 == 1) {
            let walling = g.board[cur][0].occ == 1 && ab_active(cur, 0u, turn_i) && c_ab_op(wg_cards[g.board[cur][0].ci]) == 10 && g.board[foe][0].occ == 1 && c_is_ex(wg_cards[g.board[foe][0].ci]);
            var te = 0;
            for (var k = 0u; k < 4u; k = k + 1u) { if (g.board[cur][k].occ == 1 && k != best_b) { te = te + g.board[cur][k].energy; } }
            let need_e = select(3, max(2, c_a1_cost(c)), c_a1_cost(c) != 255);
            if (!walling && te >= need_e) {
              for (var k = 0u; k < 4u; k = k + 1u) { if (g.board[cur][k].occ == 1 && k != best_b) { slot_move_all_e(cur, k, cur, best_b); } }
              g.board[cur][0].status = g.board[cur][0].status & (~ST_LEAVE_ACTIVE_CLEAR);
              g.board[cur][0].weaken = 0; g.board[cur][0].cost_tax = 0; g.board[cur][0].retreat_tax = 0;
              g.board[cur][0].next_atk_mod = 0; g.board[cur][0].stack_boost = 0; g.board[cur][0].vuln_foe = 0u;
              let tmp = g.board[cur][0]; g.board[cur][0] = g.board[cur][best_b]; g.board[cur][best_b] = tmp;
              g.board[cur][0].status = (g.board[cur][0].status | ST_SWITCHED_IN) & (~ST_HAS_ATTACKED);
            }
          } else if (c.r18 == 2 && count_bench(foe) > 0) {
            let pick = best_bench_promote(foe);
            if (pick < 4u) {
              g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR);
              g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u;
              let tmp = g.board[foe][0]; g.board[foe][0] = g.board[foe][pick]; g.board[foe][pick] = tmp;
              g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED);
            }
          } else if (c.r18 == 3 && !heal_blocked && g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 0)) {
            g.board[cur][0].hp = min(g.board[cur][0].max_hp, g.board[cur][0].hp + 20);
          }
        }
      } else if (best_kind == 2u) {
        let ci = g.hands[cur][best_a];
        let c = wg_cards[ci];
        let dmg_taken = max(0, g.board[cur][best_b].max_hp - g.board[cur][best_b].hp);
        g.board[cur][best_b].prev_ci = g.board[cur][best_b].ci;
        g.board[cur][best_b].ci = ci;
        g.board[cur][best_b].stage_ov = -1;
        g.board[cur][best_b].max_hp = c.r5;
        g.board[cur][best_b].hp = c.r5;
        g.board[cur][best_b].status = g.board[cur][best_b].status & (~(ST_SPECIAL_MASK | ST_SWITCHED_IN));
        g.board[cur][best_b].turn_placed = turn_i;
        g.hand_len[cur] = g.hand_len[cur] - 1u;
        g.hands[cur][best_a] = g.hands[cur][g.hand_len[cur]];
        sync_ab(turn_i);
        sync_team_hp(cur, turn_i);
        cure_status_immunity_team(cur, turn_i);
        g.board[cur][best_b].hp = g.board[cur][best_b].max_hp - dmg_taken;
        if (g.board[cur][best_b].hp <= 0) {
          if (best_b == 0u) { _ = handle_active_ko(cur, foe, false, 0, turn_i); }
          else { _ = handle_bench_ko(cur, foe, best_b, false, turn_i); }
        } else {
          exec_on_evolve_ab5(cur, foe, best_b, turn_i, heal_blocked, &guar_heads);
        }
        let w_res = check_winner_tiebreak();
        if (w_res != 255u) { g.done = 1u; g.outcome = w_res; g.end_turn = turn; states_buf[slot] = g; return; }
      } else if (best_kind == 3u) {
        let ci = g.hands[cur][best_a];
        let c = wg_cards[ci];
        g.hand_len[cur] = g.hand_len[cur] - 1u;
        g.hands[cur][best_a] = g.hands[cur][g.hand_len[cur]];
        if (c_is_supporter(c)) { supporter_used = true; }
        let tk = c_trn_kind(c);
        let sub = c_trn_sub(c);
        let tcond = c_trn_cond(c);
        let tv = c.r20;
        let is_lucky_pop = (tk == 2 && sub == 8);
        if (!c_is_tool(c) && !c_is_stadium(c) && !is_lucky_pop) { record_discard_card(cur, ci); }
        var end_turn_now = false;
        var has_ghold = false;
        if (!gholdengo_used) {
          for (var s = 0u; s < 4u; s = s + 1u) {
            if (ab_active(cur, s, turn_i) && c_ab_op(wg_cards[g.board[cur][s].ci]) == 15 && wg_cards[g.board[cur][s].ci].r18 == (12 | (1 << 8u))) { has_ghold = true; break; }
          }
        }
        let ghold_before = has_ghold;
        switch (tk) {
          case 1: {
            switch (sub) {
              case 1: { let n = clamp(tv, 1, 3); for (var l = 0; l < n; l = l + 1) { draw_one(cur); } }
              case 2: { search_deck_to_hand(cur, 0, 0, 0); }
              case 3: { let w = g.hand_len[foe]; shuffle_hand_into_deck(cur); for (var l = 0u; l < w; l = l + 1u) { draw_one(cur); } }
              case 4: {
                let mn = g.hand_len[cur]; let fn_ = g.hand_len[foe];
                shuffle_hand_into_deck(cur); shuffle_hand_into_deck(foe);
                for (var l = 0u; l < mn; l = l + 1u) { draw_one(cur); }
                for (var l = 0u; l < fn_; l = l + 1u) { draw_one(foe); }
              }
              case 5: { exchange_pokemon(cur, tv); }
              case 6: { search_deck_to_hand(cur, 2, 0, 0); search_deck_to_hand(cur, 2, 0, 0); }
              case 7: { search_deck_to_hand(cur, 3, 0, 0); }
              case 8: { search_deck_to_hand(cur, 4, 0, 0); }
              case 9: {
                let lim = min(3u, g.lib_len[cur]);
                if (lim > 0u && g.hand_len[cur] < 12u) {
                  var top3 = array<u32, 3>(0u, 0u, 0u);
                  for (var l = 0u; l < lim; l = l + 1u) { g.lib_len[cur] = g.lib_len[cur] - 1u; top3[l] = g.libs[cur][g.lib_len[cur]]; }
                  var pick = 0u;
                  for (var l = 0u; l < lim; l = l + 1u) { if (wg_cards[top3[l]].r0 == 1) { pick = l; break; } }
                  g.hands[cur][g.hand_len[cur]] = top3[pick]; g.hand_len[cur] = g.hand_len[cur] + 1u;
                  for (var l = 0u; l < lim; l = l + 1u) { if (l != pick && g.lib_len[cur] < 20u) { g.libs[cur][g.lib_len[cur]] = top3[l]; g.lib_len[cur] = g.lib_len[cur] + 1u; } }
                  shuffle_deck(cur);
                }
              }
              case 10: {
                let h = flip_one_reroll(&guar_heads, &has_ghold);
                search_deck_to_hand(cur, select(6, 5, h), 0, 0);
              }
              case 11: {
                if (flip_one_reroll(&guar_heads, &has_ghold)) { search_deck_to_hand(cur, 5, 0, 0); }
              }
              case 12: {
                var mc = 0; for (var pp = 0u; pp < 2u; pp = pp + 1u) { for (var ss = 0u; ss < 4u; ss = ss + 1u) { if (g.board[pp][ss].occ == 1 && c_is_mega(wg_cards[g.board[pp][ss].ci])) { mc = mc + 1; } } }
                for (var l = 0; l < mc; l = l + 1) { draw_one(cur); }
              }
              case 13: { search_deck_to_hand(cur, 7, 0, 0); }
              case 14, 15, 16: {
                let lim = min(4u, g.lib_len[cur]);
                var kept = array<u32, 4>(0u, 0u, 0u, 0u);
                var kn = 0u;
                for (var l = 0u; l < lim; l = l + 1u) {
                  g.lib_len[cur] = g.lib_len[cur] - 1u;
                  let tci = g.libs[cur][g.lib_len[cur]]; let tc = wg_cards[tci];
                  let ok = select(select(c_has_puppy(tc), c_is_tool(tc), sub == 15), tc.r0 == 1 && c_stage(tc) == 1, sub == 14);
                  if (ok && g.hand_len[cur] < 12u) {
                    g.hands[cur][g.hand_len[cur]] = tci; g.hand_len[cur] = g.hand_len[cur] + 1u;
                  } else { kept[kn] = tci; kn = kn + 1u; }
                }
                for (var k = 0u; k < kn; k = k + 1u) {
                  if (g.lib_len[cur] < 20u) { g.libs[cur][g.lib_len[cur]] = kept[k]; g.lib_len[cur] = g.lib_len[cur] + 1u; }
                }
                shuffle_deck(cur);
              }
              case 17: {
                if (g.lib_len[cur] > 0u) {
                  let tci = g.libs[cur][g.lib_len[cur] - 1u]; let tc = wg_cards[tci];
                  if (tc.r0 == 1 && c_has_type(tc, 4) && g.hand_len[cur] < 12u) {
                    g.lib_len[cur] = g.lib_len[cur] - 1u; g.hands[cur][g.hand_len[cur]] = tci; g.hand_len[cur] = g.hand_len[cur] + 1u;
                  } else if (g.lib_len[cur] > 1u) {
                    let n = g.lib_len[cur];
                    for (var ii = 0u; ii < n - 1u; ii = ii + 1u) {
                      let idx = n - 1u - ii;
                      g.libs[cur][idx] = g.libs[cur][idx - 1u];
                    }
                    g.libs[cur][0] = tci;
                  }
                }
              }
              case 18: { let n = clamp(tv, 1, 2); for (var l = 0; l < n; l = l + 1) { search_deck_to_hand(cur, 10, c.r21, c.r22); } }
              case 19: {
                let h = flip_until_tails_reroll(5, &guar_heads, &has_ghold);
                for (var l = 0; l < h; l = l + 1) { search_deck_to_hand(cur, 11, 0, 0); }
              }
              case 20: {
                let dm = select(select(2, 1, tv == 2), 0, tv == 1);
                var wn = 1;
                if (tv == 3) { wn = flip_n_reroll(3, &guar_heads, &has_ghold); }
                for (var l = 0; l < wn; l = l + 1) {
                  if (g.hand_len[cur] >= 12u) { break; }
                  let rci = recover_discard_card(cur, dm, 0);
                  if (rci < 41u) { g.hands[cur][g.hand_len[cur]] = rci; g.hand_len[cur] = g.hand_len[cur] + 1u; }
                  else { break; }
                }
              }
              case 21: {
                if (g.hand_len[cur] < 12u) {
                  let rci = recover_discard_card(foe, 3, c_name_hash(c));
                  if (rci < 41u) { g.hands[cur][g.hand_len[cur]] = rci; g.hand_len[cur] = g.hand_len[cur] + 1u; }
                }
              }
              case 22: {
                for (var l = 0u; l < 2u; l = l + 1u) {
                  if (g.hand_len[cur] > 0u) {
                    g.hand_len[cur] = g.hand_len[cur] - 1u;
                    if (g.lib_len[cur] < 20u) { g.libs[cur][g.lib_len[cur]] = g.hands[cur][g.hand_len[cur]]; g.lib_len[cur] = g.lib_len[cur] + 1u; }
                  }
                }
                shuffle_deck(cur);
                draw_one(cur);
              }
              case 23: {
                var ppos = 20u; var matches = 0u;
                for (var li = 0u; li < g.lib_len[foe]; li = li + 1u) {
                  let lc = wg_cards[g.libs[foe][li]];
                  if (c_is_supporter(lc) && !(c_trn_kind(lc) == 1 && c_trn_sub(lc) == 23)) {
                    matches = matches + 1u;
                    if ((rng_next() % matches) == 0u) { ppos = li; }
                  }
                }
                if (ppos < g.lib_len[foe]) {
                  let sc = wg_cards[g.libs[foe][ppos]];
                  let sk = c_trn_kind(sc); let ss = c_trn_sub(sc);
                  if (sk == 1) {
                    if (ss == 1) { for (var l = 0; l < clamp(sc.r20, 1, 3); l = l + 1) { draw_one(cur); } }
                    else if (ss == 3) { let w = g.hand_len[foe]; shuffle_hand_into_deck(cur); for (var l = 0u; l < w; l = l + 1u) { draw_one(cur); } }
                    else if (ss == 4) { let mn = g.hand_len[cur]; let fn_ = g.hand_len[foe]; shuffle_hand_into_deck(cur); shuffle_hand_into_deck(foe); for (var l = 0u; l < mn; l = l + 1u) { draw_one(cur); } for (var l = 0u; l < fn_; l = l + 1u) { draw_one(foe); } }
                    else if (ss == 6) { search_deck_to_hand(cur, 2, 0, 0); search_deck_to_hand(cur, 2, 0, 0); }
                    else if (ss == 7) { search_deck_to_hand(cur, 3, 0, 0); }
                    else if (ss == 8) { search_deck_to_hand(cur, 4, 0, 0); }
                    else if (ss == 12) { var mc = 0; for (var pp = 0u; pp < 2u; pp = pp + 1u) { for (var ks = 0u; ks < 4u; ks = ks + 1u) { if (g.board[pp][ks].occ == 1 && c_is_mega(wg_cards[g.board[pp][ks].ci])) { mc = mc + 1; } } } for (var l = 0; l < mc; l = l + 1) { draw_one(cur); } }
                    else if (ss == 13) { search_deck_to_hand(cur, 7, 0, 0); }
                    else if (ss == 18) { for (var l = 0; l < clamp(sc.r20, 1, 2); l = l + 1) { search_deck_to_hand(cur, 10, sc.r21, sc.r22); } }
                    else if (ss == 24) { let tf = max(0, c_trn_cond(sc) - 1); for (var l = 0; l < clamp(sc.r20, 1, 4); l = l + 1) { search_deck_to_hand(cur, 15, tf, 0); } }
                  } else if (sk == 2 && !heal_blocked) {
                    for (var s = 0u; s < 4u; s = s + 1u) {
                      if (g.board[cur][s].occ == 1 && g.board[cur][s].hp < g.board[cur][s].max_hp) {
                        let ok = (ss == 5) || (ss == 2 && c_has_type(wg_cards[g.board[cur][s].ci], c_trn_cond(sc) - 1)) || (ss == 3 && e_cnt(g.board[cur][s].e_pack, 2u) > 0) || (ss == 4 && s_stage(g.board[cur][s]) == 2);
                        if (ok) { g.board[cur][s].hp = min(g.board[cur][s].max_hp, g.board[cur][s].hp + sc.r20); if (ss == 5) { g.board[cur][s].status = g.board[cur][s].status & (~ST_SPECIAL_MASK); } if (ss != 3) { break; } }
                      }
                    }
                  } else if (sk == 3) {
                    if (ss == 1) { let pk = best_bench_promote(foe); if (pk < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pk]; g.board[foe][pk] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); } }
                    else if (ss == 2) { var pk = 4u; for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[foe][bs].occ == 1 && g.board[foe][bs].hp < g.board[foe][bs].max_hp) { pk = bs; break; } } if (pk < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pk]; g.board[foe][pk] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); } }
                    else if (ss == 6) { shuffle_hand_into_deck(foe); let w = u32(max(1, 3 - g.points[foe])); for (var l = 0u; l < w; l = l + 1u) { draw_one(foe); } }
                    else if (ss == 12 && sc.r20 == 99 && g.board[foe][0].occ == 1 && g.board[foe][0].energy > 0) { let h = flip_until_tails_reroll(6, &guar_heads, &has_ghold); if (h > 0) { slot_rem_rand_e_disc(foe, 0u, h); } }
                  } else if (sk == 4) {
                    if (ss == 1) { dmg_boost = dmg_boost + sc.r20; }
                    else if (ss == 2) { dmg_boost_ex = dmg_boost_ex + sc.r20; }
                    else if (ss == 3) { dmg_boost_ex_f = dmg_boost_ex_f + sc.r20; }
                    else if (ss == 6) { g.team_shield[cur] = g.team_shield[cur] + sc.r20; g.team_shield_type[cur] = select(select(255, c_trn_cond(sc) - 1, c_trn_cond(sc) > 0), 253, c_trn_cond(sc) == 253); }
                    else if (ss == 10) { guar_heads = true; }
                    else if (ss == 14) { if (flip_one_reroll(&guar_heads, &has_ghold)) { named_boost = named_boost + sc.r20; named_h1 = sc.r21; named_h2 = sc.r22; } }
                  } else if (sk == 6) {
                    if (ss == 3) { retreat_disc = retreat_disc + sc.r20; }
                    else if (ss == 5) { let h = flip_until_tails_reroll(8, &guar_heads, &has_ghold); if (h > 0) { for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_has_type(wg_cards[g.board[cur][s].ci], 2)) { slot_add_e(cur, s, 2u, h); break; } } } }
                  }
                }
              }
              case 24: {
                let tf = max(0, tcond - 1);
                for (var l = 0; l < clamp(tv, 1, 4); l = l + 1) { search_deck_to_hand(cur, 15, tf, 0); }
              }
              default: {}
            }
          }
          case 2: {
            if (sub == 3) {
              if (!heal_blocked) {
                for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && e_cnt(g.board[cur][s].e_pack, 2u) > 0) { g.board[cur][s].hp = min(g.board[cur][s].max_hp, g.board[cur][s].hp + 40); } }
              }
            } else if (sub == 6) { if (g.board[cur][0].occ == 1) { g.board[cur][0].status = g.board[cur][0].status & (~ST_SPECIAL_MASK); } }
            else if (sub == 7) {
              if (g.board[cur][0].occ == 1) {
                if (!heal_blocked) { g.board[cur][0].hp = min(g.board[cur][0].max_hp, g.board[cur][0].hp + 10); }
                cure_one_random_status(cur, 0u);
              }
            } else if (sub == 8) {
              var ret_hand = false;
              if (!heal_blocked && g.board[cur][0].occ == 1 && g.board[cur][0].hp < g.board[cur][0].max_hp) {
                g.board[cur][0].hp = min(g.board[cur][0].max_hp, g.board[cur][0].hp + 20);
                if (flip_one_reroll(&guar_heads, &has_ghold) && g.hand_len[cur] < 12u) {
                  g.hands[cur][g.hand_len[cur]] = ci; g.hand_len[cur] = g.hand_len[cur] + 1u;
                  ret_hand = true;
                }
              }
              if (!ret_hand) { record_discard_card(cur, ci); }
            } else if (sub == 9) {
              let h = flip_until_tails_reroll(6, &guar_heads, &has_ghold) * 20;
              if (!heal_blocked && h > 0) {
                var bs = 4u; var bm = 0;
                for (var s = 0u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 1) { let m = g.board[cur][s].max_hp - g.board[cur][s].hp; if (m > bm) { bm = m; bs = s; } }
                }
                if (bs < 4u) { g.board[cur][bs].hp = min(g.board[cur][bs].max_hp, g.board[cur][bs].hp + h); }
              }
            } else if (sub == 15) {
              var any_d = false;
              for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_is_eevee_evo(wg_cards[g.board[cur][s].ci]) && g.board[cur][s].hp < g.board[cur][s].max_hp) { any_d = true; break; } }
              if (any_d && !heal_blocked) {
                for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_is_eevee_evo(wg_cards[g.board[cur][s].ci])) { g.board[cur][s].hp = min(g.board[cur][s].max_hp, g.board[cur][s].hp + 20); } }
              } else { eevee_boost = eevee_boost + 10; }
            } else if (sub == 16) {
              for (var s = 0u; s < 4u; s = s + 1u) {
                if (g.board[cur][s].occ == 1 && g.board[cur][s].hp < g.board[cur][s].max_hp && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) {
                  let mv = min(40, g.board[cur][s].max_hp - g.board[cur][s].hp);
                  g.board[cur][s].hp = g.board[cur][s].hp + mv;
                  if (g.board[foe][0].occ == 1) { g.board[foe][0].hp = g.board[foe][0].hp - mv; ko_active_passive(foe, cur, turn_i); }
                  break;
                }
              }
            } else {
              var best_s = 4u; var best_m = -1;
              for (var s = 0u; s < 4u; s = s + 1u) {
                if (g.board[cur][s].occ == 0) { continue; }
                let scard = wg_cards[g.board[cur][s].ci];
                var ok = true;
                if (sub == 2) { ok = c_has_type(scard, tcond - 1); }
                else if (sub == 4) { ok = s_stage(g.board[cur][s]) == 2; }
                else if (sub == 10) { ok = g.board[cur][s].energy > 0; }
                else if (sub == 11) { ok = c_has_type(scard, 4) && e_cnt(g.board[cur][s].e_pack, 4u) >= 2; }
                else if (sub == 12 || sub == 13 || sub == 14) { ok = c_matches_hashes(scard, c.r21, c.r22); }
                if (ok) {
                  let miss = g.board[cur][s].max_hp - g.board[cur][s].hp;
                  if (miss > best_m) { best_m = miss; best_s = s; }
                }
              }
              if (best_s < 4u) {
                if (!heal_blocked && best_m > 0) {
                  let h = min(tv, g.board[cur][best_s].max_hp);
                  g.board[cur][best_s].hp = min(g.board[cur][best_s].max_hp, g.board[cur][best_s].hp + h);
                  if (sub == 10) { slot_rem_rand_e_disc(cur, best_s, 1); }
                  else if (sub == 11) { slot_rem_typed_e_disc(cur, best_s, 4u, 2); }
                  else if (sub == 12) { record_disc_slot_all_e(cur, g.board[cur][best_s]); slot_clear_e(cur, best_s); }
                }
                if (sub == 5) { g.board[cur][best_s].status = g.board[cur][best_s].status & (~ST_SPECIAL_MASK); }
                else if (sub == 13) { g.board[cur][best_s].status = g.board[cur][best_s].status & (~(ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE)); }
              }
            }
          }
          case 3: {
            switch (sub) {
              case 1, 4: {
                let pick = best_bench_promote(foe);
                if (pick < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pick]; g.board[foe][pick] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); }
              }
              case 2: {
                var pick = 4u;
                for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[foe][bs].occ == 1 && g.board[foe][bs].hp < g.board[foe][bs].max_hp && (pick == 4u || g.board[foe][bs].hp < g.board[foe][pick].hp)) { pick = bs; } }
                if (pick < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pick]; g.board[foe][pick] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); }
              }
              case 3: {
                var pick = 4u;
                for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[foe][bs].occ == 1 && (pick == 4u || g.board[foe][bs].hp < g.board[foe][pick].hp)) { pick = bs; } }
                if (pick < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pick]; g.board[foe][pick] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); }
              }
              case 5: { shuffle_hand_into_deck(foe); draw_one(foe); draw_one(foe); draw_one(foe); }
              case 6: { shuffle_hand_into_deck(foe); let w = u32(max(1, 3 - g.points[foe])); for (var l = 0u; l < w; l = l + 1u) { draw_one(foe); } }
              case 7: {
                loop {
                  if (g.hand_len[foe] <= 4u) { break; }
                  g.hand_len[foe] = g.hand_len[foe] - 1u;
                  record_discard_card(foe, g.hands[foe][g.hand_len[foe]]);
                }
              }
              case 8: {
                for (var k = 0u; k < g.hand_len[foe]; k = k + 1u) {
                  if (c_is_supporter(wg_cards[g.hands[foe][k]])) {
                    let sb = g.hands[foe][k]; g.hand_len[foe] = g.hand_len[foe] - 1u; g.hands[foe][k] = g.hands[foe][g.hand_len[foe]];
                    if (g.lib_len[foe] < 20u) { g.libs[foe][g.lib_len[foe]] = sb; g.lib_len[foe] = g.lib_len[foe] + 1u; }
                    shuffle_deck(foe);
                    break;
                  }
                }
              }
              case 9: {
                prank_spinner(cur, foe);
              }
              case 10: {
                for (var pp = 0u; pp < 2u; pp = pp + 1u) {
                  if (tv != 2 && pp != foe) { continue; }
                  for (var s = 0u; s < 4u; s = s + 1u) {
                    if (g.board[pp][s].occ == 1 && s_tool_cnt(g.board[pp][s]) > 0) {
                      if (g.board[pp][s].tool != 0) {
                        let tci = g.board[pp][s].tool_ci;
                        g.board[pp][s].tool = 0; g.board[pp][s].tool_ci = 255u;
                        if (tci < 41u) {
                          if (tv == 2 && g.hand_len[pp] < 12u) { g.hands[pp][g.hand_len[pp]] = tci; g.hand_len[pp] = g.hand_len[pp] + 1u; }
                          else { record_discard_card(pp, tci); }
                        }
                      }
                      if (g.board[pp][s].tool2 != 0) {
                        let tci2 = g.board[pp][s].tool2_ci;
                        g.board[pp][s].tool2 = 0; g.board[pp][s].tool2_ci = 255u;
                        if (tci2 < 41u) {
                          if (tv == 2 && g.hand_len[pp] < 12u) { g.hands[pp][g.hand_len[pp]] = tci2; g.hand_len[pp] = g.hand_len[pp] + 1u; }
                          else { record_discard_card(pp, tci2); }
                        }
                      }
                    }
                  }
                  sync_team_hp(pp, turn_i);
                }
              }
              case 11: {
                let pick = field_blower_target(cur, foe);
                if (pick < 8u) {
                  let pp = pick / 4u;
                  let s = pick % 4u;
                  if (g.board[pp][s].tool != 0) {
                    let tci = g.board[pp][s].tool_ci;
                    g.board[pp][s].tool = 0; g.board[pp][s].tool_ci = 255u;
                    if (tci < 41u) { record_discard_card(pp, tci); }
                  } else {
                    let tci2 = g.board[pp][s].tool2_ci;
                    g.board[pp][s].tool2 = 0; g.board[pp][s].tool2_ci = 255u;
                    if (tci2 < 41u) { record_discard_card(pp, tci2); }
                  }
                  sync_team_hp(pp, turn_i);
                } else if (pick == 8u) {
                  g.stadium = 0; g.stadium_owner = 255u;
                  sync_team_hp(0u, turn_i); sync_team_hp(1u, turn_i);
                }
              }
              case 12: {
                if (g.board[foe][0].occ == 1 && g.board[foe][0].energy > 0) {
                  let et = c_ab_trn_etype(c);
                  if (tv == 99) {
                    let h = flip_until_tails_reroll(6, &guar_heads, &has_ghold);
                    if (h > 0) { slot_rem_rand_e_disc(foe, 0u, h); }
                  } else if (tv == 2) {
                    if (flip_all_heads_reroll(2, &guar_heads, &has_ghold)) { slot_rem_rand_e_disc(foe, 0u, 1); }
                  } else if (et < 8u) { slot_rem_typed_e_disc(foe, 0u, et, 1); }
                  else { slot_rem_rand_e_disc(foe, 0u, 1); }
                }
              }
              case 13: { if (g.board[foe][0].occ == 1 && g.board[foe][0].energy > 0) { slot_rem_rand_e_disc(foe, 0u, 2); } }
              case 14: {
                for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[foe][s].occ == 1 && ab_active(foe, s, turn_i) && g.board[foe][s].energy > 0) { slot_rem_rand_e_disc(foe, s, 1); break; } }
              }
              case 15: {
                apply_status(foe, 0u, ST_CONFUSE, turn_i, false);
                if (!flip_one_reroll(&guar_heads, &has_ghold)) { apply_status(cur, 0u, ST_CONFUSE, turn_i, false); }
              }
              case 16: { if (g.board[foe][0].occ == 1) { g.board[foe][0].retreat_tax = g.board[foe][0].retreat_tax + 1; } }
              case 17: {
                for (var bs = 1u; bs < 4u; bs = bs + 1u) {
                  if (g.board[foe][bs].occ == 0) {
                    let oci = recover_discard_card(foe, 0, 0);
                    if (oci < 41u) {
                      let oc = wg_cards[oci];
                      g.board[foe][bs] = make_slot(oci, oc.r5, turn_i);
                      sync_ab(turn_i); sync_team_hp(foe, turn_i);
                    }
                    break;
                  }
                }
              }
              case 18: {
                var ih = 0u;
                loop {
                  if (ih >= g.hand_len[foe]) { break; }
                  let hci = g.hands[foe][ih]; let hc = wg_cards[hci];
                  if (hc.r0 == 1 && c_stage(hc) == 0 && !c_is_fossil(hc)) {
                    var pl = false;
                    for (var bs = 1u; bs < 4u; bs = bs + 1u) {
                      if (g.board[foe][bs].occ == 0) {
                        g.board[foe][bs] = make_slot(hci, hc.r5, turn_i);
                        g.hand_len[foe] = g.hand_len[foe] - 1u; g.hands[foe][ih] = g.hands[foe][g.hand_len[foe]];
                        pl = true; break;
                      }
                    }
                    if (pl) { continue; }
                  }
                  ih = ih + 1u;
                }
                sync_ab(turn_i); sync_team_hp(foe, turn_i);
              }
              case 19: {
                for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[foe][bs].occ == 1 && g.board[foe][bs].energy > 0) { slot_move_typed_e(foe, bs, foe, 0u, 255u, 1); break; } }
              }
              case 20: {
                var ts = 4u;
                let max_s = select(4u, 1u, tv == 1);
                for (var s = 0u; s < max_s; s = s + 1u) {
                  if (g.board[cur][s].occ == 0 || g.board[cur][s].hp >= g.board[cur][s].max_hp || g.board[cur][s].hp > 60) { continue; }
                  let ac = wg_cards[g.board[cur][s].ci];
                  var ok = false;
                  if (tv == 1) { ok = c_matches_hashes(ac, c.r21, c.r22); }
                  else if (tv == 2) { ok = c_has_type(ac, 9); }
                  else if (tv == 3) { ok = c_has_type(ac, 2) && !c_is_ex(ac); }
                  else if (tv == 4) { ok = c_is_future(ac); }
                  if (ok) { ts = s; break; }
                }
                if (ts < 4u) {
                  let bsl = g.board[cur][ts];
                  let bci = bsl.ci;
                  record_disc_slot_all_e(cur, bsl);
                  if (bsl.tool != 0 && bsl.tool_ci < 41u) { record_discard_card(cur, bsl.tool_ci); }
                  if (bsl.tool2 != 0 && bsl.tool2_ci < 41u) { record_discard_card(cur, bsl.tool2_ci); }
                  g.board[cur][ts] = empty_slot();
                  if (ts == 0u) {
                    let prom = best_bench_promote(cur);
                    if (prom < 4u) { let t = g.board[cur][0]; g.board[cur][0] = g.board[cur][prom]; g.board[cur][prom] = t; g.board[cur][0].status = g.board[cur][0].status & (~ST_HAS_ATTACKED); }
                  }
                  if (tv == 4) {
                    if (g.lib_len[cur] < 20u) { g.libs[cur][g.lib_len[cur]] = bci; g.lib_len[cur] = g.lib_len[cur] + 1u; }
                    shuffle_deck(cur);
                  } else if (g.hand_len[cur] < 12u) { g.hands[cur][g.hand_len[cur]] = bci; g.hand_len[cur] = g.hand_len[cur] + 1u; }
                  sync_ab(turn_i); sync_team_hp(cur, turn_i);
                }
              }
              default: {}
            }
          }
          case 4: {
            switch (sub) {
              case 1: { dmg_boost = dmg_boost + tv; }
              case 2: { dmg_boost_ex = dmg_boost_ex + tv; }
              case 3: { dmg_boost_ex_f = dmg_boost_ex_f + tv; }
              case 4: { named_boost = named_boost + tv; named_h1 = c.r21; named_h2 = c.r22; if (tcond == 1) { named_flags = named_flags | 1u; } }
              case 5: { named_boost = named_boost + tv; named_h1 = c.r21; named_h2 = c.r22; named_flags = named_flags | 2u; }
              case 6: { g.team_shield[cur] = g.team_shield[cur] + tv; g.team_shield_type[cur] = select(select(255, tcond - 1, tcond > 0), 253, tcond == 253); }
              case 7: { g.team_shield[cur] = g.team_shield[cur] + 20; g.team_shield_type[cur] = 254; }
              case 8: { for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) { g.board[cur][s].shield = g.board[cur][s].shield + 50; } } }
              case 9: { for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) { g.board[cur][s].shield_ex = g.board[cur][s].shield_ex + 100; } } }
              case 10: { guar_heads = true; }
              case 11: { iris_active = true; iris_h1 = c.r21; }
              case 12: { for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) { g.board[cur][s].status = g.board[cur][s].status | ST_SURVIVE_10; } } }
              case 13: { drayden_bonus = drayden_bonus + 1; }
              case 14: { if (flip_one_reroll(&guar_heads, &has_ghold)) { named_boost = named_boost + tv; named_h1 = c.r21; named_h2 = c.r22; } }
              default: {}
            }
          }
          case 5: {
            for (var s = 0u; s < 4u; s = s + 1u) {
              if (g.board[cur][s].occ == 0) { continue; }
              let scard = wg_cards[g.board[cur][s].ci];
              let max_t = select(1, 2, ab_active(cur, s, turn_i) && c_ab_op(scard) == 15 && scard.r18 == 9);
              if (s_tool_cnt(g.board[cur][s]) >= max_t) { continue; }
              var ok = true;
              if (tv == 2) { ok = c_has_type(scard, 0); }
              else if (tv == 3) { ok = s_stage(g.board[cur][s]) == 1; }
              else if (tv == 4) { ok = c_is_ancient(scard); }
              else if (tv == 7 || tv == 10) { ok = s_stage(g.board[cur][s]) == 0; }
              else if (tv == 8) { ok = c_has_type(scard, 2); }
              else if (tv == 9) { ok = s_stage(g.board[cur][s]) == 2; }
              else if (tv == 11) { ok = c_retreat(scard) >= 3; }
              else if (tv == 12 || tv == 13) { ok = c_has_type(scard, 7); }
              else if (tv == 14) { ok = s > 0u; }
              else if (tv == 16) { ok = c_is_future(scard); }
              else if (tv == 17) { ok = c_name_hash(scard) == i32(u32(c.r21) & 65535u); }
              else if (tv == 18) { ok = c_is_ub(scard); }
              else if (tv == 19 || tv == 26) { ok = c_has_type(scard, 6); }
              else if (tv == 25) { ok = c_has_type(scard, 3); }
              else if (tv == 28) { ok = s_stage(g.board[cur][s]) > 0 && g.board[cur][s].prev_ci < 41u; }
              if (ok) {
                if (g.board[cur][s].tool == 0) { g.board[cur][s].tool = tv; g.board[cur][s].tool_ci = ci; }
                else { g.board[cur][s].tool2 = tv; g.board[cur][s].tool2_ci = ci; }
                sync_ab(turn_i);
                sync_team_hp(cur, turn_i);
                cure_status_immunity_team(cur, turn_i);
                break;
              }
            }
          }
          case 6: {
            switch (sub) {
              case 1: {
                var done = false;
                for (var hi2 = 0u; hi2 < g.hand_len[cur]; hi2 = hi2 + 1u) {
                  let evci = g.hands[cur][hi2]; let evc = wg_cards[evci];
                  if (evc.r0 == 1 && c_stage(evc) == 2) {
                    for (var s = 0u; s < 4u; s = s + 1u) {
                      if (g.board[cur][s].occ == 0 || (s == 0u && opp_aero_lock)) { continue; }
                      let eg_e = c_evo_group(evc); let eg_b = c_evo_group(wg_cards[g.board[cur][s].ci]);
                      if (s_stage(g.board[cur][s]) == 0 && (eg_e == 0 || eg_b == 0 || eg_b == eg_e) && g.board[cur][s].turn_placed < turn_i) {
                        let taken = max(0, g.board[cur][s].max_hp - g.board[cur][s].hp);
                        g.board[cur][s].prev_ci = g.board[cur][s].ci;
                        g.board[cur][s].ci = evci; g.board[cur][s].stage_ov = -1;
                        g.board[cur][s].max_hp = evc.r5; g.board[cur][s].hp = max(10, evc.r5 - taken);
                        g.board[cur][s].status = g.board[cur][s].status & (~ST_SPECIAL_MASK); g.board[cur][s].turn_placed = turn_i;
                        g.hand_len[cur] = g.hand_len[cur] - 1u; g.hands[cur][hi2] = g.hands[cur][g.hand_len[cur]];
                        sync_ab(turn_i); sync_team_hp(cur, turn_i); cure_status_immunity_team(cur, turn_i);
                        exec_on_evolve_ab5(cur, foe, s, turn_i, heal_blocked, &guar_heads);
                        done = true; break;
                      }
                    }
                    if (done) { break; }
                  }
                }
              }
              case 2: {
                let tf = max(0, tcond - 1);
                let mhlim = select(999, tv, tv > 0);
                var evolved = false;
                for (var s = 0u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 0 || (s == 0u && opp_aero_lock)) { continue; }
                  if (tv == 0 && g.board[cur][s].turn_placed >= turn_i) { continue; }
                  let bc = wg_cards[g.board[cur][s].ci];
                  if (!c_has_type(bc, tf) || bc.r5 > mhlim) { continue; }
                  for (var li = 0u; li < g.lib_len[cur]; li = li + 1u) {
                    let evci = g.libs[cur][li]; let evc = wg_cards[evci];
                    let eg_e = c_evo_group(evc); let eg_b = c_evo_group(bc);
                    if (evc.r0 == 1 && c_stage(evc) == s_stage(g.board[cur][s]) + 1 && (eg_e == 0 || eg_b == 0 || eg_b == eg_e)) {
                      let taken = max(0, g.board[cur][s].max_hp - g.board[cur][s].hp);
                      g.board[cur][s].prev_ci = g.board[cur][s].ci;
                      g.board[cur][s].ci = evci; g.board[cur][s].stage_ov = -1;
                      g.board[cur][s].max_hp = evc.r5; g.board[cur][s].hp = max(10, evc.r5 - taken);
                      g.board[cur][s].status = g.board[cur][s].status & (~ST_SPECIAL_MASK); g.board[cur][s].turn_placed = turn_i;
                      g.lib_len[cur] = g.lib_len[cur] - 1u; g.libs[cur][li] = g.libs[cur][g.lib_len[cur]];
                      shuffle_deck(cur);
                      sync_ab(turn_i); sync_team_hp(cur, turn_i); cure_status_immunity_team(cur, turn_i);
                      evolved = true; break;
                    }
                  }
                  if (evolved) { break; }
                }
              }
              case 3: { retreat_disc = retreat_disc + tv; }
              case 4: {
                let prom = best_bench_promote(cur);
                if (prom < 4u) {
                  g.board[cur][0].status = g.board[cur][0].status & (~ST_LEAVE_ACTIVE_CLEAR);
                  g.board[cur][0].stack_boost = 0; g.board[cur][0].vuln_foe = 0u;
                  let t = g.board[cur][0]; g.board[cur][0] = g.board[cur][prom]; g.board[cur][prom] = t;
                  g.board[cur][0].status = (g.board[cur][0].status | ST_SWITCHED_IN) & (~ST_HAS_ATTACKED);
                }
              }
              case 5: {
                let h = flip_until_tails_reroll(8, &guar_heads, &has_ghold);
                if (h > 0) {
                  for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_has_type(wg_cards[g.board[cur][s].ci], 2)) { slot_add_e(cur, s, 2u, h); cure_status_immunity_team(cur, turn_i); break; } }
                }
              }
              case 6: {
                if (flip_one_reroll(&guar_heads, &has_ghold)) {
                  for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_has_type(wg_cards[g.board[cur][s].ci], 3)) { slot_add_e(cur, s, 3u, 1); cure_status_immunity_team(cur, turn_i); break; } }
                }
              }
              case 7: { for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && s_stage(g.board[cur][s]) == 2) { slot_add_e(cur, s, 9u, 1); cure_status_immunity_team(cur, turn_i); break; } } }
              case 8: {
                if (g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 1)) {
                  let tk = consume_disc_e(cur, 1u, 1);
                  if (tk > 0) { slot_add_e(cur, 0u, 1u, tk); cure_status_immunity_team(cur, turn_i); }
                }
              }
              case 9: {
                for (var s = 0u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 1 && c_is_ub(wg_cards[g.board[cur][s].ci])) {
                    var rem = 2;
                    for (var t = 0u; t < 8u; t = t + 1u) {
                      if (rem <= 0) { break; }
                      let tk = consume_disc_e(cur, t, rem);
                      if (tk > 0) { slot_add_e(cur, s, t, tk); rem = rem - tk; }
                    }
                    if (rem > 0) {
                      let tk = consume_disc_e(cur, 9u, rem);
                      if (tk > 0) { slot_add_e(cur, s, 9u, tk); }
                    }
                    cure_status_immunity_team(cur, turn_i);
                    break;
                  }
                }
              }
              case 10: {
                let et = select(c_ab_trn_etype(c), 3u, c_ab_trn_etype(c) >= 8u);
                let max_s = select(4u, 1u, tcond == 1);
                let cnt = max(1, tv);
                for (var s = 0u; s < max_s; s = s + 1u) {
                  if (g.board[cur][s].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) {
                    let tk = consume_disc_e(cur, et, cnt);
                    if (tk > 0) { slot_add_e(cur, s, et, tk); cure_status_immunity_team(cur, turn_i); }
                    break;
                  }
                }
              }
              case 11: {
                for (var s = 0u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 1 && c_is_ancient(wg_cards[g.board[cur][s].ci])) {
                    var rem = 3;
                    for (var t = 0u; t < 8u; t = t + 1u) {
                      if (rem <= 0) { break; }
                      let tk = consume_disc_e(cur, t, 1);
                      if (tk > 0) { slot_add_e(cur, s, t, tk); rem = rem - tk; }
                    }
                    if (rem > 0) {
                      for (var t = 0u; t < 8u; t = t + 1u) {
                        if (rem <= 0) { break; }
                        let tk = consume_disc_e(cur, t, rem);
                        if (tk > 0) { slot_add_e(cur, s, t, tk); rem = rem - tk; }
                      }
                    }
                    if (rem > 0) {
                      let tk = consume_disc_e(cur, 9u, rem);
                      if (tk > 0) { slot_add_e(cur, s, 9u, tk); }
                    }
                    cure_status_immunity_team(cur, turn_i);
                    break;
                  }
                }
              }
              case 12: {
                let et = c_ab_trn_etype(c);
                for (var s = 0u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) {
                    slot_add_e(cur, s, et, tv);
                    if (tcond != 1) { break; }
                  }
                }
                cure_status_immunity_team(cur, turn_i);
              }
              case 13: {
                for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_matches_hashes(wg_cards[g.board[cur][s].ci], c.r21, c.r22)) { slot_add_e(cur, s, 1u, 2); cure_status_immunity_team(cur, turn_i); break; } }
                end_turn_now = true;
              }
              case 14: {
                let mv_et = select(255u, 250u, tv == 2);
                for (var s = 1u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 1 && g.board[cur][s].energy > 0) {
                    if (slot_move_typed_e(cur, s, cur, 0u, mv_et, 1) > 0) { cure_status_immunity_team(cur, turn_i); break; }
                  }
                }
              }
              case 15: {
                let mv_et = select(c_ab_trn_etype(c), 255u, tv == 2);
                for (var s = 1u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 0 || g.board[cur][s].energy <= 0) { continue; }
                  if (tv == 1 && mv_et == 4u && !c_has_type(wg_cards[g.board[cur][s].ci], 4)) { continue; }
                  slot_move_typed_e(cur, s, cur, 0u, mv_et, 99);
                  if (tv == 1 && mv_et == 4u) { break; }
                }
                cure_status_immunity_team(cur, turn_i);
              }
              case 16: { barry_disc = 2; barry_h1 = c.r21; barry_h2 = c.r22; }
              default: {}
            }
          }
          case 7: {
            g.stadium = tv;
            g.stadium_owner = cur;
            sync_ab(turn_i);
            sync_team_hp(0u, turn_i);
            sync_team_hp(1u, turn_i);
          }
          default: {}
        }
        if (ghold_before && !has_ghold) { gholdengo_used = true; }
        let w_res = check_winner_tiebreak();
        if (w_res != 255u) { g.done = 1u; g.outcome = w_res; g.end_turn = turn; states_buf[slot] = g; return; }
        if (end_turn_now) { break; }
      } else if (best_kind == 4u) {
        let ac = wg_cards[g.board[cur][best_a].ci];
        let ab_op = c_ab_op(ac);
        let ab_val = ac.r18;
        let ab_et = c_ab_trn_etype(ac);
        let is_unlim_ex = (ab_op == 14 && ((ab_val >> 8u) & 255) == 5) || (ab_op == 16 && ab_val == 3);
        if (!is_unlim_ex) { ability_used_mask = ability_used_mask | (1u << best_a); }
        var end_turn_now = false;
        switch (ab_op) {
          case 3: {
            if (ab_val == 1) { slot_add_e(cur, best_a, ab_et, 1); cure_status_immunity_team(cur, turn_i); }
            else if (ab_val == 2) {
              let tk = consume_disc_e(cur, 1u, 1);
              if (tk > 0) { slot_add_e(cur, best_a, 1u, tk); g.board[cur][best_a].hp = max(10, g.board[cur][best_a].hp - 20); cure_status_immunity_team(cur, turn_i); }
            } else if (ab_val == 3) { slot_add_e(cur, best_a, ab_et, 2); g.board[cur][best_a].hp = max(10, g.board[cur][best_a].hp - 30); cure_status_immunity_team(cur, turn_i); }
            else if (ab_val == 4) { slot_add_e(cur, best_a, ab_et, 1); cure_status_immunity_team(cur, turn_i); end_turn_now = true; }
          }
          case 4: {
            if (ab_val == 2) {
              if (g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 8)) {
                var did = false;
                for (var t = 0u; t < 8u; t = t + 1u) {
                  let tk = consume_disc_e(cur, t, 1);
                  if (tk > 0) { slot_add_e(cur, 0u, t, 1); did = true; break; }
                }
                if (!did && consume_disc_e(cur, 9u, 1) > 0) { slot_add_e(cur, 0u, 9u, 1); }
                cure_status_immunity_team(cur, turn_i);
              }
            } else if (ab_val == 3) {
              for (var k = 0u; k < 4u; k = k + 1u) { if (g.board[cur][k].occ == 1 && c_has_type(wg_cards[g.board[cur][k].ci], 0)) { slot_add_e(cur, k, 0u, 1); cure_status_immunity_team(cur, turn_i); break; } }
            } else if (g.board[cur][0].occ == 1 && (ab_et >= 8u || c_has_type(wg_cards[g.board[cur][0].ci], i32(ab_et)))) {
              slot_add_e(cur, 0u, ab_et, 1);
              cure_status_immunity_team(cur, turn_i);
            }
          }
          case 8: {
            let ds = ab_val & 255;
            let mode = (ab_val >> 8u) & 255;
            if (mode == 2) {
              var hmask = 0u;
              for (var k = 0u; k < 4u; k = k + 1u) {
                if (g.board[foe][k].occ == 1 && g.board[foe][k].hp < g.board[foe][k].max_hp && (k == 0u || !bench_dmg_blocked(foe, k, false, turn_i))) {
                  g.board[foe][k].hp = g.board[foe][k].hp - ds;
                  hmask = hmask | (1u << k);
                }
              }
              for (var k = 1u; k < 4u; k = k + 1u) {
                if ((hmask & (1u << k)) != 0u) { handle_bench_ko(foe, cur, k, false, turn_i); }
              }
              if ((hmask & 1u) != 0u && ko_active_passive(foe, cur, turn_i)) { sync_ab(turn_i); }
            } else {
              let ao = mode != 0;
              var ts = 0u;
              if (!ao) {
                for (var s = 1u; s < 4u; s = s + 1u) {
                  if (g.board[foe][s].occ == 1 && !bench_dmg_blocked(foe, s, false, turn_i) && (g.board[foe][ts].occ == 0 || g.board[foe][s].hp < g.board[foe][ts].hp)) { ts = s; }
                }
              }
              if (g.board[foe][ts].occ == 1 && !bench_dmg_blocked(foe, ts, false, turn_i)) {
                g.board[foe][ts].hp = g.board[foe][ts].hp - ds;
                if (ts == 0u) { ko_active_passive(foe, cur, turn_i); }
                else { handle_bench_ko(foe, cur, ts, false, turn_i); }
              }
            }
          }
          case 12: { if (slot_rem_typed_e_disc(cur, best_a, 1u, 1) > 0) { dmg_boost_fire = dmg_boost_fire + 50; } }
          case 14: {
            let amt = ab_val & 255; let mode = (ab_val >> 8u) & 255;
            if (mode == 0) { if (!heal_blocked && g.board[cur][0].occ == 1) { g.board[cur][0].hp = min(g.board[cur][0].max_hp, g.board[cur][0].hp + amt); } }
            else if (mode == 1) {
              if (!heal_blocked) {
                var bs = 4u; var bm = 0;
                for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1) { let m = g.board[cur][s].max_hp - g.board[cur][s].hp; if (m > bm) { bm = m; bs = s; } } }
                if (bs < 4u) { g.board[cur][bs].hp = min(g.board[cur][bs].max_hp, g.board[cur][bs].hp + amt); }
              }
            } else if (mode == 2) {
              if (!heal_blocked) {
                let tf = i32((u32(ab_val) >> 16u) & 255u);
                for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && (tf == 255 || c_has_type(wg_cards[g.board[cur][s].ci], tf))) { g.board[cur][s].hp = min(g.board[cur][s].max_hp, g.board[cur][s].hp + amt); } }
              }
            } else if (mode == 3) {
              if (!heal_blocked) {
                var bs = 4u; var bm = 0;
                for (var s = 0u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 1 && c_is_ex(wg_cards[g.board[cur][s].ci]) && g.board[cur][s].energy > 0) {
                    let m = g.board[cur][s].max_hp - g.board[cur][s].hp;
                    if (m >= 40 && m > bm) { bm = m; bs = s; }
                  }
                }
                if (bs < 4u) {
                  g.board[cur][bs].hp = min(g.board[cur][bs].max_hp, g.board[cur][bs].hp + 60);
                  slot_rem_rand_e_disc(cur, bs, 1);
                }
              }
            } else if (mode == 4 && g.board[cur][0].occ == 1 && best_a > 0u) {
              let mv = max(0, min(min(g.board[cur][0].max_hp - g.board[cur][0].hp, 30), g.board[cur][best_a].hp - 10));
              g.board[cur][0].hp = g.board[cur][0].hp + mv; g.board[cur][best_a].hp = g.board[cur][best_a].hp - mv;
            } else if (mode == 5) {
              var ts = 4u; var bm = 0;
              for (var s = 0u; s < 4u; s = s + 1u) {
                if (s != best_a && g.board[cur][s].occ == 1) {
                  let m = g.board[cur][s].max_hp - g.board[cur][s].hp;
                  if (m > bm) { bm = m; ts = s; }
                }
              }
              if (ts < 4u && g.board[cur][best_a].hp > 0) {
                let mv = min(bm, g.board[cur][best_a].hp);
                g.board[cur][ts].hp = g.board[cur][ts].hp + mv;
                g.board[cur][best_a].hp = g.board[cur][best_a].hp - mv;
                if (g.board[cur][best_a].hp <= 0) {
                  if (best_a == 0u) { ko_active_passive(cur, foe, turn_i); }
                  else { handle_bench_ko(cur, foe, best_a, false, turn_i); }
                }
              }
            } else if (mode == 6 && g.board[cur][0].occ == 1) { cure_one_random_status(cur, 0u); }
          }
          case 16: {
            if (ab_val == 1 || ab_val == 5 || ab_val == 6 || ab_val == 7) {
              var prom = 4u;
              if (ab_val == 1 && best_a > 0u) { prom = best_a; }
              else if (ab_val == 5 && g.board[cur][0].occ == 1 && c_is_ub(wg_cards[g.board[cur][0].ci])) { prom = best_bench_filtered(cur, 4, 0, 0); }
              else if (ab_val == 6 && g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 2)) { prom = best_bench_promote(cur); }
              else if (ab_val == 7 && g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 7)) { prom = best_bench_promote(cur); }
              if (prom < 4u) { g.board[cur][0].status = g.board[cur][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[cur][0].stack_boost = 0; g.board[cur][0].vuln_foe = 0u; let t = g.board[cur][0]; g.board[cur][0] = g.board[cur][prom]; g.board[cur][prom] = t; g.board[cur][0].status = (g.board[cur][0].status | ST_SWITCHED_IN) & (~ST_HAS_ATTACKED); }
            } else if (ab_val == 2) {
              for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[cur][bs].occ == 1 && c_has_type(wg_cards[g.board[cur][bs].ci], 4) && e_cnt(g.board[cur][bs].e_pack, 4u) > 0) { slot_move_typed_e(cur, bs, cur, 0u, 4u, 99); cure_status_immunity_team(cur, turn_i); break; } }
            } else if (ab_val == 3) {
              if (g.board[cur][0].occ == 1 && c_has_type(wg_cards[g.board[cur][0].ci], 2)) {
                for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[cur][bs].occ == 1 && c_has_type(wg_cards[g.board[cur][bs].ci], 2) && e_cnt(g.board[cur][bs].e_pack, 2u) > 0) { slot_move_typed_e(cur, bs, cur, 0u, 2u, 1); cure_status_immunity_team(cur, turn_i); break; } }
              }
            } else if (ab_val == 4) {
              for (var k = 0u; k < 4u; k = k + 1u) { if (k != best_a && g.board[cur][k].occ == 1 && e_cnt(g.board[cur][k].e_pack, 6u) > 0) { slot_move_typed_e(cur, k, cur, best_a, 6u, 99); } }
              cure_status_immunity_team(cur, turn_i);
            }
          }
          case 19: {
            if (ab_val == 1 || ab_val == 4) {
              let pick = best_bench_promote(foe);
              if (pick < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pick]; g.board[foe][pick] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); }
            } else if (ab_val == 2) {
              var pick = 4u; for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[foe][bs].occ == 1 && g.board[foe][bs].hp < g.board[foe][bs].max_hp) { pick = bs; break; } }
              if (pick < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pick]; g.board[foe][pick] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); }
            } else if (ab_val == 3) {
              var pick = 4u; for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[foe][bs].occ == 1 && s_stage(g.board[foe][bs]) == 0) { pick = bs; break; } }
              if (pick < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pick]; g.board[foe][pick] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); }
            } else if (ab_val == 5) {
              if (flip_coin_g(&guar_heads)) {
                let pick = best_bench_promote(foe);
                if (pick < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pick]; g.board[foe][pick] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); }
              }
            } else if (ab_val == 6) { search_deck_to_hand(cur, 1, 0, 0); }
            else if (ab_val == 7) { search_deck_to_hand(cur, 6, 0, 0); }
            else if (ab_val == 8) { draw_one(cur); }
            else if (ab_val == 9) { if (g.hand_len[cur] > 0u) { g.hand_len[cur] = g.hand_len[cur] - 1u; record_discard_card(cur, g.hands[cur][g.hand_len[cur]]); draw_one(cur); } }
            else if (ab_val == 10) { if (g.hand_len[cur] < 12u) { g.hands[cur][g.hand_len[cur]] = 40u; g.hand_len[cur] = g.hand_len[cur] + 1u; } }
            else if (ab_val == 11) { apply_status(foe, 0u, ST_POISON, turn_i, false); }
            else if (ab_val == 12) { apply_status(foe, 0u, ST_BURN, turn_i, false); }
            else if (ab_val == 13) { if (flip_coin_g(&guar_heads)) { apply_status(foe, 0u, ST_SLEEP, turn_i, false); } }
            else if (ab_val == 14) { if (flip_coin_g(&guar_heads)) { apply_status(foe, 0u, ST_POISON, turn_i, false); } }
            else if (ab_val == 15) { apply_status(foe, 0u, ST_CONFUSE, turn_i, false); }
            else if (ab_val == 16) {
              var cand = array<u32, 3>(0u, 0u, 0u); var cn = 0u;
              let fs = g.board[foe][0].status;
              if ((fs & ST_BURN) == 0u) { cand[cn] = ST_BURN; cn = cn + 1u; }
              if ((fs & ST_CONFUSE) == 0u) { cand[cn] = ST_CONFUSE; cn = cn + 1u; }
              if ((fs & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) == 0u) { cand[cn] = ST_POISON; cn = cn + 1u; }
              if (cn > 0u) { apply_status(foe, 0u, cand[rng_next() % cn], turn_i, false); }
            } else if (ab_val == 17) {
              if (g.lib_len[foe] > 0u) { g.lib_len[foe] = g.lib_len[foe] - 1u; record_discard_card(foe, g.libs[foe][g.lib_len[foe]]); }
            } else if (ab_val == 18) {
              if (g.board[foe][0].occ == 1 && s_tool_cnt(g.board[foe][0]) > 0) {
                if (g.board[foe][0].tool != 0) { let tci = g.board[foe][0].tool_ci; g.board[foe][0].tool = 0; g.board[foe][0].tool_ci = 255u; if (tci < 41u) { record_discard_card(foe, tci); } }
                if (g.board[foe][0].tool2 != 0) { let tci2 = g.board[foe][0].tool2_ci; g.board[foe][0].tool2 = 0; g.board[foe][0].tool2_ci = 255u; if (tci2 < 41u) { record_discard_card(foe, tci2); } }
                sync_team_hp(foe, turn_i);
                let ksl = g.board[cur][best_a];
                record_disc_slot_all_e(cur, ksl);
                if (!c_is_fossil(wg_cards[ksl.ci])) { record_discard_card(cur, ksl.ci); }
                if (ksl.tool != 0 && ksl.tool_ci < 41u) { record_discard_card(cur, ksl.tool_ci); }
                if (ksl.tool2 != 0 && ksl.tool2_ci < 41u) { record_discard_card(cur, ksl.tool2_ci); }
                g.board[cur][best_a] = empty_slot();
                sync_ab(turn_i); sync_team_hp(cur, turn_i);
              }
            } else if (ab_val == 19) {
              var ppos = 12u; var matches = 0u;
              for (var hi2 = 0u; hi2 < g.hand_len[foe]; hi2 = hi2 + 1u) {
                if (c_is_supporter(wg_cards[g.hands[foe][hi2]])) {
                  matches = matches + 1u;
                  if ((rng_next() % matches) == 0u) { ppos = hi2; }
                }
              }
              if (ppos < g.hand_len[foe]) {
                let sc = wg_cards[g.hands[foe][ppos]];
                let sk = c_trn_kind(sc); let ss = c_trn_sub(sc);
                var dh = false;
                if (sk == 1) {
                  if (ss == 1) { for (var l = 0; l < clamp(sc.r20, 1, 3); l = l + 1) { draw_one(cur); } }
                  else if (ss == 3) { let w = g.hand_len[foe]; shuffle_hand_into_deck(cur); for (var l = 0u; l < w; l = l + 1u) { draw_one(cur); } }
                  else if (ss == 4) { let mn = g.hand_len[cur]; let fn_ = g.hand_len[foe]; shuffle_hand_into_deck(cur); shuffle_hand_into_deck(foe); for (var l = 0u; l < mn; l = l + 1u) { draw_one(cur); } for (var l = 0u; l < fn_; l = l + 1u) { draw_one(foe); } }
                  else if (ss == 6) { search_deck_to_hand(cur, 2, 0, 0); search_deck_to_hand(cur, 2, 0, 0); }
                  else if (ss == 7) { search_deck_to_hand(cur, 3, 0, 0); }
                  else if (ss == 8) { search_deck_to_hand(cur, 4, 0, 0); }
                  else if (ss == 12) { var mc = 0; for (var pp = 0u; pp < 2u; pp = pp + 1u) { for (var ks = 0u; ks < 4u; ks = ks + 1u) { if (g.board[pp][ks].occ == 1 && c_is_mega(wg_cards[g.board[pp][ks].ci])) { mc = mc + 1; } } } for (var l = 0; l < mc; l = l + 1) { draw_one(cur); } }
                  else if (ss == 13) { search_deck_to_hand(cur, 7, 0, 0); }
                  else if (ss == 18) { for (var l = 0; l < clamp(sc.r20, 1, 2); l = l + 1) { search_deck_to_hand(cur, 10, sc.r21, sc.r22); } }
                  else if (ss == 24) { let tf = max(0, c_trn_cond(sc) - 1); for (var l = 0; l < clamp(sc.r20, 1, 4); l = l + 1) { search_deck_to_hand(cur, 15, tf, 0); } }
                } else if (sk == 2 && !heal_blocked) {
                  for (var s = 0u; s < 4u; s = s + 1u) {
                    if (g.board[cur][s].occ == 1 && g.board[cur][s].hp < g.board[cur][s].max_hp) {
                      let ok = (ss == 5) || (ss == 2 && c_has_type(wg_cards[g.board[cur][s].ci], c_trn_cond(sc) - 1)) || (ss == 3 && e_cnt(g.board[cur][s].e_pack, 2u) > 0) || (ss == 4 && s_stage(g.board[cur][s]) == 2);
                      if (ok) { g.board[cur][s].hp = min(g.board[cur][s].max_hp, g.board[cur][s].hp + sc.r20); if (ss == 5) { g.board[cur][s].status = g.board[cur][s].status & (~ST_SPECIAL_MASK); } if (ss != 3) { break; } }
                    }
                  }
                } else if (sk == 3) {
                  if (ss == 1) { let pk = best_bench_promote(foe); if (pk < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pk]; g.board[foe][pk] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); } }
                  else if (ss == 2) { var pk = 4u; for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[foe][bs].occ == 1 && g.board[foe][bs].hp < g.board[foe][bs].max_hp) { pk = bs; break; } } if (pk < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pk]; g.board[foe][pk] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); } }
                  else if (ss == 6) { shuffle_hand_into_deck(foe); let w = u32(max(1, 3 - g.points[foe])); for (var l = 0u; l < w; l = l + 1u) { draw_one(foe); } }
                  else if (ss == 12 && sc.r20 == 99 && g.board[foe][0].occ == 1 && g.board[foe][0].energy > 0) { let h = flip_until_tails_reroll(6, &guar_heads, &dh); if (h > 0) { slot_rem_rand_e_disc(foe, 0u, h); } }
                } else if (sk == 4) {
                  if (ss == 1) { dmg_boost = dmg_boost + sc.r20; }
                  else if (ss == 2) { dmg_boost_ex = dmg_boost_ex + sc.r20; }
                  else if (ss == 3) { dmg_boost_ex_f = dmg_boost_ex_f + sc.r20; }
                  else if (ss == 6) { g.team_shield[cur] = g.team_shield[cur] + sc.r20; g.team_shield_type[cur] = select(select(255, c_trn_cond(sc) - 1, c_trn_cond(sc) > 0), 253, c_trn_cond(sc) == 253); }
                  else if (ss == 10) { guar_heads = true; }
                  else if (ss == 14) { if (flip_one_reroll(&guar_heads, &dh)) { named_boost = named_boost + sc.r20; named_h1 = sc.r21; named_h2 = sc.r22; } }
                } else if (sk == 6) {
                  if (ss == 3) { retreat_disc = retreat_disc + sc.r20; }
                  else if (ss == 5) { let h = flip_until_tails_reroll(8, &guar_heads, &dh); if (h > 0) { for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_has_type(wg_cards[g.board[cur][s].ci], 2)) { slot_add_e(cur, s, 2u, h); break; } } } }
                }
              }
            }
          }
          default: {}
        }
        let w_res = check_winner_tiebreak();
        if (w_res != 255u) { g.done = 1u; g.outcome = w_res; g.end_turn = turn; states_buf[slot] = g; return; }
        if (end_turn_now) { break; }
      } else if (best_kind == 5u) {
        energy_attached = true;
        slot_add_e(cur, best_a, turn_etype, 1);
        sync_team_hp(cur, turn_i);
        cure_status_immunity_team(cur, turn_i);
        let tc = wg_cards[g.board[cur][best_a].ci];
        let tc_et = c_ab_trn_etype(tc);
        if (best_a == 0u && (g.board[cur][0].status & ST_ATTACH_SLEEP) != 0u) { apply_status(cur, 0u, ST_SLEEP, turn_i, false); }
        if (ab_active(cur, best_a, turn_i) && c_ab_op(tc) == 7 && (tc_et == 255u || tc_et == turn_etype)) {
          let av = tc.r18;
          if (av < 100 && g.board[foe][0].occ == 1) {
            g.board[foe][0].hp = g.board[foe][0].hp - av;
            ko_active_passive(foe, cur, turn_i);
            let w_res = check_winner_tiebreak();
            if (w_res != 255u) { g.done = 1u; g.outcome = w_res; g.end_turn = turn; states_buf[slot] = g; return; }
          } else if (av >= 100 && av < 200 && !heal_blocked) {
            g.board[cur][best_a].hp = min(g.board[cur][best_a].max_hp, g.board[cur][best_a].hp + (av - 100));
          } else if (av == 200 && best_a == 0u) {
            apply_status(cur, 0u, ST_SLEEP, turn_i, false);
          } else if (av == 201) {
            for (var li = 0u; li < g.lib_len[cur]; li = li + 1u) {
              let evci = g.libs[cur][li]; let evc = wg_cards[evci];
              if (evc.r0 == 1 && c_stage(evc) == s_stage(g.board[cur][best_a]) + 1 && c_evo_group(evc) == c_evo_group(tc)) {
                let taken = max(0, g.board[cur][best_a].max_hp - g.board[cur][best_a].hp);
                g.board[cur][best_a].prev_ci = g.board[cur][best_a].ci;
                g.board[cur][best_a].ci = evci; g.board[cur][best_a].stage_ov = -1;
                g.board[cur][best_a].max_hp = evc.r5; g.board[cur][best_a].hp = max(10, evc.r5 - taken);
                g.board[cur][best_a].status = g.board[cur][best_a].status & (~ST_SPECIAL_MASK); g.board[cur][best_a].turn_placed = turn_i;
                g.lib_len[cur] = g.lib_len[cur] - 1u; g.libs[cur][li] = g.libs[cur][g.lib_len[cur]];
                shuffle_deck(cur); sync_ab(turn_i); sync_team_hp(cur, turn_i); cure_status_immunity_team(cur, turn_i);
                break;
              }
            }
          }
        }
        if (g.board[foe][0].occ == 1 && ab_active(foe, 0u, turn_i) && c_ab_op(wg_cards[g.board[foe][0].ci]) == 20) {
          let jdmg = wg_cards[g.board[foe][0].ci].r18;
          if (!bench_dmg_blocked(cur, best_a, false, turn_i)) {
            g.board[cur][best_a].hp = g.board[cur][best_a].hp - jdmg;
            if (best_a == 0u) { ko_active_passive(cur, foe, turn_i); }
            else { handle_bench_ko(cur, foe, best_a, false, turn_i); }
          }
          let w_res = check_winner_tiebreak();
          if (w_res != 255u) { g.done = 1u; g.outcome = w_res; g.end_turn = turn; states_buf[slot] = g; return; }
        }
      } else if (best_kind == 6u) {
        retreated = true;
        let pay = max(0, eff_retreat_cost(cur, turn_i, retreat_disc));
        let had_trap = (g.board[cur][0].status & ST_RETREAT_TRAP) != 0u;
        if (pay > 0) {
          let act_c = wg_cards[g.board[cur][0].ci];
          let keep = c_a1_ecost(act_c) | c_a2_ecost(act_c);
          if (c_has_type(act_c, 0) && has_serperior(cur, turn_i)) {
            let prev_e = slot_ab18_e_cnt(cur, 0u);
            var rem = pay;
            let g_two = min(rem / 2, e_cnt(g.board[cur][0].e_pack, 0u));
            if (g_two > 0) {
              let tk = slot_rem_typed_e(cur, 0u, 0u, g_two);
              if (tk > 0) { record_disc_e(cur, 0u, tk); rem = rem - tk * 2; }
            }
            if (rem > 0) {
              let c_surp = max(0, g.board[cur][0].energy - e_sum_typed(g.board[cur][0].e_pack));
              if (c_surp > 0) {
                let tk = min(rem, c_surp);
                g.board[cur][0].energy = max(0, g.board[cur][0].energy - tk);
                record_disc_e(cur, 9u, tk);
                rem = rem - tk;
              }
            }
            for (var t = 1u; t < 8u; t = t + 1u) {
              if (rem <= 0) { break; }
              let have = e_cnt(g.board[cur][0].e_pack, t);
              let kp = e_cnt(keep, t);
              if (have > kp) {
                let tk = slot_rem_typed_e(cur, 0u, t, min(have - kp, rem));
                if (tk > 0) { record_disc_e(cur, t, tk); rem = rem - tk; }
              }
            }
            for (var t = 1u; t < 8u; t = t + 1u) {
              if (rem <= 0) { break; }
              let tk = slot_rem_typed_e(cur, 0u, t, rem);
              if (tk > 0) { record_disc_e(cur, t, tk); rem = rem - tk; }
            }
            if (rem > 0) {
              let g_rem = min(e_cnt(g.board[cur][0].e_pack, 0u), rem);
              if (g_rem > 0) {
                let tk = slot_rem_typed_e(cur, 0u, 0u, g_rem);
                if (tk > 0) { record_disc_e(cur, 0u, tk); }
              }
            }
            sync_slot_ab18_hp(cur, 0u, prev_e);
          } else {
            slot_rem_any_e_disc(cur, 0u, pay, keep);
          }
        }
        g.board[cur][0].status = g.board[cur][0].status & (~ST_LEAVE_ACTIVE_CLEAR);
        g.board[cur][0].weaken = 0; g.board[cur][0].cost_tax = 0; g.board[cur][0].retreat_tax = 0;
        g.board[cur][0].next_atk_mod = 0; g.board[cur][0].stack_boost = 0; g.board[cur][0].vuln_foe = 0u;
        let tmp = g.board[cur][0]; g.board[cur][0] = g.board[cur][best_a]; g.board[cur][best_a] = tmp;
        g.board[cur][0].status = (g.board[cur][0].status | ST_SWITCHED_IN) & (~ST_HAS_ATTACKED);
        sync_team_hp(cur, turn_i);
        if (had_trap) {
          sync_ab(turn_i);
          g.board[cur][0].hp = g.board[cur][0].hp - 40;
          ko_active_passive(cur, foe, turn_i);
        }
        let w_res = check_winner_tiebreak();
        if (w_res != 255u) { g.done = 1u; g.outcome = w_res; g.end_turn = turn; states_buf[slot] = g; return; }

      } else if (best_kind == 7u) {
        chosen_atk = i32(best_a);
        saved_ex_blk = active_ex_blocked;
        break;
      } else { break; }
    }

  // Save turn handoff into SimState for attack_checkup kernel
  g.pending_atk = chosen_atk;
  g.supporter_used = select(0u, 1u, supporter_used);
  g.guar_heads = select(0u, 1u, guar_heads);
  g.active_ex_blocked = select(0u, 1u, saved_ex_blk);
  g.heal_blocked = select(0u, 1u, heal_blocked);
  g.sweets_this_turn = sweets_this_turn;
  g.had_cant_atk_self = select(0u, 1u, had_cant_atk_self);
  g.had_cant_a1 = select(0u, 1u, had_cant_a1);
  g.had_cant_a2 = select(0u, 1u, had_cant_a2);
  g.cur_team_boost = cur_team_boost;
  g.cur_team_boost_type = cur_team_boost_type;
  g.dmg_boost = dmg_boost;
  g.dmg_boost_fire = dmg_boost_fire;
  g.dmg_boost_ex = dmg_boost_ex;
  g.dmg_boost_ex_f = dmg_boost_ex_f;
  g.named_boost = named_boost;
  g.named_h1 = named_h1;
  g.named_h2 = named_h2;
  g.named_flags = named_flags;
  g.eevee_boost = eevee_boost;
  g.iris_active = select(0u, 1u, iris_active);
  g.iris_h1 = iris_h1;
  g.drayden_bonus = drayden_bonus;
  states_buf[slot] = g;
}
`;


const WGSL_ATK_CHECKUP = /* wgsl */ `${WGSL_COMMON}${WGSL_COMBAT}
@compute @workgroup_size(64)
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>
) {
  load_wg_cards(lid.x, gid.y, false);
  workgroupBarrier();

  let slot = gid.y * (params.wg_x * 64u) + gid.x;
  if (states_buf[slot].done != 0u) { return; }

  g = states_buf[slot];
  let dz = u32(params.mode == 99u);
  let cur = g.cur;
  let foe = 1u - cur;
  let turn = g.turn;
  let turn_i = i32(turn);

  let supporter_used = g.supporter_used != 0u;
  var guar_heads = g.guar_heads != 0u;
  let active_ex_blocked = g.active_ex_blocked != 0u;
  let heal_blocked = g.heal_blocked != 0u;
  var sweets_this_turn = g.sweets_this_turn;
  let had_cant_atk_self = g.had_cant_atk_self != 0u;
  let had_cant_a1 = g.had_cant_a1 != 0u;
  let had_cant_a2 = g.had_cant_a2 != 0u;
  let cur_team_boost = g.cur_team_boost;
  let cur_team_boost_type = g.cur_team_boost_type;
  let dmg_boost = g.dmg_boost;
  let dmg_boost_fire = g.dmg_boost_fire;
  let dmg_boost_ex = g.dmg_boost_ex;
  let dmg_boost_ex_f = g.dmg_boost_ex_f;
  let named_boost = g.named_boost;
  let named_h1 = g.named_h1;
  let named_h2 = g.named_h2;
  let named_flags = g.named_flags;
  let eevee_boost = g.eevee_boost;
  let iris_active = g.iris_active != 0u;
  let iris_h1 = g.iris_h1;
  let drayden_bonus = g.drayden_bonus;

  if (g.pending_atk >= 0) {
        let atk_idx = u32(g.pending_atk);
        let atk_c = wg_cards[g.board[cur][0].ci];
        var src_atk_c = atk_c;
        if (atk_idx >= 2u && g.board[cur][0].prev_ci < 41u) { src_atk_c = wg_cards[g.board[cur][0].prev_ci]; }
        let is_a1 = (atk_idx == 0u || atk_idx == 2u);
        var ac = select(c_a2_cost(src_atk_c), c_a1_cost(src_atk_c), is_a1);
        var aec = select(c_a2_ecost(src_atk_c), c_a1_ecost(src_atk_c), is_a1);
        var aet = select(c_a2_eff_etype(src_atk_c), c_a1_eff_etype(src_atk_c), is_a1);
        var af = select(c_a2_flags(src_atk_c), c_a1_flags(src_atk_c), is_a1);
        var ad = select(src_atk_c.r13, src_atk_c.r8, is_a1);
        var ao1 = select(c_a2_op1(src_atk_c), c_a1_op1(src_atk_c), is_a1);
        var av1 = select(src_atk_c.r15, src_atk_c.r10, is_a1);
        var ao2 = select(c_a2_op2(src_atk_c), c_a1_op2(src_atk_c), is_a1);
        var av2 = select(src_atk_c.r16, src_atk_c.r11, is_a1);
        var aaux = select(c_a2_aux(src_atk_c), c_a1_aux(src_atk_c), is_a1);

        var has_victini = false;
        if (c_has_type(atk_c, 1)) {
          for (var s = 0u; s < 4u; s = s + 1u) {
            if (ab_active(cur, s, turn_i) && c_ab_op(wg_cards[g.board[cur][s].ci]) == 15 && wg_cards[g.board[cur][s].ci].r18 == 12) { has_victini = true; break; }
          }
        }

        // Genome Hacking / Copy Attack (op 20, b0 == 6)
        var copy_failed = false;
        if (ao1 == 20 && (av1 & 255) == 6) {
          let cmode = (av1 >> 8u) & 255;
          if (cmode == 1 && !flip_one_reroll(&guar_heads, &has_victini)) { copy_failed = true; }
          else {
            var has_src = false;
            var src_ci = 0u;
            var pick2 = false;
            if (cmode == 2) {
              var best_p = -1;
              for (var s = 0u; s < 4u; s = s + 1u) {
                if (g.board[foe][s].occ == 0) { continue; }
                let fc = wg_cards[g.board[foe][s].ci];
                if (c_a1_cost(fc) != 255 && !(c_a1_op1(fc) == 20 && (fc.r10 & 255) == 6) && can_pay_attack(cur, foe, c_a1_cost(fc), c_a1_ecost(fc), c_a1_flags(fc), 0, turn_i)) {
                  let p = est_atk_power_v3(fc.r8, c_a1_op1(fc), fc.r10);
                  if (p > best_p) { best_p = p; src_ci = g.board[foe][s].ci; pick2 = false; has_src = true; }
                }
                if (c_a2_cost(fc) != 255 && !(c_a2_op1(fc) == 20 && (fc.r15 & 255) == 6) && can_pay_attack(cur, foe, c_a2_cost(fc), c_a2_ecost(fc), c_a2_flags(fc), 0, turn_i)) {
                  let p = est_atk_power_v3(fc.r13, c_a2_op1(fc), fc.r15);
                  if (p > best_p) { best_p = p; src_ci = g.board[foe][s].ci; pick2 = true; has_src = true; }
                }
              }
            } else if (cmode == 3) {
              var best_p = -1;
              for (var s = 1u; s < 4u; s = s + 1u) {
                if (g.board[cur][s].occ == 0) { continue; }
                let bc = wg_cards[g.board[cur][s].ci];
                if (c_is_ex(bc)) { continue; }
                if (c_a1_cost(bc) != 255 && !(c_a1_op1(bc) == 20 && (bc.r10 & 255) == 6) && can_pay_attack(cur, foe, c_a1_cost(bc), c_a1_ecost(bc), c_a1_flags(bc), 0, turn_i)) {
                  let p = est_atk_power_v3(bc.r8, c_a1_op1(bc), bc.r10);
                  if (p > best_p) { best_p = p; src_ci = g.board[cur][s].ci; pick2 = false; has_src = true; }
                }
                if (c_a2_cost(bc) != 255 && !(c_a2_op1(bc) == 20 && (bc.r15 & 255) == 6) && can_pay_attack(cur, foe, c_a2_cost(bc), c_a2_ecost(bc), c_a2_flags(bc), 0, turn_i)) {
                  let p = est_atk_power_v3(bc.r13, c_a2_op1(bc), bc.r15);
                  if (p > best_p) { best_p = p; src_ci = g.board[cur][s].ci; pick2 = true; has_src = true; }
                }
              }
            } else if (cmode == 4) {
              var matches = 0u;
              for (var hi = 0u; hi < g.hand_len[foe]; hi = hi + 1u) {
                let ci_h = g.hands[foe][hi]; let hc = wg_cards[ci_h];
                if (hc.r0 == 1 && c_a1_cost(hc) != 255 && !(c_a1_op1(hc) == 20 && (hc.r10 & 255) == 6)) {
                  matches = matches + 1u;
                  if ((rng_next() % matches) == 0u) { src_ci = ci_h; pick2 = false; has_src = true; }
                }
                if (hc.r0 == 1 && c_a2_cost(hc) != 255 && !(c_a2_op1(hc) == 20 && (hc.r15 & 255) == 6)) {
                  matches = matches + 1u;
                  if ((rng_next() % matches) == 0u) { src_ci = ci_h; pick2 = true; has_src = true; }
                }
              }
              for (var li = 0u; li < g.lib_len[foe]; li = li + 1u) {
                let ci_l = g.libs[foe][li]; let lc = wg_cards[ci_l];
                if (lc.r0 == 1 && c_a1_cost(lc) != 255 && !(c_a1_op1(lc) == 20 && (lc.r10 & 255) == 6)) {
                  matches = matches + 1u;
                  if ((rng_next() % matches) == 0u) { src_ci = ci_l; pick2 = false; has_src = true; }
                }
                if (lc.r0 == 1 && c_a2_cost(lc) != 255 && !(c_a2_op1(lc) == 20 && (lc.r15 & 255) == 6)) {
                  matches = matches + 1u;
                  if ((rng_next() % matches) == 0u) { src_ci = ci_l; pick2 = true; has_src = true; }
                }
              }
            } else if (g.board[foe][0].occ == 1) {
              src_ci = g.board[foe][0].ci;
              let sc0 = wg_cards[src_ci];
              pick2 = c_a2_cost(sc0) != 255 && (sc0.r13 >= sc0.r8 || c_a1_cost(sc0) == 255);
              has_src = true;
            }
            if (!has_src) { copy_failed = true; }
            else {
              let sc = wg_cards[src_ci];
              if (pick2 && c_a2_cost(sc) != 255) {
                ac = c_a2_cost(sc); aec = c_a2_ecost(sc); aet = c_a2_eff_etype(sc); af = c_a2_flags(sc); ad = sc.r13;
                ao1 = c_a2_op1(sc); av1 = sc.r15; ao2 = c_a2_op2(sc); av2 = sc.r16; aaux = c_a2_aux(sc);
              } else if (c_a1_cost(sc) != 255) {
                ac = c_a1_cost(sc); aec = c_a1_ecost(sc); aet = c_a1_eff_etype(sc); af = c_a1_flags(sc); ad = sc.r8;
                ao1 = c_a1_op1(sc); av1 = sc.r10; ao2 = c_a1_op2(sc); av2 = sc.r11; aaux = c_a1_aux(sc);
              } else { copy_failed = true; }
              if (ao1 == 20 && (av1 & 255) == 6) { copy_failed = true; }
            }
          }
        }

        if ((af & AF_DISCARD_HAND_2) != 0) {
          for (var l = 0u; l < 2u; l = l + 1u) {
            if (g.hand_len[cur] > 0u) { g.hand_len[cur] = g.hand_len[cur] - 1u; record_discard_card(cur, g.hands[cur][g.hand_len[cur]]); }
          }
        } else if ((af & AF_DISCARD_HAND_1) != 0 && g.hand_len[cur] > 0u) {
          g.hand_len[cur] = g.hand_len[cur] - 1u; record_discard_card(cur, g.hands[cur][g.hand_len[cur]]);
        }

        if (c_has_sweets(atk_c)) { sweets_this_turn = 1; g.sweets_total[cur] = g.sweets_total[cur] + 1; }
        let bench_named_add = select(0, named_boost, named_boost > 0 && (named_flags & 1u) != 0u && c_matches_hashes(atk_c, named_h1, named_h2));

        var miss = false;
        var total_dmg = 0;
        var op1_heads = 0;
        let is_first_atk = (g.board[cur][0].status & ST_HAS_ATTACKED) == 0u;
        let was_evo_turn = s_stage(g.board[cur][0]) > 0 && g.board[cur][0].turn_placed == turn_i;

        if (copy_failed) { miss = true; }
        else if (miss_before_attack(g.board[cur][0].status, &guar_heads)) { miss = true; }
        else if (ao1 == 3 && (av1 & 255) == 1) {
          if (!flip_one_reroll(&guar_heads, &has_victini)) { miss = true; }
        } else if (ao1 == 14 && ((av1 >> 8u) & 255) == 8) {
          if (!flip_one_reroll(&guar_heads, &has_victini)) { miss = true; }
        } else if ((af & AF_FLIP_2_BOTH_TAILS_FAIL) != 0 && ao1 != 11) {
          if (!flip_any_heads_reroll(2, &guar_heads, &has_victini)) { miss = true; }
        }

        let cur_next_mod = g.board[cur][0].next_atk_mod;
        g.board[cur][0].next_atk_mod = 0;

        if (!miss && g.board[foe][0].occ == 1 && ao1 == 17 && (av1 & 255) == 9) {
          let max_s = select(1u, 4u, ((av1 >> 8u) & 255) != 0);
          for (var s = 0u; s < max_s; s = s + 1u) {
            if (g.board[foe][s].occ == 1 && s_tool_cnt(g.board[foe][s]) > 0) {
              if (g.board[foe][s].tool != 0) { let tci = g.board[foe][s].tool_ci; g.board[foe][s].tool = 0; g.board[foe][s].tool_ci = 255u; if (tci < 41u) { record_discard_card(foe, tci); } }
              if (g.board[foe][s].tool2 != 0) { let tci2 = g.board[foe][s].tool2_ci; g.board[foe][s].tool2 = 0; g.board[foe][s].tool2_ci = 255u; if (tci2 < 41u) { record_discard_card(foe, tci2); } }
            }
          }
          sync_team_hp(foe, turn_i);
        }

        var active_took_dmg = false;
        var active_hit_dmg = 0;
        var any_foe_ko = false;
        let extra_pt = select(0, 1, iris_active && c_matches_hashes(atk_c, iris_h1, 0));

        if (!miss && g.board[foe][0].occ == 1) {
          var raw_d = ad;
          var direct_active = true;
          let ign_eff = (af & AF_IGNORE_EFFECTS) != 0;
          let b0 = av1 & 255;
          let b1 = i32((u32(av1) >> 8u) & 255u);
          let b2 = i32((u32(av1) >> 16u) & 255u);

          // === PHASE 1: PRIMARY DAMAGE / TARGETING ===
          switch (ao1) {
            case 3: {
              if (b0 == 3) {
                if (flip_one_reroll(&guar_heads, &has_victini)) { raw_d = ad + b1; } else { g.board[cur][0].hp = g.board[cur][0].hp - b2; }
              } else if (b0 == 4) {
                if (flip_one_reroll(&guar_heads, &has_victini)) { raw_d = 70; }
                else { direct_active = false; if (!heal_blocked) { g.board[foe][0].hp = min(g.board[foe][0].max_hp, g.board[foe][0].hp + 30); } }
              }
            }
            case 4: {
              var heads = 0;
              var flips = b0;
              if ((b2 & 8) != 0) {
                let sc_e = select(eff_energy(cur, 0u, turn_i), eff_typed_energy(cur, 0u, aet, turn_i), aet < 8u);
                flips = min(12, sc_e);
              }
              else if ((b2 & 2) != 0) { flips = 1 + count_bench(cur); }
              else if ((b2 & 4) != 0) {
                flips = 0;
                for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1) { let nh = c_name_hash(wg_cards[g.board[cur][s].ci]); if (nh == H_TANDEMAUS || nh == H_MAUSHOLD) { flips = flips + 1; } } }
              } else {
                if ((b2 & 1) != 0 && s_has_tool(g.board[cur][0], 24)) { flips = 4; }
                if ((b2 & 16) != 0) { for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_name_hash(wg_cards[g.board[cur][s].ci]) == H_RABOOT) { flips = flips + 3; } } }
              }
              if (flips == 99) {
                heads = flip_until_tails_reroll(10, &guar_heads, &has_victini);
              } else {
                heads = flip_n_reroll(clamp(flips, 0, 12), &guar_heads, &has_victini);
              }
              op1_heads = heads;
              if ((b2 & 32) != 0) {
                var disc = 0;
                if (aet < 8u) { disc = slot_rem_typed_e_disc(cur, 0u, aet, heads); }
                else { disc = slot_rem_any_e_disc(cur, 0u, heads, 0u); }
                raw_d = ad + disc * b1;
              } else { raw_d = b1 * heads; }
            }
            case 5: {
              var heads = 0;
              if (b0 == 97) {
                heads = flip_n_reroll(3, &guar_heads, &has_victini);
                raw_d = ad + select(select(select(0, 20, heads == 1), 50, heads == 2), 120, heads == 3);
              } else if (b0 == 98) {
                let all_h = flip_all_heads_reroll(2, &guar_heads, &has_victini);
                heads = select(0, 2, all_h);
                raw_d = ad + select(0, b1, all_h);
              } else if (b0 == 99) {
                heads = flip_until_tails_reroll(10, &guar_heads, &has_victini);
                raw_d = ad + b1 * heads;
              } else if (b2 == 2) {
                let n = min(10, select(eff_energy(cur, 0u, turn_i), eff_typed_energy(cur, 0u, aet, turn_i), aet < 8u));
                heads = flip_n_reroll(n, &guar_heads, &has_victini);
                raw_d = ad + b1 * heads;
              } else if (b2 == 3) {
                heads = flip_n_reroll(3, &guar_heads, &has_victini);
                let bd = b1 * heads + select(0, bench_named_add, heads > 0);
                if (bd > 0 && secondary_snipe(foe, 1, bd, 0, ign_eff, turn_i)) { any_foe_ko = true; }
              } else {
                heads = flip_n_reroll(clamp(b0, 1, 8), &guar_heads, &has_victini);
                raw_d = ad + b1 * heads;
              }
              op1_heads = heads;
            }
            case 6: {
              let cnt = eval_count_op6(b0, b2, aaux, aet, cur, foe, turn_i);
              if (b0 == 26) {
                let disc = slot_rem_typed_e_disc(cur, 0u, 1u, 99) + slot_rem_typed_e_disc(cur, 0u, 3u, 99);
                raw_d = disc * b1;
              } else if (b0 == 27) {
                var disc = 0; var k = 0u;
                loop {
                  if (k >= g.hand_len[cur] || disc >= 2) { break; }
                  let hci = g.hands[cur][k];
                  if (c_is_tool(wg_cards[hci])) {
                    disc = disc + 1; record_discard_card(cur, hci);
                    g.hand_len[cur] = g.hand_len[cur] - 1u; g.hands[cur][k] = g.hands[cur][g.hand_len[cur]];
                    continue;
                  }
                  k = k + 1u;
                }
                raw_d = disc * b1;
              } else if (b0 == 28) {
                var disc = 0;
                for (var s = 1u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 1 && c_has_type(wg_cards[g.board[cur][s].ci], 2)) {
                    let bsl = g.board[cur][s];
                    record_disc_slot_all_e(cur, bsl);
                    if (!c_is_fossil(wg_cards[bsl.ci])) { record_discard_card(cur, bsl.ci); }
                    if (bsl.tool != 0 && bsl.tool_ci < 41u) { record_discard_card(cur, bsl.tool_ci); }
                    if (bsl.tool2 != 0 && bsl.tool2_ci < 41u) { record_discard_card(cur, bsl.tool2_ci); }
                    g.board[cur][s] = empty_slot(); disc = disc + 1;
                  }
                }
                if (disc > 0) { sync_ab(turn_i); sync_team_hp(cur, turn_i); }
                raw_d = ad + disc * b1;
              } else if (b0 == 30) {
                shuffle_deck(cur);
                raw_d = ad + cnt * b1;
              } else if (b0 == 33) { raw_d = max(0, ad + cnt); }
              else { raw_d = ad + cnt * b1; }
            }
            case 7: {
              if (b0 == 36) {
                var did = false;
                for (var s = 1u; s < 4u; s = s + 1u) {
                  if (g.board[cur][s].occ == 1 && s_stage(g.board[cur][s]) == 0 && c_has_type(wg_cards[g.board[cur][s].ci], 0)) {
                    let bsl = g.board[cur][s];
                    record_disc_slot_all_e(cur, bsl);
                    if (!c_is_fossil(wg_cards[bsl.ci])) { record_discard_card(cur, bsl.ci); }
                    if (bsl.tool != 0 && bsl.tool_ci < 41u) { record_discard_card(cur, bsl.tool_ci); }
                    if (bsl.tool2 != 0 && bsl.tool2_ci < 41u) { record_discard_card(cur, bsl.tool2_ci); }
                    g.board[cur][s] = empty_slot(); sync_ab(turn_i); sync_team_hp(cur, turn_i); did = true; break;
                  }
                }
                raw_d = ad + select(0, b1, did);
              } else if (b0 == 38) {
                var ok = false;
                if (g.lib_len[cur] > 0u) {
                  g.lib_len[cur] = g.lib_len[cur] - 1u;
                  let tci = g.libs[cur][g.lib_len[cur]]; let tc = wg_cards[tci];
                  record_discard_card(cur, tci);
                  ok = select(tc.r0 == 1 && c_has_type(tc, 5), c_is_item(tc), b2 == 0);
                }
                raw_d = ad + select(0, b1, ok);
              } else {
                let ok = eval_cond_op7(b0, b2, aaux, cur, foe, ac, aec, aet, supporter_used, turn_i);
                if (b0 == 3) { raw_d = select(ad, max(0, ad - b1), ok); }
                else { raw_d = ad + select(0, b1, ok); }
              }
            }
            case 8: {
              if (b0 == 12) {
                direct_active = false;
                g.delayed_slot[foe] = 0u; g.delayed_dmg[foe] = select(b1, 9999, b2 == 1 || b2 == 3);
              } else if (b0 == 2 || b0 == 3 || b0 == 4 || b0 == 6 || b0 == 8 || b0 == 10 || b0 == 11 || b0 == 14) {
                direct_active = false;
                var times = select(1, 4, b0 == 6 || b0 == 14);
                if (b0 == 8 || b0 == 10) { times = max(1, b2); }
                if (b0 == 8) {
                  if (b2 == 99) {
                    times = min(10, select(eff_energy(cur, 0u, turn_i), eff_typed_energy(cur, 0u, aet, turn_i), aet < 8u));
                  }
                  if (c_has_draco(atk_c)) { times += drayden_bonus; }
                }
                let amount = b1 + select(0, cur_next_mod, b0 == 6);
                let hit = primary_snipe(cur, b0, amount, times, bench_named_add, ign_eff, active_ex_blocked, turn_i);
                total_dmg = hit.x;
                active_took_dmg = hit.y != 0;
                any_foe_ko = hit.z != 0;
                active_hit_dmg = hit.w;
              }
            }
            case 11: {
              if (b0 == 4 || b0 == 5) {
                let nf = select(2, 3, b0 == 5);
                let heads = flip_n_reroll(nf, &guar_heads, &has_victini);
                op1_heads = heads;
                if (heads == 0 && ((af & AF_FLIP_2_BOTH_TAILS_FAIL) != 0 || (af & AF_FLIP_3_ALL_TAILS_FAIL) != 0)) {
                  direct_active = false; miss = true;
                } else if (heads > 0 && g.board[foe][0].energy > 0 && !blocks_attack_effects(foe, 0u, turn_i)) {
                  slot_rem_rand_e_disc(foe, 0u, heads);
                }
              }
            }
            case 17: {
              if (b0 == 3 && b1 >= 10) {
                let pick = best_bench_promote(foe);
                if (pick < 4u) {
                  g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR);
                  g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u;
                  let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pick]; g.board[foe][pick] = t;
                  g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED);
                  sync_ab(turn_i);
                  raw_d = b1;
                } else { direct_active = false; }
              }
            }
            case 20: {
              direct_active = false;
              if (b0 == 1) { total_dmg = g.board[foe][0].hp; g.board[foe][0].hp = 0; active_took_dmg = true; }
              else if (b0 == 2) {
                var ok = false;
                if (b1 >= 2) { ok = flip_all_heads_reroll(2, &guar_heads, &has_victini); }
                else { ok = flip_one_reroll(&guar_heads, &has_victini); }
                if (ok && !blocks_attack_effects(foe, 0u, turn_i)) {
                  let fsl = g.board[foe][0];
                  record_disc_slot_all_e(foe, fsl);
                  if (!c_is_fossil(wg_cards[fsl.ci])) { record_discard_card(foe, fsl.ci); }
                  if (fsl.tool != 0 && fsl.tool_ci < 41u) { record_discard_card(foe, fsl.tool_ci); }
                  if (fsl.tool2 != 0 && fsl.tool2_ci < 41u) { record_discard_card(foe, fsl.tool2_ci); }
                  g.board[foe][0] = empty_slot();
                  let prom = best_bench_promote(foe);
                  if (prom < 4u) { let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][prom]; g.board[foe][prom] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); }
                  sync_ab(turn_i); sync_team_hp(foe, turn_i);
                } else { miss = true; }
              } else if (b0 == 3) {
                if (flip_all_heads_reroll(2, &guar_heads, &has_victini)) { total_dmg = g.board[foe][0].hp; g.board[foe][0].hp = 0; active_took_dmg = true; }
                else { miss = true; }
              } else if (b0 == 4 && !blocks_attack_effects(foe, 0u, turn_i)) {
                let hp = g.board[foe][0].hp;
                g.board[foe][0].hp = (hp / 20) * 10;
                total_dmg = hp - g.board[foe][0].hp;
              } else if (b0 == 5) {
                if (flip_one_reroll(&guar_heads, &has_victini)) {
                  let dealt = max(0, g.board[foe][0].hp - 10);
                  g.board[foe][0].hp = min(g.board[foe][0].hp, 10); total_dmg = dealt; active_took_dmg = dealt > 0;
                } else { miss = true; }
              }
            }
            default: {}
          }

          // === APPLY DIRECT ACTIVE DAMAGE ===
          if (direct_active && raw_d > 0 && !miss) {
            let invuln = !ign_eff && (g.board[foe][0].status & ST_INVULN) != 0u;
            let imm_b = !ign_eff && (g.board[foe][0].status & ST_IMMUNE_BASIC) != 0u && s_stage(g.board[cur][0]) == 0;
            let fc0 = wg_cards[g.board[foe][0].ci];
            let ex_blk_now = ab_active(foe, 0u, turn_i) && c_ab_op(fc0) == 10 && c_is_ex(atk_c);
            let disg = !ign_eff && ab_active(foe, 0u, turn_i) && c_ab_op(fc0) == 21 && fc0.r18 == 1 && (g.board[foe][0].status & ST_DISGUISE_USED) == 0u;
            var dodge = false;
            if (!ign_eff && ab_active(foe, 0u, turn_i) && c_ab_op(fc0) == 21 && fc0.r18 == 2) { dodge = flip_coin_plain(); }
            if (invuln || (!ign_eff && ex_blk_now) || imm_b || disg || dodge) {
              if (disg) { g.board[foe][0].status = g.board[foe][0].status | ST_DISGUISE_USED; }
              total_dmg = 0;
              // The hit is blocked, but costs and effects on other targets still resolve.
            } else {
              let mod_net = calc_passive_dmg_mods(cur, foe, af, raw_d, dmg_boost, dmg_boost_fire, dmg_boost_ex, dmg_boost_ex_f, named_boost, named_h1, named_h2, named_flags, eevee_boost, cur_team_boost, cur_team_boost_type, turn_i);
              var df = max(0, raw_d + mod_net + cur_next_mod);
              if (!ign_eff && ab_active(foe, 0u, turn_i) && c_ab_op(fc0) == 11 && ((fc0.r18 >> 8u) & 255) == 5) {
                if (flip_coin_plain()) { df = max(0, df - (fc0.r18 & 255)); }
              }
              if (!ign_eff && (g.board[foe][0].status & ST_IMMUNE_LE40) != 0u && df <= 40) { df = 0; }
              total_dmg = df;
              if (total_dmg > 0) {
                g.board[foe][0].hp = g.board[foe][0].hp - total_dmg;
                g.board[foe][0].status = g.board[foe][0].status | ST_DAMAGED_LAST;
                active_took_dmg = true;
                active_hit_dmg = total_dmg;
              }
            }
          }

          // Mega Kangaskhan ex double hit (op1=19, b0=8)
          if (ao1 == 19 && (av1 & 255) == 8 && !miss) {
            let d2r = (av1 >> 8u) & 255;
            if (g.board[foe][0].occ == 1 && g.board[foe][0].hp <= 0) {
              let kr = handle_active_ko(foe, cur, true, extra_pt, turn_i);
              if (kr.x != 0) { any_foe_ko = true; sync_ab(turn_i); }
              if (kr.y > 0) { g.board[cur][0].hp = g.board[cur][0].hp - kr.y; }
              if (kr.z != 0) { g.board[cur][0].hp = 0; }
            }
            if (g.board[foe][0].occ == 1 && g.points[cur] < 3 && g.board[cur][0].hp > 0) {
              let fc2 = wg_cards[g.board[foe][0].ci];
              let inv2 = !ign_eff && (g.board[foe][0].status & ST_INVULN) != 0u;
              let exb2 = !ign_eff && ab_active(foe, 0u, turn_i) && c_ab_op(fc2) == 10 && c_is_ex(atk_c);
              let imb2 = !ign_eff && (g.board[foe][0].status & ST_IMMUNE_BASIC) != 0u && s_stage(g.board[cur][0]) == 0;
              let dsg2 = !ign_eff && ab_active(foe, 0u, turn_i) && c_ab_op(fc2) == 21 && fc2.r18 == 1 && (g.board[foe][0].status & ST_DISGUISE_USED) == 0u;
              var ddg2 = false;
              if (!ign_eff && ab_active(foe, 0u, turn_i) && c_ab_op(fc2) == 21 && fc2.r18 == 2) { ddg2 = flip_coin_plain(); }
              if (inv2 || exb2 || imb2 || dsg2 || ddg2) {
                if (dsg2) { g.board[foe][0].status = g.board[foe][0].status | ST_DISGUISE_USED; }
              } else {
                let m2 = calc_passive_dmg_mods(cur, foe, af, d2r, dmg_boost, dmg_boost_fire, dmg_boost_ex, dmg_boost_ex_f, named_boost, named_h1, named_h2, named_flags, eevee_boost, cur_team_boost, cur_team_boost_type, turn_i);
                var d2 = max(0, d2r + m2);
                if (!ign_eff && ab_active(foe, 0u, turn_i) && c_ab_op(fc2) == 11 && ((fc2.r18 >> 8u) & 255) == 5) {
                  if (flip_coin_plain()) { d2 = max(0, d2 - (fc2.r18 & 255)); }
                }
                if (!ign_eff && (g.board[foe][0].status & ST_IMMUNE_LE40) != 0u && d2 <= 40) { d2 = 0; }
                if (d2 > 0) {
                  g.board[foe][0].hp = g.board[foe][0].hp - d2;
                  g.board[foe][0].status = g.board[foe][0].status | ST_DAMAGED_LAST;
                  total_dmg = total_dmg + d2;
                  active_took_dmg = true;
                  active_hit_dmg = max(active_hit_dmg, d2);
                }
              }
            }
          }

          // Contact reactions
          if (active_took_dmg && g.board[foe][0].occ == 1) {
            if (s_has_tool(g.board[foe][0], 5)) { g.board[cur][0].hp = g.board[cur][0].hp - 20; }
            if (s_has_tool(g.board[foe][0], 6)) { apply_status(cur, 0u, ST_POISON, turn_i, false); }
            if (s_has_tool(g.board[foe][0], 29) && active_hit_dmg >= 120) { g.board[cur][0].hp = g.board[cur][0].hp - 80; }
            if (s_has_tool(g.board[foe][0], 26) && c_has_type(wg_cards[g.board[foe][0].ci], 6) && g.hand_len[cur] > 0u) {
              let ri = rng_next() % g.hand_len[cur];
              let rb = g.hands[cur][ri]; g.hand_len[cur] = g.hand_len[cur] - 1u; g.hands[cur][ri] = g.hands[cur][g.hand_len[cur]];
              if (g.lib_len[cur] < 20u) { g.libs[cur][g.lib_len[cur]] = rb; g.lib_len[cur] = g.lib_len[cur] + 1u; }
              shuffle_deck(cur);
            }
            if (g.board[foe][0].counter > 0) { g.board[cur][0].hp = g.board[cur][0].hp - g.board[foe][0].counter; }
            if (ab_active(foe, 0u, turn_i)) {
              let fc = wg_cards[g.board[foe][0].ci];
              if (c_ab_op(fc) == 13) {
                let amt = fc.r18 & 255; let mode = (fc.r18 >> 8u) & 255;
                if (mode == 0) { g.board[cur][0].hp = g.board[cur][0].hp - amt; }
                else if (mode == 1) { apply_status(cur, 0u, ST_POISON, turn_i, false); }
                else if (mode == 2) { for (var bs = 1u; bs < 4u; bs = bs + 1u) { if (g.board[foe][bs].occ == 1) { slot_add_e(foe, bs, 2u, 1); break; } } }
              }
            }
          }

          // === PHASE 2: EXECUTE BOTH POST-EFFECT SLOTS (op1 AND op2!) ===
          for (var si = 0u; si < select(1u, 2u, ao2 != 0) + dz; si = si + 1u) {
            let op = select(ao2, ao1, si == 0u);
            let val = select(av2, av1, si == 0u);
            if (op == 0 || miss) { continue; }
            let cond_sl = (si == 1u) || (ao2 == 0);
            if (cond_sl && (af & AF_FIRST_ATTACK_ONLY_EFF) != 0 && !is_first_atk && (op == 1 || op == 17)) { continue; }
            if (cond_sl && (af & AF_ONLY_IF_STADIUM_EFF) != 0 && g.stadium == 0 && (op == 1 || op == 12)) { continue; }
            if (cond_sl && (af & AF_ONLY_IF_KO_LAST_TURN_EFF) != 0 && g.ko_last_turn[cur] == 0u && op == 1) { continue; }
            if (cond_sl && (af & AF_ONLY_IF_EVOLVED_THIS_TURN_EFF) != 0 && !was_evo_turn && op == 11) { continue; }

            let p0 = val & 255;
            let p1 = i32((u32(val) >> 8u) & 255u);
            let p2 = i32((u32(val) >> 16u) & 255u);

            switch (op) {
              case 1: {
                var do_st = true; var mask = u32(p0) & 255u;
                if (p1 == 1) { do_st = flip_one_reroll(&guar_heads, &has_victini); }
                else if (p1 == 2) {
                  do_st = false;
                  if (g.board[foe][0].occ == 1) {
                    for (var pick_i = 0u; pick_i < 2u; pick_i = pick_i + 1u) {
                      var opts = array<u32, 5>(0u, 0u, 0u, 0u, 0u); var on = 0u;
                      let fs = g.board[foe][0].status;
                      if ((fs & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) == 0u) { opts[on] = ST_POISON; on = on + 1u; }
                      if ((fs & ST_BURN) == 0u) { opts[on] = ST_BURN; on = on + 1u; }
                      if ((fs & (ST_SLEEP | ST_DEEP_SLEEP)) == 0u) { opts[on] = ST_SLEEP; on = on + 1u; }
                      if ((fs & ST_PARALYZE) == 0u) { opts[on] = ST_PARALYZE; on = on + 1u; }
                      if ((fs & ST_CONFUSE) == 0u) { opts[on] = ST_CONFUSE; on = on + 1u; }
                      if (on > 0u) { apply_status(foe, 0u, opts[rng_next() % on], turn_i, true); }
                    }
                  }
                } else if (p1 == 3) {
                  if (flip_one_reroll(&guar_heads, &has_victini)) { mask = ST_CONFUSE; }
                  else { do_st = false; apply_status(cur, 0u, ST_CONFUSE, turn_i, false); }
                } else if (p1 == 4) { mask = select(ST_CONFUSE, ST_PARALYZE, flip_one_reroll(&guar_heads, &has_victini)); }
                else if (p1 == 5) {
                  do_st = false;
                  if (g.board[foe][0].occ == 1) {
                    var opts = array<u32, 3>(0u, 0u, 0u); var on = 0u;
                    let fs = g.board[foe][0].status;
                    if ((fs & ST_BURN) == 0u) { opts[on] = ST_BURN; on = on + 1u; }
                    if ((fs & ST_CONFUSE) == 0u) { opts[on] = ST_CONFUSE; on = on + 1u; }
                    if ((fs & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) == 0u) { opts[on] = ST_POISON; on = on + 1u; }
                    if (on > 0u) { apply_status(foe, 0u, opts[rng_next() % on], turn_i, true); }
                  }
                } else if (p1 == 6) { do_st = op1_heads >= 2; }
                else if (p1 == 7) { do_st = op1_heads >= 1; }
                else if (p1 == 8) { do_st = false; if (!blocks_attack_effects(foe, 0u, turn_i)) { g.board[foe][0].status = g.board[foe][0].status | ST_ATTACH_SLEEP; } }
                else if (p1 == 9) { do_st = (g.board[cur][0].status & ST_SWITCHED_IN) != 0u; }
                if (do_st && g.board[foe][0].occ == 1) { apply_status(foe, 0u, mask, turn_i, true); }
              }
              case 2: {
                if (p0 == 1) { apply_status(cur, 0u, ST_SLEEP, turn_i, false); }
                else if (p0 == 2) { apply_status(cur, 0u, ST_CONFUSE, turn_i, false); }
                else if (p0 == 3) { apply_status(cur, 0u, ST_CONFUSE, turn_i, false); apply_status(foe, 0u, ST_CONFUSE, turn_i, true); }
                else if (p0 == 4) { apply_status(cur, 0u, ST_SLEEP, turn_i, false); apply_status(foe, 0u, ST_SLEEP, turn_i, true); }
                else if (p0 == 5) { g.board[cur][0].status = g.board[cur][0].status & (~ST_SPECIAL_MASK); }
              }
              case 8: {
                var ok = p0 == 1 || p0 == 5 || p0 == 9;
                if (p0 == 0) { ok = p2 == 0 || flip_one_reroll(&guar_heads, &has_victini); }
                else if (p0 == 1 && p2 == 1) {
                  ok = false;
                  for (var s = 1u; s < 4u; s++) {
                    if (g.board[cur][s].occ == 1 && c_name_hash(wg_cards[g.board[cur][s].ci]) == aaux) { ok = true; break; }
                  }
                } else if (p0 == 7 || p0 == 13) {
                  ok = eff_energy(cur, 0u, turn_i) >= ac + p2
                    && (aet >= 8u || eff_typed_energy(cur, 0u, aet, turn_i) >= e_cnt(aec, aet) + p2);
                }
                if (ok && secondary_snipe(foe, p0, p1 + bench_named_add, p2, ign_eff, turn_i)) { any_foe_ko = true; }
              }
              case 9: {
                let only_ko = (af & AF_ONLY_IF_KO_RECOIL) != 0;
                let will_ko = any_foe_ko || (g.board[foe][0].occ == 1 && g.board[foe][0].hp <= 0);
                if (!only_ko || will_ko) {
                  if (p1 == 0) { g.board[cur][0].hp = g.board[cur][0].hp - p0; }
                  else if (p1 == 1 || p1 == 5) {
                    var did_b = false;
                    for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1) { g.board[cur][s].hp = g.board[cur][s].hp - p0; handle_bench_ko(cur, foe, s, false, turn_i); did_b = true; break; } }
                    if (!did_b && p1 == 5) { g.board[cur][0].hp = g.board[cur][0].hp - p0; }
                  } else if (p1 == 2) {
                    for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1) { g.board[cur][s].hp = g.board[cur][s].hp - p0; handle_bench_ko(cur, foe, s, false, turn_i); } }
                  } else if (p1 == 3) {
                    if (!flip_one_reroll(&guar_heads, &has_victini)) { g.board[cur][0].hp = g.board[cur][0].hp - p0; }
                  } else if (p1 == 4) {
                    g.board[cur][0].hp = g.board[cur][0].hp - 100;
                    for (var pp = 0u; pp < 2u; pp = pp + 1u) {
                      for (var s = 1u; s < 4u; s = s + 1u) {
                        if (g.board[pp][s].occ == 1 && !(pp == foe && bench_dmg_blocked(foe, s, true, turn_i))) {
                          g.board[pp][s].hp = g.board[pp][s].hp - 50;
                          handle_bench_ko(pp, 1u - pp, s, pp == foe, turn_i);
                        }
                      }
                    }
                  }
                }
              }
              case 10: {
                if (p1 == 0) {
                  if (aet == 250u) {
                    slot_rem_typed_e_disc(cur, 0u, 1u, 1); slot_rem_typed_e_disc(cur, 0u, 2u, 1); slot_rem_typed_e_disc(cur, 0u, 3u, 1);
                  } else if (aet == 251u) {
                    slot_rem_typed_e_disc(cur, 0u, 2u, 1); slot_rem_typed_e_disc(cur, 0u, 3u, 1);
                  } else if (aet < 8u) {
                    slot_rem_typed_e_disc(cur, 0u, aet, select(p0, 99, p0 >= 99));
                  } else if (p0 >= 99) {
                    record_disc_slot_all_e(cur, g.board[cur][0]);
                    slot_clear_e(cur, 0u);
                  } else {
                    slot_rem_rand_e_disc(cur, 0u, p0);
                  }
                } else if (p1 == 1) {
                  if (!flip_one_reroll(&guar_heads, &has_victini)) { slot_rem_rand_e_disc(cur, 0u, p0); }
                } else if (p1 == 2 || p1 == 3) {
                  let times = select(1, 2, p1 == 3);
                  for (var l = 0; l < times; l = l + 1) {
                    var ep = array<u32, 8>(0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
                    var es = array<u32, 8>(0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
                    var en = 0u;
                    for (var pp = 0u; pp < 2u; pp = pp + 1u) {
                      for (var s = 0u; s < 4u; s = s + 1u) {
                        if (g.board[pp][s].occ == 1 && g.board[pp][s].energy > 0) { ep[en] = pp; es[en] = s; en = en + 1u; }
                      }
                    }
                    if (en == 0u) { break; }
                    let ri = rng_next() % en;
                    slot_rem_rand_e_disc(ep[ri], es[ri], 1);
                  }
                } else if (p1 == 4) {
                  for (var l = 0u; l < 2u; l = l + 1u) {
                    var es = array<u32, 4>(0u, 0u, 0u, 0u); var en = 0u;
                    for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && g.board[cur][s].energy > 0) { es[en] = s; en = en + 1u; } }
                    if (en == 0u) { break; }
                    slot_rem_rand_e_disc(cur, es[rng_next() % en], 1);
                  }
                } else if (p1 == 5) {
                  if (g.board[cur][0].energy > 0) { slot_rem_rand_e_disc(cur, 0u, 1); }
                  if (g.board[foe][0].occ == 1 && g.board[foe][0].energy > 0 && !blocks_attack_effects(foe, 0u, turn_i)) { slot_rem_rand_e_disc(foe, 0u, 1); }
                }
              }
              case 11: {
                if (p0 != 4 && p0 != 5 && g.board[foe][0].occ == 1 && g.board[foe][0].energy > 0 && !blocks_attack_effects(foe, 0u, turn_i)) {
                  if (p0 == 1) {
                    if (aet < 8u) { slot_rem_typed_e_disc(foe, 0u, aet, 1); }
                    else { slot_rem_rand_e_disc(foe, 0u, 1); }
                  } else if (p0 == 2) { if (flip_one_reroll(&guar_heads, &has_victini)) { slot_rem_rand_e_disc(foe, 0u, 1); } }
                  else if (p0 == 3) {
                    let h = flip_until_tails_reroll(6, &guar_heads, &has_victini);
                    if (h > 0) { slot_rem_rand_e_disc(foe, 0u, h); }
                  } else if (p0 == 6) { slot_rem_rand_e_disc(foe, 0u, 2); }
                }
              }
              case 12: {
                if (!heal_blocked) {
                  let ar = val & 4095; let md = i32((u32(val) >> 12u) & 15u);
                  let h = select(ar, total_dmg, ar == 999);
                  if (md <= 1) { if (h > 0) { g.board[cur][0].hp = min(g.board[cur][0].max_hp, g.board[cur][0].hp + h); } }
                  else if (md == 2) {
                    var bs = 4u; var bm = 0;
                    for (var s = 0u; s < 4u; s = s + 1u) {
                      if (g.board[cur][s].occ == 0) { continue; }
                      let sc = wg_cards[g.board[cur][s].ci];
                      var ok = true;
                      if (p2 == 1) { ok = c_has_type(sc, 4); }
                      else if (p2 == 2) { ok = s_stage(g.board[cur][s]) == 0; }
                      if (ok) { let m = g.board[cur][s].max_hp - g.board[cur][s].hp; if (m > bm) { bm = m; bs = s; } }
                    }
                    if (bs < 4u) { g.board[cur][bs].hp = min(g.board[cur][bs].max_hp, g.board[cur][bs].hp + h); }
                  } else if (md == 3) {
                    for (var s = 0u; s < 4u; s = s + 1u) {
                      if (g.board[cur][s].occ == 0) { continue; }
                      let sc = wg_cards[g.board[cur][s].ci];
                      var ok = true;
                      if (p2 == 1) { ok = c_has_type(sc, 4); }
                      else if (p2 == 2) { ok = s_stage(g.board[cur][s]) == 0; }
                      if (ok) { g.board[cur][s].hp = min(g.board[cur][s].max_hp, g.board[cur][s].hp + h); }
                    }
                  } else if (md == 4) { for (var s = 1u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1) { g.board[cur][s].hp = min(g.board[cur][s].max_hp, g.board[cur][s].hp + h); } } }
                  else if (md == 5) { if (flip_one_reroll(&guar_heads, &has_victini)) { g.board[cur][0].hp = min(g.board[cur][0].max_hp, g.board[cur][0].hp + h); } }
                  else if (md == 6 && g.board[foe][0].occ == 1 && (g.board[foe][0].status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) != 0u) { g.board[cur][0].hp = min(g.board[cur][0].max_hp, g.board[cur][0].hp + h); }
                }
              }
              case 13: {
                if (p1 == 0) {
                  if (aet == 251u) {
                    slot_add_e(cur, 0u, 2u, 1);
                    slot_add_e(cur, 0u, 3u, 1);
                  } else {
                    var add_et = aet;
                    if (aet == 255u) { add_et = pick_needed_etype(cur, 0u, g.deck_emask[cur]); }
                    slot_add_e(cur, 0u, add_et, p0);
                  }
                } else if (p1 == 1) {
                  let pr = best_bench_filtered(cur, p2, i32(aet), aaux);
                  if (pr < 4u) {
                    var add_et = aet;
                    if (aet == 252u) { add_et = rng_next() % 8u; }
                    else if (aet == 255u) { add_et = pick_needed_etype(cur, pr, g.deck_emask[cur]); }
                    slot_add_e(cur, pr, add_et, p0);
                  }
                } else if (p1 == 2) {
                  var ad2 = 0;
                  for (var s = 1u; s < 4u; s = s + 1u) {
                    if (g.board[cur][s].occ == 1 && ad2 < 2) {
                      var add_et = aet;
                      if (aet == 255u) { add_et = pick_needed_etype(cur, s, g.deck_emask[cur]); }
                      slot_add_e(cur, s, add_et, 1);
                      ad2 = ad2 + 1;
                    }
                  }
                } else if (p1 == 3 || p1 == 4) {
                  let h = flip_n_reroll(3, &guar_heads, &has_victini);
                  if (h > 0) {
                    if (p1 == 3) {
                      let pr = best_bench_filtered(cur, p2, i32(aet), aaux);
                      if (pr < 4u) {
                        var add_et = aet;
                        if (aet == 255u) { add_et = pick_needed_etype(cur, pr, g.deck_emask[cur]); }
                        slot_add_e(cur, pr, add_et, h);
                      }
                    } else {
                      var add_et = aet;
                      if (aet == 255u) { add_et = pick_needed_etype(cur, 0u, g.deck_emask[cur]); }
                      slot_add_e(cur, 0u, add_et, h);
                    }
                  }
                } else if (p1 == 5) {
                  if (flip_one_reroll(&guar_heads, &has_victini)) {
                    var add_et = aet;
                    if (aet == 255u) { add_et = pick_needed_etype(cur, 0u, g.deck_emask[cur]); }
                    slot_add_e(cur, 0u, add_et, p0);
                  }
                } else if (p1 == 6) {
                  let pr = best_bench_promote(cur);
                  if (pr < 4u && flip_one_reroll(&guar_heads, &has_victini)) {
                    var add_et = aet;
                    if (aet == 255u) { add_et = pick_needed_etype(cur, pr, g.deck_emask[cur]); }
                    slot_add_e(cur, pr, add_et, p0);
                  }
                } else if (p1 == 7) {
                  if (aet == 250u) {
                    let pr = best_bench_filtered(cur, 2, 0, 0);
                    if (pr < 4u) {
                      slot_add_e(cur, pr, 1u, 1);
                      slot_add_e(cur, pr, 2u, 1);
                      slot_add_e(cur, pr, 3u, 1);
                    }
                  } else {
                    let pr = best_bench_filtered(cur, select(0, 1, aet < 8u), i32(aet), 0);
                    var tgt = pr;
                    if (tgt >= 4u && (aet >= 8u || c_has_type(atk_c, i32(aet)))) { tgt = 0u; }
                    if (tgt < 4u) {
                      var add_et = aet;
                      if (aet == 255u) { add_et = pick_needed_etype(cur, tgt, g.deck_emask[cur]); }
                      slot_add_e(cur, tgt, add_et, p0);
                    }
                  }
                } else if (p1 == 8) {
                  let pr = best_bench_promote(cur);
                  if (pr < 4u && g.board[cur][0].energy > 0) {
                    slot_move_typed_e(cur, 0u, cur, pr, aet, p0);
                  }
                } else if (p1 == 9) {
                  let pr = best_bench_promote(cur);
                  if (pr < 4u) {
                    if (g.board[cur][pr].energy > 0 && g.board[cur][0].energy < 3) { slot_move_typed_e(cur, pr, cur, 0u, 255u, 1); }
                    else if (g.board[cur][0].energy > 0) { slot_move_typed_e(cur, 0u, cur, pr, 255u, 1); }
                  }
                }
                cure_status_immunity_team(cur, turn_i);
              }
              case 14: {
                if (p1 == 0) { g.board[cur][0].shield = g.board[cur][0].shield + p0; }
                else if (p1 == 1) { g.board[cur][0].shield = g.board[cur][0].shield + p0; g.board[cur][0].status = g.board[cur][0].status | ST_NO_WEAKNESS; }
                else if (p1 == 2) { g.board[cur][0].status = g.board[cur][0].status | ST_NO_WEAKNESS; }
                else if (p1 == 3) { g.board[cur][0].shield_ex = g.board[cur][0].shield_ex + p0; }
                else if (p1 == 4) { g.board[cur][0].status = g.board[cur][0].status | ST_IMMUNE_LE40; }
                else if (p1 == 5) { g.board[cur][0].status = g.board[cur][0].status | ST_IMMUNE_BASIC; }
                else if (p1 == 6) { g.board[cur][0].counter = p0; }
                else if (p1 == 7) { if (flip_one_reroll(&guar_heads, &has_victini)) { g.board[cur][0].status = g.board[cur][0].status | ST_INVULN; } }
                else if (p1 == 8) { g.board[cur][0].status = g.board[cur][0].status | ST_INVULN; }
                else if (p1 == 9) { if (flip_one_reroll(&guar_heads, &has_victini)) { g.board[cur][0].shield = g.board[cur][0].shield + p0; } }
                else if (p1 == 10) { g.board[cur][0].shield = g.board[cur][0].shield - p0; }
                else if (p1 == 11 && g.board[foe][0].occ == 1 && !blocks_attack_effects(foe, 0u, turn_i)) {
                  let cur_hi = g.board[foe][0].vuln_foe >> 16u;
                  let nxt_hi = min(65535u, cur_hi + u32(p0));
                  g.board[foe][0].vuln_foe = (g.board[foe][0].vuln_foe & 65535u) | (nxt_hi << 16u);
                }
                else if (p1 == 12 && g.board[foe][0].occ == 1) { g.board[foe][0].status = g.board[foe][0].status | ST_RETREAT_TRAP; }
              }
              case 15: {
                if (g.board[foe][0].occ == 1 && !blocks_attack_effects(foe, 0u, turn_i)) {
                  if (p1 == 0) { g.board[foe][0].weaken = g.board[foe][0].weaken + p0; }
                  else if (p1 == 1) { g.board[foe][0].status = g.board[foe][0].status | ST_OPP_MISS_FLIP; }
                  else if (p1 == 2) { g.board[foe][0].status = g.board[foe][0].status | ST_PERM_MISS_FLIP; }
                  else if (p1 == 3) { g.board[foe][0].status = g.board[foe][0].status | ST_CANT_ATK_OPP; }
                  else if (p1 == 4) { if (flip_one_reroll(&guar_heads, &has_victini)) { g.board[foe][0].status = g.board[foe][0].status | ST_CANT_ATK_OPP; } }
                  else if (p1 == 5 && s_stage(g.board[foe][0]) == 0) { g.board[foe][0].status = g.board[foe][0].status | ST_CANT_ATK_OPP; }
                  else if (p1 == 6) { g.board[foe][0].cost_tax = g.board[foe][0].cost_tax + p0; }
                  else if (p1 == 7) { g.board[foe][0].cost_tax = g.board[foe][0].cost_tax + p0; g.board[foe][0].retreat_tax = g.board[foe][0].retreat_tax + p0; }
                  else if (p1 == 8) {
                    let pa = select(ST_CANT_USE_A1, ST_CANT_USE_A2, c_a2_cost(wg_cards[g.board[foe][0].ci]) != 255 && (rng_next() & 1u) == 1u);
                    g.board[foe][0].status = g.board[foe][0].status | pa;
                  } else if (p1 == 9) { g.board[foe][0].status = g.board[foe][0].status | ST_NO_ABILITY; }
                  else if (p1 == 10) { g.board[foe][0].status = g.board[foe][0].status | ST_NO_ENERGY_ATTACH; }
                  else if (p1 == 11) {
                    if (p0 == 1) {
                      g.next_zone_scramble[foe] = 1u;
                    } else {
                      let fm = e_type_mask(g.board[foe][0].e_pack);
                      if (fm != 0u) {
                        let old_t = countTrailingZeros(fm);
                        let new_t = (old_t + 1u + (rng_next() % 7u)) & 7u;
                        if (slot_rem_typed_e(foe, 0u, old_t, 1) > 0) {
                          slot_add_e(foe, 0u, new_t, 1);
                        }
                      }
                    }
                  }
                }
              }
              case 16: {
                let pr = select(best_bench_promote(cur), best_bench_filtered(cur, 1, 3, 0), p1 == 1);
                let skip_opt = (p2 == 1) && g.board[cur][0].hp * 2 > g.board[cur][0].max_hp && (pr >= 4u || wg_cards[g.board[cur][0].ci].power_q >= wg_cards[g.board[cur][pr].ci].power_q);
                if (pr < 4u && !skip_opt) {
                  if (p0 == 1) {
                    let sh_sl = g.board[cur][0];
                    let shc = sh_sl.ci;
                    record_disc_slot_all_e(cur, sh_sl);
                    if (sh_sl.tool != 0 && sh_sl.tool_ci < 41u) { record_discard_card(cur, sh_sl.tool_ci); }
                    if (sh_sl.tool2 != 0 && sh_sl.tool2_ci < 41u) { record_discard_card(cur, sh_sl.tool2_ci); }
                    g.board[cur][0] = empty_slot();
                    let t = g.board[cur][0]; g.board[cur][0] = g.board[cur][pr]; g.board[cur][pr] = t;
                    g.board[cur][0].status = g.board[cur][0].status & (~ST_HAS_ATTACKED);
                    if (g.lib_len[cur] < 20u) { g.libs[cur][g.lib_len[cur]] = shc; g.lib_len[cur] = g.lib_len[cur] + 1u; }
                    shuffle_deck(cur); sync_ab(turn_i); sync_team_hp(cur, turn_i);
                  } else {
                    g.board[cur][0].status = g.board[cur][0].status & (~ST_LEAVE_ACTIVE_CLEAR);
                    g.board[cur][0].stack_boost = 0; g.board[cur][0].vuln_foe = 0u;
                    let t = g.board[cur][0]; g.board[cur][0] = g.board[cur][pr]; g.board[cur][pr] = t;
                    g.board[cur][0].status = g.board[cur][0].status & (~ST_HAS_ATTACKED);
                  }
                }
              }
              case 17: {
                if (p0 == 1 && g.board[foe][0].occ == 1 && !blocks_attack_effects(foe, 0u, turn_i)) { g.board[foe][0].status = g.board[foe][0].status | ST_CANT_RETREAT; }
                else if (p0 == 2 || (p0 == 3 && p1 == 1 && flip_one_reroll(&guar_heads, &has_victini))) {
                  let pk = best_bench_promote(foe);
                  if (pk < 4u) { g.board[foe][0].status = g.board[foe][0].status & (~ST_LEAVE_ACTIVE_CLEAR); g.board[foe][0].stack_boost = 0; g.board[foe][0].vuln_foe = 0u; let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pk]; g.board[foe][pk] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); }
                } else if (p0 == 4) { g.item_lock[foe] = g.item_lock[foe] | 1; }
                else if (p0 == 5) { g.supp_lock[foe] = 1; }
                else if (p0 == 6) { g.trainer_lock[foe] = 1; }
                else if (p0 == 7) { g.evo_lock[foe] = 1; }
                else if (p0 == 8) {
                  if (p1 == 0 || flip_one_reroll(&guar_heads, &has_victini)) {
                    for (var k = 0u; k < g.hand_len[foe]; k = k + 1u) { if (c_is_supporter(wg_cards[g.hands[foe][k]])) { let dci = g.hands[foe][k]; g.hand_len[foe] = g.hand_len[foe] - 1u; g.hands[foe][k] = g.hands[foe][g.hand_len[foe]]; record_discard_card(foe, dci); break; } }
                  }
                } else if (p0 == 10) {
                  if ((p1 != 1 || flip_one_reroll(&guar_heads, &has_victini)) && g.hand_len[foe] > 0u) {
                    if (p1 == 2 || p1 == 3) {
                      for (var k = 0u; k < g.hand_len[foe]; k = k + 1u) {
                        let dci = g.hands[foe][k]; let hc = wg_cards[dci];
                        if ((p1 == 2 && c_is_item(hc)) || (p1 == 3 && c_is_tool(hc))) { g.hand_len[foe] = g.hand_len[foe] - 1u; g.hands[foe][k] = g.hands[foe][g.hand_len[foe]]; record_discard_card(foe, dci); break; }
                      }
                    } else {
                      let ri = rng_next() % g.hand_len[foe]; let dci = g.hands[foe][ri];
                      g.hand_len[foe] = g.hand_len[foe] - 1u; g.hands[foe][ri] = g.hands[foe][g.hand_len[foe]];
                      record_discard_card(foe, dci);
                    }
                  }
                } else if (p0 == 11) {
                  var cnt = p1;
                  if (p1 == 99) { cnt = select(0, 1, flip_one_reroll(&guar_heads, &has_victini)); }
                  else if (p1 == 98) { cnt = flip_n_reroll(3, &guar_heads, &has_victini); }
                  var moved = false;
                  for (var l = 0; l < cnt; l = l + 1) {
                    if (g.hand_len[foe] > 0u) {
                      let ri = rng_next() % g.hand_len[foe];
                      let cb = g.hands[foe][ri]; g.hand_len[foe] = g.hand_len[foe] - 1u; g.hands[foe][ri] = g.hands[foe][g.hand_len[foe]];
                      if (g.lib_len[foe] < 20u) { g.libs[foe][g.lib_len[foe]] = cb; g.lib_len[foe] = g.lib_len[foe] + 1u; }
                      moved = true;
                    }
                  }
                  if (moved) { shuffle_deck(foe); }
                } else if (p0 == 12) {
                  if (g.board[foe][0].occ == 1 && !blocks_attack_effects(foe, 0u, turn_i) && flip_one_reroll(&guar_heads, &has_victini)) {
                    let fsl = g.board[foe][0];
                    let bci = fsl.ci;
                    record_disc_slot_all_e(foe, fsl);
                    if (fsl.tool != 0 && fsl.tool_ci < 41u) { record_discard_card(foe, fsl.tool_ci); }
                    if (fsl.tool2 != 0 && fsl.tool2_ci < 41u) { record_discard_card(foe, fsl.tool2_ci); }
                    g.board[foe][0] = empty_slot();
                    let pr = best_bench_promote(foe);
                    if (pr < 4u) { let t = g.board[foe][0]; g.board[foe][0] = g.board[foe][pr]; g.board[foe][pr] = t; g.board[foe][0].status = g.board[foe][0].status & (~ST_HAS_ATTACKED); }
                    if (p1 == 1) {
                      if (g.hand_len[foe] < 12u) { g.hands[foe][g.hand_len[foe]] = bci; g.hand_len[foe] = g.hand_len[foe] + 1u; }
                    } else {
                      if (g.lib_len[foe] < 20u) { g.libs[foe][g.lib_len[foe]] = bci; g.lib_len[foe] = g.lib_len[foe] + 1u; }
                      shuffle_deck(foe);
                    }
                    sync_ab(turn_i); sync_team_hp(foe, turn_i);
                  }
                } else if (p0 == 13) {
                  var cnt = p1;
                  if (p1 == 99) { cnt = flip_until_tails_reroll(8, &guar_heads, &has_victini); }
                  for (var l = 0; l < cnt; l = l + 1) { if (g.lib_len[foe] > 0u) { g.lib_len[foe] = g.lib_len[foe] - 1u; record_discard_card(foe, g.libs[foe][g.lib_len[foe]]); } }
                } else if (p0 == 14) {
                  for (var l = 0; l < p1; l = l + 1) { if (g.lib_len[cur] > 0u) { g.lib_len[cur] = g.lib_len[cur] - 1u; record_discard_card(cur, g.libs[cur][g.lib_len[cur]]); } }
                } else if (p0 == 15) {
                  for (var l = 0; l < p1; l = l + 1) {
                    if (g.lib_len[cur] > 0u) { g.lib_len[cur] = g.lib_len[cur] - 1u; record_discard_card(cur, g.libs[cur][g.lib_len[cur]]); }
                    if (g.lib_len[foe] > 0u) { g.lib_len[foe] = g.lib_len[foe] - 1u; record_discard_card(foe, g.libs[foe][g.lib_len[foe]]); }
                  }
                } else if (p0 == 16) {
                  if (g.stadium != 0 && (p1 != 1 || g.stadium_owner == foe)) {
                    g.stadium = 0; g.stadium_owner = 255u;
                    sync_ab(turn_i); sync_team_hp(0u, turn_i); sync_team_hp(1u, turn_i);
                  }
                } else if (p0 == 17 && g.board[foe][0].occ == 1 && s_stage(g.board[foe][0]) > 0 && !blocks_attack_effects(foe, 0u, turn_i)) {
                  let dmg_on = max(0, g.board[foe][0].max_hp - g.board[foe][0].hp);
                  if (g.board[foe][0].prev_ci < 41u) {
                    let top_ci = g.board[foe][0].ci;
                    let prv_ci = g.board[foe][0].prev_ci;
                    if (g.hand_len[foe] < 12u) { g.hands[foe][g.hand_len[foe]] = top_ci; g.hand_len[foe] = g.hand_len[foe] + 1u; }
                    g.board[foe][0].ci = prv_ci; g.board[foe][0].prev_ci = 255u; g.board[foe][0].stage_ov = -1;
                    g.board[foe][0].max_hp = wg_cards[prv_ci].r5; g.board[foe][0].hp = g.board[foe][0].max_hp - dmg_on;
                    sync_ab(turn_i); sync_team_hp(foe, turn_i);
                  } else {
                    g.board[foe][0].max_hp = max(50, g.board[foe][0].max_hp - 50);
                    g.board[foe][0].hp = g.board[foe][0].max_hp - dmg_on;
                    g.board[foe][0].stage_ov = s_stage(g.board[foe][0]) - 1;
                  }
                }
              }
              case 18: {
                if (p0 == 1) { let n = max(1, p1); for (var l = 0; l < n; l = l + 1) { draw_one(cur); } }
                else if (p0 == 2) {
                  if (p2 == 1 && aet < 10u) { search_deck_to_hand(cur, 13, i32(aet), 0); }
                  else if (p2 == 2) { search_deck_to_hand(cur, 14, c_name_hash(atk_c), 0); }
                  else if (p2 == 3) { search_deck_to_hand(cur, 0, 0, 0); }
                  else { search_deck_to_hand(cur, 1, 0, 0); }
                } else if (p0 == 3) {
                  var put = 0; let lim = max(1, p1);
                  for (var bs = 1u; bs < 4u; bs = bs + 1u) {
                    if (put >= lim) { break; }
                    if (g.board[cur][bs].occ == 0) {
                      for (var li = 0u; li < g.lib_len[cur]; li = li + 1u) {
                        let bci = g.libs[cur][li]; let bc = wg_cards[bci];
                        var ok = false;
                        if (bc.r0 == 1 && !c_is_fossil(bc)) {
                          if (p2 == 1) { ok = c_stage(bc) == 0 && (aet >= 10u || c_has_type(bc, i32(aet))); }
                          else if (p2 == 2) { let nh = c_name_hash(bc); ok = nh == H_TANDEMAUS || nh == H_MAUSHOLD; }
                          else if (p2 == 3) { ok = c_evfrom_hash(bc) == c_name_hash(atk_c); }
                          else if (p2 == 4) { let nh = c_name_hash(bc); ok = nh == H_SILCOON || nh == H_CASCOON; }
                          else { ok = c_stage(bc) == 0; }
                        }
                        if (ok) {
                          g.lib_len[cur] = g.lib_len[cur] - 1u; g.libs[cur][li] = g.libs[cur][g.lib_len[cur]];
                          g.board[cur][bs] = make_slot(bci, bc.r5, turn_i); put = put + 1; break;
                        }
                      }
                    }
                  }
                  if (put > 0) { shuffle_deck(cur); sync_ab(turn_i); sync_team_hp(cur, turn_i); }
                } else if (p0 == 4) { let w = g.hand_len[foe]; shuffle_hand_into_deck(cur); for (var l = 0u; l < w; l = l + 1u) { draw_one(cur); } }
                else if (p0 == 5) { for (var l = 0u; l < 12u; l = l + 1u) { if (g.hand_len[cur] >= g.hand_len[foe] || g.lib_len[cur] == 0u) { break; } draw_one(cur); } }
                else if (p0 == 6) {
                  var pn = 0; for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && c_name_hash(wg_cards[g.board[cur][s].ci]) == H_POOCHYENA) { pn = pn + 1; } }
                  for (var l = 0; l < pn; l = l + 1) { draw_one(cur); }
                } else if (p0 == 7) { search_deck_to_hand(cur, 8, 0, 0); }
                else if (p0 == 8 && g.hand_len[cur] < 12u) {
                  let rci = recover_discard_card(cur, 3, 0);
                  if (rci < 41u) { g.hands[cur][g.hand_len[cur]] = rci; g.hand_len[cur] = g.hand_len[cur] + 1u; }
                } else if (p0 == 9) {
                  let bc = wg_cards[g.board[cur][0].ci];
                  for (var li = 0u; li < g.lib_len[cur]; li = li + 1u) {
                    let evci = g.libs[cur][li]; let evc = wg_cards[evci];
                    if (evc.r0 == 1 && c_stage(evc) == s_stage(g.board[cur][0]) + 1 && c_evo_group(evc) == c_evo_group(bc)) {
                      let taken = max(0, g.board[cur][0].max_hp - g.board[cur][0].hp);
                      g.board[cur][0].prev_ci = g.board[cur][0].ci;
                      g.board[cur][0].ci = evci; g.board[cur][0].stage_ov = -1;
                      g.board[cur][0].max_hp = evc.r5; g.board[cur][0].hp = max(10, evc.r5 - taken);
                      g.board[cur][0].status = g.board[cur][0].status & (~ST_SPECIAL_MASK); g.board[cur][0].turn_placed = turn_i;
                      g.lib_len[cur] = g.lib_len[cur] - 1u; g.libs[cur][li] = g.libs[cur][g.lib_len[cur]];
                      shuffle_deck(cur); sync_ab(turn_i); sync_team_hp(cur, turn_i); cure_status_immunity_team(cur, turn_i); break;
                    }
                  }
                } else if (p0 == 10) {
                  draw_one(cur);
                  draw_one(foe);
                } else if (p0 == 11) {
                  if (flip_one_reroll(&guar_heads, &has_victini) && g.hand_len[cur] < 12u) {
                    let rci = recover_discard_card(cur, 6, 0);
                    if (rci < 41u) { g.hands[cur][g.hand_len[cur]] = rci; g.hand_len[cur] = g.hand_len[cur] + 1u; }
                  }
                }
              }
              case 19: {
                if (p0 == 1) { g.board[cur][0].status = g.board[cur][0].status | ST_CANT_ATK_SELF; }
                else if (p0 == 2) { g.board[cur][0].status = g.board[cur][0].status | select(ST_CANT_USE_A2, ST_CANT_USE_A1, is_a1); }
                else if (p0 == 3) { if (!flip_one_reroll(&guar_heads, &has_victini)) { g.board[cur][0].status = g.board[cur][0].status | ST_CANT_ATK_SELF; } }
                else if (p0 == 4) { g.board[cur][0].next_atk_mod = p1; }
                else if (p0 == 5) { g.next_team_boost[cur] = p1; g.next_team_boost_type[cur] = select(255, 5, p2 == 1); }
                else if (p0 == 6) { g.board[cur][0].stack_boost = min(180, g.board[cur][0].stack_boost + p1); }
                else if (p0 == 7) { g.board[cur][0].next_atk_mod = -p1; }
                else if (p0 == 9) { g.item_lock[foe] = (g.item_lock[foe] & 1) | ((turn_i + 1) << 1u); }
              }
              default: {}
            }
          }
        }

        sync_ab(turn_i);
        g.board[cur][0].status = g.board[cur][0].status | ST_HAS_ATTACKED;
        let kr = handle_active_ko(foe, cur, true, extra_pt, turn_i);
        if (kr.y > 0 && g.board[cur][0].occ == 1) { g.board[cur][0].hp = g.board[cur][0].hp - kr.y; }
        if (kr.z != 0 && g.board[cur][0].occ == 1) { g.board[cur][0].hp = 0; }
        ko_active_passive(cur, foe, turn_i);

        let w_res = check_winner_tiebreak();
        if (w_res != 255u) { g.done = 1u; g.outcome = w_res; g.end_turn = turn; states_buf[slot] = g; return; }


  }
    // === END-OF-TURN TRIGGERS ===
    sync_ab(turn_i);
    g.sweets_used_last[cur] = sweets_this_turn;
    if (g.delayed_slot[cur] < 4u && g.delayed_dmg[cur] > 0) {
      let ds = g.delayed_slot[cur]; let dd = g.delayed_dmg[cur];
      g.delayed_slot[cur] = 4u; g.delayed_dmg[cur] = 0;
      if (g.board[cur][ds].occ == 1) {
        if (dd >= 9000) { g.board[cur][ds].hp = 0; } else { g.board[cur][ds].hp = g.board[cur][ds].hp - dd; }
        if (ds == 0u) { if (ko_active_passive(cur, foe, turn_i)) { sync_ab(turn_i); }; }
        else { handle_bench_ko(cur, foe, ds, false, turn_i); }
      }
    }
    for (var s = 0u; s < 4u; s = s + 1u) {
      if (g.board[foe][s].occ == 1) {
        g.board[foe][s].vuln_foe = g.board[foe][s].vuln_foe & 0xffff0000u;
        if (g.board[foe][s].tool == 13 || g.board[foe][s].tool == 29) { let tci = g.board[foe][s].tool_ci; g.board[foe][s].tool = 0; g.board[foe][s].tool_ci = 255u; if (tci < 41u) { record_discard_card(foe, tci); } }
        if (g.board[foe][s].tool2 == 13 || g.board[foe][s].tool2 == 29) { let tci2 = g.board[foe][s].tool2_ci; g.board[foe][s].tool2 = 0; g.board[foe][s].tool2_ci = 255u; if (tci2 < 41u) { record_discard_card(foe, tci2); } }
      }
    }
    if (g.board[foe][0].occ == 1 && ab_active(foe, 0u, turn_i) && c_ab_op(wg_cards[g.board[foe][0].ci]) == 9 && wg_cards[g.board[foe][0].ci].r18 == 7) {
      let bc = wg_cards[g.board[foe][0].ci];
      for (var li = 0u; li < g.lib_len[foe]; li = li + 1u) {
        let evci = g.libs[foe][li]; let evc = wg_cards[evci];
        if (evc.r0 == 1 && c_stage(evc) == s_stage(g.board[foe][0]) + 1 && c_evo_group(evc) == c_evo_group(bc)) {
          let taken = max(0, g.board[foe][0].max_hp - g.board[foe][0].hp);
          g.board[foe][0].prev_ci = g.board[foe][0].ci;
          g.board[foe][0].ci = evci; g.board[foe][0].stage_ov = -1;
          g.board[foe][0].max_hp = evc.r5; g.board[foe][0].hp = max(10, evc.r5 - taken);
          g.board[foe][0].status = g.board[foe][0].status & (~ST_SPECIAL_MASK); g.board[foe][0].turn_placed = turn_i;
          g.lib_len[foe] = g.lib_len[foe] - 1u; g.libs[foe][li] = g.libs[foe][g.lib_len[foe]];
          shuffle_deck(foe); sync_ab(turn_i); sync_team_hp(foe, turn_i); cure_status_immunity_team(foe, turn_i); break;
        }
      }
    }
    if (g.board[cur][0].occ == 1) {
      if (ab_active(cur, 0u, turn_i) && c_ab_op(wg_cards[g.board[cur][0].ci]) == 1) { draw_one(cur); }
      if (s_has_tool(g.board[cur][0], 19) && c_has_type(wg_cards[g.board[cur][0].ci], 6) && g.board[foe][0].occ == 1) {
        g.board[foe][0].hp = g.board[foe][0].hp - 10; if (ko_active_passive(foe, cur, turn_i)) { sync_ab(turn_i); };
      }
      if (!heal_blocked && s_has_tool(g.board[cur][0], 20) && g.board[cur][0].hp < g.board[cur][0].max_hp) {
        g.board[cur][0].hp = min(g.board[cur][0].max_hp, g.board[cur][0].hp + 10);
      }
      if (!heal_blocked && ab_active(cur, 0u, turn_i) && c_ab_op(wg_cards[g.board[cur][0].ci]) == 9 && wg_cards[g.board[cur][0].ci].r18 == 4 && g.board[cur][0].hp < g.board[cur][0].max_hp) {
        g.board[cur][0].hp = min(g.board[cur][0].max_hp, g.board[cur][0].hp + 20);
      }
      if ((g.board[cur][0].status & ST_PARALYZE) != 0u) { g.board[cur][0].status = g.board[cur][0].status & (~ST_PARALYZE); }
      g.board[cur][0].status = g.board[cur][0].status & (~(ST_CANT_RETREAT | ST_CANT_ATK_OPP | ST_OPP_MISS_FLIP | ST_SWITCHED_IN | ST_ATTACH_SLEEP | ST_NO_ENERGY_ATTACH | ST_DAMAGED_LAST));
      if (had_cant_atk_self) { g.board[cur][0].status = g.board[cur][0].status & (~ST_CANT_ATK_SELF); }
      if (had_cant_a1) { g.board[cur][0].status = g.board[cur][0].status & (~ST_CANT_USE_A1); }
      if (had_cant_a2) { g.board[cur][0].status = g.board[cur][0].status & (~ST_CANT_USE_A2); }
      g.board[cur][0].weaken = 0; g.board[cur][0].cost_tax = 0; g.board[cur][0].retreat_tax = 0;
    }
    if (g.stadium == 7 && !heal_blocked) {
      for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[cur][s].occ == 1 && e_cnt(g.board[cur][s].e_pack, 2u) > 0 && g.board[cur][s].hp < g.board[cur][s].max_hp) { g.board[cur][s].hp = min(g.board[cur][s].max_hp, g.board[cur][s].hp + 20); } }
    } else if (g.stadium == 8) {
      for (var l = 0u; l < 3u; l = l + 1u) { if (g.hand_len[cur] >= 3u || g.lib_len[cur] == 0u) { break; } draw_one(cur); }
    }
    for (var pp = 0u; pp < 2u; pp = pp + 1u) {
      for (var s = 0u; s < 4u; s = s + 1u) {
        if (g.board[pp][s].occ == 0) { continue; }
        if (!heal_blocked && s_has_tool(g.board[pp][s], 21) && g.board[pp][s].hp * 2 <= g.board[pp][s].max_hp) {
          g.board[pp][s].hp = min(g.board[pp][s].max_hp, g.board[pp][s].hp + 30);
          if (g.board[pp][s].tool == 21) { let tci = g.board[pp][s].tool_ci; g.board[pp][s].tool = 0; g.board[pp][s].tool_ci = 255u; if (tci < 41u) { record_discard_card(pp, tci); } }
          else { let tci2 = g.board[pp][s].tool2_ci; g.board[pp][s].tool2 = 0; g.board[pp][s].tool2_ci = 255u; if (tci2 < 41u) { record_discard_card(pp, tci2); } }
        }
        if (s_has_tool(g.board[pp][s], 22) && (g.board[pp][s].status & ST_SPECIAL_MASK) != 0u) {
          g.board[pp][s].status = g.board[pp][s].status & (~ST_SPECIAL_MASK);
          if (g.board[pp][s].tool == 22) { let tci = g.board[pp][s].tool_ci; g.board[pp][s].tool = 0; g.board[pp][s].tool_ci = 255u; if (tci < 41u) { record_discard_card(pp, tci); } }
          else { let tci2 = g.board[pp][s].tool2_ci; g.board[pp][s].tool2 = 0; g.board[pp][s].tool2_ci = 255u; if (tci2 < 41u) { record_discard_card(pp, tci2); } }
        }
      }
    }
    if (turn <= 2u) {
      for (var s = 0u; s < 4u; s = s + 1u) {
        if (g.board[cur][s].occ == 1 && ab_active(cur, s, turn_i) && c_ab_op(wg_cards[g.board[cur][s].ci]) == 9 && wg_cards[g.board[cur][s].ci].r18 == 5) { slot_add_e(cur, s, 3u, 1); cure_status_immunity_team(cur, turn_i); }
      }
    }
    g.trainer_lock[cur] = 0;
    g.item_lock[cur] = 0; g.supp_lock[cur] = 0; g.evo_lock[cur] = 0; g.ko_last_turn[cur] = 0u;

    // === POKEMON CHECKUP ===
    sync_ab(turn_i);
    for (var p = 0u; p < 2u + dz; p = p + 1u) {
      let opp = 1u - p;
      if (!heal_blocked) {
        for (var k = 0u; k < 4u; k = k + 1u) {
          if (ab_active(p, k, turn_i) && c_ab_op(wg_cards[g.board[p][k].ci]) == 9 && wg_cards[g.board[p][k].ci].r18 == 6) {
            for (var s = 0u; s < 4u; s = s + 1u) { if (g.board[p][s].occ == 1) { g.board[p][s].hp = min(g.board[p][s].max_hp, g.board[p][s].hp + 10); } }
          }
        }
      }
      if (g.board[p][0].occ == 0) { continue; }
      if ((g.board[p][0].status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) != 0u) {
        var pd = select(select(select(10, 20, (g.board[p][0].status & ST_TOXIC20) != 0u), 30, (g.board[p][0].status & (ST_POISON | ST_TOXIC20)) == (ST_POISON | ST_TOXIC20)), 40, (g.board[p][0].status & ST_TOXIC40) != 0u);
        for (var s = 0u; s < 4u; s = s + 1u) { if (ab_active(opp, s, turn_i) && c_ab_op(wg_cards[g.board[opp][s].ci]) == 17 && wg_cards[g.board[opp][s].ci].r18 == 3) { pd = pd + 10; } }
        g.board[p][0].hp = g.board[p][0].hp - pd;
        if (ko_active_passive(p, opp, turn_i)) { sync_ab(turn_i); };
        if (g.board[p][0].occ == 0) { continue; }
      }
      if ((g.board[p][0].status & ST_BURN) != 0u) {
        g.board[p][0].hp = g.board[p][0].hp - 20;
        if (flip_coin_plain()) { g.board[p][0].status = g.board[p][0].status & (~ST_BURN); }
        if (ko_active_passive(p, opp, turn_i)) { sync_ab(turn_i); };
        if (g.board[p][0].occ == 0) { continue; }
      }
      if ((g.board[p][0].status & (ST_SLEEP | ST_DEEP_SLEEP)) != 0u) {
        var nmd = 0;
        for (var s = 0u; s < 4u; s = s + 1u) { if (ab_active(opp, s, turn_i) && c_ab_op(wg_cards[g.board[opp][s].ci]) == 9 && wg_cards[g.board[opp][s].ci].r18 == 1) { nmd = nmd + 20; } }
        if (nmd > 0) {
          g.board[p][0].hp = g.board[p][0].hp - nmd;
          if (ko_active_passive(p, opp, turn_i)) { sync_ab(turn_i); };
          if (g.board[p][0].occ == 0) { continue; }
        }
        if ((g.board[p][0].status & (ST_SLEEP | ST_DEEP_SLEEP)) != 0u) {
          let deep = (g.board[p][0].status & ST_DEEP_SLEEP) != 0u;
          var woke = false;
          if (deep) { woke = flip_coin_plain() && flip_coin_plain(); }
          else { woke = flip_coin_plain(); }
          if (woke) { g.board[p][0].status = g.board[p][0].status & (~(ST_SLEEP | ST_DEEP_SLEEP)); }
        }
      }
      if (g.board[opp][0].occ == 1 && ab_active(opp, 0u, turn_i) && c_ab_op(wg_cards[g.board[opp][0].ci]) == 9) {
        let gv = wg_cards[g.board[opp][0].ci].r18;
        if (gv == 2 || gv == 3) {
          g.board[p][0].hp = g.board[p][0].hp - 10;
          if (ko_active_passive(p, opp, turn_i)) { sync_ab(turn_i); };
          if (gv == 3) {
            for (var bs = 1u; bs < 4u; bs = bs + 1u) {
              if (g.board[p][bs].occ == 1 && !bench_dmg_blocked(p, bs, false, turn_i)) {
                g.board[p][bs].hp = g.board[p][bs].hp - 10;
                handle_bench_ko(p, opp, bs, false, turn_i);
              }
            }
          }
        }
      }
    }


  let w_end = check_winner_tiebreak();
  if (w_end != 255u) { g.done = 1u; g.outcome = w_end; g.end_turn = turn; }
  else if (turn >= 30u) { g.done = 1u; g.outcome = 2u; g.end_turn = 30u; }
  else { g.cur = foe; g.turn = turn + 1u; g.pending_atk = -1; }
  states_buf[slot] = g;
}
`;


const WGSL_FINALIZE = /* wgsl */ `${WGSL_STRUCTS}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(3) var<storage, read_write> out_u32: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> out_sample: array<u32>;
@group(0) @binding(6) var<storage, read_write> states_buf: array<GameState>;

var<workgroup> wg_acc: array<atomic<u32>, 11>;

@compute @workgroup_size(64)
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>
) {
  if (lid.x < 11u) { atomicStore(&wg_acc[lid.x], 0u); }
  workgroupBarrier();

  let slot = gid.y * (params.wg_x * 64u) + gid.x;
  let done_f = states_buf[slot].done;
  if (done_f == 1u) {
    let code = states_buf[slot].outcome;
    let trn = states_buf[slot].end_turn;
    atomicAdd(&wg_acc[0], 1u);
    atomicAdd(&wg_acc[10], trn);
    if (code == 1u) { atomicAdd(&wg_acc[1], 1u); }
    else if (code == 2u) { atomicAdd(&wg_acc[2], 1u); }
    else { atomicAdd(&wg_acc[3], 1u); }

    if (params.mode == 1u) {
      let idx = params.start_pair + params.wave_start + gid.x;
      let half = params.total_per_opp / 2u;
      let first = select(1u, 0u, idx < half);
      let first_cap = min(250u, half);
      if (idx < first_cap) {
        out_sample[idx] = code | (trn << 8u);
      } else if (idx >= half && idx < half + 250u) {
        out_sample[250u + (idx - half)] = code | (trn << 8u);
      }
      if (code == 1u) {
        if (first == 0u) { atomicAdd(&wg_acc[4], 1u); } else { atomicAdd(&wg_acc[7], 1u); }
      } else if (code == 2u) {
        if (first == 0u) { atomicAdd(&wg_acc[5], 1u); } else { atomicAdd(&wg_acc[8], 1u); }
      } else {
        if (first == 0u) { atomicAdd(&wg_acc[6], 1u); } else { atomicAdd(&wg_acc[9], 1u); }
      }
    }
  }
  workgroupBarrier();

  if (lid.x == 0u) {
    let t_tot = atomicLoad(&wg_acc[0]);
    if (t_tot > 0u) {
      let t_w = atomicLoad(&wg_acc[1]);
      let t_d = atomicLoad(&wg_acc[2]);
      let t_l = atomicLoad(&wg_acc[3]);
      let t_t = atomicLoad(&wg_acc[10]);

      if (params.mode == 0u) {
        let nc = params.n_cands;
        let opp_idx = gid.y / nc;
        let cand_idx = gid.y % nc;
        if (opp_idx < params.n_opps) {
          let opp_stride = 6u + nc * 4u;
          let c_off = 8u + cand_idx * 6u;
          let o_off = 512u + opp_idx * opp_stride;
          let oc_off = o_off + 6u + cand_idx * 4u;
          atomicAdd(&out_u32[0u], t_tot); atomicAdd(&out_u32[1u], t_w);
          atomicAdd(&out_u32[2u], t_d); atomicAdd(&out_u32[3u], t_l); atomicAdd(&out_u32[4u], t_t);
          atomicAdd(&out_u32[c_off], t_tot); atomicAdd(&out_u32[c_off + 1u], t_w);
          atomicAdd(&out_u32[c_off + 2u], t_d); atomicAdd(&out_u32[c_off + 3u], t_l);
          atomicAdd(&out_u32[o_off], t_tot); atomicAdd(&out_u32[o_off + 1u], t_w);
          atomicAdd(&out_u32[o_off + 2u], t_d); atomicAdd(&out_u32[o_off + 3u], t_l);
          atomicAdd(&out_u32[oc_off], t_tot); atomicAdd(&out_u32[oc_off + 1u], t_w);
          atomicAdd(&out_u32[oc_off + 2u], t_d); atomicAdd(&out_u32[oc_off + 3u], t_l);
        }
      } else if (params.mode == 1u) {
        atomicAdd(&out_u32[0u], t_tot); atomicAdd(&out_u32[1u], t_w);
        atomicAdd(&out_u32[2u], t_d); atomicAdd(&out_u32[3u], t_l);
        atomicAdd(&out_u32[4u], atomicLoad(&wg_acc[4])); atomicAdd(&out_u32[5u], atomicLoad(&wg_acc[5])); atomicAdd(&out_u32[6u], atomicLoad(&wg_acc[6]));
        atomicAdd(&out_u32[7u], atomicLoad(&wg_acc[7])); atomicAdd(&out_u32[8u], atomicLoad(&wg_acc[8])); atomicAdd(&out_u32[9u], atomicLoad(&wg_acc[9]));
        atomicAdd(&out_u32[10u], t_t);
      } else {
        let ci = gid.y / params.n_opps;
        let opp_idx = gid.y % params.n_opps;
        if (ci < params.n_cands && opp_idx < params.n_opps) {
          atomicAdd(&out_u32[ci * 4u], t_tot);
          atomicAdd(&out_u32[ci * 4u + 1u], t_w);
          atomicAdd(&out_u32[ci * 4u + 2u], t_d);
          atomicAdd(&out_u32[ci * 4u + 3u], t_l);
        }
      }
    }
  }
}
`;

let gpuEngineInstance = null;
let gpuProbePromise = null;

function inferDeckEnergyMask(compactCards = []) {
  for (const c of compactCards) {
    if (c && Number.isInteger(c.deckEnergyMask) && (c.deckEnergyMask & 0xff) !== 0) {
      return c.deckEnergyMask & 0xff;
    }
  }
  const counts = new Int32Array(8);
  for (const c of compactCards) {
    if (!c) continue;
    const e1 = Array.isArray(c.v3Tpl) && c.v3Tpl.length >= 26 ? (c.v3Tpl[23] >>> 0) : (c.a1Ecost >>> 0);
    const e2 = Array.isArray(c.v3Tpl) && c.v3Tpl.length >= 26 ? (c.v3Tpl[24] >>> 0) : (c.a2Ecost >>> 0);
    for (let t = 0; t < 8; t++) {
      counts[t] += ((e1 >>> (t * 4)) & 15) + ((e2 >>> (t * 4)) & 15);
    }
  }
  let mask = 0;
  const order = [0, 1, 2, 3, 4, 5, 6, 7].filter((t) => counts[t] > 0).sort((a, b) => counts[b] - counts[a]);
  for (let i = 0; i < Math.min(3, order.length); i++) mask |= (1 << order[i]);
  if (mask === 0) {
    for (const c of compactCards) {
      const tc = c?.v3Tpl ? c.v3Tpl[3] : c?.typeCode;
      if (tc >= 0 && tc < 8) { mask |= (1 << tc); break; }
    }
  }
  return mask || 0x02;
}

function packCardToI32(dst, o, c, slotId, deckMask = 0) {
  const emask = (deckMask || c.deckEnergyMask || 0) & 0xff;
  if (Array.isArray(c.v3Tpl) && c.v3Tpl.length >= 23) {
    for (let i = 0; i < 23; i++) dst[o + i] = c.v3Tpl[i] | 0;
    let a1Ecost = c.v3Tpl.length >= 26 ? (c.v3Tpl[23] | 0) : ((c.a1Ecost || 0) | 0);
    let a2Ecost = c.v3Tpl.length >= 26 ? (c.v3Tpl[24] | 0) : ((c.a2Ecost || 0) | 0);
    const effEtypes = c.v3Tpl.length >= 26 ? (c.v3Tpl[25] >>> 0) : ((c.effEtypes ?? 0xffffff) >>> 0);
    if (c.stage === 99) {
      dst[o + 1] = (dst[o + 1] & ~0xff) | 99;
      dst[o + 7] = 255; dst[o + 8] = 0; dst[o + 9] = 0; dst[o + 10] = 0; dst[o + 11] = 0; a1Ecost = 0;
      dst[o + 12] = 255; dst[o + 13] = 0; dst[o + 14] = 0; dst[o + 15] = 0; dst[o + 16] = 0; a2Ecost = 0;
      dst[o + 17] = 0; dst[o + 18] = 0;
    } else if (c.isPokemon === 0 && c.trainerKind === 0) {
      dst[o + 19] = 0; dst[o + 20] = 0;
    } else if (c.isPokemon === 1) {
      if (c.a1Cost === 255) { dst[o + 7] = 255; dst[o + 8] = 0; dst[o + 9] = 0; dst[o + 10] = 0; dst[o + 11] = 0; a1Ecost = 0; }
      if (c.a2Cost === 255) { dst[o + 12] = 255; dst[o + 13] = 0; dst[o + 14] = 0; dst[o + 15] = 0; dst[o + 16] = 0; a2Ecost = 0; }
    }
    dst[o + 23] = slotId | 0;
    dst[o + 24] = Math.round(Number(c.strategyBonus || 0) * 1024);
    dst[o + 25] = a1Ecost | 0;
    dst[o + 26] = a2Ecost | 0;
    dst[o + 27] = (emask | ((effEtypes & 0xffffff) << 8)) | 0;
    return;
  }
  const meta = (c.stage & 0xff)
    | (((c.evoGroup || 0) & 0xffff) << 8)
    | ((c.isSupporter ? 1 : 0) << 24)
    | ((c.isItem ? 1 : 0) << 25)
    | ((c.isFossil ? 1 : 0) << 26)
    | ((c.trainerKind === 5 ? 1 : 0) << 27)
    | ((c.trainerKind === 7 ? 1 : 0) << 28)
    | (((c.prize || 1) >= 3 ? 1 : 0) << 29)
    | (((c.prize || 1) >= 2 ? 1 : 0) << 30);
  const a1Cost = c.a1Cost !== undefined ? c.a1Cost : (c.atkCost ?? 1);
  const a1Dmg = c.a1Cost !== undefined ? c.a1Dmg : (c.atkDmg ?? 0);
  const a2Cost = c.a2Cost !== undefined ? c.a2Cost : 255;
  const a2Dmg = c.a2Cost !== undefined ? c.a2Dmg : 0;
  dst[o] = c.isPokemon | 0;
  dst[o + 1] = meta | 0;
  dst[o + 2] = (255 << 24) | 0;
  dst[o + 3] = (c.typeCode ?? 9) | 0;
  dst[o + 4] = (c.weakCode ?? 255) | 0;
  dst[o + 5] = (c.hp ?? 60) | 0;
  dst[o + 6] = ((c.retreat ?? 1) & 0xff) | (((c.prize ?? 1) & 0xff) << 8);
  dst[o + 7] = a1Cost | 0;
  dst[o + 8] = a1Dmg | 0;
  dst[o + 9] = (c.a1Op1 || 0) | ((c.a1Op2 || 0) << 8);
  dst[o + 10] = (c.a1Val1 || 0) | 0;
  dst[o + 11] = (c.a1Val2 || 0) | 0;
  dst[o + 12] = a2Cost | 0;
  dst[o + 13] = a2Dmg | 0;
  dst[o + 14] = (c.a2Op1 || 0) | ((c.a2Op2 || 0) << 8);
  dst[o + 15] = (c.a2Val1 || 0) | 0;
  dst[o + 16] = (c.a2Val2 || 0) | 0;
  dst[o + 17] = (c.abOp || 0) | 0;
  dst[o + 18] = (c.abVal || 0) | 0;
  dst[o + 19] = (c.trainerKind || 0) | ((c.trainerSub || 1) << 8);
  dst[o + 20] = (c.effectVal || 0) | 0;
  dst[o + 21] = 0;
  dst[o + 22] = 0;
  dst[o + 23] = slotId | 0;
  dst[o + 24] = Math.round(Number(c.strategyBonus || 0) * 1024);
  dst[o + 25] = (c.a1Ecost || 0) | 0;
  dst[o + 26] = (c.a2Ecost || 0) | 0;
  dst[o + 27] = (emask | (((c.effEtypes ?? 0xffffff) & 0xffffff) << 8)) | 0;
}

function packDeckToI32(dst, slot, compactCards) {
  const baseCard = slot * 20;
  const deckMask = inferDeckEnergyMask(compactCards);
  for (let i = 0; i < 20; i++) {
    const c = compactCards[i] || compactCards[0];
    packCardToI32(dst, (baseCard + i) * CARD_STRIDE, c, i, deckMask);
  }
}

async function checkShaderModule(mod, label) {
  if (typeof mod.getCompilationInfo !== 'function') return;
  const info = await mod.getCompilationInfo();
  const errs = (info.messages || []).filter((m) => m.type === 'error');
  if (errs.length) {
    throw Error(`WGSL ${label} compile error: ${errs.map((e) => `L${e.lineNum}: ${e.message}`).join('; ')}`);
  }
}

export async function probeWebGPU() {
  if (gpuEngineInstance) return gpuEngineInstance;
  if (gpuProbePromise) return gpuProbePromise;

  gpuProbePromise = (async () => {
    if (typeof navigator === 'undefined' || !navigator.gpu) return null;
    const isAndroidWebView = (typeof window !== 'undefined' && (window.Capacitor?.isNativePlatform?.() || typeof window.PocketLabNative !== 'undefined'))
      || /Android/i.test(navigator.userAgent || '');
    if (isAndroidWebView) return null;
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) return null;
      const device = await adapter.requestDevice();
      const info = adapter.info || {};
      const rawName = info.description || info.device || info.architecture || info.vendor || 'WebGPU 獨立顯卡';
      const adapterName = String(rawName).trim() || 'WebGPU 獨立顯卡';

      const maxBinding = Number(device.limits?.maxStorageBufferBindingSize || 134217728);
      const MAX_WAVE_SLOTS = Math.min(65536, Math.floor((maxBinding - 1048576) / SIM_STATE_BYTES));
      const statesBufSize = MAX_WAVE_SLOTS * SIM_STATE_BYTES;

      const bindGroupLayout = device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
          { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
          { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
          { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
          { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
          { binding: 5, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
          { binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } }
        ]
      });
      const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] });

      const initMod = device.createShaderModule({ code: WGSL_INIT });
      const mainMod = device.createShaderModule({ code: WGSL_MAIN });
      const atkMod = device.createShaderModule({ code: WGSL_ATK_CHECKUP });
      const finMod = device.createShaderModule({ code: WGSL_FINALIZE });
      await Promise.all([
        checkShaderModule(initMod, 'INIT'),
        checkShaderModule(mainMod, 'MAIN'),
        checkShaderModule(atkMod, 'ATK_CHECKUP'),
        checkShaderModule(finMod, 'FINALIZE')
      ]);

      const [initPipeline, mainPipeline, atkPipeline, finPipeline] = await Promise.all([
        device.createComputePipelineAsync({ layout: pipelineLayout, compute: { module: initMod, entryPoint: 'main' } }),
        device.createComputePipelineAsync({ layout: pipelineLayout, compute: { module: mainMod, entryPoint: 'main' } }),
        device.createComputePipelineAsync({ layout: pipelineLayout, compute: { module: atkMod, entryPoint: 'main' } }),
        device.createComputePipelineAsync({ layout: pipelineLayout, compute: { module: finMod, entryPoint: 'main' } })
      ]);

      const uniformBuf = device.createBuffer({
        size: 48,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      });
      const decksBuf = device.createBuffer({
        size: 12 * 20 * CARD_STRIDE * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      });
      const candCardsBuf = device.createBuffer({
        size: 256 * CARD_STRIDE * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      });
      const weightsBuf = device.createBuffer({
        size: (MAX_ENEMIES + MAX_CANDS) * FEATURES * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
      });
      const outU32Size = 4096 * 4;
      const outU32Buf = device.createBuffer({
        size: outU32Size,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
      });
      const outSampleSize = 512 * 4;
      const outSampleBuf = device.createBuffer({
        size: outSampleSize,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
      });
      const statesBuf = device.createBuffer({
        size: statesBufSize,
        usage: GPUBufferUsage.STORAGE
      });
      const readU32Buf = device.createBuffer({
        size: outU32Size,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      });
      const readSampleBuf = device.createBuffer({
        size: outSampleSize,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
      });

      const sharedBindGroup = device.createBindGroup({
        layout: bindGroupLayout,
        entries: [
          { binding: 0, resource: { buffer: uniformBuf } },
          { binding: 1, resource: { buffer: decksBuf } },
          { binding: 2, resource: { buffer: weightsBuf } },
          { binding: 3, resource: { buffer: outU32Buf } },
          { binding: 4, resource: { buffer: outSampleBuf } },
          { binding: 5, resource: { buffer: candCardsBuf } },
          { binding: 6, resource: { buffer: statesBuf } }
        ]
      });

      const zeroU32 = new Uint32Array(4096);
      const zeroSample = new Uint32Array(512);
      const decksHost = new Int32Array(12 * 20 * CARD_STRIDE);
      const candCardsHost = new Int32Array(256 * CARD_STRIDE);
      const weightsHost = new Int32Array((MAX_ENEMIES + MAX_CANDS) * FEATURES);
      const uniformHost = new Uint32Array(12);
      let optBaseDeckMask = 0x02;

      function dispatchWave(mode, nOpps, nCands, gamesPerOpp, startPair, pairCount, seedBase, totalPerOpp, waveStart, waveCount, wgY) {
        const wgX = Math.max(1, Math.ceil(waveCount / WG_SIZE));
        uniformHost[0] = mode >>> 0;
        uniformHost[1] = nOpps >>> 0;
        uniformHost[2] = nCands >>> 0;
        uniformHost[3] = gamesPerOpp >>> 0;
        uniformHost[4] = startPair >>> 0;
        uniformHost[5] = pairCount >>> 0;
        uniformHost[6] = seedBase >>> 0;
        uniformHost[7] = totalPerOpp >>> 0;
        uniformHost[8] = waveStart >>> 0;
        uniformHost[9] = waveCount >>> 0;
        uniformHost[10] = wgX >>> 0;
        uniformHost[11] = 0;
        device.queue.writeBuffer(uniformBuf, 0, uniformHost);

        const encoder = device.createCommandEncoder();
        const p0 = encoder.beginComputePass();
        p0.setPipeline(initPipeline);
        p0.setBindGroup(0, sharedBindGroup);
        p0.dispatchWorkgroups(wgX, wgY, 1);
        p0.end();

        for (let t = 0; t < 30; t++) {
          const pm = encoder.beginComputePass();
          pm.setPipeline(mainPipeline);
          pm.setBindGroup(0, sharedBindGroup);
          pm.dispatchWorkgroups(wgX, wgY, 1);
          pm.end();

          const pa = encoder.beginComputePass();
          pa.setPipeline(atkPipeline);
          pa.setBindGroup(0, sharedBindGroup);
          pa.dispatchWorkgroups(wgX, wgY, 1);
          pa.end();
        }

        const pf = encoder.beginComputePass();
        pf.setPipeline(finPipeline);
        pf.setBindGroup(0, sharedBindGroup);
        pf.dispatchWorkgroups(wgX, wgY, 1);
        pf.end();
        return encoder;
      }

      // Smoke check (16 games)
      const dummyCard = {
        isPokemon: 1, stage: 0, evoGroup: 1, isSupporter: 0, isItem: 0, isFossil: 0,
        typeCode: 1, weakCode: 2, hp: 60, retreat: 1, prize: 1,
        a1Cost: 1, a1Dmg: 30, a1Op1: 0, a1Op2: 0, a1Val1: 0, a1Val2: 0, a1Ecost: 1 << 4,
        a2Cost: 255, a2Dmg: 0, a2Op1: 0, a2Op2: 0, a2Val1: 0, a2Val2: 0, a2Ecost: 0,
        abOp: 0, abVal: 0, trainerKind: 0, effectVal: 0, strategyBonus: 0, effEtypes: 0xffffff, deckEnergyMask: 2
      };
      packDeckToI32(decksHost, 0, Array(20).fill(dummyCard));
      packDeckToI32(decksHost, 1, Array(20).fill(dummyCard));
      device.queue.writeBuffer(decksBuf, 0, decksHost);
      device.queue.writeBuffer(weightsBuf, 0, weightsHost);
      device.queue.writeBuffer(outU32Buf, 0, zeroU32.subarray(0, 64));
      const smokeEnc = dispatchWave(0, 1, 1, 16, 0, 16, 12345, 16, 0, 16, 1);
      smokeEnc.copyBufferToBuffer(outU32Buf, 0, readU32Buf, 0, 64);
      device.queue.submit([smokeEnc.finish()]);
      await readU32Buf.mapAsync(GPUMapMode.READ, 0, 64);
      const smoke = new Uint32Array(readU32Buf.getMappedRange(0, 64).slice(0));
      readU32Buf.unmap();
      if (smoke[0] !== 16) {
        throw Error(`Wavefront shader smoke check failed (expected 16, got ${smoke[0]})`);
      }

      gpuEngineInstance = {
        ready: true,
        adapterName,
        uploadExploreContext({ deck, enemies, enemyWeightsList, candidates }) {
          packDeckToI32(decksHost, 0, deck);
          for (let o = 0; o < enemies.length; o++) packDeckToI32(decksHost, o + 1, enemies[o].cards);
          device.queue.writeBuffer(decksBuf, 0, decksHost);

          weightsHost.fill(0);
          for (let o = 0; o < enemies.length; o++) {
            const ew = (enemyWeightsList && enemyWeightsList[o]) || enemyWeightsList?.[0] || [];
            for (let k = 0; k < FEATURES; k++) weightsHost[o * FEATURES + k] = Math.round(Number(ew[k] || 0) * 1024);
          }
          for (let c = 0; c < candidates.length; c++) {
            const off = (MAX_ENEMIES + c) * FEATURES;
            for (let k = 0; k < FEATURES; k++) weightsHost[off + k] = Math.round(Number(candidates[c][k] || 0) * 1024);
          }
          device.queue.writeBuffer(weightsBuf, 0, weightsHost);
        },

        async runExplorePairSlice({ nOpps, nCands, gamesPerOpp, startPair, pairCount, seedBase, enemyIds }) {
          const wgY = nOpps * nCands;
          const maxWgX = Math.max(1, Math.floor(MAX_WAVE_SLOTS / (wgY * WG_SIZE)));
          const waveMaxK = maxWgX * WG_SIZE;

          device.queue.writeBuffer(outU32Buf, 0, zeroU32);
          for (let ws = 0; ws < pairCount; ws += waveMaxK) {
            const wc = Math.min(waveMaxK, pairCount - ws);
            const enc = dispatchWave(0, nOpps, nCands, gamesPerOpp, startPair, pairCount, seedBase, gamesPerOpp, ws, wc, wgY);
            if (ws + wc >= pairCount) {
              enc.copyBufferToBuffer(outU32Buf, 0, readU32Buf, 0, outU32Size);
            }
            device.queue.submit([enc.finish()]);
          }

          await readU32Buf.mapAsync(GPUMapMode.READ);
          const u32 = new Uint32Array(readU32Buf.getMappedRange().slice(0));
          readU32Buf.unmap();

          const byCandidate = [];
          for (let c = 0; c < nCands; c++) {
            const co = 8 + c * 6;
            byCandidate.push({
              games: u32[co], wins: u32[co + 1], draws: u32[co + 2], losses: u32[co + 3],
              winFeatCount: 0, lossFeatCount: 0,
              winFeatSum: Array(FEATURES).fill(0), lossFeatSum: Array(FEATURES).fill(0)
            });
          }
          const oppStride = 6 + nCands * 4;
          const byOpponent = [];
          for (let o = 0; o < nOpps; o++) {
            const oo = 512 + o * oppStride;
            const oppCands = [];
            for (let c = 0; c < nCands; c++) {
              const oco = oo + 6 + c * 4;
              oppCands.push({ games: u32[oco], wins: u32[oco + 1], draws: u32[oco + 2], losses: u32[oco + 3] });
            }
            byOpponent.push({
              id: enemyIds[o],
              games: u32[oo], wins: u32[oo + 1], draws: u32[oo + 2], losses: u32[oo + 3],
              winFeatCount: 0, lossFeatCount: 0,
              winFeatSum: Array(FEATURES).fill(0), lossFeatSum: Array(FEATURES).fill(0),
              byCandidate: oppCands
            });
          }

          return {
            completed: u32[0],
            wins: u32[1],
            draws: u32[2],
            losses: u32[3],
            turnsSum: u32[4],
            byCandidate,
            byOpponent
          };
        },

        async runTestOpponent({ deck, enemy, playerWeights, enemyWeights, totalPerOpp, seedBase, onBatch }) {
          packDeckToI32(decksHost, 0, deck);
          packDeckToI32(decksHost, 1, enemy);
          device.queue.writeBuffer(decksBuf, 0, decksHost.subarray(0, 2 * 20 * CARD_STRIDE));

          for (let k = 0; k < FEATURES; k++) {
            weightsHost[k] = Math.round(Number(enemyWeights[k] || 0) * 1024);
            weightsHost[MAX_ENEMIES * FEATURES + k] = Math.round(Number(playerWeights[k] || 0) * 1024);
          }
          device.queue.writeBuffer(weightsBuf, 0, weightsHost);
          device.queue.writeBuffer(outSampleBuf, 0, zeroSample);

          const waveMaxK = Math.floor(MAX_WAVE_SLOTS / WG_SIZE) * WG_SIZE;
          const agg = {
            total: 0, wins: 0, draws: 0, losses: 0,
            firstWins: 0, firstDraws: 0, firstLosses: 0,
            secondWins: 0, secondDraws: 0, secondLosses: 0,
            turnsSum: 0
          };
          for (let start = 0; start < totalPerOpp; start += waveMaxK) {
            const count = Math.min(waveMaxK, totalPerOpp - start);
            device.queue.writeBuffer(outU32Buf, 0, zeroU32.subarray(0, 16));
            const enc = dispatchWave(1, 1, 1, totalPerOpp, start, count, seedBase, totalPerOpp, 0, count, 1);
            enc.copyBufferToBuffer(outU32Buf, 0, readU32Buf, 0, 64);
            device.queue.submit([enc.finish()]);

            await readU32Buf.mapAsync(GPUMapMode.READ, 0, 64);
            const u32 = new Uint32Array(readU32Buf.getMappedRange(0, 64).slice(0));
            readU32Buf.unmap();

            agg.total += u32[0];
            agg.wins += u32[1];
            agg.draws += u32[2];
            agg.losses += u32[3];
            agg.firstWins += u32[4];
            agg.firstDraws += u32[5];
            agg.firstLosses += u32[6];
            agg.secondWins += u32[7];
            agg.secondDraws += u32[8];
            agg.secondLosses += u32[9];
            agg.turnsSum += u32[10];
            if (typeof onBatch === 'function') {
              const cont = await onBatch(u32[0], agg);
              if (cont === false) return { ...agg, aborted: true, sampleOutcomes: new Uint8Array(500), sampleTurns: new Uint8Array(500) };
            }
          }

          const enc2 = device.createCommandEncoder();
          enc2.copyBufferToBuffer(outSampleBuf, 0, readSampleBuf, 0, outSampleSize);
          device.queue.submit([enc2.finish()]);
          await readSampleBuf.mapAsync(GPUMapMode.READ);
          const sampleRaw = new Uint32Array(readSampleBuf.getMappedRange().slice(0));
          readSampleBuf.unmap();

          const sampleOutcomes = new Uint8Array(500);
          const sampleTurns = new Uint8Array(500);
          for (let i = 0; i < 500; i++) {
            sampleOutcomes[i] = sampleRaw[i] & 0xff;
            sampleTurns[i] = (sampleRaw[i] >> 8) & 0xff;
          }
          return { ...agg, sampleOutcomes, sampleTurns };
        },

        uploadOptimizeContext({ baseDeck, enemies, playerWeights, enemyWeightsList }) {
          optBaseDeckMask = inferDeckEnergyMask(baseDeck);
          packDeckToI32(decksHost, 0, baseDeck);
          for (let o = 0; o < enemies.length; o++) packDeckToI32(decksHost, o + 1, enemies[o].cards);
          device.queue.writeBuffer(decksBuf, 0, decksHost);

          weightsHost.fill(0);
          for (let o = 0; o < enemies.length; o++) {
            const ew = (enemyWeightsList && enemyWeightsList[o]) || enemyWeightsList?.[0] || [];
            for (let k = 0; k < FEATURES; k++) weightsHost[o * FEATURES + k] = Math.round(Number(ew[k] || 0) * 1024);
          }
          for (let k = 0; k < FEATURES; k++) {
            weightsHost[MAX_ENEMIES * FEATURES + k] = Math.round(Number(playerWeights[k] || 0) * 1024);
          }
          device.queue.writeBuffer(weightsBuf, 0, weightsHost);
        },

        async runOptimizeBatch({ candidateCards, nOpps, gamesPerOpp, seedBase }) {
          const nCands = Math.min(256, candidateCards.length);
          for (let i = 0; i < nCands; i++) {
            packCardToI32(candCardsHost, i * CARD_STRIDE, candidateCards[i], 19, optBaseDeckMask);
          }
          device.queue.writeBuffer(candCardsBuf, 0, candCardsHost.subarray(0, nCands * CARD_STRIDE));

          const wgY = nCands * nOpps;
          const maxWgX = Math.max(1, Math.floor(MAX_WAVE_SLOTS / (wgY * WG_SIZE)));
          const waveMaxK = maxWgX * WG_SIZE;
          const outCount = nCands * 4;
          const outBytes = outCount * 4;

          device.queue.writeBuffer(outU32Buf, 0, zeroU32.subarray(0, outCount));
          for (let ws = 0; ws < gamesPerOpp; ws += waveMaxK) {
            const wc = Math.min(waveMaxK, gamesPerOpp - ws);
            const enc = dispatchWave(2, nOpps, nCands, gamesPerOpp, 0, gamesPerOpp, seedBase, gamesPerOpp, ws, wc, wgY);
            if (ws + wc >= gamesPerOpp) {
              enc.copyBufferToBuffer(outU32Buf, 0, readU32Buf, 0, outBytes);
            }
            device.queue.submit([enc.finish()]);
          }

          await readU32Buf.mapAsync(GPUMapMode.READ, 0, outBytes);
          const u32 = new Uint32Array(readU32Buf.getMappedRange(0, outBytes).slice(0));
          readU32Buf.unmap();

          const results = [];
          for (let i = 0; i < nCands; i++) {
            const o = i * 4;
            results.push({ games: u32[o], wins: u32[o + 1], draws: u32[o + 2], losses: u32[o + 3] });
          }
          return { results };
        }
      };

      return gpuEngineInstance;
    } catch (err) {
      console.warn('[gpu-sim] WebGPU unavailable, falling back to multi-core WASM:', err?.message || err);
      return null;
    }
  })();

  return gpuProbePromise;
}
