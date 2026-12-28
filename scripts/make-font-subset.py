#!/usr/bin/env python3
"""VCSOP DeckScript HTML 单文件：生成内嵌用的思源宋体常用字子集（2026-12-28 第 14+15 批）。

产物：assets/fonts/source-han-serif-sc-common.woff2（GB2312 一级 3755 字 + ASCII + 常用中文标点）
用法：python scripts/make-font-subset.py [--src <SourceHanSerifCN-Regular.otf>] [--out assets/fonts/source-han-serif-sc-common.woff2]
依赖：Python 3 + fonttools（pip install fonttools brotli）；只在开发机运行一次，运行时不依赖 Python。
字体许可：Source Han Serif（SIL OFL 1.1），见 https://github.com/adobe-fonts/source-han-serif 。
"""
import argparse
import os
import subprocess
import sys

DEFAULT_SRC = r'C:\Windows\Fonts\SourceHanSerifCN-Regular-1.otf'


def common_chars():
    chars = set(chr(i) for i in range(0x20, 0x7f))
    for hi in range(0xB0, 0xD8):  # GB2312 一级汉字（16–55 区）
        for lo in range(0xA1, 0xFF):
            try:
                chars.add(bytes([hi, lo]).decode('gb2312'))
            except Exception:
                pass
    chars.update('，。；：？！、“”‘’（）《》【】〔〕〈〉—…·～￥％＋－×÷＝／｜＃＆＊※→←↑↓●○■□◆◇★☆⚠✓✕、,.')
    return ''.join(sorted(c for c in chars if c not in '\r\n\t'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=DEFAULT_SRC)
    ap.add_argument('--out', default=os.path.join('assets', 'fonts', 'source-han-serif-sc-common.woff2'))
    a = ap.parse_args()
    if not os.path.isfile(a.src):
        sys.exit('找不到字体文件：' + a.src + '（用 --src 指定思源宋体 Regular 的 OTF/TTF）')
    os.makedirs(os.path.dirname(a.out) or '.', exist_ok=True)
    text = common_chars()
    chars_file = os.path.join(os.path.dirname(a.out) or '.', 'source-han-serif-sc-common.chars.txt')
    with open(chars_file, 'w', encoding='utf-8') as f:
        f.write(text)
    cmd = [sys.executable, '-m', 'fontTools.subset', a.src, '--text-file=' + chars_file,
           '--flavor=woff2', '--layout-features=kern,liga,palt,halt', '--no-hinting', '--output-file=' + a.out]
    r = subprocess.run(cmd, capture_output=True, text=True)
    os.remove(chars_file)
    if r.returncode:
        sys.exit('fonttools subset 失败：' + (r.stderr or r.stdout)[-800:])
    print('chars=%d  %s  %.1f KB' % (len(text), a.out, os.path.getsize(a.out) / 1024))


if __name__ == '__main__':
    main()
