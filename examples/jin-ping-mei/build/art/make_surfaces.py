#!/usr/bin/env python3
"""把 2026-12-22 那批图像生成原图做成运行资产：院门夜院四张、雨廊、灯笼／竹竿／衣袖三件抠像、册页的绫与纸，外加一条程序生成的墨边。

原图不入仓库（与 generated-art.json 的 intermediatePolicy 一致），重做时把它们放在一个目录里传进来：
    python3 examples/jin-ping-mei/build/art/make_surfaces.py <原图目录>
目录内的文件名就是下面 SRC 的值。依赖 Pillow 与 numpy。
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

UI = Path(__file__).resolve().parents[1] / "app" / "assets" / "ui"
SRC = {name: f"{name}.png" for name in ("doors_wide_dark", "doors_wide_lit", "doors_tall_dark", "doors_tall_lit", "corridor", "props", "album")}


def save(im: Image.Image, name: str, quality: int = 86) -> None:
    im.save(UI / f"{name}.webp", quality=quality, alpha_quality=92, method=6)
    print(name, im.size, (UI / f"{name}.webp").stat().st_size)


def cut_out(im: Image.Image, box: tuple[float, float, float, float], drop: tuple[float, float, float, float], name: str, height: int) -> None:
    """绿底抠像：按绿超出红蓝的量求透明度，再把溢到边上的绿压回去。drop 是框内属于隔壁那件的一块，先涂成绿底。"""
    w, h = im.size
    im = im.copy()
    im.paste((0, 255, 0), (int(drop[0] * w), int(drop[1] * h), int(drop[2] * w), int(drop[3] * h)))
    a = np.asarray(im.crop((int(box[0] * w), int(box[1] * h), int(box[2] * w), int(box[3] * h))), float)
    spill = a[..., 1] - np.maximum(a[..., 0], a[..., 2])
    alpha = np.clip(1 - (spill - 18) / 120, 0, 1)
    # 背景的绿按 (0,255,0) 从半透明的边上减掉，再把剩下的绿压到红蓝的平均以下
    al = np.maximum(alpha, 0.02)[..., None]
    rgb = np.clip((a - np.array([0, 255, 0.0]) * (1 - al)) / al, 0, 255)
    rgb[..., 1] = np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2]) * 1.02 + 2)
    mask = Image.fromarray((alpha * 255).astype("uint8")).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
    out = Image.fromarray(rgb.astype("uint8")).convert("RGBA")
    out.putalpha(mask)
    out = out.crop(mask.point(lambda v: 255 if v > 12 else 0).getbbox())
    save(out.resize((round(out.width * height / out.height), height), Image.LANCZOS), name, 88)


def ink_edge() -> None:
    """文本框上缘那道洇开的墨边：左右可以平铺的分形噪声推着一条水平的边走，全由程序生成，不用原图。"""
    w, h = 1280, 200
    rng = np.random.default_rng(1617)

    def tile(cx: int, cy: int) -> np.ndarray:
        grid = rng.random((cy + 1, cx))
        x = np.arange(w) / w * cx
        y = np.arange(h) / h * cy
        x0, y0 = x.astype(int), y.astype(int)
        fx, fy = x - x0, (y - y0)[:, None]
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        a, b = grid[y0], grid[y0 + 1]
        top = a[:, x0 % cx] * (1 - fx) + a[:, (x0 + 1) % cx] * fx
        bot = b[:, x0 % cx] * (1 - fx) + b[:, (x0 + 1) % cx] * fx
        return top * (1 - fy) + bot * fy

    n = sum(tile(6 * 2**i, 2 * 2**i) * 0.55**i for i in range(6)) / sum(0.55**i for i in range(6)) - 0.5
    y = np.arange(h)[:, None] / h
    wash = np.clip((y + n * 0.62 - 0.16) / 0.62, 0, 1)  # 大片的洇
    edge = np.clip((y + n * 0.95 - 0.5) / 0.16, 0, 1)  # 里面一道更实的墨线
    alpha = np.clip(wash**1.5 * 0.72 + edge * 0.34, 0, 1) * np.clip(y / 0.12, 0, 1)
    alpha = np.maximum(alpha, np.clip((y - 0.86) / 0.14, 0, 1))
    im = Image.new("RGBA", (w, h), (10, 11, 19, 255))
    im.putalpha(Image.fromarray((alpha * 255).astype("uint8")))
    save(im, "ink_edge", 80)


def main(src: Path) -> None:
    ink_edge()

    def load(key: str) -> Image.Image:
        return Image.open(src / SRC[key]).convert("RGB")

    for key, name in (("doors_wide_dark", "court_wide"), ("doors_wide_lit", "court_wide_lit"), ("doors_tall_dark", "court_tall"), ("doors_tall_lit", "court_tall_lit"), ("corridor", "corridor")):
        save(load(key), name)
    props = load("props")
    pole = props.copy()
    pole.paste((0, 255, 0), (int(0.5 * props.width), 0, props.width, int(0.62 * props.height)))
    cut_out(props, (0.02, 0.05, 0.29, 0.92), (0.274, 0, 0.4, 0.3), "lamp", 760)
    cut_out(pole, (0.27, 0.05, 0.60, 0.95), (0.2, 0.3, 0.285, 1), "lamp_pole", 760)
    cut_out(props, (0.52, 0.15, 0.99, 0.9), (0.4, 0.62, 0.6, 1), "lamp_sleeve", 560)
    # 册页：左半是绫，右半是纸。中缝两侧各让开几像素，不把接线带进来
    album = load("album")
    mid = album.width // 2
    save(album.crop((0, 0, mid - 6, album.height)), "album_silk", 80)
    save(album.crop((mid + 8, 0, album.width, album.height)), "album_paper", 80)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
