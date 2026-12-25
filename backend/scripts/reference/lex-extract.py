#!/usr/bin/env python3
"""
"Qoidalar va belgilar" bo'limi ma'lumotlari — FAQAT lex.uz dagi amaldagi tahrirdan.

Hech qanday matn qo'lda yozilmaydi va tarjima qilinmaydi: har bir til lex.uz dagi o'z nusxasidan
olinadi (o'zbek kirill — rasmiy, o'zbek lotin — lex.uz lotin nusxasi, rus — lex.uz "На русском").
Til nusxasida biror band topilmasa, o'sha band uchun til bo'sh qoladi (sahifa "bu til hali yo'q" deydi).

Ishga tushirish (backend/ ichida):
  python3 scripts/reference/lex-extract.py            # keshdagi HTML'dan (content-source/lex/)
  python3 scripts/reference/lex-extract.py --fetch    # lex.uz dan qayta yuklab
Natija: src/reference/data/{rules,signs,fines}.json, public/lex-signs/*.jpg,
hisobot: ../content-source/lex/report.md (manba bilan sonlar solishtiriladi).
Faqat standart kutubxona.
"""
import html as htmlmod
import json
import os
import re
import sys
import urllib.request
from collections import Counter
from datetime import date
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # backend/
CACHE = os.path.join(os.path.dirname(ROOT), "content-source", "lex")
OUT = os.path.join(ROOT, "src", "reference", "data")
IMG_OUT = os.path.join(ROOT, "public", "lex-signs")
LEX = "https://lex.uz"
UA = {"User-Agent": "Mozilla/5.0"}

# lex.uz hujjatlari: (kesh fayli, lex.uz yo'li)
DOCS = {
    "rules_cyrl": ("uz_docs_5953883.html", "/uz/docs/5953883"),
    "rules_latn": ("uz_docs_-5953883.html", "/uz/docs/-5953883"),
    "rules_ru": ("ru.html", "/uz/docs/5953887"),
    "code_cyrl": ("d97664.html", "/uz/docs/97664"),
    "code_latn": ("d-97664.html", "/uz/docs/-97664"),
    "code_ru": ("d97661.html", "/uz/docs/97661"),
}
SUP = str.maketrans("0123456789-", "⁰¹²³⁴⁵⁶⁷⁸⁹⁻")
SUPD = "⁰¹²³⁴⁵⁶⁷⁸⁹"
SKIP = {"INDEXES_ON_REF", "CHANGES_ORIGINS", "COMMENT", "FOOTNOTE"}


def fetch(path: str, dest: str) -> None:
    req = urllib.request.Request(LEX + path, headers=UA)
    with urllib.request.urlopen(req, timeout=180) as r, open(dest, "wb") as f:
        f.write(r.read())


class Parser(HTMLParser):
    """lex.uz hujjat elementlari: <div class="CLS lx_elem"> … <div name=ID id=ID>matn</div>."""

    def __init__(self) -> None:
        super().__init__()
        self.out: list[dict] = []
        self.stack: list[tuple[str, str | None]] = []
        self.cur: dict | None = None
        self.sup = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "div":
            cls = a.get("class", "") or ""
            if cls.endswith(" lx_elem") or cls.endswith(" lx_no_select"):
                self.stack.append(("E", cls.split()[0]))
                return
            if a.get("id") and a.get("name") == a.get("id") and self.stack and self.stack[-1][0] == "E":
                self.cur = {"cls": self.stack[-1][1], "id": a["id"], "text": "", "imgs": []}
                self.stack.append(("C", None))
                return
            self.stack.append(("D", None))
            return
        if self.cur is not None:
            if tag == "img" and "/files/" in (a.get("src") or ""):
                self.cur["imgs"].append(a["src"])
            if tag == "sup":
                self.sup += 1
            if tag in ("br", "p", "tr"):
                self.cur["text"] += "\n"
            if tag == "td":
                self.cur["text"] += " | "

    def handle_endtag(self, tag):
        if tag == "sup" and self.sup:
            self.sup -= 1
        if tag == "div" and self.stack:
            kind, _ = self.stack.pop()
            if kind == "C" and self.cur is not None:
                t = re.sub(r"[ \t\xa0]+", " ", self.cur["text"])
                self.cur["text"] = re.sub(r"\n\s*\n+", "\n", t).strip()
                self.out.append(self.cur)
                self.cur = None

    def handle_data(self, d):
        if self.cur is not None:
            self.cur["text"] += d.translate(SUP) if self.sup else d


def load(key: str) -> tuple[list[dict], str]:
    name, _ = DOCS[key]
    raw = open(os.path.join(CACHE, name), encoding="utf-8").read()
    p = Parser()
    p.feed(raw)
    return p.out, raw


RU_MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"]


def edition_date(elems: list[dict]) -> str | None:
    """Oxirgi o'zgartirish sanasi — lex.uz o'zgartirish izohlaridagi (CHANGES_ORIGINS) eng kech sana."""
    ds = []
    for e in elems:
        if e["cls"] == "CHANGES_ORIGINS":
            for d, m, y in re.findall(r"(\d{2})\.(\d{2})\.(\d{4})", e["text"]):
                ds.append(f"{y}-{m}-{d}")
    # Ruscha nusxadagi izohlar boshqacha yoziladi: "… от 4 февраля 2026 года № ЗРУ-1116. См. официальный текст …"
    for e in elems:
        if e["cls"] in ("CHANGES_ORIGINS", "COMMENT"):
            for d, mon, y in re.findall(r"от (\d{1,2}) ([а-я]+) (\d{4}) года № ЗРУ", e["text"]):
                if mon in RU_MONTHS:
                    ds.append(f"{y}-{RU_MONTHS.index(mon) + 1:02d}-{int(d):02d}")
    return max(ds) if ds else None


def content(elems):
    return [e for e in elems if e["cls"] not in SKIP and (e["text"] or e["imgs"])]


def sup_key(s: str) -> str:
    """'17¹' → '17.1' (tartiblash va moslash uchun)."""
    m = re.match(r"^(\d+)([" + SUPD + r"]*)$", s)
    if not m:
        return s
    tail = "".join(str(SUPD.index(c)) for c in m.group(2))
    return m.group(1) + ("." + tail if tail else "")


# ─────────────────────────── Yo'l harakati qoidalari ───────────────────────────
CH_RE = {
    "cyrl": re.compile(r"^(\d+[" + SUPD + r"]*)-боб\.\s*(.+)$", re.S),
    "latn": re.compile(r"^(\d+[" + SUPD + r"]*)-bob\.\s*(.+)$", re.S),
    "ru": re.compile(r"^Глава\s+(\d+[" + SUPD + r"]*)\.\s*(.+)$", re.S),
}
ITEM_RE = re.compile(r"^(\d+[" + SUPD + r"]*)\.\s*(?=\D)(.+)$", re.S)


def rules_lang(elems, lang):
    els = content(elems)
    heads = [i for i, e in enumerate(els) if e["cls"] == "TEXT_HEADER_DEFAULT"]
    chapters = []
    stop = None
    for i in heads:
        m = CH_RE[lang].match(els[i]["text"])
        if m:
            chapters.append((i, m.group(1), m.group(2).strip()))
        elif chapters and stop is None:
            stop = i
    # Oxirgi bob 1-ilova (Yo'l belgilari) banneri oldida tugaydi.
    banners = [i for i, e in enumerate(els) if e["cls"] == "APPL_BANNER_LANDSCAPE_TITLE" and i > chapters[-1][0]]
    end = banners[0] if banners else (stop or len(els))
    result = {}
    for k, (i, num, title) in enumerate(chapters):
        j = chapters[k + 1][0] if k + 1 < len(chapters) else end
        items, intro, last = [], [], 0.0
        for e in els[i + 1 : j]:
            if e["cls"] not in ("ACT_TEXT", "TEXT_CENTER", "BY_DEFAULT", "TABLE_STD2") or not e["text"]:
                continue
            m = ITEM_RE.match(e["text"])
            n = float(sup_key(m.group(1))) if m else None
            if m and n is not None and n > last:
                items.append({"num": m.group(1), "text": m.group(2).strip()})
                last = n
            elif items:
                items[-1]["text"] += "\n" + e["text"]
            else:
                intro.append(e["text"])
        result[num] = {"title": title, "intro": "\n".join(intro), "items": items}
    return result


def build_rules(report):
    langs = {}
    eds = {}
    for lang in ("cyrl", "latn", "ru"):
        elems, _ = load("rules_" + lang)
        langs[lang] = rules_lang(elems, lang)
        eds[lang] = edition_date(elems)
    base = langs["cyrl"]
    chapters = []
    diffs = []
    for num, ch in base.items():
        out = {"num": num, "title": {}, "intro": {}, "items": []}
        for lang in ("cyrl", "latn", "ru"):
            c = langs[lang].get(num)
            if c:
                out["title"][lang] = c["title"]
                if c["intro"]:
                    out["intro"][lang] = c["intro"]
        by = {lang: {it["num"]: it["text"] for it in (langs[lang].get(num) or {"items": []})["items"]} for lang in ("latn", "ru")}
        for it in ch["items"]:
            text = {"cyrl": it["text"]}
            for lang in ("latn", "ru"):
                if it["num"] in by[lang]:
                    text[lang] = by[lang][it["num"]]
            out["items"].append({"num": it["num"], "text": text})
        for lang in ("latn", "ru"):
            other = langs[lang].get(num)
            if not other:
                diffs.append(f"{num}-bob: {lang} nusxasida yo'q")
                continue
            a = [i["num"] for i in ch["items"]]
            b = [i["num"] for i in other["items"]]
            if a != b:
                diffs.append(f"{num}-bob: band raqamlari farq qiladi ({lang}): kirillda {len(a)}, {lang}da {len(b)}; faqat kirillda: {sorted(set(a) - set(b), key=lambda x: float(sup_key(x)))[:10]}; faqat {lang}da: {sorted(set(b) - set(a), key=lambda x: float(sup_key(x)))[:10]}")
        chapters.append(out)
    # Bandlar ketma-ketligi: 1 dan oxirgisigacha uzilishsiz (yuqori indeksli bandlar alohida).
    nums = [it["num"] for c in chapters for it in c["items"]]
    plain = [int(n) for n in nums if re.fullmatch(r"[0-9]+", n)]
    missing = sorted(set(range(1, max(plain) + 1)) - set(plain))
    # Manba bilan solishtirish: HTML'dagi "N-боб." sarlavhalari va "N. " bilan boshlanuvchi bandlar.
    _, raw = load("rules_cyrl")
    raw_ch = len(set(re.findall(r'id="\d+">(\d+(?:<sup>\d+</sup>)?)-боб\.', raw)))
    report.append("## Yo'l harakati qoidalari")
    report.append(f"- Manba: {LEX}{DOCS['rules_cyrl'][1]} (kirill, rasmiy), lotin {DOCS['rules_latn'][1]}, rus {DOCS['rules_ru'][1]}")
    report.append(f"- Oxirgi o'zgartirish sanasi: kirill {eds['cyrl']}, lotin {eds['latn']}, rus {eds['ru'] or 'belgilanmagan (tarjimada tahrir izohlari yo`q)'}")
    report.append(f"- Boblar: {len(chapters)} (HTML'dagi bob sarlavhalari: {raw_ch}); bandlar: {len(nums)} (oddiy raqamli {len(plain)}, oxirgisi {max(plain)}, yuqori indeksli {len(nums) - len(plain)})")
    report.append(f"- Raqamlar ketma-ketligidagi bo'shliqlar: {missing if missing else 'yo`q'}")
    cnt = {lang: sum(1 for c in chapters for it in c["items"] if lang in it["text"]) for lang in ("latn", "ru")}
    report.append(f"- Til bo'yicha topilgan bandlar: lotin {cnt['latn']}/{len(nums)}, rus {cnt['ru']}/{len(nums)}")
    report.extend(["- Farq: " + d for d in diffs] or ["- Tillar orasida band raqamlari farqi yo'q"])
    return {
        "source": {"title": "Йўл ҳаракати қоидалари (ВМ 12.04.2022 й. 172-сон қарорига 1-илова)", "urls": {l: LEX + DOCS["rules_" + l][1] for l in ("cyrl", "latn", "ru")}, "editionDate": eds, "fetchedAt": date.today().isoformat()},
        "chapters": chapters,
    }


# ─────────────────────────── Yo'l belgilari ───────────────────────────
GROUP_RE = re.compile(r"^(\d)\.\s+(.+)$")
SIGN_NUM = r"\d\.\d+(?:\.\d+)?\*?"
SIGN_RE = re.compile(r"^(" + SIGN_NUM + r"(?:\s*(?:,|—|–|-|ва|и|va)\s*" + SIGN_NUM + r")*)\.?\s+(.*)$", re.S)
# Varaqlar (lex.uz rasmlari) — qaysi guruh belgilari ko'rinishi lex.uz rasmlarining o'zidan aniqlangan.
SHEETS = [
    ("7050636", ["1"]), ("7050641", ["1", "2", "3"]), ("7050646", ["3", "4"]), ("7253447", ["4", "5"]),
    ("7050653", ["5"]), ("7050656", ["5"]), ("7050662", ["5", "6"]), ("7249303", ["5"]),
    ("5958445", ["6", "7"]), ("5958448", ["7"]), ("5958452", []),
]


def expand(spec: str) -> list[str]:
    """'1.4.1 — 1.4.6' → 1.4.1 … 1.4.6; '1.11.1, 1.11.2' → ikkalasi."""
    spec = spec.replace("*", "")
    parts = re.split(r"\s*(,|—|–|-|ва|и|va)\s*", spec)
    out: list[str] = []
    k = 0
    while k < len(parts):
        tok = parts[k]
        if k + 2 < len(parts) and parts[k + 1] in ("—", "–", "-"):
            a, b = tok.split("."), parts[k + 2].split(".")
            if len(a) == len(b) and a[:-1] == b[:-1] and a[-1].isdigit() and b[-1].isdigit():
                out += [".".join(a[:-1] + [str(i)]) for i in range(int(a[-1]), int(b[-1]) + 1)]
            else:
                out += [tok, parts[k + 2]]
            k += 3
            continue
        if re.match(r"^\d", tok):
            out.append(tok)
        k += 1
    return out


def signs_lang(elems, lang):
    els = content(elems)
    titles = [i for i, e in enumerate(els) if e["cls"] == "ACT_TITLE_APPL"]
    start = titles[1]  # 0 — "Йўл ҳаракати қоидалари", 1 — "Йўл белгилари"
    banners = [i for i, e in enumerate(els) if e["cls"] == "APPL_BANNER_LANDSCAPE_TITLE" and i > start]
    end = banners[0]
    groups, cur, sign = [], None, None
    for e in els[start + 1 : end]:
        if e["cls"] == "TEXT_HEADER_DEFAULT":
            m = GROUP_RE.match(e["text"])
            if m:
                cur = {"num": m.group(1), "title": m.group(2).strip(), "intro": [], "signs": []}
                groups.append(cur)
                sign = None
                continue
        if cur is None or not e["text"]:
            continue
        m = SIGN_RE.match(e["text"])
        nm = re.match(r"^[«\"“](.+?)[»\"”]\.?\s*(.*)$", m.group(2).strip(), re.S) if m else None
        # Qo'shtirnoqsiz nom: qisqa qator va ichida "belgi" so'zi yo'q (aks holda bu bir nechta belgiga oid izoh).
        plain = bool(m) and not nm and len(e["text"]) <= 200 and m.group(2)[:1].isupper() and not re.search(r"белги|belgi|знак", e["text"], re.I)
        if m and (nm or plain) and m.group(1).startswith(cur["num"] + "."):
            if nm:
                name, desc = nm.group(1).strip(), nm.group(2).strip()
            else:
                name, desc = m.group(2).strip().rstrip("."), ""
            sign = {"spec": m.group(1).strip(), "nums": expand(m.group(1)), "name": name.strip().rstrip("."), "desc": desc}
            cur["signs"].append(sign)
        elif sign is not None:
            sign["desc"] = (sign["desc"] + "\n" + e["text"]).strip()
        else:
            cur["intro"].append(e["text"])
    return groups


def build_signs(report, fetch_imgs):
    langs = {}
    for lang in ("cyrl", "latn", "ru"):
        elems, _ = load("rules_" + lang)
        langs[lang] = signs_lang(elems, lang)
    groups = []
    diffs = []
    total_entries = total_nums = 0
    for g in langs["cyrl"]:
        out = {"num": g["num"], "title": {}, "intro": {}, "signs": [], "sheets": [s for s, gs in SHEETS if g["num"] in gs]}
        idx = {lang: next((x for x in langs[lang] if x["num"] == g["num"]), None) for lang in ("latn", "ru")}
        for lang, gg in [("cyrl", g)] + list(idx.items()):
            if gg:
                out["title"][lang] = gg["title"]
                if gg["intro"]:
                    out["intro"][lang] = "\n".join(gg["intro"])
        by = {lang: {tuple(s["nums"]): s for s in (idx[lang] or {"signs": []})["signs"]} for lang in ("latn", "ru")}
        for s in g["signs"]:
            key = tuple(s["nums"])
            item = {"spec": s["spec"], "nums": s["nums"], "name": {"cyrl": s["name"]}, "desc": {"cyrl": s["desc"]} if s["desc"] else {}}
            for lang in ("latn", "ru"):
                o = by[lang].get(key)
                if o:
                    item["name"][lang] = o["name"]
                    if o["desc"]:
                        item["desc"][lang] = o["desc"]
            out["signs"].append(item)
        total_entries += len(g["signs"])
        total_nums += sum(len(s["nums"]) for s in g["signs"])
        for lang in ("latn", "ru"):
            a = {tuple(s["nums"]) for s in g["signs"]}
            b = set(by[lang])
            if a != b:
                diffs.append(f"{g['num']}-guruh ({lang}): faqat kirillda {[', '.join(x) for x in sorted(a - b)][:8]}, faqat {lang}da {[', '.join(x) for x in sorted(b - a)][:8]}")
        groups.append(out)
    # Rasmlar: lex.uz varaqlari (har bir belgi alohida rasm sifatida lex.uz da yo'q).
    os.makedirs(IMG_OUT, exist_ok=True)
    for sid, _ in SHEETS:
        dest = os.path.join(IMG_OUT, f"{sid}.jpg")
        if fetch_imgs or not os.path.exists(dest):
            req = urllib.request.Request(f"{LEX}/uz/files/{sid}" + ("" if sid.startswith("5958") else ".jpg"), headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r, open(dest, "wb") as f:
                f.write(r.read())
    report.append("\n## Yo'l belgilari (1-ilova)")
    report.append(f"- Guruhlar: {len(groups)}; yozuvlar: {total_entries}; ular qamragan belgi raqamlari: {total_nums}")
    for g in groups:
        report.append(f"  - {g['num']}. {g['title']['cyrl']}: {len(g['signs'])} yozuv, {sum(len(s['nums']) for s in g['signs'])} raqam")
    report.extend(["- Farq: " + d for d in diffs] or ["- Tillar orasida belgi raqamlari farqi yo'q"])
    report.append(f"- Rasmlar: lex.uz da har bir belgi alohida rasm emas — {len(SHEETS)} ta umumiy varaq (565 px). Varaqlar guruhga biriktirilgan.")
    return {"source": {"title": "Йўл белгилари (Йўл ҳаракати қоидаларига 1-илова)", "urls": {l: LEX + DOCS["rules_" + l][1] for l in ("cyrl", "latn", "ru")}, "fetchedAt": date.today().isoformat(), "sheets": {sid: f"{LEX}/uz/files/{sid}" for sid, _ in SHEETS}}, "groups": groups}


# ─────────────────────────── Jarimalar (MJtK XI bob) ───────────────────────────
ART_RE = {
    "cyrl": re.compile(r"^(\d+[" + SUPD + r"]*)-модда\.\s*(.+)$", re.S),
    "latn": re.compile(r"^(\d+[" + SUPD + r"]*)-modda\.\s*(.+)$", re.S),
    "ru": re.compile(r"^Статья\s+(\d+[" + SUPD + r"]*)\.\s*(.+)$", re.S),
}
# Yo'l harakatiga oid moddalar (XI bob, 125–140): avtomobil transporti va yo'l harakati qatnashchilari.
FINE_FROM, FINE_TO = 125.0, 140.99

NUM_WORDS = {
    "бир": 1, "икки": 2, "уч": 3, "тўрт": 4, "беш": 5, "олти": 6, "етти": 7, "саккиз": 8, "тўққиз": 9,
    "ўн": 10, "йигирма": 20, "ўттиз": 30, "қирқ": 40, "эллик": 50, "олтмиш": 60, "етмиш": 70, "саксон": 80, "тўқсон": 90, "юз": 100,
}


def _stem(w: str) -> str:
    for suf in ("идан", "игача", "ига", "дан", "гача", "и"):
        if w.endswith(suf) and w[: -len(suf)] in NUM_WORDS:
            return w[: -len(suf)]
    return w


def parse_qty(words: list[str]) -> float | None:
    """'икки', 'ўн беш', 'иккидан бир қисми' (=0.5), 'ўндан бир қисми' (=0.1) → son."""
    ws = [w for w in words if w]
    if len(ws) >= 3 and ws[-1].startswith("қисм") and ws[-2] == "бир" and ws[0].endswith("дан"):
        d = parse_qty([ws[0][:-3]])
        return 1 / d if d else None
    total, cur = 0, 0
    for w in ws:
        s = _stem(w)
        if s not in NUM_WORDS:
            return None
        v = NUM_WORDS[s]
        if v == 100:
            cur = (cur or 1) * 100
        else:
            cur += v
    total += cur
    return float(total) if total else None


def _range(seg: str) -> dict | None:
    """'бир бараваридан уч бараваригача' | 'беш баравари' | 'ўндан бир қисми' → {min, max}."""
    words = re.findall(r"[а-яўқғҳё]+", seg)
    # "иккидан бир баравари" (128⁴-modda 1-qism) — bu ham 1/2 qism, "икки + бир" = 3 EMAS.
    if len(words) >= 3 and _stem(words[0]) in NUM_WORDS and words[0].endswith("дан") and words[1] == "бир" and words[2].startswith("баравари") and not words[2].endswith(("дан", "гача")):
        words[2] = "қисми"
    cut = next((k for k, w in enumerate(words) if w.endswith("бараваридан") or w.endswith("қисмидан")), None)
    def clean(ws):
        out = []
        for w in ws:
            if w.startswith("баравар") or w in ("миқдорида", "миқдорда", "эса", "миқдоригача", "миқдоридан"):
                continue
            out.append(re.sub(r"^қисм(и|идан|игача)?$", "қисм", w))
        return out
    if cut is None:
        q = parse_qty(clean(words))
        return {"min": q, "max": q} if q else None
    lo, hi = parse_qty(clean(words[: cut + 1])), parse_qty(clean(words[cut + 1 :]))
    return {"min": lo, "max": hi} if lo and hi else None


PHRASE = "базавий ҳисоблаш миқдорининг"


def parse_amount(sanction: str) -> dict | None:
    """Jarima miqdori BHM baravarida: fuqarolarga (citizen) va, bo'lsa, mansabdor shaxslarga (official)."""
    t = sanction.lower().replace("\n", " ")
    if PHRASE not in t or "жарима" not in t:
        return None
    ji = t.find("жарима")
    official = None
    mi = t.find("мансабдор шахсларга")
    def seg_after(i, stop, bare=False):
        k = t.find(PHRASE, i)
        if k < 0 or k > stop:
            if not bare:
                return None
            # "мансабдор шахсларга эса — икки баравари миқдорида" — "БҲМнинг" qayta yozilmaydi.
            seg = t[i:stop]
        else:
            seg = t[k + len(PHRASE) : stop]
        seg = re.split(r"миқдор(?:да|ида)\b", seg)[0]
        return _range(seg)
    if 0 <= mi < ji:
        citizen = seg_after(0, mi)
        official = seg_after(mi + len("мансабдор шахсларга"), ji, bare=True)
        if not official:
            return None  # mansabdor shaxs miqdori o'qilmasa — yarim ma'lumot berilmaydi (hisobotga tushadi)
    else:
        citizen = seg_after(0, ji)
    if not citizen:
        return None
    out = {"min": citizen["min"], "max": citizen["max"]}
    if official:
        out["official"] = official
    return out


SANCTION_START = re.compile(r"^(базавий|фуқароларга|мансабдор|транспорт воситасини|маъмурий|олти ойдан|бир йилдан|уч ойдан|ҳайдовчиларга|жисмоний"
    # lotin va rus nusxalarida ham (qism oxirida tire bo'lmasa, jazo shu so'zlardan taniladi)
    r"|bazaviy|fuqarolarga|mansabdor|maʼmuriy|влечет|влечёт|влекут)", re.I)


def fines_lang(elems, lang):
    els = content(elems)
    arts = {}
    cur = None
    chapter_on = False
    for e in els:
        if e["cls"] == "TEXT_HEADER_DEFAULT":
            chapter_on = bool(re.search(r"(ТРАНСПОРТДАГИ|TRANSPORTDAGI|НА ТРАНСПОРТЕ)", e["text"], re.I))
            cur = None
            continue
        if not chapter_on:
            continue
        m = ART_RE[lang].match(e["text"])
        if m and e["cls"] in ("CLAUSE_DEFAULT", "ACT_TEXT"):
            n = float(sup_key(m.group(1)))
            cur = None
            # Kemalarga oid moddalar (132, 133¹) yo'l harakatiga tegishli emas.
            if FINE_FROM <= n <= FINE_TO and not re.search(r"кема|kema|судн|судов", m.group(2), re.I):
                cur = {"num": m.group(1), "title": m.group(2).strip(), "paras": []}
                arts[m.group(1)] = cur
            continue
        if cur is not None and e["cls"] in ("ACT_TEXT", "BY_DEFAULT") and e["text"]:
            cur["paras"].append(e["text"])
    return arts


def split_parts(paras: list[str]) -> list[dict]:
    """Qism = qoidabuzarlik (… —) + jazo. Izohlar alohida."""
    parts, buf, note = [], [], []
    for p in paras:
        if re.match(r"^(Изоҳ|Izoh|Примечание)", p):
            note.append(p)
            continue
        if note:
            note.append(p)
            continue
        if buf and (SANCTION_START.match(p) or buf[-1].rstrip().endswith(("—", "–", "-"))):
            parts.append({"offence": "\n".join(buf).rstrip(" —–-").strip(), "sanction": p})
            buf = []
        else:
            buf.append(p)
    if buf:
        parts.append({"offence": "\n".join(buf), "sanction": ""})
    return parts, "\n".join(note)


def build_fines(report):
    langs, eds = {}, {}
    for lang in ("cyrl", "latn", "ru"):
        elems, _ = load("code_" + lang)
        langs[lang] = fines_lang(elems, lang)
        eds[lang] = edition_date(elems)
    articles, unparsed, diffs = [], [], []
    for num, a in langs["cyrl"].items():
        parts, note = split_parts(a["paras"])
        tr = {}
        for lang in ("latn", "ru"):
            o = langs[lang].get(num)
            if o:
                p2, n2 = split_parts(o["paras"])
                tr[lang] = (o["title"], p2, n2)
                if len(p2) != len(parts):
                    diffs.append(f"{num}-modda: qismlar soni farq qiladi ({lang}: {len(p2)}, kirill: {len(parts)}) — {lang} qismlari ko'rsatilmaydi")
            else:
                diffs.append(f"{num}-modda: {lang} nusxasida yo'q")
        out = {"num": num, "title": {"cyrl": a["title"]}, "note": {"cyrl": note} if note else {}, "parts": []}
        for lang, (t, p2, n2) in tr.items():
            out["title"][lang] = t
            if n2:
                out["note"][lang] = n2
        for k, p in enumerate(parts):
            amt = parse_amount(p["sanction"]) if p["sanction"] else None
            if p["sanction"] and "жарима" in p["sanction"] and not amt:
                unparsed.append(f"{num}-modda {k + 1}-qism")
            item = {"offence": {"cyrl": p["offence"]}, "sanction": {"cyrl": p["sanction"]}, "bhm": amt}
            for lang, (t, p2, n2) in tr.items():
                if len(p2) == len(parts):
                    item["offence"][lang] = p2[k]["offence"]
                    item["sanction"][lang] = p2[k]["sanction"]
            out["parts"].append(item)
        articles.append(out)
    n_parts = sum(len(a["parts"]) for a in articles)
    report.append("\n## Jarimalar (Ma'muriy javobgarlik to'g'risidagi kodeks, XI bob, 125–140-moddalar)")
    report.append(f"- Manba: {LEX}{DOCS['code_cyrl'][1]} (kirill), lotin {DOCS['code_latn'][1]}, rus {DOCS['code_ru'][1]}; oxirgi o'zgartirish: kirill {eds['cyrl']}, lotin {eds['latn']}, rus {eds['ru']}")
    report.append(f"- Moddalar: {len(articles)}; qismlar: {n_parts}; BHM miqdori avtomatik ajratilmagan qismlar: {len(unparsed)} {unparsed[:20]}")
    report.extend(["- Farq: " + d for d in diffs] or ["- Tillar orasida farq yo'q"])
    return {"source": {"title": "Ўзбекистон Республикасининг Маъмурий жавобгарлик тўғрисидаги кодекси (XI боб)", "urls": {l: LEX + DOCS["code_" + l][1] for l in ("cyrl", "latn", "ru")}, "editionDate": eds, "fetchedAt": date.today().isoformat()}, "articles": articles}


def main():
    refetch = "--fetch" in sys.argv
    os.makedirs(CACHE, exist_ok=True)
    for name, path in DOCS.values():
        dest = os.path.join(CACHE, name)
        if refetch or not os.path.exists(dest):
            print("yuklanmoqda:", LEX + path)
            fetch(path, dest)
    os.makedirs(OUT, exist_ok=True)
    report = [f"# Qoidalar va belgilar — lex.uz manbasi bilan solishtirish ({date.today().isoformat()})", ""]
    data = {"rules": build_rules(report), "signs": build_signs(report, refetch), "fines": build_fines(report)}
    for k, v in data.items():
        with open(os.path.join(OUT, f"{k}.json"), "w", encoding="utf-8") as f:
            json.dump(v, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(CACHE, "report.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(report) + "\n")
    print("\n".join(report))


if __name__ == "__main__":
    main()
