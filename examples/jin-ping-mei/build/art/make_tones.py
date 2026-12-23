#!/usr/bin/env python3
"""把每张背景缩成 12×7 个色块，写进 app/js/story/tones.js：背景图还没到、或取不来的时候，画面先铺这层色，不露一片黑。

换了 assets/bg 里的图就重跑一次（verify:model 按文件字节数核对有没有忘）：
    python3 examples/jin-ping-mei/build/art/make_tones.py
依赖 Pillow。
"""
import base64
import re
from pathlib import Path

from PIL import Image

APP = Path(__file__).resolve().parents[1] / "app"
W, H = 12, 7
rows = []
for name, src in re.findall(r"^  (\w+): '(assets/bg/[^']+)'", (APP / "js/story/registry.js").read_text(encoding="utf-8"), re.M):
    path = APP / src
    im = Image.open(path).convert("RGB")
    h = min(im.height, round(im.width * 9 / 16))  # 与画布同样取中间的 16:9
    top = (im.height - h) // 2
    small = im.crop((0, top, im.width, top + h)).resize((W, H), Image.BOX)
    rows.append(f"  {name}: [{path.stat().st_size}, '{base64.b64encode(small.tobytes()).decode()}'],")
(APP / "js/story/tones.js").write_text(
    "// 由 build/art/make_tones.py 生成，不要手改。每张背景的底色：[图的字节数, 12×7 个 RGB 色块的 base64]。\n"
    f"export const TONE_SIZE = [{W}, {H}];\nexport const TONES = {{\n" + "\n".join(rows) + "\n};\n",
    encoding="utf-8",
)
print(len(rows), "张背景")
