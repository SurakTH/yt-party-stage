#!/usr/bin/env python3
"""Generate Party Karaoke Linux app-icon.png (512x512) using pure Python stdlib.

Matches the purple-magenta squircle + golden microphone + sparkles icon from
macos/scripts/generate-icon.swift and windows/scripts/generate-icon.ps1.
"""

from __future__ import annotations

import math
import os
import struct
import sys
import zlib


def clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if v < lo else (hi if v > hi else v)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def blend(dst: list[float], r: float, g: float, b: float, a: float) -> None:
    if a <= 0.0:
        return
    a = clamp(a)
    da = dst[3]
    out_a = a + da * (1.0 - a)
    if out_a <= 1e-6:
        return
    dst[0] = (r * a + dst[0] * da * (1.0 - a)) / out_a
    dst[1] = (g * a + dst[1] * da * (1.0 - a)) / out_a
    dst[2] = (b * a + dst[2] * da * (1.0 - a)) / out_a
    dst[3] = out_a


def sd_rounded_box(px: float, py: float, cx: float, cy: float, hw: float, hh: float, r: float) -> float:
    dx = abs(px - cx) - (hw - r)
    dy = abs(py - cy) - (hh - r)
    outside = math.hypot(max(dx, 0.0), max(dy, 0.0))
    inside = min(max(dx, dy), 0.0)
    return outside + inside - r


def sd_segment(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    pax, pay = px - ax, py - ay
    bax, bay = bx - ax, by - ay
    denom = bax * bax + bay * bay
    h = clamp((pax * bax + pay * bay) / denom) if denom > 0 else 0.0
    return math.hypot(pax - bax * h, pay - bay * h)


def sd_sparkle(px: float, py: float, cx: float, cy: float, radius: float) -> float:
    # 4-point star approximated cleanly with concave astroid-like distance
    x = abs(px - cx) / radius
    y = abs(py - cy) / radius
    k = 0.24
    # Distance to segment (0, 1) -> (k, k) and (k, k) -> (1, 0)
    d1 = sd_segment(x, y, 0.0, 1.0, k, k)
    d2 = sd_segment(x, y, k, k, 1.0, 0.0)
    d = min(d1, d2)
    # Inside check via cross product against (0,1)->(k,k) and (k,k)->(1,0)
    # Above line1: x + y/k? Easier: polygon line y = ((k - 1)/k)*x + 1 and y = (k/(k - 1))*(x - 1)
    inside = (x + y <= 1.0) and (
        (y <= 1.0 - ((1.0 - k) / k) * x) or (x <= 1.0 - ((1.0 - k) / k) * y)
    )
    return (-d if inside else d) * radius


def sd_cradle_arc(px: float, py: float, cx: float, cy: float, radius: float) -> float:
    # Bottom semicircular arc from 5 deg to 175 deg (y grows downward)
    dx = px - cx
    dy = py - cy
    ang = math.degrees(math.atan2(dy, dx))
    if 5.0 <= ang <= 175.0:
        return abs(math.hypot(dx, dy) - radius)
    a1 = math.radians(5.0)
    a2 = math.radians(175.0)
    d1 = math.hypot(px - (cx + radius * math.cos(a1)), py - (cy + radius * math.sin(a1)))
    d2 = math.hypot(px - (cx + radius * math.cos(a2)), py - (cy + radius * math.sin(a2)))
    return min(d1, d2)


def render_icon(size: int = 512) -> bytes:
    scale = 1024.0 / size
    aa = max(1.0, scale * 0.9)
    raw = bytearray()

    for y in range(size):
        raw.append(0)  # PNG filter type 0 (None)
        py = (y + 0.5) * scale
        for x in range(size):
            px = (x + 0.5) * scale
            px_col = [0.0, 0.0, 0.0, 0.0]

            # 1. Rounded squircle background (48..976, radius 210)
            d_bg = sd_rounded_box(px, py, 512.0, 512.0, 464.0, 464.0, 210.0)
            bg_alpha = clamp(0.5 - d_bg / aa)
            if bg_alpha > 0.0:
                t = clamp(((px - 48.0) + (py - 48.0)) / (928.0 * 2.0))
                if t < 0.5:
                    lt = t * 2.0
                    br = lerp(20 / 255.0, 64 / 255.0, lt)
                    bg = lerp(15 / 255.0, 23 / 255.0, lt)
                    bb = lerp(56 / 255.0, 107 / 255.0, lt)
                else:
                    lt = (t - 0.5) * 2.0
                    br = lerp(64 / 255.0, 122 / 255.0, lt)
                    bg = lerp(23 / 255.0, 36 / 255.0, lt)
                    bb = lerp(107 / 255.0, 122 / 255.0, lt)
                blend(px_col, br, bg, bb, bg_alpha)

                # Warm gold radial glow inside background
                glow_d = math.hypot(px - 512.0, py - 522.0) / 412.0
                if glow_d < 1.0:
                    gt = (1.0 - glow_d) ** 1.6
                    gr = lerp(1.0, 1.0, gt)
                    gg = lerp(140 / 255.0, 209 / 255.0, gt)
                    gb = lerp(51 / 255.0, 76 / 255.0, gt)
                    blend(px_col, gr, gg, gb, gt * (125 / 255.0) * bg_alpha)

            # 2. Subtle gold border (stroke 14px)
            d_border = abs(d_bg) - 7.0
            border_alpha = clamp(0.5 - d_border / aa) * (125 / 255.0)
            blend(px_col, 1.0, 219 / 255.0, 115 / 255.0, border_alpha)

            # 3. Microphone capsule (422, 290, 180x300, radius 90)
            d_mic = sd_rounded_box(px, py, 512.0, 440.0, 90.0, 150.0, 90.0)
            mic_alpha = clamp(0.5 - d_mic / aa)
            if mic_alpha > 0.0:
                mt = clamp((py - 290.0) / 300.0)
                mr = lerp(1.0, 250 / 255.0, mt)
                mg = lerp(245 / 255.0, 199 / 255.0, mt)
                mb = lerp(204 / 255.0, 66 / 255.0, mt)
                blend(px_col, mr, mg, mb, mic_alpha)

                # Grille lines inside capsule
                d_grille = min(
                    sd_segment(px, py, 456.0, gy, 568.0, gy)
                    for gy in (365.0, 405.0, 445.0, 485.0)
                ) - 5.0
                grille_alpha = clamp(0.5 - d_grille / aa) * (95 / 255.0) * mic_alpha
                blend(px_col, 56 / 255.0, 25 / 255.0, 87 / 255.0, grille_alpha)

            # 4. Microphone cradle arc + stem + base (stroke 28px)
            d_stand = min(
                sd_cradle_arc(px, py, 512.0, 498.0, 138.0),
                sd_segment(px, py, 512.0, 636.0, 512.0, 748.0),
                sd_segment(px, py, 398.0, 748.0, 626.0, 748.0),
            ) - 14.0
            stand_alpha = clamp(0.5 - d_stand / aa) * (245 / 255.0)
            blend(px_col, 1.0, 1.0, 1.0, stand_alpha)

            # 5. Festive sparkles
            for cx, cy, rad, col, alpha_mul in (
                (742.0, 295.0, 56.0, (1.0, 224 / 255.0, 112 / 255.0), 240 / 255.0),
                (278.0, 360.0, 38.0, (1.0, 1.0, 1.0), 225 / 255.0),
                (760.0, 650.0, 34.0, (1.0, 198 / 255.0, 92 / 255.0), 210 / 255.0),
            ):
                d_sp = sd_sparkle(px, py, cx, cy, rad)
                sp_alpha = clamp(0.5 - d_sp / aa) * alpha_mul
                blend(px_col, col[0], col[1], col[2], sp_alpha)

            raw.extend((
                int(round(clamp(px_col[0]) * 255)),
                int(round(clamp(px_col[1]) * 255)),
                int(round(clamp(px_col[2]) * 255)),
                int(round(clamp(px_col[3]) * 255)),
            ))

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def main() -> int:
    default_out = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "..",
        "src",
        "PartyKaraokeController",
        "Resources",
        "app-icon.png",
    )
    out_path = sys.argv[1] if len(sys.argv) > 1 else default_out
    size = int(sys.argv[2]) if len(sys.argv) > 2 else 512
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    png_bytes = render_icon(size)
    with open(out_path, "wb") as f:
        f.write(png_bytes)
    print(f"Generated icon: {out_path} ({len(png_bytes)} bytes, {size}x{size})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
