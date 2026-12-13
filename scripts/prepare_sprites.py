"""
把参考立绘处理成游戏用的透明底 WebP。

用法：
    python scripts/prepare_sprites.py <源图> <输出名> [--crop x0,y0,x1,y1] [--height 720]

处理步骤：白底 flood fill 去背 → 去掉 1px 白边 → 轻微羽化 → 裁到内容框 → 等比缩放到指定高度。
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = Path(__file__).resolve().parent.parent / "src" / "assets" / "characters"


def cutout(img: Image.Image, tol: int = 30) -> Image.Image:
    img = img.convert("RGBA")
    w, h = img.size
    rgb = img.convert("RGB")
    buf = rgb.copy()
    draw = ImageDraw.Draw(buf)

    border = []
    for x in range(w):
        border.append((x, 0))
        border.append((x, h - 1))
    for y in range(h):
        border.append((0, y))
        border.append((w - 1, y))

    for seed in border:
        r, g, b = buf.getpixel(seed)
        if r > 200 and g > 200 and b > 200:
            ImageDraw.floodfill(buf, seed, (255, 0, 255), thresh=tol)

    arr = np.array(buf)
    bg = (arr[:, :, 0] == 255) & (arr[:, :, 1] == 0) & (arr[:, :, 2] == 255)
    rgba = np.array(img)
    rgba[bg, 3] = 0

    alpha = Image.fromarray(rgba[:, :, 3])
    # 吃掉 1px 白边，再轻微羽化，边缘不会糊成一圈白
    alpha = alpha.filter(ImageFilter.MinFilter(3))
    alpha = alpha.filter(ImageFilter.GaussianBlur(0.6))
    rgba[:, :, 3] = np.array(alpha)
    return Image.fromarray(rgba)


def trim(img: Image.Image, pad: int = 6) -> Image.Image:
    bbox = img.getchannel("A").getbbox()
    if not bbox:
        return img
    x0, y0, x1, y1 = bbox
    x0 = max(0, x0 - pad)
    y0 = max(0, y0 - pad)
    x1 = min(img.width, x1 + pad)
    y1 = min(img.height, y1 + pad)
    return img.crop((x0, y0, x1, y1))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("source")
    ap.add_argument("name", help="输出文件名（不含扩展名）")
    ap.add_argument("--crop", help="x0,y0,x1,y1")
    ap.add_argument("--height", type=int, default=760)
    ap.add_argument("--pad", type=int, default=6)
    args = ap.parse_args()

    img = Image.open(args.source)
    print("source", img.size, img.mode)
    if args.crop:
        box = tuple(int(v) for v in args.crop.split(","))
        img = img.crop(box)
        print("cropped", img.size)

    cut = trim(cutout(img), args.pad)
    print("trimmed", cut.size)

    scale = args.height / cut.height
    size = (max(1, round(cut.width * scale)), args.height)
    out = cut.resize(size, Image.LANCZOS)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    path = OUT_DIR / f"{args.name}.webp"
    out.save(path, "WEBP", quality=92, method=6)
    print("saved", path, out.size, f"{path.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
