#!/usr/bin/env python3
"""Render repository documentation SVGs using real brand font outlines.

GitHub strips @font-face CSS from README/docs SVGs, so text rendered via <text>
falls back to generic system fonts. This script reads the repository's WOFF2
brand fonts (Barlow Condensed, Public Sans, JetBrains Mono) with fontTools,
applies GPOS kerning + hmtx advances, and writes compact vector <path> outlines.
"""

from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = Path(__file__).resolve().parent.parent
FONTS_DIR = ROOT / "public" / "fonts"
OUT_DIR = ROOT / "docs" / "assets"


class FontFace:
    """Loads a WOFF2 font and extracts glyph outlines and GPOS pair kerning."""

    def __init__(self, filename: str) -> None:
        self.tt = TTFont(FONTS_DIR / filename)
        self.upm = self.tt["head"].unitsPerEm
        self.cmap = self.tt.getBestCmap()
        self.hmtx = self.tt["hmtx"].metrics
        self.glyph_set = self.tt.getGlyphSet()
        self.kern = self._extract_kern_table()

    def _extract_kern_table(self) -> dict[tuple[str, str], int]:
        pairs: dict[tuple[str, str], int] = {}
        if "GPOS" not in self.tt:
            return pairs
        gpos = self.tt["GPOS"].table
        if not gpos.FeatureList or not gpos.LookupList:
            return pairs

        kern_indices: set[int] = set()
        for feat in gpos.FeatureList.FeatureRecord:
            if feat.FeatureTag == "kern":
                kern_indices.update(feat.Feature.LookupListIndex)

        for idx in sorted(kern_indices):
            lookup = gpos.LookupList.Lookup[idx]
            for sub in lookup.SubTable:
                if lookup.LookupType == 9:
                    if sub.ExtensionLookupType != 2:
                        continue
                    sub = sub.ExtSubTable
                elif lookup.LookupType != 2:
                    continue

                if sub.Format == 1:
                    for g1, pair_set in zip(sub.Coverage.glyphs, sub.PairSet):
                        for pvr in pair_set.PairValueRecord:
                            if pvr.Value1 and pvr.Value1.XAdvance:
                                pairs[(g1, pvr.SecondGlyph)] = int(pvr.Value1.XAdvance)
                elif sub.Format == 2:
                    c1_map = sub.ClassDef1.classDefs
                    c2_map = sub.ClassDef2.classDefs
                    cov_glyphs = sub.Coverage.glyphs
                    by_c2: dict[int, list[str]] = {}
                    for g, c in c2_map.items():
                        by_c2.setdefault(c, []).append(g)
                    for g1 in cov_glyphs:
                        c1 = c1_map.get(g1, 0)
                        if c1 >= len(sub.Class1Record):
                            continue
                        rec1 = sub.Class1Record[c1]
                        for c2, rec2 in enumerate(rec1.Class2Record):
                            val = rec2.Value1.XAdvance if rec2.Value1 else 0
                            if not val:
                                continue
                            for g2 in by_c2.get(c2, ()):
                                pairs.setdefault((g1, g2), int(val))
        return pairs

    def glyph_name(self, ch: str) -> str:
        code = ord(ch)
        if code in self.cmap:
            return self.cmap[code]
        # ASCII fallback for middle dot if missing in subset
        if ch == "·" and ord("-") in self.cmap:
            return self.cmap[ord("-")]
        return ".notdef"

    def measure_units(self, text: str, letter_spacing_px: float, font_size: float) -> float:
        extra_units = (letter_spacing_px / font_size) * self.upm if letter_spacing_px else 0.0
        total = 0.0
        prev_g = None
        for i, ch in enumerate(text):
            g = self.glyph_name(ch)
            if prev_g is not None:
                total += self.kern.get((prev_g, g), 0)
            total += self.hmtx[g][0]
            if i + 1 < len(text):
                total += extra_units
            prev_g = g
        return total

    def text_path(
        self,
        text: str,
        x: float,
        baseline_y: float,
        font_size: float,
        fill: str,
        letter_spacing: float = 0.0,
        align: str = "left",
    ) -> str:
        scale = font_size / self.upm
        extra_units = (letter_spacing / font_size) * self.upm if letter_spacing else 0.0
        total_units = self.measure_units(text, letter_spacing, font_size)

        if align == "right":
            gx = x - total_units * scale
        elif align == "center":
            gx = x - (total_units * scale) / 2.0
        else:
            gx = x

        svg_pen = SVGPathPen(self.glyph_set)
        cursor = 0.0
        prev_g = None
        for ch in text:
            g = self.glyph_name(ch)
            if prev_g is not None:
                cursor += self.kern.get((prev_g, g), 0)
            t_pen = TransformPen(svg_pen, (1, 0, 0, 1, round(cursor), 0))
            self.glyph_set[g].draw(t_pen)
            cursor += self.hmtx[g][0] + extra_units
            prev_g = g

        d = svg_pen.getCommands()
        return (
            f'<g fill="{fill}" transform="translate({gx:.1f},{baseline_y:.1f}) '
            f'scale({scale:.5f},{-scale:.5f})">\n'
            f'    <path d="{d}"/>\n'
            f'  </g>'
        )


def load_fonts() -> dict[str, FontFace]:
    return {
        "display_800": FontFace("barlow-condensed-1.woff2"),
        "display_700": FontFace("barlow-condensed-0.woff2"),
        "body_600": FontFace("public-sans-normal-1.woff2"),
        "body_400": FontFace("public-sans-normal-0.woff2"),
        "mono_700": FontFace("jetbrains-mono-1.woff2"),
    }


def build_banner(fonts: dict[str, FontFace]) -> str:
    headline = fonts["display_800"].text_path(
        "LABOR ETHICS",
        x=218,
        baseline_y=96,
        font_size=82,
        fill="#11161F",
        letter_spacing=0.6,
    )
    subtitle = fonts["body_600"].text_path(
        "Practical campaigns for fair hiring and work.",
        x=220,
        baseline_y=134,
        font_size=24,
        fill="#1E2736",
    )
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 176" width="1200" height="176" role="img" aria-label="Labor Ethics — Practical campaigns for fair hiring and work.">
  <title>Labor Ethics</title>
  <rect x="2" y="2" width="1196" height="172" fill="#F4C430" stroke="#11161F" stroke-width="4"/>
  <rect x="2" y="2" width="172" height="172" fill="#11161F"/>
  <line x1="174" y1="2" x2="174" y2="174" stroke="#11161F" stroke-width="4"/>
  <g transform="translate(30, 30) scale(1.16)">
    <path d="M11 11H23V77H89V89H11Z" fill="#FFFFFF"/>
    <path d="M33 11H89V23H45V33H89V45H45V55H89V67H33Z" fill="#F4C430"/>
  </g>
  {headline}
  {subtitle}
</svg>
'''


def build_architecture(fonts: dict[str, FontFace]) -> str:
    d8 = fonts["display_800"]
    b6 = fonts["body_600"]
    b4 = fonts["body_400"]
    m7 = fonts["mono_700"]

    parts = [
        d8.text_path("THREE-LAYER ARCHITECTURE", 24, 33, 24, "#FFFFFF", letter_spacing=0.8),
        # Card 1
        d8.text_path("01 · PLATFORM [MIT]", 40, 86, 19, "#FFFFFF", letter_spacing=0.6),
        b6.text_path("Website & Lookup Engine", 40, 120, 17, "#11161F"),
        b4.text_path("Accessible UI, lookup & optional backend", 40, 144, 14, "#364152"),
        m7.text_path("public/ · firestore.rules", 40, 167, 12.5, "#184A66"),
        # Card 2
        d8.text_path("02 · REGION PACK [MIT]", 446, 86, 19, "#FFFFFF", letter_spacing=0.6),
        b6.text_path("State or City Directory", 446, 120, 17, "#11161F"),
        b4.text_path("District rules, labels & portal links", 446, 144, 14, "#364152"),
        m7.text_path("regions/us-ny.config.json", 446, 167, 12.5, "#184A66"),
        # Card 3
        d8.text_path("03 · CAMPAIGN BRIEF [CC0]", 852, 86, 19, "#FFFFFF", letter_spacing=0.6),
        b6.text_path("Issue & Action Copy", 852, 120, 17, "#11161F"),
        b4.text_path("Public-domain demands & citations", 852, 144, 14, "#364152"),
        m7.text_path("campaigns/<slug>/campaign.json", 852, 167, 12.5, "#184A66"),
        # Bottom Result Bar
        d8.text_path("INDEPENDENT CAMPAIGN SITE", 42, 228, 22, "#11161F", letter_spacing=0.6),
        b6.text_path("Static HTML or your own Firebase project", 1158, 226, 15.5, "#1E2736", align="right"),
    ]
    text_blocks = "\n  ".join(parts)

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 264" width="1200" height="264" role="img" aria-label="Three-layer system architecture: Platform, Region Pack, and Campaign Brief combine into an independent campaign site.">
  <title>Three-Layer Architecture</title>
  <rect x="2" y="2" width="1196" height="260" fill="#EDF2F7" stroke="#11161F" stroke-width="4"/>
  <rect x="2" y="2" width="1196" height="44" fill="#11161F"/>

  <rect x="24" y="64" width="340" height="116" fill="#FFFFFF" stroke="#11161F" stroke-width="2"/>
  <rect x="24" y="64" width="340" height="32" fill="#11161F"/>

  <line x1="368" y1="122" x2="414" y2="122" stroke="#184A66" stroke-width="3"/>
  <polygon points="414,115 427,122 414,129" fill="#184A66"/>

  <rect x="430" y="64" width="340" height="116" fill="#FFFFFF" stroke="#11161F" stroke-width="2"/>
  <rect x="430" y="64" width="340" height="32" fill="#184A66"/>

  <line x1="774" y1="122" x2="820" y2="122" stroke="#184A66" stroke-width="3"/>
  <polygon points="820,115 833,122 820,129" fill="#184A66"/>

  <rect x="836" y="64" width="340" height="116" fill="#FFFFFF" stroke="#11161F" stroke-width="2"/>
  <rect x="836" y="64" width="340" height="32" fill="#146C3B"/>

  <line x1="194" y1="180" x2="194" y2="200" stroke="#11161F" stroke-width="2"/>
  <line x1="600" y1="180" x2="600" y2="200" stroke="#11161F" stroke-width="2"/>
  <line x1="1006" y1="180" x2="1006" y2="200" stroke="#11161F" stroke-width="2"/>

  <rect x="24" y="200" width="1152" height="42" fill="#F4C430" stroke="#11161F" stroke-width="2"/>
  {text_blocks}
</svg>
'''


def build_deploy_modes(fonts: dict[str, FontFace]) -> str:
    d8 = fonts["display_800"]
    b6 = fonts["body_600"]
    b4 = fonts["body_400"]

    parts = [
        d8.text_path("DEPLOYMENT MODES", 24, 33, 24, "#FFFFFF", letter_spacing=0.8),
        # Left Card: Static
        d8.text_path("STATIC · NO DATABASE", 42, 87, 21, "#FFFFFF", letter_spacing=0.6),
        b6.text_path("Best for:", 42, 128, 15, "#11161F"),
        b4.text_path("Organizations avoiding custody of personal data", 122, 128, 15, "#364152"),
        b6.text_path("Hosting:", 42, 160, 15, "#11161F"),
        b4.text_path("GitHub Pages, Netlify, Cloudflare Pages, or S3", 122, 160, 15, "#364152"),
        b6.text_path("Data:", 42, 192, 15, "#11161F"),
        b4.text_path("Zero supporter records stored", 122, 192, 15, "#364152"),
        # Right Card: Firebase
        d8.text_path("FIREBASE · OPTIONAL BACKEND", 630, 87, 21, "#FFFFFF", letter_spacing=0.6),
        b6.text_path("Best for:", 630, 128, 15, "#11161F"),
        b4.text_path("Coalitions collecting signed petitions", 710, 128, 15, "#364152"),
        b6.text_path("Hosting:", 630, 160, 15, "#11161F"),
        b4.text_path("Your own Firebase Hosting, Firestore & Storage", 710, 160, 15, "#364152"),
        b6.text_path("Data:", 630, 192, 15, "#11161F"),
        b4.text_path("Locked-down Firestore & Storage rules included", 710, 192, 15, "#364152"),
    ]
    text_blocks = "\n  ".join(parts)

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 236" width="1200" height="236" role="img" aria-label="Deployment Modes: Static No-Database vs Optional Firebase Backend">
  <title>Deployment Modes</title>
  <rect x="2" y="2" width="1196" height="232" fill="#EDF2F7" stroke="#11161F" stroke-width="4"/>
  <rect x="2" y="2" width="1196" height="44" fill="#11161F"/>

  <rect x="24" y="62" width="564" height="150" fill="#FFFFFF" stroke="#11161F" stroke-width="2"/>
  <rect x="24" y="62" width="564" height="36" fill="#146C3B"/>

  <rect x="612" y="62" width="564" height="150" fill="#FFFFFF" stroke="#11161F" stroke-width="2"/>
  <rect x="612" y="62" width="564" height="36" fill="#184A66"/>
  {text_blocks}
</svg>
'''


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    fonts = load_fonts()
    outputs = {
        "banner.svg": build_banner(fonts),
        "architecture.svg": build_architecture(fonts),
        "deploy-modes.svg": build_deploy_modes(fonts),
    }
    for name, content in outputs.items():
        path = OUT_DIR / name
        path.write_text(content, encoding="utf-8")
        print(f"Wrote {path.relative_to(ROOT)} ({len(content):,} bytes)")


if __name__ == "__main__":
    main()
