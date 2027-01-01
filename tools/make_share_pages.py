#!/usr/bin/env python3
"""상품 공유 미리보기 (카카오톡 · 인스타그램 · 페이스북 · 문자 등) — 사장님 지시 2026-12-23

이 사이트는 정적 호스팅(GitHub Pages)이라 /product/?id=… 는 모든 상품이 같은 HTML 이고,
카톡 · 인스타가 미리보기를 만들 때는 스크립트를 실행하지 않아 상품 사진 · 이름을 못 읽는다.
그래서 상품마다 미리보기 전용 주소를 만든다:

  p/<id>/index.html            og 태그(상품 이름 · 학명 · 공유 이미지) + 열면 바로 상품 화면으로
                               (휴대폰이면 m.plantmatter.kr/product/?id=… · 아니면 /product/?id=…)
  assets/img/share/<id>.jpg    1200×630 공유 이미지 = 목록 썸네일(3:4) 전체를 가운데에, 양옆은 사진 가장자리 색

그리고 검색엔진(구글 · 네이버)이 상품을 하나씩 찾도록 (사장님 지시 2026-12-31 '검색 등록'):

  product/<id>/index.html      검색엔진용 상품 주소 — product/index.html 과 같은 상품 화면 + 상품 이름 · 학명 · 설명 · 사진이 HTML 에 적혀 있음
                               (사람이 열면 주소만 /product/?id=<id> 로 바뀌고 그대로 상품 화면 · 휴대폰은 모바일 사이트로)
  sitemap.xml                  주요 페이지(한국어 · 일본어) + 모든 상품 주소 — 구글 서치 콘솔 · 네이버 서치어드바이저에 제출하는 목록

상품 화면의 [공유하기](product.js)가 https://plantmatter.kr/p/<id>/ 를 보냄 · 아직 페이지가 없는 상품은
404.html 이 상품 화면으로 넘겨 줌 (미리보기만 기본 로고).

** 상품 썸네일(image)을 바꾸거나, 상품을 새로 올리거나, 이름을 바꾸면 이 도구를 다시 돌릴 것 ** (CLAUDE.md)
** product/index.html 을 고치거나 배포 버전(?v=)을 올린 뒤에도 돌릴 것 ** (product/<id>/ 가 그 파일을 틀로 씀)
  python3 tools/make_share_pages.py            # Supabase 에서 상품을 읽어 만들고, 없어진 상품의 페이지 · 이미지는 지움
  python3 tools/make_share_pages.py --check    # 바꿀 것이 있는지만 (있으면 종료 코드 1)
이미지 주소 끝 ?v= 는 이미지 내용의 해시 — 같은 사진이면 다시 돌려도 파일이 바뀌지 않음.
가격 · 품절은 넣지 않음 (자주 바뀌고, 카톡이 미리보기를 한동안 기억해 틀린 값이 보일 수 있음).
"""
import argparse
import hashlib
import html
import io
import json
import os
import re
import shutil
import sys
import urllib.request

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://plantmatter.kr'
MOBILE = 'https://m.plantmatter.kr'
SB_URL = 'https://qssrtzvipwvxcfszxomo.supabase.co'
SB_KEY = 'sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu'   # 공개 키 (사이트 auth.js 와 같음)
W, H = 1200, 630
PAGE_DIR = os.path.join(ROOT, 'p')
PROD_DIR = os.path.join(ROOT, 'product')
SITEMAP = os.path.join(ROOT, 'sitemap.xml')
MAIN_PAGES = ['/', '/plant/', '/products/', '/collaboration/', '/matter/', '/notice/', '/contact/', '/guide/']   # sitemap.xml 에 넣는 주요 페이지 (한국어 · 일본어 /ja)
IMG_DIR = os.path.join(ROOT, 'assets', 'img', 'share')
TAGLINE = 'Different Plants and Matter'


def fetch_products():
    q = 'select=id,name,sub,code,sci,status,image,images,category,description,spec,plain&order=id'
    req = urllib.request.Request(f'{SB_URL}/rest/v1/shop_products?{q}', headers={'apikey': SB_KEY, 'Authorization': f'Bearer {SB_KEY}'})
    with urllib.request.urlopen(req, timeout=30) as r:
        rows = json.load(r)
    # 숨김 상품 · 결제 테스트 상품(pm-test-…)은 공유 페이지를 만들지 않음
    return [p for p in rows if p.get('status') != 'hidden' and not str(p['id']).startswith('pm-test') and p.get('image')]


def load_thumb(url):
    path = url.split('?')[0].split('#')[0]
    if path.startswith('/'):
        return Image.open(os.path.join(ROOT, path.lstrip('/')))
    with urllib.request.urlopen(url, timeout=30) as r:   # 관리자 화면에서 올린 사진 (Supabase 저장소)
        return Image.open(io.BytesIO(r.read()))


def edge_color(im):
    """사진 가장자리 한 줄의 가운데 값 — 흰 바탕이면 흰색, 벽 배경(#f4f4f2) 사진이면 그 색으로 양옆을 채움"""
    px = im.convert('RGB')
    w, h = px.size
    pts = [px.getpixel((x, 0)) for x in range(0, w, 7)] + [px.getpixel((x, h - 1)) for x in range(0, w, 7)] \
        + [px.getpixel((0, y)) for y in range(0, h, 7)] + [px.getpixel((w - 1, y)) for y in range(0, h, 7)]
    mid = lambda q: tuple(sorted(c[i] for c in q)[len(q) // 2] for i in range(3))
    bg = mid(pts)
    # 손 · 판이 가장자리를 많이 덮은 사진은 가운데 값이 손 색(살구색)이 됨 → 벽(밝고 색 없는 곳)이 넷 중 하나라도 보이면 벽 색으로
    wall = [c for c in pts if min(c) >= 235 and max(c) - min(c) <= 8]
    if min(bg) < 235 and len(wall) * 4 >= len(pts):
        bg = mid(wall)
    return bg


def subject_box(src, bg):
    """바탕색과 다른 부분(식물 · 화분 · 손 · 그림자)의 범위 — 작게 줄여 잡음을 피함"""
    k = 300 / src.width
    sm = src.resize((300, max(1, round(src.height * k))), Image.BILINEAR)
    w, h = sm.size
    px = sm.load()
    cols, rows = [0] * w, [0] * h
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if max(abs(r - bg[0]), abs(g - bg[1]), abs(b - bg[2])) > 22:
                cols[x] += 1
                rows[y] += 1
    xs = [x for x, c in enumerate(cols) if c >= 2]
    ys = [y for y, c in enumerate(rows) if c >= 2]
    if not xs or not ys:
        return 0, 0, src.width, src.height
    return xs[0] / k, ys[0] / k, (xs[-1] + 1) / k, (ys[-1] + 1) / k


def share_image(url):
    """1200×630 · 식물이 가운데 알맞은 크기로 (원본보다 키우지 않음) · 사진 밖은 사진 가장자리 색
       위 · 아래 끝에 걸친 잎 · 화분은 그 끝을 화면 끝에 맞춤 · 옆 끝에 걸친 사진은 원래 구도대로 가운데 · 화면 안에 오는 사진 끝은 부드럽게 풀어 잘린 선이 안 보이게"""
    src = load_thumb(url)
    src.load()
    src = src.convert('RGB')
    bg = edge_color(src)
    x0, y0, x1, y1 = subject_box(src, bg)
    sw0, sh0 = src.size
    edge = 0.02
    touch = {'l': x0 <= sw0 * edge, 'r': x1 >= sw0 * (1 - edge), 't': y0 <= sh0 * edge, 'b': y1 >= sh0 * (1 - edge)}
    s_fit = H / sh0 if sw0 * H / sh0 <= W else W / sw0
    s = min(0.80 * H / max(1, y1 - y0), 0.76 * W / max(1, x1 - x0))   # 식물이 높이 80% · 너비 76% 안에
    if touch['t'] and touch['b']:
        s = s_fit
    s = min(max(s, s_fit), 1.0)
    sw, sh = max(1, round(sw0 * s)), max(1, round(sh0 * s))
    img = src.resize((sw, sh), Image.LANCZOS)
    ox = W / 2 - (x0 + x1) / 2 * s
    oy = H / 2 - (y0 + y1) / 2 * s
    oy = min(0, max(H - sh, oy)) if sh >= H else (H - sh) / 2
    if touch['b'] and sh >= H:
        oy = H - sh
    if touch['t'] and sh >= H:
        oy = 0
    if sw >= W:
        ox = min(0, max(W - sw, ox))
    elif touch['l'] or touch['r']:
        ox = (W - sw) / 2   # 옆 끝에 손 · 잎이 걸친 사진은 원래 구도 그대로 가운데 (끝은 아래에서 부드럽게 풀림)
    ox, oy = round(ox), round(oy)
    # 화면 안에 들어온 사진 끝은 60px 에 걸쳐 바탕색으로 풀어 줌
    mask = Image.new('L', (sw, sh), 255)
    F = 60
    mp = mask.load()
    fade = []
    if ox > 0: fade.append('l')
    if ox + sw < W: fade.append('r')
    if oy > 0: fade.append('t')
    if oy + sh < H: fade.append('b')
    if fade:
        for y in range(sh):
            for x in range(sw):
                a = 1.0
                if 'l' in fade and x < F: a = min(a, x / F)
                if 'r' in fade and sw - 1 - x < F: a = min(a, (sw - 1 - x) / F)
                if 't' in fade and y < F: a = min(a, y / F)
                if 'b' in fade and sh - 1 - y < F: a = min(a, (sh - 1 - y) / F)
                if a < 1.0:
                    mp[x, y] = round(255 * a * a * (3 - 2 * a))
    canvas = Image.new('RGB', (W, H), bg)
    canvas.paste(img, (ox, oy), mask)
    out = io.BytesIO()
    canvas.save(out, 'JPEG', quality=88, optimize=True, progressive=True)
    return out.getvalue()


def sci_text(p):
    sci = p.get('sci')
    if isinstance(sci, list):
        return ' '.join(str(x).strip() for x in sci if str(x or '').strip())
    return ''


def display_name(p):
    pid = p['id']
    name = ((p.get('name') or {}).get('ko') or (p.get('name') or {}).get('en') or pid).strip()
    tag = re.match(r'[A-Za-z]+', str(p.get('code') or '').strip())   # 계통 번호의 앞 영어 → [LA] 이름 (사이트 shop.js codeTag 와 같게)
    if tag:
        name = f'[{tag.group(0).upper()}] {name}'
    return name


def page_html(p, img_url):
    pid = p['id']
    name = display_name(p)
    sci = sci_text(p)
    title = f'{name} — PLANT MATTER'
    desc = sci if sci and sci != name else TAGLINE
    q = 'id=' + urllib.request.quote(pid, safe='')
    e = lambda s: html.escape(s, quote=True)
    j = json.dumps
    return f'''<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <!-- 상품 공유 미리보기 전용 페이지 — tools/make_share_pages.py 가 만듦 (직접 고치지 말 것) -->
  <script>
    /* 사람이 열면 바로 상품 화면으로 (휴대폰은 모바일 사이트 · 미리보기를 만드는 카톡 · 인스타는 스크립트를 실행하지 않아 아래 태그만 읽음) */
    (function () {{
      var q = {j('?' + q)};
      var l = /[?&]lang=(ko|en|ja)(&|$)/.exec(location.search);   /* 영어 · 일본어 화면에서 공유한 링크면 같은 언어로 */
      if (l) q += '&lang=' + l[1];
      try {{ var from = document.referrer ? new URL(document.referrer).hostname : ''; if (from && !/(^|\\.)plantmatter\\.kr$/.test(from)) q += '&pm_from=' + encodeURIComponent(from); }} catch (e) {{}}   /* 유입 경로 (방문 통계 · layout.js) */
      var phone = /iPhone|iPod|Android.+Mobile|Windows Phone|Mobile.+Firefox|Opera Mini/i.test(navigator.userAgent);
      var live = ['plantmatter.kr', 'www.plantmatter.kr'].indexOf(location.hostname) > -1;
      location.replace((phone && live ? {j(MOBILE)} : '') + '/product/' + q);
    }})();
  </script>
  <title>{e(title)}</title>
  <meta name="description" content="{e(desc)}">
  <meta name="robots" content="noindex">
  <link rel="canonical" href="{SITE}/product/?{e(q)}">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/img/favicon-32.png?v=4">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="PLANT MATTER">
  <meta property="og:title" content="{e(title)}">
  <meta property="og:description" content="{e(desc)}">
  <meta property="og:url" content="{SITE}/p/{e(pid)}/">
  <meta property="og:image" content="{e(img_url)}">
  <meta property="og:image:width" content="{W}">
  <meta property="og:image:height" content="{H}">
  <meta property="og:image:alt" content="{e(name)}">
  <meta property="og:locale" content="ko_KR">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{e(title)}">
  <meta name="twitter:description" content="{e(desc)}">
  <meta name="twitter:image" content="{e(img_url)}">
</head>
<body>
  <p><a href="/product/?{e(q)}">{e(name)}</a></p>
</body>
</html>
'''


def product_html(p, img_url, template):
    """검색엔진용 상품 페이지 = product/index.html + 이 상품의 제목 · 소개 · 대표 주소 · 공유 이미지 · 본문(사진 · 이름 · 학명 · 설명)
       가격 · 품절은 적지 않음 (자주 바뀜 — 화면에는 product.js 가 지금 값을 보여 줌)"""
    pid = p['id']
    qid = urllib.request.quote(pid, safe='')
    e = lambda s: html.escape(str(s), quote=True)
    name = display_name(p)
    sub = str(p.get('sub') or '').strip()
    sci = sub or sci_text(p)
    title = f'{name}{" " + sub if sub else ""} — PLANT MATTER'   # product.js 의 document.title 과 같게
    desc = str((p.get('description') or {}).get('ko') or '').strip()
    if not desc:   # 화분 등 제품: 제품 정보 표
        rows = ((p.get('spec') or {}).get('rows')) or []
        desc = ' · '.join(f"{r['k']['ko']} {r['v']['ko']}" for r in rows if (r.get('k') or {}).get('ko') and (r.get('v') or {}).get('ko'))
    flat = re.sub(r'\s+', ' ', desc) or f'{name} — {sci or TAGLINE}'
    short = flat[:149] + '…' if len(flat) > 150 else flat
    url = f'{SITE}/product/{qid}/'
    t = template

    def put(pattern, repl):
        nonlocal t
        t, n = re.subn(pattern, lambda m: repl, t, count=1)
        if n != 1:
            raise SystemExit(f'product/index.html 에서 찾지 못함: {pattern}')
    # 사람이 열면 주소를 /product/?id=<id> 로 (나머지는 원래 상품 화면과 똑같이 동작) · PC 검색 로봇은 이 주소 그대로 읽음
    put(r'  <script>\n', f'''  <!-- 검색엔진용 상품 페이지 — tools/make_share_pages.py 가 product/index.html 로 만듦 (직접 고치지 말 것) -->
  <script>
    window.PM_PID = {json.dumps(pid)};
    (function () {{
      var ua = navigator.userAgent;
      if (/Googlebot|Google-InspectionTool|GoogleOther|bingbot|Yeti|Daumoa/i.test(ua) && !/iPhone|Android.+Mobile/i.test(ua)) return;
      var q = new URLSearchParams(location.search);
      q.delete('id');
      var rest = q.toString();
      history.replaceState(history.state, '', '/product/?id={qid}' + (rest ? '&' + rest : '') + location.hash);
    }})();
  </script>
  <script>
''')
    put(r'<title>[^<]*</title>', f'<title>{e(title)}</title>')
    put(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(short)}">')
    put(r'  <!-- 대표 주소\(canonical\)[^\n]*\n', f'''  <link rel="canonical" href="{url}">
  <link rel="alternate" hreflang="ko" href="{url}">
  <link rel="alternate" hreflang="en" href="{url}">
  <link rel="alternate" hreflang="ja" href="{SITE}/ja/product/?id={qid}">
  <link rel="alternate" hreflang="x-default" href="{url}">
  <link rel="alternate" media="only screen and (max-width: 640px)" href="{MOBILE}/product/?id={qid}">
''')
    put(r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(title)}">')
    put(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(short)}">')
    put(r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{url}">')
    put(r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{e(img_url)}">')
    # 본문 — 상품 화면과 같은 틀 (곧 product.js 가 지금 내용으로 다시 그림)
    first = re.sub(r'(#(?:white|grad|tall|[xy]\d{1,3}))+$', '', str((p.get('images') or [p['image']])[0]))
    paras = f'<p class="pd__desc">{e(desc)}</p>' if desc else ''
    plain = ' is-plain' if p.get('plain') else ''
    body = (f'<div class="pd__media"><figure class="pd__img{plain} is-main"><img src="{e(first)}" alt="{e(name)}" width="750" height="1000"></figure></div>'
            f'<div class="pd__info"><div class="pd__inner"><div class="pd__head"><div class="pd__head-text"><h1 class="pd__name">{e(name)}</h1>'
            f'<p class="pd__sci">{e(sci)}</p></div></div>{paras}</div></div>')
    put(r'<main class="pd" id="main" data-product></main>', f'<main class="pd" id="main" data-product>{body}</main>')
    return t


def sitemap_xml(ids):
    urls = [SITE + x for x in MAIN_PAGES] + [f'{SITE}/ja{x}' for x in MAIN_PAGES] \
        + [f'{SITE}/product/{urllib.request.quote(i, safe="")}/' for i in ids]
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            + ''.join(f'  <url>\n    <loc>{html.escape(u)}</loc>\n  </url>\n' for u in urls) + '</urlset>\n')


def write_if_changed(path, data, changed):
    mode = 'wb' if isinstance(data, bytes) else 'w'
    old = None
    if os.path.exists(path):
        with open(path, 'rb' if mode == 'wb' else 'r', **({} if mode == 'wb' else {'encoding': 'utf-8'})) as f:
            old = f.read()
    if old != data:
        changed.append(os.path.relpath(path, ROOT))
        if not CHECK:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, mode, **({} if mode == 'wb' else {'encoding': 'utf-8'})) as f:
                f.write(data)


def main():
    global CHECK
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true', help='파일을 바꾸지 않고 바꿀 것이 있는지만 확인')
    CHECK = ap.parse_args().check
    products = fetch_products()
    changed, keep = [], set()
    with open(os.path.join(PROD_DIR, 'index.html'), encoding='utf-8') as f:
        template = f.read()
    for p in products:
        pid = p['id']
        if not re.fullmatch(r'[A-Za-z0-9._-]+', pid):
            print('건너뜀 (주소에 쓸 수 없는 아이디):', pid)
            continue
        try:
            jpg = share_image(p['image'])
        except Exception as e:   # 사진을 못 읽으면 그 상품만 건너뜀 (상품 화면 링크는 404.html 이 넘겨 줌)
            print('사진을 못 읽어 건너뜀:', pid, p['image'], e)
            continue
        keep.add(pid)
        img_url = f'{SITE}/assets/img/share/{pid}.jpg?v={hashlib.sha1(jpg).hexdigest()[:10]}'
        write_if_changed(os.path.join(IMG_DIR, f'{pid}.jpg'), jpg, changed)
        write_if_changed(os.path.join(PAGE_DIR, pid, 'index.html'), page_html(p, img_url), changed)
        write_if_changed(os.path.join(PROD_DIR, pid, 'index.html'), product_html(p, img_url, template), changed)
    write_if_changed(SITEMAP, sitemap_xml(sorted(keep)), changed)
    # 없어진 · 숨긴 상품의 페이지 · 이미지 정리
    for base in (PAGE_DIR, PROD_DIR):
        for d in (sorted(os.listdir(base)) if os.path.isdir(base) else []):
            if d not in keep and os.path.isdir(os.path.join(base, d)):
                changed.append(f'{os.path.basename(base)}/{d}/ (삭제)')
                if not CHECK:
                    shutil.rmtree(os.path.join(base, d))
    for f in (sorted(os.listdir(IMG_DIR)) if os.path.isdir(IMG_DIR) else []):
        if f.endswith('.jpg') and f[:-4] not in keep:
            changed.append(f'assets/img/share/{f} (삭제)')
            if not CHECK:
                os.remove(os.path.join(IMG_DIR, f))
    print(f'상품 {len(keep)}개 · 바뀐 파일 {len(changed)}개')
    for c in changed:
        print(' ', c)
    if CHECK and changed:
        sys.exit(1)


CHECK = False
if __name__ == '__main__':
    main()
