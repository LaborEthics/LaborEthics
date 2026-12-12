#!/usr/bin/env python3
"""Export raster favicons, Apple touch icon, and PWA icons from the Labor Ethics LE logo geometry.

Matches public/logo.svg (100x100 grid, #11161F ground, #FFFFFF L, #F4C430 E, 12:10 stroke-to-gap ratio).
Uses pixel-snapped grids at 16x16 and 32x32 so tiny browser-tab icons stay razor-sharp with zero blur.
"""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"

INK = (17, 22, 31, 255)       # #11161F (--ink-black)
YELLOW = (244, 196, 48, 255)  # #F4C430 (--notice-yellow)
WHITE = (255, 255, 255, 255)  # #FFFFFF (--paper-white)


def render_snapped(size: int, pad: int, stroke: int, gap: int) -> Image.Image:
    inner = size - 2 * pad
    e_size = inner - stroke - gap
    assert e_size == 3 * stroke + 2 * gap, "Snapped grid must satisfy inner = 4*stroke + 3*gap"

    im = Image.new("RGBA", (size, size), INK)
    d = ImageDraw.Draw(im)

    # Outer L
    d.rectangle([pad, pad, pad + stroke - 1, pad + inner - 1], fill=WHITE)
    d.rectangle([pad, pad + inner - stroke, pad + inner - 1, pad + inner - 1], fill=WHITE)

    # Nested E
    ex, ey = pad + stroke + gap, pad
    d.rectangle([ex, ey, ex + stroke - 1, ey + e_size - 1], fill=YELLOW)
    d.rectangle([ex, ey, ex + e_size - 1, ey + stroke - 1], fill=YELLOW)
    d.rectangle([ex, ey + stroke + gap, ex + e_size - 1, ey + 2 * stroke + gap - 1], fill=YELLOW)
    d.rectangle([ex, ey + e_size - stroke, ex + e_size - 1, ey + e_size - 1], fill=YELLOW)
    return im


def render_supersampled(size: int, pad_frac: float = 0.11, ss: int = 16) -> Image.Image:
    w = size * ss
    im = Image.new("RGBA", (w, w), INK)
    d = ImageDraw.Draw(im)

    pad = pad_frac * w
    inner = w - 2 * pad
    stroke = inner * (12.0 / 78.0)
    gap = inner * (10.0 / 78.0)
    e_size = inner * (56.0 / 78.0)

    def rect(x: float, y: float, rw: float, rh: float, color: tuple[int, int, int, int]) -> None:
        d.rectangle([round(x), round(y), round(x + rw) - 1, round(y + rh) - 1], fill=color)

    # Outer L (#FFFFFF)
    rect(pad, pad, stroke, inner, WHITE)
    rect(pad, pad + inner - stroke, inner, stroke, WHITE)

    # Nested E (#F4C430)
    ex, ey = pad + stroke + gap, pad
    rect(ex, ey, stroke, e_size, YELLOW)
    rect(ex, ey, e_size, stroke, YELLOW)
    rect(ex, ey + stroke + gap, e_size, stroke, YELLOW)
    rect(ex, ey + e_size - stroke, e_size, stroke, YELLOW)

    return im.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    im16 = render_snapped(16, pad=1, stroke=2, gap=2)
    im32 = render_snapped(32, pad=2, stroke=4, gap=4)
    im48 = render_supersampled(48, pad_frac=0.11)
    im180 = render_supersampled(180, pad_frac=0.13)
    im192 = render_supersampled(192, pad_frac=0.11)
    im512 = render_supersampled(512, pad_frac=0.11)
    im512_maskable = render_supersampled(512, pad_frac=0.24)

    png_outputs = [
        ("favicon-16x16.png", im16),
        ("favicon-32x32.png", im32),
        ("favicon-48x48.png", im48),
        ("apple-touch-icon.png", im180),
        ("icon-192.png", im192),
        ("icon-512.png", im512),
        ("icon-maskable-512.png", im512_maskable),
    ]

    for name, img in png_outputs:
        path = PUBLIC / name
        img.convert("RGB").save(path, format="PNG", optimize=True)
        print(f"Wrote {path.relative_to(ROOT)} ({img.width}x{img.height}, {path.stat().st_size} bytes)")

    # Multi-size favicon.ico (48, 32, 16) using our exact pixel-snapped small frames
    ico_path = PUBLIC / "favicon.ico"
    im48.save(ico_path, format="ICO", append_images=[im32, im16])
    print(f"Wrote {ico_path.relative_to(ROOT)} (16/32/48, {ico_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
