// 题名用字：随包带的霞鹜文楷子集要盖住游戏里会用这款字写出来的每一个字，漏一个就会露出系统字体。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const APP = fileURLToPath(new URL('..', import.meta.url));
const FONT = join(APP, 'assets/fonts/wenkai-medium-v2.woff2');

// woff2 的表目录：每项一个标志字节、可选标签、一到两个变长整数；各表内容接在后面，合成一整段 brotli
function tables(buf) {
  const TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB'];
  assert.equal(buf.toString('latin1', 0, 4), 'wOF2');
  const n = buf.readUInt16BE(12), size = buf.readUInt32BE(20), list = [];
  let at = 48;
  const varint = () => { let v = 0; for (;;) { const b = buf[at]; at += 1; v = v * 128 + (b & 127); if (!(b & 128)) return v; } };
  for (let i = 0; i < n; i += 1) {
    const flag = buf[at]; at += 1;
    let tag = TAGS[flag & 63];
    if ((flag & 63) === 63) { tag = buf.toString('latin1', at, at + 4); at += 4; }
    const orig = varint(), turned = tag === 'glyf' || tag === 'loca' ? flag >> 6 === 0 : flag >> 6 !== 0;
    list.push({ tag, len: turned ? varint() : orig });
  }
  const data = brotliDecompressSync(buf.subarray(at, at + size)), out = {};
  let off = 0;
  for (const t of list) { out[t.tag] = data.subarray(off, off + t.len); off += t.len; }
  return out;
}
function charset(cmap) {
  const has = new Set();
  for (let i = 0; i < cmap.readUInt16BE(2); i += 1) {
    const t = cmap.subarray(cmap.readUInt32BE(4 + i * 8 + 4)), format = t.readUInt16BE(0);
    if (format === 12) for (let g = 0; g < t.readUInt32BE(12); g += 1) for (let c = t.readUInt32BE(16 + g * 12); c <= t.readUInt32BE(20 + g * 12); c += 1) has.add(c);
    if (format === 4) {
      const seg = t.readUInt16BE(6) / 2;
      for (let s = 0; s < seg; s += 1) {
        const end = t.readUInt16BE(14 + s * 2), start = t.readUInt16BE(16 + (seg + s) * 2), delta = t.readUInt16BE(16 + (seg * 2 + s) * 2), rangeAt = 16 + (seg * 3 + s) * 2, range = t.readUInt16BE(rangeAt);
        for (let c = start; c <= end && c !== 0xffff; c += 1) if (range ? t.readUInt16BE(rangeAt + range + (c - start) * 2) : (c + delta) & 0xffff) has.add(c);
      }
    }
  }
  return has;
}
const has = charset(tables(readFileSync(FONT)).cmap);
const missing = (text) => [...new Set(text)].filter((c) => /\p{Script=Han}|[，。！？：；、“”‘’（）《》「」【】·…—＋−×↑→A-Za-z0-9%+.\-/ ]/u.test(c) && !has.has(c.codePointAt(0)));
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : []; });

test('子集里确实有字，读法没有错位', () => {
  assert.ok(has.size > 1000, `只读到 ${has.size} 个字`);
  assert.ok(!has.has('龘'.codePointAt(0)), '没用到的字不该在里头');
  assert.ok(statSync(FONT).size < 400 * 1024);
});

test('游戏里写出来的每个字都在子集里：题名、人名、横幅、旁白、面板标题', () => {
  const lacks = {};
  for (const file of [...walk(join(APP, 'js')), join(APP, 'index.html')]) {
    // 注释不上屏
    const text = readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
    const miss = missing(text);
    if (miss.length) lacks[file.slice(APP.length)] = miss.join('');
  }
  assert.deepEqual(lacks, {}, '改了文案就重跑 build/art/subset_font.py');
});

test('会算出来的数目也有字：中文数字一到九十九、阿拉伯数字与计量', async () => {
  const { han } = await import('../js/core/dom.js');
  assert.deepEqual(missing(Array.from({ length: 99 }, (_, i) => han(i + 1)).join('') + '0123456789%+-×/'), []);
});

test('授权书随字体一起发，样式表先用这款字、读不来时换系统楷体', () => {
  assert.match(readFileSync(join(APP, 'assets/fonts/OFL.txt'), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/i);
  const css = readFileSync(join(APP, 'css/base.css'), 'utf8');
  assert.match(css, /@font-face \{[^}]*wenkai-medium-v2\.woff2[^}]*font-display: swap/);
  assert.match(css, /--kai: "XiYou WenKai", "Kaiti SC"/);
});
