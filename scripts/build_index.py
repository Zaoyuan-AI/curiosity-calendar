#!/usr/bin/env python3
"""Build static JSON index, per-day JSON bundles, and ledger.md from days/*.md.

Zero external dependencies (Python 3 standard library only).
Run from repository root:
    python3 scripts/build_index.py
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DAYS_DIR = ROOT / "days"
DATA_DIR = ROOT / "data"
DATA_DAYS_DIR = DATA_DIR / "days"
LEDGER_PATH = ROOT / "ledger.md"

CLUSTERS = {
    "world": {"id": "world", "name": "看世界", "subtitle": "今日雷达"},
    "nature": {"id": "nature", "name": "探自然", "subtitle": "科学侦探"},
    "humanities": {"id": "humanities", "name": "读人文", "subtitle": "跨越古今"},
    "society": {"id": "society", "name": "懂社会", "subtitle": "真实赛场"},
}


def classify_category(cat: str) -> tuple[str, str]:
    """Map a raw category label into (cluster_id, short_badge)."""
    c = cat.strip()
    if any(k in c for k in ("国内", "上海", "政策", "身边世界")):
        return "world", "国内新局"
    if any(k in c for k in ("全球", "国际", "世界热点")):
        return "world", "全球前沿"
    if any(k in c for k in ("未解之谜", "科学侦探", "科学破案")):
        return "nature", "科学侦探"
    if any(k in c for k in ("物理", "宇宙", "航天")):
        return "nature", "物理宇宙"
    if any(k in c for k in ("化学", "材料", "生命")):
        return "nature", "化学生命"
    if any(k in c for k in ("地理", "地球", "地貌")):
        return "nature", "地理地球"
    if any(k in c for k in ("古文", "语文", "文学", "传统经典")):
        return "humanities", "古文语文"
    if any(k in c for k in ("音乐", "美术", "建筑", "艺术")):
        return "humanities", "音乐美术"
    if any(k in c for k in ("小人物", "微光")):
        return "humanities", "微光人物"
    if any(k in c for k in ("历史",)):
        return "humanities", "历史剧场"
    if any(k in c for k in ("体育", "竞技", "运动")):
        return "society", "体育竞技"
    if any(k in c for k in ("商业", "经济")):
        return "society", "生活经济"
    return "nature", c[:6] if len(c) > 6 else c


def parse_frontmatter(text: str) -> tuple[dict, str]:
    meta: dict = {}
    if not text.startswith("---\n"):
        return meta, text
    end = text.find("\n---\n", 4)
    if end == -1:
        return meta, text
    fm_block = text[4:end]
    body = text[end + 5 :]
    for raw_line in fm_block.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        k, v = line.split(":", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k in ("day_num", "featured_index") and v.isdigit():
            meta[k] = int(v)
        elif v.lower() in ("null", "none", ""):
            meta[k] = None
        else:
            meta[k] = v
    return meta, body


def clean_text(s: str) -> str:
    s = re.sub(r"\\\s*$", "", s, flags=re.MULTILINE)
    return s.strip()


def parse_quotes(section_text: str) -> list[dict]:
    quotes: list[dict] = []
    lines = [l.rstrip() for l in section_text.splitlines()]
    current: dict | None = None

    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if line.startswith("- ") or line.startswith("* "):
            if current:
                quotes.append(current)
            item_line = line[2:].strip()
            item_line = re.sub(r"\\$", "", item_line).strip()
            label = ""
            rest = item_line
            m_lbl = re.match(r"^\*\*([^*]+?)\*\*\s*[：:]?\s*(.*)$", item_line)
            if m_lbl:
                label = m_lbl.group(1).rstrip("：:").strip()
                rest = m_lbl.group(2).strip()
            note = ""
            if "点拨：" in rest or "点拨:" in rest:
                parts = re.split(r"(?:\n|\\)?\s*点拨[：:]\s*", rest, maxsplit=1)
                rest = parts[0].strip()
                note = parts[1].strip() if len(parts) > 1 else ""
            quote_text = rest
            source = ""
            if "——" in rest:
                q_parts = rest.rsplit("——", 1)
                quote_text = q_parts[0].strip()
                source = q_parts[1].strip()
            current = {
                "label": label or ("东方智慧" if len(quotes) == 0 else "探索斗志"),
                "quote": quote_text,
                "source": source,
                "note": note,
            }
        elif current is not None:
            cleaned = re.sub(r"^>\s*", "", line)
            cleaned = re.sub(r"^\*\*点拨[：:]?\*\*\s*", "", cleaned)
            cleaned = re.sub(r"^点拨[：:]\s*", "", cleaned)
            cleaned = re.sub(r"\\$", "", cleaned).strip()
            if current["note"]:
                current["note"] += " " + cleaned
            else:
                current["note"] = cleaned

    if current:
        quotes.append(current)
    return quotes


def parse_item_body(body_text: str) -> tuple[list[str], str, dict | None]:
    """Return (paragraphs, question, classical_meta)."""
    text = clean_text(body_text)
    paragraphs: list[str] = []
    question = ""
    classical: dict | None = None

    # Split into blank-line separated blocks first
    blocks = [b.strip() for b in re.split(r"\n\s*\n", text) if b.strip()]
    for block in blocks:
        # Check if this block is a question block
        q_clean = re.sub(r"^>\s*", "", block).strip()
        m_q = re.match(r"^(?:\*\*)?(?:小问题|互动小问|餐桌提问(?:[^：:]*)?)[：:]?(?:\*\*)?\s*(.+)$", q_clean, re.S)
        if m_q:
            question = re.sub(r"\s+", " ", m_q.group(1)).strip()
            continue

        # Check if this block contains structured classical Chinese lines
        if "**原文" in block or "原文：" in block:
            c_obj: dict[str, str] = {}
            extra_lines: list[str] = []
            for ln in block.splitlines():
                ln_c = re.sub(r"^>\s*", "", ln).strip()
                ln_c = re.sub(r"\\$", "", ln_c).strip()
                if re.match(r"^(?:\*\*)?原文[：:]?(?:\*\*)?", ln_c):
                    c_obj["original"] = re.sub(r"^(?:\*\*)?原文[：:]?(?:\*\*)?\s*", "", ln_c).strip()
                elif re.match(r"^(?:\*\*)?(?:生僻字注音|注音)[：:]?(?:\*\*)?", ln_c):
                    c_obj["pinyin"] = re.sub(r"^(?:\*\*)?(?:生僻字注音|注音)[：:]?(?:\*\*)?\s*", "", ln_c).strip()
                elif re.match(r"^(?:\*\*)?(?:趣味译解与文化彩蛋|白话译解|译解与彩蛋|趣味译解)[：:]?(?:\*\*)?", ln_c):
                    c_obj["explanation"] = re.sub(
                        r"^(?:\*\*)?(?:趣味译解与文化彩蛋|白话译解|译解与彩蛋|趣味译解)[：:]?(?:\*\*)?\s*", "", ln_c
                    ).strip()
                elif re.match(r"^(?:\*\*)?(?:小问题|互动小问)[：:]?(?:\*\*)?", ln_c):
                    question = re.sub(r"^(?:\*\*)?(?:小问题|互动小问)[：:]?(?:\*\*)?\s*", "", ln_c).strip()
                elif ln_c:
                    extra_lines.append(ln_c)
            if c_obj:
                if classical is None:
                    classical = c_obj
                else:
                    classical.update(c_obj)
                if extra_lines:
                    paragraphs.extend(extra_lines)
                continue

        # Also catch inline question inside the last line of a block
        lines = [re.sub(r"\\$", "", l).strip() for l in block.splitlines() if l.strip()]
        kept: list[str] = []
        for ln in lines:
            ln_no_q = re.sub(r"^>\s*", "", ln).strip()
            m_inline_q = re.match(r"^(?:\*\*)?(?:小问题|互动小问)[：:]?(?:\*\*)?\s*(.+)$", ln_no_q)
            if m_inline_q:
                question = m_inline_q.group(1).strip()
            else:
                kept.append(ln)
        if kept:
            paragraphs.append("\n".join(kept))

    return paragraphs, question, classical


def parse_day_file(md_path: Path) -> dict:
    raw = md_path.read_text(encoding="utf-8")
    meta, body = parse_frontmatter(raw)
    date_str = str(meta.get("date") or md_path.stem)

    # Split body by level-2 (## ) or level-4 (#### ) headings
    sections = re.split(r"(?m)^(#{2,4})\s+(.+)$", body)
    # sections: [preamble, hashes1, heading1, content1, hashes2, heading2, content2, ...]

    quotes: list[dict] = []
    items: list[dict] = []
    featured_idx_meta = meta.get("featured_index")

    i = 1
    while i < len(sections):
        heading = sections[i + 1].strip()
        content = sections[i + 2].strip() if i + 2 < len(sections) else ""
        i += 3

        if "每日两言" in heading:
            # Extract series/day_num if missing from frontmatter
            m_series = re.search(r"·\s*([^·]+?系列)\s*·\s*第\s*(\d+)\s*天", heading)
            if m_series:
                meta.setdefault("series", m_series.group(1).strip())
                meta.setdefault("day_num", int(m_series.group(2)))
            quotes = parse_quotes(content)
            continue

        if "餐桌提问" in heading and items:
            # Legacy首发样刊 standalone question attached to first item
            if not items[0]["question"]:
                items[0]["question"] = clean_text(content)
            continue

        # Check featured marker
        is_featured = False
        if "{#featured}" in heading:
            is_featured = True
            heading = heading.replace("{#featured}", "").strip()
        if "头牌" in heading or "主故事" in heading:
            is_featured = True

        # Parse number, category, title
        # Examples:
        #   1. [物理与宇宙] 标题
        #   1.【宇宙与物理前沿】标题
        #   【主故事 · 科学侦探】标题
        num = len(items) + 1
        m_num = re.match(r"^(\d+)\s*[\.、．]?\s*(.+)$", heading)
        rest_h = heading
        if m_num:
            num = int(m_num.group(1))
            rest_h = m_num.group(2).strip()

        category = "好奇心"
        title = rest_h
        m_cat = re.match(r"^[【\[]([^】\]]+)[】\]]\s*(.*)$", rest_h)
        if m_cat:
            category = m_cat.group(1).strip()
            title = m_cat.group(2).strip()
            # Handle second bracket like [今日头牌深读] [物理与宇宙] 标题
            m_cat2 = re.match(r"^[【\[]([^】\]]+)[】\]]\s*(.*)$", title)
            if m_cat2:
                if "头牌" in category:
                    is_featured = True
                    category = m_cat2.group(1).strip()
                    title = m_cat2.group(2).strip()
                elif "头牌" in m_cat2.group(1):
                    is_featured = True
                    title = m_cat2.group(2).strip()

        if featured_idx_meta is not None and num == featured_idx_meta:
            is_featured = True

        cluster_id, badge = classify_category(category)
        paragraphs, question, classical = parse_item_body(content)

        items.append(
            {
                "index": num,
                "cluster": cluster_id,
                "badge": badge,
                "category": category,
                "title": title,
                "is_featured": is_featured,
                "paragraphs": paragraphs,
                "classical": classical,
                "question": question,
            }
        )

    # Ensure featured item info for summary
    featured_item = next((it for it in items if it["is_featured"]), None)
    if not featured_item and items:
        featured_item = items[0]

    quote_preview = ""
    if quotes:
        quote_preview = quotes[0]["quote"]

    return {
        "date": date_str,
        "weekday": meta.get("weekday") or "",
        "subtitle": meta.get("subtitle") or "每日好奇心菜单",
        "series": meta.get("series") or "",
        "day_num": meta.get("day_num"),
        "quotes": quotes,
        "items": items,
        "summary": {
            "date": date_str,
            "weekday": meta.get("weekday") or "",
            "subtitle": meta.get("subtitle") or "每日好奇心菜单",
            "series": meta.get("series") or "",
            "day_num": meta.get("day_num"),
            "item_count": len(items),
            "featured_title": featured_item["title"] if featured_item else "",
            "featured_badge": featured_item["badge"] if featured_item else "",
            "has_featured": any(it["is_featured"] for it in items),
            "quote_preview": quote_preview,
        },
    }


def write_ledger(days_data: list[dict]) -> None:
    lines: list[str] = [
        "# 好奇心日历 · 历史台账（Ledger）",
        "",
        "> 本文件由 `scripts/build_index.py` 自动生成，供每日定时任务快速查重与顺延期号，请勿手动编辑。",
        "",
    ]
    if days_data:
        latest = days_data[0]
        next_day_num = (latest["day_num"] + 1) if isinstance(latest.get("day_num"), int) else "待定"
        lines.extend(
            [
                f"- **总期数**：{len(days_data)} 期",
                f"- **最新一期**：{latest['date']}（{latest['weekday']}）· {latest.get('series') or '无系列'} · 第 {latest.get('day_num') or '-'} 天",
                f"- **下一期参考期号**：第 {next_day_num} 天（跨月请按月度主题轮换并从第 1 天重新编号，或按系列规则顺延）",
                "",
                "## 最近 14 期查重速查表",
                "",
            ]
        )

    for day in days_data[:14]:
        d_hdr = f"### {day['date']} {day['weekday']}"
        if day.get("series") and day.get("day_num"):
            d_hdr += f" · {day['series']} 第 {day['day_num']} 天"
        lines.append(d_hdr)
        if day["quotes"]:
            q_strs = [f"{q['label']}：{q['quote']}（{q['source']}）" for q in day["quotes"]]
            lines.append("- **每日两言**：" + " / ".join(q_strs))
        featured = [it for it in day["items"] if it["is_featured"]]
        if featured:
            lines.append(f"- **头牌深读**：[{featured[0]['badge']}] {featured[0]['title']}")
        classical_items = [it for it in day["items"] if it["badge"] == "古文语文"]
        if classical_items:
            lines.append(f"- **古文/语文**：{classical_items[0]['title']}")
        titles = [f"{it['index']}.[{it['badge']}]{it['title']}" for it in day["items"]]
        lines.append("- **全部篇目**：" + "；".join(titles))
        lines.append("")

    LEDGER_PATH.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


def main() -> int:
    if not DAYS_DIR.exists():
        print(f"Error: {DAYS_DIR} does not exist.", file=sys.stderr)
        return 1

    md_files = sorted(DAYS_DIR.glob("*.md"), reverse=True)
    if not md_files:
        print("Error: no markdown files found in days/.", file=sys.stderr)
        return 1

    DATA_DAYS_DIR.mkdir(parents=True, exist_ok=True)

    days_data: list[dict] = []
    for md_path in md_files:
        parsed = parse_day_file(md_path)
        if not parsed["items"]:
            print(f"Warning: {md_path.name} parsed 0 items!", file=sys.stderr)
        days_data.append(parsed)
        out_file = DATA_DAYS_DIR / f"{parsed['date']}.json"
        day_payload = {k: v for k, v in parsed.items() if k != "summary"}
        out_file.write_text(json.dumps(day_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    index_payload = {
        "updated_at": days_data[0]["date"],
        "total_days": len(days_data),
        "clusters": list(CLUSTERS.values()),
        "days": [d["summary"] for d in days_data],
    }
    (DATA_DIR / "index.json").write_text(
        json.dumps(index_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    write_ledger(days_data)

    print(f"Built {len(days_data)} days -> data/index.json, data/days/*.json, ledger.md")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
