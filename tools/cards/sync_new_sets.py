#!/usr/bin/env python3
"""Sync incremental newly released TCGP sets (e.g., C2 & P-C 014+) into:
  - public/data/cards.json
  - public/data/catalog.json
  - data/card-sources/supplement-db.json (canonical English mechanics input for compile_card_mechanics.mjs)

Reuses ZhConverter, parse_card_page, and extract_templates from tools/cards/build.py so Traditional Chinese
formatting, OpenCC conversion, and 52Poké citations match the existing 4,577-card catalog identically.
"""
from __future__ import annotations

import datetime as dt
import html as html_lib
import json
import pathlib
import re
import subprocess
import sys
import urllib.parse

THIS_DIR = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(THIS_DIR))
import build  # noqa: E402

ROOT = THIS_DIR.parents[1]
PUBLIC_DATA = ROOT / "public" / "data"
SUPP_DB_PATH = ROOT / "data" / "card-sources" / "supplement-db.json"

FLIB_CARDS_URL = "https://raw.githubusercontent.com/flibustier/pokemon-tcg-pocket-database/main/dist/cards.json"
WIKI_API = "https://wiki.52poke.com/api.php"
LIMITLESS_BASE = "https://pocket.limitlesstcg.com/cards"

TYPE_NAME_MAP = {
    "grass": "grass",
    "fire": "fire",
    "water": "water",
    "lightning": "lightning",
    "psychic": "psychic",
    "fighting": "fighting",
    "darkness": "darkness",
    "metal": "metal",
    "dragon": "dragon",
    "colorless": "colorless",
    "fairy": "fairy",
    "g": "grass",
    "r": "fire",
    "w": "water",
    "l": "lightning",
    "p": "psychic",
    "f": "fighting",
    "d": "darkness",
    "m": "metal",
    "n": "dragon",
    "c": "colorless",
}
TYPE_ZH_LABEL = {
    "grass": "草",
    "fire": "火",
    "water": "水",
    "lightning": "雷",
    "psychic": "超",
    "fighting": "鬥",
    "darkness": "惡",
    "metal": "鋼",
    "dragon": "龍",
    "colorless": "無色",
}

PROMO_C_ZH_MANUAL = {
    "P-C-015": {
        "name": "喇叭芽",
        "abilities": [],
        "attacks": [{"name": "絆倒", "cost": ["grass"], "damage": "10+", "effect": "擲1次硬幣，若為正面，則增加20點傷害。"}],
    },
    "P-C-016": {
        "name": "口呆花",
        "abilities": [],
        "attacks": [{"name": "吸乾", "cost": ["grass", "colorless"], "damage": "30", "effect": "將這隻寶可夢恢復10點HP。"}],
    },
    "P-C-017": {
        "name": "超級大食花ex",
        "abilities": [],
        "attacks": [{"name": "劇毒酸液", "cost": ["grass", "grass"], "damage": "80", "effect": "將對手的戰鬥寶可夢中毒。因這個特殊狀態而受到的傷害改為30點。"}],
    },
    "P-C-018": {
        "name": "赫拉克羅斯",
        "abilities": [],
        "attacks": [{"name": "超級角擊", "cost": ["grass", "colorless", "colorless"], "damage": "130", "effect": "擲1次硬幣，若為反面，則這個招式失敗。"}],
    },
    "P-C-019": {
        "name": "火神蛾",
        "abilities": [],
        "attacks": [{"name": "烈焰射擊", "cost": ["fire", "fire", "colorless", "colorless"], "damage": "180", "effect": "將這隻寶可夢身上的能量全部丟棄。"}],
    },
    "P-C-021": {
        "name": "爆炸頭水牛",
        "abilities": [],
        "attacks": [{"name": "躍起突進", "cost": ["colorless", "colorless"], "damage": "40+", "effect": "擲1次硬幣，若為正面，則增加40點傷害。"}],
    },
    "P-C-022": {
        "name": "愛吃豚",
        "abilities": [],
        "attacks": [{"name": "循跡", "cost": ["colorless"], "damage": "", "effect": "擲1次硬幣，若為正面，則從自己的棄牌區隨機將1張卡加入手牌。"}],
    },
    "P-C-023": {
        "name": "阿戴克",
        "effect": "在這個回合，自己的「爆炸頭水牛」「火神蛾」使用招式所需的[無]能量減少2個。",
    },
    "P-C-025": {
        "name": "咩利羊",
        "abilities": [],
        "attacks": [{"name": "後踢", "cost": ["lightning"], "damage": "10", "effect": ""}],
    },
    "P-C-026": {
        "name": "茸茸羊",
        "abilities": [],
        "attacks": [{"name": "電擊拳", "cost": ["lightning", "colorless"], "damage": "40", "effect": ""}],
    },
    "P-C-027": {
        "name": "電龍",
        "abilities": [],
        "attacks": [{"name": "電擊彈", "cost": ["lightning", "lightning", "colorless"], "damage": "90", "effect": "對手的1隻備戰寶可夢會被隨機選擇1次，該寶可夢也受到20點傷害。"}],
    },
}


def cget(url: str) -> str:
    return subprocess.check_output(
        ["curl", "-fsSL", "--compressed", "--retry", "3", "--max-time", "30", "-A", "PocketDeckLab/1.0", url]
    ).decode("utf8")


def cpost(url: str, data: dict[str, str]) -> str:
    body = urllib.parse.urlencode(data)
    return subprocess.check_output(
        ["curl", "-fsSL", "--compressed", "--retry", "3", "--max-time", "30", "-A", "PocketDeckLab/1.0", "--data-binary", body, url]
    ).decode("utf8")


def strip_tags(s: str) -> str:
    s = re.sub(r'<span class="ptcg-symbol">([^<]+)</span>', r"[\1]", s)
    s = re.sub(r"<br\s*/?>", " ", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html_lib.unescape(s).replace("\u00a0", " ")
    return re.sub(r"\s+", " ", s).strip()


def parse_limitless_set(set_code: str) -> dict[str, dict]:
    raw_html = cget(f"{LIMITLESS_BASE}/{set_code}?display=text")
    blocks = raw_html.split('<div class="card-text">')[1:]
    out: dict[str, dict] = {}
    for b in blocks:
        end = b.find('<div class="card-prints">')
        chunk = b[:end] if end > 0 else b[:4500]
        m_id = re.search(r'href="/cards/([^/"]+)/(\d+)"', chunk)
        if not m_id:
            continue
        num = int(m_id.group(2))
        cid = build.canon_id(set_code, num)
        m_name = re.search(r'<span class="card-text-name"><a[^>]*>([\s\S]*?)</a></span>', chunk)
        name_en = strip_tags(m_name.group(1)) if m_name else ""
        title_line = strip_tags((re.search(r'<p class="card-text-title">([\s\S]*?)</p>', chunk) or [None, ""])[1])
        type_line = strip_tags((re.search(r'<p class="card-text-type">([\s\S]*?)</p>', chunk) or [None, ""])[1])
        wr_line = strip_tags((re.search(r'<p class="card-text-wrr">([\s\S]*?)</p>', chunk) or [None, ""])[1])

        abilities = []
        for ab_m in re.finditer(r'<div class="card-text-ability">([\s\S]*?)</div>', chunk):
            ab_html = ab_m.group(1)
            ab_name = strip_tags(re.sub(r"Ability:\s*", "", (re.search(r'<p class="card-text-ability-info">([\s\S]*?)</p>', ab_html) or [None, ""])[1], flags=re.I))
            ab_eff = strip_tags((re.search(r'<p class="card-text-ability-effect">([\s\S]*?)</p>', ab_html) or [None, ""])[1])
            abilities.append({"title": ab_name, "effect": ab_eff})

        attacks = []
        for atk_m in re.finditer(r'<div class="card-text-attack">([\s\S]*?)</div>', chunk):
            ah = atk_m.group(1)
            info = strip_tags((re.search(r'<p class="card-text-attack-info">([\s\S]*?)</p>', ah) or [None, ""])[1])
            eff = strip_tags((re.search(r'<p class="card-text-attack-effect">([\s\S]*?)</p>', ah) or [None, ""])[1])
            am = re.match(r"^((?:\[[A-Z0]+\])+)\s+(.+?)(?:\s+(\d+[+x×-]?))?$", info)
            cost_raw = am.group(1).replace("[", "").replace("]", "") if am else ""
            cost = [] if cost_raw in ("0", "") else [c for c in cost_raw]
            atk_title = am.group(2).strip() if am else info
            dmg_raw = am.group(3) if (am and am.group(3)) else ""
            fixed_dmg = int(re.sub(r"[^0-9]", "", dmg_raw)) if re.search(r"\d", dmg_raw) else None
            attacks.append({
                "title": atk_title,
                "energy_required": cost,
                "fixed_damage": fixed_dmg,
                "damage_str": dmg_raw,
                "effect": eff,
            })

        is_trainer = type_line.startswith("Trainer")
        hp = None
        en_types: list[str] = []
        stage = None
        evolves_from = None
        weakness = None
        retreat = None
        subtype = None
        trainer_eff = ""

        if is_trainer:
            if "Supporter" in type_line:
                subtype = "supporter"
            elif "Tool" in type_line:
                subtype = "tool"
            elif "Stadium" in type_line:
                subtype = "stadium"
            else:
                subtype = "item"
            for sec in chunk.split('<div class="card-text-section">')[1:]:
                if any(k in sec for k in ("card-text-title", "card-text-artist", "card-text-flavor")):
                    continue
                inner = sec[:sec.find("</div>")] if "</div>" in sec else sec
                t = strip_tags(inner)
                if t and not re.match(r"^(You may play|Attach a Pok[eé]mon Tool|This card stays in play)", t, re.I):
                    trainer_eff += (" " if trainer_eff else "") + t
        else:
            m_hp = re.search(r"(\d+)\s*HP\b", title_line)
            if m_hp:
                hp = int(m_hp.group(1))
            # Check primary/dual types from title_line (`Oddish - Grass - 60 HP`)
            m_ty = re.search(r"-\s*([A-Za-z/ ]+?)\s*-\s*\d+\s*HP", title_line)
            if m_ty:
                for p in re.split(r"[/,\s]+", m_ty.group(1).strip()):
                    k = TYPE_NAME_MAP.get(p.lower())
                    if k and k not in en_types:
                        en_types.append(k)
            if "Stage 2" in type_line:
                stage = "stage2"
            elif "Stage 1" in type_line:
                stage = "stage1"
            else:
                stage = "basic"
            m_evo = re.search(r"Evolves from\s+(.+)$", type_line)
            if m_evo:
                evolves_from = m_evo.group(1).strip().replace("’", "'")
            m_wk = re.search(r"Weakness:\s*([A-Za-z]+|none)", wr_line, flags=re.I)
            if m_wk and m_wk.group(1).lower() != "none":
                weakness = TYPE_NAME_MAP.get(m_wk.group(1).lower())
            m_ret = re.search(r"Retreat:\s*(\d+)", wr_line, flags=re.I)
            if m_ret:
                retreat = int(m_ret.group(1))

        out[cid] = {
            "id": cid,
            "nameEn": name_en,
            "limitName": name_en.replace("’", "'"),
            "type": "trainer" if is_trainer else "pokemon",
            "subtype": subtype,
            "stage": stage,
            "evolvesFrom": evolves_from,
            "types": en_types,
            "hp": hp,
            "weakness": weakness,
            "retreat": retreat,
            "abilities": abilities,
            "attacks": attacks,
            "effect": trainer_eff,
        }
    return out


def fetch_52poke_set_and_pages(set_page_title: str, set_code: str, conv: build.ZhConverter) -> tuple[dict[str, dict], dict[str, list[str]]]:
    data = json.loads(cpost(WIKI_API, {
        "action": "query",
        "prop": "revisions",
        "rvprop": "ids|content",
        "format": "json",
        "redirects": "1",
        "converttitles": "1",
        "titles": set_page_title,
    }))
    page = next(iter(data["query"]["pages"].values()))
    txt = page["revisions"][0]["*"]

    links_by_id: dict[str, str] = {}
    dual_types: dict[str, list[str]] = {}
    ordered_titles: list[str] = []

    for tname, named, pos in build.extract_templates(txt):
        if tname != "卡牌列表/entryp" or len(pos) < 3:
            continue
        m_no = re.match(r"^(\d+)", pos[0])
        if not m_no:
            continue
        cid = build.canon_id(set_code, int(m_no.group(1)))
        raw = pos[1]
        cm = re.search(r"\{\{C\|([^|}]+)\|([^}]+)\}\}", raw)
        tm = re.search(r"\{\{TCGP\|([^|}]+)", raw)
        target = f"{cm.group(1).strip()}（{build.norm_set(cm.group(2).strip())}）" if cm else (f"{tm.group(1).strip()}（TCGP）" if tm else None)
        if target:
            links_by_id[cid] = target
            if target not in ordered_titles:
                ordered_titles.append(target)
        t1 = build.TYPE_ZH_TO_EN.get(pos[2].strip())
        t2 = build.TYPE_ZH_TO_EN.get(pos[3].strip()) if len(pos) >= 4 else None
        if t1 and t2 and t1 != t2:
            dual_types[cid] = [t1, t2]

    by_id: dict[str, dict] = {}
    by_title: dict[str, dict] = {}
    for i in range(0, len(ordered_titles), 40):
        batch = ordered_titles[i:i + 40]
        res = json.loads(cpost(WIKI_API, {
            "action": "query",
            "prop": "revisions",
            "rvprop": "ids|content",
            "format": "json",
            "redirects": "1",
            "converttitles": "1",
            "titles": "|".join(batch),
        }))
        for pg in res["query"]["pages"].values():
            if "missing" in pg:
                continue
            parsed = build.parse_card_page(pg["title"], pg["revisions"][0]["revid"], pg["revisions"][0]["*"], conv)
            by_title[pg["title"]] = parsed
            by_title[conv.to_tw(pg["title"])] = parsed
            for eid in parsed["expIds"]:
                by_id[eid] = parsed

    resolved: dict[str, dict] = {}
    for cid, hint in links_by_id.items():
        resolved[cid] = by_id.get(cid) or by_title.get(hint) or by_title.get(conv.to_tw(hint))
    return resolved, dual_types


def to_db_entry(lim: dict) -> dict:
    cid = lim["id"]
    if lim["type"] == "pokemon":
        ab = lim["abilities"][0] if lim["abilities"] else None
        return {
            "Pokemon": {
                "id": cid,
                "name": lim["nameEn"],
                "hp": lim["hp"],
                "types": lim["types"],
                "stage": lim["stage"],
                "evolvesFrom": lim["evolvesFrom"],
                "weakness": lim["weakness"],
                "retreat": lim["retreat"],
                "ability": ab,
                "attacks": [
                    {
                        "title": a["title"],
                        "energy_required": a["energy_required"],
                        "fixed_damage": a["fixed_damage"],
                        "effect": a["effect"],
                    }
                    for a in lim["attacks"]
                ],
            }
        }
    return {
        "Trainer": {
            "id": cid,
            "name": lim["nameEn"],
            "subtype": lim["subtype"],
            "effect": lim["effect"],
        }
    }


def main() -> int:
    conv = build.ZhConverter(build.DICT_DIR)

    # Preserve existing verified 4,577 cards intact (replace only C2 or P-C >= 14 on re-run)
    existing_cards = json.loads((PUBLIC_DATA / "cards.json").read_text("utf8"))
    base_cards = [
        c for c in existing_cards
        if not (c["set"] == "C2" or (c["set"] == "P-C" and int(c["number"]) >= 14))
    ]
    existing_PC_by_en: dict[str, dict] = {}
    for c in existing_cards:
        existing_PC_by_en.setdefault(build.norm_en(c.get("nameEn", "")), c)

    flib = json.loads(cget(FLIB_CARDS_URL))
    flib_raw_dir = ROOT / "data" / "card-sources" / "raw"
    flib_raw_dir.mkdir(parents=True, exist_ok=True)
    (flib_raw_dir / "flibustier-cards.json").write_text(json.dumps(flib, ensure_ascii=False), "utf8")

    lim_c2 = parse_limitless_set("C2")
    lim_pc = parse_limitless_set("P-C")
    wiki_c2, dual_c2 = fetch_52poke_set_and_pages("銀海傳說（TCGP）", "C2", conv)

    wiki_by_id: dict[str, dict] = {}
    wiki_by_en: dict[str, dict] = {}
    for cid, wk in wiki_c2.items():
        if not wk:
            continue
        wiki_by_id[cid] = wk
        for eid in wk.get("expIds", []):
            wiki_by_id.setdefault(eid, wk)
        if wk.get("nameEn"):
            wiki_by_en.setdefault(build.norm_en(wk["nameEn"]), wk)

    new_cards = []
    supp_db = []

    for row in flib:
        set_code = build.norm_set(row["set"])
        raw_num = int(row["number"])
        if not (set_code == "C2" or (set_code == "P-C" and raw_num >= 14)):
            continue
        cid = build.canon_id(set_code, raw_num)
        lim = (lim_c2 if set_code == "C2" else lim_pc).get(cid)
        if not lim:
            raise RuntimeError(f"Missing Limitless entry for {cid} ({row.get('name')})")

        supp_db.append(to_db_entry(lim))
        wk = wiki_by_id.get(cid) or wiki_by_en.get(build.norm_en(lim["nameEn"]))

        # Reuse C2 wiki if P-C matches (e.g., P-C-014 Venomoth, P-C-020 Fennekin, P-C-024 Togepi)
        is_pokemon = lim["type"] == "pokemon"
        if cid in dual_c2:
            types = dual_c2[cid]
        else:
            types = lim["types"] if is_pokemon else []

        packs_zh = [build.PACK_ZH.get(p, p) for p in (row.get("packs") or [])]
        rarity_code = row.get("rarity", "")
        rarity_sym = build.RARITY_SYMBOL.get(rarity_code, rarity_code)
        set_zh = build.SET_META[set_code][0]

        manual = PROMO_C_ZH_MANUAL.get(cid)
        if manual:
            name_zh = manual["name"]
            abilities_zh = manual.get("abilities", [])
            attacks_zh = manual.get("attacks", [])
            effect_zh = manual.get("effect", "")
            src = {
                "site": "LimitlessTCG Pocket / PTCG Pocket Official",
                "url": f"https://pocket.limitlesstcg.com/cards/{set_code}/{raw_num}",
                "license": "Reference Metadata",
                "roster": "pokemon-tcg-pocket-database (MIT)",
            }
        elif wk:
            name_zh = wk["nameZh"] or build.FALLBACK_NAMES_ZH.get(lim["nameEn"], lim["nameEn"])
            abilities_zh = wk["abilities"] if is_pokemon else []
            attacks_zh = wk["attacks"] if is_pokemon else []
            effect_zh = wk["effect"] if not is_pokemon else ""
            src = {
                "site": "52Poké",
                "title": wk["title"],
                "revision": wk["rev"],
                "url": "https://wiki.52poke.com/zh-hant/" + urllib.parse.quote(wk["title"]),
                "license": "CC BY-NC-SA 3.0",
                "roster": "pokemon-tcg-pocket-database (MIT)",
            }
        else:
            raise RuntimeError(f"No Traditional Chinese wiki or manual mapping for {cid} ({lim['nameEn']})")

        # Apply opencc override fix for 多龍巴魯托 & ensure exact cost array count
        if lim["nameEn"] == "Dragapult":
            name_zh = "多龍巴魯托"

        new_cards.append({
            "id": cid,
            "set": set_code,
            "setName": set_zh,
            "number": raw_num,
            "pack": packs_zh[0] if packs_zh else set_zh,
            "packs": packs_zh,
            "name": name_zh,
            "nameEn": lim["nameEn"],
            "limitName": lim["limitName"],
            "type": lim["type"],
            "subtype": lim["subtype"],
            "stage": lim["stage"] if is_pokemon else None,
            "types": types,
            "hp": lim["hp"],
            "rarity": rarity_sym,
            "rarityCode": rarity_code,
            "weakness": lim["weakness"],
            "retreat": lim["retreat"],
            "evolvesFrom": lim["evolvesFrom"],
            "abilities": abilities_zh,
            "attacks": attacks_zh,
            "effect": effect_zh,
            "legal": True,
            "playable": True,
            "source": src,
        })

    expected_ids = {build.canon_id("C2", n) for n in range(1, 133)}
    expected_ids.update(build.canon_id("P-C", n) for n in range(14, 28))
    if len(new_cards) != len(expected_ids) or {c["id"] for c in new_cards} != expected_ids:
        raise RuntimeError("Unexpected C2 or Promo-C roster. Existing catalog preserved.")

    all_cards = base_cards + new_cards
    set_order = {code: idx for idx, code in enumerate(build.SET_META.keys())}
    all_cards.sort(key=lambda c: (set_order.get(c["set"], 999), c["number"], c["id"]))

    sets_out = []
    counts = {code: 0 for code in build.SET_META}
    wiki_matched = {code: 0 for code in build.SET_META}
    for c in all_cards:
        sc = c["set"]
        if sc in counts:
            counts[sc] += 1
            if c.get("source", {}).get("site") == "52Poké":
                wiki_matched[sc] += 1
    for code, meta in build.SET_META.items():
        sets_out.append({
            "id": code,
            "name": meta[0],
            "nameEn": meta[1],
            "expected": meta[2],
            "count": counts[code],
            "wikiMatched": wiki_matched[code],
            "missing": [],
        })

    now_iso = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    catalog_obj = {
        "schemaVersion": 1,
        "count": len(all_cards),
        "expectedTotal": sum(m[2] for m in build.SET_META.values()),
        "asOf": now_iso,
        "source": "52Poké 神奇寶貝百科 (CC BY-NC-SA 3.0) + pokemon-tcg-pocket-database (MIT)",
        "sets": sets_out,
    }

    (PUBLIC_DATA / "cards.json").write_text(json.dumps(all_cards, ensure_ascii=False, separators=(",", ":")) + "\n", "utf8")
    (PUBLIC_DATA / "catalog.json").write_text(json.dumps(catalog_obj, ensure_ascii=False, indent=2) + "\n", "utf8")
    SUPP_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    SUPP_DB_PATH.write_text(json.dumps(supp_db, ensure_ascii=False, indent=2) + "\n", "utf8")
    print(f"Synced {len(new_cards)} new cards -> total {len(all_cards)} cards across {len(sets_out)} sets.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
