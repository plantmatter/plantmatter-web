#!/usr/bin/env python3
"""보정한 원본 크기 사진 → 사이트에 올릴 크기 (사장님 지시 2026-12-30 '나한테는 원본크기 그대로 보내주고 웹에 올리는 것만 너가 사이즈 조절해서')
3:4 로 자르고 가로 2000px 까지만 줄임 (작은 사진은 늘리지 않음) · 촬영 정보(EXIF · 위치)는 넣지 않음
사용법: python3 tools/web_photo.py <보정본(원본 크기).jpg> <사이트용.jpg> [x0,y0,x1,y1 | cx,cy | none] [가로=2000] [품질=90]
  x0,y0,x1,y1 = 자를 곳(원본 화소) · cx,cy = 가장 큰 3:4 틀의 가운데(0~1) · none = 한가운데
"""
import sys
from PIL import Image
from photo_io import open_srgb

src, dst = sys.argv[1], sys.argv[2]
im = open_srgb(src); W, H = im.size
v = [float(x) for x in sys.argv[3].split(',')] if len(sys.argv) > 3 and ',' in sys.argv[3] else [.5, .5]
width = int(sys.argv[4]) if len(sys.argv) > 4 else 2000
q = int(sys.argv[5]) if len(sys.argv) > 5 else 90
if len(v) == 4:
    box = tuple(round(x) for x in v)
    assert 0 <= box[0] < box[2] <= W and 0 <= box[1] < box[3] <= H, '자를 곳이 사진 밖입니다'
    assert abs((box[2] - box[0]) / (box[3] - box[1]) - .75) < .003, '3:4 가 아닙니다'
else:
    w = min(W, H * 3 // 4); h = min(H, round(w * 4 / 3))
    x = round(min(max(v[0] * W - w / 2, 0), W - w)); y = round(min(max(v[1] * H - h / 2, 0), H - h))
    box = (x, y, x + w, y + h)
out = im.crop(box)
if out.width > width:
    out = out.resize((width, round(width * 4 / 3)), Image.LANCZOS)
out.save(dst, quality=q, optimize=True, progressive=True)
print(dst.split('/')[-1], (W, H), '→', box, '→', out.size)
