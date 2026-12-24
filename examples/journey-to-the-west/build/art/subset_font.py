#!/usr/bin/env python3
"""把霞鹜文楷裁成游戏用到的字，存成 woff2 随包分发。文案改动后重跑：

    python3 build/art/subset_font.py /path/to/LXGWWenKai-Medium.ttf

需要 fonttools 与 brotli（只在制作时用，游戏运行不依赖）。字体取自
https://github.com/lxgw/LxgwWenKai 的正式发布包，授权见 app/assets/fonts/OFL.txt。
test/font.test.mjs 会核对标题、名牌、横幅与对白里的每个字都在这份字体里。
"""
import re
import sys
from pathlib import Path

from fontTools import subset

APP = Path(__file__).resolve().parents[1] / "app"
OUT = APP / "assets/fonts/wenkai-medium-v2.woff2"


def used_chars() -> set[str]:
    text = (APP / "index.html").read_text("utf-8")
    for path in sorted((APP / "js").rglob("*.js")):
        code = re.sub(r"/\*.*?\*/", "", path.read_text("utf-8"), flags=re.S)
        text += re.sub(r"(^|\s)//.*", "", code)
    # ASCII 与中文数字、常用标点总是带上
    return {c for c in text if ord(c) > 0x7F and not c.isspace()} | {chr(c) for c in range(0x20, 0x7F)} | set("零一二三四五六七八九十百千，。、；：？！“”‘’「」『』《》（）…—·")


def main() -> None:
    chars = "".join(sorted(used_chars()))
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["kern", "vert", "vrt2"]
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.hinting = False
    font = subset.load_font(sys.argv[1], options)
    tool = subset.Subsetter(options)
    tool.populate(text=chars)
    tool.subset(font)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    subset.save_font(font, str(OUT), options)
    print(f"{len(chars)} 字 → {OUT.relative_to(APP)}（{OUT.stat().st_size // 1024} KB）")


if __name__ == "__main__":
    main()
