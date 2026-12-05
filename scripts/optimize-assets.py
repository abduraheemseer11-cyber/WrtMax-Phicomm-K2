#!/usr/bin/env python3
"""Rebuild logo.png (< 18 KB) and favicon.png (< 5 KB) from assets/wrtmax-logo-original.png.

usage: scripts/optimize-assets.py      (needs Pillow; the committed files are already optimised)
"""
import os
import sys

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "wrtmax-logo-original.png")
DST = os.path.join(ROOT, "files", "www", "luci-static", "wrtmax")


def build(rgb, size, colors, out):
    im = rgb.resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    q = im.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    q.putalpha(mask)
    q.quantize(colors=colors, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(out, optimize=True)
    return os.path.getsize(out)


def main():
    src = Image.open(SRC).convert("RGBA")
    bg = Image.new("RGBA", src.size, (255, 255, 255, 255))
    bg.alpha_composite(src)
    rgb = bg.convert("RGB")
    os.makedirs(DST, exist_ok=True)
    for size, colors in ((256, 48), (224, 48), (192, 40), (160, 32), (128, 32)):
        n = build(rgb, size, colors, os.path.join(DST, "logo.png"))
        if n < 17500:
            print("logo.png %dx%d %d bytes" % (size, size, n))
            break
    else:
        print("could not get logo.png under 18 KB")
        return 1
    for size, colors in ((64, 24), (64, 16), (48, 16), (32, 12)):
        n = build(rgb, size, colors, os.path.join(DST, "favicon.png"))
        if n < 4800:
            print("favicon.png %dx%d %d bytes" % (size, size, n))
            return 0
    print("could not get favicon.png under 5 KB")
    return 1


if __name__ == "__main__":
    sys.exit(main())
