#!/usr/bin/env python3
"""从已有的全年龄背景图裁出前景层（assets/fg/*.webp）：花枝、花丛、纱帘、烛台、菜筐。

前景贴着镜头、本来就在焦外，所以裁边用手工多边形加羽化，再整体虚化，不需要精确抠图。
只读 ui/ 与 bg/ 里不含人物的图。依赖 Pillow 与 numpy，只在改前景时手动运行：
    python3 examples/jin-ping-mei/build/art/make_foreground.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ASSETS = Path(__file__).resolve().parents[1] / "app" / "assets"
OUT = ASSETS / "fg"


def load(rel: str) -> Image.Image:
    return Image.open(ASSETS / rel).convert("RGB")


def save(name: str, rgb: Image.Image, alpha: np.ndarray, blur: float, size: tuple[int, int]) -> None:
    """预乘后再虚化，边缘不会带出底图的颜色。"""
    a = np.clip(alpha, 0, 1)[..., None]
    pre = np.asarray(rgb, float) * a
    pad = int(blur * 3) + 2
    pre = np.pad(pre, ((pad, pad), (pad, pad), (0, 0)))
    a = np.pad(a, ((pad, pad), (pad, pad), (0, 0)))
    chans = [Image.fromarray(np.clip(c, 0, 255).astype("uint8")).filter(ImageFilter.GaussianBlur(blur)) for c in (*np.moveaxis(pre, 2, 0), a[..., 0] * 255)]
    arr = np.stack([np.asarray(c, float) for c in chans], 2)
    al = arr[..., 3:4]
    arr[..., :3] = np.where(al > 1, arr[..., :3] * 255 / np.maximum(al, 1), 0)
    im = Image.fromarray(np.clip(arr, 0, 255).astype("uint8"), "RGBA").resize(size, Image.LANCZOS)
    OUT.mkdir(parents=True, exist_ok=True)
    im.save(OUT / f"{name}.webp", quality=82, alpha_quality=88, method=6)
    print(name, im.size, (OUT / f"{name}.webp").stat().st_size)


def poly(size: tuple[int, int], points: list[tuple[int, int]], feather: float) -> np.ndarray:
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).polygon(points, fill=255)
    return np.asarray(m.filter(ImageFilter.GaussianBlur(feather)), float) / 255


def branch() -> None:
    """章节卡上那一枝折枝桃花：底是平涂的墨蓝，按与底色的距离抠出花、叶与枝，再提亮。"""
    im = load("ui/chapter.webp").crop((960, 0, 1672, 941))
    a = np.asarray(im, float)
    # 底色自上而下略有深浅，逐行取左侧空白处的颜色
    base = np.median(a[:, :90], axis=1)
    base = np.stack([np.convolve(np.pad(c, 30, mode="edge"), np.ones(61) / 61, "valid") for c in base.T], 1)[:, None, :]
    dist = np.sqrt(((a - base) ** 2).sum(2))
    alpha = np.clip((dist - 22) / 34, 0, 1)
    # 枝干的暗面与底色太近，会抠空：做一次闭运算补上
    mask = Image.fromarray((alpha * 255).astype("uint8")).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))
    alpha = np.maximum(alpha, np.asarray(mask, float) / 255 * 0.92)
    # 右下角远处的院落不要
    alpha *= 1 - poly(im.size, [(330, 830), (430, 700), (560, 640), (760, 590), (760, 960), (300, 960)], 14)
    alpha *= poly(im.size, [(0, 960), (0, 700), (230, 560), (330, 250), (500, -20), (760, -20), (760, 960)], 6)
    bright = Image.fromarray(np.clip(a * 1.55 + 8, 0, 255).astype("uint8"))
    save("branch", bright, alpha, 1.1, (540, 712))


def bush() -> None:
    """花园左下角的花丛；石板路偏蓝，按色差去掉。"""
    im = load("bg/garden_night.webp").crop((0, 660, 230, 941))
    a = np.asarray(im, float)
    plant = np.clip((np.maximum(a[..., 0], a[..., 1]) - a[..., 2] * 0.86 - 2) / 16, 0, 1)
    plant = np.asarray(Image.fromarray((plant * 255).astype("uint8")).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(2)), float) / 255
    alpha = plant * poly(im.size, [(-30, 40), (40, 40), (75, 95), (105, 140), (112, 195), (150, 230), (165, 310), (-30, 310)], 7)
    save("bush", im, alpha, 1.6, (460, 562))


def drape() -> None:
    """帘幕图里那幅绣花纱帐的一条：左缘贴画面边，右缘按褶子收成波边。"""
    im = load("ui/curtain.webp").crop((905, 112, 1235, 712))
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(1.2)), float)
    w, h = im.size
    y = np.arange(h)[:, None] / h
    x = np.arange(w)[None, :] / w
    # 垂帘：越往下收得越拢；褶子的明暗加重，焦外也看得出是布
    edge = 0.8 - 0.2 * y**0.8 + 0.018 * np.sin(y * 11) + 0.008 * np.sin(y * 31)
    u = x / edge
    fold = np.sin(u * 21 + np.sin(y * 3.1) * 0.5) * 0.6 + np.sin(u * 47 + y * 2.2) * 0.4
    a = a * (1 + 0.3 * fold)[..., None] * (1.12 - 0.3 * y)[..., None]
    alpha = np.clip((edge - x) / 0.03, 0, 1) * np.clip((1.0 - y) / 0.03, 0, 1)
    # 纱是透的：褶子叠起来的地方厚，摊开的地方薄
    alpha = alpha * np.clip(0.74 - 0.16 * fold + 0.2 * np.clip(1 - (edge - x) / 0.06, 0, 1), 0.45, 0.95)
    save("drape", Image.fromarray(np.clip(a, 0, 255).astype("uint8")), alpha, 1.0, (540, 982))


def candle() -> None:
    """帘幕图里床边的烛台：烛身、盘、座各描一块，火苗用椭圆羽化。"""
    im = load("ui/curtain.webp").crop((1235, 490, 1360, 652))
    body = poly(im.size, [(60, 56), (75, 56), (76, 84), (92, 86), (88, 96), (76, 101), (73, 112), (76, 122), (72, 134), (92, 146), (91, 155), (43, 155), (42, 146), (62, 134), (59, 122), (62, 112), (59, 101), (47, 96), (43, 86), (59, 84)], 1.1)
    yy, xx = np.mgrid[0 : im.height, 0 : im.width]
    flame = np.clip(1.5 - np.sqrt(((xx - 67) / 8.0) ** 2 + ((yy - 44) / 15.0) ** 2) * 1.2, 0, 1)
    save("candle", im, np.maximum(body, flame), 0.8, (375, 486))


def basket() -> None:
    """灶房右下角的菜筐与木桶。"""
    im = load("bg/kitchen_night-v2.webp").crop((1330, 640, 1536, 1000))
    alpha = poly(im.size, [(240, 10), (120, 0), (40, 60), (30, 130), (60, 190), (40, 260), (50, 380), (240, 380)], 9)
    save("basket", im, alpha, 1.8, (412, 720))


if __name__ == "__main__":
    for make in (branch, bush, drape, candle, basket):
        make()
