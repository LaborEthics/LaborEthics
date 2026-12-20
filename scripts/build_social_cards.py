#!/usr/bin/env python3
"""Generate deterministic 1200x630 PNG social share cards in public/og/.

Reads brand colors from public/style-guide/tokens.json and campaign/brief data
from public/catalog.json, rendering with the repository's self-hosted WOFF2
brand fonts (Barlow Condensed 800, Public Sans, JetBrains Mono) via fontTools
and Pillow.

Usage:
    python3 scripts/build_social_cards.py --write   # generate all PNGs in public/og/ (default)
    python3 scripts/build_social_cards.py --check   # exit 1 if any PNG is missing or stale
        # --check compares decoded pixels, so it gives the same answer on macOS, Linux and Windows
        # as long as the packages pinned in scripts/requirements.txt are the ones installed.
    python3 scripts/build_social_cards.py --render-campaign \\
        --state "Ohio" --abbr OH --title "Human Review First" \\
        --deck "Stop mandatory AI and one-way video interviews just to apply." \\
        --path "laborethics.org/oh/human-review-first" \\
        --out /path/to/oh-human-review-first.png
"""

from __future__ import annotations

import argparse
import io
import json
import sys
from dataclasses import dataclass
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
FONTS_DIR = PUBLIC / "fonts"
TOKENS_PATH = PUBLIC / "style-guide" / "tokens.json"
CATALOG_PATH = PUBLIC / "catalog.json"
OG_DIR = PUBLIC / "og"

WIDTH = 1200
HEIGHT = 630
HEADER_HEIGHT = 92
FOOTER_HEIGHT = 68
BODY_TOP = HEADER_HEIGHT
BODY_BOTTOM = HEIGHT - FOOTER_HEIGHT
FRAME_BORDER = 4
ACCENT_BAR_WIDTH = 16
MARGIN_X = 76
MARGIN_Y = 48
CONTENT_WIDTH = WIDTH - 2 * MARGIN_X


def parse_hex_color(value: str) -> tuple[int, int, int]:
    raw = value.strip().lstrip("#")
    if len(raw) != 6:
        raise ValueError(f"Expected 6-digit hex color, got {value!r}")
    return (int(raw[0:2], 16), int(raw[2:4], 16), int(raw[4:6], 16))


def load_tokens() -> dict[str, tuple[int, int, int]]:
    data = json.loads(TOKENS_PATH.read_text(encoding="utf-8"))
    return {name: parse_hex_color(entry["value"]) for name, entry in data["colors"].items()}


def load_catalog() -> list[dict]:
    data = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    return list(data["items"])


CAMPAIGN_DECK_OVERRIDES: dict[tuple[str, str], str] = {
    ("US-NY", "human-review-first"): "Stop mandatory AI and one-way video interviews just to apply.",
}

STAGE_STYLES: dict[str, tuple[str, str, str]] = {
    # stage -> (header_tag_color, accent_color, stage_color)
    "ready": ("notice-yellow", "valid-green", "valid-green"),
    "draft": ("ink-on-dark-muted", "notice-yellow", "notice-yellow"),
    "scoping": ("ink-on-dark-muted", "civic-blue", "civic-blue"),
}


class FontVault:
    """Instantiates repository WOFF2 fonts once into TTF byte buffers for Pillow."""

    def __init__(self, fonts_dir: Path) -> None:
        self._buffers: dict[tuple[str, int | None], tuple[bytes, dict[int, str]]] = {}
        self._fonts_dir = fonts_dir
        self._cache: dict[tuple[str, int | None, int], ImageFont.FreeTypeFont] = {}

    def _prepare(self, filename: str, wght: int | None) -> tuple[bytes, dict[int, str]]:
        key = (filename, wght)
        if key not in self._buffers:
            tt = TTFont(self._fonts_dir / filename)
            if "fvar" in tt and wght is not None:
                tt = instantiateVariableFont(tt, {"wght": wght})
            tt.flavor = None
            buf = io.BytesIO()
            tt.save(buf)
            self._buffers[key] = (buf.getvalue(), tt.getBestCmap() or {})
        return self._buffers[key]

    def get(self, filename: str, size: int, wght: int | None = None) -> ImageFont.FreeTypeFont:
        key = (filename, wght, size)
        if key not in self._cache:
            raw_ttf, _ = self._prepare(filename, wght)
            # Basic layout on every machine. Left to its default, Pillow switches to Raqm wherever
            # the FriBiDi library happens to be installed, and Raqm kerns the same text differently.
            self._cache[key] = ImageFont.truetype(
                io.BytesIO(raw_ttf), size, layout_engine=ImageFont.Layout.BASIC
            )
        return self._cache[key]

    def assert_glyphs(self, filename: str, text: str, wght: int | None = None) -> None:
        _, cmap = self._prepare(filename, wght)
        missing = sorted({ch for ch in text if ord(ch) not in cmap})
        if missing:
            raise ValueError(f"Missing glyphs {missing!r} in {filename} for {text!r}")


def render_le_mark(size: int, colors: dict[str, tuple[int, int, int]], pad_frac: float = 0.11, ss: int = 16) -> Image.Image:
    """Render the geometric LE square mark matching public/logo.svg and scripts/export_icons.py."""
    w = size * ss
    ink = colors["ink-black"]
    white = colors["paper-white"]
    yellow = colors["notice-yellow"]

    im = Image.new("RGB", (w, w), ink)
    d = ImageDraw.Draw(im)

    pad = pad_frac * w
    inner = w - 2 * pad
    stroke = inner * (12.0 / 78.0)
    gap = inner * (10.0 / 78.0)
    e_size = inner * (56.0 / 78.0)

    def rect(x: float, y: float, rw: float, rh: float, color: tuple[int, int, int]) -> None:
        d.rectangle([round(x), round(y), round(x + rw) - 1, round(y + rh) - 1], fill=color)

    # Outer L
    rect(pad, pad, stroke, inner, white)
    rect(pad, pad + inner - stroke, inner, stroke, white)

    # Nested E
    ex, ey = pad + stroke + gap, pad
    rect(ex, ey, stroke, e_size, yellow)
    rect(ex, ey, e_size, stroke, yellow)
    rect(ex, ey + stroke + gap, e_size, stroke, yellow)
    rect(ex, ey + e_size - stroke, e_size, stroke, yellow)

    return im.resize((size, size), Image.Resampling.LANCZOS)


def wrap_lines(text: str, font: ImageFont.FreeTypeFont, max_width: int) -> list[str]:
    words = text.split()
    if not words:
        return []
    greedy: list[str] = []
    current = words[0]
    for word in words[1:]:
        candidate = f"{current} {word}"
        if font.getlength(candidate) <= max_width:
            current = candidate
        else:
            greedy.append(current)
            current = word
    greedy.append(current)

    # Balance 2-line wraps to avoid single-word orphan lines.
    if len(greedy) == 2 and len(words) >= 3:
        best_pair: tuple[str, str] | None = None
        best_diff = float("inf")
        for split in range(1, len(words)):
            left = " ".join(words[:split])
            right = " ".join(words[split:])
            wl = font.getlength(left)
            wr = font.getlength(right)
            if wl <= max_width and wr <= max_width:
                diff = abs(wl - wr)
                if diff < best_diff:
                    best_diff = diff
                    best_pair = (left, right)
        if best_pair is not None:
            return [best_pair[0], best_pair[1]]

    return greedy


def cap_height(font: ImageFont.FreeTypeFont) -> int:
    bbox = font.getbbox("H", anchor="ls")
    return -bbox[1]


def draw_text_lines(
    draw: ImageDraw.ImageDraw,
    lines: list[str],
    x: int,
    first_baseline_y: int,
    line_step: int,
    font: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int],
) -> int:
    y = first_baseline_y
    for idx, line in enumerate(lines):
        draw.text((x, y), line, font=font, fill=fill, anchor="ls")
        if idx + 1 < len(lines):
            y += line_step
    return y


@dataclass(frozen=True)
class CardSpec:
    filename: str
    kind: str  # "campaign-yellow" | "hub" | "brief"
    header_tag: str
    header_tag_color: str
    title: str
    deck: str
    footer_path: str
    accent_color: str | None = None
    stage_label: str | None = None
    stage_color: str | None = None


def make_campaign_spec(
    *,
    filename: str,
    state_name: str,
    abbr: str,
    title: str,
    deck: str,
    footer_path: str,
) -> CardSpec:
    return CardSpec(
        filename=filename,
        kind="campaign-yellow",
        header_tag=f"{state_name.upper()} · LIVE CAMPAIGN",
        header_tag_color="notice-yellow",
        title=f"{title.upper()} {abbr.upper()}",
        deck=deck,
        footer_path=footer_path,
    )


def campaign_footer_path(raw_url: str) -> str:
    url = raw_url.strip().rstrip("/")
    if url.startswith("https://"):
        return url[len("https://") :]
    if url.startswith("/"):
        return f"laborethics.org{url}"
    return url


def build_card_specs(items: list[dict]) -> list[CardSpec]:
    specs: list[CardSpec] = [
        CardSpec(
            filename="home.png",
            kind="hub",
            header_tag="LABORETHICS.ORG",
            header_tag_color="notice-yellow",
            accent_color="notice-yellow",
            title="WORKER RIGHTS, VOICED TO LAWMAKERS.",
            deck="Open-source research, sourced proposals for state labor law, and direct constituent outreach to your own lawmakers.",
            footer_path="laborethics.org",
        ),
        CardSpec(
            filename="drafts.png",
            kind="hub",
            header_tag="PROPOSALS LEDGER",
            header_tag_color="notice-yellow",
            accent_color="notice-yellow",
            title="DRAFTS & PROPOSALS",
            deck="Campaign proposals ready for state launch, active drafts with open policy questions, and early issue scoping open on GitHub.",
            footer_path="laborethics.org/drafts",
        ),
        CardSpec(
            filename="volunteer.png",
            kind="hub",
            header_tag="STATE CHAPTERS",
            header_tag_color="notice-yellow",
            accent_color="notice-yellow",
            title="HELP LAUNCH A STATE CHAPTER.",
            deck="Join a 1 to 3 person state chapter team at <state>.laborethics.org with zero web hosting to manage.",
            footer_path="laborethics.org/volunteer",
        ),
        CardSpec(
            filename="platform.png",
            kind="hub",
            header_tag="FOR ORGANIZERS",
            header_tag_color="ink-on-dark-muted",
            accent_color="civic-blue",
            title="LAUNCH A CAMPAIGN IN YOUR STATE.",
            deck="Open-source website engine (MIT) and public-domain campaign briefs (CC0) with zero server setup for local teams.",
            footer_path="laborethics.org/platform",
        ),
        CardSpec(
            filename="style-guide.png",
            kind="hub",
            header_tag="DESIGN SYSTEM",
            header_tag_color="ink-on-dark-muted",
            accent_color="civic-blue",
            title="THE INVERTED LABOR COMPLIANCE PLACARD",
            deck="Visual design tokens, component registry, and live UI workbench for Labor Ethics.",
            footer_path="laborethics.org/style-guide",
        ),
    ]

    for item in items:
        for live in item.get("rollout", {}).get("liveStates", []):
            st = live["abbr"].lower()
            specs.append(
                make_campaign_spec(
                    filename=f"{st}-{item['slug']}.png",
                    state_name=live["name"],
                    abbr=live["abbr"],
                    title=item["title"],
                    deck=CAMPAIGN_DECK_OVERRIDES.get((live["region"], item["slug"]), item["headline"]),
                    footer_path=campaign_footer_path(live["url"]),
                )
            )

    for item in items:
        stage = item["stage"]
        if stage not in STAGE_STYLES:
            raise ValueError(f"Unsupported campaign stage {stage!r} for {item['slug']!r}")
        header_tag_color, accent_color, stage_color = STAGE_STYLES[stage]
        live_states = item.get("rollout", {}).get("liveStates", [])
        q_count = len(item.get("openQuestions", []))
        if stage == "ready":
            live_abbrs = ", ".join(s["abbr"] for s in live_states)
            stage_label = f"READY · LIVE IN {live_abbrs}" if live_abbrs else "READY"
        else:
            stage_upper = stage.upper()
            stage_label = (
                f"{stage_upper} · {q_count} OPEN {'QUESTION' if q_count == 1 else 'QUESTIONS'}"
                if q_count > 0
                else stage_upper
            )

        specs.append(
            CardSpec(
                filename=f"draft-{item['slug']}.png",
                kind="brief",
                header_tag=f"BRIEF · {stage.upper()}",
                header_tag_color=header_tag_color,
                accent_color=accent_color,
                title=item["title"].upper(),
                deck=item["headline"],
                stage_label=stage_label,
                stage_color=stage_color,
                footer_path=f"laborethics.org/drafts/{item['slug']}",
            )
        )

    return specs


def render_card(
    spec: CardSpec,
    colors: dict[str, tuple[int, int, int]],
    vault: FontVault,
    le_mark: Image.Image,
) -> bytes:
    ink = colors["ink-black"]
    white = colors["paper-white"]
    yellow = colors["notice-yellow"]
    sub_on_yellow = colors["ink-on-yellow-sub"]
    muted = colors["ink-muted"]
    civic_blue = colors["civic-blue"]

    body_bg = yellow if spec.kind == "campaign-yellow" else white
    im = Image.new("RGB", (WIDTH, HEIGHT), body_bg)
    draw = ImageDraw.Draw(im)

    # Top header and bottom footer bands
    draw.rectangle([0, 0, WIDTH - 1, HEADER_HEIGHT - 1], fill=ink)
    draw.rectangle([0, BODY_BOTTOM, WIDTH - 1, HEIGHT - 1], fill=ink)

    # 4px outer poster rules framing the body band
    draw.rectangle([0, BODY_TOP, FRAME_BORDER - 1, BODY_BOTTOM - 1], fill=ink)
    draw.rectangle([WIDTH - FRAME_BORDER, BODY_TOP, WIDTH - 1, BODY_BOTTOM - 1], fill=ink)

    # Left 16px accent stripe on white hub / brief cards
    if spec.accent_color is not None:
        draw.rectangle(
            [FRAME_BORDER, BODY_TOP, FRAME_BORDER + ACCENT_BAR_WIDTH - 1, BODY_BOTTOM - 1],
            fill=colors[spec.accent_color],
        )

    # Header lockup: LE square mark + LABOR ETHICS + right-aligned mono label
    mark_x = 71  # places inner white L flush near x=76
    mark_y = (HEADER_HEIGHT - le_mark.height) // 2
    im.paste(le_mark, (mark_x, mark_y))

    brand_font = vault.get("barlow-condensed-1.woff2", 42)
    vault.assert_glyphs("barlow-condensed-1.woff2", "LABOR ETHICS")
    brand_cap = cap_height(brand_font)
    brand_baseline = (HEADER_HEIGHT + brand_cap) // 2
    draw.text((mark_x + le_mark.width + 15, brand_baseline), "LABOR ETHICS", font=brand_font, fill=white, anchor="ls")

    tag_font = vault.get("jetbrains-mono-0.woff2", 20, wght=700)
    vault.assert_glyphs("jetbrains-mono-0.woff2", spec.header_tag, wght=700)
    tag_cap = cap_height(tag_font)
    tag_baseline = (HEADER_HEIGHT + tag_cap) // 2
    draw.text(
        (WIDTH - MARGIN_X, tag_baseline),
        spec.header_tag,
        font=tag_font,
        fill=colors[spec.header_tag_color],
        anchor="rs",
    )

    # Footer canonical path
    footer_font = vault.get("jetbrains-mono-0.woff2", 21, wght=700)
    vault.assert_glyphs("jetbrains-mono-0.woff2", spec.footer_path, wght=700)
    footer_cap = cap_height(footer_font)
    footer_baseline = BODY_BOTTOM + (FOOTER_HEIGHT + footer_cap) // 2
    draw.text((MARGIN_X, footer_baseline), spec.footer_path, font=footer_font, fill=yellow, anchor="ls")

    # Body typography setup
    vault.assert_glyphs("barlow-condensed-1.woff2", spec.title)
    vault.assert_glyphs("public-sans-normal-0.woff2", spec.deck, wght=500)

    safe_top = BODY_TOP + MARGIN_Y
    safe_bottom = BODY_BOTTOM - MARGIN_Y
    safe_height = safe_bottom - safe_top

    if spec.kind == "campaign-yellow":
        title_size = 96
        title_font = vault.get("barlow-condensed-1.woff2", title_size)
        title_lines = wrap_lines(spec.title, title_font, CONTENT_WIDTH)
        if len(title_lines) > 1:
            title_size = 84
            title_font = vault.get("barlow-condensed-1.woff2", title_size)
            title_lines = wrap_lines(spec.title, title_font, CONTENT_WIDTH)
        deck_font = vault.get("public-sans-normal-0.woff2", 34, wght=500)
        deck_lines = wrap_lines(spec.deck, deck_font, 920)
        deck_fill = sub_on_yellow
        title_step = int(round(title_size * 1.02))
        deck_step = 48
        gap_title_deck = 30
    else:
        title_size = 82
        title_font = vault.get("barlow-condensed-1.woff2", title_size)
        title_lines = wrap_lines(spec.title, title_font, CONTENT_WIDTH)
        if len(title_lines) > 2:
            title_size = 74
            title_font = vault.get("barlow-condensed-1.woff2", title_size)
            title_lines = wrap_lines(spec.title, title_font, CONTENT_WIDTH)
        deck_font = vault.get("public-sans-normal-0.woff2", 30, wght=500)
        deck_lines = wrap_lines(spec.deck, deck_font, 960)
        deck_fill = muted
        title_step = int(round(title_size * 1.02))
        deck_step = 44
        gap_title_deck = 24

    t_cap = cap_height(title_font)
    d_cap = cap_height(deck_font)

    title_block_h = t_cap + max(0, len(title_lines) - 1) * title_step
    deck_block_h = d_cap + max(0, len(deck_lines) - 1) * deck_step

    stage_block_h = 0
    gap_deck_stage = 0
    stage_font = None
    if spec.kind == "brief" and spec.stage_label:
        stage_font = vault.get("jetbrains-mono-0.woff2", 21, wght=700)
        vault.assert_glyphs("jetbrains-mono-0.woff2", spec.stage_label, wght=700)
        stage_block_h = max(14, cap_height(stage_font))
        gap_deck_stage = 36

    total_h = title_block_h + gap_title_deck + deck_block_h + gap_deck_stage + stage_block_h
    if total_h > safe_height:
        raise ValueError(f"Card {spec.filename} body height {total_h}px exceeds safe height {safe_height}px")

    block_top = safe_top + (safe_height - total_h) // 2
    title_first_baseline = block_top + t_cap
    title_last_baseline = draw_text_lines(draw, title_lines, MARGIN_X, title_first_baseline, title_step, title_font, ink)

    deck_top = title_last_baseline + gap_title_deck
    deck_first_baseline = deck_top + d_cap
    deck_last_baseline = draw_text_lines(draw, deck_lines, MARGIN_X, deck_first_baseline, deck_step, deck_font, deck_fill)

    if spec.kind == "brief" and spec.stage_label and spec.stage_color and stage_font is not None:
        stage_top = deck_last_baseline + gap_deck_stage
        s_cap = cap_height(stage_font)
        stage_baseline = stage_top + s_cap
        sq_size = 12
        sq_y = stage_baseline - (s_cap + sq_size) // 2
        draw.rectangle(
            [MARGIN_X, sq_y, MARGIN_X + sq_size - 1, sq_y + sq_size - 1],
            fill=colors[spec.stage_color],
        )
        stage_text_color = ink if spec.stage_color == "valid-green" else civic_blue
        draw.text(
            (MARGIN_X + sq_size + 12, stage_baseline),
            spec.stage_label,
            font=stage_font,
            fill=stage_text_color,
            anchor="ls",
        )

    out = io.BytesIO()
    im.save(out, format="PNG", optimize=True)
    return out.getvalue()


def same_pixels(committed: bytes, rendered: bytes) -> bool:
    """True when two PNG files decode to the same image.

    The compressed bytes depend on the zlib build inside Pillow, which differs between operating
    systems and processor types. The decoded pixels do not, so they are what --check compares.
    """
    try:
        with Image.open(io.BytesIO(committed)) as a, Image.open(io.BytesIO(rendered)) as b:
            return a.size == b.size and a.mode == b.mode and a.tobytes() == b.tobytes()
    except (OSError, ValueError):
        return False


def main() -> int:
    parser = argparse.ArgumentParser(description="Build or verify 1200x630 Labor Ethics social share PNGs.")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--write", action="store_true", help="Write PNG files to public/og/ (default)")
    group.add_argument("--check", action="store_true", help="Verify public/og/*.png match deterministic output")
    group.add_argument("--render-campaign", action="store_true", help="Render a single live-state campaign card")
    parser.add_argument("--state", help="Full state/region name for --render-campaign (e.g. 'Ohio')")
    parser.add_argument("--abbr", help="Two-letter postal abbreviation for --render-campaign (e.g. 'OH')")
    parser.add_argument("--title", help="Campaign title for --render-campaign (e.g. 'Human Review First')")
    parser.add_argument("--deck", help="One- or two-line subtitle for --render-campaign")
    parser.add_argument("--path", help="Footer canonical path for --render-campaign (e.g. 'oh.laborethics.org/human-review-first')")
    parser.add_argument("--out", help="Output PNG file path for --render-campaign")
    args = parser.parse_args()

    colors = load_tokens()
    vault = FontVault(FONTS_DIR)
    le_mark = render_le_mark(42, colors)

    if args.render_campaign:
        required = ("state", "abbr", "title", "deck", "path", "out")
        missing = [f"--{name}" for name in required if not getattr(args, name)]
        if missing:
            parser.error(f"--render-campaign requires {', '.join(missing)}")
        out_path = Path(args.out).resolve()
        spec = make_campaign_spec(
            filename=out_path.name,
            state_name=args.state,
            abbr=args.abbr,
            title=args.title,
            deck=args.deck,
            footer_path=args.path,
        )
        png_bytes = render_card(spec, colors, vault, le_mark)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(png_bytes)
        print(f"WROTE   {out_path} ({len(png_bytes):,} bytes)")
        return 0

    check_only = args.check
    catalog_items = load_catalog()
    specs = build_card_specs(catalog_items)
    expected_filenames = {spec.filename for spec in specs}

    if not check_only:
        OG_DIR.mkdir(parents=True, exist_ok=True)

    mismatches: list[str] = []
    for spec in specs:
        png_bytes = render_card(spec, colors, vault, le_mark)
        out_path = OG_DIR / spec.filename
        rel = out_path.relative_to(ROOT)
        committed = out_path.read_bytes() if out_path.is_file() else None
        if check_only:
            if committed is None:
                mismatches.append(f"MISSING {rel}")
            elif committed == png_bytes:
                print(f"OK      {rel} ({len(png_bytes):,} bytes)")
            elif same_pixels(committed, png_bytes):
                print(f"OK      {rel} (same pixels; this machine compresses the PNG differently)")
            else:
                mismatches.append(f"DRIFT   {rel}")
        elif committed is not None and committed != png_bytes and same_pixels(committed, png_bytes):
            # Leave the committed file alone, so a rebuild on another machine changes nothing in git.
            print(f"KEPT    {rel} (same pixels)")
        else:
            out_path.write_bytes(png_bytes)
            print(f"WROTE   {rel} ({len(png_bytes):,} bytes)")

    if OG_DIR.is_dir():
        for existing_path in sorted(OG_DIR.glob("*.png")):
            if existing_path.name in expected_filenames:
                continue
            rel = existing_path.relative_to(ROOT)
            if check_only:
                mismatches.append(f"STALE   {rel}")
            else:
                existing_path.unlink()
                print(f"REMOVED {rel}")

    if mismatches:
        for msg in mismatches:
            print(msg, file=sys.stderr)
        print("Run `python3 scripts/build_social_cards.py --write` to update public/og/*.png.", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
