#!/usr/bin/env python3
"""PLANT MATTER — 그림자 = 무채색에 가깝게 · 화분은 원본 색 그대로 (사장님 지시 2026-12-30 '화분은 흑백으로 만들지마 그림자만' · 예전 2026-12-27 에는 화분도 무채색)
paper_flat.py(배경) 다음에 돌림 — 사진의 색 기운이 적은 곳(화분 · 그림자 · 종이)에서 색 기운(Cb · Cr)만 빼고 밝기는 그대로
→ 그림자의 진하기 · 끝이 풀리는 모양은 원본 그대로 · 잎(초록 몫이 크고 파랑 몫이 작은 곳) · 흙과 흙 위 돌(검은 흙 덩어리 안쪽)은 손대지 않음
사용법: python3 tools/neutral_pot.py <입력.jpg> <결과.jpg> "x,y x,y …"
  괴근식물 = 셋째 값을 넣음(화분 색 그대로) · 정글식물 = 비움(화분 · 그림자 모두 무채색) — 사장님 지시 2026-12-30
  셋째 값 = 화분 윤곽(다각형 꼭짓점 · 사진 픽셀) — 그 안은 색을 빼지 않음 (화분에 비친 손 · 식물 색까지 그대로) · 비우면 예전처럼 화분까지 무채색
"""
import sys, numpy as np, cv2
from PIL import Image
from photo_io import open_srgb
src, dst = sys.argv[1], sys.argv[2]
full = open_srgb(src)
# 잎 · 흙 · 화분을 가르는 크기(픽셀)는 긴 쪽 2000px 사진에 맞춘 값 → 원본 크기 사진은 2000px 로 줄여서 가른 뒤, 그 몫(w)만 원본 크기로 펴서 원본 화소에 씀 (2026-12-30)
k = 2000 / max(full.size)
im = full if k >= 1 else full.resize((round(full.width * k), round(full.height * k)), Image.LANCZOS)
rgb = np.asarray(im).astype(np.float32)
ycc = np.asarray(im.convert('YCbCr')).astype(np.float32); Y, Cb, Cr = ycc[..., 0], ycc[..., 1] - 128, ycc[..., 2] - 128
ch = np.hypot(Cb, Cr)
bl = cv2.GaussianBlur(rgb, (0, 0), 2); S = bl.sum(-1) + 1e-6
leafness = (bl[..., 1] / S - 0.33) / 0.02 + (0.20 - bl[..., 2] / S) / 0.04
leaf = ((leafness > 0) & (Y < 235) & (ch > 10)).astype(np.uint8)
leaf = cv2.morphologyEx(leaf, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
leaf = cv2.morphologyEx(leaf, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
# 어둡고 채도가 낮은 잎(광택 반사 · 회녹색 잎)도 잎으로: 초록이 빨강 · 파랑보다 뚜렷이 큰 곳 (호마로메나 sp. ‘鵺婐’ · 2026-12-27 '아직 회색들이 남아있어')
bl3 = cv2.GaussianBlur(rgb, (0, 0), 3)
greenish = ((bl3[..., 1] - np.maximum(bl3[..., 0], bl3[..., 2]) > 3) & (Y < 240)).astype(np.uint8)
greenish = cv2.morphologyEx(greenish, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
greenish = cv2.morphologyEx(greenish, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
leaf = np.maximum(leaf, greenish)
leaf = cv2.dilate(leaf, np.ones((7, 7), np.uint8))
# 흙 윗면 = 가장 큰 검은 덩어리의 볼록 껍질 (흙 · 흙 위 돌은 손대지 않음)
soil = cv2.morphologyEx((Y < 70).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((31, 31), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(soil, 8)
hull = np.zeros_like(soil)
if n > 1:
    big = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    pts = cv2.findNonZero((lab == big).astype(np.uint8))
    cv2.fillConvexPoly(hull, cv2.convexHull(pts), 1)
# 흙 자체(검은 흙 덩어리 + 그 안의 돌 · 구멍) = 손대지 않음 · 볼록 껍질에서 흙을 뺀 테두리(화분 입구 안쪽 벽)는 화분으로 보고 무채색 (호마로메나 sp. (from South Sumatra) · 2026-12-27 '화분에 주황끼')
soil_fill = (lab == big).astype(np.uint8) if n > 1 else np.zeros_like(soil)
pad_s = np.pad(soil_fill, 1); cv2.floodFill(pad_s, np.zeros((pad_s.shape[0] + 2, pad_s.shape[1] + 2), np.uint8), (0, 0), 2); soil_fill[pad_s[1:-1, 1:-1] == 0] = 1
ring = (hull > 0) & (soil_fill == 0)
# 연한 잎(분홍 새잎 · 황갈색 잎 등 초록이 아닌 잎)도 보호: 색이 있는 큰 덩어리(평균 색 기운 18 이상)는 잎으로 보고 구멍(은빛 반사 등)까지 메움
#   화분(색 기운 2~8) · 그림자(대개 3~10)는 평균이 낮아 빠짐 (라비시아 푸밀라 ‘실버 크롬’ 2026-12-27)
cblur = cv2.GaussianBlur(ch, (0, 0), 3)
col = cv2.morphologyEx((cblur > 13).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
col = cv2.morphologyEx(col, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
n, lab, st, _ = cv2.connectedComponentsWithStats(col, 8)
plant = np.zeros_like(col)
#   흙 윗면(검은 흙 덩어리)보다 아래에서 시작하는 덩어리는 잎이 아님 — 화분 아래 누런 그림자 · 화분 밑 빛 (아르디시아 베카리아나 2026-12-27)
soil_bottom = int(np.where(hull.any(1))[0].max()) if hull.any() else None
for i in range(1, n):
    m = lab == i
    if soil_bottom is not None and st[i, cv2.CC_STAT_TOP] > soil_bottom: continue
    if st[i, cv2.CC_STAT_AREA] > 3000 and ch[m].mean() > 18: plant[m] = 1
pad = np.pad(plant, 1); cv2.floodFill(pad, np.zeros((pad.shape[0] + 2, pad.shape[1] + 2), np.uint8), (0, 0), 2); plant[pad[1:-1, 1:-1] == 0] = 1   # 구멍 메우기 (사진 가장자리 전체에서 바깥을 채움)
leaf = np.maximum(leaf, cv2.dilate(plant, np.ones((7, 7), np.uint8)))
w = np.clip((26 - ch) / 6, 0, 1) * (1 - leaf) * (1 - hull)   # 색 기운 20 까지 모두 · 26 까지 서서히 (그림자에 비친 잎 색까지 — 잎은 위 plant 로 보호) · 흙 볼록 껍질 안은 손대지 않음
rim = ring & (Y > 150) & (Cr > -2)   # 껍질 안이지만 흙이 아닌 밝고 따뜻한(또는 무채) 곳 = 화분 입구 안쪽 벽 · 청록 돌(Cr<0) · 어두운 갈색 돌 · 흙은 그대로
w = np.where(rim, np.clip((32 - ch) / 6, 0, 1) * (1 - leaf), w)   # 입구 벽에 비친 주황 빛까지 무채색
if soil_bottom is not None:   # 흙 윗면 아래(화분 · 화분 밑 · 그림자)는 잎이 아니면 색 기운을 모두 뺌
    below = (np.arange(w.shape[0])[:, None] > soil_bottom) & (leaf == 0)
    w = np.where(below, 1 - hull, w)
w = cv2.GaussianBlur(w.astype(np.float32), (0, 0), 1.5)
if len(sys.argv) > 3:   # 화분은 원본 색 그대로 (사장님 지시 2026-12-30) · 윤곽은 입력 사진의 픽셀 (원본 크기 사진이면 원본 픽셀)
    pot = np.zeros(w.shape, np.uint8); cv2.fillPoly(pot, [np.array([[int(float(v) * min(k, 1)) for v in q.split(',')] for q in sys.argv[3].split()], np.int32)], 1)
    w = w * (1 - cv2.GaussianBlur(pot.astype(np.float32), (0, 0), 3))
if k < 1:
    big_wh = full.size
    w = cv2.resize(w, big_wh, interpolation=cv2.INTER_LINEAR); leaf = cv2.resize(leaf, big_wh, interpolation=cv2.INTER_NEAREST); hull = cv2.resize(hull, big_wh, interpolation=cv2.INTER_NEAREST)
    im = full; rgb = np.asarray(im).astype(np.float32); Y = np.asarray(im.convert('YCbCr'))[..., 0].astype(np.float32)
Yf = rgb @ np.array([0.299, 0.587, 0.114], np.float32)          # 밝기 그대로
out = np.clip(np.round(rgb + w[..., None] * (Yf[..., None] - rgb)), 0, 255).astype(np.uint8)   # 색 기운만 w 만큼 뺌 (w=0 이면 원래 값 그대로)
Image.fromarray(out).save(dst, quality=95, subsampling=0)
r = np.asarray(Image.fromarray(out).convert('YCbCr')).astype(np.float32)
core = cv2.erode(leaf, np.ones((9, 9), np.uint8)) > 0
print(src, '→', dst, '| leaf core max change', float(np.abs(out[core].astype(float) - rgb[core]).max()), '| soil-hull max change', float(np.abs(out[hull > 0].astype(float) - rgb[hull > 0]).max()) if hull.any() else '-',
      '| Y max change', float(np.abs(r[..., 0] - Y).max()))
