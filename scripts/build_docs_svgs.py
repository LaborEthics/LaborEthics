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
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FONTS_DIR = ROOT / "public" / "fonts"
OUT_DIR = ROOT / "docs" / "assets"


class FontFace:
    """Loads a WOFF2 font and extracts glyph outlines and GPOS pair kerning."""

    def __init__(self, filename: str, wght: int | None = None) -> None:
        tt = TTFont(FONTS_DIR / filename)
        if "fvar" in tt and wght is not None:
            tt = instantiateVariableFont(tt, {"wght": wght})
        self.tt = tt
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
        "body_700": FontFace("public-sans-normal-2.woff2", wght=700),
        "body_600": FontFace("public-sans-normal-1.woff2", wght=600),
        "body_400": FontFace("public-sans-normal-0.woff2", wght=400),
        "mono_700": FontFace("jetbrains-mono-1.woff2", wght=700),
    }


def fit_text_path(
    font: FontFace,
    text: str,
    x: float,
    baseline_y: float,
    font_size: float,
    fill: str,
    max_right: float,
    letter_spacing: float = 0.0,
    align: str = "left",
    pad: float = 16.0,
) -> str:
    for ch in text:
        assert font.glyph_name(ch) != ".notdef", f"Missing glyph for {ch!r} in {text!r}"
    width_px = font.measure_units(text, letter_spacing, font_size) * (font_size / font.upm)
    if align == "left":
        assert x + width_px <= max_right - pad, (
            f"Text {text!r} ({width_px:.1f}px at x={x}) exceeds {max_right - pad:.1f}px"
        )
    elif align == "right":
        assert x - width_px >= max_right + pad, (
            f"Right-aligned text {text!r} ({width_px:.1f}px at x={x}) crosses {max_right + pad:.1f}px"
        )
    return font.text_path(
        text,
        x=x,
        baseline_y=baseline_y,
        font_size=font_size,
        fill=fill,
        letter_spacing=letter_spacing,
        align=align,
    )


def build_banner(fonts: dict[str, FontFace]) -> str:
    headline = fonts["display_800"].text_path(
        "LABOR ETHICS",
        x=152,
        baseline_y=100,
        font_size=80,
        fill="#FFFFFF",
        letter_spacing=2.4,
    )
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 160" width="1200" height="160" role="img" aria-label="Labor Ethics">
  <title>Labor Ethics</title>
  <rect width="1200" height="160" fill="#11161F"/>
  <g transform="translate(37, 33)">
    <path d="M11 11H23V77H89V89H11Z" fill="#FFFFFF"/>
    <path d="M33 11H89V23H45V33H89V45H45V55H89V67H33Z" fill="#F4C430"/>
  </g>
  {headline}
</svg>
'''


def build_architecture(fonts: dict[str, FontFace]) -> str:
    d8 = fonts["display_800"]
    b7 = fonts["body_700"]
    b6 = fonts["body_600"]
    m7 = fonts["mono_700"]

    parts = [
        fit_text_path(d8, "THREE-LAYER ARCHITECTURE", 24, 41, 32, "#FFFFFF", 896, letter_spacing=0.8),
        # Card 1
        fit_text_path(d8, "01 · PLATFORM [MIT]", 40, 104, 24, "#FFFFFF", 290, letter_spacing=0.6),
        fit_text_path(b7, "Site & Lookup Engine", 40, 148, 18, "#11161F", 290),
        fit_text_path(b6, "UI, lookup & optional", 40, 176, 15.5, "#1E2736", 290),
        fit_text_path(b6, "write-only backend", 40, 198, 15.5, "#1E2736", 290),
        fit_text_path(m7, "public/ · firebase/", 40, 242, 13.5, "#11161F", 290, pad=12.0),
        # Card 2
        fit_text_path(d8, "02 · REGION PACK [MIT]", 333, 104, 24, "#FFFFFF", 583, letter_spacing=0.6),
        fit_text_path(b7, "District Directory", 333, 148, 18, "#11161F", 583),
        fit_text_path(b6, "Lawmakers, postal rules", 333, 176, 15.5, "#1E2736", 583),
        fit_text_path(b6, "& official portals", 333, 198, 15.5, "#1E2736", 583),
        fit_text_path(m7, "regions/us-ny.config.json", 333, 242, 13.5, "#11161F", 583, pad=12.0),
        # Card 3
        fit_text_path(d8, "03 · CAMPAIGN [CC0]", 626, 104, 24, "#11161F", 876, letter_spacing=0.6),
        fit_text_path(b7, "Issue & Action Copy", 626, 148, 18, "#11161F", 876),
        fit_text_path(b6, "Demands, evidence &", 626, 176, 15.5, "#1E2736", 876),
        fit_text_path(b6, "templates (CC0 1.0)", 626, 198, 15.5, "#1E2736", 876),
        fit_text_path(m7, "campaigns/<slug>/", 626, 242, 13.5, "#11161F", 876, pad=12.0),
        # Bottom Result Bar
        fit_text_path(d8, "INDEPENDENT CAMPAIGN SITE", 42, 314, 28, "#11161F", 560, letter_spacing=0.6),
        fit_text_path(b7, "Static HTML or your own Firebase", 858, 310, 16.5, "#11161F", 460, align="right"),
    ]
    text_blocks = "\n  ".join(parts)

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 356" width="900" height="356" role="img" aria-label="Three-layer system architecture: Platform, Region Pack, and Campaign combine into an independent campaign site.">
  <title>Three-Layer Architecture</title>
  <rect x="2" y="2" width="896" height="352" fill="#EDF2F7" stroke="#11161F" stroke-width="4"/>
  <rect x="2" y="2" width="896" height="56" fill="#11161F"/>

  <!-- Card 1: Platform -->
  <rect x="24" y="74" width="266" height="180" fill="#FFFFFF" stroke="#11161F" stroke-width="2"/>
  <rect x="24" y="74" width="266" height="44" fill="#11161F"/>
  <rect x="25" y="220" width="264" height="33" fill="#EDF2F7"/>
  <line x1="24" y1="220" x2="290" y2="220" stroke="#11161F" stroke-width="1.5"/>

  <!-- Arrow 1 -> 2 -->
  <line x1="292" y1="164" x2="305" y2="164" stroke="#184A66" stroke-width="4"/>
  <polygon points="303,157 316,164 303,171" fill="#184A66"/>

  <!-- Card 2: Region Pack -->
  <rect x="317" y="74" width="266" height="180" fill="#FFFFFF" stroke="#11161F" stroke-width="2"/>
  <rect x="317" y="74" width="266" height="44" fill="#184A66"/>
  <rect x="318" y="220" width="264" height="33" fill="#EDF2F7"/>
  <line x1="317" y1="220" x2="583" y2="220" stroke="#11161F" stroke-width="1.5"/>

  <!-- Arrow 2 -> 3 -->
  <line x1="585" y1="164" x2="598" y2="164" stroke="#184A66" stroke-width="4"/>
  <polygon points="596,157 609,164 596,171" fill="#184A66"/>

  <!-- Card 3: Campaign Brief -->
  <rect x="610" y="74" width="266" height="180" fill="#FFFFFF" stroke="#11161F" stroke-width="2"/>
  <rect x="610" y="74" width="266" height="44" fill="#F4C430"/>
  <line x1="610" y1="118" x2="876" y2="118" stroke="#11161F" stroke-width="2"/>
  <rect x="611" y="220" width="264" height="33" fill="#EDF2F7"/>
  <line x1="610" y1="220" x2="876" y2="220" stroke="#11161F" stroke-width="1.5"/>

  <!-- Connectors to Result Bar -->
  <line x1="157" y1="254" x2="157" y2="276" stroke="#11161F" stroke-width="3"/>
  <line x1="450" y1="254" x2="450" y2="276" stroke="#11161F" stroke-width="3"/>
  <line x1="743" y1="254" x2="743" y2="276" stroke="#11161F" stroke-width="3"/>

  <!-- Output Result Bar -->
  <rect x="24" y="276" width="852" height="56" fill="#F4C430" stroke="#11161F" stroke-width="2"/>
  {text_blocks}
</svg>
'''


def build_deploy_modes(fonts: dict[str, FontFace]) -> str:
    d8 = fonts["display_800"]
    b6 = fonts["body_600"]
    m7 = fonts["mono_700"]

    parts = [
        fit_text_path(d8, "DEPLOYMENT MODES", 24, 41, 32, "#FFFFFF", 896, letter_spacing=0.8),
        # Left Card: Static
        fit_text_path(d8, "STATIC · NO DATABASE", 44, 107, 25, "#11161F", 438, letter_spacing=0.6),
        fit_text_path(m7, "BEST FOR", 44, 147, 12.5, "#184A66", 438, letter_spacing=0.8),
        fit_text_path(b6, "Groups avoiding personal data", 44, 172, 17, "#11161F", 438),
        fit_text_path(m7, "HOSTING", 44, 213, 12.5, "#184A66", 438, letter_spacing=0.8),
        fit_text_path(b6, "GitHub Pages, Netlify, Cloudflare", 44, 238, 17, "#11161F", 438),
        fit_text_path(m7, "DATA STORED", 44, 279, 12.5, "#184A66", 438, letter_spacing=0.8),
        fit_text_path(b6, "None — zero supporter records", 44, 304, 17, "#11161F", 438),
        # Right Card: Firebase
        fit_text_path(d8, "FIREBASE · OPTIONAL BACKEND", 482, 107, 25, "#FFFFFF", 876, letter_spacing=0.6),
        fit_text_path(m7, "BEST FOR", 482, 147, 12.5, "#184A66", 876, letter_spacing=0.8),
        fit_text_path(b6, "Coalitions collecting petitions", 482, 172, 17, "#11161F", 876),
        fit_text_path(m7, "HOSTING", 482, 213, 12.5, "#184A66", 876, letter_spacing=0.8),
        fit_text_path(b6, "Your own Firebase project", 482, 238, 17, "#11161F", 876),
        fit_text_path(m7, "DATA STORED", 482, 279, 12.5, "#184A66", 876, letter_spacing=0.8),
        fit_text_path(b6, "Write-only Firestore & Storage rules", 482, 304, 17, "#11161F", 876),
    ]
    text_blocks = "\n  ".join(parts)

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 344" width="900" height="344" role="img" aria-label="Deployment Modes: Static No-Database vs Optional Firebase Backend">
  <title>Deployment Modes</title>
  <rect x="2" y="2" width="896" height="340" fill="#EDF2F7" stroke="#11161F" stroke-width="4"/>
  <rect x="2" y="2" width="896" height="56" fill="#11161F"/>

  <!-- Left Card: Static -->
  <rect x="24" y="74" width="414" height="246" fill="#FFFFFF" stroke="#11161F" stroke-width="2"/>
  <rect x="24" y="74" width="414" height="48" fill="#F4C430"/>
  <line x1="24" y1="122" x2="438" y2="122" stroke="#11161F" stroke-width="2"/>
  <line x1="44" y1="188" x2="418" y2="188" stroke="#DCE4EE" stroke-width="1.5"/>
  <line x1="44" y1="254" x2="418" y2="254" stroke="#DCE4EE" stroke-width="1.5"/>

  <!-- Right Card: Firebase -->
  <rect x="462" y="74" width="414" height="246" fill="#FFFFFF" stroke="#11161F" stroke-width="2"/>
  <rect x="462" y="74" width="414" height="48" fill="#184A66"/>
  <line x1="482" y1="188" x2="856" y2="188" stroke="#DCE4EE" stroke-width="1.5"/>
  <line x1="482" y1="254" x2="856" y2="254" stroke="#DCE4EE" stroke-width="1.5"/>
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
