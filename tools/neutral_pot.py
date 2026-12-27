#!/usr/bin/env python3
"""PLANT MATTER — 화분 · 그림자 = 무채색에 가깝게 (사장님 지시 2026-12-27 '화분은 무채색에 가깝게 · 그림자도 포함')
paper_flat.py(배경) 다음에 돌림 — 사진의 색 기운이 적은 곳(화분 · 그림자 · 종이)에서 색 기운(Cb · Cr)만 빼고 밝기는 그대로
→ 그림자의 진하기 · 끝이 풀리는 모양은 원본 그대로 · 잎(초록 몫이 크고 파랑 몫이 작은 곳) · 흙과 흙 위 돌(검은 흙 덩어리 안쪽)은 손대지 않음
사용법: python3 tools/neutral_pot.py <입력.jpg> <결과.jpg>
"""
import sys, numpy as np, cv2
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB'); rgb = np.asarray(im).astype(np.float32)
ycc = np.asarray(im.convert('YCbCr')).astype(np.float32); Y, Cb, Cr = ycc[..., 0], ycc[..., 1] - 128, ycc[..., 2] - 128
ch = np.hypot(Cb, Cr)
bl = cv2.GaussianBlur(rgb, (0, 0), 2); S = bl.sum(-1) + 1e-6
leafness = (bl[..., 1] / S - 0.33) / 0.02 + (0.20 - bl[..., 2] / S) / 0.04
leaf = ((leafness > 0) & (Y < 235) & (ch > 10)).astype(np.uint8)
leaf = cv2.morphologyEx(leaf, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
leaf = cv2.morphologyEx(leaf, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
leaf = cv2.dilate(leaf, np.ones((7, 7), np.uint8))
soil = cv2.morphologyEx((Y < 70).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((31, 31), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(soil, 8)
hull = np.zeros_like(soil)
if n > 1:
    big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    pts = cv2.findNonZero((lab == big).astype(np.uint8))
    cv2.fillConvexPoly(hull, cv2.convexHull(pts), 1)
w = np.clip((20 - ch) / 6, 0, 1) * (1 - leaf) * (1 - hull)
w = cv2.GaussianBlur(w.astype(np.float32), (0, 0), 1.5)
Yf = rgb @ np.array([0.299, 0.587, 0.114], np.float32)          # 밝기 그대로
out = np.clip(np.round(rgb + w[..., None] * (Yf[..., None] - rgb)), 0, 255).astype(np.uint8)   # 색 기운만 w 만큼 뺌 (w=0 이면 원래 값 그대로)
Image.fromarray(out).save(dst, quality=95, subsampling=0)
r = np.asarray(Image.fromarray(out).convert('YCbCr')).astype(np.float32)
core = cv2.erode(leaf, np.ones((9, 9), np.uint8)) > 0
print(src, '→', dst, '| leaf core max change', float(np.abs(out[core].astype(float) - rgb[core]).max()), '| soil-hull max change', float(np.abs(out[hull > 0].astype(float) - rgb[hull > 0]).max()) if hull.any() else '-',
      '| Y max change', float(np.abs(r[..., 0] - Y).max()))
