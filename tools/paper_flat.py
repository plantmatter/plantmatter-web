"""White paper, original shadows: estimate the paper's lighting (a smooth surface fitted to the
bright, colourless pixels — robustly, so shadows and the plant are ignored) and divide it out.
Paper → 255 · every shadow keeps its exact darkness relative to the paper, so it fades out as softly
as in the original. No thresholds, no masks → no cut-off edges.
Usage: python3 paper_flat.py <in.jpg> <out.jpg> [crop x0,y0,x1,y1 | none] [quality=90] [gain=1.004]
  gain 1.004 (기본): 종이는 거의 다 255 · 그림자 끝은 원본처럼 부드럽게 (1.0 은 종이에 옅은 얼룩, 1.012 부터 그림자 끝이 짧아짐)
PLANT MATTER 상품 사진 보정의 기본 방법 — CLAUDE.md '상품 사진 보정' 참고
"""
import sys
import numpy as np
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
crop = tuple(int(v) for v in sys.argv[3].split(',')) if len(sys.argv) > 3 and ',' in sys.argv[3] else None
q = int(sys.argv[4]) if len(sys.argv) > 4 else 90
gain = float(sys.argv[5]) if len(sys.argv) > 5 else 1.004

im = Image.open(src).convert('RGB')
a = np.asarray(im).astype(np.float64)
H, W, _ = a.shape

# 작게 줄여서 종이 밝기 면을 맞춤 (x, y 의 3차 다항식 · 넓게 번지는 빛 떨어짐만 표현)
S = 12
small = np.asarray(im.resize((W // S, H // S), Image.BOX)).astype(np.float64)
h, w, _ = small.shape
yy, xx = np.mgrid[0:h, 0:w]
X = (xx / (w - 1)) * 2 - 1
Y = (yy / (h - 1)) * 2 - 1
terms = [np.ones_like(X), X, Y, X * X, X * Y, Y * Y, X ** 3, X * X * Y, X * Y * Y, Y ** 3]
A = np.stack([t.ravel() for t in terms], 1)
lo = small.min(-1)
sat = small.max(-1) - lo
cand = ((sat < 14) & (lo > 185)).ravel()          # 종이일 수 있는 곳 (밝고 색 없음)
fit = np.zeros((h * w, 3))
for c in range(3):
    v = small[..., c].ravel()
    m = cand.copy()
    for _ in range(8):                             # 맞춘 면보다 어두운 곳(그림자 · 식물)은 빼고 다시 → 종이의 윗면에 붙음
        coef, *_ = np.linalg.lstsq(A[m], v[m], rcond=None)
        f = A @ coef
        m = cand & (v > f - 2.5)
    fit[:, c] = f
paper_s = fit.reshape(h, w, 3)
paper = np.stack([np.asarray(Image.fromarray(paper_s[..., c].astype(np.float32), mode='F').resize((W, H), Image.BICUBIC)) for c in range(3)], -1)
paper = np.clip(paper, 120, 255)
out = a / paper * 255.0 * gain
res = Image.fromarray(np.clip(np.round(out), 0, 255).astype(np.uint8))
if crop:
    res = res.crop(crop)
res.save(dst, quality=q, optimize=True, progressive=True)
r = np.asarray(res).astype(int)
rl = r.min(-1)
rs = r.max(-1) - rl
pap = (rs < 8) & (rl > 240)
print(dst.split('/')[-1], res.size, 'paper estimate range', [int(paper[..., c].min()) for c in range(3)], '→', [int(paper[..., c].max()) for c in range(3)],
      '| paper-like px: 255 %.1f%%, 250-254 %.1f%%, 240-249 %.1f%%' % ((rl[pap] == 255).mean() * 100, ((rl[pap] >= 250) & (rl[pap] < 255)).mean() * 100, ((rl[pap] >= 240) & (rl[pap] < 250)).mean() * 100))
