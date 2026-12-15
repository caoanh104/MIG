#!/usr/bin/env python3
"""Ước lượng kích thước quy tắc Firestore SAU BIÊN DỊCH (giới hạn của Google: 256.000 byte).

Công thức hồi quy từ 18 lần đo thật trên project (15/12/2026), sai số tối đa khoảng 1.700 byte.
Dùng: python3 scripts/rules-release/estimate.py out.rules   (thoát mã 1 nếu vượt ngưỡng an toàn)
"""
import re, sys

COEF = [9.6134, 1.02237, 19.0934, -0.10995, 91.1112, -1.42174, -25215.9]
LIMIT = 256000
SAFE = 250000


def features(src: str):
    src = '\n'.join(l for l in src.split('\n') if not l.strip().startswith('//'))
    strs = re.findall(r"'(?:[^'\\]|\\.)*'", src)
    rest = re.sub(r"'(?:[^'\\]|\\.)*'", ' STR ', src)
    ids = [t for t in re.findall(r'[A-Za-z_]\w*', rest) if t != 'STR']
    nums = re.findall(r'\b\d+\b', rest)
    ops = re.findall(r'&&|\|\||==|!=|<=|>=|[<>!+\-*/%?:,.()\[\]{}]', rest)
    return [len(ids), sum(map(len, ids)), len(strs), sum(len(s.encode()) - 2 for s in strs), len(nums), len(ops), 1]


def estimate(src: str) -> int:
    return round(sum(a * b for a, b in zip(COEF, features(src))))


if __name__ == '__main__':
    est = estimate(open(sys.argv[1], encoding='utf-8').read())
    print(f'Ước lượng sau biên dịch: {est} byte (giới hạn {LIMIT}, ngưỡng an toàn {SAFE})')
    sys.exit(0 if est <= SAFE else 1)
