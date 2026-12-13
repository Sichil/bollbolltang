"""
找出立绘里"被围住的白块"（白底抠图漏掉的部分），出一张带编号的预览图。
用法：python scripts/find_holes.py public/characters/gpt.webp [--min 120] [--out docs/_holes_gpt.png]
"""
from __future__ import annotations

import argparse
from collections import deque

import numpy as np
from PIL import Image, ImageDraw


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--min", type=int, default=120)
    ap.add_argument("--out", default=None)
    args = ap.parse_args()

    img = Image.open(args.image).convert("RGBA")
    w, h = img.size
    a = np.array(img)
    white = (a[:, :, 0] >= 246) & (a[:, :, 1] >= 246) & (a[:, :, 2] >= 246) & (a[:, :, 3] > 200)

    seen = np.zeros((h, w), bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if white[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if white[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and white[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))

    inner = white & ~seen
    comps = []
    seen2 = np.zeros((h, w), bool)
    for y in range(h):
        for x in range(w):
            if not inner[y, x] or seen2[y, x]:
                continue
            q = deque([(y, x)])
            seen2[y, x] = True
            pts = []
            while q:
                cy, cx = q.popleft()
                pts.append((cy, cx))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < h and 0 <= nx < w and inner[ny, nx] and not seen2[ny, nx]:
                        seen2[ny, nx] = True
                        q.append((ny, nx))
            if len(pts) >= args.min:
                ys = [p[0] for p in pts]
                xs = [p[1] for p in pts]
                comps.append((len(pts), min(xs), min(ys), max(xs), max(ys)))

    comps.sort(key=lambda c: -c[0])
    bg = Image.new("RGBA", img.size, (0, 220, 60, 255))
    bg.alpha_composite(img)
    d = ImageDraw.Draw(bg)
    for i, (area, x0, y0, x1, y1) in enumerate(comps[:16], start=1):
        d.rectangle([x0 - 2, y0 - 2, x1 + 2, y1 + 2], outline=(255, 0, 0), width=2)
        d.text((x0 + 2, max(0, y0 - 14)), str(i), fill=(255, 0, 0))
        print(i, "area", area, "box", (x0, y0, x1, y1), "center", ((x0 + x1) // 2, (y0 + y1) // 2))

    out = args.out or "docs/_holes.png"
    bg.convert("RGB").save(out)
    print("saved", out)


if __name__ == "__main__":
    main()
