"""
补几笔：把立绘里残留的"封闭白底"小块挖成透明。

白底抠图时，被头发/裙摆完全围住的白块 flood fill 进不去，会留下白斑。
这里从指定的种子点做一次小容差 flood fill，把连通的白块变透明。

用法：
    python scripts/punch_holes.py public/characters/fish.webp --points "75,375;27,430"
"""
from __future__ import annotations

import argparse

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SENTINEL = (255, 0, 255)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--points", required=True, help="种子点 x,y;x,y;...")
    ap.add_argument("--tolerance", type=int, default=14)
    args = ap.parse_args()

    points = [tuple(int(v) for v in p.split(",")) for p in args.points.split(";") if p.strip()]

    img = Image.open(args.image).convert("RGBA")
    rgb = img.convert("RGB")
    before = np.array(img)[:, :, 3].copy()

    for x, y in points:
        r, g, b = rgb.getpixel((x, y))
        if min(r, g, b) < 200:
            print(f"skip ({x},{y}): 不是白色 ({r},{g},{b})")
            continue
        ImageDraw.floodfill(rgb, (x, y), SENTINEL, thresh=args.tolerance)

    arr = np.array(rgb)
    hole = (arr[:, :, 0] == 255) & (arr[:, :, 1] == 0) & (arr[:, :, 2] == 255)
    if not hole.any():
        print("没有挖到任何像素")
        return

    rgba = np.array(img)
    rgba[hole, 3] = 0

    alpha = Image.fromarray(rgba[:, :, 3])
    alpha = alpha.filter(ImageFilter.GaussianBlur(0.45))
    rgba[:, :, 3] = np.array(alpha)

    out = Image.fromarray(rgba)
    out.save(args.image, "WEBP", quality=92, method=6)

    after = np.array(out)[:, :, 3]
    print(f"punched {int(hole.sum())} px, alpha changed {int((before != after).sum())} px -> {args.image}")


if __name__ == "__main__":
    main()
