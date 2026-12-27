//! Zero-allocation, fixed-point i32 WebAssembly Fast-Sim Engine for Pocket Lab (Exact-Mechanics v3).
//! Uses EXACT same Rng32 + Q10 (x1024) fixed-point i32 scoring and Exact-Mechanics v3 card bytecode
//! as WebGPU WGSL -> 100.000% bit-for-bit parity across GPU, CPU, and Replay!
//! Covers 100% of all 4,577 cards (588 attack effects with dual op1+op2+flags, 164 abilities,
//! 177 trainers / 28 tools / 14 stadiums / fossils) with zero dropped secondary effects.

#![allow(static_mut_refs)]

const FEATURES: usize = 22;
const CARD_STRIDE: usize = 28;
const MAX_DECKS: usize = 12; // 0 = player, 1..=10 = enemies
const MAX_ENEMIES: usize = 10;
const MAX_CANDS: usize = 40;
const STEP_STRIDE: usize = 24;
const MAX_REPLAY_STEPS: usize = 1024;
const MAX_OPT_CARDS: usize = 256;

// Special canonical English name hashes (matching compile_card_mechanics.mjs)
const H_ARCEUS: u16 = 1861;
const H_ARCEUS_EX: u16 = 7482;
const H_LATIAS: u16 = 49426;
const H_REGIROCK: u16 = 28242;
const H_REGICE: u16 = 49745;
const H_REGISTEEL: u16 = 4900;
const H_UXIE: u16 = 56213;
const H_AZELF: u16 = 51274;
const H_TANDEMAUS: u16 = 30786;
const H_MAUSHOLD: u16 = 61523;
const H_WISHIWASHI: u16 = 39722;
const H_WISHIWASHI_EX: u16 = 30145;
const H_POOCHYENA: u16 = 39334;
const H_SWEET_HONEY: u16 = 64227;
const H_RABOOT: u16 = 29145;
const H_UNOWN: u16 = 30635;
const H_PIKACHU_EX: u16 = 10636;
const H_VOLBEAT: u16 = 46637;
const H_MESPRIT: u16 = 3814;
const H_SILCOON: u16 = 38335;
const H_CASCOON: u16 = 25922;
const H_POLIWHIRL: u16 = 4322;

// Attack flags (16-bit)
const AF_IGNORE_WEAKNESS: u16 = 1 << 0;
const AF_IGNORE_EFFECTS: u16 = 1 << 1;
const AF_NEED_SWITCHED_IN: u16 = 1 << 2;
const AF_DISCARD_HAND_1: u16 = 1 << 3;
const AF_DISCARD_HAND_2: u16 = 1 << 4;
const AF_REQUIRE_HP_OVER_60: u16 = 1 << 5;
const AF_REQUIRE_LAKE_TRIO: u16 = 1 << 6;
const AF_COST_1_IF_DAMAGED: u16 = 1 << 7;
const AF_COST_1_IF_DECK_EMPTY: u16 = 1 << 8;
const AF_FLIP_2_BOTH_TAILS_FAIL: u16 = 1 << 9;
const AF_FLIP_3_ALL_TAILS_FAIL: u16 = 1 << 10;
const AF_FIRST_ATTACK_ONLY_EFF: u16 = 1 << 11;
const AF_ONLY_IF_KO_RECOIL: u16 = 1 << 12;
const AF_ONLY_IF_STADIUM_EFF: u16 = 1 << 13;
const AF_ONLY_IF_KO_LAST_TURN_EFF: u16 = 1 << 14;
const AF_ONLY_IF_EVOLVED_THIS_TURN_EFF: u16 = 1 << 15;

// Slot status flags (32-bit, low 8 bits MUST match SM_* in compile_card_mechanics.mjs!)
const ST_POISON: u32 = 1 << 0;      // 1
const ST_TOXIC20: u32 = 1 << 1;     // 2
const ST_BURN: u32 = 1 << 2;        // 4
const ST_SLEEP: u32 = 1 << 3;       // 8
const ST_PARALYZE: u32 = 1 << 4;    // 16
const ST_CONFUSE: u32 = 1 << 5;     // 32
const ST_TOXIC40: u32 = 1 << 6;     // 64
const ST_DEEP_SLEEP: u32 = 1 << 7;  // 128
const ST_SPECIAL_MASK: u32 = 0xFF;
const ST_CANT_RETREAT: u32 = 1 << 8;
const ST_CANT_ATK_SELF: u32 = 1 << 9;
const ST_CANT_ATK_OPP: u32 = 1 << 10;
const ST_CANT_USE_A1: u32 = 1 << 11;
const ST_CANT_USE_A2: u32 = 1 << 12;
const ST_OPP_MISS_FLIP: u32 = 1 << 13;
const ST_PERM_MISS_FLIP: u32 = 1 << 14;
const ST_INVULN: u32 = 1 << 15;
const ST_DISGUISE_USED: u32 = 1 << 16;
const ST_HAS_ATTACKED: u32 = 1 << 17;
const ST_SWITCHED_IN: u32 = 1 << 18;
const ST_NO_WEAKNESS: u32 = 1 << 19;
const ST_NO_ABILITY: u32 = 1 << 20;
const ST_ATTACH_SLEEP: u32 = 1 << 21;
const ST_NO_ENERGY_ATTACH: u32 = 1 << 22;
const ST_IMMUNE_BASIC: u32 = 1 << 23;
const ST_IMMUNE_LE40: u32 = 1 << 24;
const ST_SURVIVE_10: u32 = 1 << 25;
const ST_RETREAT_TRAP: u32 = 1 << 26;
const ST_DAMAGED_LAST: u32 = 1 << 27;

const ST_LEAVE_ACTIVE_CLEAR: u32 = ST_SPECIAL_MASK
    | ST_CANT_RETREAT
    | ST_CANT_ATK_SELF
    | ST_CANT_ATK_OPP
    | ST_CANT_USE_A1
    | ST_CANT_USE_A2
    | ST_OPP_MISS_FLIP
    | ST_PERM_MISS_FLIP
    | ST_NO_WEAKNESS
    | ST_NO_ABILITY
    | ST_ATTACH_SLEEP
    | ST_NO_ENERGY_ATTACH
    | ST_IMMUNE_BASIC
    | ST_IMMUNE_LE40
    | ST_RETREAT_TRAP;

static mut DECKS_BUF: [i32; MAX_DECKS * 20 * CARD_STRIDE] = [0; MAX_DECKS * 20 * CARD_STRIDE];
static mut BONUS_BUF: [i32; MAX_DECKS * 20] = [0; MAX_DECKS * 20];
static mut CAND_CARDS_BUF: [i32; MAX_OPT_CARDS * CARD_STRIDE] = [0; MAX_OPT_CARDS * CARD_STRIDE];
static mut CAND_BONUS_BUF: [i32; MAX_OPT_CARDS] = [0; MAX_OPT_CARDS];
static mut WEIGHTS_BUF: [i32; (MAX_ENEMIES + MAX_CANDS) * FEATURES] = [0; (MAX_ENEMIES + MAX_CANDS) * FEATURES];
static mut OUT_U32: [u32; 16384] = [0; 16384];
static mut OUT_F64: [f64; 4096] = [0.0; 4096];
static mut OUT_U8: [u8; 131072] = [0; 131072];
static mut REPLAY_BUF: [i32; MAX_REPLAY_STEPS * STEP_STRIDE] = [0; MAX_REPLAY_STEPS * STEP_STRIDE];
static mut REPLAY_LEN: u32 = 0;

#[no_mangle] pub extern "C" fn get_decks_ptr() -> *mut i32 { unsafe { DECKS_BUF.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn get_bonus_ptr() -> *mut i32 { unsafe { BONUS_BUF.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn get_cand_cards_ptr() -> *mut i32 { unsafe { CAND_CARDS_BUF.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn get_cand_bonus_ptr() -> *mut i32 { unsafe { CAND_BONUS_BUF.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn get_weights_ptr() -> *mut i32 { unsafe { WEIGHTS_BUF.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn get_out_u32_ptr() -> *mut u32 { unsafe { OUT_U32.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn get_out_f64_ptr() -> *mut f64 { unsafe { OUT_F64.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn get_out_u8_ptr() -> *mut u8 { unsafe { OUT_U8.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn get_replay_ptr() -> *mut i32 { unsafe { REPLAY_BUF.as_mut_ptr() } }
#[no_mangle] pub extern "C" fn get_replay_len() -> u32 { unsafe { REPLAY_LEN } }

#[derive(Clone, Copy, Default)]
struct CompactCard {
    slot_id: i16,
    is_pokemon: u8,
    stage: u8,
    evo_group: u16,
    meta_hi: u8,     // bit0=sup,1=item,2=fossil,3=tool,4=stad,5=mega,6=ex,7=ub
    tag_bits: u8,    // bit0=anc,1=fut,2=tr,3=sweets,4=puppy,5=psychic,6=draco,7=eevee_evo
    name_hash: u16,
    type_code: u8,
    type2_code: u8,
    weak_code: u8,
    hp: i16,
    retreat: u8,
    prize: u8,
    evolves_from_hash: u16,

    a1_cost: u8,
    a1_flags: u16,
    a1_dmg: i16,
    a1_op1: u8,
    a1_op2: u8,
    a1_aux: u16,
    a1_val1: i32,
    a1_val2: i32,
    a1_ecost: u32,
    a1_eff_etype: u8,

    a2_cost: u8,
    a2_flags: u16,
    a2_dmg: i16,
    a2_op1: u8,
    a2_op2: u8,
    a2_aux: u16,
    a2_val1: i32,
    a2_val2: i32,
    a2_ecost: u32,
    a2_eff_etype: u8,

    ab_op: u8,
    ab_cond: u8,
    ab_aux: u16,
    ab_val: i32,
    ab_trn_etype: u8,
    deck_emask: u8,

    trn_kind: u8,
    trn_sub: u8,
    trn_cond: u16,
    trn_val: i32,
    trn_h1: i32,
    trn_h2: i32,

    power_q: i32,
    bonus_q: i32,
}

impl CompactCard {
    #[inline(always)] fn is_supporter(&self) -> bool { (self.meta_hi & 1) != 0 }
    #[inline(always)] fn is_item(&self) -> bool { (self.meta_hi & 2) != 0 }
    #[inline(always)] fn is_fossil(&self) -> bool { (self.meta_hi & 4) != 0 }
    #[inline(always)] fn is_tool(&self) -> bool { (self.meta_hi & 8) != 0 }
    #[inline(always)] fn is_stadium(&self) -> bool { (self.meta_hi & 16) != 0 }
    #[inline(always)] fn is_mega(&self) -> bool { (self.meta_hi & 32) != 0 }
    #[inline(always)] fn is_ex(&self) -> bool { (self.meta_hi & 64) != 0 || self.prize >= 2 }
    #[inline(always)] fn is_ub(&self) -> bool { (self.meta_hi & 128) != 0 }
    #[inline(always)] fn is_ancient(&self) -> bool { (self.tag_bits & 1) != 0 }
    #[inline(always)] fn is_future(&self) -> bool { (self.tag_bits & 2) != 0 }
    #[inline(always)] fn is_team_rocket(&self) -> bool { (self.tag_bits & 4) != 0 }
    #[inline(always)] fn has_sweets(&self) -> bool { (self.tag_bits & 8) != 0 }
    #[inline(always)] fn has_puppy(&self) -> bool { (self.tag_bits & 16) != 0 }
    #[inline(always)] fn has_psychic(&self) -> bool { (self.tag_bits & 32) != 0 }
    #[inline(always)] fn has_draco(&self) -> bool { (self.tag_bits & 64) != 0 }
    #[inline(always)] fn is_eevee_evo(&self) -> bool { (self.tag_bits & 128) != 0 }
    #[inline(always)] fn has_type(&self, tc: u8) -> bool { self.type_code == tc || self.type2_code == tc }
    #[inline(always)] fn matches_trn_hashes(&self, h1: i32, h2: i32) -> bool {
        let nh = self.name_hash;
        if nh == 0 { return false; }
        let a = (h1 & 0xffff) as u16;
        let b = ((h1 >> 16) & 0xffff) as u16;
        let c = (h2 & 0xffff) as u16;
        let d = ((h2 >> 16) & 0xffff) as u16;
        (a != 0 && nh == a) || (b != 0 && nh == b) || (c != 0 && nh == c) || (d != 0 && nh == d)
    }
}

#[derive(Clone, Copy, Default)]
struct Slot {
    occ: bool,
    card: CompactCard,
    has_prev: bool,
    prev_card: CompactCard,
    hp: i16,
    max_hp: i16,
    energy: u8,
    e_pack: u32, // 8x4-bit nibbles for colored types 0..7; Colorless [C] = energy - sum(nibbles)
    tool: u8,
    tool2: u8,
    tool_card: CompactCard,
    tool2_card: CompactCard,
    status: u32,
    shield: i16,       // + reduces dmg taken, - increases dmg taken (Kommo-o/Lucario/Hariyama; cleared start of owner's turn)
    vuln_foe: u32,     // low 16 = active Espathra dmg vuln this turn, high 16 = pending for next turn
    shield_ex: i16,    // reduces dmg taken from ex only (Aegislash -80, Cheren -100)
    counter: i16,      // deals `counter` to attacker when damaged
    weaken: i16,       // reduces outgoing attack dmg
    cost_tax: u8,      // attack cost +N next turn
    retreat_tax: u8,   // retreat cost +N next turn
    next_atk_mod: i16, // +60 Togekiss, -50 Deoxys
    stack_boost: i16,  // +30 stacking (Mega Mawile ex, Miltank)
    turn_placed: u8,
}

impl Slot {
    #[inline(always)]
    fn has_tool(&self, t: u8) -> bool { self.tool == t || self.tool2 == t }
    #[inline(always)]
    fn tool_count(&self) -> i32 { (if self.tool != 0 { 1 } else { 0 }) + (if self.tool2 != 0 { 1 } else { 0 }) }
}

/// Exact 32-bit hash + xorshift RNG shared bit-for-bit with WebGPU WGSL compute shader!
#[derive(Clone, Copy)]
struct Rng32(u32);
impl Rng32 {
    #[inline(always)]
    fn new(seed: u32) -> Self {
        let mut s = seed ^ 0x9e3779b9u32;
        s ^= s >> 16;
        s = s.wrapping_mul(0x7feb352du32);
        s ^= s >> 15;
        s = s.wrapping_mul(0x846ca68bu32);
        s ^= s >> 16;
        Self(s | 1u32)
    }
    #[inline(always)]
    fn next_u32(&mut self) -> u32 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.0 = x;
        x.wrapping_mul(0x27d4eb2du32)
    }
    #[inline(always)]
    fn flip_coin(&mut self, guaranteed_heads: &mut bool) -> bool {
        if *guaranteed_heads {
            *guaranteed_heads = false;
            return true;
        }
        (self.next_u32() & 1u32) == 1u32
    }
    #[inline(always)]
    fn flip_one_reroll(&mut self, guaranteed_heads: &mut bool, reroll_avail: &mut bool) -> bool {
        let mut h = self.flip_coin(guaranteed_heads);
        if !h && *reroll_avail {
            *reroll_avail = false;
            h = self.flip_coin(guaranteed_heads);
        }
        h
    }
    #[inline(always)]
    fn flip_n_reroll(&mut self, guaranteed_heads: &mut bool, reroll_avail: &mut bool, n: i32) -> i32 {
        let cnt = n.clamp(0, 12);
        let mut heads = 0i32;
        for _ in 0..cnt { if self.flip_coin(guaranteed_heads) { heads += 1; } }
        if *reroll_avail && cnt > 0 && heads * 2 < cnt {
            *reroll_avail = false;
            heads = 0;
            for _ in 0..cnt { if self.flip_coin(guaranteed_heads) { heads += 1; } }
        }
        heads
    }
    #[inline(always)]
    fn flip_any_heads_reroll(&mut self, guaranteed_heads: &mut bool, reroll_avail: &mut bool, n: i32) -> i32 {
        let cnt = n.clamp(1, 6);
        let mut heads = 0i32;
        for _ in 0..cnt { if self.flip_coin(guaranteed_heads) { heads += 1; } }
        if *reroll_avail && heads == 0 {
            *reroll_avail = false;
            for _ in 0..cnt { if self.flip_coin(guaranteed_heads) { heads += 1; } }
        }
        heads
    }
    #[inline(always)]
    fn flip_all_heads_reroll(&mut self, guaranteed_heads: &mut bool, reroll_avail: &mut bool, n: i32) -> bool {
        let cnt = n.clamp(1, 6);
        let mut heads = 0i32;
        for _ in 0..cnt { if self.flip_coin(guaranteed_heads) { heads += 1; } }
        if *reroll_avail && heads < cnt {
            *reroll_avail = false;
            heads = 0;
            for _ in 0..cnt { if self.flip_coin(guaranteed_heads) { heads += 1; } }
        }
        heads == cnt
    }
    #[inline(always)]
    fn flip_until_tails_reroll(&mut self, guaranteed_heads: &mut bool, reroll_avail: &mut bool, max_f: i32) -> i32 {
        let lim = max_f.clamp(1, 10);
        let mut heads = 0i32;
        for _ in 0..lim { if self.flip_coin(guaranteed_heads) { heads += 1; } else { break; } }
        if *reroll_avail && heads == 0 {
            *reroll_avail = false;
            for _ in 0..lim { if self.flip_coin(guaranteed_heads) { heads += 1; } else { break; } }
        }
        heads
    }
}

#[inline(always)]
fn est_atk_power_v3(dmg: i16, op1: u8, val1: i32) -> i32 {
    let mut d = dmg as i32;
    let b0 = val1 & 0xff;
    let b1 = (val1 >> 8) & 0xff;
    let b2 = (val1 >> 16) & 0xff;
    match op1 {
        3 => { d = if b0 == 3 { d + b1 / 2 } else if b0 == 4 { 35 } else { d / 2 }; }
        4 => {
            if (b2 & 32) != 0 { d += (b1 * 3) / 2; }
            else if (b2 & 8) != 0 { d = b1 * 2; }
            else if (b2 & 6) != 0 { d = (b1 * 3) / 2; }
            else { d = if b0 == 99 { b1 } else { (b1 * b0) / 2 }; }
        }
        5 => {
            if b0 == 97 { d += 45; }
            else if b0 == 98 { d += b1 / 4; }
            else if b0 == 99 { d += b1; }
            else if b2 == 2 { d += b1 * 2; }
            else if b2 == 3 { d += b1 * 2; }
            else { d += (b1 * b0) / 2; }
        }
        6 => {
            if b0 == 26 { d = b1 * 3; }
            else if b0 == 31 || b0 == 32 { d += 50; }
            else if b0 == 33 { d = (d - 30).max(20); }
            else if b0 == 2 || b0 == 5 { d += b1 * 4; }
            else { d += b1 * 2; }
        }
        7 => {
            if b0 == 3 { d = (d - b1 / 3).max(20); }
            else { d += b1 / 2; }
        }
        8 => {
            if b0 == 2 || b0 == 3 || b0 == 4 { d = b1; }
            else if b0 == 6 { d = b1 * 3; }
            else if b0 == 8 { d = b1 * (if b2 == 99 { 3 } else { b2.max(1) }); }
            else if b0 == 10 { d = (b1 * b2.max(1)) / 2; }
            else if b0 == 11 { d = b1 * 2; }
            else if b0 == 12 { d = if b2 == 1 { 140 } else { b1 }; }
            else if b0 == 14 { d = b1 * 2; }
            else { d += b1 / 2; }
        }
        19 => { if b0 == 8 { d += b1; } }
        20 => {
            d = if b0 == 1 { 150 } else if b0 == 6 { 80 } else { 60 };
        }
        _ => {}
    }
    d
}

#[inline(always)]
fn decode_card_from_slice(buf: &[i32], off: usize, bonus_q: i32, forced_slot: i16) -> CompactCard {
    let meta = buf[off + 1] as u32;
    let tags = buf[off + 2] as u32;
    let rp = buf[off + 6] as u32;
    let a1_cf = buf[off + 7] as u32;
    let a1_dmg = buf[off + 8] as i16;
    let a1_ops = buf[off + 9] as u32;
    let a1_val1 = buf[off + 10];
    let a1_val2 = buf[off + 11];
    let a2_cf = buf[off + 12] as u32;
    let a2_dmg = buf[off + 13] as i16;
    let a2_ops = buf[off + 14] as u32;
    let a2_val1 = buf[off + 15];
    let a2_val2 = buf[off + 16];
    let ab_pk = buf[off + 17] as u32;
    let trn_pk = buf[off + 19] as u32;

    let a1_cost = (a1_cf & 0xff) as u8;
    let a1_op1 = (a1_ops & 0xff) as u8;
    let a2_cost = (a2_cf & 0xff) as u8;
    let a2_op1 = (a2_ops & 0xff) as u8;
    let a1_ecost = buf[off + 25] as u32;
    let a2_ecost = buf[off + 26] as u32;
    let r27 = buf[off + 27] as u32;
    let raw_emask = (r27 & 0xff) as u8;
    let deck_emask = if raw_emask != 0 { raw_emask } else { 0x02u8 };
    let ab_trn_etype = ((r27 >> 8) & 0xff) as u8;
    let a1_eff_etype = ((r27 >> 16) & 0xff) as u8;
    let a2_eff_etype = ((r27 >> 24) & 0xff) as u8;

    let p1 = if a1_cost != 255 { est_atk_power_v3(a1_dmg, a1_op1, a1_val1) } else { 0 };
    let p2 = if a2_cost != 255 { est_atk_power_v3(a2_dmg, a2_op1, a2_val1) } else { 0 };
    let best_p = if p2 > p1 { p2 } else { p1 };

    CompactCard {
        slot_id: if forced_slot >= 0 { forced_slot } else { buf[off + 23] as i16 },
        is_pokemon: buf[off] as u8,
        stage: (meta & 0xff) as u8,
        evo_group: ((meta >> 8) & 0xffff) as u16,
        meta_hi: ((meta >> 24) & 0xff) as u8,
        tag_bits: (tags & 0xff) as u8,
        name_hash: ((tags >> 8) & 0xffff) as u16,
        type_code: buf[off + 3] as u8,
        type2_code: ((tags >> 24) & 0xff) as u8,
        weak_code: buf[off + 4] as u8,
        hp: buf[off + 5] as i16,
        retreat: (rp & 0xff) as u8,
        prize: (((rp >> 8) & 0xff) as u8).max(1),
        evolves_from_hash: ((rp >> 16) & 0xffff) as u16,

        a1_cost,
        a1_flags: ((a1_cf >> 8) & 0xffff) as u16,
        a1_dmg,
        a1_op1,
        a1_op2: ((a1_ops >> 8) & 0xff) as u8,
        a1_aux: ((a1_ops >> 16) & 0xffff) as u16,
        a1_val1,
        a1_val2,
        a1_ecost,
        a1_eff_etype,

        a2_cost,
        a2_flags: ((a2_cf >> 8) & 0xffff) as u16,
        a2_dmg,
        a2_op1,
        a2_op2: ((a2_ops >> 8) & 0xff) as u8,
        a2_aux: ((a2_ops >> 16) & 0xffff) as u16,
        a2_val1,
        a2_val2,
        a2_ecost,
        a2_eff_etype,

        ab_op: (ab_pk & 0xff) as u8,
        ab_cond: ((ab_pk >> 8) & 0xff) as u8,
        ab_aux: ((ab_pk >> 16) & 0xffff) as u16,
        ab_val: buf[off + 18],
        ab_trn_etype,
        deck_emask,

        trn_kind: (trn_pk & 0xff) as u8,
        trn_sub: ((trn_pk >> 8) & 0xff) as u8,
        trn_cond: ((trn_pk >> 16) & 0xffff) as u16,
        trn_val: buf[off + 20],
        trn_h1: buf[off + 21],
        trn_h2: buf[off + 22],

        power_q: (best_p * 1024) / 100,
        bonus_q,
    }
}

#[inline(always)]
fn read_deck(deck_slot: usize) -> [CompactCard; 20] {
    let mut out = [CompactCard::default(); 20];
    unsafe {
        let base_c = deck_slot * 20;
        for i in 0..20 {
            out[i] = decode_card_from_slice(&DECKS_BUF, (base_c + i) * CARD_STRIDE, BONUS_BUF[base_c + i], -1);
        }
    }
    out
}

#[inline(never)]
fn push_replay_step(
    turn: u8,
    actor: usize,
    kind: i32,
    card_idx: i32,
    aux1: i32,
    aux2: i32,
    points: &[u8; 2],
    board: &[[Slot; 4]; 2],
    hand_len: &[usize; 2],
    lib_len: &[usize; 2],
) {
    unsafe {
        let idx = REPLAY_LEN as usize;
        if idx >= MAX_REPLAY_STEPS { return; }
        let o = idx * STEP_STRIDE;
        REPLAY_BUF[o] = turn as i32;
        REPLAY_BUF[o + 1] = actor as i32;
        REPLAY_BUF[o + 2] = kind;
        REPLAY_BUF[o + 3] = card_idx;
        REPLAY_BUF[o + 4] = aux1;
        REPLAY_BUF[o + 5] = aux2;
        REPLAY_BUF[o + 6] = points[0] as i32;
        REPLAY_BUF[o + 7] = points[1] as i32;

        for p in 0..2 {
            let bo = o + 8 + p * 8;
            let act = board[p][0];
            let mut bench_cnt = 0i32;
            for s in 1..4 { if board[p][s].occ { bench_cnt += 1; } }
            REPLAY_BUF[bo] = if act.occ { act.card.slot_id as i32 } else { -1 };
            REPLAY_BUF[bo + 1] = if act.occ { act.hp as i32 } else { 0 };
            REPLAY_BUF[bo + 2] = if act.occ { act.max_hp as i32 } else { 0 };
            REPLAY_BUF[bo + 3] = if act.occ { act.e_pack as i32 } else { 0 };
            REPLAY_BUF[bo + 4] = bench_cnt;
            REPLAY_BUF[bo + 5] = hand_len[p] as i32;
            REPLAY_BUF[bo + 6] = lib_len[p] as i32;
            REPLAY_BUF[bo + 7] = if act.occ {
                (act.tool as i32) | (((act.status & ST_SPECIAL_MASK) as i32) << 8) | ((act.energy as i32) << 16)
            } else {
                0
            };
        }
        REPLAY_LEN += 1;
    }
}

#[inline(always)]
fn tool_hp_bonus(tool: u8, c: &CompactCard) -> i16 {
    match tool {
        1 => 20, // Giant Cape
        2 => if c.has_type(0) { 30 } else { 0 }, // Leaf Cape [G]
        3 => if c.stage == 1 { 30 } else { 0 },  // Elegant Cape Stage 1
        4 => if c.is_ancient() { 40 } else { 0 }, // Ancient Booster +40
        _ => 0,
    }
}

#[inline(always)]
fn basic_ab_blocked(board: &[[Slot; 4]; 2]) -> bool {
    // Alolan Muk B2-097: Basic Pokémon in play have no Abilities
    for p in 0..2 {
        for s in 0..4 {
            if board[p][s].occ && (board[p][s].status & ST_NO_ABILITY) == 0
                && board[p][s].card.ab_op == 17 && board[p][s].card.ab_val == 7 {
                return true;
            }
        }
    }
    false
}

#[inline(always)]
fn healing_blocked(board: &[[Slot; 4]; 2]) -> bool {
    // Claydol A3a-031: Neither player's Pokémon can be healed
    let blk_bas = basic_ab_blocked(board);
    for p in 0..2 {
        for s in 0..4 {
            if board[p][s].occ && (board[p][s].status & ST_NO_ABILITY) == 0
                && board[p][s].card.ab_op == 17 && board[p][s].card.ab_val == 6
                && !(blk_bas && board[p][s].card.stage == 0) {
                return true;
            }
        }
    }
    false
}

#[inline(never)]
fn ab_active(board: &[[Slot; 4]; 2], p: usize, s: usize, stadium: u8, turn: u8) -> bool {
    let sl = board[p][s];
    if !sl.occ || sl.card.ab_op == 0 { return false; }
    if (sl.status & ST_NO_ABILITY) != 0 { return false; }
    if sl.card.stage == 0 && basic_ab_blocked(board) { return false; }
    match sl.card.ab_cond {
        0 => true,
        1 => s == 0,
        2 => s > 0,
        3 => {
            for k in 0..4 {
                if board[p][k].occ && (board[p][k].card.name_hash == H_ARCEUS || board[p][k].card.name_hash == H_ARCEUS_EX) {
                    return true;
                }
            }
            false
        }
        4 => {
            for k in 0..4 {
                if k != s && board[p][k].occ && board[p][k].card.name_hash == sl.card.name_hash { return true; }
            }
            false
        }
        5 => {
            for k in 0..4 {
                if board[p][k].occ && board[p][k].card.name_hash == H_LATIAS { return true; }
            }
            false
        }
        6 => sl.tool != 0 || sl.tool2 != 0,
        7 => sl.hp >= sl.max_hp,
        8 => sl.hp <= 50,
        9 => stadium != 0,
        10 => turn <= 2,
        11 => {
            for k in 0..4 {
                if k != s && board[p][k].occ && board[p][k].card.name_hash == H_UNOWN && board[p][k].card.ab_op != sl.card.ab_op { return true; }
            }
            false
        }
        12 => sl.energy > 0,
        13 => s > 0, // Politoed A4-040: Bench-only!
        _ => true,
    }
}

#[inline(always)]
fn count_bench(side: &[Slot; 4]) -> i32 {
    let mut n = 0i32;
    for s in 1..4 { if side[s].occ { n += 1; } }
    n
}

#[inline(always)]
fn e_cnt(e_pack: u32, t: u32) -> i32 {
    if t < 8 { ((e_pack >> (t * 4)) & 15) as i32 } else { 0 }
}

#[inline(always)]
fn e_sum_typed(e_pack: u32) -> i32 {
    let mut s = 0i32;
    for t in 0..8u32 { s += ((e_pack >> (t * 4)) & 15) as i32; }
    s
}

#[inline(always)]
fn e_type_mask(e_pack: u32) -> u32 {
    let mut m = 0u32;
    for t in 0..8u32 { if ((e_pack >> (t * 4)) & 15) != 0 { m |= 1u32 << t; } }
    m
}

#[inline(always)]
fn e_distinct_types(e_pack: u32) -> i32 {
    e_type_mask(e_pack).count_ones() as i32
}

#[inline(always)]
fn slot_ab18_e_cnt(sl: &Slot) -> i32 {
    if !sl.occ || sl.card.ab_op != 18 || sl.card.ab_val != 99 || (sl.status & ST_NO_ABILITY) != 0 { return 0; }
    if sl.card.ab_trn_etype < 8 { e_cnt(sl.e_pack, sl.card.ab_trn_etype as u32) } else { sl.energy as i32 }
}

#[inline(always)]
fn sync_slot_ab18_hp(sl: &mut Slot, prev_e: i32) {
    let new_e = slot_ab18_e_cnt(sl);
    if new_e != prev_e {
        let delta = ((new_e - prev_e) * 30) as i16;
        sl.max_hp = (sl.max_hp + delta).max(10);
        if sl.hp > 0 { sl.hp = (sl.hp + delta).clamp(0, sl.max_hp); }
    }
}

#[inline(always)]
fn slot_add_e(sl: &mut Slot, etype: u32, n: i32) {
    if n <= 0 { return; }
    let prev_e = slot_ab18_e_cnt(sl);
    sl.energy = sl.energy.saturating_add(n.min(255) as u8);
    if etype < 8 {
        let sh = etype * 4;
        let cur = ((sl.e_pack >> sh) & 15) as i32;
        let nxt = (cur + n).min(15) as u32;
        sl.e_pack = (sl.e_pack & !(15u32 << sh)) | (nxt << sh);
    }
    sync_slot_ab18_hp(sl, prev_e);
}

#[inline(always)]
fn slot_clear_e(sl: &mut Slot) {
    let prev_e = slot_ab18_e_cnt(sl);
    sl.energy = 0;
    sl.e_pack = 0;
    sync_slot_ab18_hp(sl, prev_e);
}

#[inline(always)]
fn slot_rem_typed_e(sl: &mut Slot, etype: u32, n: i32) -> i32 {
    if etype >= 8 || n <= 0 || sl.energy == 0 { return 0; }
    let prev_e = slot_ab18_e_cnt(sl);
    let sh = etype * 4;
    let have = ((sl.e_pack >> sh) & 15) as i32;
    let take = have.min(n).min(sl.energy as i32);
    if take <= 0 { return 0; }
    let nxt = (have - take) as u32;
    sl.e_pack = (sl.e_pack & !(15u32 << sh)) | (nxt << sh);
    sl.energy = sl.energy.saturating_sub(take as u8);
    sync_slot_ab18_hp(sl, prev_e);
    take
}

#[inline(always)]
fn record_disc_e(disc_e_pack: &mut [u32; 2], disc_e_c: &mut [u8; 2], p: usize, etype: u32, n: i32) {
    if n <= 0 { return; }
    if etype < 8 {
        let sh = etype * 4;
        let cur = ((disc_e_pack[p] >> sh) & 15) as i32;
        let nxt = (cur + n).min(15) as u32;
        disc_e_pack[p] = (disc_e_pack[p] & !(15u32 << sh)) | (nxt << sh);
    } else {
        disc_e_c[p] = disc_e_c[p].saturating_add(n.min(255) as u8);
    }
}

#[inline(always)]
fn record_disc_slot_all_e(disc_e_pack: &mut [u32; 2], disc_e_c: &mut [u8; 2], p: usize, sl: &Slot) {
    if sl.energy == 0 { return; }
    let mut typed = 0i32;
    for t in 0..8u32 {
        let c = e_cnt(sl.e_pack, t);
        if c > 0 { record_disc_e(disc_e_pack, disc_e_c, p, t, c); typed += c; }
    }
    let rem_c = (sl.energy as i32 - typed).max(0);
    if rem_c > 0 { record_disc_e(disc_e_pack, disc_e_c, p, 9, rem_c); }
}

#[inline(always)]
fn consume_disc_e(disc_e_pack: &mut [u32; 2], disc_e_c: &mut [u8; 2], p: usize, etype: u32, n: i32) -> i32 {
    if n <= 0 { return 0; }
    if etype < 8 {
        let sh = etype * 4;
        let have = ((disc_e_pack[p] >> sh) & 15) as i32;
        let take = have.min(n);
        if take <= 0 { return 0; }
        disc_e_pack[p] = (disc_e_pack[p] & !(15u32 << sh)) | (((have - take) as u32) << sh);
        take
    } else {
        let take = (disc_e_c[p] as i32).min(n);
        disc_e_c[p] = disc_e_c[p].saturating_sub(take as u8);
        take
    }
}

#[inline(always)]
fn disc_e_total(disc_e_pack: &[u32; 2], disc_e_c: &[u8; 2], p: usize) -> i32 {
    e_sum_typed(disc_e_pack[p]) + (disc_e_c[p] as i32)
}

#[inline(always)]
fn slot_rem_typed_e_disc(sl: &mut Slot, etype: u32, n: i32, disc_e_pack: &mut [u32; 2], disc_e_c: &mut [u8; 2], owner: usize) -> i32 {
    let tk = slot_rem_typed_e(sl, etype, n);
    if tk > 0 { record_disc_e(disc_e_pack, disc_e_c, owner, etype, tk); }
    tk
}

#[inline(never)]
fn slot_rem_any_e_disc(sl: &mut Slot, n: i32, keep_ecost: u32, disc_e_pack: &mut [u32; 2], disc_e_c: &mut [u8; 2], owner: usize) -> i32 {
    if n <= 0 || sl.energy == 0 { return 0; }
    let prev_e = slot_ab18_e_cnt(sl);
    let mut rem = n.min(sl.energy as i32);
    let mut removed = 0i32;
    let c_surp = (sl.energy as i32 - e_sum_typed(sl.e_pack)).max(0);
    if c_surp > 0 {
        let tk = rem.min(c_surp);
        sl.energy = sl.energy.saturating_sub(tk as u8);
        record_disc_e(disc_e_pack, disc_e_c, owner, 9, tk);
        rem -= tk;
        removed += tk;
    }
    if rem > 0 {
        for t in 0..8u32 {
            if rem <= 0 { break; }
            let have = e_cnt(sl.e_pack, t);
            let keep = e_cnt(keep_ecost, t);
            if have > keep {
                let tk = slot_rem_typed_e_disc(sl, t, (have - keep).min(rem), disc_e_pack, disc_e_c, owner);
                rem -= tk;
                removed += tk;
            }
        }
    }
    if rem > 0 {
        for t in 0..8u32 {
            if rem <= 0 { break; }
            let tk = slot_rem_typed_e_disc(sl, t, rem, disc_e_pack, disc_e_c, owner);
            rem -= tk;
            removed += tk;
        }
    }
    sync_slot_ab18_hp(sl, prev_e);
    removed
}

#[inline(never)]
fn slot_rem_rand_e_disc(sl: &mut Slot, n: i32, rng: &mut Rng32, disc_e_pack: &mut [u32; 2], disc_e_c: &mut [u8; 2], owner: usize) -> i32 {
    if n <= 0 || sl.energy == 0 { return 0; }
    let mut removed = 0i32;
    for _ in 0..n {
        let tot = sl.energy as i32;
        if tot <= 0 { break; }
        let mut pick = (rng.next_u32() as i32).rem_euclid(tot);
        let mut done = false;
        for t in 0..8u32 {
            let c = e_cnt(sl.e_pack, t);
            if pick < c {
                slot_rem_typed_e_disc(sl, t, 1, disc_e_pack, disc_e_c, owner);
                removed += 1;
                done = true;
                break;
            }
            pick -= c;
        }
        if !done {
            let prev_e = slot_ab18_e_cnt(sl);
            sl.energy = sl.energy.saturating_sub(1);
            record_disc_e(disc_e_pack, disc_e_c, owner, 9, 1);
            sync_slot_ab18_hp(sl, prev_e);
            removed += 1;
        }
    }
    removed
}

#[inline(never)]
fn sync_team_hp(board: &mut [[Slot; 4]; 2], p: usize, stadium: u8, turn: u8) {
    let mut lilli_cnt: i16 = 0;
    for k in 0..4 {
        if ab_active(board, p, k, stadium, turn) && board[p][k].card.ab_op == 18 && board[p][k].card.ab_val == 20 {
            lilli_cnt += 1;
        }
    }
    for s in 0..4 {
        if !board[p][s].occ { continue; }
        let c = board[p][s].card;
        let mut tgt_max = c.hp;
        if stadium == 3 && c.stage == 0 { tgt_max += 20; }
        tgt_max += tool_hp_bonus(board[p][s].tool, &c) + tool_hp_bonus(board[p][s].tool2, &c);
        if c.has_type(0) { tgt_max += lilli_cnt * 20; }
        if ab_active(board, p, s, stadium, turn) && c.ab_op == 18 && c.ab_val == 99 {
            let cnt = if c.ab_trn_etype < 8 {
                eff_typed_energy(board, p, s, c.ab_trn_etype as u32, stadium, turn)
            } else {
                eff_energy(board, p, s, stadium, turn)
            };
            tgt_max += (cnt as i16) * 30;
        }
        let old_max = board[p][s].max_hp;
        if tgt_max != old_max {
            let delta = tgt_max - old_max;
            board[p][s].max_hp = tgt_max.max(10);
            if board[p][s].hp > 0 {
                board[p][s].hp = (board[p][s].hp + delta).clamp(0, board[p][s].max_hp);
            }
        }
    }
}

#[inline(never)]
fn slot_rem_any_e(sl: &mut Slot, n: i32, keep_ecost: u32) -> i32 {
    if n <= 0 || sl.energy == 0 { return 0; }
    let prev_e = slot_ab18_e_cnt(sl);
    let mut rem = n.min(sl.energy as i32);
    let mut removed = 0i32;
    // 1. Remove Colorless surplus first
    let c_surp = (sl.energy as i32 - e_sum_typed(sl.e_pack)).max(0);
    if c_surp > 0 {
        let tk = rem.min(c_surp);
        sl.energy = sl.energy.saturating_sub(tk as u8);
        rem -= tk;
        removed += tk;
    }
    // 2. Remove colored types above keep_ecost requirements
    if rem > 0 {
        for t in 0..8u32 {
            if rem <= 0 { break; }
            let have = e_cnt(sl.e_pack, t);
            let keep = e_cnt(keep_ecost, t);
            if have > keep {
                let tk = slot_rem_typed_e(sl, t, (have - keep).min(rem));
                rem -= tk;
                removed += tk;
            }
        }
    }
    // 3. Remove any remaining colored energy
    if rem > 0 {
        for t in 0..8u32 {
            if rem <= 0 { break; }
            let tk = slot_rem_typed_e(sl, t, rem);
            rem -= tk;
            removed += tk;
        }
    }
    sync_slot_ab18_hp(sl, prev_e);
    removed
}

#[inline(never)]
fn slot_move_all_e(src: &mut Slot, dst: &mut Slot) -> i32 {
    let tot = src.energy as i32;
    if tot <= 0 { return 0; }
    let mut typed = 0i32;
    for t in 0..8u32 {
        let cnt = e_cnt(src.e_pack, t);
        if cnt > 0 {
            slot_add_e(dst, t, cnt);
            typed += cnt;
        }
    }
    let c_cnt = (tot - typed).max(0);
    if c_cnt > 0 { slot_add_e(dst, 9, c_cnt); }
    slot_clear_e(src);
    tot
}

#[inline(always)]
fn card_max_req_t(c: &CompactCard, t: u32) -> i32 {
    let r1 = if c.a1_cost != 255 { e_cnt(c.a1_ecost, t) } else { 0 };
    let r2 = if c.a2_cost != 255 { e_cnt(c.a2_ecost, t) } else { 0 };
    if r2 > r1 { r2 } else { r1 }
}

#[inline(never)]
fn slot_move_typed_e(src: &mut Slot, dst: &mut Slot, etype: u32, max_n: i32) -> i32 {
    if max_n <= 0 || src.energy == 0 { return 0; }
    if etype < 8 {
        let mv = slot_rem_typed_e(src, etype, max_n);
        if mv > 0 { slot_add_e(dst, etype, mv); }
        return mv;
    }
    if etype == 250 {
        // Elemental Switch: [R]=1, [W]=2, [L]=3; prefer type dst needs first
        let mut moved = 0i32;
        for pass in 0..2 {
            for t in 1..=3u32 {
                if moved >= max_n { break; }
                let want = card_max_req_t(&dst.card, t) > e_cnt(dst.e_pack, t);
                if pass == 0 && !want { continue; }
                let tk = slot_rem_typed_e(src, t, max_n - moved);
                if tk > 0 { slot_add_e(dst, t, tk); moved += tk; }
            }
        }
        return moved;
    }
    if max_n >= 99 { return slot_move_all_e(src, dst); }
    // Untyped move (Dawn / Morpeko / Raticate ex / Psychic): prefer type dst needs
    let mut moved = 0i32;
    for pass in 0..2 {
        for t in 0..8u32 {
            if moved >= max_n { break; }
            let want = card_max_req_t(&dst.card, t) > e_cnt(dst.e_pack, t);
            if pass == 0 && !want { continue; }
            let tk = slot_rem_typed_e(src, t, max_n - moved);
            if tk > 0 { slot_add_e(dst, t, tk); moved += tk; }
        }
    }
    if moved < max_n {
        let c_surp = (src.energy as i32 - e_sum_typed(src.e_pack)).max(0);
        let tk = c_surp.min(max_n - moved);
        if tk > 0 {
            src.energy = src.energy.saturating_sub(tk as u8);
            slot_add_e(dst, 9, tk);
            moved += tk;
        }
    }
    moved
}

#[inline(always)]
fn pick_deck_etype(emask: u8, rng: &mut Rng32) -> u8 {
    let m: u32 = if emask != 0 { emask as u32 } else { 2u32 };
    let cnt = m.count_ones();
    if cnt <= 1 { return m.trailing_zeros() as u8; }
    let pick = rng.next_u32() % cnt;
    let mut seen = 0u32;
    for t in 0..8u32 {
        if (m & (1u32 << t)) != 0 {
            if seen == pick { return t as u8; }
            seen += 1;
        }
    }
    m.trailing_zeros() as u8
}

#[inline(never)]
fn pick_needed_etype(sl: &Slot, emask: u8) -> u8 {
    let m: u32 = if emask != 0 { emask as u32 } else { 2u32 };
    // 1. Type in emask with colored shortfall on sl
    for t in 0..8u32 {
        if (m & (1u32 << t)) != 0 && card_max_req_t(&sl.card, t) > e_cnt(sl.e_pack, t) {
            return t as u8;
        }
    }
    // 2. Any type with colored shortfall on sl
    for t in 0..8u32 {
        if card_max_req_t(&sl.card, t) > e_cnt(sl.e_pack, t) {
            return t as u8;
        }
    }
    // 3. First type in emask
    m.trailing_zeros() as u8
}

#[inline(always)]
fn has_serperior(board: &[[Slot; 4]; 2], p: usize, stadium: u8, turn: u8) -> bool {
    for k in 0..4 {
        if ab_active(board, p, k, stadium, turn) && board[p][k].card.ab_op == 15 && board[p][k].card.ab_val == 8 {
            return true;
        }
    }
    false
}

#[inline(always)]
fn eff_typed_energy(board: &[[Slot; 4]; 2], p: usize, s: usize, etype: u32, stadium: u8, turn: u8) -> i32 {
    let cnt = e_cnt(board[p][s].e_pack, etype);
    if etype == 0 && board[p][s].card.has_type(0) && has_serperior(board, p, stadium, turn) {
        cnt * 2
    } else {
        cnt
    }
}

#[inline(always)]
fn eff_energy(board: &[[Slot; 4]; 2], p: usize, s: usize, stadium: u8, turn: u8) -> i32 {
    let e = board[p][s].energy as i32;
    if board[p][s].card.has_type(0) && has_serperior(board, p, stadium, turn) {
        e + e_cnt(board[p][s].e_pack, 0)
    } else {
        e
    }
}

#[inline(never)]
fn eff_retreat_cost(board: &[[Slot; 4]; 2], p: usize, stadium: u8, turn: u8, discount: i32) -> i32 {
    let act = board[p][0];
    if !act.occ { return 99; }
    let foe = 1 - p;
    // Free retreat tools & abilities
    if act.card.stage == 2 && act.has_tool(9) { return 0; } // Big Air Balloon
    if ab_active(board, p, 0, stadium, turn) && act.card.ab_op == 15 && (act.card.ab_val & 0xff) == 7 && ((act.card.ab_val >> 8) & 0xff) == 0 {
        return 0;
    }
    for k in 0..4 {
        if ab_active(board, p, k, stadium, turn) && board[p][k].card.ab_op == 15 && (board[p][k].card.ab_val & 0xff) == 7 {
            let sub = (board[p][k].card.ab_val >> 8) & 0xff;
            if sub == 2 { return 0; } // Jumpluff
            if sub == 5 && act.card.name_hash == board[p][k].card.ab_aux { return 0; } // Tatsugiri -> Dondozo
        }
    }
    let mut r = act.card.retreat as i32 + act.retreat_tax as i32;
    // Opponent Ariados (+1 retreat)
    for k in 0..4 {
        if ab_active(board, foe, k, stadium, turn) && board[foe][k].card.ab_op == 15 && board[foe][k].card.ab_val == 6 {
            r += 1;
        }
    }
    // Own passive discounts
    for k in 1..4 {
        if ab_active(board, p, k, stadium, turn) && board[p][k].card.ab_op == 15 && (board[p][k].card.ab_val & 0xff) == 7 {
            let sub = (board[p][k].card.ab_val >> 8) & 0xff;
            if sub == 1 && act.card.stage == 0 { r -= 1; }
            else if sub == 3 && act.card.has_type(6) { r -= 1; }
        }
    }
    if ab_active(board, p, 0, stadium, turn) && act.card.ab_op == 15 && (act.card.ab_val & 0xff) == 7 && ((act.card.ab_val >> 8) & 0xff) == 4 {
        r -= 2; // Beldum
    }
    if act.card.stage == 0 && act.has_tool(7) { r -= 1; } // Small Balloon
    if act.card.has_type(2) && act.has_tool(8) { r -= 1; } // Inflatable Boat
    if stadium == 4 && act.card.has_type(4) { r -= 2; } // Peculiar Plaza [P] -2
    r -= discount;
    if r < 0 { 0 } else { r }
}

#[inline(always)]
fn best_bench_promote(side: &[Slot; 4]) -> usize {
    let mut best = 4usize;
    let mut best_sc = -99999i32;
    for s in 1..4 {
        if side[s].occ {
            let sc = (side[s].hp as i32) + (side[s].energy as i32) * 35 + (side[s].card.power_q >> 4);
            if sc > best_sc { best_sc = sc; best = s; }
        }
    }
    best
}

#[inline(always)]
fn best_bench_filtered(side: &[Slot; 4], filt: i32, etype: u8, aux: u16) -> usize {
    let mut best = 4usize;
    let mut best_sc = -99999i32;
    for s in 1..4 {
        if !side[s].occ { continue; }
        let c = side[s].card;
        let ok = match filt {
            1 => etype >= 10 || c.has_type(etype),
            2 => c.stage == 0,
            3 => c.name_hash == H_MESPRIT || c.name_hash == H_AZELF || (aux != 0 && c.name_hash == aux),
            4 => c.is_ub(),
            _ => true,
        };
        if ok {
            let sc = (side[s].hp as i32) + (side[s].energy as i32) * 35 + (c.power_q >> 4);
            if sc > best_sc { best_sc = sc; best = s; }
        }
    }
    best
}

#[inline(never)]
fn shuffle_deck(libs: &mut [[CompactCard; 20]; 2], lib_len: &[usize; 2], p: usize, rng: &mut Rng32) {
    let n = lib_len[p];
    if n > 1 {
        for i in (1..n).rev() {
            let j = (rng.next_u32() as usize) % (i + 1);
            libs[p].swap(i, j);
        }
    }
}

#[inline(always)]
fn draw_one(libs: &mut [[CompactCard; 20]; 2], lib_len: &mut [usize; 2], hands: &mut [[CompactCard; 12]; 2], hand_len: &mut [usize; 2], p: usize) -> i32 {
    if lib_len[p] > 0 && hand_len[p] < 12 {
        lib_len[p] -= 1;
        let c = libs[p][lib_len[p]];
        hands[p][hand_len[p]] = c;
        hand_len[p] += 1;
        c.slot_id as i32
    } else {
        -1
    }
}

#[inline(never)]
fn shuffle_hand_into_deck(
    libs: &mut [[CompactCard; 20]; 2],
    lib_len: &mut [usize; 2],
    hands: &mut [[CompactCard; 12]; 2],
    hand_len: &mut [usize; 2],
    p: usize,
    rng: &mut Rng32,
) {
    for hi in 0..hand_len[p] {
        if lib_len[p] < 20 {
            libs[p][lib_len[p]] = hands[p][hi];
            lib_len[p] += 1;
        }
    }
    hand_len[p] = 0;
    let n = lib_len[p];
    if n > 1 {
        for i in (1..n).rev() {
            let j = (rng.next_u32() as usize) % (i + 1);
            libs[p].swap(i, j);
        }
    }
}

#[inline(never)]
fn search_deck_to_hand(
    libs: &mut [[CompactCard; 20]; 2],
    lib_len: &mut [usize; 2],
    hands: &mut [[CompactCard; 12]; 2],
    hand_len: &mut [usize; 2],
    p: usize,
    mode: u8,
    h1: i32,
    h2: i32,
    rng: &mut Rng32,
) -> bool {
    // mode: 0=basic non-fossil, 1=any poke, 2=basic hp<=50, 3=stage2, 4=mega ex, 5=item, 6=tool,
    //       7=stadium, 8=supporter, 9=basic [G], 10=named(h1,h2), 11=team rocket poke, 12=any [P] poke
    if hand_len[p] >= 12 || lib_len[p] == 0 { return false; }
    let mut match_pos = 20usize;
    let mut matches = 0u32;
    for i in 0..lib_len[p] {
        let c = libs[p][i];
        let ok = match mode {
            0 => c.is_pokemon == 1 && c.stage == 0 && !c.is_fossil(),
            1 => c.is_pokemon == 1 && !c.is_fossil(),
            2 => c.is_pokemon == 1 && c.stage == 0 && !c.is_fossil() && c.hp <= 50,
            3 => c.is_pokemon == 1 && c.stage == 2,
            4 => c.is_pokemon == 1 && c.is_mega(),
            5 => c.is_pokemon == 0 && c.is_item(),
            6 => c.is_pokemon == 0 && c.is_tool(),
            7 => c.is_pokemon == 0 && c.is_stadium(),
            8 => c.is_pokemon == 0 && c.is_supporter(),
            9 => c.is_pokemon == 1 && c.stage == 0 && !c.is_fossil() && c.has_type(0),
            10 => c.matches_trn_hashes(h1, h2),
            11 => c.is_pokemon == 1 && c.is_team_rocket(),
            12 => c.is_pokemon == 1 && !c.is_fossil() && c.has_type(4),
            13 => c.is_pokemon == 1 && !c.is_fossil() && c.has_type(h1 as u8),
            14 => c.is_pokemon == 1 && !c.is_fossil() && c.evolves_from_hash == (h1 as u16),
            15 => c.is_pokemon == 1 && c.stage == 0 && !c.is_fossil() && c.has_type(h1 as u8),
            _ => false,
        };
        if ok {
            matches += 1;
            if (rng.next_u32() % matches) == 0 { match_pos = i; }
        }
    }
    if match_pos < lib_len[p] {
        let found = libs[p][match_pos];
        lib_len[p] -= 1;
        libs[p][match_pos] = libs[p][lib_len[p]];
        hands[p][hand_len[p]] = found;
        hand_len[p] += 1;
        true
    } else {
        false
    }
}

#[inline(always)]
fn blocks_attack_effects(board: &[[Slot; 4]; 2], p: usize, s: usize, stadium: u8, turn: u8) -> bool {
    let sl = &board[p][s];
    !sl.occ || (sl.status & ST_INVULN) != 0 || sl.has_tool(15) ||
        (ab_active(board, p, s, stadium, turn) && sl.card.ab_op == 11 && ((sl.card.ab_val >> 8) & 0xff) == 7)
}

#[inline]
fn has_status_immunity(board: &[[Slot; 4]; 2], p: usize, s: usize, stadium: u8, turn: u8, by_attack: bool) -> bool {
    let sl = board[p][s];
    if !sl.occ { return true; }
    if sl.has_tool(12) && sl.card.has_type(7) { return true; } // Steel Apron [M]
    if by_attack && sl.has_tool(15) { return true; } // Clear Veil blocks attack effects only
    if ab_active(board, p, s, stadium, turn) {
        if sl.card.ab_op == 17 && sl.card.ab_val == 1 { return true; } // Arceus ex all-status immunity
        if by_attack && sl.card.ab_op == 11 && ((sl.card.ab_val >> 8) & 0xff) == 7 { return true; } // Regice attack-effect immune
    }
    if sl.energy > 0 {
        for k in 0..4 {
            if ab_active(board, p, k, stadium, turn) && board[p][k].card.ab_op == 17 && board[p][k].card.ab_val == 2 {
                let et = board[p][k].card.ab_trn_etype as u32;
                if et >= 8 || e_cnt(sl.e_pack, et) > 0 { return true; } // Ogerpon ex / Comfey [P] / Magearna [M]
            }
        }
    }
    false
}

#[inline(never)]
fn cure_status_immunity_team(board: &mut [[Slot; 4]; 2], p: usize, stadium: u8, turn: u8) {
    for s in 0..4 {
        if !board[p][s].occ || (board[p][s].status & ST_SPECIAL_MASK) == 0 { continue; }
        if has_status_immunity(board, p, s, stadium, turn, false) {
            board[p][s].status &= !ST_SPECIAL_MASK;
        } else if ab_active(board, p, s, stadium, turn) && board[p][s].card.ab_op == 17 && board[p][s].card.ab_val == 8 {
            board[p][s].status &= !(ST_SLEEP | ST_DEEP_SLEEP);
        }
    }
}

#[inline(always)]
fn cure_one_random_status(sl: &mut Slot, rng: &mut Rng32) {
    let mut masks = [0u32; 3];
    let mut n = 0usize;
    if (sl.status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) != 0 { masks[n] = ST_POISON | ST_TOXIC20 | ST_TOXIC40; n += 1; }
    if (sl.status & ST_BURN) != 0 { masks[n] = ST_BURN; n += 1; }
    if (sl.status & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE)) != 0 { masks[n] = ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE; n += 1; }
    if n > 0 {
        let pick = (rng.next_u32() as usize) % n;
        sl.status &= !masks[pick];
    }
}

#[inline(never)]
fn apply_status(board: &mut [[Slot; 4]; 2], p: usize, s: usize, mut mask: u32, stadium: u8, turn: u8, by_attack: bool) -> u8 {
    if !board[p][s].occ { return 0; }
    if has_status_immunity(board, p, s, stadium, turn, by_attack) { return 0; }
    if by_attack && (board[p][s].status & ST_INVULN) != 0 { return 0; }
    // Hoothoot A4-140 (ab_op=17, ab_val=8): Sleep/Deep-Sleep-only immunity!
    if ab_active(board, p, s, stadium, turn) && board[p][s].card.ab_op == 17 && board[p][s].card.ab_val == 8 {
        mask &= !(ST_SLEEP | ST_DEEP_SLEEP);
        if mask == 0 { return 0; }
    }
    let sl = &mut board[p][s];
    if (mask & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE)) != 0 {
        sl.status &= !(ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE);
    }
    let is_t30 = (mask & (ST_POISON | ST_TOXIC20)) == (ST_POISON | ST_TOXIC20);
    if (mask & ST_TOXIC40) != 0 { sl.status &= !(ST_POISON | ST_TOXIC20); }
    else if is_t30 {
        if (sl.status & ST_TOXIC40) != 0 {
            mask &= !(ST_POISON | ST_TOXIC20);
            if mask == 0 { return 1; }
        }
    }
    else if (mask & ST_TOXIC20) != 0 {
        if (sl.status & ST_TOXIC40) != 0 || ((sl.status & (ST_POISON | ST_TOXIC20)) == (ST_POISON | ST_TOXIC20)) {
            mask &= !ST_TOXIC20;
            if mask == 0 { return 1; }
        } else {
            sl.status &= !ST_POISON;
        }
    }
    else if (mask & ST_POISON) != 0 && (sl.status & (ST_TOXIC20 | ST_TOXIC40)) != 0 {
        mask &= !ST_POISON;
        if mask == 0 { return 1; }
    }
    sl.status |= mask;
    if (mask & ST_PARALYZE) != 0 { 4 }
    else if (mask & (ST_SLEEP | ST_DEEP_SLEEP)) != 0 { 3 }
    else if (mask & ST_CONFUSE) != 0 { 5 }
    else if (mask & ST_BURN) != 0 { 2 }
    else if (mask & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) != 0 { 1 }
    else { 0 }
}

#[inline(always)]
fn bench_dmg_blocked(board: &[[Slot; 4]; 2], p: usize, s: usize, by_attack: bool, stadium: u8, turn: u8) -> bool {
    if s == 0 { return false; }
    if stadium == 15 { return true; }
    if board[p][s].has_tool(14) { return true; } // Protective Poncho blocks attack & ability dmg on bench!
    if by_attack && ab_active(board, p, s, stadium, turn) && board[p][s].card.ab_op == 11 && ((board[p][s].card.ab_val >> 8) & 0xff) == 6 {
        return true; // Wartortle Shell Shield
    }
    false
}

#[inline(always)]
fn tool_attach_blocked(board: &[[Slot; 4]; 2], stadium: u8, turn: u8) -> bool {
    for p in 0..2 {
        for s in 0..4 {
            if ab_active(board, p, s, stadium, turn) && board[p][s].card.ab_op == 17 && board[p][s].card.ab_val == 9 {
                return true;
            }
        }
    }
    false
}

// Active and Benched targets share shields, tools and passive reductions.
#[inline(never)]
fn target_reduction(
    board: &[[Slot; 4]; 2], foe: usize, target: usize, atk_c: &CompactCard,
    stadium: u8, turn: u8, team_shield_def: i16, team_shield_def_type: u8,
) -> i16 {
    let def_slot = board[foe][target];
    let def_c = def_slot.card;
    let mut red = 0i16;
    // def_slot.shield: + reduces dmg, - increases dmg (Kommo-o/Lucario/Hariyama)
    // def_slot.vuln_foe low 16: Espathra next-turn +50 dmg taken
    red += def_slot.shield - ((def_slot.vuln_foe & 0xffff) as i16);
    if atk_c.is_ex() { red += def_slot.shield_ex; }
    if team_shield_def > 0 {
        let ok = team_shield_def_type == 255
            || (team_shield_def_type == 254 && def_c.is_ub())
            || (team_shield_def_type == 253 && def_c.stage == 0)
            || (team_shield_def_type < 10 && def_c.has_type(team_shield_def_type));
        if ok { red += team_shield_def; }
    }
    // Defender Tools
    if def_slot.has_tool(10) && def_c.stage == 0 { red += 20; } // Eviolite
    if def_slot.has_tool(11) && def_c.retreat >= 3 { red += 20; } // Heavy Helmet
    if def_slot.has_tool(12) && def_c.has_type(7) { red += 10; } // Steel Apron
    if def_slot.has_tool(13) && def_c.has_type(7) { red += 50; } // Metal Core Barrier

    // Defender side passive reduction abilities
    let mut metal_team_applied = false;
    for k in 0..4 {
        if !ab_active(board, foe, k, stadium, turn) { continue; }
        let dc = board[foe][k].card;
        if dc.ab_op == 11 {
            let amt = (dc.ab_val & 0xff) as i16;
            let mode = (dc.ab_val >> 8) & 0xff;
            let tf = ((dc.ab_val >> 16) & 0xff) as u8;
            match mode {
                0 | 8 => { if k == target { red += amt; } }
                1 => {
                    if tf == 7 {
                        if def_c.has_type(7) && !metal_team_applied { red += amt; metal_team_applied = true; }
                    } else if tf == 255 || def_c.has_type(tf) {
                        red += amt;
                    }
                }
                2 => { if k == 0 { red += amt; } } // Luxray A3a opp active -20
                3 => { if k == target && (atk_c.has_type(1) || atk_c.has_type(2)) { red += amt; } } // Thick Fat
                4 => { if k == target && atk_c.has_type(5) { red += amt; } } // Staraptor vs [F]
                _ => {}
            }
        }
    }
    red
}

#[inline(never)]
fn hit_opponent_bench(
    board: &mut [[Slot; 4]; 2], foe: usize, s: usize, atk_c: &CompactCard,
    amount: i16, ignore: bool, stadium: u8, turn: u8,
    shield: i16, shield_type: u8, rng: &mut Rng32,
) -> i16 {
    if s == 0 || !board[foe][s].occ || amount <= 0 { return 0; }
    let mut dealt = amount;
    if !ignore {
        if bench_dmg_blocked(board, foe, s, true, stadium, turn) { return 0; }
        let enabled = ab_active(board, foe, s, stadium, turn);
        let c = board[foe][s].card;
        if enabled && c.ab_op == 10 && atk_c.is_ex() { return 0; }
        dealt = (amount - target_reduction(board, foe, s, atk_c, stadium, turn, shield, shield_type)).max(0);
        if enabled && dealt > 0 {
            if c.ab_op == 21 && c.ab_val == 1 && board[foe][s].status & ST_DISGUISE_USED == 0 {
                board[foe][s].status |= ST_DISGUISE_USED;
                return 0;
            }
            if (c.ab_op == 21 && c.ab_val == 2) || (c.ab_op == 11 && (c.ab_val >> 8) & 255 == 5) {
                let mut guaranteed = false;
                if rng.flip_coin(&mut guaranteed) {
                    dealt = if c.ab_op == 21 { 0 } else { (dealt - (c.ab_val & 255) as i16).max(0) };
                }
            }
        }
    }
    board[foe][s].hp -= dealt;
    dealt
}

#[inline(never)]
fn calc_passive_dmg_mods(
    board: &[[Slot; 4]; 2],
    cur: usize,
    foe: usize,
    atk_flags: u16,
    raw_d: i16,
    dmg_boost: i16,
    dmg_boost_fire: i16,
    dmg_boost_ex: i16,
    dmg_boost_ex_f: i16,
    named_boost: i16,
    named_boost_h1: i32,
    named_boost_h2: i32,
    named_flags: u8,
    eevee_boost: i16,
    next_team_boost: i16,
    next_team_boost_type: u8,
    points_cur: u8,
    stadium: u8,
    team_shield_def: i16,
    team_shield_def_type: u8,
    turn: u8,
) -> (i16, i16) {
    let atk_slot = board[cur][0];
    let def_slot = board[foe][0];
    let atk_c = atk_slot.card;
    let def_c = def_slot.card;
    let ign_weak = (atk_flags & AF_IGNORE_WEAKNESS) != 0 || (def_slot.occ && (def_slot.status & ST_NO_WEAKNESS) != 0);
    let ign_eff = (atk_flags & AF_IGNORE_EFFECTS) != 0;

    let mut add: i16 = dmg_boost + atk_slot.next_atk_mod + atk_slot.stack_boost;
    if next_team_boost > 0 && (next_team_boost_type == 255 || atk_c.has_type(next_team_boost_type)) {
        add += next_team_boost;
    }
    if dmg_boost_fire > 0 && atk_c.has_type(1) { add += dmg_boost_fire; }
    if def_slot.occ && def_c.is_ex() {
        add += dmg_boost_ex;
        if dmg_boost_ex_f > 0 && atk_c.has_type(5) { add += dmg_boost_ex_f; }
    }
    if named_boost > 0 && atk_c.matches_trn_hashes(named_boost_h1, named_boost_h2) {
        if (named_flags & 2) == 0 || (def_slot.occ && def_c.is_ex()) {
            add += named_boost;
        }
    }
    if eevee_boost > 0 && atk_c.is_eevee_evo() { add += eevee_boost; }

    // Tools on attacker
    if atk_slot.has_tool(16) && atk_c.is_future() { add += 20; } // Future Booster
    if atk_slot.has_tool(17) && atk_c.name_hash == H_PIKACHU_EX { add += 30; } // Light Ball (Pikachu ex)
    if atk_slot.has_tool(18) && atk_c.is_ub() { add += (points_cur as i16) * 10; } // Beastite

    // Attacker side passive damage boost abilities
    for k in 0..4 {
        if !ab_active(board, cur, k, stadium, turn) { continue; }
        let ac = board[cur][k].card;
        if ac.ab_op == 12 {
            let amt = (ac.ab_val & 0xff) as i16;
            let mode = (ac.ab_val >> 8) & 0xff;
            let tf = ((ac.ab_val >> 16) & 0xff) as u8;
            match mode {
                0 => {
                    if ac.ab_cond == 13 {
                        if atk_c.evolves_from_hash == ac.ab_aux { add += amt; }
                    } else if tf == 255 || atk_c.has_type(tf) {
                        add += amt;
                    }
                }
                1 => { if k == 0 { add += amt; } } // Carnivine / Quaquaval
                3 => { if atk_c.has_type(4) || atk_c.has_type(7) { add += amt; } } // Aegislash [P]+[M]
                4 => { if atk_c.stage == 0 { add += amt; } } // Togekiss Cheering Tailwind
                _ => {}
            }
        } else if k == 0 && ac.ab_op == 11 && ((ac.ab_val >> 8) & 0xff) == 8 {
            add += 20; // Falinks +20 attack
        }
    }

    // Stadium attack bonuses
    if stadium == 2 && atk_c.stage == 1 { add += 10; } // Training Area
    if stadium == 5 && atk_c.has_type(5) && def_slot.occ && def_c.is_ex() { add += 20; } // Arena of Antiquity

    // Weakness (+20, or ×2 under Bounded Field stadium == 6 for non-Mega!)
    let is_weak = !ign_weak && def_slot.occ && def_c.weak_code != 255 && atk_c.has_type(def_c.weak_code);
    let weak_b: i16 = if is_weak {
        if stadium == 6 && !atk_c.is_mega() { (raw_d + add).max(0) } else { 20 }
    } else {
        0
    };
    add += weak_b;

    // Damage reductions on defender (bypassed if AF_IGNORE_EFFECTS!)
    let mut red: i16 = atk_slot.weaken;
    if def_slot.occ && !ign_eff {
        red += target_reduction(board, foe, 0, &atk_c, stadium, turn, team_shield_def, team_shield_def_type);
    }
    (add - red, weak_b)
}

#[inline(never)]
fn can_pay_attack(
    board: &[[Slot; 4]; 2],
    cur: usize,
    foe: usize,
    base_cost: u8,
    base_ecost: u32,
    atk_flags: u16,
    barry_disc: i32,
    lib_len_cur: usize,
    hand_len_cur: usize,
    stadium: u8,
    turn: u8,
) -> bool {
    if base_cost == 255 { return false; }
    let act = board[cur][0];
    let c = act.card;
    // Regigigas B3-134 Ancient Seal: needs Regirock, Regice, Registeel on bench
    if ab_active(board, cur, 0, stadium, turn) && c.ab_op == 15 && c.ab_val == 11 {
        let mut r1 = false; let mut r2 = false; let mut r3 = false;
        for s in 1..4 {
            if board[cur][s].occ {
                let nh = board[cur][s].card.name_hash;
                if nh == H_REGIROCK { r1 = true; }
                else if nh == H_REGICE { r2 = true; }
                else if nh == H_REGISTEEL { r3 = true; }
            }
        }
        if !(r1 && r2 && r3) { return false; }
    }
    if (atk_flags & AF_NEED_SWITCHED_IN) != 0 && (act.status & ST_SWITCHED_IN) == 0 { return false; }
    if (atk_flags & AF_DISCARD_HAND_1) != 0 && hand_len_cur < 1 { return false; }
    if (atk_flags & AF_DISCARD_HAND_2) != 0 && hand_len_cur < 2 { return false; }
    if (atk_flags & AF_REQUIRE_HP_OVER_60) != 0 && act.hp <= 60 { return false; }
    if (atk_flags & AF_REQUIRE_LAKE_TRIO) != 0 {
        let mut u = false; let mut a = false;
        for s in 1..4 {
            if board[cur][s].occ {
                if board[cur][s].card.name_hash == H_UXIE { u = true; }
                if board[cur][s].card.name_hash == H_AZELF { a = true; }
            }
        }
        if !(u && a) { return false; }
    }

    let mut need_total = base_cost as i32;
    let mut req_ecost = base_ecost;
    if (atk_flags & AF_COST_1_IF_DAMAGED) != 0 && act.hp < act.max_hp {
        need_total = 1;
        req_ecost = 1u32 << (3 * 4); // 1 [L]
    }
    if (atk_flags & AF_COST_1_IF_DECK_EMPTY) != 0 && lib_len_cur == 0 {
        need_total = 1;
        req_ecost = 1u32 << (2 * 4); // 1 [W]
    }

    let mut colored_sum = e_sum_typed(req_ecost);
    let mut c_need = (need_total - colored_sum).max(0);

    // Own cost reductions (Cherubi -1 [G], Iron Valiant Future -1 [C], Barry -2 [C])
    for k in 0..4 {
        if ab_active(board, cur, k, stadium, turn) && board[cur][k].card.ab_op == 15 && (board[cur][k].card.ab_val & 0xff) == 4 {
            let sub = (board[cur][k].card.ab_val >> 8) & 0xff;
            if sub == 1 && c.is_future() {
                c_need = (c_need - 1).max(0);
            } else if sub == 0 && k == 0 {
                let red_t = board[cur][k].card.ab_trn_etype as u32;
                if red_t < 8 {
                    let cur_r = e_cnt(req_ecost, red_t);
                    if cur_r > 0 {
                        let sh = red_t * 4;
                        req_ecost = (req_ecost & !(15u32 << sh)) | (((cur_r - 1) as u32) << sh);
                        colored_sum -= 1;
                    }
                } else {
                    c_need = (c_need - 1).max(0);
                }
            }
        }
    }
    c_need = (c_need - barry_disc).max(0);

    // Opponent cost tax (always adds [C] cost!)
    c_need += act.cost_tax as i32;
    if board[foe][0].occ && ab_active(board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 15 && board[foe][0].card.ab_val == 5 {
        c_need += 1;
    }

    // Strict per-type colored energy verification
    for t in 0..8u32 {
        let req_t = e_cnt(req_ecost, t);
        if req_t > 0 && eff_typed_energy(board, cur, 0, t, stadium, turn) < req_t {
            return false;
        }
    }
    eff_energy(board, cur, 0, stadium, turn) >= colored_sum + c_need
}

#[inline(never)]
fn eval_cond_op7(
    cond_id: i32,
    extra: i32,
    aux: u16,
    board: &[[Slot; 4]; 2],
    cur: usize,
    foe: usize,
    atk_cost: u8,
    atk_ecost: u32,
    atk_eff_etype: u8,
    supporter_used: bool,
    ko_last_turn: &[u16; 2],
    points: &[u8; 2],
    hand_len: &[usize; 2],
    sweets_used_last: &[u8; 2],
    disc_quick_grow: &[u8; 2],
    disc_volbeat: &[u8; 2],
    stadium: u8,
    turn: u8,
) -> bool {
    let act = board[cur][0];
    let foe_s = board[foe][0];
    match cond_id {
        0 => {
            if eff_energy(board, cur, 0, stadium, turn) < (atk_cost as i32) + extra { return false; }
            if (atk_eff_etype as u32) < 8 {
                let et = atk_eff_etype as u32;
                let req_et = e_cnt(atk_ecost, et);
                eff_typed_energy(board, cur, 0, et, stadium, turn) >= req_et + extra
            } else {
                true
            }
        }
        1 => foe_s.occ && foe_s.hp < foe_s.max_hp,
        2 | 3 => act.hp < act.max_hp,
        4 => act.hp >= act.max_hp,
        5 => act.hp <= extra as i16,
        6 => {
            for s in 1..4 { if board[cur][s].occ && board[cur][s].hp < board[cur][s].max_hp { return true; } }
            false
        }
        7 => foe_s.occ && (foe_s.status & ST_SPECIAL_MASK) != 0,
        8 => foe_s.occ && (foe_s.status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) != 0,
        9 => foe_s.occ && (foe_s.status & ST_BURN) != 0,
        10 => foe_s.occ && (foe_s.status & (ST_SLEEP | ST_DEEP_SLEEP)) != 0,
        11 => foe_s.occ && (foe_s.status & ST_CONFUSE) != 0,
        12 => foe_s.occ && foe_s.card.is_ex(),
        13 => foe_s.occ && foe_s.card.stage == 0,
        14 => foe_s.occ && foe_s.card.stage > 0,
        15 => foe_s.occ && foe_s.card.ab_op != 0 && (foe_s.status & ST_NO_ABILITY) == 0 && !(foe_s.card.stage == 0 && basic_ab_blocked(board)),
        16 => foe_s.occ && foe_s.tool_count() > 0,
        17 => act.tool_count() > 0,
        18 => if extra > 0 { (ko_last_turn[cur] & (1u16 << ((extra - 1) as u16))) != 0 } else { ko_last_turn[cur] != 0 },
        19 => supporter_used,
        20 => foe_s.occ && foe_s.hp > act.hp,
        21 => foe_s.occ && foe_s.hp < act.hp,
        22 => (act.status & ST_SWITCHED_IN) != 0,
        23 => act.card.stage > 0 && act.turn_placed == turn,
        24 => (act.status & ST_HAS_ATTACKED) == 0,
        25 => stadium != 0,
        26 => eff_energy(board, cur, 0, stadium, turn) + (if foe_s.occ { eff_energy(board, foe, 0, stadium, turn) } else { 0 }) >= extra,
        27 => {
            let mut tot = 0i32;
            for s in 0..4 {
                if board[cur][s].occ {
                    if (atk_eff_etype as u32) < 8 { tot += eff_typed_energy(board, cur, s, atk_eff_etype as u32, stadium, turn); }
                    else { tot += eff_energy(board, cur, s, stadium, turn); }
                }
            }
            tot >= extra
        }
        28 => foe_s.occ && eff_energy(board, cur, 0, stadium, turn) > eff_energy(board, foe, 0, stadium, turn),
        29 => foe_s.occ && eff_energy(board, cur, 0, stadium, turn) == eff_energy(board, foe, 0, stadium, turn),
        30 => foe_s.occ && (e_type_mask(act.e_pack) & e_type_mask(foe_s.e_pack)) != 0,
        31 => match extra {
            0 => hand_len[cur] == 1 || hand_len[cur] == 3 || hand_len[cur] == 5,
            1 => hand_len[cur] == 2 || hand_len[cur] == 4 || hand_len[cur] == 6,
            2 => hand_len[foe] == 2 || hand_len[foe] == 4 || hand_len[foe] == 6,
            _ => hand_len[cur] == hand_len[foe],
        },
        32 => {
            let t1 = (extra & 0xf) as u8;
            let t2 = ((extra >> 4) & 0xf) as u8;
            if t2 == 14 {
                for s in 0..4 { if board[foe][s].occ && board[foe][s].card.has_type(t1) { return true; } }
                false
            } else {
                foe_s.occ && (foe_s.card.has_type(t1) || (t2 < 10 && foe_s.card.has_type(t2)))
            }
        }
        33 => match extra {
            0 => {
                for s in 1..4 { if board[cur][s].occ && board[cur][s].card.name_hash == aux { return true; } }
                false
            }
            1 => {
                for s in 1..4 { if board[cur][s].occ && board[cur][s].card.stage == 2 { return true; } }
                false
            }
            2 => foe_s.occ && foe_s.card.name_hash == aux,
            3 => foe_s.occ && foe_s.card.is_team_rocket(),
            4 => count_bench(&board[cur]) < count_bench(&board[foe]),
            _ => false,
        },
        34 => sweets_used_last[cur] != 0,
        35 => if extra == 0 { points[cur] == 0 } else { points[foe] == 1 },
        36 => {
            for s in 1..4 {
                if board[cur][s].occ && board[cur][s].card.stage == 0 && board[cur][s].card.has_type(0) { return true; }
            }
            false
        }
        37 => (act.status & ST_DAMAGED_LAST) != 0,
        38 => false, // evaluated live on attack (discards top card)
        39 => if extra == 1 { disc_volbeat[cur] != 0 } else { disc_quick_grow[cur] != 0 },
        40 => {
            if extra >= 20 {
                // Grafaiai (20 + N): distinct energy types across ALL own Pokémon in play
                let mut m = 0u32;
                for s in 0..4 { if board[cur][s].occ { m |= e_type_mask(board[cur][s].e_pack); } }
                (m.count_ones() as i32) >= (extra - 20)
            } else if extra >= 10 {
                e_cnt(act.e_pack, (extra - 10) as u32) > 0
            } else {
                // Altaria (1..9): distinct energy types on THIS Pokémon (Active)
                e_distinct_types(act.e_pack) >= extra
            }
        }
        _ => false,
    }
}

#[inline(never)]
fn eval_count_op6(
    sub: i32,
    extra: i32,
    aux: u16,
    atk_eff_etype: u8,
    board: &[[Slot; 4]; 2],
    cur: usize,
    foe: usize,
    hands: &[[CompactCard; 12]; 2],
    hand_len: &[usize; 2],
    libs: &[[CompactCard; 20]; 2],
    lib_len: &[usize; 2],
    points: &[u8; 2],
    pts_last_turn: &[u8; 2],
    ko_count: &[u8; 2],
    sweets_total: &[u8; 2],
    disc_poke: &[u8; 2],
    disc_poke_p: &[u8; 2],
    disc_item: &[u8; 2],
    disc_supp: &[u8; 2],
    stadium: u8,
    turn: u8,
) -> i32 {
    match sub {
        0 => count_bench(&board[cur]),
        1 => count_bench(&board[foe]),
        2 => count_bench(&board[cur]) + count_bench(&board[foe]),
        3 => {
            let mut n = 0;
            for s in 1..4 { if board[cur][s].occ && board[cur][s].card.has_type(extra as u8) { n += 1; } }
            n
        }
        4 => {
            let mut n = 0;
            for s in 1..4 { if board[cur][s].occ && board[cur][s].card.stage > 0 { n += 1; } }
            n
        }
        5 => {
            if (atk_eff_etype as u32) < 8 { eff_typed_energy(board, cur, 0, atk_eff_etype as u32, stadium, turn) }
            else { eff_energy(board, cur, 0, stadium, turn) }
        }
        6 => {
            let mut n = 0;
            for s in 0..4 {
                if board[cur][s].occ {
                    if extra < 8 { n += eff_typed_energy(board, cur, s, extra as u32, stadium, turn); }
                    else { n += eff_energy(board, cur, s, stadium, turn); }
                }
            }
            n
        }
        7 => if board[foe][0].occ { eff_energy(board, foe, 0, stadium, turn) } else { 0 },
        8 => {
            let mut n = 0;
            for s in 0..4 { if board[foe][s].occ { n += eff_energy(board, foe, s, stadium, turn); } }
            n
        }
        9 => if board[foe][0].occ { eff_retreat_cost(board, foe, stadium, turn, 0) } else { 0 },
        10 => points[cur] as i32,
        11 => points[foe] as i32,
        12 => ko_count[cur] as i32,
        13 => pts_last_turn[foe] as i32,
        14 => {
            let mut n = 0;
            for s in 0..4 { if board[cur][s].occ { n += board[cur][s].tool_count(); } }
            n
        }
        15 => hand_len[cur] as i32,
        16 => if extra == 4 { disc_poke_p[cur] as i32 } else { disc_poke[cur] as i32 },
        17 => disc_item[cur] as i32,
        18 => disc_supp[cur] as i32,
        19 => {
            let mut n = 0;
            for i in 0..lib_len[foe] { if libs[foe][i].is_pokemon == 0 { n += 1; } }
            n
        }
        20 => {
            let mut n = 0;
            let blk_b = basic_ab_blocked(board);
            for s in 0..4 {
                if board[foe][s].occ && board[foe][s].card.ab_op != 0 && (board[foe][s].status & ST_NO_ABILITY) == 0 && !(board[foe][s].card.stage == 0 && blk_b) { n += 1; }
            }
            n
        }
        21 => {
            if !board[foe][0].occ { 0 } else {
                let st = board[foe][0].status;
                let mut n = 0;
                if (st & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) != 0 { n += 1; }
                if (st & ST_BURN) != 0 { n += 1; }
                if (st & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE)) != 0 { n += 1; }
                n
            }
        }
        22 => sweets_total[cur] as i32,
        23 => {
            let mut n = 0;
            for s in 0..4 { if board[cur][s].occ && board[cur][s].card.has_puppy() { n += 1; } }
            for hi in 0..hand_len[cur] { if hands[cur][hi].has_puppy() { n += 1; } }
            n
        }
        24 => {
            let mut n = 0;
            for s in 1..4 {
                if board[cur][s].occ {
                    let nh = board[cur][s].card.name_hash;
                    if extra == 1 {
                        if nh == H_WISHIWASHI || nh == H_WISHIWASHI_EX { n += 1; }
                    } else if nh == aux { n += 1; }
                }
            }
            n
        }
        25 => e_distinct_types(board[cur][0].e_pack),
        26 => e_cnt(board[cur][0].e_pack, 1) + e_cnt(board[cur][0].e_pack, 3),
        27 => {
            let mut n = 0;
            for hi in 0..hand_len[cur] { if hands[cur][hi].is_tool() { n += 1; } }
            n.min(2)
        }
        28 => {
            let mut n = 0;
            for s in 1..4 { if board[cur][s].occ && board[cur][s].card.has_type(2) { n += 1; } }
            n
        }
        29 => {
            let mut n = 0;
            for hi in 0..hand_len[cur] { if hands[cur][hi].name_hash == H_SWEET_HONEY { n += 1; } }
            n
        }
        30 => {
            let top_n = (extra & 0xf) as usize;
            let filt = (extra >> 4) & 0xf;
            let lim = top_n.min(lib_len[cur]);
            let mut n = 0;
            for k in 0..lim {
                let c = libs[cur][lib_len[cur] - 1 - k];
                if filt == 1 {
                    if c.is_pokemon == 1 && c.is_team_rocket() { n += 1; }
                } else if c.is_pokemon == 1 && c.retreat >= 3 { n += 1; }
            }
            n
        }
        31 => (board[cur][0].max_hp - board[cur][0].hp).max(0) as i32,
        32 => board[cur][0].hp.max(0) as i32,
        33 => -(board[cur][0].max_hp - board[cur][0].hp).max(0) as i32,
        34 => {
            let mut n = 0;
            for hi in 0..hand_len[foe] {
                let hc = hands[foe][hi];
                if hc.is_pokemon == 0 || hc.is_fossil() { n += 1; }
            }
            n
        }
        _ => 0,
    }
}

#[inline(never)]
fn eval_live_attack_dmg_v3(
    board: &[[Slot; 4]; 2],
    cur: usize,
    foe: usize,
    cost: u8,
    ecost: u32,
    eff_etype: u8,
    base_dmg: i16,
    op1: u8,
    val1: i32,
    aux: u16,
    hands: &[[CompactCard; 12]; 2],
    hand_len: &[usize; 2],
    libs: &[[CompactCard; 20]; 2],
    lib_len: &[usize; 2],
    supporter_used: bool,
    ko_last_turn: &[u16; 2],
    points: &[u8; 2],
    pts_last_turn: &[u8; 2],
    ko_count: &[u8; 2],
    sweets_used_last: &[u8; 2],
    sweets_total: &[u8; 2],
    disc_poke: &[u8; 2],
    disc_poke_p: &[u8; 2],
    disc_item: &[u8; 2],
    disc_supp: &[u8; 2],
    disc_quick_grow: &[u8; 2],
    disc_volbeat: &[u8; 2],
    stadium: u8,
    turn: u8,
) -> (i16, bool) {
    let b0 = val1 & 0xff;
    let b1 = (val1 >> 8) & 0xff;
    let b2 = (val1 >> 16) & 0xff;
    let scale_e = if (eff_etype as u32) < 8 {
        eff_typed_energy(board, cur, 0, eff_etype as u32, stadium, turn)
    } else {
        eff_energy(board, cur, 0, stadium, turn)
    };
    match op1 {
        3 => {
            if b0 == 3 { (base_dmg + (b1 as i16) / 2, false) }
            else if b0 == 4 { (35, false) }
            else { (base_dmg / 2, false) }
        }
        4 => {
            if (b2 & 32) != 0 { (base_dmg + ((b1 * scale_e.min(3)) / 2) as i16, false) }
            else if (b2 & 8) != 0 { (((scale_e * b1) / 2) as i16, false) }
            else if (b2 & 2) != 0 { ((((1 + count_bench(&board[cur])) * b1) / 2) as i16, false) }
            else if (b2 & 4) != 0 {
                let mut n = 0;
                for s in 0..4 {
                    if board[cur][s].occ && (board[cur][s].card.name_hash == H_TANDEMAUS || board[cur][s].card.name_hash == H_MAUSHOLD) { n += 1; }
                }
                (((n * b1) / 2) as i16, false)
            } else {
                let mut n = if b0 == 99 { 2 } else { b0 };
                if (b2 & 1) != 0 && board[cur][0].has_tool(24) { n = 4; }
                if (b2 & 16) != 0 {
                    for s in 0..4 { if board[cur][s].occ && board[cur][s].card.name_hash == H_RABOOT { n += 3; } }
                }
                (((b1 * n) / 2) as i16, false)
            }
        }
        5 => {
            if b0 == 97 { (base_dmg + 45, false) }
            else if b0 == 98 { (base_dmg + (b1 / 4) as i16, false) }
            else if b0 == 99 { (base_dmg + b1 as i16, false) }
            else if b2 == 2 { (base_dmg + ((scale_e * b1) / 2) as i16, false) }
            else if b2 == 3 { (base_dmg, false) }
            else { (base_dmg + ((b1 * b0) / 2) as i16, false) }
        }
        6 => {
            let cnt = eval_count_op6(b0, b2, aux, eff_etype, board, cur, foe, hands, hand_len, libs, lib_len, points, pts_last_turn, ko_count, sweets_total, disc_poke, disc_poke_p, disc_item, disc_supp, stadium, turn);
            if b0 == 33 { ((base_dmg as i32 + cnt).max(0) as i16, false) }
            else { (base_dmg + (cnt * b1) as i16, false) }
        }
        7 => {
            let ok = eval_cond_op7(b0, b2, aux, board, cur, foe, cost, ecost, eff_etype, supporter_used, ko_last_turn, points, hand_len, sweets_used_last, disc_quick_grow, disc_volbeat, stadium, turn);
            if b0 == 3 { (if ok { (base_dmg - b1 as i16).max(0) } else { base_dmg }, false) }
            else { (base_dmg + if ok { b1 as i16 } else { 0 }, false) }
        }
        8 => {
            if b0 == 2 || b0 == 3 || b0 == 4 || b0 == 6 || b0 == 8 || b0 == 10 || b0 == 11 || b0 == 12 || b0 == 14 {
                let est = if b0 == 8 { b1 * (if b2 == 99 { scale_e } else { b2.max(1) }) }
                else if b0 == 11 {
                    let mut me = 0;
                    for s in 0..4 { if board[foe][s].occ && (board[foe][s].energy as i32) > me { me = board[foe][s].energy as i32; } }
                    me * b1
                }
                else if b0 == 12 { if b2 == 1 || b2 == 3 { 140 } else { b1 } }
                else if b0 == 14 { b1 * 2 }
                else { b1 };
                (est as i16, true)
            } else {
                (base_dmg, false)
            }
        }
        19 => {
            if b0 == 8 { (base_dmg + b1 as i16, false) } else { (base_dmg, base_dmg == 0) }
        }
        20 => {
            let fhp = if board[foe][0].occ { board[foe][0].hp } else { 100 };
            if b0 == 1 { (fhp, true) }
            else if b0 == 2 || b0 == 3 { (fhp / 2, true) }
            else if b0 == 4 || b0 == 5 { (fhp / 2, true) }
            else { (70, true) }
        }
        _ => (base_dmg, base_dmg == 0 && op1 != 0),
    }
}

#[derive(Default)]
struct DiscState {
    cards: [[CompactCard; 20]; 2],
    len: [usize; 2],
    e_pack: [u32; 2],
    e_c: [u8; 2],
    poke: [u8; 2],
    poke_p: [u8; 2],
    item: [u8; 2],
    supp: [u8; 2],
    tool: [u8; 2],
    basic_w: [u8; 2],
    basic_any: [u8; 2],
    quick_grow: [u8; 2],
    volbeat: [u8; 2],
    no_points_turn: [u8; 2],
}

#[inline(always)]
fn check_winner_tiebreak(points: &[u8; 2], board: &[[Slot; 4]; 2]) -> u8 {
    let p0_pts = points[0] >= 3;
    let p0_wipe = !board[1][0].occ;
    let p1_pts = points[1] >= 3;
    let p1_wipe = !board[0][0].occ;
    let p0_won = p0_pts || p0_wipe;
    let p1_won = p1_pts || p1_wipe;
    if p0_won && p1_won {
        let c0 = (p0_pts as u8) + (p0_wipe as u8);
        let c1 = (p1_pts as u8) + (p1_wipe as u8);
        if c0 > c1 { return 1; }
        if c1 > c0 { return 0; }
        return 2;
    }
    if p0_won { return 1; }
    if p1_won { return 0; }
    255
}

#[inline(never)]
fn record_discard_card(c: &CompactCard, p: usize, ds: &mut DiscState) {
    if ds.len[p] < 20 {
        ds.cards[p][ds.len[p]] = *c;
        ds.len[p] += 1;
    }
    if c.is_pokemon == 1 && !c.is_fossil() {
        ds.poke[p] = ds.poke[p].saturating_add(1);
        if c.has_type(4) { ds.poke_p[p] = ds.poke_p[p].saturating_add(1); }
        if c.stage == 0 {
            ds.basic_any[p] = ds.basic_any[p].saturating_add(1);
            if c.has_type(2) { ds.basic_w[p] = ds.basic_w[p].saturating_add(1); }
        }
        if c.name_hash == H_VOLBEAT { ds.volbeat[p] = 1; }
    } else if c.is_pokemon == 0 {
        if c.is_item() {
            ds.item[p] = ds.item[p].saturating_add(1);
            if c.trn_kind == 6 && c.trn_sub == 2 && c.trn_val == 0 { ds.quick_grow[p] = 1; }
        } else if c.is_supporter() {
            ds.supp[p] = ds.supp[p].saturating_add(1);
        } else if c.is_tool() {
            ds.tool[p] = ds.tool[p].saturating_add(1);
        }
    }
}

#[inline(never)]
fn has_discard_match(ds: &DiscState, p: usize, mode: u8, exclude_hash: u16) -> bool {
    // mode: 0=Basic non-fossil, 1=Basic [W], 2=Any [W] poke, 3=Item (excl hash), 4=Tool, 5=Supporter
    for i in 0..ds.len[p] {
        let c = ds.cards[p][i];
        let ok = match mode {
            0 => c.is_pokemon == 1 && c.stage == 0 && !c.is_fossil(),
            1 => c.is_pokemon == 1 && c.stage == 0 && !c.is_fossil() && c.has_type(2),
            2 => c.is_pokemon == 1 && !c.is_fossil() && c.has_type(2),
            3 => c.is_pokemon == 0 && c.is_item() && (exclude_hash == 0 || c.name_hash != exclude_hash),
            4 => c.is_pokemon == 0 && c.is_tool(),
            5 => c.is_pokemon == 0 && c.is_supporter(),
            6 => true,
            _ => false,
        };
        if ok { return true; }
    }
    false
}

#[inline(never)]
fn recover_discard_card(ds: &mut DiscState, p: usize, mode: u8, exclude_hash: u16, rng: &mut Rng32) -> Option<CompactCard> {
    let mut match_pos = 20usize;
    let mut matches = 0u32;
    for i in 0..ds.len[p] {
        let c = ds.cards[p][i];
        let ok = match mode {
            0 => c.is_pokemon == 1 && c.stage == 0 && !c.is_fossil(),
            1 => c.is_pokemon == 1 && c.stage == 0 && !c.is_fossil() && c.has_type(2),
            2 => c.is_pokemon == 1 && !c.is_fossil() && c.has_type(2),
            3 => c.is_pokemon == 0 && c.is_item() && (exclude_hash == 0 || c.name_hash != exclude_hash),
            4 => c.is_pokemon == 0 && c.is_tool(),
            5 => c.is_pokemon == 0 && c.is_supporter(),
            6 => true,
            _ => false,
        };
        if ok {
            matches += 1;
            if (rng.next_u32() % matches) == 0 { match_pos = i; }
        }
    }
    if match_pos < ds.len[p] {
        let found = ds.cards[p][match_pos];
        ds.len[p] -= 1;
        ds.cards[p][match_pos] = ds.cards[p][ds.len[p]];
        if found.is_pokemon == 1 && !found.is_fossil() {
            ds.poke[p] = ds.poke[p].saturating_sub(1);
            if found.has_type(4) { ds.poke_p[p] = ds.poke_p[p].saturating_sub(1); }
            if found.stage == 0 {
                ds.basic_any[p] = ds.basic_any[p].saturating_sub(1);
                if found.has_type(2) { ds.basic_w[p] = ds.basic_w[p].saturating_sub(1); }
            }
        } else if found.is_pokemon == 0 {
            if found.is_item() { ds.item[p] = ds.item[p].saturating_sub(1); }
            else if found.is_supporter() { ds.supp[p] = ds.supp[p].saturating_sub(1); }
            else if found.is_tool() { ds.tool[p] = ds.tool[p].saturating_sub(1); }
        }
        Some(found)
    } else {
        None
    }
}

#[inline(never)]
fn handle_active_ko(
    victim: usize,
    winner: usize,
    by_attack: bool,
    extra_point: u8,
    stadium: u8,
    turn: u8,
    board: &mut [[Slot; 4]; 2],
    points: &mut [u8; 2],
    pts_last_turn: &mut [u8; 2],
    ko_count: &mut [u8; 2],
    ko_last_turn: &mut [u16; 2],
    libs: &mut [[CompactCard; 20]; 2],
    lib_len: &mut [usize; 2],
    hands: &mut [[CompactCard; 12]; 2],
    hand_len: &mut [usize; 2],
    ds: &mut DiscState,
    rng: &mut Rng32,
) -> (bool, i16, bool) {
    // Returns (was_ko, attacker_recoil, attacker_insta_ko_cursola)
    if !board[victim][0].occ || board[victim][0].hp > 0 { return (false, 0, false); }
    let mut v_slot = board[victim][0];
    let v_card = v_slot.card;

    // 1. Survive at 10 HP: Hala (ST_SURVIVE_10) or Conkeldurr Guts (ab_op=13, mode=8)
    if by_attack {
        if (v_slot.status & ST_SURVIVE_10) != 0 {
            board[victim][0].hp = 10;
            board[victim][0].status &= !ST_SURVIVE_10;
            return (false, 0, false);
        }
        if ab_active(board, victim, 0, stadium, turn) && v_card.ab_op == 13 && ((v_card.ab_val >> 8) & 0xff) == 8 {
            let mut dh = false;
            if rng.flip_coin(&mut dh) {
                board[victim][0].hp = 10;
                return (false, 0, false);
            }
        }
    }

    // 2. On-KO Abilities & Tools
    let mut rec_dmg: i16 = 0;
    let mut cursola_ko = false;
    let mut zero_pts = false;
    if ab_active(board, victim, 0, stadium, turn) && v_card.ab_op == 13 {
        let amt = (v_card.ab_val & 0xff) as i16;
        let mode = (v_card.ab_val >> 8) & 0xff;
        if mode == 6 {
            let mut dh = false;
            if rng.flip_coin(&mut dh) { zero_pts = true; }
        } else if by_attack {
            match mode {
                3 => { rec_dmg = amt; }
                4 => {
                    for s in 0..4 {
                        if board[winner][s].occ && !bench_dmg_blocked(board, winner, s, false, stadium, turn) {
                            board[winner][s].hp -= 10;
                        }
                    }
                }
                5 => {
                    // Passimian ex: move all [F] energy to 1 Bench
                    let prom = best_bench_promote(&board[victim]);
                    let f_cnt = e_cnt(v_slot.e_pack, 5);
                    if prom < 4 && f_cnt > 0 {
                        slot_rem_typed_e(&mut v_slot, 5, f_cnt);
                        slot_add_e(&mut board[victim][prom], 5, f_cnt);
                    }
                }
                7 => {
                    let mut dh = false;
                    if rng.flip_coin(&mut dh) { cursola_ko = true; }
                }
                _ => {}
            }
        }
    }

    // Tool: Electrical Cord (tool 25) -> move up to 2 [L] energy to bench
    if by_attack && v_slot.has_tool(25) && v_card.has_type(3) {
        let mut left = e_cnt(v_slot.e_pack, 3).min(2);
        for s in 1..4 {
            if left <= 0 { break; }
            if board[victim][s].occ {
                slot_rem_typed_e(&mut v_slot, 3, 1);
                slot_add_e(&mut board[victim][s], 3, 1);
                left -= 1;
            }
        }
    }
    let had_lucky_egg = by_attack && v_slot.has_tool(23);
    let had_rescue_scarf = by_attack && v_slot.has_tool(27);
    record_disc_slot_all_e(&mut ds.e_pack, &mut ds.e_c, victim, &v_slot);

    let gained = if zero_pts || ds.no_points_turn[winner] == turn { 0 } else { v_card.prize.saturating_add(extra_point) };
    points[winner] = points[winner].saturating_add(gained);
    pts_last_turn[winner] = pts_last_turn[winner].saturating_add(gained);
    ko_count[victim] = ko_count[victim].saturating_add(1);
    if by_attack {
        ko_last_turn[victim] |= 1u16 << 15;
        if v_card.type_code < 10 { ko_last_turn[victim] |= 1u16 << v_card.type_code; }
        if v_card.type2_code < 10 { ko_last_turn[victim] |= 1u16 << v_card.type2_code; }
    }

    if had_rescue_scarf && hand_len[victim] < 12 {
        hands[victim][hand_len[victim]] = v_card;
        hand_len[victim] += 1;
    } else if !v_card.is_fossil() {
        record_discard_card(&v_card, victim, ds);
    }
    if v_slot.tool != 0 { record_discard_card(&v_slot.tool_card, victim, ds); }
    if v_slot.tool2 != 0 { record_discard_card(&v_slot.tool2_card, victim, ds); }

    // Attacker Lucky Mittens (tool 24): draw 1 on KO
    if by_attack && board[winner][0].occ && board[winner][0].has_tool(24) {
        draw_one(libs, lib_len, hands, hand_len, winner);
    }
    // Attacker Zoroark A4a-050 (ab_op=21, val=3): KO opp -> invuln next turn!
    if by_attack && board[winner][0].occ && ab_active(board, winner, 0, stadium, turn) && board[winner][0].card.ab_op == 21 && board[winner][0].card.ab_val == 3 {
        board[winner][0].status |= ST_INVULN;
    }

    board[victim][0] = Slot::default();
    let prom = best_bench_promote(&board[victim]);
    if prom < 4 {
        board[victim].swap(0, prom);
        board[victim][0].status &= !ST_HAS_ATTACKED;
    }
    sync_team_hp(board, victim, stadium, turn);
    cure_status_immunity_team(board, victim, stadium, turn);
    if had_lucky_egg {
        while hand_len[victim] < 5 && lib_len[victim] > 0 {
            draw_one(libs, lib_len, hands, hand_len, victim);
        }
    }
    (true, rec_dmg, cursola_ko)
}

#[inline(never)]
fn handle_bench_ko(
    victim: usize,
    winner: usize,
    slot_s: usize,
    by_attack: bool,
    stadium: u8,
    turn: u8,
    board: &mut [[Slot; 4]; 2],
    points: &mut [u8; 2],
    pts_last_turn: &mut [u8; 2],
    ko_count: &mut [u8; 2],
    ko_last_turn: &mut [u16; 2],
    libs: &mut [[CompactCard; 20]; 2],
    lib_len: &mut [usize; 2],
    hands: &mut [[CompactCard; 12]; 2],
    hand_len: &mut [usize; 2],
    ds: &mut DiscState,
    rng: &mut Rng32,
) -> bool {
    if !board[victim][slot_s].occ || board[victim][slot_s].hp > 0 { return false; }
    let v_slot = board[victim][slot_s];
    let v_card = v_slot.card;
    let mut zero_pts = false;
    if ab_active(board, victim, slot_s, stadium, turn) && v_card.ab_op == 13 && ((v_card.ab_val >> 8) & 0xff) == 6 {
        let mut dh = false;
        if rng.flip_coin(&mut dh) { zero_pts = true; }
    }
    record_disc_slot_all_e(&mut ds.e_pack, &mut ds.e_c, victim, &v_slot);
    let gained = if zero_pts || ds.no_points_turn[winner] == turn { 0 } else { v_card.prize };
    points[winner] = points[winner].saturating_add(gained);
    pts_last_turn[winner] = pts_last_turn[winner].saturating_add(gained);
    ko_count[victim] = ko_count[victim].saturating_add(1);
    if by_attack {
        ko_last_turn[victim] |= 1u16 << 15;
        if v_card.type_code < 10 { ko_last_turn[victim] |= 1u16 << v_card.type_code; }
        if v_card.type2_code < 10 { ko_last_turn[victim] |= 1u16 << v_card.type2_code; }
    }
    if by_attack && v_slot.has_tool(27) && hand_len[victim] < 12 {
        hands[victim][hand_len[victim]] = v_card;
        hand_len[victim] += 1;
    } else if !v_card.is_fossil() {
        record_discard_card(&v_card, victim, ds);
    }
    if v_slot.tool != 0 { record_discard_card(&v_slot.tool_card, victim, ds); }
    if v_slot.tool2 != 0 { record_discard_card(&v_slot.tool2_card, victim, ds); }
    if by_attack && board[winner][0].occ && board[winner][0].has_tool(24) {
        draw_one(libs, lib_len, hands, hand_len, winner);
    }
    if by_attack && v_slot.has_tool(23) {
        while hand_len[victim] < 5 && lib_len[victim] > 0 {
            draw_one(libs, lib_len, hands, hand_len, victim);
        }
    }
    board[victim][slot_s] = Slot::default();
    sync_team_hp(board, victim, stadium, turn);
    true
}

#[inline(never)]
fn exec_on_evolve_ab5(
    c: &CompactCard,
    cur: usize,
    foe: usize,
    slot_s: usize,
    stadium: u8,
    turn: u8,
    heal_blocked: bool,
    guaranteed_heads: &mut bool,
    board: &mut [[Slot; 4]; 2],
    points: &mut [u8; 2],
    pts_last_turn: &mut [u8; 2],
    ko_count: &mut [u8; 2],
    ko_last_turn: &mut [u16; 2],
    libs: &mut [[CompactCard; 20]; 2],
    lib_len: &mut [usize; 2],
    hands: &mut [[CompactCard; 12]; 2],
    hand_len: &mut [usize; 2],
    ds: &mut DiscState,
    rng: &mut Rng32,
) -> i32 {
    if c.ab_op != 5 { return 0; }
    match c.ab_val {
        1 => {
            if board[cur][0].occ && board[cur][0].card.has_type(1) {
                slot_add_e(&mut board[cur][0], c.ab_trn_etype as u32, 1);
                cure_status_immunity_team(board, cur, stadium, turn);
            }
        }
        2 => {
            draw_one(libs, lib_len, hands, hand_len, cur);
            draw_one(libs, lib_len, hands, hand_len, cur);
        }
        3 => {
            for bs in 1..4 {
                if !board[cur][bs].occ {
                    for li in 0..lib_len[cur] {
                        if libs[cur][li].is_pokemon == 1 && libs[cur][li].stage == 1 && libs[cur][li].evo_group == c.evo_group {
                            let clone_c = libs[cur][li];
                            lib_len[cur] -= 1;
                            libs[cur][li] = libs[cur][lib_len[cur]];
                            board[cur][bs] = Slot { occ: true, card: clone_c, hp: clone_c.hp, max_hp: clone_c.hp, turn_placed: turn, ..Slot::default() };
                            sync_team_hp(board, cur, stadium, turn);
                            break;
                        }
                    }
                    break;
                }
            }
        }
        4 | 5 => {
            let d_amt = if c.ab_val == 5 { 30 } else { 20 };
            if board[foe][0].occ {
                board[foe][0].hp -= d_amt;
                handle_active_ko(foe, cur, false, 0, stadium, turn, board, points, pts_last_turn, ko_count, ko_last_turn, libs, lib_len, hands, hand_len, ds, rng);
            }
        }
        6 => {
            shuffle_hand_into_deck(libs, lib_len, hands, hand_len, foe, rng);
            let want = (3usize.saturating_sub(points[foe] as usize)).max(1);
            for _ in 0..want { draw_one(libs, lib_len, hands, hand_len, foe); }
        }
        7 => {
            // Galarian Perrserker: recover up to 2 random Tools from discard
            for _ in 0..2 {
                if hand_len[cur] >= 12 { break; }
                if let Some(tc) = recover_discard_card(ds, cur, 4, 0, rng) {
                    hands[cur][hand_len[cur]] = tc;
                    hand_len[cur] += 1;
                } else { break; }
            }
        }
        8 => { if board[foe][0].occ && rng.flip_coin(guaranteed_heads) { apply_status(board, foe, 0, ST_PARALYZE, stadium, turn, false); } }
        9 => {
            // Raticate: look at top 4, take all Items, shuffle remaining back into deck
            let lim = 4usize.min(lib_len[cur]);
            let mut kept = [CompactCard::default(); 4];
            let mut kn = 0usize;
            for _ in 0..lim {
                lib_len[cur] -= 1;
                let top = libs[cur][lib_len[cur]];
                if top.is_item() && hand_len[cur] < 12 {
                    hands[cur][hand_len[cur]] = top;
                    hand_len[cur] += 1;
                } else {
                    kept[kn] = top;
                    kn += 1;
                }
            }
            for k in 0..kn {
                if lib_len[cur] < 20 { libs[cur][lib_len[cur]] = kept[k]; lib_len[cur] += 1; }
            }
            shuffle_deck(libs, lib_len, cur, rng);
        }
        10 => {
            if board[foe][0].occ && board[foe][0].energy > 0 {
                slot_rem_rand_e_disc(&mut board[foe][0], 1, rng, &mut ds.e_pack, &mut ds.e_c, foe);
            }
        }
        11 => {
            // Delcatty: recover 1 Supporter from discard
            if hand_len[cur] < 12 {
                if let Some(sc) = recover_discard_card(ds, cur, 5, 0, rng) {
                    hands[cur][hand_len[cur]] = sc;
                    hand_len[cur] += 1;
                }
            }
        }
        12 => {
            if !heal_blocked {
                for s in 0..4 {
                    if board[cur][s].occ && board[cur][s].card.has_type(2) && board[cur][s].hp < board[cur][s].max_hp {
                        board[cur][s].hp = (board[cur][s].hp + 60).min(board[cur][s].max_hp); break;
                    }
                }
            }
        }
        13 => { apply_status(board, foe, 0, ST_POISON | ST_BURN, stadium, turn, false); }
        14 => {
            if board[foe][0].occ && board[foe][0].energy > 0 {
                let mut src_f = board[foe][0];
                let mut dst_c = board[cur][slot_s];
                slot_move_typed_e(&mut src_f, &mut dst_c, 255, 1);
                board[foe][0] = src_f;
                board[cur][slot_s] = dst_c;
                cure_status_immunity_team(board, cur, stadium, turn);
            }
        }
        15 => { board[cur][slot_s].status |= ST_INVULN; }
        _ => {}
    }
    c.ab_val
}

#[inline(never)]
fn apply_active_snipe_hit(
    board: &mut [[Slot; 4]; 2],
    cur: usize,
    foe: usize,
    base_d: i16,
    ign_eff: bool,
    active_ex_blocked: bool,
    named_bench_add: i16,
    stadium: u8,
    team_shield_def: i16,
    team_shield_def_type: u8,
    turn: u8,
    rng: &mut Rng32,
) -> (i16, bool) {
    if !board[foe][0].occ || base_d <= 0 { return (0, false); }
    let atk_c = board[cur][0].card;
    let def_slot = board[foe][0];
    let def_c = def_slot.card;
    let invuln = !ign_eff && (def_slot.status & ST_INVULN) != 0;
    let imm_basic = !ign_eff && (def_slot.status & ST_IMMUNE_BASIC) != 0 && atk_c.stage == 0;
    let disguise = !ign_eff && ab_active(board, foe, 0, stadium, turn) && def_c.ab_op == 21 && def_c.ab_val == 1 && (def_slot.status & ST_DISGUISE_USED) == 0;
    let dodge = !ign_eff && ab_active(board, foe, 0, stadium, turn) && def_c.ab_op == 21 && def_c.ab_val == 2 && { let mut dh = false; rng.flip_coin(&mut dh) };
    if invuln || (!ign_eff && active_ex_blocked) || imm_basic || disguise || dodge {
        if disguise { board[foe][0].status |= ST_DISGUISE_USED; }
        return (0, false);
    }
    let mut red: i16 = board[cur][0].weaken;
    if !ign_eff {
        red += def_slot.shield - ((def_slot.vuln_foe & 0xffff) as i16);
        if atk_c.is_ex() { red += def_slot.shield_ex; }
        if team_shield_def > 0 {
            let ok = team_shield_def_type == 255
                || (team_shield_def_type == 254 && def_c.is_ub())
                || (team_shield_def_type == 253 && def_c.stage == 0)
                || (team_shield_def_type < 10 && def_c.has_type(team_shield_def_type));
            if ok { red += team_shield_def; }
        }
        if def_slot.has_tool(10) && def_c.stage == 0 { red += 20; }
        if def_slot.has_tool(11) && def_c.retreat >= 3 { red += 20; }
        if def_slot.has_tool(12) && def_c.has_type(7) { red += 10; }
        if def_slot.has_tool(13) && def_c.has_type(7) { red += 50; }
        let mut metal_team_applied = false;
        for k in 0..4 {
            if !ab_active(board, foe, k, stadium, turn) { continue; }
            let dc = board[foe][k].card;
            if dc.ab_op == 11 {
                let amt = (dc.ab_val & 0xff) as i16;
                let mode = (dc.ab_val >> 8) & 0xff;
                let tf = ((dc.ab_val >> 16) & 0xff) as u8;
                match mode {
                    0 | 8 => { if k == 0 { red += amt; } }
                    1 => {
                        if tf == 7 {
                            if def_c.has_type(7) && !metal_team_applied { red += amt; metal_team_applied = true; }
                        } else if tf == 255 || def_c.has_type(tf) { red += amt; }
                    }
                    2 => { if k == 0 { red += amt; } }
                    3 => { if k == 0 && (atk_c.has_type(1) || atk_c.has_type(2)) { red += amt; } }
                    4 => { if k == 0 && atk_c.has_type(5) { red += amt; } }
                    _ => {}
                }
            }
        }
    }
    let mut d_final = (base_d + named_bench_add - red).max(0);
    if !ign_eff && ab_active(board, foe, 0, stadium, turn) && def_c.ab_op == 11 && ((def_c.ab_val >> 8) & 0xff) == 5 {
        let mut dh = false;
        if rng.flip_coin(&mut dh) { d_final = (d_final - (def_c.ab_val & 0xff) as i16).max(0); }
    }
    if !ign_eff && (def_slot.status & ST_IMMUNE_LE40) != 0 && d_final <= 40 { d_final = 0; }
    if d_final > 0 {
        board[foe][0].hp -= d_final;
        board[foe][0].status |= ST_DAMAGED_LAST;
        (d_final, true)
    } else {
        (0, false)
    }
}

#[inline(always)]
fn simulate_i32_impl<const RECORD: bool>(
    d0: &[CompactCard; 20],
    d1: &[CompactCard; 20],
    w0: &[i32; FEATURES],
    w1: &[i32; FEATURES],
    seed: u32,
    first_player: usize,
    track_feat: bool,
    feat_out: &mut [f32; FEATURES],
    points_out: &mut [u8; 2],
) -> (u8, u8, bool) {
    let mut rng = Rng32::new(seed);
    let deck_emask = [d0[0].deck_emask, d1[0].deck_emask];
    let mut libs = [*d0, *d1];
    let mut lib_len = [20usize, 20usize];
    let mut hands = [[CompactCard::default(); 12]; 2];
    let mut hand_len = [0usize, 0usize];
    let mut board = [[Slot::default(); 4]; 2];
    let mut points = [0u8, 0u8];
    let mut pts_last_turn = [0u8, 0u8];
    let mut ko_count = [0u8, 0u8];
    let mut ko_last_turn = [0u16, 0u16];
    let mut item_lock = [0u8, 0u8];
    let mut trainer_lock = [false; 2];
    let mut supp_lock = [0u8, 0u8];
    let mut evo_lock = [0u8, 0u8];
    let mut team_shield = [0i16, 0i16];
    let mut team_shield_type = [255u8, 255u8];
    let mut next_team_boost = [0i16, 0i16];
    let mut next_team_boost_type = [255u8, 255u8];
    let mut next_zone_scramble = [false, false];
    let mut sweets_used_last = [0u8, 0u8];
    let mut sweets_total = [0u8, 0u8];
    let mut ds = DiscState::default();
    let mut delayed_slot = [4u8, 4u8];
    let mut delayed_dmg = [0i16, 0i16];
    let mut stadium: u8 = 0;
    let mut stadium_owner: u8 = 255;

    let mut feat_sum = [0.0f32; FEATURES];
    let mut feat_cnt = 0u32;

    if RECORD { unsafe { REPLAY_LEN = 0; } }

    // Opening setup (guaranteed >=1 non-fossil Basic in opening 5)
    for p in 0..2 {
        for i in (1..20).rev() {
            let j = (rng.next_u32() as usize) % (i + 1);
            libs[p].swap(i, j);
        }
        let mut basic_pos = 20usize;
        for i in (0..20).rev() {
            if libs[p][i].is_pokemon == 1 && libs[p][i].stage == 0 && !libs[p][i].is_fossil() {
                basic_pos = i;
                break;
            }
        }
        if basic_pos < 15 { libs[p].swap(19, basic_pos); }
        for _ in 0..5 {
            lib_len[p] -= 1;
            hands[p][hand_len[p]] = libs[p][lib_len[p]];
            hand_len[p] += 1;
        }
        let mut placed_active = false;
        let mut idx = 0;
        while idx < hand_len[p] {
            let c = hands[p][idx];
            if c.is_pokemon == 1 && c.stage == 0 && !c.is_fossil() {
                if !placed_active {
                    board[p][0] = Slot { occ: true, card: c, hp: c.hp, max_hp: c.hp, ..Slot::default() };
                    placed_active = true;
                    hand_len[p] -= 1;
                    hands[p][idx] = hands[p][hand_len[p]];
                    if RECORD { push_replay_step(0, p, 1, c.slot_id as i32, 0, 0, &points, &board, &hand_len, &lib_len); }
                    continue;
                } else {
                    let mut placed_bench = false;
                    let mut bslot = 0;
                    for s in 1..4 {
                        if !board[p][s].occ {
                            board[p][s] = Slot { occ: true, card: c, hp: c.hp, max_hp: c.hp, ..Slot::default() };
                            placed_bench = true;
                            bslot = s;
                            break;
                        }
                    }
                    if placed_bench {
                        hand_len[p] -= 1;
                        hands[p][idx] = hands[p][hand_len[p]];
                        if RECORD { push_replay_step(0, p, 2, c.slot_id as i32, bslot as i32, 0, &points, &board, &hand_len, &lib_len); }
                        continue;
                    }
                }
            }
            idx += 1;
        }
        if !placed_active {
            let deck_ref = if p == 0 { d0 } else { d1 };
            let mut fb = deck_ref[0];
            for k in 0..20 {
                if deck_ref[k].is_pokemon == 1 && !deck_ref[k].is_fossil() { fb = deck_ref[k]; break; }
            }
            board[p][0] = Slot { occ: true, card: fb, hp: fb.hp.max(60), max_hp: fb.hp.max(60), ..Slot::default() };
            if RECORD { push_replay_step(0, p, 1, fb.slot_id as i32, 0, 0, &points, &board, &hand_len, &lib_len); }
        }
    }

    let mut cur = first_player;
    for turn in 1u8..=30u8 {
        let foe = 1 - cur;
        let w = if cur == 0 { w0 } else { w1 };
        let do_track = track_feat && cur == 0;

        let had_cant_atk_self = board[cur][0].occ && (board[cur][0].status & ST_CANT_ATK_SELF) != 0;
        let had_cant_a1 = board[cur][0].occ && (board[cur][0].status & ST_CANT_USE_A1) != 0;
        let had_cant_a2 = board[cur][0].occ && (board[cur][0].status & ST_CANT_USE_A2) != 0;
        let cur_team_boost = next_team_boost[cur];
        let cur_team_boost_type = next_team_boost_type[cur];
        next_team_boost[cur] = 0;
        next_team_boost_type[cur] = 255;

        // Expire protective buffs & self-vuln (Kommo-o/Lucario/Hariyama) from opponent's turn; promote Espathra vuln_foe on foe!
        team_shield[cur] = 0;
        team_shield_type[cur] = 255;
        for s in 0..4 {
            if board[cur][s].occ {
                board[cur][s].shield = 0;
                board[cur][s].shield_ex = 0;
                board[cur][s].counter = 0;
                board[cur][s].status &= !(ST_INVULN | ST_NO_WEAKNESS | ST_IMMUNE_BASIC | ST_IMMUNE_LE40 | ST_SURVIVE_10 | ST_RETREAT_TRAP);
            }
            if board[foe][s].occ {
                board[foe][s].vuln_foe >>= 16;
            }
        }
        // Reset points earned this turn tracker for cur
        pts_last_turn[cur] = 0;
        let mut sweets_used_this_turn = 0u8;
        let mut gholdengo_used = false;
        let mut guaranteed_heads = false;

        // Start-of-turn draw
        let drawn_id = draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur);
        if RECORD && drawn_id >= 0 {
            push_replay_step(turn, cur, 3, drawn_id, 1, 0, &points, &board, &hand_len, &lib_len);
        }

        // Start-of-turn Active Ability: Meloetta (ab_op == 2)
        if board[cur][0].occ && ab_active(&board, cur, 0, stadium, turn) && board[cur][0].card.ab_op == 2 {
            if search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 12, 0, 0, &mut rng) {
                if RECORD { push_replay_step(turn, cur, 7, board[cur][0].card.slot_id as i32, 0, 2 | (1 << 8), &points, &board, &hand_len, &lib_len); }
            }
        }

        // Helper check for Gholdengo B4a Luxury Coin (usable on Stadiums 10..12 AND Trainers!)
        let mut has_gholdengo_st = false;
        if !gholdengo_used {
            for s in 0..4 {
                if ab_active(&board, cur, s, stadium, turn) && board[cur][s].card.ab_op == 15 && board[cur][s].card.ab_val == (12 | (1 << 8)) {
                    has_gholdengo_st = true; break;
                }
            }
        }

        // Once-per-turn Active Stadium effects (Fragrant Forest=9, Mesagoza=10, Abandoned Station=11, Arcade=12, Area Zero=13, Kid's Room=14)
        match stadium {
            9 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 9, 0, 0, &mut rng); }
            10 => {
                let mut dh = false;
                let prev_gh = has_gholdengo_st;
                if rng.flip_one_reroll(&mut dh, &mut has_gholdengo_st) { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 1, 0, 0, &mut rng); }
                if prev_gh && !has_gholdengo_st { gholdengo_used = true; }
            }
            11 => {
                let mut dh = false;
                let prev_gh = has_gholdengo_st;
                if rng.flip_one_reroll(&mut dh, &mut has_gholdengo_st) { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); }
                if prev_gh && !has_gholdengo_st { gholdengo_used = true; }
            }
            12 => {
                if hand_len[cur] < 7 && lib_len[cur] > 0 {
                    let mut dh = false;
                    let prev_gh = has_gholdengo_st;
                    if rng.flip_all_heads_reroll(&mut dh, &mut has_gholdengo_st, 3) {
                        while hand_len[cur] < 7 && lib_len[cur] > 0 { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); }
                    }
                    if prev_gh && !has_gholdengo_st { gholdengo_used = true; }
                }
            }
            13 => {
                if count_bench(&board[cur]) >= 2 && lib_len[cur] > 0 {
                    for hi in 0..hand_len[cur] {
                        if hands[cur][hi].is_pokemon == 1 && hands[cur][hi].stage == 0 && !hands[cur][hi].is_fossil() {
                            let b = hands[cur][hi];
                            hand_len[cur] -= 1;
                            hands[cur][hi] = hands[cur][hand_len[cur]];
                            if lib_len[cur] < 20 { libs[cur][lib_len[cur]] = b; lib_len[cur] += 1; }
                            shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                            draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur);
                            break;
                        }
                    }
                }
            }
            14 => {
                let mut has_t = false;
                for i in 0..lib_len[cur] { if libs[cur][i].is_tool() { has_t = true; break; } }
                if has_t && hand_len[cur] > 1 {
                    let put_b = hands[cur][hand_len[cur] - 1];
                    hand_len[cur] -= 1;
                    if lib_len[cur] < 20 { libs[cur][lib_len[cur]] = put_b; lib_len[cur] += 1; }
                    shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                    search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 6, 0, 0, &mut rng);
                }
            }
            _ => {}
        }

        // Resolve Electromagnetic Wall after the attachment is logged, including
        // ability attachments. Moving existing energy or recovering it never triggers it.
        macro_rules! zone_reaction {
            ($slot:expr, $count:expr) => {{
                let recipient = $slot;
                if board[foe][0].occ && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 20 {
                    let jdmg = board[foe][0].card.ab_val as i16 * $count;
                    if !bench_dmg_blocked(&board, cur, recipient, false, stadium, turn) {
                        board[cur][recipient].hp -= jdmg;
                        if recipient == 0 {
                            handle_active_ko(cur, foe, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                        } else {
                            handle_bench_ko(cur, foe, recipient, false, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                        }
                    }
                    if RECORD { push_replay_step(turn, foe, 7, board[foe][0].card.slot_id as i32, recipient as i32, 22 | ((jdmg as i32) << 8), &points, &board, &hand_len, &lib_len); }
                    let w_res = check_winner_tiebreak(&points, &board);
                    if w_res != 255 {
                        *points_out = points;
                        return finish_game(w_res, turn, track_feat, feat_cnt, &feat_sum, feat_out);
                    }
                }
            }};
        }

        let mut energy_attached = turn == 1;
        let turn_etype: u8 = if turn >= 2 {
            let mut et = if next_zone_scramble[cur] {
                next_zone_scramble[cur] = false;
                (rng.next_u32() & 7) as u8 // Porygon-Z Buggy Beam: next generated Energy changed to random type!
            } else {
                pick_deck_etype(deck_emask[cur], &mut rng)
            };
            // Rainbow Cave (stadium == 1): once per turn re-roll Energy Zone if multi-color rolled unneeded type
            if stadium == 1 && deck_emask[cur].count_ones() >= 2 {
                let mut et_wanted = false;
                let mut other_wanted = false;
                for s in 0..4 {
                    if !board[cur][s].occ { continue; }
                    if card_max_req_t(&board[cur][s].card, et as u32) > e_cnt(board[cur][s].e_pack, et as u32) {
                        et_wanted = true;
                    }
                    for t in 0..8u32 {
                        if t != et as u32 && ((deck_emask[cur] as u32) & (1u32 << t)) != 0
                            && card_max_req_t(&board[cur][s].card, t) > e_cnt(board[cur][s].e_pack, t) {
                            other_wanted = true;
                        }
                    }
                }
                if !et_wanted && other_wanted {
                    et = pick_deck_etype(deck_emask[cur], &mut rng);
                }
            }
            et
        } else {
            255u8
        };
        let mut supporter_used = false;
        let mut retreated = false;
        let mut ability_used_mask: u8 = 0;
        let mut dmg_boost: i16 = 0;
        let mut dmg_boost_fire: i16 = 0;
        let mut dmg_boost_ex: i16 = 0;
        let mut dmg_boost_ex_f: i16 = 0;
        let mut named_boost: i16 = 0;
        let mut named_boost_h1: i32 = 0;
        let mut named_boost_h2: i32 = 0;
        let mut named_flags: u8 = 0;
        let mut eevee_boost: i16 = 0;
        let mut retreat_discount: i32 = 0;
        let mut barry_disc: i32 = 0;
        let mut barry_h1: i32 = 0;
        let mut barry_h2: i32 = 0;
        let mut iris_active = false;
        let mut iris_h1: i32 = 0;
        let mut drayden_bonus: i32 = 0;

        let opp_gengar_lock = board[foe][0].occ && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 17 && board[foe][0].card.ab_val == 4;
        let opp_stad_lock = board[foe][0].occ && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 17 && board[foe][0].card.ab_val == 5;
        let mut opp_aero_lock = false;
        for s in 0..4 {
            if ab_active(&board, foe, s, stadium, turn) && board[foe][s].card.ab_op == 15 && board[foe][s].card.ab_val == 3 {
                opp_aero_lock = true; break;
            }
        }
        let heal_blocked = healing_blocked(&board);

        for _step in 0..10 {
            let mut best_kind: u8 = 0;
            let mut best_a: usize = 0;
            let mut best_b: usize = 0;
            let mut best_score: i32 = w[0];
            let mut chosen_f0 = 0usize;
            let mut chosen_f1 = 0usize;
            let mut chosen_v1 = 0.0f32;
            let mut n_opts = 1u32;

            // 1. Place basics (including Fossils onto bench during turn)
            for hi in 0..hand_len[cur] {
                let c = hands[cur][hi];
                if c.is_fossil() && (trainer_lock[cur] || item_lock[cur] == 1) { continue; }
                if c.is_pokemon == 1 && c.stage == 0 {
                    for s in 1..4 {
                        if !board[cur][s].occ {
                            n_opts += 1;
                            let mut sc = w[2] + (((c.power_q * w[3]) >> 10) * 15 / 100) + ((c.bonus_q * 35) / 100);
                            if c.ab_op == 6 && c.ab_val == 1 {
                                let mut tot_e = 0i32;
                                for k in 0..4 { if board[cur][k].occ { tot_e += board[cur][k].energy as i32; } }
                                if tot_e >= 2 { sc += w[13] + w[14]; }
                            }
                            if sc > best_score {
                                best_score = sc; best_kind = 1; best_a = hi; best_b = s;
                                chosen_f0 = 2; chosen_f1 = 3; chosen_v1 = (c.power_q as f32) * (0.15 / 1024.0);
                            }
                            break;
                        }
                    }
                }
            }

            // 2. Evolve (strict evo_group; Turn 1 allowed ONLY for active Eevee Boost Evolution; blocked by Malamar evo_lock / Aerodactyl ex active)
            if evo_lock[cur] == 0 {
                for hi in 0..hand_len[cur] {
                    let c = hands[cur][hi];
                    if c.is_pokemon == 1 && c.stage > 0 && c.stage < 99 {
                        for s in 0..4 {
                            if !board[cur][s].occ { continue; }
                            if s == 0 && opp_aero_lock { continue; }
                            let bc = board[cur][s].card;
                            let can_t1 = s == 0 && ab_active(&board, cur, 0, stadium, turn) && bc.ab_op == 15 && bc.ab_val == 1;
                            if !can_t1 && (turn < 2 || board[cur][s].turn_placed >= turn) { continue; }
                            // Wait to use Magneton Volt Charge before evolving into Magnezone
                            if ab_active(&board, cur, s, stadium, turn) && bc.ab_op == 3 && bc.ab_val == 1 && (ability_used_mask & (1u8 << s)) == 0 { continue; }
                            let evo_ok = c.evo_group == 0 || bc.evo_group == 0 || bc.evo_group == c.evo_group;
                            if bc.stage + 1 == c.stage && evo_ok {
                                n_opts += 1;
                                let p_shift = if s == 0 { c.power_q } else { c.power_q >> 1 };
                                let sc = w[4] + ((p_shift * w[5]) >> 10) + ((c.bonus_q * 45) / 100);
                                if sc > best_score {
                                    best_score = sc; best_kind = 2; best_a = hi; best_b = s;
                                    chosen_f0 = 4; chosen_f1 = 5; chosen_v1 = (p_shift as f32) / 1024.0;
                                }
                            }
                        }
                    }
                }
            }

            // 3. Active Once-Per-Turn Abilities (ab_op: 3, 4, 8, 12(mode=2), 14, 16, 19)
            for s in 0..4 {
                if !ab_active(&board, cur, s, stadium, turn) { continue; }
                let ab_op = board[cur][s].card.ab_op;
                let ab_val = board[cur][s].card.ab_val;
                // Dusknoir (ab_op=14, mode=5) & Vaporeon (ab_op=16, val=3) are UNLIMITED per turn!
                let unlimited_ab = (ab_op == 14 && ((ab_val >> 8) & 0xff) == 5) || (ab_op == 16 && ab_val == 3);
                if !unlimited_ab && (ability_used_mask & (1u8 << s)) != 0 { continue; }
                let mut valid = false;
                let mut extra_sc = 0i32;
                let mut f1 = 6usize;
                let mut v1 = 0.0f32;
                match ab_op {
                    3 => {
                        match ab_val {
                            1 => { valid = true; extra_sc = w[15] >> 1; }
                            2 => { valid = board[cur][s].hp > 20 && e_cnt(ds.e_pack[cur], 1) > 0; extra_sc = w[15] >> 1; }
                            3 => { valid = board[cur][s].hp > 30; extra_sc = w[15]; }
                            4 => {
                                // Giratina ex: ENDS TURN! Only use if we can't attack profitably this turn (or Turn 1)!
                                let can_atk_now = turn >= 2 && board[cur][0].occ && can_pay_attack(&board, cur, foe, board[cur][0].card.a1_cost, board[cur][0].card.a1_ecost, board[cur][0].card.a1_flags, 0, lib_len[cur], hand_len[cur], stadium, turn);
                                if !can_atk_now || turn == 1 {
                                    valid = true;
                                    extra_sc = if turn == 1 { w[15] } else { (w[15] >> 1) - (w[9] >> 2) };
                                }
                            }
                            _ => {}
                        }
                    }
                    4 => {
                        if ab_val == 2 {
                            // Dragonair B4-117: Active must be Dragon type (8) + real discarded energy!
                            valid = board[cur][0].occ && board[cur][0].card.has_type(8) && disc_e_total(&ds.e_pack, &ds.e_c, cur) > 0;
                            extra_sc = w[14] >> 1;
                        } else if ab_val == 3 {
                            // Leafeon ex: attach [G] to any [G] Pokémon
                            for k in 0..4 { if board[cur][k].occ && board[cur][k].card.has_type(0) { valid = true; break; } }
                            extra_sc = w[14] >> 1;
                        } else {
                            // Gardevoir [P] / Baxcalibur [W] / Pawmot [L]: Active must match type!
                            let et = board[cur][s].card.ab_trn_etype;
                            valid = board[cur][0].occ && (et >= 8 || board[cur][0].card.has_type(et));
                            extra_sc = w[14] >> 1;
                        }
                    }
                    8 => {
                        let mode = (ab_val >> 8) & 0xff;
                        if mode == 2 {
                            for k in 0..4 {
                                if board[foe][k].occ && board[foe][k].hp < board[foe][k].max_hp
                                    && (k == 0 || !bench_dmg_blocked(&board, foe, k, false, stadium, turn)) {
                                    valid = true; break;
                                }
                            }
                            if valid { extra_sc = (w[21] * 35) / 100; f1 = 21; v1 = 0.35; }
                        } else if board[foe][0].occ {
                            valid = true; extra_sc = (w[21] * 35) / 100; f1 = 21; v1 = 0.35;
                        }
                    }
                    12 => {
                        if ((ab_val >> 8) & 0xff) == 2 && e_cnt(board[cur][s].e_pack, 1) > 0 && turn >= 2
                            && board[cur][0].occ && board[cur][0].card.has_type(1) {
                            // Skeledirge: discard 1 [R] energy for +50 dmg to [R] attacks this turn
                            valid = true; extra_sc = w[10] >> 1; f1 = 10; v1 = 0.5;
                        }
                    }
                    14 => {
                        let mode = (ab_val >> 8) & 0xff;
                        if mode == 6 {
                            valid = board[cur][0].occ && (board[cur][0].status & ST_SPECIAL_MASK) != 0;
                            extra_sc = w[20] >> 1;
                        } else if !heal_blocked {
                            match mode {
                                0 => {
                                    if board[cur][0].occ && board[cur][0].hp < board[cur][0].max_hp {
                                        valid = true; extra_sc = w[20] >> 1; f1 = 20; v1 = 0.5;
                                    }
                                }
                                1 => {
                                    for k in 0..4 {
                                        if board[cur][k].occ && board[cur][k].hp < board[cur][k].max_hp {
                                            valid = true; extra_sc = w[20] >> 1; f1 = 20; v1 = 0.5; break;
                                        }
                                    }
                                }
                                2 => {
                                    let tf = ((ab_val >> 16) & 0xff) as u8;
                                    for k in 0..4 {
                                        if board[cur][k].occ && (tf == 255 || board[cur][k].card.has_type(tf)) && board[cur][k].hp < board[cur][k].max_hp {
                                            valid = true; extra_sc = w[20] >> 1; f1 = 20; v1 = 0.5; break;
                                        }
                                    }
                                }
                                3 => {
                                    // Arboliva: heal 60 from any damaged ex w/ energy, discard 1 random energy
                                    for k in 0..4 {
                                        if board[cur][k].occ && board[cur][k].card.is_ex() && board[cur][k].energy > 0 && board[cur][k].max_hp - board[cur][k].hp >= 40 {
                                            valid = true; extra_sc = w[20] >> 1; break;
                                        }
                                    }
                                }
                                4 => {
                                    if s > 0 && board[cur][0].occ && board[cur][0].hp < board[cur][0].max_hp && board[cur][s].hp > 30 {
                                        valid = true; extra_sc = w[20] >> 1;
                                    }
                                }
                                5 => {
                                    // Dusknoir: move all damage from any other damaged ally to Dusknoir (self-KO legal if safe!)
                                    let safe_self_ko = points[foe] + board[cur][s].card.prize < 3 && (s > 0 || count_bench(&board[cur]) > 0);
                                    for k in 0..4 {
                                        if k != s && board[cur][k].occ && board[cur][k].hp < board[cur][k].max_hp {
                                            let miss = board[cur][k].max_hp - board[cur][k].hp;
                                            if board[cur][s].hp > miss || (safe_self_ko && k == 0 && miss >= 60) {
                                                valid = true; extra_sc = w[20] >> 1; break;
                                            }
                                        }
                                    }
                                }
                                _ => {}
                            }
                        }
                    }
                    16 => {
                        match ab_val {
                            1 => {
                                // Solgaleo ex: Bench-only, switches ITSELF (`s`) with Active
                                if s > 0 && board[cur][0].occ && (board[cur][0].hp < board[cur][0].max_hp / 2 || (board[cur][s].energy >= board[cur][0].energy && board[cur][s].card.power_q > board[cur][0].card.power_q)) {
                                    valid = true; extra_sc = w[18] >> 1;
                                }
                            }
                            5 => {
                                // Celesteela: Active Ultra Beast <-> Benched Ultra Beast
                                if board[cur][0].occ && board[cur][0].card.is_ub() {
                                    let best_ub = best_bench_filtered(&board[cur], 4, 255, 0);
                                    if best_ub < 4 && (board[cur][0].hp < board[cur][0].max_hp / 2 || (board[cur][best_ub].energy > board[cur][0].energy && board[cur][best_ub].card.power_q > board[cur][0].card.power_q)) {
                                        valid = true; extra_sc = w[18] >> 1;
                                    }
                                }
                            }
                            6 => {
                                // Greninja ex: Active [W] <-> any Bench
                                if board[cur][0].occ && board[cur][0].card.has_type(2) && count_bench(&board[cur]) > 0 {
                                    let best_b_s = best_bench_promote(&board[cur]);
                                    if best_b_s < 4 && (board[cur][0].hp < board[cur][0].max_hp / 2 || (board[cur][best_b_s].energy > board[cur][0].energy && board[cur][best_b_s].card.power_q > board[cur][0].card.power_q)) {
                                        valid = true; extra_sc = w[18] >> 1;
                                    }
                                }
                            }
                            7 => {
                                // Revavroom: Active [M] <-> any Bench
                                if board[cur][0].occ && board[cur][0].card.has_type(7) && count_bench(&board[cur]) > 0 {
                                    let best_b_s = best_bench_promote(&board[cur]);
                                    if best_b_s < 4 && (board[cur][0].hp < board[cur][0].max_hp / 2 || (board[cur][best_b_s].energy > board[cur][0].energy && board[cur][best_b_s].card.power_q > board[cur][0].card.power_q)) {
                                        valid = true; extra_sc = w[18] >> 1;
                                    }
                                }
                            }
                            2 => {
                                // Lunala ex: move all [P] energy from Benched [P] to Active
                                let mut has_be = false;
                                for bs in 1..4 { if board[cur][bs].occ && board[cur][bs].card.has_type(4) && e_cnt(board[cur][bs].e_pack, 4) > 0 { has_be = true; break; } }
                                if board[cur][0].occ && has_be { valid = true; extra_sc = w[14]; }
                            }
                            3 => {
                                // Vaporeon: move 1 [W] energy from Benched [W] to Active [W] (unlimited/turn)
                                let mut has_be = false;
                                for bs in 1..4 { if board[cur][bs].occ && board[cur][bs].card.has_type(2) && e_cnt(board[cur][bs].e_pack, 2) > 0 { has_be = true; break; } }
                                if board[cur][0].occ && board[cur][0].card.has_type(2) && has_be { valid = true; extra_sc = w[14]; }
                            }
                            4 => {
                                // Tyranitar: gather all [D] energy onto self
                                let mut other_e = false;
                                for k in 0..4 { if k != s && board[cur][k].occ && e_cnt(board[cur][k].e_pack, 6) > 0 { other_e = true; break; } }
                                if other_e { valid = true; extra_sc = w[14]; }
                            }
                            _ => {}
                        }
                    }
                    19 => {
                        match ab_val {
                            1 | 5 => { valid = count_bench(&board[foe]) > 0; extra_sc = w[19] >> 1; }
                            2 => {
                                let mut hd = false;
                                for bs in 1..4 { if board[foe][bs].occ && board[foe][bs].hp < board[foe][bs].max_hp { hd = true; break; } }
                                valid = hd; extra_sc = w[19];
                            }
                            3 => {
                                let mut hb = false;
                                for bs in 1..4 { if board[foe][bs].occ && board[foe][bs].card.stage == 0 { hb = true; break; } }
                                valid = hb; extra_sc = w[19] >> 1;
                            }
                            4 => { valid = board[foe][0].occ && board[foe][0].card.stage == 0 && count_bench(&board[foe]) > 0; extra_sc = w[19] >> 1; }
                            6 | 7 | 8 | 10 => { valid = hand_len[cur] < 12 && (ab_val == 10 || lib_len[cur] > 0); extra_sc = w[8]; }
                            9 => { valid = hand_len[cur] >= 2 && lib_len[cur] > 0; extra_sc = w[8] >> 1; }
                            11..=16 => { valid = board[foe][0].occ && !has_status_immunity(&board, foe, 0, stadium, turn, false); extra_sc = w[12] >> 1; }
                            17 => { valid = lib_len[foe] > 0; extra_sc = w[19] >> 2; }
                            18 => { valid = board[foe][0].occ && board[foe][0].tool_count() > 0; extra_sc = w[19] >> 1; }
                            19 => { valid = hand_len[foe] > 0; extra_sc = w[8] >> 1; }
                            _ => {} // 20 = info peek
                        }
                    }
                    _ => {}
                }
                if valid {
                    n_opts += 1;
                    let sc = w[6] + extra_sc + ((board[cur][s].card.bonus_q * 35) / 100);
                    if sc > best_score {
                        best_score = sc; best_kind = 4; best_a = s;
                        chosen_f0 = 6; chosen_f1 = f1; chosen_v1 = v1;
                    }
                }
            }

            // 4. Trainers (1 Supporter/turn + Item-Lock + Supporter-Lock + Stadium-Lock + exact preconditions!)
            for hi in 0..hand_len[cur] {
                let c = hands[cur][hi];
                if c.is_pokemon != 0 || c.trn_kind == 0 || c.trn_kind == 8 || trainer_lock[cur] { continue; }
                if c.is_supporter() && (supporter_used || supp_lock[cur] == 1 || opp_gengar_lock) { continue; }
                if c.is_item() && item_lock[cur] == 1 { continue; }
                if c.is_stadium() && opp_stad_lock { continue; }

                let mut sc = w[7] + ((c.bonus_q * 40) / 100);
                let mut f1 = 7usize;
                let mut v1 = 0.0f32;
                let mut playable = true;

                match c.trn_kind {
                    1 => {
                        match c.trn_sub {
                            2 => {
                                let mut ok = false;
                                for k in 0..lib_len[cur] { if libs[cur][k].is_pokemon == 1 && libs[cur][k].stage == 0 && !libs[cur][k].is_fossil() { ok = true; break; } }
                                playable = ok;
                            }
                            3 => { playable = hand_len[foe] > 0 && hand_len[foe] + 1 >= hand_len[cur]; }
                            5 => {
                                let hp = hands[cur][..hand_len[cur]].iter().any(|card| card.is_pokemon == 1 && !card.is_fossil());
                                let mut dp = false; for k in 0..lib_len[cur] { if libs[cur][k].is_pokemon == 1 && !libs[cur][k].is_fossil() { dp = true; break; } }
                                // Pokémon Communication (v1) needs hand poke + deck poke; May (v2) works with 0 hand pokes!
                                playable = dp && (c.trn_val == 2 || hp);
                            }
                            6 => {
                                let mut ok = false;
                                for k in 0..lib_len[cur] { if libs[cur][k].is_pokemon == 1 && libs[cur][k].stage == 0 && !libs[cur][k].is_fossil() && libs[cur][k].hp <= 50 { ok = true; break; } }
                                playable = ok;
                            }
                            7 => {
                                let mut ok = false; for k in 0..lib_len[cur] { if libs[cur][k].is_pokemon == 1 && libs[cur][k].stage == 2 { ok = true; break; } }
                                playable = ok;
                            }
                            8 => {
                                let mut ok = false; for k in 0..lib_len[cur] { if libs[cur][k].is_pokemon == 1 && libs[cur][k].is_mega() { ok = true; break; } }
                                playable = ok;
                            }
                            12 => {
                                let mut mc = 0;
                                for pp in 0..2 { for ss in 0..4 { if board[pp][ss].occ && board[pp][ss].card.is_mega() { mc += 1; } } }
                                playable = mc > 0 && lib_len[cur] > 0;
                            }
                            13 => {
                                let mut ok = false; for k in 0..lib_len[cur] { if libs[cur][k].is_stadium() { ok = true; break; } }
                                playable = ok;
                            }
                            18 => {
                                let mut ok = false; for k in 0..lib_len[cur] { if libs[cur][k].matches_trn_hashes(c.trn_h1, c.trn_h2) { ok = true; break; } }
                                playable = ok;
                            }
                            20 => {
                                let dmode = if c.trn_val == 1 { 0 } else if c.trn_val == 2 { 1 } else { 2 };
                                playable = has_discard_match(&ds, cur, dmode, 0);
                            }
                            21 => { playable = has_discard_match(&ds, foe, 3, c.name_hash); }
                            22 => { playable = hand_len[cur] >= 3 && lib_len[cur] > 0; } // Maintenance needs 2 other cards
                            23 => { playable = lib_len[foe] > 0; } // Penny copies opp deck Supporter
                            24 => {
                                let tf = c.trn_cond.saturating_sub(1) as u8;
                                let mut ok = false;
                                for k in 0..lib_len[cur] {
                                    if libs[cur][k].is_pokemon == 1 && libs[cur][k].stage == 0 && !libs[cur][k].is_fossil() && libs[cur][k].has_type(tf) { ok = true; break; }
                                }
                                playable = ok;
                            }
                            _ => { playable = lib_len[cur] > 0; }
                        }
                        let inv = 5120 / (5 + hand_len[cur] as i32);
                        sc += (inv * w[8]) >> 10; f1 = 8; v1 = (inv as f32) / 1024.0;
                    }
                    2 => {
                        match c.trn_sub {
                            6 => { playable = board[cur][0].occ && (board[cur][0].status & ST_SPECIAL_MASK) != 0; }
                            15 => {
                                // Eevee Bag: playable if any Eevee evo on board (either +10 dmg or heal 20)
                                let mut has_ee = false;
                                for s in 0..4 { if board[cur][s].occ && board[cur][s].card.is_eevee_evo() { has_ee = true; break; } }
                                playable = has_ee && (turn >= 2 || !heal_blocked);
                            }
                            16 => {
                                // Acerola: damaged Palossand/Mimikyu -> move 40 dmg to opp Active
                                let mut ok = false;
                                for s in 0..4 {
                                    if board[cur][s].occ && board[cur][s].hp < board[cur][s].max_hp && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) { ok = true; break; }
                                }
                                playable = ok && board[foe][0].occ;
                            }
                            _ => {
                                if heal_blocked || !board[cur][0].occ { playable = false; }
                                else {
                                    let mut tgt_miss = 0i16;
                                    for s in 0..4 {
                                        if !board[cur][s].occ { continue; }
                                        let scard = board[cur][s].card;
                                        let ok_t = match c.trn_sub {
                                            2 => scard.has_type((c.trn_cond - 1) as u8),
                                            3 => e_cnt(board[cur][s].e_pack, 2) > 0, // Irida: [W] Energy attached!
                                            4 => scard.stage == 2,
                                            7 | 8 => s == 0,
                                            10 => board[cur][s].energy > 0,
                                            11 => scard.has_type(4) && e_cnt(board[cur][s].e_pack, 4) >= 2, // Diantha: >=2 [P]!
                                            12 | 13 | 14 => scard.matches_trn_hashes(c.trn_h1, c.trn_h2),
                                            _ => true,
                                        };
                                        if ok_t {
                                            let miss = board[cur][s].max_hp - board[cur][s].hp;
                                            if miss > tgt_miss { tgt_miss = miss; }
                                        }
                                    }
                                    let has_st = (c.trn_sub == 5 || c.trn_sub == 7 || c.trn_sub == 13) && (board[cur][0].status & ST_SPECIAL_MASK) != 0;
                                    if tgt_miss <= 0 && !has_st { playable = false; }
                                    else {
                                        let eff_h = if tgt_miss > 0 { tgt_miss.min((c.trn_val as i16).clamp(20, 90)) as i32 } else { 25 };
                                        sc += (w[20] * eff_h) / 50; f1 = 20; v1 = (eff_h as f32) * 0.02;
                                    }
                                }
                            }
                        }
                    }
                    3 => {
                        match c.trn_sub {
                            1 => { playable = count_bench(&board[foe]) > 0; }
                            2 => {
                                let mut hd = false;
                                for bs in 1..4 { if board[foe][bs].occ && board[foe][bs].hp < board[foe][bs].max_hp { hd = true; break; } }
                                playable = hd;
                            }
                            3 => {
                                let mut has_n = false;
                                for s in 0..4 { if board[cur][s].occ && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) { has_n = true; break; } }
                                playable = has_n && count_bench(&board[foe]) > 0;
                            }
                            4 => { playable = board[foe][0].occ && board[foe][0].card.stage == c.trn_val as u8 && count_bench(&board[foe]) > 0; }
                            5 => { playable = hand_len[foe] > 3; }
                            6 => { playable = hand_len[foe] > (3usize.saturating_sub(points[foe] as usize).max(1)); }
                            7 => { playable = hand_len[foe] > 4; }
                            8 => { playable = hand_len[foe] > 0; }
                            9 => { playable = hand_len[foe] > 0 || hand_len[cur] > 1; }
                            10 => {
                                let mut ht = false;
                                for s in 0..4 { if board[foe][s].occ && board[foe][s].tool_count() > 0 { ht = true; break; } }
                                if !ht && c.trn_val == 2 {
                                    for s in 0..4 { if board[cur][s].occ && board[cur][s].tool_count() > 0 { ht = true; break; } }
                                }
                                playable = ht;
                            }
                            11 => {
                                let mut ht = stadium != 0;
                                for pp in 0..2 {
                                    for s in 0..4 { if board[pp][s].occ && board[pp][s].tool_count() > 0 { ht = true; break; } }
                                }
                                playable = ht;
                            }
                            12 => {
                                if c.trn_val == 1 && c.ab_trn_etype < 8 {
                                    playable = board[foe][0].occ && e_cnt(board[foe][0].e_pack, c.ab_trn_etype as u32) > 0; // Squirt Bottle [R]
                                } else {
                                    playable = board[foe][0].occ && board[foe][0].energy > 0;
                                }
                            }
                            13 => {
                                let mut hn = false;
                                for s in 0..4 { if board[cur][s].occ && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) { hn = true; break; } }
                                playable = hn && board[foe][0].occ && board[foe][0].energy > 0;
                            }
                            14 => {
                                let mut ok = false;
                                for s in 0..4 { if board[foe][s].occ && board[foe][s].card.ab_op != 0 && board[foe][s].energy > 0 { ok = true; break; } }
                                playable = ok;
                            }
                            15 => { playable = board[foe][0].occ && !has_status_immunity(&board, foe, 0, stadium, turn, false); }
                            16 => { playable = board[foe][0].occ; }
                            17 => { playable = has_discard_match(&ds, foe, 0, 0) && count_bench(&board[foe]) < 3; }
                            18 => { playable = count_bench(&board[foe]) < 3 && hand_len[foe] > 0; }
                            19 => {
                                let mut be = false;
                                for s in 1..4 { if board[foe][s].occ && board[foe][s].energy > 0 { be = true; break; } }
                                playable = board[cur][0].occ && board[cur][0].card.has_psychic() && be;
                            }
                            20 => {
                                // v1 (Koga/Budding): Active only; v2 (Ilima)/v3 (Parasol Lady)/v4 (Prof. Turo): Active OR Bench!
                                let mut ok = false;
                                let max_s = if c.trn_val == 1 { 1 } else { 4 };
                                for s in 0..max_s {
                                    if !board[cur][s].occ { continue; }
                                    if s == 0 && count_bench(&board[cur]) == 0 { continue; }
                                    if board[cur][s].hp >= board[cur][s].max_hp || board[cur][s].hp > 60 { continue; }
                                    let sc = board[cur][s].card;
                                    let m = match c.trn_val {
                                        1 => sc.matches_trn_hashes(c.trn_h1, c.trn_h2),
                                        2 => sc.has_type(9),
                                        3 => sc.has_type(2) && !sc.is_ex(),
                                        4 => sc.is_future(),
                                        _ => false,
                                    };
                                    if m { ok = true; break; }
                                }
                                playable = ok;
                            }
                            _ => { playable = false; }
                        }
                        sc += ((w[19] * 45) + (w[21] * 25)) / 100; f1 = 19; v1 = 0.5;
                    }
                    4 => {
                        match c.trn_sub {
                            1 => { playable = turn >= 2 && board[foe][0].occ; }
                            2 => { playable = turn >= 2 && board[foe][0].occ && board[foe][0].card.is_ex(); }
                            3 => { playable = turn >= 2 && board[cur][0].occ && board[cur][0].card.has_type(5) && board[foe][0].occ && board[foe][0].card.is_ex(); }
                            4 => { playable = turn >= 2 && board[cur][0].occ && board[cur][0].card.matches_trn_hashes(c.trn_h1, c.trn_h2) && board[foe][0].occ; }
                            5 => { playable = turn >= 2 && board[cur][0].occ && board[cur][0].card.matches_trn_hashes(c.trn_h1, c.trn_h2) && board[foe][0].occ && board[foe][0].card.is_ex(); }
                            6 => { playable = turn >= 2; }
                            7 => { playable = turn >= 2 && points[foe] == 0; }
                            8 | 9 | 12 => {
                                let mut hn = false;
                                for s in 0..4 { if board[cur][s].occ && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) { hn = true; break; } }
                                playable = hn && turn >= 2;
                            }
                            10 => { playable = !guaranteed_heads && turn >= 2; }
                            11 => { playable = turn >= 2 && board[cur][0].occ && board[cur][0].card.matches_trn_hashes(c.trn_h1, c.trn_h2); }
                            13 => { playable = turn >= 2 && board[cur][0].occ && board[cur][0].card.has_draco(); }
                            14 => { playable = turn >= 2 && board[cur][0].occ && board[cur][0].card.matches_trn_hashes(c.trn_h1, c.trn_h2) && board[foe][0].occ; }
                            _ => { playable = false; }
                        }
                        sc += ((w[10] * 35) + (w[11] * 25)) / 100; f1 = 11; v1 = 0.4;
                    }
                    5 => {
                        if tool_attach_blocked(&board, stadium, turn) {
                            playable = false;
                        } else {
                            let tv = c.trn_val as u8;
                            let mut tgt_s = 4usize;
                            for s in 0..4 {
                                if !board[cur][s].occ { continue; }
                                let max_t = if ab_active(&board, cur, s, stadium, turn) && board[cur][s].card.ab_op == 15 && board[cur][s].card.ab_val == 9 { 2 } else { 1 };
                                if board[cur][s].tool_count() >= max_t { continue; }
                                let scard = board[cur][s].card;
                                let ok = match tv {
                                    2 => scard.has_type(0),
                                    3 => scard.stage == 1,
                                    4 => scard.is_ancient(),
                                    7 | 10 => scard.stage == 0,
                                    8 => scard.has_type(2),
                                    9 => scard.stage == 2,
                                    11 => scard.retreat >= 3,
                                    12 | 13 => scard.has_type(7),
                                    14 => s > 0, // Protective Poncho goes on Bench!
                                    16 => scard.is_future(),
                                    17 => scard.name_hash == (c.trn_h1 & 0xffff) as u16,
                                    18 => scard.is_ub(),
                                    19 | 26 => scard.has_type(6),
                                    25 => scard.has_type(3),
                                    _ => true,
                                };
                                if ok { tgt_s = s; break; }
                            }
                            if tgt_s >= 4 { playable = false; }
                            else { sc += if tgt_s == 0 { w[20] } else { w[20] >> 1 }; f1 = 20; v1 = 1.0; }
                        }
                    }
                    6 => {
                        match c.trn_sub {
                            1 => {
                                if turn < 2 || evo_lock[cur] != 0 { playable = false; }
                                else {
                                    let mut ok = false;
                                    for hi2 in 0..hand_len[cur] {
                                        let evc = hands[cur][hi2];
                                        if evc.is_pokemon == 1 && evc.stage == 2 {
                                            for s in 0..4 {
                                                if !board[cur][s].occ || (s == 0 && opp_aero_lock) { continue; }
                                                let evo_ok = evc.evo_group == 0 || board[cur][s].card.evo_group == 0 || board[cur][s].card.evo_group == evc.evo_group;
                                                if board[cur][s].card.stage == 0 && evo_ok && board[cur][s].turn_placed < turn { ok = true; break; }
                                            }
                                            if ok { break; }
                                        }
                                    }
                                    playable = ok;
                                }
                                sc += w[4] + ((w[13] * 45) + (w[15] * 35)) / 100; f1 = 4; v1 = 1.0;
                            }
                            2 => {
                                // Quick-Grow Extract (v=0): [G], turn>=2, turn_placed<turn; Wallace (v=50): [W], max_hp<=50, T1 & same-turn ALLOWED!
                                let tf = (c.trn_cond.saturating_sub(1)) as u8;
                                let is_wallace = c.trn_val > 0;
                                let max_hp_lim = if is_wallace { c.trn_val as i16 } else { 999 };
                                let mut ok = false;
                                if evo_lock[cur] == 0 && lib_len[cur] > 0 && (is_wallace || turn >= 2) {
                                    for s in 0..4 {
                                        if !board[cur][s].occ || (s == 0 && opp_aero_lock) { continue; }
                                        if !is_wallace && board[cur][s].turn_placed >= turn { continue; }
                                        let bc = board[cur][s].card;
                                        if !bc.has_type(tf) || board[cur][s].max_hp > max_hp_lim { continue; }
                                        for li in 0..lib_len[cur] {
                                            let evc = libs[cur][li];
                                            let evo_ok = evc.evo_group == 0 || bc.evo_group == 0 || bc.evo_group == evc.evo_group;
                                            if evc.is_pokemon == 1 && evc.stage == bc.stage + 1 && evo_ok && evc.has_type(tf) {
                                                ok = true; break;
                                            }
                                        }
                                        if ok { break; }
                                    }
                                }
                                playable = ok;
                                sc += w[4]; f1 = 4; v1 = 0.8;
                            }
                            3 => {
                                playable = !retreated && count_bench(&board[cur]) > 0 && eff_retreat_cost(&board, cur, stadium, turn, retreat_discount) > 0;
                                sc += w[18] >> 1; f1 = 18; v1 = 0.5;
                            }
                            4 => {
                                playable = count_bench(&board[cur]) > 0 && board[cur][0].occ && match c.trn_val {
                                    1 => board[cur][0].hp < board[cur][0].max_hp,
                                    2 => board[cur][0].card.stage == 1,
                                    3 => {
                                        // Rising Star (C1-130): >= 3 distinct Pokémon types on own board!
                                        let mut tmask = 0u32;
                                        for s in 0..4 {
                                            if board[cur][s].occ {
                                                let tc1 = board[cur][s].card.type_code;
                                                let tc2 = board[cur][s].card.type2_code;
                                                if tc1 < 10 { tmask |= 1u32 << tc1; }
                                                if tc2 < 10 { tmask |= 1u32 << tc2; }
                                            }
                                        }
                                        tmask.count_ones() >= 3
                                    }
                                    _ => true,
                                };
                                sc += w[18] >> 1; f1 = 18; v1 = 0.5;
                            }
                            5 | 6 => {
                                let tf = (c.trn_cond.saturating_sub(1)) as u8;
                                let mut ok = false;
                                let start_s = if c.trn_sub == 6 { 1 } else { 0 };
                                for s in start_s..4 { if board[cur][s].occ && board[cur][s].card.has_type(tf) { ok = true; break; } }
                                playable = ok;
                                sc += ((w[13] * 45) + (w[15] * 35)) / 100; f1 = 15; v1 = 0.5;
                            }
                            7 => {
                                let mut ok = false;
                                for s in 0..4 { if board[cur][s].occ && board[cur][s].card.stage == 2 { ok = true; break; } }
                                playable = ok;
                                sc += ((w[13] * 45) + (w[15] * 35)) / 100; f1 = 15; v1 = 0.5;
                            }
                            8 => { playable = board[cur][0].occ && board[cur][0].card.has_type(1) && e_cnt(ds.e_pack[cur], 1) > 0; sc += w[15] >> 1; }
                            9 => {
                                let mut hub = false;
                                for s in 0..4 { if board[cur][s].occ && board[cur][s].card.is_ub() { hub = true; break; } }
                                playable = points[foe] >= 1 && hub && disc_e_total(&ds.e_pack, &ds.e_c, cur) > 0;
                                sc += w[15];
                            }
                            10 => {
                                let et = if c.ab_trn_etype < 8 { c.ab_trn_etype as u32 } else { 3 };
                                let max_s = if c.trn_cond == 1 { 1 } else { 4 };
                                let mut hn = false;
                                for s in 0..max_s { if board[cur][s].occ && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) { hn = true; break; } }
                                playable = hn && e_cnt(ds.e_pack[cur], et) > 0;
                                sc += w[15];
                            }
                            11 => {
                                let mut ha = false;
                                for s in 0..4 { if board[cur][s].occ && board[cur][s].card.is_ancient() { ha = true; break; } }
                                playable = ha && disc_e_total(&ds.e_pack, &ds.e_c, cur) > 0;
                                sc += w[15];
                            }
                            12 | 13 => {
                                let mut hn = false;
                                for s in 0..4 { if board[cur][s].occ && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) { hn = true; break; } }
                                // Kiawe (13) ENDS TURN! Don't play if we can attack profitably right now
                                playable = hn && (c.trn_sub == 12 || turn == 1 || board[cur][0].energy < 2);
                                sc += w[15];
                            }
                            14 => {
                                let mut be = false;
                                for s in 1..4 {
                                    if !board[cur][s].occ || board[cur][s].energy == 0 { continue; }
                                    if c.trn_val == 2 {
                                        if (e_type_mask(board[cur][s].e_pack) & 0x0eu32) != 0 { be = true; break; } // Elemental Switch [R]/[W]/[L]
                                    } else { be = true; break; }
                                }
                                playable = board[cur][0].occ && be;
                                sc += w[14];
                            }
                            15 => {
                                let mut be = false;
                                if c.trn_val == 2 {
                                    // Juggler: >=3 different types of Energy across own Pokémon in play
                                    let mut bm = 0u32;
                                    for s in 0..4 { if board[cur][s].occ { bm |= e_type_mask(board[cur][s].e_pack); } }
                                    if bm.count_ones() >= 3 {
                                        for s in 1..4 { if board[cur][s].occ && board[cur][s].energy > 0 { be = true; break; } }
                                    }
                                    playable = board[cur][0].occ && be;
                                } else {
                                    // Lt. Surge ([L]) / Genome Converter Y ([P] from Benched [P])
                                    let et = c.ab_trn_etype as u32;
                                    for s in 1..4 {
                                        if !board[cur][s].occ { continue; }
                                        if et == 4 && !board[cur][s].card.has_type(4) { continue; }
                                        if et < 8 { if e_cnt(board[cur][s].e_pack, et) > 0 { be = true; break; } }
                                        else if board[cur][s].energy > 0 { be = true; break; }
                                    }
                                    playable = board[cur][0].occ && board[cur][0].card.matches_trn_hashes(c.trn_h1, c.trn_h2) && be;
                                }
                                sc += w[14];
                            }
                            16 => {
                                // Barry: Snorlax/Heracross/Staraptor cost -2 this turn
                                playable = turn >= 2 && board[cur][0].occ && board[cur][0].card.matches_trn_hashes(c.trn_h1, c.trn_h2);
                                sc += w[14];
                            }
                            _ => { playable = false; }
                        }
                    }
                    7 => {
                        let sv = c.trn_val as u8;
                        if stadium == sv { playable = false; }
                        else { sc += w[6] >> 1; f1 = 6; v1 = 0.5; }
                    }
                    _ => { playable = false; }
                }

                if playable {
                    n_opts += 1;
                    if sc > best_score {
                        best_score = sc; best_kind = 3; best_a = hi;
                        chosen_f0 = 7; chosen_f1 = f1; chosen_v1 = v1;
                    }
                }
            }

            // 5. Energy attach from Energy Zone (color-aware AI; respects Banette ST_NO_ENERGY_ATTACH on Active!)
            if !energy_attached && turn_etype < 8 {
                for s in 0..4 {
                    if !board[cur][s].occ { continue; }
                    if s == 0 && (board[cur][0].status & ST_NO_ENERGY_ATTACH) != 0 { continue; }
                    n_opts += 1;
                    let bc = board[cur][s].card;
                    let max_c = if bc.a2_cost != 255 && bc.a2_cost > bc.a1_cost { bc.a2_cost } else if bc.a1_cost != 255 { bc.a1_cost } else { 1 };
                    let mut extra_need = 0i32;
                    let mut extra_et: u8 = 255;
                    if bc.a1_op1 == 7 && (bc.a1_val1 & 0xff) == 0 {
                        extra_need = (bc.a1_val1 >> 16) & 0xff;
                        extra_et = bc.a1_eff_etype;
                    } else if bc.a2_cost != 255 && bc.a2_op1 == 7 && (bc.a2_val1 & 0xff) == 0 {
                        extra_need = (bc.a2_val1 >> 16) & 0xff;
                        extra_et = bc.a2_eff_etype;
                    }
                    let have_t = eff_typed_energy(&board, cur, s, turn_etype as u32, stadium, turn);
                    let mut req_t = card_max_req_t(&bc, turn_etype as u32);
                    if extra_et == turn_etype { req_t += extra_need; }
                    let color_shortfall = have_t < req_t;
                    let need_b = eff_energy(&board, cur, s, stadium, turn) < (max_c as i32) + extra_need;
                    let chip_b = if ab_active(&board, cur, s, stadium, turn) && bc.ab_op == 7 && bc.ab_val < 100
                        && (bc.ab_trn_etype == 255 || bc.ab_trn_etype == turn_etype) {
                        (w[21] * 45) / 100
                    } else {
                        0
                    };
                    let demand_sc = if color_shortfall { w[15] + (w[15] >> 1) } else if need_b { w[15] } else { 0 };
                    let sc = w[13]
                        + (if s == 0 { w[14] } else { 0 })
                        + demand_sc
                        + chip_b
                        + ((bc.power_q * w[16]) >> 10)
                        + ((bc.bonus_q * 25) / 100);
                    if sc > best_score {
                        best_score = sc; best_kind = 5; best_a = s;
                        chosen_f0 = 13; chosen_f1 = if s == 0 { 14 } else { 15 }; chosen_v1 = if s == 0 || need_b || color_shortfall { 1.0 } else { 0.0 };
                    }
                }
            }

            // 6. Retreat
            let active_ex_blocked = board[cur][0].occ && board[foe][0].occ
                && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 10
                && board[cur][0].card.is_ex();
            let r_cost = eff_retreat_cost(&board, cur, stadium, turn, retreat_discount);
            let cant_ret = board[cur][0].occ && (board[cur][0].status & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CANT_RETREAT)) != 0;
            if !retreated && board[cur][0].occ && !cant_ret && eff_energy(&board, cur, 0, stadium, turn) >= r_cost {
                let foe_dmg = if board[foe][0].occ { (board[foe][0].card.power_q * 100) >> 10 } else { 0 };
                for s in 1..4 {
                    if board[cur][s].occ {
                        n_opts += 1;
                        let endg_b = ((board[cur][0].hp as i32) <= foe_dmg && board[cur][s].hp > board[cur][0].hp)
                            || (active_ex_blocked && !board[cur][s].card.is_ex());
                        let sc = w[17] + (if endg_b { w[18] } else { 0 });
                        if sc > best_score {
                            best_score = sc; best_kind = 6; best_a = s;
                            chosen_f0 = 17; chosen_f1 = 18; chosen_v1 = if endg_b { 1.0 } else { 0.0 };
                        }
                    }
                }
            }

            // 7. Dual-Attack Selection (+ Memory Light tool 28 / Celebi ab_op=15 val=10 prev_card attacks!)
            let cant_atk = board[cur][0].occ && (board[cur][0].status & (ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CANT_ATK_SELF | ST_CANT_ATK_OPP)) != 0;
            // Turn 1 skips normal energy generation, not the attack payment check.
            if board[cur][0].occ && !cant_atk {
                let atk_c = board[cur][0].card;
                let can_prev_atk = board[cur][0].has_prev && (board[cur][0].has_tool(28) || (ab_active(&board, cur, 0, stadium, turn) && atk_c.ab_op == 15 && atk_c.ab_val == 10));
                let max_ai: usize = if can_prev_atk { 4 } else { 2 };
                let my_barry = if barry_disc > 0 && atk_c.matches_trn_hashes(barry_h1, barry_h2) { barry_disc } else { 0 };
                for ai in 0..max_ai {
                    if ai == 0 && (board[cur][0].status & ST_CANT_USE_A1) != 0 { continue; }
                    if ai == 1 && (board[cur][0].status & ST_CANT_USE_A2) != 0 { continue; }
                    let src_a = if ai < 2 { atk_c } else { board[cur][0].prev_card };
                    let (ac, aec, aet, af, ad, ao1, av1, ao2, av2, aaux) = if (ai & 1) == 0 {
                        (src_a.a1_cost, src_a.a1_ecost, src_a.a1_eff_etype, src_a.a1_flags, src_a.a1_dmg, src_a.a1_op1, src_a.a1_val1, src_a.a1_op2, src_a.a1_val2, src_a.a1_aux)
                    } else {
                        (src_a.a2_cost, src_a.a2_ecost, src_a.a2_eff_etype, src_a.a2_flags, src_a.a2_dmg, src_a.a2_op1, src_a.a2_val1, src_a.a2_op2, src_a.a2_val2, src_a.a2_aux)
                    };
                    if !can_pay_attack(&board, cur, foe, ac, aec, af, my_barry, lib_len[cur], hand_len[cur], stadium, turn) { continue; }
                    let (raw_d, is_special) = eval_live_attack_dmg_v3(
                        &board, cur, foe, ac, aec, aet, ad, ao1, av1, aaux,
                        &hands, &hand_len, &libs, &lib_len,
                        supporter_used, &ko_last_turn, &points, &pts_last_turn, &ko_count,
                        &sweets_used_last, &sweets_total, &ds.poke, &ds.poke_p, &ds.item, &ds.supp, &ds.quick_grow, &ds.volbeat,
                        stadium, turn,
                    );
                    if raw_d <= 0 && !is_special && ao1 == 0 && ao2 == 0 { continue; }
                    let ign_eff = (af & AF_IGNORE_EFFECTS) != 0;
                    if active_ex_blocked && !ign_eff && !is_special && ao1 != 8 && ao1 != 13 && ao1 != 18 && ao1 != 1 && ao2 == 0 { continue; }

                    let (mod_net, _) = calc_passive_dmg_mods(
                        &board, cur, foe, af, raw_d, dmg_boost, dmg_boost_fire, dmg_boost_ex, dmg_boost_ex_f,
                        named_boost, named_boost_h1, named_boost_h2, named_flags, eevee_boost, cur_team_boost, cur_team_boost_type,
                        points[cur], stadium, team_shield[foe], team_shield_type[foe], turn,
                    );
                    n_opts += 1;
                    let total_dmg = if is_special { raw_d } else if raw_d > 0 { (raw_d + mod_net).max(0) } else { 0 };
                    let ko_b = board[foe][0].occ && total_dmg >= board[foe][0].hp;
                    let eff_b = if ao1 != 0 || ao2 != 0 { w[12] } else { 0 };
                    let snipe_b = if ao1 == 8 || ao2 == 8 { w[21] >> 1 } else { 0 };
                    let has_disc = ao1 == 10 || ao2 == 10;
                    let heavy_rec = (ao1 == 9 && (av1 & 0xff) >= 40) || (ao2 == 9 && (av2 & 0xff) >= 40);
                    let pen = if has_disc && !ko_b { (w[15] >> 2).max(0) } else if heavy_rec && board[cur][0].hp <= 50 { w[11] >> 1 } else { 0 };
                    let sc = w[9] + (((total_dmg as i32) * w[10]) / 100) + (if ko_b { w[11] } else { 0 }) + eff_b + snipe_b + ((atk_c.bonus_q * 40) / 100) - pen;
                    if sc > best_score {
                        best_score = sc; best_kind = 7; best_a = ai;
                        chosen_f0 = 9; chosen_f1 = if ko_b { 11 } else { 10 }; chosen_v1 = if ko_b { 1.0 } else { (total_dmg as f32) * 0.01 };
                    }
                }
            }

            if do_track && n_opts > 1 {
                feat_sum[chosen_f0] += 1.0;
                if chosen_f1 < FEATURES { feat_sum[chosen_f1] += chosen_v1; }
                feat_cnt += 1;
            }

            // Losing a tool, stadium, energy or HP aura can KO either side.
            // Clear fallen reserves before promotion. Each KO can remove
            // another aura, so recheck the team before scoring the action.
            macro_rules! settle_hp_loss {
                () => {{
                    for victim in [foe, cur] {
                        for _ in 0..4 {
                            let Some(s) = (0..4).rev().find(|&s| board[victim][s].occ && board[victim][s].hp <= 0) else { break };
                            if s == 0 {
                                handle_active_ko(victim, 1 - victim, false, 0, stadium, turn,
                                    &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn,
                                    &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                            } else {
                                handle_bench_ko(victim, 1 - victim, s, false, stadium, turn,
                                    &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn,
                                    &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                            }
                        }
                    }
                }};
            }
            match best_kind {
                0 => {
                    if RECORD { push_replay_step(turn, cur, 11, -1, 0, 0, &points, &board, &hand_len, &lib_len); }
                    break;
                }
                1 => {
                    let c = hands[cur][best_a];
                    board[cur][best_b] = Slot { occ: true, card: c, hp: c.hp, max_hp: c.hp, turn_placed: turn, ..Slot::default() };
                    hand_len[cur] -= 1;
                    hands[cur][best_a] = hands[cur][hand_len[cur]];
                    sync_team_hp(&mut board, cur, stadium, turn);
                    cure_status_immunity_team(&mut board, cur, stadium, turn);
                    if RECORD { push_replay_step(turn, cur, 4, c.slot_id as i32, best_b as i32, 0, &points, &board, &hand_len, &lib_len); }
                    // On-Bench Triggers (ab_op == 6)
                    if ab_active(&board, cur, best_b, stadium, turn) && c.ab_op == 6 {
                        match c.ab_val {
                            1 => {
                                let walling_ex = board[cur][0].occ && ab_active(&board, cur, 0, stadium, turn) && board[cur][0].card.ab_op == 10 && board[foe][0].occ && board[foe][0].card.is_ex();
                                let mut tot_e = 0u8;
                                for k in 0..4 { if board[cur][k].occ && k != best_b { tot_e = tot_e.saturating_add(board[cur][k].energy); } }
                                let need_e = if c.a1_cost != 255 { c.a1_cost.max(2) } else { 3 };
                                if !walling_ex && tot_e >= need_e {
                                    let mut dst_tmp = board[cur][best_b];
                                    for k in 0..4 {
                                        if board[cur][k].occ && k != best_b {
                                            slot_move_all_e(&mut board[cur][k], &mut dst_tmp);
                                        }
                                    }
                                    board[cur][best_b] = dst_tmp;
                                    board[cur][0].status &= !ST_LEAVE_ACTIVE_CLEAR;
                                    board[cur][0].stack_boost = 0;
                                    board[cur][0].vuln_foe = 0;
                                    board[cur].swap(0, best_b);
                                    board[cur][0].status = (board[cur][0].status | ST_SWITCHED_IN) & !ST_HAS_ATTACKED;
                                    cure_status_immunity_team(&mut board, cur, stadium, turn);
                                    if RECORD { push_replay_step(turn, cur, 7, c.slot_id as i32, 0, 6 | ((tot_e as i32) << 8), &points, &board, &hand_len, &lib_len); }
                                }
                            }
                            2 => {
                                if count_bench(&board[foe]) > 0 {
                                    let pick = best_bench_promote(&board[foe]);
                                    if pick < 4 {
                                        board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR;
                                        board[foe][0].stack_boost = 0;
                                        board[foe][0].vuln_foe = 0;
                                        board[foe].swap(0, pick);
                                        board[foe][0].status &= !ST_HAS_ATTACKED;
                                        if RECORD { push_replay_step(turn, cur, 7, c.slot_id as i32, best_b as i32, 7 | (1 << 8), &points, &board, &hand_len, &lib_len); }
                                    }
                                }
                            }
                            3 => {
                                if !heal_blocked && board[cur][0].occ && board[cur][0].card.has_type(0) {
                                    board[cur][0].hp = (board[cur][0].hp + 20).min(board[cur][0].max_hp);
                                    if RECORD { push_replay_step(turn, cur, 7, c.slot_id as i32, best_b as i32, 15 | (20 << 8), &points, &board, &hand_len, &lib_len); }
                                }
                            }
                            _ => {}
                        }
                    }
                }
                2 => {
                    let c = hands[cur][best_a];
                    let old_c = board[cur][best_b].card;
                    let damage = board[cur][best_b].max_hp - board[cur][best_b].hp;
                    board[cur][best_b].has_prev = true;
                    board[cur][best_b].prev_card = old_c;
                    board[cur][best_b].card = c;
                    board[cur][best_b].status &= !(ST_SPECIAL_MASK | ST_SWITCHED_IN);
                    board[cur][best_b].turn_placed = turn;
                    ability_used_mask &= !(1u8 << best_b);
                    hand_len[cur] -= 1;
                    hands[cur][best_a] = hands[cur][hand_len[cur]];
                    sync_team_hp(&mut board, cur, stadium, turn);
                    cure_status_immunity_team(&mut board, cur, stadium, turn);

                    // Preserve damage across changes in eligibility for HP bonuses.
                    board[cur][best_b].hp = board[cur][best_b].max_hp - damage;
                    let evo_trig = if board[cur][best_b].hp <= 0 {
                        if best_b == 0 {
                            handle_active_ko(cur, foe, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                        } else {
                            handle_bench_ko(cur, foe, best_b, false, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                        }
                        0
                    } else {
                        exec_on_evolve_ab5(
                            &c, cur, foe, best_b, stadium, turn, heal_blocked, &mut guaranteed_heads,
                            &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn,
                            &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng,
                        )
                    };
                    settle_hp_loss!();
                    if RECORD { push_replay_step(turn, cur, 5, c.slot_id as i32, best_b as i32, evo_trig, &points, &board, &hand_len, &lib_len); }
                    let w_res = check_winner_tiebreak(&points, &board);
                    if w_res != 255 {
                        *points_out = points;
                        return finish_game(w_res, turn, track_feat, feat_cnt, &feat_sum, feat_out);
                    }
                }
                3 => {
                    let mut c = hands[cur][best_a];
                    hand_len[cur] -= 1;
                    hands[cur][best_a] = hands[cur][hand_len[cur]];
                    if c.is_supporter() { supporter_used = true; }
                    let is_lucky_ice_pop = c.trn_kind == 2 && c.trn_sub == 8;
                    if !c.is_tool() && !c.is_stadium() && !is_lucky_ice_pop {
                        record_discard_card(&c, cur, &mut ds);
                    }
                    let orig_slot_id = c.slot_id as i32;
                    let orig_trn_kind = c.trn_kind as i32;
                    let mut rep_val = c.trn_val;
                    let mut end_turn_now = false;

                    // Penny (k1_s23): pick a random Supporter (excluding Penny) from opponent's deck and execute its effect!
                    let mut skip_exec = false;
                    if c.trn_kind == 1 && c.trn_sub == 23 {
                        let mut pick_pos = 20usize;
                        let mut matches = 0u32;
                        for li in 0..lib_len[foe] {
                            let lc = libs[foe][li];
                            if lc.is_supporter() && !(lc.trn_kind == 1 && lc.trn_sub == 23) {
                                matches += 1;
                                if (rng.next_u32() % matches) == 0 { pick_pos = li; }
                            }
                        }
                        if pick_pos < lib_len[foe] {
                            c = libs[foe][pick_pos];
                        } else {
                            skip_exec = true;
                        }
                    }

                    // Helper check for Gholdengo B4a Luxury Coin (reroll trainer coin flip once)
                    let mut has_gholdengo = false;
                    if !gholdengo_used {
                        for s in 0..4 {
                            if ab_active(&board, cur, s, stadium, turn) && board[cur][s].card.ab_op == 15 && board[cur][s].card.ab_val == (12 | (1 << 8)) {
                                has_gholdengo = true; break;
                            }
                        }
                    }
                    let gh_before = has_gholdengo;

                    if !skip_exec {
                    match c.trn_kind {
                        1 => {
                            match c.trn_sub {
                                1 => { for _ in 0..(c.trn_val.clamp(1, 3)) { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); } }
                                2 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 0, 0, 0, &mut rng); }
                                3 => {
                                    let want = hand_len[foe];
                                    shuffle_hand_into_deck(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, &mut rng);
                                    for _ in 0..want { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); }
                                }
                                4 => {
                                    let mn = hand_len[cur]; let fn_ = hand_len[foe];
                                    shuffle_hand_into_deck(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, &mut rng);
                                    shuffle_hand_into_deck(&mut libs, &mut lib_len, &mut hands, &mut hand_len, foe, &mut rng);
                                    for _ in 0..mn { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); }
                                    for _ in 0..fn_ { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, foe); }
                                }
                                5 => {
                                    if c.trn_val == 1 {
                                        // Exchange with an existing deck Pokémon. The offered card
                                        // must never be part of the random draw.
                                        let offered = hands[cur][..hand_len[cur]].iter()
                                            .position(|card| card.is_pokemon == 1 && !card.is_fossil());
                                        if let Some(k) = offered {
                                            if search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 1, 0, 0, &mut rng) {
                                                hand_len[cur] -= 1;
                                                libs[cur][lib_len[cur]] = hands[cur][k];
                                                lib_len[cur] += 1;
                                                hands[cur][k] = hands[cur][hand_len[cur]];
                                                shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                                            }
                                        }
                                    } else {
                                        // May (v=2): search up to 2 random Pokémon -> put back `got` hand Pokémon -> shuffle!
                                        let mut got = 0;
                                        for _ in 0..2 {
                                            if search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 1, 0, 0, &mut rng) { got += 1; }
                                        }
                                        for _ in 0..got {
                                            for k in 0..hand_len[cur] {
                                                if hands[cur][k].is_pokemon == 1 && !hands[cur][k].is_fossil() {
                                                    let pb = hands[cur][k];
                                                    hand_len[cur] -= 1;
                                                    hands[cur][k] = hands[cur][hand_len[cur]];
                                                    if lib_len[cur] < 20 { libs[cur][lib_len[cur]] = pb; lib_len[cur] += 1; }
                                                    break;
                                                }
                                            }
                                        }
                                        shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                                    }
                                }
                                6 => {
                                    search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 2, 0, 0, &mut rng);
                                    search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 2, 0, 0, &mut rng);
                                }
                                7 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 3, 0, 0, &mut rng); }
                                8 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 4, 0, 0, &mut rng); }
                                9 => {
                                    // Serena's Choice: look at top 3, pick best 1 into hand, shuffle remaining back into deck!
                                    let lim = 3usize.min(lib_len[cur]);
                                    if lim > 0 && hand_len[cur] < 12 {
                                        let mut top_c = [CompactCard::default(); 3];
                                        for k in 0..lim {
                                            lib_len[cur] -= 1;
                                            top_c[k] = libs[cur][lib_len[cur]];
                                        }
                                        let mut best_k = 0usize;
                                        let mut best_v = -99999i32;
                                        for k in 0..lim {
                                            let v = top_c[k].power_q + top_c[k].bonus_q + if top_c[k].is_supporter() { 512 } else { 0 };
                                            if v > best_v { best_v = v; best_k = k; }
                                        }
                                        hands[cur][hand_len[cur]] = top_c[best_k];
                                        hand_len[cur] += 1;
                                        for k in 0..lim {
                                            if k != best_k && lib_len[cur] < 20 {
                                                libs[cur][lib_len[cur]] = top_c[k];
                                                lib_len[cur] += 1;
                                            }
                                        }
                                        shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                                    }
                                }
                                10 => {
                                    let h = rng.flip_one_reroll(&mut guaranteed_heads, &mut has_gholdengo);
                                    search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, if h { 5 } else { 6 }, 0, 0, &mut rng);
                                }
                                11 => {
                                    let h = rng.flip_one_reroll(&mut guaranteed_heads, &mut has_gholdengo);
                                    if h { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 5, 0, 0, &mut rng); }
                                }
                                12 => {
                                    let mut mc = 0;
                                    for pp in 0..2 { for ss in 0..4 { if board[pp][ss].occ && board[pp][ss].card.is_mega() { mc += 1; } } }
                                    for _ in 0..mc { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); }
                                }
                                13 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 7, 0, 0, &mut rng); }
                                14 | 15 | 16 => {
                                    // Sightseer / Traveling Merchant / Puppy-Loving Girl: top 4, take matching, shuffle rest into deck!
                                    let lim = 4usize.min(lib_len[cur]);
                                    let mut kept = [CompactCard::default(); 4];
                                    let mut kn = 0usize;
                                    for _ in 0..lim {
                                        lib_len[cur] -= 1;
                                        let top = libs[cur][lib_len[cur]];
                                        let ok = if c.trn_sub == 14 { top.is_pokemon == 1 && top.stage == 1 }
                                            else if c.trn_sub == 15 { top.is_tool() }
                                            else { top.has_puppy() };
                                        if ok && hand_len[cur] < 12 {
                                            hands[cur][hand_len[cur]] = top;
                                            hand_len[cur] += 1;
                                        } else {
                                            kept[kn] = top;
                                            kn += 1;
                                        }
                                    }
                                    for k in 0..kn {
                                        if lib_len[cur] < 20 { libs[cur][lib_len[cur]] = kept[k]; lib_len[cur] += 1; }
                                    }
                                    shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                                }
                                17 => {
                                    // Mythical Slab: if top card is [P] Pokémon -> hand, ELSE put on BOTTOM of deck!
                                    if lib_len[cur] > 0 {
                                        let top = libs[cur][lib_len[cur] - 1];
                                        if top.is_pokemon == 1 && top.has_type(4) && hand_len[cur] < 12 {
                                            lib_len[cur] -= 1;
                                            hands[cur][hand_len[cur]] = top;
                                            hand_len[cur] += 1;
                                        } else if lib_len[cur] > 1 {
                                            for i in (1..lib_len[cur]).rev() {
                                                libs[cur][i] = libs[cur][i - 1];
                                            }
                                            libs[cur][0] = top;
                                        }
                                    }
                                }
                                18 => {
                                    for _ in 0..(c.trn_val.clamp(1, 2)) {
                                        search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 10, c.trn_h1, c.trn_h2, &mut rng);
                                    }
                                }
                                19 => {
                                    let h = rng.flip_until_tails_reroll(&mut guaranteed_heads, &mut has_gholdengo, 5);
                                    for _ in 0..h {
                                        search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 11, 0, 0, &mut rng);
                                    }
                                }
                                20 => {
                                    // Celestic Town Elder (v1: Basic), Fishing Net (v2: Basic [W]), Fisher (v3: flip 3, any [W] Pokémon!)
                                    let dmode = if c.trn_val == 1 { 0 } else if c.trn_val == 2 { 1 } else { 2 };
                                    let want_n = if c.trn_val == 3 {
                                        rng.flip_n_reroll(&mut guaranteed_heads, &mut has_gholdengo, 3)
                                    } else { 1 };
                                    for _ in 0..want_n {
                                        if hand_len[cur] >= 12 { break; }
                                        if let Some(rc) = recover_discard_card(&mut ds, cur, dmode, 0, &mut rng) {
                                            hands[cur][hand_len[cur]] = rc;
                                            hand_len[cur] += 1;
                                        } else { break; }
                                    }
                                }
                                21 => {
                                    // TR Thieving Machine: recover real Item from opp discard (excluding self)
                                    if hand_len[cur] < 12 {
                                        if let Some(rc) = recover_discard_card(&mut ds, foe, 3, c.name_hash, &mut rng) {
                                            hands[cur][hand_len[cur]] = rc;
                                            hand_len[cur] += 1;
                                        }
                                    }
                                }
                                22 => {
                                    // Maintenance: shuffle 2 hand cards into deck -> shuffle -> draw 1!
                                    for _ in 0..2 {
                                        if hand_len[cur] > 0 {
                                            hand_len[cur] -= 1;
                                            let pb = hands[cur][hand_len[cur]];
                                            if lib_len[cur] < 20 { libs[cur][lib_len[cur]] = pb; lib_len[cur] += 1; }
                                        }
                                    }
                                    shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                                    draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur);
                                }
                                24 => {
                                    let tf = c.trn_cond.saturating_sub(1) as i32;
                                    let cnt = (c.trn_val.max(1) as usize).min(4);
                                    for _ in 0..cnt {
                                        search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 15, tf, 0, &mut rng);
                                    }
                                }
                                _ => {}
                            }
                        }
                        2 => {
                            match c.trn_sub {
                                3 => {
                                    // Irida: heal 40 from ALL own Pokémon with [W] energy!
                                    if !heal_blocked {
                                        for s in 0..4 {
                                            if board[cur][s].occ && e_cnt(board[cur][s].e_pack, 2) > 0 {
                                                board[cur][s].hp = (board[cur][s].hp + 40).min(board[cur][s].max_hp);
                                            }
                                        }
                                    }
                                }
                                6 => { if board[cur][0].occ { board[cur][0].status &= !ST_SPECIAL_MASK; } }
                                7 => {
                                    // Big Malasada: heal 10 Active & cure 1 random Special Condition!
                                    if board[cur][0].occ {
                                        if !heal_blocked { board[cur][0].hp = (board[cur][0].hp + 10).min(board[cur][0].max_hp); }
                                        cure_one_random_status(&mut board[cur][0], &mut rng);
                                    }
                                }
                                8 => {
                                    // Lucky Ice Pop: heal 20 Active, coin heads return to hand (do NOT discard if heads!)
                                    let mut returned = false;
                                    if !heal_blocked && board[cur][0].occ && board[cur][0].hp < board[cur][0].max_hp {
                                        board[cur][0].hp = (board[cur][0].hp + 20).min(board[cur][0].max_hp);
                                        let h = rng.flip_one_reroll(&mut guaranteed_heads, &mut has_gholdengo);
                                        if h && hand_len[cur] < 12 {
                                            hands[cur][hand_len[cur]] = c;
                                            hand_len[cur] += 1;
                                            returned = true;
                                        }
                                    }
                                    if !returned && is_lucky_ice_pop {
                                        record_discard_card(&c, cur, &mut ds);
                                    }
                                }
                                9 => {
                                    // Sweet Honey: flip until tails * 20, heal any damaged own Pokémon (with Gholdengo reroll!)
                                    let h = (rng.flip_until_tails_reroll(&mut guaranteed_heads, &mut has_gholdengo, 6) * 20) as i16;
                                    if !heal_blocked && h > 0 {
                                        let mut best_s = 4usize;
                                        let mut best_miss = 0i16;
                                        for s in 0..4 {
                                            if board[cur][s].occ {
                                                let miss = board[cur][s].max_hp - board[cur][s].hp;
                                                if miss > best_miss { best_miss = miss; best_s = s; }
                                            }
                                        }
                                        if best_s < 4 {
                                            board[cur][best_s].hp = (board[cur][best_s].hp + h).min(board[cur][best_s].max_hp);
                                        }
                                    }
                                    rep_val = h as i32;
                                }
                                15 => {
                                    // Eevee Bag: heal 20 to all Eevee evos if damaged, else +10 dmg!
                                    let mut any_dmg = false;
                                    for s in 0..4 { if board[cur][s].occ && board[cur][s].card.is_eevee_evo() && board[cur][s].hp < board[cur][s].max_hp { any_dmg = true; break; } }
                                    if any_dmg && !heal_blocked {
                                        for s in 0..4 { if board[cur][s].occ && board[cur][s].card.is_eevee_evo() { board[cur][s].hp = (board[cur][s].hp + 20).min(board[cur][s].max_hp); } }
                                    } else {
                                        eevee_boost += 10;
                                    }
                                }
                                16 => {
                                    // Acerola: move 40 damage from Palossand/Mimikyu to opp Active!
                                    for s in 0..4 {
                                        if board[cur][s].occ && board[cur][s].hp < board[cur][s].max_hp && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) {
                                            let mv = (board[cur][s].max_hp - board[cur][s].hp).min(40);
                                            board[cur][s].hp += mv;
                                            if board[foe][0].occ {
                                                board[foe][0].hp -= mv;
                                                handle_active_ko(foe, cur, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                            }
                                            break;
                                        }
                                    }
                                }
                                _ => {
                                    // Targeted single-pokemon heal (1=Potion, 2=Erika, 4=Lillie, 5=PCL, 10=SuperPotion, 11=Diantha, 12=Mallow, 13=Whitney, 14=Marlon)
                                    let mut best_s = 4usize;
                                    let mut best_miss = -1i16;
                                    for s in 0..4 {
                                        if !board[cur][s].occ { continue; }
                                        let scard = board[cur][s].card;
                                        let ok = match c.trn_sub {
                                            2 => scard.has_type((c.trn_cond - 1) as u8),
                                            4 => scard.stage == 2,
                                            10 => board[cur][s].energy > 0,
                                            11 => scard.has_type(4) && e_cnt(board[cur][s].e_pack, 4) >= 2,
                                            12 | 13 | 14 => scard.matches_trn_hashes(c.trn_h1, c.trn_h2),
                                            _ => true,
                                        };
                                        if ok {
                                            let miss = board[cur][s].max_hp - board[cur][s].hp;
                                            if miss > best_miss { best_miss = miss; best_s = s; }
                                        }
                                    }
                                    if best_s < 4 {
                                        if !heal_blocked && best_miss > 0 {
                                            let h = (c.trn_val as i16).min(board[cur][best_s].max_hp);
                                            board[cur][best_s].hp = (board[cur][best_s].hp + h).min(board[cur][best_s].max_hp);
                                            if c.trn_sub == 10 {
                                                slot_rem_rand_e_disc(&mut board[cur][best_s], 1, &mut rng, &mut ds.e_pack, &mut ds.e_c, cur);
                                            } else if c.trn_sub == 11 {
                                                slot_rem_typed_e_disc(&mut board[cur][best_s], 4, 2, &mut ds.e_pack, &mut ds.e_c, cur);
                                            } else if c.trn_sub == 12 {
                                                record_disc_slot_all_e(&mut ds.e_pack, &mut ds.e_c, cur, &board[cur][best_s]);
                                                slot_clear_e(&mut board[cur][best_s]);
                                            }
                                        }
                                        if c.trn_sub == 5 { board[cur][best_s].status &= !ST_SPECIAL_MASK; }
                                        else if c.trn_sub == 13 { board[cur][best_s].status &= !(ST_SLEEP | ST_DEEP_SLEEP | ST_PARALYZE | ST_CONFUSE); }
                                    }
                                }
                            }
                        }
                        3 => {
                            match c.trn_sub {
                                1 | 4 => {
                                    let pick = best_bench_promote(&board[foe]);
                                    if pick < 4 { board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR; board[foe][0].stack_boost = 0; board[foe][0].vuln_foe = 0; board[foe].swap(0, pick); board[foe][0].status &= !ST_HAS_ATTACKED; }
                                }
                                2 => {
                                    let mut pick = 4usize;
                                    for bs in 1..4 { if board[foe][bs].occ && board[foe][bs].hp < board[foe][bs].max_hp && (pick == 4 || board[foe][bs].hp < board[foe][pick].hp) { pick = bs; } }
                                    if pick < 4 { board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR; board[foe][0].stack_boost = 0; board[foe][0].vuln_foe = 0; board[foe].swap(0, pick); board[foe][0].status &= !ST_HAS_ATTACKED; }
                                }
                                3 => {
                                    let mut pick = 4usize;
                                    for bs in 1..4 { if board[foe][bs].occ && (pick == 4 || board[foe][bs].hp < board[foe][pick].hp) { pick = bs; } }
                                    if pick < 4 { board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR; board[foe][0].stack_boost = 0; board[foe][0].vuln_foe = 0; board[foe].swap(0, pick); board[foe][0].status &= !ST_HAS_ATTACKED; }
                                }
                                5 => {
                                    shuffle_hand_into_deck(&mut libs, &mut lib_len, &mut hands, &mut hand_len, foe, &mut rng);
                                    for _ in 0..3 { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, foe); }
                                }
                                6 => {
                                    shuffle_hand_into_deck(&mut libs, &mut lib_len, &mut hands, &mut hand_len, foe, &mut rng);
                                    let want = (3usize.saturating_sub(points[foe] as usize)).max(1);
                                    for _ in 0..want { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, foe); }
                                }
                                7 => {
                                    while hand_len[foe] > 4 {
                                        hand_len[foe] -= 1;
                                        let dc = hands[foe][hand_len[foe]];
                                        record_discard_card(&dc, foe, &mut ds);
                                    }
                                }
                                8 => {
                                    let mut did = false;
                                    for k in 0..hand_len[foe] {
                                        if hands[foe][k].is_supporter() {
                                            let sb = hands[foe][k]; hand_len[foe] -= 1; hands[foe][k] = hands[foe][hand_len[foe]];
                                            if lib_len[foe] < 20 { libs[foe][lib_len[foe]] = sb; lib_len[foe] += 1; }
                                            did = true;
                                            break;
                                        }
                                    }
                                    if did { shuffle_deck(&mut libs, &lib_len, foe, &mut rng); }
                                }
                                9 => {
                                    // One uniform choice over the remaining cards, not over players.
                                    let total = hand_len[cur] + hand_len[foe];
                                    if total > 0 {
                                        let pick = (rng.next_u32() as usize) % total;
                                        let (owner, idx) = if pick < hand_len[cur] {
                                            (cur, pick)
                                        } else {
                                            (foe, pick - hand_len[cur])
                                        };
                                        let card = hands[owner][idx];
                                        hand_len[owner] -= 1;
                                        hands[owner][idx] = hands[owner][hand_len[owner]];
                                        libs[owner][lib_len[owner]] = card;
                                        lib_len[owner] += 1;
                                        shuffle_deck(&mut libs, &lib_len, owner, &mut rng);
                                    }
                                }
                                10 => {
                                    // v1 (Guzma): discard all opp Tools; v2 (Elesa): return ALL Tools (both sides) to owners' hands!
                                    let sides: &[usize] = if c.trn_val == 2 { &[0, 1] } else { &[foe] };
                                    for &pp in sides {
                                        for s in 0..4 {
                                            if board[pp][s].occ && board[pp][s].tool_count() > 0 {
                                                if board[pp][s].tool != 0 {
                                                    let tc = board[pp][s].tool_card;
                                                    board[pp][s].tool = 0;
                                                    if c.trn_val == 2 && hand_len[pp] < 12 { hands[pp][hand_len[pp]] = tc; hand_len[pp] += 1; }
                                                    else { record_discard_card(&tc, pp, &mut ds); }
                                                }
                                                if board[pp][s].tool2 != 0 {
                                                    let tc2 = board[pp][s].tool2_card;
                                                    board[pp][s].tool2 = 0;
                                                    if c.trn_val == 2 && hand_len[pp] < 12 { hands[pp][hand_len[pp]] = tc2; hand_len[pp] += 1; }
                                                    else { record_discard_card(&tc2, pp, &mut ds); }
                                                }
                                            }
                                        }
                                        sync_team_hp(&mut board, pp, stadium, turn);
                                    }
                                }
                                11 => {
                                    // Field Blower: discard 1 Tool (incl. tool2, either side) OR Stadium!
                                    let mut did = false;
                                    for s in 0..4 {
                                        if !board[foe][s].occ { continue; }
                                        if board[foe][s].tool != 0 {
                                            let tc = board[foe][s].tool_card;
                                            board[foe][s].tool = 0;
                                            record_discard_card(&tc, foe, &mut ds);
                                            sync_team_hp(&mut board, foe, stadium, turn);
                                            did = true; break;
                                        } else if board[foe][s].tool2 != 0 {
                                            let tc2 = board[foe][s].tool2_card;
                                            board[foe][s].tool2 = 0;
                                            record_discard_card(&tc2, foe, &mut ds);
                                            sync_team_hp(&mut board, foe, stadium, turn);
                                            did = true; break;
                                        }
                                    }
                                    if !did && stadium != 0 {
                                        stadium = 0; stadium_owner = 255;
                                        sync_team_hp(&mut board, 0, stadium, turn);
                                        sync_team_hp(&mut board, 1, stadium, turn);
                                        did = true;
                                    }
                                    if !did {
                                        for s in 0..4 {
                                            if !board[cur][s].occ { continue; }
                                            if board[cur][s].tool != 0 {
                                                let tc = board[cur][s].tool_card;
                                                board[cur][s].tool = 0;
                                                record_discard_card(&tc, cur, &mut ds);
                                                sync_team_hp(&mut board, cur, stadium, turn);
                                                break;
                                            } else if board[cur][s].tool2 != 0 {
                                                let tc2 = board[cur][s].tool2_card;
                                                board[cur][s].tool2 = 0;
                                                record_discard_card(&tc2, cur, &mut ds);
                                                sync_team_hp(&mut board, cur, stadium, turn);
                                                break;
                                            }
                                        }
                                    }
                                }
                                12 => {
                                    if board[foe][0].occ && board[foe][0].energy > 0 {
                                        let mut disc = 0i32;
                                        if c.trn_val == 99 {
                                            let h = rng.flip_until_tails_reroll(&mut guaranteed_heads, &mut has_gholdengo, 6);
                                            if h > 0 { disc = slot_rem_rand_e_disc(&mut board[foe][0], h, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe); }
                                        } else if c.trn_val == 2 {
                                            if rng.flip_all_heads_reroll(&mut guaranteed_heads, &mut has_gholdengo, 2) {
                                                disc = slot_rem_rand_e_disc(&mut board[foe][0], 1, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe);
                                            }
                                        } else if c.ab_trn_etype < 8 {
                                            disc = slot_rem_typed_e_disc(&mut board[foe][0], c.ab_trn_etype as u32, 1, &mut ds.e_pack, &mut ds.e_c, foe);
                                        } else {
                                            disc = slot_rem_rand_e_disc(&mut board[foe][0], 1, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe);
                                        }
                                        if disc > 0 { rep_val = disc; }
                                    }
                                }
                                13 => {
                                    if board[foe][0].occ && board[foe][0].energy > 0 {
                                        slot_rem_rand_e_disc(&mut board[foe][0], 2, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe);
                                    }
                                }
                                14 => {
                                    for s in 0..4 {
                                        if board[foe][s].occ && board[foe][s].card.ab_op != 0 && board[foe][s].energy > 0 {
                                            slot_rem_rand_e_disc(&mut board[foe][s], 1, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe); break;
                                        }
                                    }
                                }
                                15 => {
                                    apply_status(&mut board, foe, 0, ST_CONFUSE, stadium, turn, false);
                                    if !rng.flip_one_reroll(&mut guaranteed_heads, &mut has_gholdengo) {
                                        apply_status(&mut board, cur, 0, ST_CONFUSE, stadium, turn, false);
                                    }
                                }
                                16 => { if board[foe][0].occ { board[foe][0].retreat_tax = board[foe][0].retreat_tax.saturating_add(1); } }
                                17 => {
                                    // Pokémon Flute: recover real Basic non-fossil from opp discard onto opp Bench
                                    for bs in 1..4 {
                                        if !board[foe][bs].occ {
                                            if let Some(bc) = recover_discard_card(&mut ds, foe, 0, 0, &mut rng) {
                                                board[foe][bs] = Slot { occ: true, card: bc, hp: bc.hp, max_hp: bc.hp, turn_placed: turn, ..Slot::default() };
                                                sync_team_hp(&mut board, foe, stadium, turn);
                                            }
                                            break;
                                        }
                                    }
                                }
                                18 => {
                                    let mut idx_h = 0;
                                    while idx_h < hand_len[foe] {
                                        if hands[foe][idx_h].is_pokemon == 1 && hands[foe][idx_h].stage == 0 && !hands[foe][idx_h].is_fossil() {
                                            let mut placed = false;
                                            for bs in 1..4 {
                                                if !board[foe][bs].occ {
                                                    let bc = hands[foe][idx_h];
                                                    board[foe][bs] = Slot { occ: true, card: bc, hp: bc.hp, max_hp: bc.hp, turn_placed: turn, ..Slot::default() };
                                                    hand_len[foe] -= 1; hands[foe][idx_h] = hands[foe][hand_len[foe]];
                                                    sync_team_hp(&mut board, foe, stadium, turn);
                                                    placed = true; break;
                                                }
                                            }
                                            if placed { continue; }
                                        }
                                        idx_h += 1;
                                    }
                                }
                                19 => {
                                    for bs in 1..4 {
                                        if board[foe][bs].occ && board[foe][bs].energy > 0 {
                                            let mut src_s = board[foe][bs];
                                            let mut dst_s = board[foe][0];
                                            slot_move_typed_e(&mut src_s, &mut dst_s, 255, 1);
                                            board[foe][bs] = src_s;
                                            board[foe][0] = dst_s;
                                            cure_status_immunity_team(&mut board, foe, stadium, turn);
                                            break;
                                        }
                                    }
                                }
                                20 => {
                                    // v1: Active only; v2/v3/v4: Active OR Bench (prefer most-damaged eligible slot)
                                    let max_s = if c.trn_val == 1 { 1 } else { 4 };
                                    let mut tgt_s = 4usize;
                                    for s in 0..max_s {
                                        if !board[cur][s].occ { continue; }
                                        if s == 0 && count_bench(&board[cur]) == 0 { continue; }
                                        if board[cur][s].hp >= board[cur][s].max_hp || board[cur][s].hp > 60 { continue; }
                                        let sc = board[cur][s].card;
                                        let m = match c.trn_val {
                                            1 => sc.matches_trn_hashes(c.trn_h1, c.trn_h2),
                                            2 => sc.has_type(9),
                                            3 => sc.has_type(2) && !sc.is_ex(),
                                            4 => sc.is_future(),
                                            _ => false,
                                        };
                                        if m { tgt_s = s; break; }
                                    }
                                    if tgt_s < 4 {
                                        let bslot = board[cur][tgt_s];
                                        let bounced = bslot.card;
                                        record_disc_slot_all_e(&mut ds.e_pack, &mut ds.e_c, cur, &bslot);
                                        if bslot.tool != 0 { record_discard_card(&bslot.tool_card, cur, &mut ds); }
                                        if bslot.tool2 != 0 { record_discard_card(&bslot.tool2_card, cur, &mut ds); }
                                        board[cur][tgt_s] = Slot::default();
                                        if tgt_s == 0 {
                                            let prom = best_bench_promote(&board[cur]);
                                            if prom < 4 { board[cur].swap(0, prom); board[cur][0].status &= !ST_HAS_ATTACKED; }
                                        }
                                        sync_team_hp(&mut board, cur, stadium, turn);
                                        if c.trn_val == 4 {
                                            if lib_len[cur] < 20 { libs[cur][lib_len[cur]] = bounced; lib_len[cur] += 1; }
                                            shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                                        } else if hand_len[cur] < 12 {
                                            hands[cur][hand_len[cur]] = bounced; hand_len[cur] += 1;
                                        }
                                    }
                                }
                                _ => {}
                            }
                        }
                        4 => {
                            match c.trn_sub {
                                1 => { dmg_boost += c.trn_val as i16; }
                                2 => { dmg_boost_ex += c.trn_val as i16; }
                                3 => { dmg_boost_ex_f += c.trn_val as i16; } // Korrina: [F]-only vs ex!
                                4 => {
                                    named_boost += c.trn_val as i16; named_boost_h1 = c.trn_h1; named_boost_h2 = c.trn_h2;
                                    if c.trn_cond == 1 { named_flags |= 1; } // Clemont's Backpack / Lorelei: Active + Bench!
                                }
                                5 => {
                                    named_boost += c.trn_val as i16; named_boost_h1 = c.trn_h1; named_boost_h2 = c.trn_h2;
                                    named_flags |= 2; // Nemona: vs ex ONLY!
                                }
                                6 => {
                                    team_shield[cur] += c.trn_val as i16;
                                    team_shield_type[cur] = if c.trn_cond == 253 { 253 } else if c.trn_cond > 0 { (c.trn_cond - 1) as u8 } else { 255 };
                                }
                                7 => { team_shield[cur] += 20; team_shield_type[cur] = 254; } // Beast Wall UB
                                8 => {
                                    for s in 0..4 { if board[cur][s].occ && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) { board[cur][s].shield += 50; } }
                                }
                                9 => {
                                    for s in 0..4 { if board[cur][s].occ && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) { board[cur][s].shield_ex += 100; } }
                                }
                                10 => { guaranteed_heads = true; }
                                11 => { iris_active = true; iris_h1 = c.trn_h1; }
                                12 => {
                                    for s in 0..4 { if board[cur][s].occ && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) { board[cur][s].status |= ST_SURVIVE_10; } }
                                }
                                13 => { drayden_bonus += 1; }
                                14 => {
                                    if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_gholdengo) {
                                        named_boost += c.trn_val as i16; named_boost_h1 = c.trn_h1; named_boost_h2 = c.trn_h2;
                                    }
                                }
                                _ => {}
                            }
                        }
                        5 => {
                            let tv = c.trn_val as u8;
                            for s in 0..4 {
                                if !board[cur][s].occ { continue; }
                                let max_t = if ab_active(&board, cur, s, stadium, turn) && board[cur][s].card.ab_op == 15 && board[cur][s].card.ab_val == 9 { 2 } else { 1 };
                                if board[cur][s].tool_count() >= max_t { continue; }
                                let scard = board[cur][s].card;
                                let ok = match tv {
                                    2 => scard.has_type(0),
                                    3 => scard.stage == 1,
                                    4 => scard.is_ancient(),
                                    7 | 10 => scard.stage == 0,
                                    8 => scard.has_type(2),
                                    9 => scard.stage == 2,
                                    11 => scard.retreat >= 3,
                                    12 | 13 => scard.has_type(7),
                                    14 => s > 0,
                                    16 => scard.is_future(),
                                    17 => scard.name_hash == (c.trn_h1 & 0xffff) as u16,
                                    18 => scard.is_ub(),
                                    19 | 26 => scard.has_type(6),
                                    25 => scard.has_type(3),
                                    _ => true,
                                };
                                if ok {
                                    if board[cur][s].tool == 0 { board[cur][s].tool = tv; board[cur][s].tool_card = c; }
                                    else { board[cur][s].tool2 = tv; board[cur][s].tool2_card = c; }
                                    sync_team_hp(&mut board, cur, stadium, turn);
                                    if tv == 12 && scard.has_type(7) { board[cur][s].status &= !ST_SPECIAL_MASK; }
                                    break;
                                }
                            }
                        }
                        6 => {
                            match c.trn_sub {
                                1 => {
                                    // Rare Candy: Basic -> Stage 2 (from hand! MUST trigger ab_op=5 & sync HP & clear ability_used_mask!)
                                    let mut done = false;
                                    for hi2 in 0..hand_len[cur] {
                                        let evc = hands[cur][hi2];
                                        if evc.is_pokemon == 1 && evc.stage == 2 {
                                            for s in 0..4 {
                                                if !board[cur][s].occ || (s == 0 && opp_aero_lock) { continue; }
                                                let evo_ok = evc.evo_group == 0 || board[cur][s].card.evo_group == 0 || board[cur][s].card.evo_group == evc.evo_group;
                                                if board[cur][s].card.stage == 0 && evo_ok && board[cur][s].turn_placed < turn {
                                                    let old_c = board[cur][s].card;
                                                    board[cur][s].has_prev = true;
                                                    board[cur][s].prev_card = old_c;
                                                    board[cur][s].card = evc;
                                                    board[cur][s].status &= !(ST_SPECIAL_MASK | ST_SWITCHED_IN);
                                                    board[cur][s].turn_placed = turn;
                                                    ability_used_mask &= !(1u8 << s);
                                                    hand_len[cur] -= 1;
                                                    hands[cur][hi2] = hands[cur][hand_len[cur]];
                                                    sync_team_hp(&mut board, cur, stadium, turn);
                                                    cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                    exec_on_evolve_ab5(
                                                        &evc, cur, foe, s, stadium, turn, heal_blocked, &mut guaranteed_heads,
                                                        &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn,
                                                        &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng,
                                                    );
                                                    done = true; break;
                                                }
                                            }
                                            if done { break; }
                                        }
                                    }
                                }
                                2 => {
                                    // Quick-Grow Extract (v=0, [G]) / Wallace (v=50, [W], T1 & same-turn allowed, max_hp <= 50!)
                                    let tf = (c.trn_cond.saturating_sub(1)) as u8;
                                    let is_wallace = c.trn_val > 0;
                                    let max_hp_lim = if is_wallace { c.trn_val as i16 } else { 999 };
                                    let mut evolved = false;
                                    for s in 0..4 {
                                        if !board[cur][s].occ || (s == 0 && opp_aero_lock) { continue; }
                                        if !is_wallace && board[cur][s].turn_placed >= turn { continue; }
                                        let bc = board[cur][s].card;
                                        if !bc.has_type(tf) || board[cur][s].max_hp > max_hp_lim { continue; }
                                        for li in 0..lib_len[cur] {
                                            let evc = libs[cur][li];
                                            let evo_ok = evc.evo_group == 0 || bc.evo_group == 0 || bc.evo_group == evc.evo_group;
                                            if evc.is_pokemon == 1 && evc.stage == bc.stage + 1 && evo_ok && evc.has_type(tf) {
                                                board[cur][s].has_prev = true;
                                                board[cur][s].prev_card = bc;
                                                board[cur][s].card = evc;
                                                board[cur][s].status &= !(ST_SPECIAL_MASK | ST_SWITCHED_IN);
                                                board[cur][s].turn_placed = turn;
                                                ability_used_mask &= !(1u8 << s);
                                                lib_len[cur] -= 1;
                                                libs[cur][li] = libs[cur][lib_len[cur]];
                                                sync_team_hp(&mut board, cur, stadium, turn);
                                                cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                evolved = true; break;
                                            }
                                        }
                                        if evolved { break; }
                                    }
                                }
                                3 => { retreat_discount += c.trn_val; }
                                4 => {
                                    let prom = best_bench_promote(&board[cur]);
                                    if prom < 4 {
                                        board[cur][0].status &= !ST_LEAVE_ACTIVE_CLEAR;
                                        board[cur][0].stack_boost = 0;
                                        board[cur][0].vuln_foe = 0;
                                        board[cur].swap(0, prom);
                                        board[cur][0].status = (board[cur][0].status | ST_SWITCHED_IN) & !ST_HAS_ATTACKED;
                                    }
                                }
                                5 => {
                                    let h = rng.flip_until_tails_reroll(&mut guaranteed_heads, &mut has_gholdengo, 8);
                                    if h > 0 {
                                        for s in 0..4 {
                                            if board[cur][s].occ && board[cur][s].card.has_type(2) {
                                                slot_add_e(&mut board[cur][s], 2, h);
                                                cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                break;
                                            }
                                        }
                                    }
                                    rep_val = h;
                                }
                                6 => {
                                    let h = rng.flip_one_reroll(&mut guaranteed_heads, &mut has_gholdengo);
                                    if h {
                                        for s in 1..4 {
                                            if board[cur][s].occ && board[cur][s].card.has_type(3) {
                                                slot_add_e(&mut board[cur][s], 3, 1);
                                                cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                break;
                                            }
                                        }
                                    }
                                }
                                7 => {
                                    // Wally: attach 1 [C] Energy to Stage 2
                                    for s in 0..4 {
                                        if board[cur][s].occ && board[cur][s].card.stage == 2 {
                                            slot_add_e(&mut board[cur][s], 9, 1);
                                            cure_status_immunity_team(&mut board, cur, stadium, turn);
                                            break;
                                        }
                                    }
                                }
                                8 => {
                                    // Flame Patch: real 1 [R] from discard!
                                    if board[cur][0].occ && board[cur][0].card.has_type(1) && consume_disc_e(&mut ds.e_pack, &mut ds.e_c, cur, 1, 1) > 0 {
                                        slot_add_e(&mut board[cur][0], 1, 1);
                                        cure_status_immunity_team(&mut board, cur, stadium, turn);
                                    }
                                }
                                9 => {
                                    // Lusamine: attach up to 2 real energies from discard to 1 UB!
                                    for s in 0..4 {
                                        if board[cur][s].occ && board[cur][s].card.is_ub() {
                                            for _ in 0..2 {
                                                let mut chosen = 255u32;
                                                for t in 0..8u32 {
                                                    if e_cnt(ds.e_pack[cur], t) > 0 && card_max_req_t(&board[cur][s].card, t) > e_cnt(board[cur][s].e_pack, t) {
                                                        chosen = t; break;
                                                    }
                                                }
                                                if chosen == 255 {
                                                    for t in 0..8u32 { if e_cnt(ds.e_pack[cur], t) > 0 { chosen = t; break; } }
                                                }
                                                if chosen == 255 && ds.e_c[cur] > 0 { chosen = 9; }
                                                if chosen != 255 && consume_disc_e(&mut ds.e_pack, &mut ds.e_c, cur, chosen, 1) > 0 {
                                                    slot_add_e(&mut board[cur][s], chosen, 1);
                                                }
                                            }
                                            cure_status_immunity_team(&mut board, cur, stadium, turn);
                                            break;
                                        }
                                    }
                                }
                                10 => {
                                    let et = if c.ab_trn_etype < 8 { c.ab_trn_etype as u32 } else { 3 };
                                    let max_s = if c.trn_cond == 1 { 1 } else { 4 };
                                    let cnt = c.trn_val.max(1) as i32;
                                    for s in 0..max_s {
                                        if board[cur][s].occ && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) {
                                            let tk = consume_disc_e(&mut ds.e_pack, &mut ds.e_c, cur, et, cnt);
                                            if tk > 0 {
                                                slot_add_e(&mut board[cur][s], et, tk);
                                                cure_status_immunity_team(&mut board, cur, stadium, turn);
                                            }
                                            break;
                                        }
                                    }
                                }
                                11 => {
                                    // Prof. Sada: attach up to 3 DIFFERENT real energy types from discard to Ancient Pokémon!
                                    for s in 0..4 {
                                        if board[cur][s].occ && board[cur][s].card.is_ancient() {
                                            let mut added = 0i32;
                                            for t in 0..8u32 {
                                                if added < 3 && e_cnt(ds.e_pack[cur], t) > 0 && consume_disc_e(&mut ds.e_pack, &mut ds.e_c, cur, t, 1) > 0 {
                                                    slot_add_e(&mut board[cur][s], t, 1);
                                                    added += 1;
                                                }
                                            }
                                            if added < 3 && ds.e_c[cur] > 0 && consume_disc_e(&mut ds.e_pack, &mut ds.e_c, cur, 9, 1) > 0 {
                                                slot_add_e(&mut board[cur][s], 9, 1);
                                            }
                                            cure_status_immunity_team(&mut board, cur, stadium, turn);
                                            break;
                                        }
                                    }
                                }
                                12 => {
                                    // trn_cond == 1 (Fantina): ALL matching named; trn_cond == 0 (Brock/Rika): 1 matching named!
                                    let et = c.ab_trn_etype as u32;
                                    for s in 0..4 {
                                        if board[cur][s].occ && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) {
                                            slot_add_e(&mut board[cur][s], et, c.trn_val);
                                            cure_status_immunity_team(&mut board, cur, stadium, turn);
                                            if c.trn_cond == 0 { break; }
                                        }
                                    }
                                }
                                13 => {
                                    // Kiawe: +2 [R] AND END TURN!
                                    for s in 0..4 {
                                        if board[cur][s].occ && board[cur][s].card.matches_trn_hashes(c.trn_h1, c.trn_h2) {
                                            slot_add_e(&mut board[cur][s], 1, 2);
                                            cure_status_immunity_team(&mut board, cur, stadium, turn);
                                            break;
                                        }
                                    }
                                    end_turn_now = true;
                                }
                                14 => {
                                    let mv_et = if c.trn_val == 2 { 250u32 } else { 255u32 };
                                    for s in 1..4 {
                                        if board[cur][s].occ && board[cur][s].energy > 0 {
                                            let mut src_s = board[cur][s];
                                            let mut dst_s = board[cur][0];
                                            let mv = slot_move_typed_e(&mut src_s, &mut dst_s, mv_et, 1);
                                            board[cur][s] = src_s;
                                            board[cur][0] = dst_s;
                                            if mv > 0 { cure_status_immunity_team(&mut board, cur, stadium, turn); break; }
                                        }
                                    }
                                }
                                15 => {
                                    let mv_et = if c.trn_val == 2 { 255u32 } else { c.ab_trn_etype as u32 };
                                    let mut dst_s = board[cur][0];
                                    for s in 1..4 {
                                        if !board[cur][s].occ || board[cur][s].energy == 0 { continue; }
                                        if c.trn_val == 1 && mv_et == 4 && !board[cur][s].card.has_type(4) { continue; }
                                        slot_move_typed_e(&mut board[cur][s], &mut dst_s, mv_et, 99);
                                        if c.trn_val == 1 && mv_et == 4 { break; } // Genome Converter Y: 1 Benched [P]
                                    }
                                    board[cur][0] = dst_s;
                                    cure_status_immunity_team(&mut board, cur, stadium, turn);
                                }
                                16 => { barry_disc = 2; barry_h1 = c.trn_h1; barry_h2 = c.trn_h2; }
                                _ => {}
                            }
                        }
                        7 => {
                            let new_st = c.trn_val as u8;
                            stadium = new_st;
                            stadium_owner = cur as u8;
                            sync_team_hp(&mut board, 0, stadium, turn);
                            sync_team_hp(&mut board, 1, stadium, turn);
                        }
                        _ => {}
                    }
                    }
                    settle_hp_loss!();
                    if gh_before && !has_gholdengo { gholdengo_used = true; }
                    if RECORD { push_replay_step(turn, cur, 6, orig_slot_id, orig_trn_kind, rep_val, &points, &board, &hand_len, &lib_len); }
                    let w_res = check_winner_tiebreak(&points, &board);
                    if w_res != 255 {
                        *points_out = points;
                        return finish_game(w_res, turn, track_feat, feat_cnt, &feat_sum, feat_out);
                    }
                    if end_turn_now { break; }
                }
                4 => {
                    let ab_op = board[cur][best_a].card.ab_op;
                    let ab_val = board[cur][best_a].card.ab_val;
                    let ab_et = board[cur][best_a].card.ab_trn_etype as u32;
                    let ab_card_id = board[cur][best_a].card.slot_id as i32;
                    let unlimited_ab = (ab_op == 14 && ((ab_val >> 8) & 0xff) == 5) || (ab_op == 16 && ab_val == 3);
                    if !unlimited_ab { ability_used_mask |= 1u8 << best_a; }
                    let mut end_turn_now = false;
                    let mut zone_attachment = None;
                    match ab_op {
                        3 => {
                            if matches!(ab_val, 1 | 3 | 4) {
                                zone_attachment = Some((best_a, if ab_val == 3 { 2 } else { 1 }));
                            }
                            match ab_val {
                                1 => { slot_add_e(&mut board[cur][best_a], ab_et, 1); cure_status_immunity_team(&mut board, cur, stadium, turn); }
                                2 => {
                                    // Flareon ex: real 1 [R] from discard + 20 self dmg
                                    if consume_disc_e(&mut ds.e_pack, &mut ds.e_c, cur, 1, 1) > 0 {
                                        slot_add_e(&mut board[cur][best_a], ab_et, 1);
                                        board[cur][best_a].hp = (board[cur][best_a].hp - 20).max(10);
                                        cure_status_immunity_team(&mut board, cur, stadium, turn);
                                    }
                                }
                                3 => { slot_add_e(&mut board[cur][best_a], ab_et, 2); board[cur][best_a].hp = (board[cur][best_a].hp - 30).max(10); cure_status_immunity_team(&mut board, cur, stadium, turn); }
                                4 => { slot_add_e(&mut board[cur][best_a], ab_et, 1); cure_status_immunity_team(&mut board, cur, stadium, turn); end_turn_now = true; } // Giratina ex ENDS TURN!
                                _ => {}
                            }
                        }
                        4 => {
                            if ab_val == 2 {
                                // Dragonair B4-117: Active must be Dragon [8] + real energy from discard!
                                if board[cur][0].occ && board[cur][0].card.has_type(8) {
                                    let mut chosen = 255u32;
                                    for t in 0..8u32 {
                                        if e_cnt(ds.e_pack[cur], t) > 0 && card_max_req_t(&board[cur][0].card, t) > e_cnt(board[cur][0].e_pack, t) {
                                            chosen = t; break;
                                        }
                                    }
                                    if chosen == 255 {
                                        for t in 0..8u32 { if e_cnt(ds.e_pack[cur], t) > 0 { chosen = t; break; } }
                                    }
                                    if chosen == 255 && ds.e_c[cur] > 0 { chosen = 9; }
                                    if chosen != 255 && consume_disc_e(&mut ds.e_pack, &mut ds.e_c, cur, chosen, 1) > 0 {
                                        slot_add_e(&mut board[cur][0], chosen, 1);
                                        cure_status_immunity_team(&mut board, cur, stadium, turn);
                                    }
                                }
                            } else if ab_val == 3 {
                                for k in 0..4 {
                                    if board[cur][k].occ && board[cur][k].card.has_type(0) {
                                        slot_add_e(&mut board[cur][k], 0, 1);
                                        zone_attachment = Some((k, 1));
                                        cure_status_immunity_team(&mut board, cur, stadium, turn);
                                        break;
                                    }
                                }
                            } else if board[cur][0].occ && (ab_et >= 8 || board[cur][0].card.has_type(ab_et as u8)) {
                                slot_add_e(&mut board[cur][0], ab_et, 1);
                                zone_attachment = Some((0, 1));
                                cure_status_immunity_team(&mut board, cur, stadium, turn);
                            }
                        }
                        8 => {
                            let dmg_s = (ab_val & 0xff) as i16;
                            let mode = (ab_val >> 8) & 0xff;
                            if mode == 2 {
                                let mut hit_slots = [false; 4];
                                for k in 0..4 {
                                    if board[foe][k].occ && board[foe][k].hp < board[foe][k].max_hp
                                        && (k == 0 || !bench_dmg_blocked(&board, foe, k, false, stadium, turn)) {
                                        board[foe][k].hp -= dmg_s;
                                        hit_slots[k] = true;
                                    }
                                }
                                for k in 1..4 {
                                    if hit_slots[k] {
                                        handle_bench_ko(foe, cur, k, false, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                    }
                                }
                                if hit_slots[0] {
                                    handle_active_ko(foe, cur, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                }
                            } else {
                                let active_only = mode != 0;
                                let mut ts = 0usize;
                                if !active_only {
                                    for s in 1..4 {
                                        if board[foe][s].occ && !bench_dmg_blocked(&board, foe, s, false, stadium, turn)
                                            && (!board[foe][ts].occ || board[foe][s].hp < board[foe][ts].hp) { ts = s; }
                                    }
                                }
                                if board[foe][ts].occ && !bench_dmg_blocked(&board, foe, ts, false, stadium, turn) {
                                    board[foe][ts].hp -= dmg_s;
                                    if ts == 0 {
                                        handle_active_ko(foe, cur, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                    } else {
                                        handle_bench_ko(foe, cur, ts, false, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                    }
                                }
                            }
                        }
                        12 => {
                            // Skeledirge: discard 1 [R] energy -> +50 dmg to [R] attacks ONLY this turn!
                            if slot_rem_typed_e_disc(&mut board[cur][best_a], 1, 1, &mut ds.e_pack, &mut ds.e_c, cur) > 0 {
                                dmg_boost_fire += 50;
                            }
                        }
                        14 => {
                            let amt = (ab_val & 0xff) as i16;
                            let mode = (ab_val >> 8) & 0xff;
                            match mode {
                                0 => { if !heal_blocked && board[cur][0].occ { board[cur][0].hp = (board[cur][0].hp + amt).min(board[cur][0].max_hp); } }
                                1 => {
                                    // Espeon ex / Sylveon: heal most-damaged own Pokémon (0..4)
                                    if !heal_blocked {
                                        let mut bs = 4usize; let mut bm = 0i16;
                                        for k in 0..4 {
                                            if board[cur][k].occ {
                                                let m = board[cur][k].max_hp - board[cur][k].hp;
                                                if m > bm { bm = m; bs = k; }
                                            }
                                        }
                                        if bs < 4 { board[cur][bs].hp = (board[cur][bs].hp + amt).min(board[cur][bs].max_hp); }
                                    }
                                }
                                2 => {
                                    if !heal_blocked {
                                        let tf = ((ab_val >> 16) & 0xff) as u8;
                                        for s in 0..4 {
                                            if board[cur][s].occ && (tf == 255 || board[cur][s].card.has_type(tf)) {
                                                board[cur][s].hp = (board[cur][s].hp + amt).min(board[cur][s].max_hp);
                                            }
                                        }
                                    }
                                }
                                3 => {
                                    // Arboliva: heal 60 from most-damaged own ex w/ energy, discard 1 random energy!
                                    if !heal_blocked {
                                        let mut bs = 4usize; let mut bm = 0i16;
                                        for k in 0..4 {
                                            if board[cur][k].occ && board[cur][k].card.is_ex() && board[cur][k].energy > 0 {
                                                let m = board[cur][k].max_hp - board[cur][k].hp;
                                                if m > bm { bm = m; bs = k; }
                                            }
                                        }
                                        if bs < 4 {
                                            board[cur][bs].hp = (board[cur][bs].hp + 60).min(board[cur][bs].max_hp);
                                            slot_rem_rand_e_disc(&mut board[cur][bs], 1, &mut rng, &mut ds.e_pack, &mut ds.e_c, cur);
                                        }
                                    }
                                }
                                4 => {
                                    if board[cur][0].occ && best_a > 0 {
                                        let mv = (board[cur][0].max_hp - board[cur][0].hp).min(30).min(board[cur][best_a].hp).max(0);
                                        board[cur][0].hp += mv; board[cur][best_a].hp -= mv;
                                        if board[cur][best_a].hp <= 0 {
                                            handle_bench_ko(cur, foe, best_a, false, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                        }
                                    }
                                }
                                5 => {
                                    // Dusknoir A2-072: unlimited/turn, any damaged own ally -> Dusknoir, allow self-KO!
                                    let mut bs = 4usize; let mut bm = 0i16;
                                    for k in 0..4 {
                                        if k != best_a && board[cur][k].occ {
                                            let m = board[cur][k].max_hp - board[cur][k].hp;
                                            if m > bm { bm = m; bs = k; }
                                        }
                                    }
                                    if bs < 4 && bm > 0 {
                                        let mv = bm.min(board[cur][best_a].hp).max(0);
                                        board[cur][bs].hp += mv;
                                        board[cur][best_a].hp -= mv;
                                        if board[cur][best_a].hp <= 0 {
                                            if best_a == 0 {
                                                handle_active_ko(cur, foe, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                            } else {
                                                handle_bench_ko(cur, foe, best_a, false, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                            }
                                        }
                                    }
                                }
                                6 => { if board[cur][0].occ { cure_one_random_status(&mut board[cur][0], &mut rng); } }
                                _ => {}
                            }
                        }
                        16 => {
                            match ab_val {
                                1 => {
                                    // Solgaleo ex: switches ITSELF (`best_a`) with Active
                                    if best_a > 0 && board[cur][best_a].occ {
                                        board[cur][0].status &= !ST_LEAVE_ACTIVE_CLEAR;
                                        board[cur][0].stack_boost = 0;
                                        board[cur][0].vuln_foe = 0;
                                        board[cur].swap(0, best_a);
                                        board[cur][0].status = (board[cur][0].status | ST_SWITCHED_IN) & !ST_HAS_ATTACKED;
                                    }
                                }
                                5 => {
                                    // Celesteela: Active UB <-> Benched UB
                                    if board[cur][0].occ && board[cur][0].card.is_ub() {
                                        let prom = best_bench_filtered(&board[cur], 4, 255, 0);
                                        if prom < 4 {
                                            board[cur][0].status &= !ST_LEAVE_ACTIVE_CLEAR;
                                            board[cur][0].stack_boost = 0;
                                            board[cur][0].vuln_foe = 0;
                                            board[cur].swap(0, prom);
                                            board[cur][0].status = (board[cur][0].status | ST_SWITCHED_IN) & !ST_HAS_ATTACKED;
                                        }
                                    }
                                }
                                6 | 7 => {
                                    // Greninja ex ([W]=2) / Revavroom ([M]=7): Active matching type <-> any Bench
                                    let req_t = if ab_val == 6 { 2u8 } else { 7u8 };
                                    if board[cur][0].occ && board[cur][0].card.has_type(req_t) {
                                        let prom = best_bench_promote(&board[cur]);
                                        if prom < 4 {
                                            board[cur][0].status &= !ST_LEAVE_ACTIVE_CLEAR;
                                            board[cur][0].stack_boost = 0;
                                            board[cur][0].vuln_foe = 0;
                                            board[cur].swap(0, prom);
                                            board[cur][0].status = (board[cur][0].status | ST_SWITCHED_IN) & !ST_HAS_ATTACKED;
                                        }
                                    }
                                }
                                2 => {
                                    for bs in 1..4 {
                                        if board[cur][bs].occ && board[cur][bs].card.has_type(4) && e_cnt(board[cur][bs].e_pack, 4) > 0 {
                                            let mut src_s = board[cur][bs];
                                            let mut dst_s = board[cur][0];
                                            slot_move_typed_e(&mut src_s, &mut dst_s, 4, 99);
                                            board[cur][bs] = src_s;
                                            board[cur][0] = dst_s;
                                            cure_status_immunity_team(&mut board, cur, stadium, turn);
                                            break;
                                        }
                                    }
                                }
                                3 => {
                                    if board[cur][0].occ && board[cur][0].card.has_type(2) {
                                        for bs in 1..4 {
                                            if board[cur][bs].occ && board[cur][bs].card.has_type(2) && e_cnt(board[cur][bs].e_pack, 2) > 0 {
                                                let mut src_s = board[cur][bs];
                                                let mut dst_s = board[cur][0];
                                                slot_move_typed_e(&mut src_s, &mut dst_s, 2, 1);
                                                board[cur][bs] = src_s;
                                                board[cur][0] = dst_s;
                                                cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                break;
                                            }
                                        }
                                    }
                                }
                                4 => {
                                    let mut dst_s = board[cur][best_a];
                                    for k in 0..4 {
                                        if k != best_a && board[cur][k].occ && e_cnt(board[cur][k].e_pack, 6) > 0 {
                                            slot_move_typed_e(&mut board[cur][k], &mut dst_s, 6, 99);
                                        }
                                    }
                                    board[cur][best_a] = dst_s;
                                    cure_status_immunity_team(&mut board, cur, stadium, turn);
                                }
                                _ => {}
                            }
                        }
                        19 => {
                            match ab_val {
                                1 | 4 => {
                                    let pick = best_bench_promote(&board[foe]);
                                    if pick < 4 { board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR; board[foe][0].stack_boost = 0; board[foe][0].vuln_foe = 0; board[foe].swap(0, pick); board[foe][0].status &= !ST_HAS_ATTACKED; }
                                }
                                2 => {
                                    let mut pick = 4usize;
                                    for bs in 1..4 { if board[foe][bs].occ && board[foe][bs].hp < board[foe][bs].max_hp { pick = bs; break; } }
                                    if pick < 4 { board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR; board[foe][0].stack_boost = 0; board[foe][0].vuln_foe = 0; board[foe].swap(0, pick); board[foe][0].status &= !ST_HAS_ATTACKED; }
                                }
                                3 => {
                                    let mut pick = 4usize;
                                    for bs in 1..4 { if board[foe][bs].occ && board[foe][bs].card.stage == 0 { pick = bs; break; } }
                                    if pick < 4 { board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR; board[foe][0].stack_boost = 0; board[foe][0].vuln_foe = 0; board[foe].swap(0, pick); board[foe][0].status &= !ST_HAS_ATTACKED; }
                                }
                                5 => {
                                    if rng.flip_coin(&mut guaranteed_heads) {
                                        let pick = best_bench_promote(&board[foe]);
                                        if pick < 4 { board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR; board[foe][0].stack_boost = 0; board[foe][0].vuln_foe = 0; board[foe].swap(0, pick); board[foe][0].status &= !ST_HAS_ATTACKED; }
                                    }
                                }
                                6 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 1, 0, 0, &mut rng); }
                                7 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 6, 0, 0, &mut rng); }
                                8 => { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); }
                                9 => {
                                    if hand_len[cur] > 0 {
                                        hand_len[cur] -= 1;
                                        let dc = hands[cur][hand_len[cur]];
                                        record_discard_card(&dc, cur, &mut ds);
                                        draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur);
                                    }
                                }
                                10 => {
                                    // Ribombee: add Sweet Honey rental card to hand
                                    if hand_len[cur] < 12 {
                                        let mut sh = CompactCard::default();
                                        sh.name_hash = H_SWEET_HONEY;
                                        sh.meta_hi = 2; // item
                                        sh.trn_kind = 2; sh.trn_sub = 9; sh.trn_val = 20;
                                        sh.ab_trn_etype = 255; sh.a1_eff_etype = 255; sh.a2_eff_etype = 255; sh.deck_emask = deck_emask[cur];
                                        hands[cur][hand_len[cur]] = sh; hand_len[cur] += 1;
                                    }
                                }
                                11 => { apply_status(&mut board, foe, 0, ST_POISON, stadium, turn, false); }
                                12 => { apply_status(&mut board, foe, 0, ST_BURN, stadium, turn, false); }
                                13 => { if rng.flip_coin(&mut guaranteed_heads) { apply_status(&mut board, foe, 0, ST_SLEEP, stadium, turn, false); } }
                                14 => { if rng.flip_coin(&mut guaranteed_heads) { apply_status(&mut board, foe, 0, ST_POISON, stadium, turn, false); } }
                                15 => { apply_status(&mut board, foe, 0, ST_CONFUSE, stadium, turn, false); }
                                16 => {
                                    // Dustox B4-005: pick random Special Condition from Burn/Confuse/Poison NOT already active!
                                    let st_cur = board[foe][0].status;
                                    let mut opts = [0u32; 3];
                                    let mut on = 0usize;
                                    if (st_cur & ST_BURN) == 0 { opts[on] = ST_BURN; on += 1; }
                                    if (st_cur & ST_CONFUSE) == 0 { opts[on] = ST_CONFUSE; on += 1; }
                                    if (st_cur & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) == 0 { opts[on] = ST_POISON; on += 1; }
                                    if on > 0 {
                                        let st = opts[(rng.next_u32() as usize) % on];
                                        apply_status(&mut board, foe, 0, st, stadium, turn, false);
                                    }
                                }
                                17 => {
                                    if lib_len[foe] > 0 {
                                        lib_len[foe] -= 1;
                                        let mc = libs[foe][lib_len[foe]];
                                        record_discard_card(&mc, foe, &mut ds);
                                    }
                                }
                                18 => {
                                    // Klefki: discard all Tools from opp Active + discard Klefki (recording all discards + energy!)
                                    if board[foe][0].occ && board[foe][0].tool_count() > 0 {
                                        if board[foe][0].tool != 0 { let tc = board[foe][0].tool_card; board[foe][0].tool = 0; record_discard_card(&tc, foe, &mut ds); }
                                        if board[foe][0].tool2 != 0 { let tc2 = board[foe][0].tool2_card; board[foe][0].tool2 = 0; record_discard_card(&tc2, foe, &mut ds); }
                                        sync_team_hp(&mut board, foe, stadium, turn);
                                        let ks = board[cur][best_a];
                                        record_disc_slot_all_e(&mut ds.e_pack, &mut ds.e_c, cur, &ks);
                                        if !ks.card.is_fossil() { record_discard_card(&ks.card, cur, &mut ds); }
                                        if ks.tool != 0 { record_discard_card(&ks.tool_card, cur, &mut ds); }
                                        if ks.tool2 != 0 { record_discard_card(&ks.tool2_card, cur, &mut ds); }
                                        board[cur][best_a] = Slot::default();
                                        sync_team_hp(&mut board, cur, stadium, turn);
                                    }
                                }
                                19 => {
                                    // Smeargle Portrait: pick random Supporter in opp hand and execute its core effect!
                                    let mut pick_pos = 12usize;
                                    let mut matches = 0u32;
                                    for hi in 0..hand_len[foe] {
                                        if hands[foe][hi].is_supporter() {
                                            matches += 1;
                                            if (rng.next_u32() % matches) == 0 { pick_pos = hi; }
                                        }
                                    }
                                    if pick_pos < hand_len[foe] {
                                        let sc = hands[foe][pick_pos];
                                        match sc.trn_kind {
                                            1 => match sc.trn_sub {
                                                1 => { for _ in 0..(sc.trn_val.clamp(1, 3)) { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); } }
                                                3 => { let want = hand_len[foe]; shuffle_hand_into_deck(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, &mut rng); for _ in 0..want { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); } }
                                                4 => { let mn = hand_len[cur]; let fn_ = hand_len[foe]; shuffle_hand_into_deck(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, &mut rng); shuffle_hand_into_deck(&mut libs, &mut lib_len, &mut hands, &mut hand_len, foe, &mut rng); for _ in 0..mn { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); } for _ in 0..fn_ { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, foe); } }
                                                6 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 2, 0, 0, &mut rng); search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 2, 0, 0, &mut rng); }
                                                7 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 3, 0, 0, &mut rng); }
                                                8 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 4, 0, 0, &mut rng); }
                                                10 => { let h = rng.flip_coin(&mut guaranteed_heads); search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, if h { 5 } else { 6 }, 0, 0, &mut rng); }
                                                12 => { let mut mc = 0; for pp in 0..2 { for ss in 0..4 { if board[pp][ss].occ && board[pp][ss].card.is_mega() { mc += 1; } } } for _ in 0..mc { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); } }
                                                13 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 7, 0, 0, &mut rng); }
                                                18 => { for _ in 0..(sc.trn_val.clamp(1, 2)) { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 10, sc.trn_h1, sc.trn_h2, &mut rng); } }
                                                24 => { let tf = sc.trn_cond.saturating_sub(1) as i32; let cnt = (sc.trn_val.max(1) as usize).min(4); for _ in 0..cnt { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 15, tf, 0, &mut rng); } }
                                                _ => {}
                                            },
                                            2 => if !heal_blocked {
                                                for s in 0..4 {
                                                    if board[cur][s].occ && board[cur][s].hp < board[cur][s].max_hp {
                                                        let ok = match sc.trn_sub { 2 => board[cur][s].card.has_type((sc.trn_cond - 1) as u8), 3 => e_cnt(board[cur][s].e_pack, 2) > 0, 4 => board[cur][s].card.stage == 2, 5 => true, _ => false };
                                                        if ok {
                                                            board[cur][s].hp = (board[cur][s].hp + (sc.trn_val as i16)).min(board[cur][s].max_hp);
                                                            if sc.trn_sub == 5 { board[cur][s].status &= !ST_SPECIAL_MASK; }
                                                            if sc.trn_sub != 3 { break; }
                                                        }
                                                    }
                                                }
                                            },
                                            3 => match sc.trn_sub {
                                                1 => { let pick = best_bench_promote(&board[foe]); if pick < 4 { board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR; board[foe][0].stack_boost = 0; board[foe][0].vuln_foe = 0; board[foe].swap(0, pick); board[foe][0].status &= !ST_HAS_ATTACKED; } }
                                                2 => { let mut pick = 4usize; for bs in 1..4 { if board[foe][bs].occ && board[foe][bs].hp < board[foe][bs].max_hp { pick = bs; break; } } if pick < 4 { board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR; board[foe][0].stack_boost = 0; board[foe][0].vuln_foe = 0; board[foe].swap(0, pick); board[foe][0].status &= !ST_HAS_ATTACKED; } }
                                                6 => { shuffle_hand_into_deck(&mut libs, &mut lib_len, &mut hands, &mut hand_len, foe, &mut rng); let want = (3usize.saturating_sub(points[foe] as usize)).max(1); for _ in 0..want { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, foe); } }
                                                12 => if board[foe][0].occ && board[foe][0].energy > 0 && sc.trn_val == 99 { let mut dh = false; let h = rng.flip_until_tails_reroll(&mut guaranteed_heads, &mut dh, 6); if h > 0 { slot_rem_rand_e_disc(&mut board[foe][0], h, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe); } }
                                                _ => {}
                                            },
                                            4 => match sc.trn_sub {
                                                1 => { dmg_boost += sc.trn_val as i16; }
                                                2 => { dmg_boost_ex += sc.trn_val as i16; }
                                                3 => { dmg_boost_ex_f += sc.trn_val as i16; }
                                                6 => { team_shield[cur] += sc.trn_val as i16; team_shield_type[cur] = if sc.trn_cond == 253 { 253 } else if sc.trn_cond > 0 { (sc.trn_cond - 1) as u8 } else { 255 }; }
                                                10 => { guaranteed_heads = true; }
                                                14 => { let mut dh = false; if rng.flip_one_reroll(&mut guaranteed_heads, &mut dh) { named_boost += sc.trn_val as i16; named_boost_h1 = sc.trn_h1; named_boost_h2 = sc.trn_h2; } }
                                                _ => {}
                                            },
                                            6 => match sc.trn_sub {
                                                3 => { retreat_discount += sc.trn_val; }
                                                5 => { let mut dh = false; let h = rng.flip_until_tails_reroll(&mut guaranteed_heads, &mut dh, 8); if h > 0 { for s in 0..4 { if board[cur][s].occ && board[cur][s].card.has_type(2) { slot_add_e(&mut board[cur][s], 2, h); break; } } } }
                                                _ => {}
                                            },
                                            _ => {}
                                        }
                                    }
                                }
                                _ => {}
                            }
                        }
                        _ => {}
                    }
                    settle_hp_loss!();
                    if RECORD { push_replay_step(turn, cur, 7, ab_card_id, best_a as i32, (ab_op as i32) | ((ab_val & 0xff) << 8), &points, &board, &hand_len, &lib_len); }
                    let w_res = check_winner_tiebreak(&points, &board);
                    if w_res != 255 {
                        *points_out = points;
                        return finish_game(w_res, turn, track_feat, feat_cnt, &feat_sum, feat_out);
                    }
                    if let Some((slot, count)) = zone_attachment {
                        zone_reaction!(slot, count);
                    }
                    if end_turn_now { break; }
                }
                5 => {
                    energy_attached = true;
                    slot_add_e(&mut board[cur][best_a], turn_etype as u32, 1);
                    sync_team_hp(&mut board, cur, stadium, turn);
                    cure_status_immunity_team(&mut board, cur, stadium, turn);
                    let tgt_card = board[cur][best_a].card;
                    // Gothitelle ST_ATTACH_SLEEP
                    if best_a == 0 && (board[cur][0].status & ST_ATTACH_SLEEP) != 0 {
                        apply_status(&mut board, cur, 0, ST_SLEEP, stadium, turn, false);
                    }
                    if RECORD {
                        let aux2_e = (board[cur][best_a].energy as i32) | ((turn_etype as i32) << 8);
                        push_replay_step(turn, cur, 8, tgt_card.slot_id as i32, best_a as i32, aux2_e, &points, &board, &hand_len, &lib_len);
                    }

                    // On-Attach-Energy Ability (ab_op == 7): Darkrai ex ([D] 20), C1 Charizard ([R] 30), Cresselia ex ([P] heal 20), Komala/Slaking/Porygon2 (any)
                    if ab_active(&board, cur, best_a, stadium, turn) && tgt_card.ab_op == 7
                        && (tgt_card.ab_trn_etype == 255 || tgt_card.ab_trn_etype == turn_etype) {
                        let av = tgt_card.ab_val;
                        if av < 100 && board[foe][0].occ {
                            let chip = av as i16;
                            board[foe][0].hp -= chip;
                            handle_active_ko(foe, cur, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                            if RECORD { push_replay_step(turn, cur, 7, tgt_card.slot_id as i32, best_a as i32, 9 | ((chip as i32) << 8), &points, &board, &hand_len, &lib_len); }
                            let w_res = check_winner_tiebreak(&points, &board);
                            if w_res != 255 {
                                *points_out = points;
                                return finish_game(w_res, turn, track_feat, feat_cnt, &feat_sum, feat_out);
                            }
                        } else if av >= 100 && av < 200 && !heal_blocked {
                            let h = (av - 100) as i16;
                            board[cur][best_a].hp = (board[cur][best_a].hp + h).min(board[cur][best_a].max_hp);
                            if RECORD { push_replay_step(turn, cur, 7, tgt_card.slot_id as i32, best_a as i32, 15 | ((h as i32) << 8), &points, &board, &hand_len, &lib_len); }
                        } else if av == 200 && best_a == 0 {
                            apply_status(&mut board, cur, 0, ST_SLEEP, stadium, turn, false);
                        } else if av == 201 {
                            // Porygon2 Buggy Evolution: evolve from deck!
                            for li in 0..lib_len[cur] {
                                let evc = libs[cur][li];
                                if evc.is_pokemon == 1 && evc.stage == tgt_card.stage + 1 && evc.evo_group == tgt_card.evo_group {
                                    board[cur][best_a].has_prev = true;
                                    board[cur][best_a].prev_card = tgt_card;
                                    board[cur][best_a].card = evc;
                                    board[cur][best_a].status &= !(ST_SPECIAL_MASK | ST_SWITCHED_IN);
                                    board[cur][best_a].turn_placed = turn;
                                    ability_used_mask &= !(1u8 << best_a);
                                    lib_len[cur] -= 1;
                                    libs[cur][li] = libs[cur][lib_len[cur]];
                                    sync_team_hp(&mut board, cur, stadium, turn);
                                    cure_status_immunity_team(&mut board, cur, stadium, turn);
                                    break;
                                }
                            }
                        }
                    }

                    zone_reaction!(best_a, 1);
                }
                6 => {
                    retreated = true;
                    let old_id = board[cur][0].card.slot_id as i32;
                    let new_id = board[cur][best_a].card.slot_id as i32;
                    let pay = eff_retreat_cost(&board, cur, stadium, turn, retreat_discount).max(0) as u8;
                    let had_trap = (board[cur][0].status & ST_RETREAT_TRAP) != 0;
                    if pay > 0 {
                        let keep = board[cur][0].card.a1_ecost | board[cur][0].card.a2_ecost;
                        if board[cur][0].card.has_type(0) && has_serperior(&board, cur, stadium, turn) {
                            let prev_e = slot_ab18_e_cnt(&board[cur][0]);
                            let mut rem = pay as i32;
                            let g_two = (rem / 2).min(e_cnt(board[cur][0].e_pack, 0));
                            if g_two > 0 {
                                let tk = slot_rem_typed_e_disc(&mut board[cur][0], 0, g_two, &mut ds.e_pack, &mut ds.e_c, cur);
                                rem -= tk * 2;
                            }
                            if rem > 0 {
                                let c_surp = (board[cur][0].energy as i32 - e_sum_typed(board[cur][0].e_pack)).max(0);
                                if c_surp > 0 {
                                    let tk = rem.min(c_surp);
                                    board[cur][0].energy = board[cur][0].energy.saturating_sub(tk as u8);
                                    record_disc_e(&mut ds.e_pack, &mut ds.e_c, cur, 9, tk);
                                    rem -= tk;
                                }
                            }
                            for t in 1..8u32 {
                                if rem <= 0 { break; }
                                let have = e_cnt(board[cur][0].e_pack, t);
                                let kp = e_cnt(keep, t);
                                if have > kp {
                                    let tk = slot_rem_typed_e_disc(&mut board[cur][0], t, (have - kp).min(rem), &mut ds.e_pack, &mut ds.e_c, cur);
                                    rem -= tk;
                                }
                            }
                            for t in 1..8u32 {
                                if rem <= 0 { break; }
                                let tk = slot_rem_typed_e_disc(&mut board[cur][0], t, rem, &mut ds.e_pack, &mut ds.e_c, cur);
                                rem -= tk;
                            }
                            if rem > 0 {
                                let g_rem = e_cnt(board[cur][0].e_pack, 0).min(rem);
                                if g_rem > 0 {
                                    slot_rem_typed_e_disc(&mut board[cur][0], 0, g_rem, &mut ds.e_pack, &mut ds.e_c, cur);
                                }
                            }
                            sync_slot_ab18_hp(&mut board[cur][0], prev_e);
                        } else {
                            slot_rem_any_e_disc(&mut board[cur][0], pay as i32, keep, &mut ds.e_pack, &mut ds.e_c, cur);
                        }
                    }
                    board[cur][0].status &= !ST_LEAVE_ACTIVE_CLEAR;
                    board[cur][0].weaken = 0;
                    board[cur][0].cost_tax = 0;
                    board[cur][0].retreat_tax = 0;
                    board[cur][0].next_atk_mod = 0;
                    board[cur][0].stack_boost = 0;
                    board[cur][0].vuln_foe = 0;
                    board[cur].swap(0, best_a);
                    board[cur][0].status = (board[cur][0].status | ST_SWITCHED_IN) & !ST_HAS_ATTACKED;
                    sync_team_hp(&mut board, cur, stadium, turn);
                    if had_trap {
                        board[cur][0].hp -= 40;
                        handle_active_ko(cur, foe, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                    }
                    settle_hp_loss!();
                    if RECORD { push_replay_step(turn, cur, 9, old_id, best_a as i32, new_id, &points, &board, &hand_len, &lib_len); }
                    let w_res = check_winner_tiebreak(&points, &board);
                    if w_res != 255 {
                        *points_out = points;
                        return finish_game(w_res, turn, track_feat, feat_cnt, &feat_sum, feat_out);
                    }
                }
                7 => {
                    let atk_idx = best_a;
                    let atk_c = board[cur][0].card;
                    let src_a = if atk_idx < 2 { atk_c } else { board[cur][0].prev_card };
                    let (mut ac, mut aec, mut aet, mut af, mut ad, mut ao1, mut av1, mut ao2, mut av2, mut aaux) = if (atk_idx & 1) == 0 {
                        (src_a.a1_cost, src_a.a1_ecost, src_a.a1_eff_etype, src_a.a1_flags, src_a.a1_dmg, src_a.a1_op1, src_a.a1_val1, src_a.a1_op2, src_a.a1_val2, src_a.a1_aux)
                    } else {
                        (src_a.a2_cost, src_a.a2_ecost, src_a.a2_eff_etype, src_a.a2_flags, src_a.a2_dmg, src_a.a2_op1, src_a.a2_val1, src_a.a2_op2, src_a.a2_val2, src_a.a2_aux)
                    };

                    // Check Victini Victory Star availability for [R] Pokémon attacks (once per turn)
                    let mut has_victini = false;
                    if atk_c.has_type(1) {
                        for s in 0..4 {
                            if ab_active(&board, cur, s, stadium, turn) && board[cur][s].card.ab_op == 15 && board[cur][s].card.ab_val == 12 {
                                has_victini = true; break;
                            }
                        }
                    }

                    // Op 20 val 6: Genome Hacking / Copy Attack (Mew ex=0, Mimikyu=1, Ditto A1=2, Ditto B1a=3, Mew B2b=4)
                    let mut copy_failed = false;
                    if ao1 == 20 && (av1 & 0xff) == 6 {
                        let c_mode = (av1 >> 8) & 0xff;
                        if c_mode == 1 && !rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) {
                            copy_failed = true;
                        } else if c_mode == 2 || c_mode == 3 {
                            // Ditto Copy Anything (c_mode=2: any opp Pokémon 0..4) / Copy a Friend (c_mode=3: own non-ex Bench 1..4)
                            // MUST verify Ditto has the necessary Energy for the copied attack!
                            let mut found = false;
                            let mut best_d = -1i16;
                            let (scan_p, start_s) = if c_mode == 2 { (foe, 0usize) } else { (cur, 1usize) };
                            for s in start_s..4 {
                                if !board[scan_p][s].occ { continue; }
                                let sc = board[scan_p][s].card;
                                if c_mode == 3 && sc.is_ex() { continue; }
                                for k in 0..2 {
                                    let (cac, caec, caet, caf, cad, cao1, cav1, cao2, cav2, caaux) = if k == 0 {
                                        (sc.a1_cost, sc.a1_ecost, sc.a1_eff_etype, sc.a1_flags, sc.a1_dmg, sc.a1_op1, sc.a1_val1, sc.a1_op2, sc.a1_val2, sc.a1_aux)
                                    } else {
                                        (sc.a2_cost, sc.a2_ecost, sc.a2_eff_etype, sc.a2_flags, sc.a2_dmg, sc.a2_op1, sc.a2_val1, sc.a2_op2, sc.a2_val2, sc.a2_aux)
                                    };
                                    if cac == 255 || (cao1 == 20 && (cav1 & 0xff) == 6) { continue; }
                                    if !can_pay_attack(&board, cur, foe, cac, caec, caf, 0, lib_len[cur], hand_len[cur], stadium, turn) { continue; }
                                    if !found || cad > best_d {
                                        found = true; best_d = cad;
                                        ac = cac; aec = caec; aet = caet; af = caf; ad = cad;
                                        ao1 = cao1; av1 = cav1; ao2 = cao2; av2 = cav2; aaux = caaux;
                                    }
                                }
                            }
                            if !found { copy_failed = true; }
                        } else if c_mode == 4 {
                            // Mew B2b-030 Miraculous Memory: random attack from Pokémon in opp hand + deck!
                            let mut pick_c = CompactCard::default();
                            let mut pick_k = 0u8;
                            let mut matches = 0u32;
                            for hi in 0..hand_len[foe] {
                                let hc = hands[foe][hi];
                                if hc.is_pokemon != 1 || hc.is_fossil() { continue; }
                                if hc.a1_cost != 255 && !(hc.a1_op1 == 20 && (hc.a1_val1 & 0xff) == 6) {
                                    matches += 1;
                                    if (rng.next_u32() % matches) == 0 { pick_c = hc; pick_k = 0; }
                                }
                                if hc.a2_cost != 255 && !(hc.a2_op1 == 20 && (hc.a2_val1 & 0xff) == 6) {
                                    matches += 1;
                                    if (rng.next_u32() % matches) == 0 { pick_c = hc; pick_k = 1; }
                                }
                            }
                            for li in 0..lib_len[foe] {
                                let lc = libs[foe][li];
                                if lc.is_pokemon != 1 || lc.is_fossil() { continue; }
                                if lc.a1_cost != 255 && !(lc.a1_op1 == 20 && (lc.a1_val1 & 0xff) == 6) {
                                    matches += 1;
                                    if (rng.next_u32() % matches) == 0 { pick_c = lc; pick_k = 0; }
                                }
                                if lc.a2_cost != 255 && !(lc.a2_op1 == 20 && (lc.a2_val1 & 0xff) == 6) {
                                    matches += 1;
                                    if (rng.next_u32() % matches) == 0 { pick_c = lc; pick_k = 1; }
                                }
                            }
                            if matches == 0 {
                                copy_failed = true;
                            } else if pick_k == 1 {
                                ac = pick_c.a2_cost; aec = pick_c.a2_ecost; aet = pick_c.a2_eff_etype; af = pick_c.a2_flags; ad = pick_c.a2_dmg;
                                ao1 = pick_c.a2_op1; av1 = pick_c.a2_val1; ao2 = pick_c.a2_op2; av2 = pick_c.a2_val2; aaux = pick_c.a2_aux;
                            } else {
                                ac = pick_c.a1_cost; aec = pick_c.a1_ecost; aet = pick_c.a1_eff_etype; af = pick_c.a1_flags; ad = pick_c.a1_dmg;
                                ao1 = pick_c.a1_op1; av1 = pick_c.a1_val1; ao2 = pick_c.a1_op2; av2 = pick_c.a1_val2; aaux = pick_c.a1_aux;
                            }
                        } else {
                            let src_card = if board[foe][0].occ { board[foe][0].card } else { CompactCard::default() };
                            let pick_a2 = src_card.a2_cost != 255 && (src_card.a2_dmg >= src_card.a1_dmg || src_card.a1_cost == 255);
                            if pick_a2 {
                                ac = src_card.a2_cost; aec = src_card.a2_ecost; aet = src_card.a2_eff_etype; af = src_card.a2_flags; ad = src_card.a2_dmg;
                                ao1 = src_card.a2_op1; av1 = src_card.a2_val1; ao2 = src_card.a2_op2; av2 = src_card.a2_val2; aaux = src_card.a2_aux;
                            } else if src_card.a1_cost != 255 {
                                ac = src_card.a1_cost; aec = src_card.a1_ecost; aet = src_card.a1_eff_etype; af = src_card.a1_flags; ad = src_card.a1_dmg;
                                ao1 = src_card.a1_op1; av1 = src_card.a1_val1; ao2 = src_card.a1_op2; av2 = src_card.a1_val2; aaux = src_card.a1_aux;
                            } else {
                                copy_failed = true;
                            }
                            if ao1 == 20 && (av1 & 0xff) == 6 { copy_failed = true; } // prevent recursive copy loop
                        }
                    }

                    // Discard hand cost flags (Sableye / Cofagrigus)
                    if (af & AF_DISCARD_HAND_2) != 0 {
                        for _ in 0..2 {
                            if hand_len[cur] > 0 {
                                hand_len[cur] -= 1;
                                let dc = hands[cur][hand_len[cur]];
                                record_discard_card(&dc, cur, &mut ds);
                            }
                        }
                    } else if (af & AF_DISCARD_HAND_1) != 0 && hand_len[cur] > 0 {
                        hand_len[cur] -= 1;
                        let dc = hands[cur][hand_len[cur]];
                        record_discard_card(&dc, cur, &mut ds);
                    }

                    // Sweets Relay tracking
                    if atk_c.has_sweets() {
                        sweets_used_this_turn = 1;
                        sweets_total[cur] = sweets_total[cur].saturating_add(1);
                    }

                    let mut miss_flag = 0i32;
                    let mut eff_tag = 0i32;
                    let mut eff_num = 0i32;
                    let mut total_dmg: i16 = 0;
                    let mut weak_b: i16 = 0;
                    let mut ko_flag = 0i32;
                    let mut op1_heads: i32 = 0;
                    let is_first_atk = (board[cur][0].status & ST_HAS_ATTACKED) == 0;
                    let was_evolved_turn = board[cur][0].card.stage > 0 && board[cur][0].turn_placed == turn;
                    let bench_named_add: i16 = if named_boost > 0 && (named_flags & 1) != 0 && atk_c.matches_trn_hashes(named_boost_h1, named_boost_h2) { named_boost } else { 0 };

                    // Confusion is a Special Condition, not a coin flip for a card effect.
                    let mut confusion_heads = false;
                    if copy_failed {
                        miss_flag = 1; eff_tag = 30;
                    } else if (board[cur][0].status & ST_CONFUSE) != 0 && !rng.flip_coin(&mut confusion_heads) {
                        miss_flag = 1; eff_tag = 27;
                    } else if (board[cur][0].status & (ST_OPP_MISS_FLIP | ST_PERM_MISS_FLIP)) != 0 && !rng.flip_coin(&mut guaranteed_heads) {
                        miss_flag = 1; eff_tag = 28;
                    } else if ao1 == 3 && (av1 & 0xff) == 1 {
                        if !rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { miss_flag = 1; eff_tag = 30; }
                    } else if ao1 == 14 && ((av1 >> 8) & 0xff) == 8 {
                        if !rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { miss_flag = 1; eff_tag = 30; }
                    } else if (af & AF_FLIP_2_BOTH_TAILS_FAIL) != 0 && ao1 != 11 {
                        if rng.flip_any_heads_reroll(&mut guaranteed_heads, &mut has_victini, 2) == 0 { miss_flag = 1; eff_tag = 30; }
                    } else if (af & AF_FLIP_3_ALL_TAILS_FAIL) != 0 && ao1 != 11 {
                        if rng.flip_any_heads_reroll(&mut guaranteed_heads, &mut has_victini, 3) == 0 { miss_flag = 1; eff_tag = 30; }
                    }

                    // Consume single-turn next_atk_mod after declaring attack
                    let cur_next_mod = board[cur][0].next_atk_mod;
                    board[cur][0].next_atk_mod = 0;

                    // Pre-damage Tool removal (Starly / Purrloin / Hoopa B4)
                    if miss_flag == 0 && board[foe][0].occ && (ao1 == 17 && (av1 & 0xff) == 9) {
                        let all_opp = ((av1 >> 8) & 0xff) != 0;
                        let max_s = if all_opp { 4 } else { 1 };
                        for s in 0..max_s {
                            if board[foe][s].occ && board[foe][s].tool_count() > 0 {
                                if board[foe][s].tool != 0 {
                                    let tc = board[foe][s].tool_card;
                                    board[foe][s].tool = 0;
                                    if all_opp { if lib_len[foe] < 20 { libs[foe][lib_len[foe]] = tc; lib_len[foe] += 1; } }
                                    else { record_discard_card(&tc, foe, &mut ds); }
                                }
                                if board[foe][s].tool2 != 0 {
                                    let tc2 = board[foe][s].tool2_card;
                                    board[foe][s].tool2 = 0;
                                    if all_opp { if lib_len[foe] < 20 { libs[foe][lib_len[foe]] = tc2; lib_len[foe] += 1; } }
                                    else { record_discard_card(&tc2, foe, &mut ds); }
                                }
                                eff_tag = 22;
                            }
                        }
                        sync_team_hp(&mut board, foe, stadium, turn);
                        if all_opp { shuffle_deck(&mut libs, &lib_len, foe, &mut rng); }
                    }

                    let mut active_took_dmg = false;
                    let mut active_hit_dmg = 0i16;
                    let mut any_foe_ko = false;
                    let extra_pt: u8 = if iris_active && atk_c.matches_trn_hashes(iris_h1, 0) { 1 } else { 0 };

                    if miss_flag == 0 && board[foe][0].occ {
                        let mut raw_d = ad;
                        let mut direct_active = true;
                        let ign_eff = (af & AF_IGNORE_EFFECTS) != 0;

                        macro_rules! bench_hit {
                            ($slot:expr, $amount:expr) => {
                                hit_opponent_bench(&mut board, foe, $slot, &atk_c, $amount, ign_eff,
                                    stadium, turn, team_shield[foe], team_shield_type[foe], &mut rng)
                            };
                        }

                        // === PHASE 1: PRIMARY DAMAGE / TARGETING OPCODE (op1) ===
                        let b0 = av1 & 0xff;
                        let b1 = (av1 >> 8) & 0xff;
                        let b2 = (av1 >> 16) & 0xff;
                        match ao1 {
                            3 => {
                                if b0 == 3 {
                                    // Flip coin: heads +b1, tails self recoil b2
                                    if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { raw_d = ad + b1 as i16; eff_tag = 24; eff_num = 1; }
                                    else { board[cur][0].hp -= b2 as i16; eff_tag = 7; eff_num = b2; }
                                } else if b0 == 4 {
                                    // Delibird: heads 70 dmg, tails heal opp 30
                                    if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { raw_d = 70; eff_tag = 24; eff_num = 1; }
                                    else { direct_active = false; if !heal_blocked { board[foe][0].hp = (board[foe][0].hp + 30).min(board[foe][0].max_hp); } }
                                }
                            }
                            4 => {
                                let mut flips = b0;
                                if (b2 & 8) != 0 {
                                    let sc_e = if (aet as u32) < 8 { eff_typed_energy(&board, cur, 0, aet as u32, stadium, turn) } else { eff_energy(&board, cur, 0, stadium, turn) };
                                    flips = sc_e.min(12);
                                }
                                else if (b2 & 2) != 0 { flips = 1 + count_bench(&board[cur]); }
                                else if (b2 & 4) != 0 {
                                    flips = 0;
                                    for s in 0..4 { if board[cur][s].occ && (board[cur][s].card.name_hash == H_TANDEMAUS || board[cur][s].card.name_hash == H_MAUSHOLD) { flips += 1; } }
                                } else {
                                    if (b2 & 1) != 0 && board[cur][0].has_tool(24) { flips = 4; }
                                    if (b2 & 16) != 0 {
                                        for s in 0..4 { if board[cur][s].occ && board[cur][s].card.name_hash == H_RABOOT { flips += 3; } }
                                    }
                                }
                                let heads = if flips == 99 {
                                    rng.flip_until_tails_reroll(&mut guaranteed_heads, &mut has_victini, 10)
                                } else {
                                    rng.flip_n_reroll(&mut guaranteed_heads, &mut has_victini, flips)
                                };
                                op1_heads = heads;
                                if (b2 & 32) != 0 {
                                    // Camerupt: discard 1 [R] per heads, +30 per discarded!
                                    let disc = if (aet as u32) < 8 {
                                        slot_rem_typed_e_disc(&mut board[cur][0], aet as u32, heads, &mut ds.e_pack, &mut ds.e_c, cur)
                                    } else {
                                        slot_rem_any_e_disc(&mut board[cur][0], heads, 0, &mut ds.e_pack, &mut ds.e_c, cur)
                                    };
                                    raw_d = ad + (disc as i16) * (b1 as i16);
                                } else {
                                    raw_d = (b1 as i16) * (heads as i16);
                                }
                                eff_tag = 24; eff_num = heads;
                            }
                            5 => {
                                let heads: i32;
                                if b0 == 97 {
                                    // Iron Moth: 3 coins (with Victini EV reroll!)
                                    heads = rng.flip_n_reroll(&mut guaranteed_heads, &mut has_victini, 3);
                                    let bonus = if heads == 1 { 20 } else if heads == 2 { 50 } else if heads == 3 { 120 } else { 0 };
                                    raw_d = ad + bonus;
                                } else if b0 == 98 {
                                    let ok2 = rng.flip_all_heads_reroll(&mut guaranteed_heads, &mut has_victini, 2);
                                    heads = if ok2 { 2 } else { 0 };
                                    raw_d = ad + if ok2 { b1 as i16 } else { 0 };
                                } else if b0 == 99 {
                                    heads = rng.flip_until_tails_reroll(&mut guaranteed_heads, &mut has_victini, 10);
                                    raw_d = ad + (b1 as i16) * (heads as i16);
                                } else if b2 == 2 {
                                    // Emboar: flip for each [R] energy (with Victini EV reroll!)
                                    let n = if (aet as u32) < 8 { eff_typed_energy(&board, cur, 0, aet as u32, stadium, turn).min(10) } else { eff_energy(&board, cur, 0, stadium, turn).min(10) };
                                    heads = rng.flip_n_reroll(&mut guaranteed_heads, &mut has_victini, n);
                                    raw_d = ad + (b1 as i16) * (heads as i16);
                                } else if b2 == 3 {
                                    // Mega Slowbro ex: 3 coins, +20*heads to each opp Bench!
                                    heads = rng.flip_n_reroll(&mut guaranteed_heads, &mut has_victini, 3);
                                    let bd = (b1 as i16) * (heads as i16) + bench_named_add;
                                    if bd > 0 {
                                        for s in 1..4 {
                                            if board[foe][s].occ && !bench_dmg_blocked(&board, foe, s, true, stadium, turn) {
                                                bench_hit!(s, bd);
                                                if handle_bench_ko(foe, cur, s, true, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) { any_foe_ko = true; }
                                            }
                                        }
                                    }
                                } else {
                                    heads = rng.flip_n_reroll(&mut guaranteed_heads, &mut has_victini, b0.clamp(1, 8));
                                    raw_d = ad + (b1 as i16) * (heads as i16);
                                }
                                op1_heads = heads;
                                eff_tag = 24; eff_num = heads;
                            }
                            6 => {
                                let cnt = eval_count_op6(b0, b2, aaux, aet, &board, cur, foe, &hands, &hand_len, &libs, &lib_len, &points, &pts_last_turn, &ko_count, &sweets_total, &ds.poke, &ds.poke_p, &ds.item, &ds.supp, stadium, turn);
                                if b0 == 30 {
                                    // Golurk / TR Wobbuffet: MUST shuffle deck after peeking top cards!
                                    shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                                }
                                if b0 == 26 {
                                    // Mega Rayquaza ex: discard ALL [R] and [L] energy -> 50 * discarded!
                                    let disc = slot_rem_typed_e_disc(&mut board[cur][0], 1, 99, &mut ds.e_pack, &mut ds.e_c, cur)
                                        + slot_rem_typed_e_disc(&mut board[cur][0], 3, 99, &mut ds.e_pack, &mut ds.e_c, cur);
                                    raw_d = (disc as i16) * (b1 as i16);
                                    eff_tag = 8; eff_num = disc;
                                } else if b0 == 27 {
                                    // Slowking A4a: discard up to 2 Tools from hand -> 50 * discarded
                                    let mut disc = 0i16;
                                    let mut k = 0;
                                    while k < hand_len[cur] && disc < 2 {
                                        if hands[cur][k].is_tool() {
                                            disc += 1;
                                            let tc = hands[cur][k];
                                            record_discard_card(&tc, cur, &mut ds);
                                            hand_len[cur] -= 1; hands[cur][k] = hands[cur][hand_len[cur]];
                                            continue;
                                        }
                                        k += 1;
                                    }
                                    raw_d = disc * (b1 as i16);
                                } else if b0 == 28 {
                                    // Gyarados A4: discard benched [W] Pokémon -> +40 each!
                                    let mut disc = 0i16;
                                    for s in 1..4 {
                                        if board[cur][s].occ && board[cur][s].card.has_type(2) {
                                            let bs_slot = board[cur][s];
                                            record_disc_slot_all_e(&mut ds.e_pack, &mut ds.e_c, cur, &bs_slot);
                                            if !bs_slot.card.is_fossil() { record_discard_card(&bs_slot.card, cur, &mut ds); }
                                            if bs_slot.tool != 0 { record_discard_card(&bs_slot.tool_card, cur, &mut ds); }
                                            if bs_slot.tool2 != 0 { record_discard_card(&bs_slot.tool2_card, cur, &mut ds); }
                                            board[cur][s] = Slot::default();
                                            disc += 1;
                                        }
                                    }
                                    if disc > 0 { sync_team_hp(&mut board, cur, stadium, turn); }
                                    raw_d = ad + disc * (b1 as i16);
                                } else if b0 == 33 {
                                    raw_d = (ad as i32 + cnt).max(0) as i16;
                                } else {
                                    raw_d = ad + (cnt * b1) as i16;
                                }
                            }
                            7 => {
                                if b0 == 36 {
                                    // Vespiquen ex B4-011: discard 1 Benched Basic [G] for +70!
                                    let mut did = false;
                                    for s in 1..4 {
                                        if board[cur][s].occ && board[cur][s].card.stage == 0 && board[cur][s].card.has_type(0) {
                                            let bs_slot = board[cur][s];
                                            record_disc_slot_all_e(&mut ds.e_pack, &mut ds.e_c, cur, &bs_slot);
                                            if !bs_slot.card.is_fossil() { record_discard_card(&bs_slot.card, cur, &mut ds); }
                                            if bs_slot.tool != 0 { record_discard_card(&bs_slot.tool_card, cur, &mut ds); }
                                            if bs_slot.tool2 != 0 { record_discard_card(&bs_slot.tool2_card, cur, &mut ds); }
                                            board[cur][s] = Slot::default();
                                            sync_team_hp(&mut board, cur, stadium, turn);
                                            did = true; break;
                                        }
                                    }
                                    raw_d = ad + if did { b1 as i16 } else { 0 };
                                } else if b0 == 38 {
                                    // Pachirisu B4 / Dugtrio A4a: discard top card of own deck!
                                    let mut ok = false;
                                    if lib_len[cur] > 0 {
                                        lib_len[cur] -= 1;
                                        let tc = libs[cur][lib_len[cur]];
                                        record_discard_card(&tc, cur, &mut ds);
                                        ok = if b2 == 0 { tc.is_item() } else { tc.is_pokemon == 1 && tc.has_type(5) };
                                    }
                                    raw_d = ad + if ok { b1 as i16 } else { 0 };
                                } else {
                                    let ok = eval_cond_op7(b0, b2, aaux, &board, cur, foe, ac, aec, aet, supporter_used, &ko_last_turn, &points, &hand_len, &sweets_used_last, &ds.quick_grow, &ds.volbeat, stadium, turn);
                                    if b0 == 3 { raw_d = if ok { (ad - b1 as i16).max(0) } else { ad }; }
                                    else { raw_d = ad + if ok { b1 as i16 } else { 0 }; }
                                }
                            }
                            8 => {
                                // Pure snipe / spread / delayed modes (Active hits route through full Active protections!)
                                match b0 {
                                    2 | 3 | 4 => {
                                        direct_active = false;
                                        let mut ts = 4usize;
                                        let start_s = if b0 == 3 { 1 } else { 0 };
                                        for s in start_s..4 {
                                            if !board[foe][s].occ { continue; }
                                            if s > 0 && bench_dmg_blocked(&board, foe, s, true, stadium, turn) { continue; }
                                            if b0 == 4 && board[foe][s].hp >= board[foe][s].max_hp { continue; }
                                            let blk = s == 0 && active_ex_blocked && !ign_eff;
                                            if !blk && (ts == 4 || board[foe][s].hp < board[foe][ts].hp) { ts = s; }
                                        }
                                        if ts < 4 {
                                            if ts == 0 {
                                                let (dealt, took) = apply_active_snipe_hit(&mut board, cur, foe, b1 as i16, ign_eff, active_ex_blocked, bench_named_add, stadium, team_shield[foe], team_shield_type[foe], turn, &mut rng);
                                                total_dmg = dealt;
                                                if took { active_took_dmg = true; active_hit_dmg = dealt; }
                                            } else {
                                                let bd = (b1 as i16) + bench_named_add;
                                                let bd = bench_hit!(ts, bd);
                                                eff_tag = 6; eff_num = bd as i32;
                                                if handle_bench_ko(foe, cur, ts, true, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) { any_foe_ko = true; }
                                            }
                                        }
                                    }
                                    6 => {
                                        // Spiritomb / Lurantis / Kyogre / Archeops: b1 (+next_mod) to ALL opp Pokémon
                                        direct_active = false;
                                        let per = (b1 as i16) + cur_next_mod;
                                        for s in 0..4 {
                                            if !board[foe][s].occ { continue; }
                                            if s == 0 {
                                                let (dealt, took) = apply_active_snipe_hit(&mut board, cur, foe, per, ign_eff, active_ex_blocked, bench_named_add, stadium, team_shield[foe], team_shield_type[foe], turn, &mut rng);
                                                total_dmg = dealt;
                                                if took { active_took_dmg = true; active_hit_dmg = dealt; }
                                            } else {
                                                if bench_dmg_blocked(&board, foe, s, true, stadium, turn) { continue; }
                                                bench_hit!(s, per + bench_named_add);
                                                if handle_bench_ko(foe, cur, s, true, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) { any_foe_ko = true; }
                                            }
                                        }
                                        eff_tag = 6; eff_num = per as i32;
                                    }
                                    8 => {
                                        // Random opp Pokémon `times` × b1 (Dragonite, Wugtrio ex, Gholdengo ex, Mega Dragonite ex + Drayden!)
                                        direct_active = false;
                                        let mut times = if b2 == 99 {
                                            if (aet as u32) < 8 { eff_typed_energy(&board, cur, 0, aet as u32, stadium, turn).min(10) }
                                            else { eff_energy(&board, cur, 0, stadium, turn).min(10) }
                                        } else { b2.max(1) };
                                        if atk_c.has_draco() { times += drayden_bonus; }
                                        let mut thit = 0i16;
                                        for _ in 0..times {
                                            let mut occ_idx = [0usize; 4]; let mut occ_n = 0usize;
                                            for s in 0..4 { if board[foe][s].occ && board[foe][s].hp > 0 { occ_idx[occ_n] = s; occ_n += 1; } }
                                            if occ_n == 0 { break; }
                                            let pick = occ_idx[(rng.next_u32() as usize) % occ_n];
                                            if pick == 0 {
                                                let (dealt, took) = apply_active_snipe_hit(&mut board, cur, foe, b1 as i16, ign_eff, active_ex_blocked, bench_named_add, stadium, team_shield[foe], team_shield_type[foe], turn, &mut rng);
                                                thit += dealt;
                                                if took { active_took_dmg = true; active_hit_dmg += dealt; }
                                            } else {
                                                if bench_dmg_blocked(&board, foe, pick, true, stadium, turn) { continue; }
                                                let bd = (b1 as i16) + bench_named_add;
                                                let bd = bench_hit!(pick, bd);
                                                thit += bd;
                                                if handle_bench_ko(foe, cur, pick, true, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) { any_foe_ko = true; }
                                            }
                                        }
                                        total_dmg = thit; eff_tag = 6; eff_num = thit as i32;
                                    }
                                    10 => {
                                        // Magcargo / Zapdos B2: random OTHER Pokémon (both sides!)
                                        direct_active = false;
                                        let mut thit = 0i16;
                                        for _ in 0..b2.max(1) {
                                            let mut pool_p = [0usize; 7]; let mut pool_s = [0usize; 7]; let mut pn = 0usize;
                                            for s in 1..4 { if board[cur][s].occ && board[cur][s].hp > 0 { pool_p[pn] = cur; pool_s[pn] = s; pn += 1; } }
                                            for s in 0..4 { if board[foe][s].occ && board[foe][s].hp > 0 { pool_p[pn] = foe; pool_s[pn] = s; pn += 1; } }
                                            if pn == 0 { break; }
                                            let ri = (rng.next_u32() as usize) % pn;
                                            let tp = pool_p[ri]; let ts = pool_s[ri];
                                            if tp == foe && ts == 0 {
                                                let (dealt, took) = apply_active_snipe_hit(&mut board, cur, foe, b1 as i16, ign_eff, active_ex_blocked, bench_named_add, stadium, team_shield[foe], team_shield_type[foe], turn, &mut rng);
                                                thit += dealt;
                                                if took { active_took_dmg = true; active_hit_dmg += dealt; }
                                            } else {
                                                if tp == foe && ts > 0 && bench_dmg_blocked(&board, foe, ts, true, stadium, turn) { continue; }
                                                let bd = (b1 as i16) + if tp == foe { bench_named_add } else { 0 };
                                                if tp == foe { thit += bench_hit!(ts, bd); } else { board[tp][ts].hp -= bd; }
                                                if ts > 0 {
                                                    let win_p = 1 - tp;
                                                    if handle_bench_ko(tp, win_p, ts, tp == foe, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) && tp == foe { any_foe_ko = true; }
                                                }
                                            }
                                        }
                                        total_dmg = thit; eff_tag = 6; eff_num = thit as i32;
                                    }
                                    11 => {
                                        // Tapu Lele: b1 * energy to 1 opp Pokémon (checks Active protections & Oricorio!)
                                        direct_active = false;
                                        let mut ts = 4usize;
                                        let mut best_e = -1i32;
                                        for s in 0..4 {
                                            if !board[foe][s].occ { continue; }
                                            if s == 0 && active_ex_blocked && !ign_eff { continue; }
                                            if s > 0 && bench_dmg_blocked(&board, foe, s, true, stadium, turn) { continue; }
                                            let se = eff_energy(&board, foe, s, stadium, turn);
                                            if se > best_e { best_e = se; ts = s; }
                                        }
                                        if ts < 4 {
                                            let sd = (best_e as i16) * (b1 as i16);
                                            if ts == 0 {
                                                let (dealt, took) = apply_active_snipe_hit(&mut board, cur, foe, sd, ign_eff, active_ex_blocked, bench_named_add, stadium, team_shield[foe], team_shield_type[foe], turn, &mut rng);
                                                total_dmg = dealt;
                                                if took { active_took_dmg = true; active_hit_dmg = dealt; }
                                            } else {
                                                let bd = sd + bench_named_add;
                                                let bd = bench_hit!(ts, bd); eff_tag = 6; eff_num = bd as i32;
                                                if handle_bench_ko(foe, cur, ts, true, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) { any_foe_ko = true; }
                                            }
                                        }
                                    }
                                    12 => {
                                        // Delayed damage/KO at end of opponent's next turn (Meowscarada ex 70, Mismagius 90, Armaldo/Jirachi KO)
                                        direct_active = false;
                                        delayed_slot[foe] = 0; // target opponent's Active spot
                                        delayed_dmg[foe] = if b2 == 1 || b2 == 3 { 9999 } else { b1 as i16 };
                                        eff_tag = 25;
                                    }
                                    14 => {
                                        // Dewgong C1: 60 damage (+ Lorelei!) to 2 of opp's Pokémon!
                                        direct_active = false;
                                        let mut hits = 0;
                                        for s in 0..4 {
                                            if hits >= 2 { break; }
                                            if !board[foe][s].occ { continue; }
                                            if s == 0 {
                                                if active_ex_blocked && !ign_eff { continue; }
                                                let (dealt, took) = apply_active_snipe_hit(&mut board, cur, foe, b1 as i16, ign_eff, active_ex_blocked, bench_named_add, stadium, team_shield[foe], team_shield_type[foe], turn, &mut rng);
                                                total_dmg = dealt;
                                                if took { active_took_dmg = true; active_hit_dmg = dealt; }
                                                hits += 1;
                                            } else {
                                                if bench_dmg_blocked(&board, foe, s, true, stadium, turn) { continue; }
                                                let bd = (b1 as i16) + bench_named_add;
                                                bench_hit!(s, bd);
                                                hits += 1;
                                                if handle_bench_ko(foe, cur, s, true, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) { any_foe_ko = true; }
                                            }
                                        }
                                        eff_tag = 6; eff_num = (b1 + bench_named_add as i32) * hits;
                                    }
                                    _ => {} // Modes 0,1,5,7,9,13 also hit Active directly, then splash in Phase 2!
                                }
                            }
                            11 => {
                                // Check Pidgeot / Mega Pidgeot ex flip-2/3 all-tails fail BEFORE direct damage!
                                if b0 == 4 || b0 == 5 {
                                    let nf = if b0 == 5 { 3 } else { 2 };
                                    let heads = rng.flip_n_reroll(&mut guaranteed_heads, &mut has_victini, nf);
                                    op1_heads = heads;
                                    if heads == 0 && ((af & AF_FLIP_2_BOTH_TAILS_FAIL) != 0 || (af & AF_FLIP_3_ALL_TAILS_FAIL) != 0) {
                                        direct_active = false; miss_flag = 1; eff_tag = 30;
                                    } else if heads > 0 && board[foe][0].energy > 0 && !blocks_attack_effects(&board, foe, 0, stadium, turn) {
                                        let d = slot_rem_rand_e_disc(&mut board[foe][0], heads, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe);
                                        if d > 0 { eff_tag = 19; eff_num = d; }
                                    }
                                }
                            }
                            17 => {
                                // Sandy Shocks: switch in 1 opp bench, then deal b1 through FULL normal direct-active pipeline!
                                if b0 == 3 && b1 >= 10 {
                                    let pick = best_bench_promote(&board[foe]);
                                    if pick < 4 {
                                        board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR;
                                        board[foe][0].stack_boost = 0;
                                        board[foe][0].vuln_foe = 0;
                                        board[foe].swap(0, pick);
                                        board[foe][0].status &= !ST_HAS_ATTACKED;
                                        raw_d = b1 as i16;
                                        direct_active = true;
                                        eff_tag = 15;
                                    } else {
                                        direct_active = false;
                                    }
                                }
                            }
                            20 => {
                                direct_active = false;
                                match b0 {
                                    1 => { total_dmg = board[foe][0].hp; board[foe][0].hp = 0; eff_tag = 25; }
                                    2 => {
                                        let ok = if b1 >= 2 { rng.flip_all_heads_reroll(&mut guaranteed_heads, &mut has_victini, 2) } else { rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) };
                                        if ok && !blocks_attack_effects(&board, foe, 0, stadium, turn) {
                                            let fsl = board[foe][0];
                                            record_disc_slot_all_e(&mut ds.e_pack, &mut ds.e_c, foe, &fsl);
                                            if !fsl.card.is_fossil() { record_discard_card(&fsl.card, foe, &mut ds); }
                                            if fsl.tool != 0 { record_discard_card(&fsl.tool_card, foe, &mut ds); }
                                            if fsl.tool2 != 0 { record_discard_card(&fsl.tool2_card, foe, &mut ds); }
                                            board[foe][0] = Slot::default();
                                            let prom = best_bench_promote(&board[foe]);
                                            if prom < 4 { board[foe].swap(0, prom); board[foe][0].status &= !ST_HAS_ATTACKED; }
                                            sync_team_hp(&mut board, foe, stadium, turn);
                                            eff_tag = 25;
                                        } else { miss_flag = 1; eff_tag = 30; }
                                    }
                                    3 => {
                                        if rng.flip_all_heads_reroll(&mut guaranteed_heads, &mut has_victini, 2) {
                                            total_dmg = board[foe][0].hp; board[foe][0].hp = 0; eff_tag = 25;
                                        } else { miss_flag = 1; eff_tag = 30; }
                                    }
                                    4 => {
                                        if !blocks_attack_effects(&board, foe, 0, stadium, turn) {
                                            let hp = board[foe][0].hp;
                                            board[foe][0].hp = (hp / 20) * 10;
                                            total_dmg = hp - board[foe][0].hp; eff_tag = 25;
                                        }
                                    }
                                    5 => {
                                        if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) {
                                            let dealt = (board[foe][0].hp - 10).max(0);
                                            board[foe][0].hp = board[foe][0].hp.min(10);
                                            total_dmg = dealt; eff_tag = 25;
                                        } else { miss_flag = 1; eff_tag = 30; }
                                    }
                                    _ => {}
                                }
                            }
                            _ => {}
                        }

                        // === APPLY DIRECT ACTIVE DAMAGE (with Invuln / Disguise / Dodge / Bastiodon / Goodra / Oricorio / Carracosta / Silcoon) ===
                        if direct_active && raw_d > 0 && miss_flag == 0 {
                            let invuln = !ign_eff && (board[foe][0].status & ST_INVULN) != 0;
                            let imm_basic = !ign_eff && (board[foe][0].status & ST_IMMUNE_BASIC) != 0 && atk_c.stage == 0;
                            let disguise = !ign_eff && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 21 && board[foe][0].card.ab_val == 1 && (board[foe][0].status & ST_DISGUISE_USED) == 0;
                            let dodge = !ign_eff && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 21 && board[foe][0].card.ab_val == 2 && { let mut dh = false; rng.flip_coin(&mut dh) };
                            let ex_blk_now = ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 10 && atk_c.is_ex();
                            if invuln || (!ign_eff && ex_blk_now) || imm_basic || disguise || dodge {
                                if disguise { board[foe][0].status |= ST_DISGUISE_USED; }
                                total_dmg = 0;
                                // Protection applies to this hit. Costs and effects on other targets still resolve.
                                eff_tag = 29;
                            } else {
                                let (mod_net, wb) = calc_passive_dmg_mods(
                                    &board, cur, foe, af, raw_d, dmg_boost, dmg_boost_fire, dmg_boost_ex, dmg_boost_ex_f,
                                    named_boost, named_boost_h1, named_boost_h2, named_flags, eevee_boost, cur_team_boost, cur_team_boost_type,
                                    points[cur], stadium, team_shield[foe], team_shield_type[foe], turn,
                                );
                                // Note: cur_next_mod was consumed into local var, re-include it since calc_passive_dmg_mods read 0!
                                let mut d_final = (raw_d + mod_net + cur_next_mod).max(0);
                                // Bastiodon (-100) / Hisuian Goodra (-80) flip-coin reduction (ab_op=11, mode=5)
                                if !ign_eff && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 11 && ((board[foe][0].card.ab_val >> 8) & 0xff) == 5 {
                                    let mut dh = false;
                                    if rng.flip_coin(&mut dh) { d_final = (d_final - (board[foe][0].card.ab_val & 0xff) as i16).max(0); }
                                }
                                // Silcoon Harden: prevent if <= 40
                                if !ign_eff && (board[foe][0].status & ST_IMMUNE_LE40) != 0 && d_final <= 40 { d_final = 0; }
                                weak_b = wb;
                                total_dmg = d_final;
                                if total_dmg > 0 {
                                    board[foe][0].hp -= total_dmg;
                                    board[foe][0].status |= ST_DAMAGED_LAST;
                                    active_took_dmg = true;
                                    active_hit_dmg = total_dmg;
                                }
                            }
                        }

                        // === DEFENDER CONTACT REACTIONS (1st hit) ===
                        if active_took_dmg && board[foe][0].occ {
                            if board[foe][0].has_tool(5) { board[cur][0].hp -= 20; if eff_tag == 0 { eff_tag = 26; eff_num = 20; } } // Rocky Helmet
                            if board[foe][0].has_tool(6) { apply_status(&mut board, cur, 0, ST_POISON, stadium, turn, false); } // Poison Barb
                            if board[foe][0].has_tool(29) && active_hit_dmg >= 120 { board[cur][0].hp -= 80; if eff_tag == 0 { eff_tag = 26; eff_num = 80; } } // Giant Bomb
                            if board[foe][0].has_tool(26) && board[foe][0].card.has_type(6) && hand_len[cur] > 0 {
                                // Dark Pendant: attacker shuffles random card into deck!
                                let ri = (rng.next_u32() as usize) % hand_len[cur];
                                let rb = hands[cur][ri]; hand_len[cur] -= 1; hands[cur][ri] = hands[cur][hand_len[cur]];
                                if lib_len[cur] < 20 { libs[cur][lib_len[cur]] = rb; lib_len[cur] += 1; }
                                shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                            }
                            if board[foe][0].counter > 0 {
                                let cd = board[foe][0].counter;
                                board[cur][0].hp -= cd;
                                if eff_tag == 0 { eff_tag = 26; eff_num = cd as i32; }
                            }
                            if ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 13 {
                                let amt = (board[foe][0].card.ab_val & 0xff) as i16;
                                let mode = (board[foe][0].card.ab_val >> 8) & 0xff;
                                if mode == 0 { board[cur][0].hp -= amt; if eff_tag == 0 { eff_tag = 26; eff_num = amt as i32; } }
                                else if mode == 1 { apply_status(&mut board, cur, 0, ST_POISON, stadium, turn, false); }
                                else if mode == 2 {
                                    for bs in 1..4 { if board[foe][bs].occ { slot_add_e(&mut board[foe][bs], 2, 1); cure_status_immunity_team(&mut board, foe, stadium, turn); break; } }
                                }
                            }
                        }

                        // === MEGA KANGASKHAN EX DOUBLE ATTACK (op1=19, mode=8): 2nd hit with FULL protections & contact reactions! ===
                        if ao1 == 19 && (av1 & 0xff) == 8 && miss_flag == 0 {
                            let d2_raw = ((av1 >> 8) & 0xff) as i16;
                            if board[foe][0].occ && board[foe][0].hp <= 0 {
                                let (ko1, rec1, cur1) = handle_active_ko(foe, cur, true, extra_pt, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                if ko1 { ko_flag = 1; any_foe_ko = true; }
                                if rec1 > 0 { board[cur][0].hp -= rec1; }
                                if cur1 { board[cur][0].hp = 0; }
                            }
                            if board[foe][0].occ && points[cur] < 3 && board[cur][0].hp > 0 {
                                let inv2 = !ign_eff && (board[foe][0].status & ST_INVULN) != 0;
                                let imm_b2 = !ign_eff && (board[foe][0].status & ST_IMMUNE_BASIC) != 0 && atk_c.stage == 0;
                                let disg2 = !ign_eff && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 21 && board[foe][0].card.ab_val == 1 && (board[foe][0].status & ST_DISGUISE_USED) == 0;
                                let dodge2 = !ign_eff && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 21 && board[foe][0].card.ab_val == 2 && { let mut dh = false; rng.flip_coin(&mut dh) };
                                let ex_blk2 = !ign_eff && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 10 && atk_c.is_ex();
                                if inv2 || ex_blk2 || imm_b2 || disg2 || dodge2 {
                                    if disg2 { board[foe][0].status |= ST_DISGUISE_USED; }
                                } else {
                                    let (mod2, _) = calc_passive_dmg_mods(&board, cur, foe, af, d2_raw, dmg_boost, dmg_boost_fire, dmg_boost_ex, dmg_boost_ex_f, named_boost, named_boost_h1, named_boost_h2, named_flags, eevee_boost, cur_team_boost, cur_team_boost_type, points[cur], stadium, team_shield[foe], team_shield_type[foe], turn);
                                    let mut d2 = (d2_raw + mod2).max(0);
                                    if !ign_eff && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 11 && ((board[foe][0].card.ab_val >> 8) & 0xff) == 5 {
                                        let mut dh = false;
                                        if rng.flip_coin(&mut dh) { d2 = (d2 - (board[foe][0].card.ab_val & 0xff) as i16).max(0); }
                                    }
                                    if !ign_eff && (board[foe][0].status & ST_IMMUNE_LE40) != 0 && d2 <= 40 { d2 = 0; }
                                    if d2 > 0 {
                                        board[foe][0].hp -= d2;
                                        board[foe][0].status |= ST_DAMAGED_LAST;
                                        total_dmg += d2;
                                        if board[foe][0].has_tool(5) { board[cur][0].hp -= 20; }
                                        if board[foe][0].has_tool(6) { apply_status(&mut board, cur, 0, ST_POISON, stadium, turn, false); }
                                        if board[foe][0].has_tool(29) && d2 >= 120 { board[cur][0].hp -= 80; }
                                        if board[foe][0].has_tool(26) && board[foe][0].card.has_type(6) && hand_len[cur] > 0 {
                                            let ri = (rng.next_u32() as usize) % hand_len[cur];
                                            let rb = hands[cur][ri]; hand_len[cur] -= 1; hands[cur][ri] = hands[cur][hand_len[cur]];
                                            if lib_len[cur] < 20 { libs[cur][lib_len[cur]] = rb; lib_len[cur] += 1; }
                                            shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                                        }
                                        if board[foe][0].counter > 0 { board[cur][0].hp -= board[foe][0].counter; }
                                        if ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 13 {
                                            let amt = (board[foe][0].card.ab_val & 0xff) as i16;
                                            let mode = (board[foe][0].card.ab_val >> 8) & 0xff;
                                            if mode == 0 { board[cur][0].hp -= amt; }
                                            else if mode == 1 { apply_status(&mut board, cur, 0, ST_POISON, stadium, turn, false); }
                                            else if mode == 2 {
                                                for bs in 1..4 { if board[foe][bs].occ { slot_add_e(&mut board[foe][bs], 2, 1); cure_status_immunity_team(&mut board, foe, stadium, turn); break; } }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        // === PHASE 2: EXECUTE BOTH POST-EFFECT SLOTS (op1 AND op2!) ===
                        let slots_op: [(u8, i32, bool); 2] = [(ao1, av1, false), (ao2, av2, true)];
                        for &(op, val, is_second) in slots_op.iter() {
                            if op == 0 || miss_flag != 0 { continue; }
                            // Check conditional-effect flags on the post-effect slot
                            let cond_slot = (is_second) || (ao2 == 0);
                            if cond_slot && (af & AF_FIRST_ATTACK_ONLY_EFF) != 0 && !is_first_atk && (op == 1 || op == 17) { continue; }
                            if cond_slot && (af & AF_ONLY_IF_STADIUM_EFF) != 0 && stadium == 0 && (op == 1 || op == 12) { continue; }
                            if cond_slot && (af & AF_ONLY_IF_KO_LAST_TURN_EFF) != 0 && ko_last_turn[cur] == 0 && op == 1 { continue; }
                            if cond_slot && (af & AF_ONLY_IF_EVOLVED_THIS_TURN_EFF) != 0 && !was_evolved_turn && op == 11 { continue; }

                            let p0 = val & 0xff;
                            let p1 = (val >> 8) & 0xff;
                            let p2 = (val >> 16) & 0xff;
                            match op {
                                1 => {
                                    // Status infliction on Opponent Active (respects Clear Veil / Regice / Invuln / Arceus / Hoothoot)
                                    let mut do_st = true;
                                    let mut mask: u32 = (p0 as u32) & 0xFF;
                                    match p1 {
                                        1 => { do_st = rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini); }
                                        2 => {
                                            // Alolan Muk ex: pick random Special Condition NOT already affecting opponent's Active!
                                            let st_cur = board[foe][0].status;
                                            let mut opts = [0u32; 5];
                                            let mut on = 0usize;
                                            if (st_cur & (ST_SLEEP | ST_DEEP_SLEEP)) == 0 { opts[on] = ST_SLEEP; on += 1; }
                                            if (st_cur & ST_BURN) == 0 { opts[on] = ST_BURN; on += 1; }
                                            if (st_cur & ST_CONFUSE) == 0 { opts[on] = ST_CONFUSE; on += 1; }
                                            if (st_cur & ST_PARALYZE) == 0 { opts[on] = ST_PARALYZE; on += 1; }
                                            if (st_cur & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) == 0 { opts[on] = ST_POISON; on += 1; }
                                            if on > 0 { mask = opts[(rng.next_u32() as usize) % on]; }
                                            else { do_st = false; }
                                        }
                                        3 => {
                                            if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { mask = ST_CONFUSE; }
                                            else { do_st = false; apply_status(&mut board, cur, 0, ST_CONFUSE, stadium, turn, false); }
                                        }
                                        4 => { mask = if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { ST_PARALYZE } else { ST_CONFUSE }; }
                                        5 => {
                                            // Dustox: Poisoned or Confused (pick whichever isn't already active, else Confused)
                                            let st_cur = board[foe][0].status;
                                            mask = if (st_cur & ST_CONFUSE) != 0 && (st_cur & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) == 0 { ST_POISON } else { ST_CONFUSE };
                                        }
                                        6 => { do_st = op1_heads >= 2; }
                                        7 => { do_st = op1_heads >= 1; }
                                        8 => { do_st = false; if !blocks_attack_effects(&board, foe, 0, stadium, turn) { board[foe][0].status |= ST_ATTACH_SLEEP; } }
                                        9 => { do_st = (board[cur][0].status & ST_SWITCHED_IN) != 0; }
                                        _ => {}
                                    }
                                    if do_st && board[foe][0].occ {
                                        let st = apply_status(&mut board, foe, 0, mask, stadium, turn, true);
                                        if st != 0 && eff_tag == 0 { eff_tag = st as i32; }
                                    }
                                }
                                2 => {
                                    match p0 {
                                        1 => { apply_status(&mut board, cur, 0, ST_SLEEP, stadium, turn, false); }
                                        2 => { apply_status(&mut board, cur, 0, ST_CONFUSE, stadium, turn, false); }
                                        3 => { apply_status(&mut board, cur, 0, ST_CONFUSE, stadium, turn, false); apply_status(&mut board, foe, 0, ST_CONFUSE, stadium, turn, true); }
                                        4 => { apply_status(&mut board, cur, 0, ST_SLEEP, stadium, turn, false); apply_status(&mut board, foe, 0, ST_SLEEP, stadium, turn, true); }
                                        5 => { board[cur][0].status &= !ST_SPECIAL_MASK; }
                                        _ => {}
                                    }
                                }
                                8 => {
                                    // Secondary / Splash bench damage (modes 0, 1, 5, 7, 9, 13) + Clemont's Backpack / Lorelei bench boost!
                                    match p0 {
                                        0 => {
                                            let ok = p2 == 0 || rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini);
                                            if ok {
                                                for s in 1..4 {
                                                    if board[foe][s].occ && !bench_dmg_blocked(&board, foe, s, true, stadium, turn) {
                                                        let bd = (p1 as i16) + bench_named_add;
                                                        bench_hit!(s, bd);
                                                        if handle_bench_ko(foe, cur, s, true, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) { any_foe_ko = true; }
                                                        eff_tag = 6; eff_num = bd as i32; break;
                                                    }
                                                }
                                            }
                                        }
                                        1 => {
                                            let mut ok = true;
                                            if p2 == 1 {
                                                ok = false;
                                                for s in 1..4 { if board[cur][s].occ && board[cur][s].card.name_hash == aaux { ok = true; break; } }
                                            }
                                            if ok {
                                                let mut hit = false;
                                                let bd = (p1 as i16) + bench_named_add;
                                                for s in 1..4 {
                                                    if board[foe][s].occ && !bench_dmg_blocked(&board, foe, s, true, stadium, turn) {
                                                        bench_hit!(s, bd); hit = true;
                                                        if handle_bench_ko(foe, cur, s, true, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) { any_foe_ko = true; }
                                                    }
                                                }
                                                if hit { eff_tag = 6; eff_num = bd as i32; }
                                            }
                                        }
                                        5 => {
                                            let bd = (p1 as i16) + bench_named_add;
                                            for s in 1..4 {
                                                if !board[foe][s].occ || bench_dmg_blocked(&board, foe, s, true, stadium, turn) { continue; }
                                                let cond = if p2 == 2 { board[foe][s].energy > 0 } else { board[foe][s].hp < board[foe][s].max_hp };
                                                if cond {
                                                    let bd = bench_hit!(s, bd);
                                                    eff_tag = 6; eff_num = bd as i32;
                                                    if handle_bench_ko(foe, cur, s, true, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) { any_foe_ko = true; }
                                                    if p2 == 1 { break; }
                                                }
                                            }
                                        }
                                        7 | 13 => {
                                            let has_extra_ok = eff_energy(&board, cur, 0, stadium, turn) >= (ac as i32) + p2
                                                && ((aet as u32) >= 8 || eff_typed_energy(&board, cur, 0, aet as u32, stadium, turn) >= e_cnt(aec, aet as u32) + p2);
                                            if has_extra_ok {
                                                let max_t = if p0 == 7 { 2 } else { 1 };
                                                let bd = (p1 as i16) + bench_named_add;
                                                let mut cnt = 0;
                                                for s in 1..4 {
                                                    if cnt >= max_t { break; }
                                                    if board[foe][s].occ && !bench_dmg_blocked(&board, foe, s, true, stadium, turn) {
                                                        bench_hit!(s, bd); cnt += 1;
                                                        if handle_bench_ko(foe, cur, s, true, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) { any_foe_ko = true; }
                                                    }
                                                }
                                                if cnt > 0 { eff_tag = 6; eff_num = bd as i32; }
                                            }
                                        }
                                        9 => {
                                            let mut th = 0;
                                            let bd = (p1 as i16) + bench_named_add;
                                            for _ in 0..p2.max(1) {
                                                let mut bidx = [0usize; 3]; let mut bn = 0usize;
                                                for s in 1..4 { if board[foe][s].occ && board[foe][s].hp > 0 { bidx[bn] = s; bn += 1; } }
                                                if bn == 0 { break; }
                                                let pick = bidx[(rng.next_u32() as usize) % bn];
                                                if bench_dmg_blocked(&board, foe, pick, true, stadium, turn) { continue; }
                                                let bd = bench_hit!(pick, bd); th += bd as i32;
                                                if handle_bench_ko(foe, cur, pick, true, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng) { any_foe_ko = true; }
                                            }
                                            if th > 0 { eff_tag = 6; eff_num = th; }
                                        }
                                        _ => {}
                                    }
                                }
                                9 => {
                                    // Self / Bench Recoil
                                    let only_ko = (af & AF_ONLY_IF_KO_RECOIL) != 0;
                                    let will_ko = any_foe_ko || (board[foe][0].occ && board[foe][0].hp <= 0);
                                    if !only_ko || will_ko {
                                        match p1 {
                                            0 => { board[cur][0].hp -= p0 as i16; if eff_tag == 0 { eff_tag = 7; eff_num = p0; } }
                                            1 => {
                                                for s in 1..4 {
                                                    if board[cur][s].occ {
                                                        board[cur][s].hp -= p0 as i16;
                                                        handle_bench_ko(cur, foe, s, false, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                                        if eff_tag == 0 { eff_tag = 7; eff_num = p0; }
                                                        break;
                                                    }
                                                }
                                            }
                                            5 => {
                                                // Mimikyu Shadow Hit: 20 to 1 of YOUR Pokémon (prefer highest-HP Bench, fallback to Active!)
                                                let mut ts = 0usize;
                                                let mut best_hp = -1i16;
                                                for s in 1..4 {
                                                    if board[cur][s].occ && board[cur][s].hp > best_hp { best_hp = board[cur][s].hp; ts = s; }
                                                }
                                                board[cur][ts].hp -= p0 as i16;
                                                if ts > 0 {
                                                    handle_bench_ko(cur, foe, ts, false, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                                }
                                                if eff_tag == 0 { eff_tag = 7; eff_num = p0; }
                                            }
                                            2 => {
                                                for s in 1..4 {
                                                    if board[cur][s].occ {
                                                        board[cur][s].hp -= p0 as i16;
                                                        handle_bench_ko(cur, foe, s, false, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                                    }
                                                }
                                                if eff_tag == 0 { eff_tag = 7; eff_num = p0; }
                                            }
                                            3 => {
                                                if !rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) {
                                                    board[cur][0].hp -= p0 as i16; if eff_tag == 0 { eff_tag = 7; eff_num = p0; }
                                                }
                                            }
                                            4 => {
                                                board[cur][0].hp -= 100;
                                                for pp in 0..2 {
                                                    for s in 1..4 {
                                                        if board[pp][s].occ && !(pp == foe && bench_dmg_blocked(&board, foe, s, true, stadium, turn)) {
                                                            board[pp][s].hp -= 50;
                                                            handle_bench_ko(pp, 1 - pp, s, pp == foe, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                                                        }
                                                    }
                                                }
                                                if eff_tag == 0 { eff_tag = 7; eff_num = 100; }
                                            }
                                            _ => {}
                                        }
                                    }
                                }
                                10 => {
                                    // Discard Energy (exact typed + real discarded energy recording!)
                                    match p1 {
                                        0 => {
                                            let dcnt: i32 = if aet == 250 {
                                                slot_rem_typed_e_disc(&mut board[cur][0], 1, 1, &mut ds.e_pack, &mut ds.e_c, cur)
                                                    + slot_rem_typed_e_disc(&mut board[cur][0], 2, 1, &mut ds.e_pack, &mut ds.e_c, cur)
                                                    + slot_rem_typed_e_disc(&mut board[cur][0], 3, 1, &mut ds.e_pack, &mut ds.e_c, cur)
                                            } else if aet == 251 {
                                                slot_rem_typed_e_disc(&mut board[cur][0], 2, 1, &mut ds.e_pack, &mut ds.e_c, cur)
                                                    + slot_rem_typed_e_disc(&mut board[cur][0], 3, 1, &mut ds.e_pack, &mut ds.e_c, cur)
                                            } else if (aet as u32) < 8 {
                                                slot_rem_typed_e_disc(&mut board[cur][0], aet as u32, if p0 >= 99 { 99 } else { p0 }, &mut ds.e_pack, &mut ds.e_c, cur)
                                            } else if p0 >= 99 {
                                                let tot = board[cur][0].energy as i32;
                                                record_disc_slot_all_e(&mut ds.e_pack, &mut ds.e_c, cur, &board[cur][0]);
                                                slot_clear_e(&mut board[cur][0]);
                                                tot
                                            } else {
                                                slot_rem_any_e_disc(&mut board[cur][0], p0, 0, &mut ds.e_pack, &mut ds.e_c, cur)
                                            };
                                            if eff_tag == 0 { eff_tag = 8; eff_num = dcnt; }
                                        }
                                        1 => {
                                            // Entei / coin-flip self energy discard (Victini rerolls on tails!)
                                            if !rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) {
                                                let dcnt = slot_rem_rand_e_disc(&mut board[cur][0], p0, &mut rng, &mut ds.e_pack, &mut ds.e_c, cur);
                                                if eff_tag == 0 { eff_tag = 8; eff_num = dcnt; }
                                            }
                                        }
                                        2 | 3 => {
                                            // Gyarados ex / Swampert / Ceruledge ex / Mega Swampert ex: random across ALL Pokémon on BOTH boards!
                                            let times = if p1 == 3 { 2 } else { 1 };
                                            for _ in 0..times {
                                                let mut pool_p = [0usize; 8]; let mut pool_s = [0usize; 8]; let mut pn = 0usize;
                                                for pp in 0..2 {
                                                    for s in 0..4 {
                                                        if board[pp][s].occ && board[pp][s].energy > 0 { pool_p[pn] = pp; pool_s[pn] = s; pn += 1; }
                                                    }
                                                }
                                                if pn == 0 { break; }
                                                let ri = (rng.next_u32() as usize) % pn;
                                                let tp = pool_p[ri]; let ts = pool_s[ri];
                                                slot_rem_rand_e_disc(&mut board[tp][ts], 1, &mut rng, &mut ds.e_pack, &mut ds.e_c, tp);
                                            }
                                            if eff_tag == 0 { eff_tag = 8; eff_num = times; }
                                        }
                                        4 => {
                                            // Groudon: 2 random energies from ALL own Pokémon in play!
                                            let mut disc = 0i32;
                                            for _ in 0..2 {
                                                let mut pool_s = [0usize; 4]; let mut pn = 0usize;
                                                for s in 0..4 { if board[cur][s].occ && board[cur][s].energy > 0 { pool_s[pn] = s; pn += 1; } }
                                                if pn == 0 { break; }
                                                let ts = pool_s[(rng.next_u32() as usize) % pn];
                                                disc += slot_rem_rand_e_disc(&mut board[cur][ts], 1, &mut rng, &mut ds.e_pack, &mut ds.e_c, cur);
                                            }
                                            if eff_tag == 0 { eff_tag = 8; eff_num = disc; }
                                        }
                                        5 => {
                                            if board[cur][0].energy > 0 { slot_rem_rand_e_disc(&mut board[cur][0], 1, &mut rng, &mut ds.e_pack, &mut ds.e_c, cur); }
                                            if board[foe][0].energy > 0 { slot_rem_rand_e_disc(&mut board[foe][0], 1, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe); }
                                            if eff_tag == 0 { eff_tag = 8; eff_num = 1; }
                                        }
                                        _ => {}
                                    }
                                }
                                11 => {
                                    // Discard Opponent Active Energy (modes 4 & 5 already ran in Phase 1!)
                                    if p0 != 4 && p0 != 5 && board[foe][0].occ && board[foe][0].energy > 0 && !blocks_attack_effects(&board, foe, 0, stadium, turn) {
                                        let mut disc = 0i32;
                                        match p0 {
                                            1 => {
                                                disc = if (aet as u32) < 8 {
                                                    slot_rem_typed_e_disc(&mut board[foe][0], aet as u32, 1, &mut ds.e_pack, &mut ds.e_c, foe)
                                                } else {
                                                    slot_rem_rand_e_disc(&mut board[foe][0], 1, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe)
                                                };
                                            }
                                            2 => { if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { disc = slot_rem_rand_e_disc(&mut board[foe][0], 1, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe); } }
                                            3 => {
                                                let h = rng.flip_until_tails_reroll(&mut guaranteed_heads, &mut has_victini, 6);
                                                if h > 0 { disc = slot_rem_rand_e_disc(&mut board[foe][0], h, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe); }
                                            }
                                            6 => { disc = slot_rem_rand_e_disc(&mut board[foe][0], 2, &mut rng, &mut ds.e_pack, &mut ds.e_c, foe); }
                                            _ => {}
                                        }
                                        if disc > 0 && eff_tag == 0 { eff_tag = 19; eff_num = disc; }
                                    }
                                }
                                12 => {
                                    // Heal (p2: 0=unfiltered, 1=has_type(aet) Diancie, 2=Basic stage==0 Ho-Oh)
                                    if !heal_blocked {
                                        let amt_raw = val & 0xfff;
                                        let mode = (val >> 12) & 0xf;
                                        let h: i16 = if amt_raw == 999 { total_dmg } else { amt_raw as i16 };
                                        match mode {
                                            0 => { if h > 0 { board[cur][0].hp = (board[cur][0].hp + h).min(board[cur][0].max_hp); if eff_tag == 0 { eff_tag = 9; eff_num = h as i32; } } }
                                            1 => {
                                                // Spritzee / Chansey: heal 1 of YOUR Pokémon (scan 0..4 for most damaged!)
                                                if h > 0 {
                                                    let mut bs = 4usize; let mut bm = 0i16;
                                                    for s in 0..4 {
                                                        if board[cur][s].occ {
                                                            let m = board[cur][s].max_hp - board[cur][s].hp;
                                                            if m > bm { bm = m; bs = s; }
                                                        }
                                                    }
                                                    if bs < 4 { board[cur][bs].hp = (board[cur][bs].hp + h).min(board[cur][bs].max_hp); if eff_tag == 0 { eff_tag = 9; eff_num = h as i32; } }
                                                }
                                            }
                                            2 => {
                                                for s in 1..4 {
                                                    if board[cur][s].occ && board[cur][s].hp < board[cur][s].max_hp {
                                                        board[cur][s].hp = (board[cur][s].hp + h).min(board[cur][s].max_hp);
                                                        if eff_tag == 0 { eff_tag = 9; eff_num = h as i32; } break;
                                                    }
                                                }
                                            }
                                            3 => {
                                                for s in 0..4 {
                                                    if !board[cur][s].occ { continue; }
                                                    if p2 == 1 && (aet as u32) < 10 && !board[cur][s].card.has_type(aet) { continue; }
                                                    board[cur][s].hp = (board[cur][s].hp + h).min(board[cur][s].max_hp);
                                                }
                                                if eff_tag == 0 { eff_tag = 9; eff_num = h as i32; }
                                            }
                                            4 => {
                                                for s in 1..4 {
                                                    if !board[cur][s].occ { continue; }
                                                    if p2 == 2 && board[cur][s].card.stage != 0 { continue; }
                                                    board[cur][s].hp = (board[cur][s].hp + h).min(board[cur][s].max_hp);
                                                }
                                                if eff_tag == 0 { eff_tag = 9; eff_num = h as i32; }
                                            }
                                            5 => {
                                                if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) {
                                                    board[cur][0].hp = (board[cur][0].hp + h).min(board[cur][0].max_hp);
                                                    if eff_tag == 0 { eff_tag = 9; eff_num = h as i32; }
                                                }
                                            }
                                            6 => {
                                                if board[foe][0].occ && (board[foe][0].status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) != 0 {
                                                    board[cur][0].hp = (board[cur][0].hp + h).min(board[cur][0].max_hp);
                                                    if eff_tag == 0 { eff_tag = 9; eff_num = h as i32; }
                                                }
                                            }
                                            _ => {}
                                        }
                                    }
                                }
                                13 => {
                                    // Energy Ramp / Move (exact typed energy + target filters p2!)
                                    let cnt = p0;
                                    match p1 {
                                        0 => {
                                            if aet == 251 {
                                                slot_add_e(&mut board[cur][0], 2, 1);
                                                slot_add_e(&mut board[cur][0], 3, 1);
                                            } else {
                                                let add_et = if aet == 255 { pick_needed_etype(&board[cur][0], deck_emask[cur]) as u32 } else { aet as u32 };
                                                slot_add_e(&mut board[cur][0], add_et, cnt);
                                            }
                                            cure_status_immunity_team(&mut board, cur, stadium, turn);
                                            eff_tag = 10; eff_num = cnt;
                                        }
                                        1 => {
                                            let prom = best_bench_filtered(&board[cur], p2, aet, aaux);
                                            if prom < 4 {
                                                let add_et = if aet == 252 {
                                                    rng.next_u32() % 8 // Sableye: random [G..M]
                                                } else if aet == 255 {
                                                    pick_needed_etype(&board[cur][prom], deck_emask[cur]) as u32
                                                } else {
                                                    aet as u32
                                                };
                                                slot_add_e(&mut board[cur][prom], add_et, cnt);
                                                cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                eff_tag = 10; eff_num = cnt;
                                            }
                                        }
                                        2 => {
                                            let mut added = 0;
                                            for s in 1..4 {
                                                if board[cur][s].occ && added < 2 {
                                                    let add_et = if aet == 255 { pick_needed_etype(&board[cur][s], deck_emask[cur]) as u32 } else { aet as u32 };
                                                    slot_add_e(&mut board[cur][s], add_et, 1);
                                                    added += 1;
                                                }
                                            }
                                            if added > 0 { cure_status_immunity_team(&mut board, cur, stadium, turn); eff_tag = 10; eff_num = added; }
                                        }
                                        3 => {
                                            // Moltres ex [R] / Mew ex C1-057 [P]: flip 3 coins (EV Victini!), attach heads to filtered Bench!
                                            let h = rng.flip_n_reroll(&mut guaranteed_heads, &mut has_victini, 3);
                                            let prom = best_bench_filtered(&board[cur], p2, aet, aaux);
                                            if h > 0 && prom < 4 {
                                                let add_et = if aet == 255 { pick_needed_etype(&board[cur][prom], deck_emask[cur]) as u32 } else { aet as u32 };
                                                slot_add_e(&mut board[cur][prom], add_et, h);
                                                cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                eff_tag = 10; eff_num = h;
                                            }
                                        }
                                        4 => {
                                            let h = rng.flip_n_reroll(&mut guaranteed_heads, &mut has_victini, 3);
                                            if h > 0 {
                                                let add_et = if aet == 255 { pick_needed_etype(&board[cur][0], deck_emask[cur]) as u32 } else { aet as u32 };
                                                slot_add_e(&mut board[cur][0], add_et, h);
                                                cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                eff_tag = 10; eff_num = h;
                                            }
                                        }
                                        5 => {
                                            // Tepig: flip 1 coin (with Victini!) -> attach to self
                                            if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) {
                                                let add_et = if aet == 255 { pick_needed_etype(&board[cur][0], deck_emask[cur]) as u32 } else { aet as u32 };
                                                slot_add_e(&mut board[cur][0], add_et, cnt);
                                                cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                eff_tag = 10; eff_num = cnt;
                                            }
                                        }
                                        6 => {
                                            // Hearthflame Mask Ogerpon: flip 1 coin (with Victini!) -> attach to Bench
                                            let prom = best_bench_promote(&board[cur]);
                                            if prom < 4 && rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) {
                                                let add_et = if aet == 255 { pick_needed_etype(&board[cur][prom], deck_emask[cur]) as u32 } else { aet as u32 };
                                                slot_add_e(&mut board[cur][prom], add_et, cnt);
                                                cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                eff_tag = 10; eff_num = cnt;
                                            }
                                        }
                                        7 => {
                                            if aet == 250 {
                                                // Ho-Oh ex: Benched Basic (stage==0) ONLY, NEVER fall back to Active!
                                                let prom = best_bench_filtered(&board[cur], 2, 255, 0);
                                                if prom < 4 {
                                                    slot_add_e(&mut board[cur][prom], 1, 1);
                                                    slot_add_e(&mut board[cur][prom], 2, 1);
                                                    slot_add_e(&mut board[cur][prom], 3, 1);
                                                    cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                    eff_tag = 10; eff_num = 3;
                                                }
                                            } else {
                                                // Mega Gardevoir ex: attach 3 [P] to [P] Pokémon ONLY!
                                                let mut tgt = best_bench_filtered(&board[cur], 1, aet, 0);
                                                if tgt >= 4 && board[cur][0].occ && (aet >= 10 || board[cur][0].card.has_type(aet)) { tgt = 0; }
                                                if tgt < 4 {
                                                    let add_et = if aet == 255 { pick_needed_etype(&board[cur][tgt], deck_emask[cur]) as u32 } else { aet as u32 };
                                                    slot_add_e(&mut board[cur][tgt], add_et, cnt);
                                                    cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                    eff_tag = 10; eff_num = cnt;
                                                }
                                            }
                                        }
                                        8 => {
                                            let prom = best_bench_promote(&board[cur]);
                                            if prom < 4 && board[cur][0].energy > 0 {
                                                let mut src_s = board[cur][0];
                                                let mut dst_s = board[cur][prom];
                                                let mv = slot_move_typed_e(&mut src_s, &mut dst_s, aet as u32, cnt);
                                                board[cur][0] = src_s;
                                                board[cur][prom] = dst_s;
                                                if mv > 0 { cure_status_immunity_team(&mut board, cur, stadium, turn); eff_tag = 10; eff_num = mv; }
                                            }
                                        }
                                        9 => {
                                            // Delcatty Energy Blender: move energy freely among own Pokémon (consolidate onto strongest attacker)
                                            let mut dst = 0usize;
                                            let mut best_p = board[cur][0].card.power_q;
                                            for s in 1..4 {
                                                if board[cur][s].occ && board[cur][s].card.power_q > best_p { best_p = board[cur][s].card.power_q; dst = s; }
                                            }
                                            let mut dst_s = board[cur][dst];
                                            let mut moved = 0i32;
                                            for s in 0..4 {
                                                if s != dst && board[cur][s].occ && board[cur][s].energy > 0 {
                                                    moved += slot_move_all_e(&mut board[cur][s], &mut dst_s);
                                                }
                                            }
                                            board[cur][dst] = dst_s;
                                            if moved > 0 { cure_status_immunity_team(&mut board, cur, stadium, turn); eff_tag = 10; eff_num = moved; }
                                        }
                                        _ => {}
                                    }
                                }
                                14 => {
                                    // Defensive shield / counter / invuln / vulnerability
                                    match p1 {
                                        0 => { board[cur][0].shield += p0 as i16; if eff_tag == 0 { eff_tag = 11; eff_num = p0; } }
                                        1 => { board[cur][0].shield += p0 as i16; board[cur][0].status |= ST_NO_WEAKNESS; if eff_tag == 0 { eff_tag = 11; eff_num = p0; } }
                                        2 => { board[cur][0].status |= ST_NO_WEAKNESS; if eff_tag == 0 { eff_tag = 11; eff_num = 1; } }
                                        3 => { board[cur][0].shield_ex += p0 as i16; if eff_tag == 0 { eff_tag = 11; eff_num = p0; } }
                                        4 => { board[cur][0].status |= ST_IMMUNE_LE40; if eff_tag == 0 { eff_tag = 11; eff_num = p0; } }
                                        5 => { board[cur][0].status |= ST_IMMUNE_BASIC; if eff_tag == 0 { eff_tag = 11; eff_num = 99; } }
                                        6 => { board[cur][0].counter = p0 as i16; if eff_tag == 0 { eff_tag = 11; eff_num = p0; } }
                                        7 => { if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { board[cur][0].status |= ST_INVULN; eff_tag = 11; eff_num = 99; } }
                                        8 => { board[cur][0].status |= ST_INVULN; eff_tag = 11; eff_num = 99; } // Fly already flipped heads!
                                        9 => { if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { board[cur][0].shield += p0 as i16; eff_tag = 11; eff_num = p0; } }
                                        10 => { board[cur][0].shield -= p0 as i16; } // Kommo-o +30 / Lucario +20 / Hariyama +50 self vuln (persists until start of own next turn!)
                                        11 => { if board[foe][0].occ { board[foe][0].vuln_foe = board[foe][0].vuln_foe.wrapping_add((p0 as u32) << 16); } } // Espathra: pending -> active on cur's next turn!
                                        12 => { if board[foe][0].occ { board[foe][0].status |= ST_RETREAT_TRAP; } } // Galarian Stunfisk
                                        _ => {}
                                    }
                                }
                                15 => {
                                    // Disrupt opponent attack (respects Clear Veil / Regice / Invuln!)
                                    if board[foe][0].occ && !blocks_attack_effects(&board, foe, 0, stadium, turn) {
                                        match p1 {
                                            0 => { board[foe][0].weaken += p0 as i16; eff_tag = 12; eff_num = p0; }
                                            1 => { board[foe][0].status |= ST_OPP_MISS_FLIP; eff_tag = 12; eff_num = 99; }
                                            2 => { board[foe][0].status |= ST_PERM_MISS_FLIP; eff_tag = 12; eff_num = 99; }
                                            3 => { board[foe][0].status |= ST_CANT_ATK_OPP; eff_tag = 12; eff_num = 98; }
                                            4 => { if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { board[foe][0].status |= ST_CANT_ATK_OPP; eff_tag = 12; eff_num = 98; } }
                                            5 => { if board[foe][0].card.stage == 0 { board[foe][0].status |= ST_CANT_ATK_OPP; eff_tag = 12; eff_num = 98; } }
                                            6 => { board[foe][0].cost_tax = board[foe][0].cost_tax.saturating_add(p0 as u8); eff_tag = 12; eff_num = p0; }
                                            7 => { board[foe][0].cost_tax = board[foe][0].cost_tax.saturating_add(p0 as u8); board[foe][0].retreat_tax = board[foe][0].retreat_tax.saturating_add(p0 as u8); eff_tag = 12; eff_num = p0; }
                                            8 => {
                                                let pick_a = if board[foe][0].card.a2_cost != 255 && (rng.next_u32() & 1) == 1 { ST_CANT_USE_A2 } else { ST_CANT_USE_A1 };
                                                board[foe][0].status |= pick_a; eff_tag = 12; eff_num = 98;
                                            }
                                            9 => { board[foe][0].status |= ST_NO_ABILITY; eff_tag = 23; }
                                            10 => { board[foe][0].status |= ST_NO_ENERGY_ATTACH; eff_tag = 23; }
                                            11 => {
                                                if p0 == 1 {
                                                    // Porygon-Z A2-129: next Energy generated in opp Energy Zone changed to random type!
                                                    next_zone_scramble[foe] = true;
                                                    eff_tag = 23;
                                                } else {
                                                    // Smeargle A4-148: change random attached colored energy on opp Active to another random type!
                                                    let fm = e_type_mask(board[foe][0].e_pack);
                                                    if fm != 0 {
                                                        let old_t = fm.trailing_zeros();
                                                        let new_t = (old_t + 1 + (rng.next_u32() % 7)) & 7;
                                                        if slot_rem_typed_e(&mut board[foe][0], old_t, 1) > 0 {
                                                            slot_add_e(&mut board[foe][0], new_t, 1);
                                                        }
                                                        eff_tag = 23;
                                                    }
                                                }
                                            }
                                            _ => {}
                                        }
                                    }
                                }
                                16 => {
                                    // Self Switch (p0=0, p1=1 -> Tapu Koko [L] filter) or Shuffle Self into Deck (p0=1)
                                    let prom = if p1 == 1 { best_bench_filtered(&board[cur], 1, aet, 0) } else { best_bench_promote(&board[cur]) };
                                    if prom < 4 {
                                        let want_do = p2 == 0 || (p0 == 0 && (board[cur][0].hp < board[cur][0].max_hp / 2 || board[cur][prom].card.power_q > board[cur][0].card.power_q)) || (p0 == 1 && board[cur][0].hp < board[cur][0].max_hp / 2);
                                        if want_do {
                                            if p0 == 1 {
                                                let sh_sl = board[cur][0];
                                                record_disc_slot_all_e(&mut ds.e_pack, &mut ds.e_c, cur, &sh_sl);
                                                if sh_sl.tool != 0 { record_discard_card(&sh_sl.tool_card, cur, &mut ds); }
                                                if sh_sl.tool2 != 0 { record_discard_card(&sh_sl.tool2_card, cur, &mut ds); }
                                                board[cur][0] = Slot::default();
                                                board[cur].swap(0, prom);
                                                board[cur][0].status &= !ST_HAS_ATTACKED;
                                                if lib_len[cur] < 20 { libs[cur][lib_len[cur]] = sh_sl.card; lib_len[cur] += 1; }
                                                shuffle_deck(&mut libs, &lib_len, cur, &mut rng);
                                                sync_team_hp(&mut board, cur, stadium, turn);
                                            } else {
                                                board[cur][0].status &= !ST_LEAVE_ACTIVE_CLEAR;
                                                board[cur][0].stack_boost = 0;
                                                board[cur][0].vuln_foe = 0;
                                                board[cur].swap(0, prom);
                                                board[cur][0].status = (board[cur][0].status | ST_SWITCHED_IN) & !ST_HAS_ATTACKED;
                                            }
                                            if eff_tag == 0 { eff_tag = 13; }
                                        }
                                    }
                                }
                                17 => {
                                    // Opponent Locks / Disruption / Mill / Switch / Devolve
                                    match p0 {
                                        1 => { if board[foe][0].occ && !blocks_attack_effects(&board, foe, 0, stadium, turn) { board[foe][0].status |= ST_CANT_RETREAT; if eff_tag == 0 { eff_tag = 14; } } }
                                        2 => {
                                            let pick = best_bench_promote(&board[foe]);
                                            if pick < 4 { board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR; board[foe][0].stack_boost = 0; board[foe][0].vuln_foe = 0; board[foe].swap(0, pick); board[foe][0].status &= !ST_HAS_ATTACKED; eff_tag = 15; }
                                        }
                                        3 => {
                                            if p1 == 1 && rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) {
                                                let pick = best_bench_promote(&board[foe]);
                                                if pick < 4 { board[foe][0].status &= !ST_LEAVE_ACTIVE_CLEAR; board[foe][0].stack_boost = 0; board[foe][0].vuln_foe = 0; board[foe].swap(0, pick); board[foe][0].status &= !ST_HAS_ATTACKED; eff_tag = 15; }
                                            }
                                        }
                                        4 => { item_lock[foe] = 1; eff_tag = 16; }
                                        5 => { supp_lock[foe] = 1; eff_tag = 18; }
                                        6 => { trainer_lock[foe] = true; eff_tag = 18; }
                                        7 => { evo_lock[foe] = 1; eff_tag = 23; }
                                        8 => {
                                            let ok = p1 == 0 || rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini);
                                            if ok {
                                                for k in 0..hand_len[foe] {
                                                    if hands[foe][k].is_supporter() {
                                                        let dc = hands[foe][k];
                                                        hand_len[foe] -= 1; hands[foe][k] = hands[foe][hand_len[foe]];
                                                        record_discard_card(&dc, foe, &mut ds);
                                                        eff_tag = 17; break;
                                                    }
                                                }
                                            }
                                        }
                                        10 => {
                                            let ok = p1 != 1 || rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini);
                                            if ok && hand_len[foe] > 0 {
                                                if p1 == 2 || p1 == 3 {
                                                    for k in 0..hand_len[foe] {
                                                        if (p1 == 2 && hands[foe][k].is_item()) || (p1 == 3 && hands[foe][k].is_tool()) {
                                                            let dc = hands[foe][k];
                                                            hand_len[foe] -= 1; hands[foe][k] = hands[foe][hand_len[foe]];
                                                            record_discard_card(&dc, foe, &mut ds);
                                                            eff_tag = 23; break;
                                                        }
                                                    }
                                                } else {
                                                    let ri = (rng.next_u32() as usize) % hand_len[foe];
                                                    let dc = hands[foe][ri];
                                                    hand_len[foe] -= 1; hands[foe][ri] = hands[foe][hand_len[foe]];
                                                    record_discard_card(&dc, foe, &mut ds);
                                                    eff_tag = 23;
                                                }
                                            }
                                        }
                                        11 => {
                                            let cnt = if p1 == 99 { if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { 1 } else { 0 } }
                                                else if p1 == 98 { rng.flip_n_reroll(&mut guaranteed_heads, &mut has_victini, 3) }
                                                else { p1 };
                                            let mut moved = false;
                                            for _ in 0..cnt {
                                                if hand_len[foe] > 0 {
                                                    let ri = (rng.next_u32() as usize) % hand_len[foe];
                                                    let cb = hands[foe][ri]; hand_len[foe] -= 1; hands[foe][ri] = hands[foe][hand_len[foe]];
                                                    if lib_len[foe] < 20 { libs[foe][lib_len[foe]] = cb; lib_len[foe] += 1; }
                                                    moved = true; eff_tag = 23;
                                                }
                                            }
                                            if moved { shuffle_deck(&mut libs, &lib_len, foe, &mut rng); }
                                        }
                                        12 => {
                                            // Aerodactyl (p1=0: shuffle into deck) vs Fan Rotom (p1=1: return to hand); 0 Bench = attacker wins!
                                            if board[foe][0].occ && !blocks_attack_effects(&board, foe, 0, stadium, turn)
                                                && rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) {
                                                let fsl = board[foe][0];
                                                record_disc_slot_all_e(&mut ds.e_pack, &mut ds.e_c, foe, &fsl);
                                                if fsl.tool != 0 { record_discard_card(&fsl.tool_card, foe, &mut ds); }
                                                if fsl.tool2 != 0 { record_discard_card(&fsl.tool2_card, foe, &mut ds); }
                                                board[foe][0] = Slot::default();
                                                let prom = best_bench_promote(&board[foe]);
                                                if prom < 4 { board[foe].swap(0, prom); board[foe][0].status &= !ST_HAS_ATTACKED; }
                                                sync_team_hp(&mut board, foe, stadium, turn);
                                                if p1 == 1 {
                                                    if hand_len[foe] < 12 { hands[foe][hand_len[foe]] = fsl.card; hand_len[foe] += 1; }
                                                } else {
                                                    if lib_len[foe] < 20 { libs[foe][lib_len[foe]] = fsl.card; lib_len[foe] += 1; }
                                                    shuffle_deck(&mut libs, &lib_len, foe, &mut rng);
                                                }
                                                eff_tag = 23;
                                            }
                                        }
                                        13 => {
                                            let cnt = if p1 == 99 {
                                                rng.flip_until_tails_reroll(&mut guaranteed_heads, &mut has_victini, 8)
                                            } else { p1 };
                                            for _ in 0..cnt {
                                                if lib_len[foe] > 0 {
                                                    lib_len[foe] -= 1;
                                                    let mc = libs[foe][lib_len[foe]];
                                                    record_discard_card(&mc, foe, &mut ds);
                                                }
                                            }
                                            if eff_tag == 0 { eff_tag = 23; }
                                        }
                                        14 => {
                                            for _ in 0..p1 {
                                                if lib_len[cur] > 0 {
                                                    lib_len[cur] -= 1;
                                                    let mc = libs[cur][lib_len[cur]];
                                                    record_discard_card(&mc, cur, &mut ds);
                                                }
                                            }
                                        }
                                        15 => {
                                            // Ultra Necrozma ex: discard top p1 of BOTH decks (record_discard_card for both!)
                                            for _ in 0..p1 {
                                                if lib_len[cur] > 0 { lib_len[cur] -= 1; let mc = libs[cur][lib_len[cur]]; record_discard_card(&mc, cur, &mut ds); }
                                                if lib_len[foe] > 0 { lib_len[foe] -= 1; let mc = libs[foe][lib_len[foe]]; record_discard_card(&mc, foe, &mut ds); }
                                            }
                                            if eff_tag == 0 { eff_tag = 23; }
                                        }
                                        16 => {
                                            // p1==0: discard ANY Stadium; p1==1 (Palkia C1-038): discard OPPONENT's Stadium ONLY!
                                            if stadium != 0 && (p1 == 0 || stadium_owner == foe as u8) {
                                                stadium = 0; stadium_owner = 255;
                                                sync_team_hp(&mut board, 0, stadium, turn);
                                                sync_team_hp(&mut board, 1, stadium, turn);
                                                eff_tag = 22;
                                            }
                                        }
                                        17 => {
                                            // Celebi A4a-006: real devolve using prev_card (return highest evo to opp hand!)
                                            if board[foe][0].occ && board[foe][0].card.stage > 0 && !blocks_attack_effects(&board, foe, 0, stadium, turn) {
                                                let dmg_on = (board[foe][0].max_hp - board[foe][0].hp).max(0);
                                                if board[foe][0].has_prev {
                                                    let evo_c = board[foe][0].card;
                                                    let pre_c = board[foe][0].prev_card;
                                                    board[foe][0].card = pre_c;
                                                    board[foe][0].has_prev = false;
                                                    board[foe][0].max_hp = pre_c.hp;
                                                    board[foe][0].hp = pre_c.hp;
                                                    sync_team_hp(&mut board, foe, stadium, turn);
                                                    board[foe][0].hp = board[foe][0].max_hp - dmg_on;
                                                    if hand_len[foe] < 12 { hands[foe][hand_len[foe]] = evo_c; hand_len[foe] += 1; }
                                                } else {
                                                    board[foe][0].max_hp = (board[foe][0].max_hp - 50).max(50);
                                                    board[foe][0].hp = board[foe][0].max_hp - dmg_on;
                                                    board[foe][0].card.stage -= 1;
                                                }
                                                eff_tag = 23;
                                            }
                                        }
                                        _ => {}
                                    }
                                }
                                18 => {
                                    // Draw / Search (with p1 filter) / Bench Summon (with p2 filter incl Stage 1!) / Self-Evolve
                                    match p0 {
                                        1 => { for _ in 0..p1.max(1) { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); } eff_tag = 20; eff_num = 1; }
                                        2 => {
                                            if p1 == 1 { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 13, aet as i32, 0, &mut rng); }
                                            else if p1 == 2 { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 14, aaux as i32, 0, &mut rng); }
                                            else { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 1, 0, 0, &mut rng); }
                                            eff_tag = 20; eff_num = 2;
                                        }
                                        3 => {
                                            let mut put = 0;
                                            for bs in 1..4 {
                                                if put >= p1.max(1) { break; }
                                                if !board[cur][bs].occ {
                                                    for li in 0..lib_len[cur] {
                                                        let bc = libs[cur][li];
                                                        if bc.is_pokemon != 1 || bc.is_fossil() { continue; }
                                                        let ok = match p2 {
                                                            1 => bc.name_hash == aaux,
                                                            2 => bc.name_hash == H_WISHIWASHI || bc.name_hash == H_WISHIWASHI_EX,
                                                            3 => bc.name_hash == H_TANDEMAUS || bc.name_hash == H_MAUSHOLD,
                                                            4 => bc.name_hash == H_SILCOON || bc.name_hash == H_CASCOON,
                                                            _ => bc.stage == 0,
                                                        };
                                                        if ok {
                                                            lib_len[cur] -= 1; libs[cur][li] = libs[cur][lib_len[cur]];
                                                            board[cur][bs] = Slot { occ: true, card: bc, hp: bc.hp, max_hp: bc.hp, turn_placed: turn, ..Slot::default() };
                                                            put += 1; eff_tag = 20; eff_num = 3; break;
                                                        }
                                                    }
                                                }
                                            }
                                            if put > 0 { sync_team_hp(&mut board, cur, stadium, turn); cure_status_immunity_team(&mut board, cur, stadium, turn); }
                                        }
                                        4 => {
                                            let want = hand_len[foe];
                                            shuffle_hand_into_deck(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, &mut rng);
                                            for _ in 0..want { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); }
                                            eff_tag = 20; eff_num = 4;
                                        }
                                        5 => {
                                            while hand_len[cur] < hand_len[foe] && lib_len[cur] > 0 { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); }
                                            eff_tag = 20; eff_num = 1;
                                        }
                                        6 => {
                                            let mut pn = 0;
                                            for s in 0..4 { if board[cur][s].occ && board[cur][s].card.name_hash == H_POOCHYENA { pn += 1; } }
                                            for _ in 0..pn { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); }
                                            eff_tag = 20; eff_num = pn;
                                        }
                                        7 => { search_deck_to_hand(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur, 8, 0, 0, &mut rng); eff_tag = 20; eff_num = 2; }
                                        8 => {
                                            // TR Slowpoke: recover real Item from discard pile
                                            if hand_len[cur] < 12 {
                                                if let Some(rc) = recover_discard_card(&mut ds, cur, 3, 0, &mut rng) {
                                                    hands[cur][hand_len[cur]] = rc; hand_len[cur] += 1;
                                                }
                                            }
                                            eff_tag = 20; eff_num = 1;
                                        }
                                        9 => {
                                            // Magikarp self-evolve from deck!
                                            let bc = board[cur][0].card;
                                            for li in 0..lib_len[cur] {
                                                let evc = libs[cur][li];
                                                if evc.is_pokemon == 1 && evc.stage == bc.stage + 1 && evc.evo_group == bc.evo_group {
                                                    board[cur][0].has_prev = true;
                                                    board[cur][0].prev_card = bc;
                                                    board[cur][0].card = evc;
                                                    board[cur][0].status &= !(ST_SPECIAL_MASK | ST_SWITCHED_IN);
                                                    board[cur][0].turn_placed = turn;
                                                    lib_len[cur] -= 1; libs[cur][li] = libs[cur][lib_len[cur]];
                                                    sync_team_hp(&mut board, cur, stadium, turn);
                                                    cure_status_immunity_team(&mut board, cur, stadium, turn);
                                                    eff_tag = 20; eff_num = 3; break;
                                                }
                                            }
                                        }
                                        10 => {
                                            draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur);
                                            draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, foe);
                                            eff_tag = 20; eff_num = 1;
                                        }
                                        11 => {
                                            if rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) && hand_len[cur] < 12 {
                                                if let Some(rc) = recover_discard_card(&mut ds, cur, 6, 0, &mut rng) {
                                                    hands[cur][hand_len[cur]] = rc; hand_len[cur] += 1;
                                                    eff_tag = 20; eff_num = 1;
                                                }
                                            }
                                        }
                                        _ => {}
                                    }
                                }
                                19 => {
                                    match p0 {
                                        1 => { board[cur][0].status |= ST_CANT_ATK_SELF; eff_tag = 21; }
                                        2 => { board[cur][0].status |= if (atk_idx & 1) == 0 { ST_CANT_USE_A1 } else { ST_CANT_USE_A2 }; eff_tag = 21; }
                                        3 => { if !rng.flip_one_reroll(&mut guaranteed_heads, &mut has_victini) { board[cur][0].status |= ST_CANT_ATK_SELF; eff_tag = 21; } }
                                        4 => { board[cur][0].next_atk_mod = p1 as i16; }
                                        5 => {
                                            // Next-turn team boost (p2==1 -> Meloetta [F]-only!)
                                            next_team_boost[cur] = p1 as i16;
                                            next_team_boost_type[cur] = if p2 == 1 { aet } else { 255 };
                                        }
                                        6 => { board[cur][0].stack_boost = (board[cur][0].stack_boost + p1 as i16).min(180); }
                                        7 => { board[cur][0].next_atk_mod = -(p1 as i16); }
                                        9 => { ds.no_points_turn[foe] = turn.saturating_add(1); eff_tag = 21; }
                                        _ => {}
                                    }
                                }
                                _ => {}
                            }
                        }
                    }

                    board[cur][0].status |= ST_HAS_ATTACKED;

                    // Resolve KOs on opponent Active & own Active
                    let (foe_ko, pyu_rec, cursola_ko) = handle_active_ko(foe, cur, true, extra_pt, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                    if foe_ko { ko_flag = 1; }
                    if pyu_rec > 0 && board[cur][0].occ { board[cur][0].hp -= pyu_rec; }
                    if cursola_ko && board[cur][0].occ { board[cur][0].hp = 0; }
                    handle_active_ko(cur, foe, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                    settle_hp_loss!();

                    if RECORD {
                        let packed_aux2 = ((weak_b as i32) & 0x3f)
                            | ((ko_flag & 1) << 6)
                            | (((atk_idx as i32) & 1) << 7)
                            | ((miss_flag & 1) << 8)
                            | ((eff_tag & 0x3f) << 9)
                            | ((eff_num & 0x3ff) << 15);
                        push_replay_step(turn, cur, 10, atk_c.slot_id as i32, total_dmg as i32, packed_aux2, &points, &board, &hand_len, &lib_len);
                    }

                    let w_res = check_winner_tiebreak(&points, &board);
                    if w_res != 255 {
                        *points_out = points;
                        return finish_game(w_res, turn, track_feat, feat_cnt, &feat_sum, feat_out);
                    }
                    break;
                }
                _ => break,
            }
        }

        // === END-OF-TURN TRIGGERS FOR CURRENT PLAYER ===
        sweets_used_last[cur] = sweets_used_this_turn;

        // Delayed Attack Damage / KO (Meowscarada ex / Mismagius / Armaldo — fires at end of opp's next turn!)
        if delayed_slot[cur] < 4 && delayed_dmg[cur] > 0 {
            let ds_slot = delayed_slot[cur] as usize;
            let dd = delayed_dmg[cur];
            delayed_slot[cur] = 4; delayed_dmg[cur] = 0;
            if board[cur][ds_slot].occ {
                if dd >= 9000 { board[cur][ds_slot].hp = 0; } else { board[cur][ds_slot].hp -= dd; }
                if ds_slot == 0 {
                    handle_active_ko(cur, foe, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                } else {
                    handle_bench_ko(cur, foe, ds_slot, false, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                }
            }
        }

        // Metal Core Barrier (tool 13) on foe's board discards at end of opponent's (cur's) turn!
        for s in 0..4 {
            if board[foe][s].occ {
                if board[foe][s].tool == 13 || board[foe][s].tool == 29 { let tc = board[foe][s].tool_card; board[foe][s].tool = 0; record_discard_card(&tc, foe, &mut ds); }
                if board[foe][s].tool2 == 13 || board[foe][s].tool2 == 29 { let tc2 = board[foe][s].tool2_card; board[foe][s].tool2 = 0; record_discard_card(&tc2, foe, &mut ds); }
                // Expire active Espathra vuln_foe on foe at end of cur's turn (keep any newly applied pending in high 16 bits!)
                board[foe][s].vuln_foe &= 0xffff0000;
            }
        }
        // Caterpie B3b-001 (ab_op=9, val=7): at end of opponent's (cur's) turn, if foe Active is Caterpie, self-evolve!
        if board[foe][0].occ && ab_active(&board, foe, 0, stadium, turn) && board[foe][0].card.ab_op == 9 && board[foe][0].card.ab_val == 7 {
            let bc = board[foe][0].card;
            for li in 0..lib_len[foe] {
                let evc = libs[foe][li];
                if evc.is_pokemon == 1 && evc.stage == bc.stage + 1 && evc.evo_group == bc.evo_group {
                    board[foe][0].has_prev = true;
                    board[foe][0].prev_card = bc;
                    board[foe][0].card = evc;
                    board[foe][0].status &= !(ST_SPECIAL_MASK | ST_SWITCHED_IN);
                    board[foe][0].turn_placed = turn;
                    lib_len[foe] -= 1; libs[foe][li] = libs[foe][lib_len[foe]];
                    sync_team_hp(&mut board, foe, stadium, turn);
                    cure_status_immunity_team(&mut board, foe, stadium, turn);
                    break;
                }
            }
        }

        if board[cur][0].occ {
            // Entei ex / Suicune ex / Raikou ex Legendary Pulse (ab_op == 1)
            if ab_active(&board, cur, 0, stadium, turn) && board[cur][0].card.ab_op == 1 {
                let d_id = draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur);
                if RECORD && d_id >= 0 { push_replay_step(turn, cur, 12, board[cur][0].card.slot_id as i32, 1, 9, &points, &board, &hand_len, &lib_len); }
            }
            // Deceptive Needle (tool 19): 10 dmg to opp Active if [D] Active
            if board[cur][0].has_tool(19) && board[cur][0].card.has_type(6) && board[foe][0].occ {
                let vic_card = board[foe][0].card.slot_id as i32;
                board[foe][0].hp -= 10;
                let (ko, _, _) = handle_active_ko(foe, cur, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                if RECORD { push_replay_step(turn, foe, 12, vic_card, 10, 5 | ((ko as i32) << 4), &points, &board, &hand_len, &lib_len); }
            }
            // Leftovers (tool 20): heal 10 Active
            if !heal_blocked && board[cur][0].has_tool(20) && board[cur][0].hp < board[cur][0].max_hp {
                board[cur][0].hp = (board[cur][0].hp + 10).min(board[cur][0].max_hp);
                if RECORD { push_replay_step(turn, cur, 12, board[cur][0].card.slot_id as i32, 10, 8, &points, &board, &hand_len, &lib_len); }
            }
            // Snorlax ex (ab_op=9, val=4): heal 20 Active
            if !heal_blocked && ab_active(&board, cur, 0, stadium, turn) && board[cur][0].card.ab_op == 9 && board[cur][0].card.ab_val == 4 && board[cur][0].hp < board[cur][0].max_hp {
                board[cur][0].hp = (board[cur][0].hp + 20).min(board[cur][0].max_hp);
                if RECORD { push_replay_step(turn, cur, 12, board[cur][0].card.slot_id as i32, 20, 8, &points, &board, &hand_len, &lib_len); }
            }
            // Paralysis clears at end of own turn
            if (board[cur][0].status & ST_PARALYZE) != 0 {
                board[cur][0].status &= !ST_PARALYZE;
                if RECORD { push_replay_step(turn, cur, 12, board[cur][0].card.slot_id as i32, 0, 4 | (1 << 5), &points, &board, &hand_len, &lib_len); }
            }
            // Clear turn-scoped debuffs on cur (DO NOT clear shield < 0 — Kommo-o/Lucario/Hariyama persist through opponent's turn!)
            board[cur][0].status &= !(ST_CANT_RETREAT | ST_CANT_ATK_OPP | ST_OPP_MISS_FLIP | ST_SWITCHED_IN | ST_ATTACH_SLEEP | ST_NO_ENERGY_ATTACH | ST_DAMAGED_LAST);
            if had_cant_atk_self { board[cur][0].status &= !ST_CANT_ATK_SELF; }
            if had_cant_a1 { board[cur][0].status &= !ST_CANT_USE_A1; }
            if had_cant_a2 { board[cur][0].status &= !ST_CANT_USE_A2; }
            board[cur][0].weaken = 0;
            board[cur][0].cost_tax = 0;
            board[cur][0].retreat_tax = 0;
        }
        // Stadium EoT: Soothing Shore (7) heal 20 each w/ energy; Hiking Trail (8) draw until 3!
        if stadium == 7 && !heal_blocked {
            for s in 0..4 {
                if board[cur][s].occ && e_cnt(board[cur][s].e_pack, 2) > 0 && board[cur][s].hp < board[cur][s].max_hp {
                    board[cur][s].hp = (board[cur][s].hp + 20).min(board[cur][s].max_hp);
                }
            }
        } else if stadium == 8 {
            while hand_len[cur] < 3 && lib_len[cur] > 0 { draw_one(&mut libs, &mut lib_len, &mut hands, &mut hand_len, cur); }
        }
        // Sitrus Berry (tool 21) & Lum Berry (tool 22) at end of each turn (both players!)
        for pp in 0..2 {
            for s in 0..4 {
                if !board[pp][s].occ { continue; }
                if !heal_blocked && board[pp][s].has_tool(21) && board[pp][s].hp * 2 <= board[pp][s].max_hp {
                    board[pp][s].hp = (board[pp][s].hp + 30).min(board[pp][s].max_hp);
                    if board[pp][s].tool == 21 { let tc = board[pp][s].tool_card; board[pp][s].tool = 0; record_discard_card(&tc, pp, &mut ds); }
                    else { let tc2 = board[pp][s].tool2_card; board[pp][s].tool2 = 0; record_discard_card(&tc2, pp, &mut ds); }
                }
                if board[pp][s].has_tool(22) && (board[pp][s].status & ST_SPECIAL_MASK) != 0 {
                    board[pp][s].status &= !ST_SPECIAL_MASK;
                    if board[pp][s].tool == 22 { let tc = board[pp][s].tool_card; board[pp][s].tool = 0; record_discard_card(&tc, pp, &mut ds); }
                    else { let tc2 = board[pp][s].tool2_card; board[pp][s].tool2 = 0; record_discard_card(&tc2, pp, &mut ds); }
                }
            }
        }
        // Zeraora Turn-1 EoT +1 [L] energy (ab_op=9, val=5)
        if turn <= 2 {
            for s in 0..4 {
                if board[cur][s].occ && ab_active(&board, cur, s, stadium, turn) && board[cur][s].card.ab_op == 9 && board[cur][s].card.ab_val == 5 {
                    slot_add_e(&mut board[cur][s], 3, 1);
                    cure_status_immunity_team(&mut board, cur, stadium, turn);
                    if RECORD { push_replay_step(turn, cur, 12, board[cur][s].card.slot_id as i32, 1, 10, &points, &board, &hand_len, &lib_len); }
                }
            }
        }
        item_lock[cur] = 0;
        ds.no_points_turn[cur] = 0;
        trainer_lock[cur] = false;
        supp_lock[cur] = 0;
        evo_lock[cur] = 0;
        ko_last_turn[cur] = 0;

        // === POKÉMON CHECKUP (Poison / Toxic20 / Toxic30 / Toxic40 / Burn / Sleep / DeepSleep / Darkrai / Glaceon / Flygon / Garganacl) ===
        for p in 0..2 {
            let opp = 1 - p;
            // Garganacl (ab_op=9, val=6): heal 10 ALL own Pokémon
            if !heal_blocked {
                for k in 0..4 {
                    if ab_active(&board, p, k, stadium, turn) && board[p][k].card.ab_op == 9 && board[p][k].card.ab_val == 6 {
                        for s in 0..4 { if board[p][s].occ { board[p][s].hp = (board[p][s].hp + 10).min(board[p][s].max_hp); } }
                    }
                }
            }
            if !board[p][0].occ { continue; }
            // 1. Poison / Toxic20 / Toxic30 / Toxic40 (+ Nihilego ab_op=17, val=3)
            if (board[p][0].status & (ST_POISON | ST_TOXIC20 | ST_TOXIC40)) != 0 {
                let mut pdmg: i16 = if (board[p][0].status & ST_TOXIC40) != 0 { 40 } else if (board[p][0].status & (ST_POISON | ST_TOXIC20)) == (ST_POISON | ST_TOXIC20) { 30 } else if (board[p][0].status & ST_TOXIC20) != 0 { 20 } else { 10 };
                for s in 0..4 { if ab_active(&board, opp, s, stadium, turn) && board[opp][s].card.ab_op == 17 && board[opp][s].card.ab_val == 3 { pdmg += 10; } }
                let st_card = board[p][0].card.slot_id as i32;
                board[p][0].hp -= pdmg;
                let (ko, _, _) = handle_active_ko(p, opp, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                if RECORD { push_replay_step(turn, p, 12, st_card, pdmg as i32, 1 | ((ko as i32) << 4), &points, &board, &hand_len, &lib_len); }
                if !board[p][0].occ { continue; }
            }
            // 2. Burn (20 dmg + flip to cure)
            if (board[p][0].status & ST_BURN) != 0 {
                let st_card = board[p][0].card.slot_id as i32;
                board[p][0].hp -= 20;
                let mut cured = 0i32; let mut dh = false;
                if rng.flip_coin(&mut dh) { board[p][0].status &= !ST_BURN; cured = 1; }
                let (ko, _, _) = handle_active_ko(p, opp, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                if RECORD { push_replay_step(turn, p, 12, st_card, 20, 2 | ((ko as i32) << 4) | (cured << 5), &points, &board, &hand_len, &lib_len); }
                if !board[p][0].occ { continue; }
            }
            // 3. Sleep / Deep Sleep + Darkrai Nightmare (ab_op=9, val=1)
            if (board[p][0].status & (ST_SLEEP | ST_DEEP_SLEEP)) != 0 {
                let mut nm_dmg = 0i16;
                for s in 0..4 { if ab_active(&board, opp, s, stadium, turn) && board[opp][s].card.ab_op == 9 && board[opp][s].card.ab_val == 1 { nm_dmg += 20; } }
                if nm_dmg > 0 {
                    let st_card = board[p][0].card.slot_id as i32;
                    board[p][0].hp -= nm_dmg;
                    let (ko, _, _) = handle_active_ko(p, opp, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                    if RECORD { push_replay_step(turn, p, 12, st_card, nm_dmg as i32, 6 | ((ko as i32) << 4), &points, &board, &hand_len, &lib_len); }
                    if !board[p][0].occ { continue; }
                }
                if (board[p][0].status & (ST_SLEEP | ST_DEEP_SLEEP)) != 0 {
                    let st_card = board[p][0].card.slot_id as i32;
                    let deep = (board[p][0].status & ST_DEEP_SLEEP) != 0;
                    let mut dh = false;
                    let woke = if deep { rng.flip_coin(&mut dh) && rng.flip_coin(&mut dh) } else { rng.flip_coin(&mut dh) };
                    if woke { board[p][0].status &= !(ST_SLEEP | ST_DEEP_SLEEP); }
                    if RECORD { push_replay_step(turn, p, 12, st_card, 0, 3 | ((woke as i32) << 5), &points, &board, &hand_len, &lib_len); }
                }
            }
            // 4. Glaceon ex (ab_op=9, val=2: 10 to opp Active) / Flygon ex (ab_op=9, val=3: 10 to ALL opp!)
            if board[opp][0].occ && ab_active(&board, opp, 0, stadium, turn) && board[opp][0].card.ab_op == 9 {
                let gv = board[opp][0].card.ab_val;
                if gv == 2 || gv == 3 {
                    let st_card = board[p][0].card.slot_id as i32;
                    board[p][0].hp -= 10;
                    let (ko, _, _) = handle_active_ko(p, opp, false, 0, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                    if RECORD { push_replay_step(turn, p, 12, st_card, 10, 7 | ((ko as i32) << 4), &points, &board, &hand_len, &lib_len); }
                    if gv == 3 {
                        for bs in 1..4 {
                            if board[p][bs].occ && !bench_dmg_blocked(&board, p, bs, false, stadium, turn) {
                                board[p][bs].hp -= 10;
                                handle_bench_ko(p, opp, bs, false, stadium, turn, &mut board, &mut points, &mut pts_last_turn, &mut ko_count, &mut ko_last_turn, &mut libs, &mut lib_len, &mut hands, &mut hand_len, &mut ds, &mut rng);
                            }
                        }
                    }
                }
            }
        }

        let w_res = check_winner_tiebreak(&points, &board);
        if w_res != 255 {
            *points_out = points;
            return finish_game(w_res, turn, track_feat, feat_cnt, &feat_sum, feat_out);
        }

        cur = foe;
    }

    *points_out = points;
    finish_game(2, 30, track_feat, feat_cnt, &feat_sum, feat_out)
}

#[inline(always)]
fn finish_game(code: u8, turn: u8, track_feat: bool, feat_cnt: u32, feat_sum: &[f32; FEATURES], feat_out: &mut [f32; FEATURES]) -> (u8, u8, bool) {
    if track_feat && feat_cnt > 0 {
        let inv = 1.0 / (feat_cnt as f32);
        for k in 0..FEATURES { feat_out[k] = feat_sum[k] * inv; }
        (code, turn, true)
    } else {
        (code, turn, false)
    }
}

#[no_mangle]
pub extern "C" fn run_explore_chunk(
    n_enemies: u32,
    n_cands: u32,
    games_per_opp: u32,
    start_game: u32,
    count: u32,
    seed_base: u32,
) -> u32 {
    let n_opps = (n_enemies as usize).clamp(1, MAX_ENEMIES);
    let nc = (n_cands as usize).clamp(1, MAX_CANDS);
    let gpo = (games_per_opp as usize).max(1);
    let total_plan = n_opps * gpo;
    let start = start_game as usize;
    let end = (start + count as usize).min(total_plan);

    let d0 = read_deck(0);
    let mut enemies = [[CompactCard::default(); 20]; MAX_ENEMIES];
    let mut w_enemies = [[0i32; FEATURES]; MAX_ENEMIES];
    let mut cands = [[0i32; FEATURES]; MAX_CANDS];
    unsafe {
        for o in 0..n_opps {
            enemies[o] = read_deck(o + 1);
            let off = o * FEATURES;
            w_enemies[o].copy_from_slice(&WEIGHTS_BUF[off..off + FEATURES]);
        }
        for c in 0..nc {
            let off = (MAX_ENEMIES + c) * FEATURES;
            cands[c].copy_from_slice(&WEIGHTS_BUF[off..off + FEATURES]);
        }
        for v in OUT_U32[0..4096].iter_mut() { *v = 0; }
        for v in OUT_F64[0..3072].iter_mut() { *v = 0.0; }
    }

    let pairs_per_opp = (gpo / nc).max(2);
    let half_pairs = (pairs_per_opp / 2).max(1);

    let mut total = 0u32;
    let mut wins = 0u32;
    let mut draws = 0u32;
    let mut losses = 0u32;
    let mut turns_sum = 0u64;
    let mut feat_buf = [0.0f32; FEATURES];
    let mut pts_dummy = [0u8; 2];
    let opp_stride = 6 + nc * 4;

    unsafe {
        for g in start..end {
            let opp_idx = g / gpo;
            let local_idx = g % gpo;
            let cand_idx = local_idx % nc;
            let pair_idx = local_idx / nc;
            let first = if pair_idx < half_pairs { 0 } else { 1 };
            let seed_slot = (pair_idx % half_pairs) as u32;
            let seed = seed_base ^ ((opp_idx as u32 + 1).wrapping_mul(1_000_003)) ^ seed_slot.wrapping_mul(2654435761);
            let track = (pair_idx & 15) == 0;

            let (code, turns, has_feat) = simulate_i32_impl::<false>(
                &d0, &enemies[opp_idx], &cands[cand_idx], &w_enemies[opp_idx],
                seed, first, track, &mut feat_buf, &mut pts_dummy,
            );

            total += 1;
            turns_sum += turns as u64;
            let c_off = 8 + cand_idx * 6;
            let o_off = 512 + opp_idx * opp_stride;
            let oc_off = o_off + 6 + cand_idx * 4;
            OUT_U32[c_off] += 1; OUT_U32[o_off] += 1; OUT_U32[oc_off] += 1;

            match code {
                1 => {
                    wins += 1; OUT_U32[c_off + 1] += 1; OUT_U32[o_off + 1] += 1; OUT_U32[oc_off + 1] += 1;
                    if has_feat {
                        OUT_U32[c_off + 4] += 1; OUT_U32[o_off + 4] += 1;
                        let cf = cand_idx * 44; let of = 2048 + opp_idx * 44;
                        for k in 0..FEATURES { OUT_F64[cf + k] += feat_buf[k] as f64; OUT_F64[of + k] += feat_buf[k] as f64; }
                    }
                }
                2 => { draws += 1; OUT_U32[c_off + 2] += 1; OUT_U32[o_off + 2] += 1; OUT_U32[oc_off + 2] += 1; }
                _ => {
                    losses += 1; OUT_U32[c_off + 3] += 1; OUT_U32[o_off + 3] += 1; OUT_U32[oc_off + 3] += 1;
                    if has_feat {
                        OUT_U32[c_off + 5] += 1; OUT_U32[o_off + 5] += 1;
                        let cf = cand_idx * 44 + 22; let of = 2048 + opp_idx * 44 + 22;
                        for k in 0..FEATURES { OUT_F64[cf + k] += feat_buf[k] as f64; OUT_F64[of + k] += feat_buf[k] as f64; }
                    }
                }
            }
        }
        OUT_U32[0] = total; OUT_U32[1] = wins; OUT_U32[2] = draws; OUT_U32[3] = losses;
        OUT_U32[4] = (turns_sum & 0xFFFF_FFFF) as u32; OUT_U32[5] = (turns_sum >> 32) as u32;
    }
    total
}

#[no_mangle]
pub extern "C" fn run_test_chunk(enemy_slot: u32, start_idx: u32, count: u32, total_per_opp: u32, seed_base: u32) -> u32 {
    let e_slot = (enemy_slot as usize).clamp(1, MAX_ENEMIES);
    let d0 = read_deck(0);
    let d1 = read_deck(e_slot);
    let mut w_enemy = [0i32; FEATURES];
    let mut w_player = [0i32; FEATURES];
    unsafe {
        w_enemy.copy_from_slice(&WEIGHTS_BUF[0..FEATURES]);
        w_player.copy_from_slice(&WEIGHTS_BUF[MAX_ENEMIES * FEATURES..(MAX_ENEMIES + 1) * FEATURES]);
    }
    let half = (total_per_opp as usize) / 2;
    let start = start_idx as usize;
    let end = (start + count as usize).min(total_per_opp as usize);
    let n = end.saturating_sub(start).min(65536);

    let (mut wins, mut draws, mut losses) = (0u32, 0u32, 0u32);
    let (mut f_wins, mut f_draws, mut f_losses) = (0u32, 0u32, 0u32);
    let (mut s_wins, mut s_draws, mut s_losses) = (0u32, 0u32, 0u32);
    let mut turns_sum = 0u32;
    let mut dummy = [0.0f32; FEATURES];
    let mut pts_dummy = [0u8; 2];

    unsafe {
        for k in 0..n {
            let idx = start + k;
            let first = if idx < half { 0 } else { 1 };
            let seed = seed_base ^ ((e_slot as u32).wrapping_mul(1_000_003)) ^ (idx as u32).wrapping_mul(2654435761);
            let (code, turns, _) = simulate_i32_impl::<false>(&d0, &d1, &w_player, &w_enemy, seed, first, false, &mut dummy, &mut pts_dummy);
            OUT_U8[k] = code;
            OUT_U8[n + k] = turns;
            turns_sum += turns as u32;
            match code {
                1 => { wins += 1; if first == 0 { f_wins += 1; } else { s_wins += 1; } }
                2 => { draws += 1; if first == 0 { f_draws += 1; } else { s_draws += 1; } }
                _ => { losses += 1; if first == 0 { f_losses += 1; } else { s_losses += 1; } }
            }
        }
        OUT_U32[0] = n as u32; OUT_U32[1] = wins; OUT_U32[2] = draws; OUT_U32[3] = losses;
        OUT_U32[4] = f_wins; OUT_U32[5] = f_draws; OUT_U32[6] = f_losses;
        OUT_U32[7] = s_wins; OUT_U32[8] = s_draws; OUT_U32[9] = s_losses; OUT_U32[10] = turns_sum;
    }
    n as u32
}

#[no_mangle]
pub extern "C" fn run_replay_game(enemy_slot: u32, game_idx: u32, total_per_opp: u32, seed_base: u32) -> u32 {
    let e_slot = (enemy_slot as usize).clamp(1, MAX_ENEMIES);
    let d0 = read_deck(0);
    let d1 = read_deck(e_slot);
    let mut w_enemy = [0i32; FEATURES];
    let mut w_player = [0i32; FEATURES];
    unsafe {
        w_enemy.copy_from_slice(&WEIGHTS_BUF[0..FEATURES]);
        w_player.copy_from_slice(&WEIGHTS_BUF[MAX_ENEMIES * FEATURES..(MAX_ENEMIES + 1) * FEATURES]);
    }
    let half = (total_per_opp as usize) / 2;
    let idx = game_idx as usize;
    let first = if idx < half { 0 } else { 1 };
    let seed = seed_base ^ ((e_slot as u32).wrapping_mul(1_000_003)) ^ (idx as u32).wrapping_mul(2654435761);
    let mut dummy = [0.0f32; FEATURES];
    let mut pts = [0u8; 2];
    let (code, turns, _) = simulate_i32_impl::<true>(&d0, &d1, &w_player, &w_enemy, seed, first, false, &mut dummy, &mut pts);
    unsafe {
        OUT_U32[0] = code as u32; OUT_U32[1] = turns as u32; OUT_U32[2] = first as u32;
        OUT_U32[3] = pts[0] as u32; OUT_U32[4] = pts[1] as u32;
        REPLAY_LEN
    }
}

#[no_mangle]
pub extern "C" fn run_optimize_batch(n_cands: u32, n_enemies: u32, games_per_opp: u32, seed_base: u32) -> u32 {
    let nc = (n_cands as usize).clamp(1, MAX_OPT_CARDS);
    let n_opps = (n_enemies as usize).clamp(1, MAX_ENEMIES);
    let gpo = (games_per_opp as usize).max(2);
    let half = (gpo / 2).max(1);

    let mut d0 = read_deck(0);
    let mut enemies = [[CompactCard::default(); 20]; MAX_ENEMIES];
    let mut w_enemies = [[0i32; FEATURES]; MAX_ENEMIES];
    let mut w_player = [0i32; FEATURES];
    unsafe {
        for o in 0..n_opps {
            enemies[o] = read_deck(o + 1);
            let off = o * FEATURES;
            w_enemies[o].copy_from_slice(&WEIGHTS_BUF[off..off + FEATURES]);
        }
        w_player.copy_from_slice(&WEIGHTS_BUF[MAX_ENEMIES * FEATURES..(MAX_ENEMIES + 1) * FEATURES]);
    }
    let mut dummy = [0.0f32; FEATURES];
    let mut pts_dummy = [0u8; 2];

    unsafe {
        for ci in 0..nc {
            d0[19] = decode_card_from_slice(&CAND_CARDS_BUF, ci * CARD_STRIDE, CAND_BONUS_BUF[ci], 19);
            let (mut tot, mut wins, mut draws, mut losses) = (0u32, 0u32, 0u32, 0u32);
            for o in 0..n_opps {
                let opp_mix = seed_base ^ ((o as u32 + 1).wrapping_mul(1_000_003));
                for idx in 0..gpo {
                    let first = if idx < half { 0 } else { 1 };
                    let seed_slot = (idx % half) as u32;
                    let seed = opp_mix ^ seed_slot.wrapping_mul(2654435761);
                    let (code, _, _) = simulate_i32_impl::<false>(&d0, &enemies[o], &w_player, &w_enemies[o], seed, first, false, &mut dummy, &mut pts_dummy);
                    tot += 1;
                    match code { 1 => wins += 1, 2 => draws += 1, _ => losses += 1 }
                }
            }
            let out_o = ci * 4;
            OUT_U32[out_o] = tot; OUT_U32[out_o + 1] = wins; OUT_U32[out_o + 2] = draws; OUT_U32[out_o + 3] = losses;
        }
    }
    nc as u32
}
