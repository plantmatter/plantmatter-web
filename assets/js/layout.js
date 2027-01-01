/* PLANT MATTER — 모든 페이지 공통 틀: 상단 바 · PLANT 메뉴 · 하단 · 검색 · 언어 창
   여기 한 곳만 고치면 모든 페이지에 똑같이 반영됩니다.
   각 페이지는 <body> 바로 아래에서 PM_LAYOUT.top(), 본문 다음에 PM_LAYOUT.bottom() 을 부릅니다. */
/* 일본어 주소 — 일본어로 볼 때는 주소 앞에 /ja 를 붙임 (/ja/plant/ 처럼).
   공유 미리보기 문구는 앱이 주소마다 페이지 안의 글을 읽어 가는 것이라, /ja/… 페이지(tools/make_ja_pages.py 로 만듦)에만
   일본어 문구를 넣어 일본어로 보다가 공유하면 일본어 미리보기가 나오게 함. 한국어 · 영어는 /ja 없는 주소.
   - 페이지 안에서 주소를 바꾸는 곳(분류 탭 등)은 /ja 를 몰라도 되게 여기서 자동으로 붙이고 뗌
   - 지금 페이지가 어디인지는 location.pathname 대신 PM_PATH() (앞의 /ja 를 뗀 주소)로 확인 */
(function () {
  var H = window.history;
  if (!H || !H.replaceState) { window.PM_PATH = function () { return location.pathname; }; window.PM_SYNC_URL = function () {}; return; }
  var JA = /^\/ja(?=[\/?#]|$)/;
  var fix = function (u) {
    if (typeof u !== 'string' || u.charAt(0) !== '/' || u.charAt(1) === '/') return u;   // 이 사이트 안의 주소만
    var bare = u.replace(JA, '');
    if (bare.charAt(0) !== '/') bare = '/' + bare;
    return document.documentElement.lang === 'ja' ? '/ja' + bare : bare;
  };
  var push = H.pushState, rep = H.replaceState;
  H.pushState = function (s, t, u) { return push.call(H, s, t, u == null ? u : fix(String(u))); };
  H.replaceState = function (s, t, u) { return rep.call(H, s, t, u == null ? u : fix(String(u))); };
  window.PM_PATH = function () { return location.pathname.replace(JA, '') || '/'; };
  /* 언어에 맞게 지금 주소의 /ja 를 붙이거나 뗌 (언어를 바꿀 때 main.js 도 부름) */
  window.PM_SYNC_URL = function () {
    var cur = location.pathname + location.search + location.hash;
    if (fix(cur) !== cur) H.replaceState(H.state, '', cur);
  };
  window.PM_SYNC_URL();
})();

/* 관리자 화면 안의 작은 탭(이용자 관리 · 주문 관리 · 관리자 페이지 CONTACT)도 큰 탭처럼 옆으로 넘김 (사장님 지시 2026-12-10)
   PM_SLIDE(나가는 칸들, 들어오는 칸들(또는 바꾼 뒤 찾는 함수), 방향 1 | -1, 바꾸기 함수) — admin.js slideTab · MATTER 목록과 같은 거리 · 시간 · 곡선
   '동작 줄이기' 설정 · 방향 0 이면 바로 바꿈 */
window.PM_SLIDE = (function () {
  var running = [];
  return function (outs, ins, dir, swap) {
    running.forEach(function (a) { a.cancel(); });
    running = [];
    outs = (outs || []).filter(Boolean);
    var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!dir || calm || !outs.length || !Element.prototype.animate) { swap(); return; }
    var dist = Math.round(Math.min(72, window.innerWidth * 0.08));
    var o = outs.map(function (el) {
      return el.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(' + (-dir * dist) + 'px)', opacity: 0 }],
        { duration: 220, easing: 'cubic-bezier(.55, 0, .75, .3)', fill: 'forwards' });
    });
    running = o;
    Promise.all(o.map(function (a) { return a.finished; })).then(function () {
      swap();
      o.forEach(function (a) { a.cancel(); });
      var targets = (typeof ins === 'function' ? ins() : ins || []).filter(Boolean);
      running = targets.map(function (el, i) {
        return el.animate([{ transform: 'translateX(' + (dir * dist) + 'px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
          { duration: 560, delay: i ? 40 : 0, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' });
      });
    }, function () {});
  };
})();

/* PC: 분류 탭은 제목 바로 오른쪽 — 제목이 바뀌어 길이가 달라지면(ALL ↔ Tropical Plant) 탭이 새 자리로 부드럽게 미끄러짐
   (제목 옆으로 넘어오는 애니메이션과 같은 시간 · 곡선). 모바일은 탭이 제목 아래라 움직일 일이 없음
   PM_TITLE_FOLLOW(제목 칸, 탭 묶음) — plant.js · group.js · contact.js 가 부름 */
window.PM_TITLE_FOLLOW = function (headEl, barEl) {
  if (!headEl || !barEl || !window.ResizeObserver || !barEl.animate) return;
  var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var spot = function () { return { x: barEl.offsetLeft, y: barEl.offsetTop }; };   // 움직이는 중인 모양(transform)과 상관없는 실제 자리
  var last = null, anim = null, still = [];
  new ResizeObserver(function () {
    var now = spot();
    if (last && (now.x !== last.x || now.y !== last.y) && !reduce.matches) {
      var dx = last.x - now.x, dy = last.y - now.y;
      if (anim) {   // 아직 미끄러지는 중이면 지금 보이는 자리에서 이어서
        var m = new DOMMatrixReadOnly(getComputedStyle(barEl).transform);
        dx += m.m41; dy += m.m42;
        anim.cancel();
      }
      anim = barEl.animate([{ transform: 'translate(' + dx + 'px, ' + dy + 'px)' }, { transform: 'none' }],
        { duration: 560, easing: 'cubic-bezier(.22, 1, .36, 1)' });
      anim.onfinish = function () { anim = null; };
      /* '판매 중인 상품만 보기' 체크(.list__tools 의 .list__sale)와 정렬(.sort)은 제자리에 — 탭 묶음과 반대로 같은 만큼 움직여 화면에서는 그대로 (사장님 지시 2026-12-21 '위치 고정, 움직이지 않게') */
      still.forEach(function (a) { a.cancel(); });
      still = [].map.call(barEl.querySelectorAll('.list__tools > .list__sale, .sort'), function (el) {
        return el.animate([{ transform: 'translate(' + (-dx) + 'px, ' + (-dy) + 'px)' }, { transform: 'none' }],
          { duration: 560, easing: 'cubic-bezier(.22, 1, .36, 1)' });
      });
    }
    last = now;
  }).observe(headEl);
  window.addEventListener('resize', function () { last = spot(); });   // 창 크기로 바뀐 자리는 그냥 기억만
};

/* 새 버전 확인 — 사이트를 새로 올린 직후에는 브라우저가 예전에 받아 둔 페이지를 잠깐(최대 10분) 그대로 다시 쓰는 일이 있어
   (그러면 장바구니처럼 새로 생긴 기능이 그 페이지에서만 안 보임), 페이지를 열 때 /version.txt 와 이 파일의 ?v= 를 비교해
   예전 페이지면 한 번 새로고침합니다. 결제 페이지(/checkout/)와 입력을 시작한 뒤에는 새로고침하지 않습니다.
   ▸ 배포할 때 모든 페이지의 ?v= 값과 version.txt 를 같은 값으로 올려 주세요. */
(function () {
  var me = document.currentScript && /[?&]v=([\w-]+)/.exec(document.currentScript.src);
  if (!me || !window.fetch || PM_PATH().indexOf('/checkout/') === 0) return;
  var typed = false;
  document.addEventListener('input', function () { typed = true; }, true);
  var check = function () {
    fetch('/version.txt', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (v) {
        v = String(v).trim();
        if (!/^[\w-]{1,40}$/.test(v) || v === me[1] || typed) return;
        var key = 'pm-reload-' + v;   // 같은 버전으로는 한 번만 (계속 새로고침되는 일 방지)
        try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) { return; }
        location.reload();
      })
      .catch(function () {});
  };
  check();
  window.addEventListener('pageshow', function (e) { if (e.persisted) check(); });   // 뒤로 가기로 돌아온 페이지도
})();

(function () {
  /* PLANT 하위 분류 — 순서 · 이름 · 메뉴 썸네일(세로 3:4, 없으면 '') */
  var CATEGORIES = [
    { id: 'tropical', name: 'Tropical Plant', img: '/assets/img/menu/tropical-plant.jpg?v=2' },
    { id: 'orchid',   name: 'Orchid',         img: '/assets/img/menu/orchid.jpg' },
    { id: 'fern',     name: 'Fern',           img: '' },
    { id: 'caudex',   name: 'Caudex',         img: '/assets/img/menu/caudex.jpg?v=2' }
  ];
  window.PM_CATEGORIES = CATEGORIES;
  window.PM_GALLERY = 'stack';   // 상품 상세 사진 보기 방식 — PC: 상품 사진을 세로로 길게 이어 붙임 (product.js) · 'stack' 세로 / 'slide' 옆으로
  window.PM_ORIGIN_MAP = true;   // 상품 화면 원산지 지도 모양 — PC: 보임 (모바일은 false · product.js · 사장님 지시 2026-12-18)
  window.PM_MAIN_TALL = true;   // 상품 상세 첫 사진(대표) 틀 — PC: 모든 제품 세로 3:4 (사장님 지시 2026-12 · product.js)
  window.PM_FIXED_TITLE = false; // 목록 제목 = 고른 분류 이름 (ALL · Tropical Plant …) — PC · 모바일 모두 (모바일도 메뉴 이름으로 바꿨다가 되돌림 · plant.js · group.js · events.js)
  window.PM_SORT_MERGE = true;  // PLANT 목록 정렬 — '판매 중인 상품만 보기' 체크를 정렬 목록 안으로 (모바일과 똑같이 · 시안 A · 사장님 지시 2027-01-02 · plant.js)
  window.PM_CONTACT_TITLE = false; // CONTACT 제목 — PC: 고른 탭 이름 (Customer Support …) · 모바일은 true = 'CONTACT' 그대로 (contact.js)
  window.PM_HC_LIST = false;     // CONTACT › Customer Support 첫 화면: PC = 왼쪽 주제 · 오른쪽 질문 (help.js) · 모바일은 true = 시안 A '주제 목록 → 질문' (사장님 지시 2026-12-25)
  window.PM_CRUMB_TOP = false;   // 상품 · 행사 화면 위치 표시 — PC: 맨 아래 · 모바일은 true = 이름 위 작은 한 줄 (product.js · events.js)
  window.PM_VENUE_LINK = false; // 행사 정보 '장소' — PC: 장소 옆에 '지도 보기' 링크 · 모바일은 true(장소 글자 자체가 링크) (events.js)

  /* COLLABORATION 하위 항목 — 순서 · 이름 · 메뉴 썸네일(세로 3:4, 없으면 '') · PLANT 분류와 같은 방식
     항목을 더하면 상단 COLLAB 탭 메뉴와 /collaboration/ 페이지 탭에 함께 생깁니다 */
  var COLLABS = [
    { id: 'gecko-in-the-library', name: 'GECKO IN THE LIBRARY', img: '/assets/img/menu/gecko-in-the-library.jpg?v=2' },
    { id: 'thichi-yuiitsumuni',   name: 'THICHI YUIITSUMUNI',   img: '/assets/img/products/thichi-bucotsu-bowl-long-4.jpg?v=6' }
  ];
  window.PM_COLLABS = COLLABS;

  /* PRODUCT 하위 항목 — 순서 · 이름 · 메뉴 썸네일(세로 3:4, 없으면 '') · PLANT 분류와 같은 방식
     제품은 관리자 페이지에서 구분을 이 항목으로 고르면 /products/ 페이지 그 탭에 나옵니다 (DB shop_products.line) */
  var PRODUCT_LINES = [
    { id: 'base-series', name: 'BASE Series', img: '/assets/img/products/terra-base-m.jpg?v=6' },
    { id: 'origin',      name: 'ORIGIN',      img: '' }
  ];
  window.PM_PRODUCT_LINES = PRODUCT_LINES;

  /* MATTER 묶음 (행사 시리즈) — 순서 · 이름 · 메뉴 썸네일(세로 3:4) · match
     행사 이름이 match 로 시작하면 그 묶음에 들어감 (예: 'THE BOTANICAL VOL.03' → THE BOTANICAL).
     항목을 더하면 상단 MATTER 메뉴와 /matter/ 페이지 탭에 함께 생김. 행사는 앱과 같은 표 matter_events (assets/js/events.js) */
  var MATTERS = [
    { id: 'the-botanical', name: 'THE BOTANICAL', match: 'THE BOTANICAL', img: '/assets/img/menu/the-botanical.jpg?v=2' }
  ];
  window.PM_MATTERS = MATTERS;

  /* 하위 카테고리 (사장님 지시 2026-12-10) — 관리자 페이지(/admin/) 각 탭에서 추가 · 이름 · 메뉴 사진 · 순서 · 삭제 (DB site_categories · supabase/web32)
     위 목록은 처음 열 때 · DB 를 못 읽을 때 쓰는 기본값. 지난번에 읽은 목록(pm-cats)이 있으면 그것으로 먼저 그리고,
     products.js 가 DB 를 새로 읽어 바뀐 것이 있으면 PM_SET_CATEGORIES 로 목록 · 메뉴를 다시 그림 (목록 배열은 그대로 두고 내용만 바꿈) */
  var CAT_LISTS = { plant: CATEGORIES, product: PRODUCT_LINES, collab: COLLABS, matter: MATTERS };
  var escC = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var putCats = function (rows) {
    if (!rows || !rows.length) return false;
    Object.keys(CAT_LISTS).forEach(function (k) {
      var list = CAT_LISTS[k];
      var next = rows.filter(function (r) { return r && r.kind === k && r.id && r.name; })
        .sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); })
        .map(function (r) {
          var c = { id: String(r.id), name: String(r.name), img: String(r.img || '') };
          if (k === 'matter') c.match = String(r.match || r.name);
          return c;
        });
      list.length = 0;
      Array.prototype.push.apply(list, next);
    });
    return true;
  };
  try { var savedCats = JSON.parse(localStorage.getItem('pm-cats') || 'null'); if (savedCats && savedCats.rows) putCats(savedCats.rows); } catch (e) { /* 기본값 */ }
  var catsShown = JSON.stringify(CAT_LISTS);
  var redrawCats = null;   // 메뉴를 다시 그리는 함수 (아래 · 사이트마다 다름)
  window.PM_SET_CATEGORIES = function (rows) {
    if (!putCats(rows)) return;
    try { localStorage.setItem('pm-cats', JSON.stringify({ rows: rows })); } catch (e) { /* 없음 */ }
    var now = JSON.stringify(CAT_LISTS);
    if (now !== catsShown) { catsShown = now; if (redrawCats) redrawCats(); }
  };

  var plantHere = PM_PATH().indexOf('/plant/') === 0 ? ' class="is-here" aria-current="page"' : '';
  var contactHere = PM_PATH().indexOf('/contact/') === 0 ? ' class="is-here" aria-current="page"' : '';
  var collabHere = PM_PATH().indexOf('/collaboration/') === 0 ? ' class="is-here" aria-current="page"' : '';
  var matterHere = PM_PATH().indexOf('/matter/') === 0 || PM_PATH().indexOf('/event/') === 0 ? ' class="is-here" aria-current="page"' : '';   // 행사 상세(/event/)도 MATTER
  var productHere = PM_PATH().indexOf('/products/') === 0 ? ' class="is-here" aria-current="page"' : '';
  /* MATTER 항목이 없으면 MATTER 탭은 내려오는 메뉴 없이 /matter/ 로 바로 이동 */
  var matterMenu = MATTERS.length ? ' data-menu="matter" aria-controls="menu-matter" aria-expanded="false"' : '';
  /* 장바구니 아이콘: 담긴 것이 있으면 처음 그릴 때부터 초록 가방 + 숫자 (자세한 확인은 뒤에 cart.js 가 다시 함)
     — 페이지를 옮길 때 검은 가방이 잠깐 보였다가 초록으로 바뀌는 깜빡임 방지 */
  var cartN = 0;
  try {
    JSON.parse(localStorage.getItem('pm-cart') || '[]').forEach(function (l) { if (l && l.id) cartN += Math.max(1, parseInt(l.qty, 10) || 1); });
  } catch (e) { cartN = 0; }
  var cartCls = cartN ? ' has-items' : '';
  var cartText = cartN > 99 ? '99+' : cartN ? String(cartN) : '';

  /* marquee: 이름이 칸보다 길면 두 줄로 내려가지 않고 한 줄로 옆으로 흐름 (COLLAB · MATTER 메뉴 — 아래 setupMarquee)
     두 메뉴는 칸(사진)을 조금 넓혀(style.css 192px) 지금 이름은 모두 한 줄에 들어감 (사장님 지시 2026-12-14) */
  /* 메뉴 사진이 없는 분류(사장님 지시 2026-12-18 · 대안 A): 그 분류의 첫 상품 사진으로 채우고, 사진도 상품도 없는 분류는 메뉴에서 숨김
     관리자 › 하위 카테고리에서 사진을 올리면 그 사진 · 상품은 products.js 가 읽은 뒤 다시 그림 (아래 PM_PRODUCTS_READY) */
  var MENU_FIELD = { plant: 'category', product: 'line', collab: 'collab' };
  var productsKnown = false;
  var firstOf = function (kind, id) {
    var f = MENU_FIELD[kind], list = window.PM_PRODUCTS || [];
    if (!f) return null;
    for (var i = 0; i < list.length; i++) { if (list[i] && list[i][f] === id) return list[i]; }
    return null;
  };
  var megaList = function (items, base, marquee, kind) {
    return items.filter(function (c) { return c.img || !productsKnown || !MENU_FIELD[kind] || firstOf(kind, c.id); }).map(function (c) {
      var p = c.img ? null : firstOf(kind, c.id);
      var src = c.img || (p && p.image) || '';
      return '        <li><a class="mega__item" href="' + base + '?c=' + escC(c.id) + '"><span class="mega__img">' +
        (src ? '<img src="' + escC(src) + '" alt="" width="720" height="960" loading="lazy">' : '') +
        '</span><span class="mega__name' + (marquee ? ' is-marquee"><span class="mega__track"><span class="mega__txt">' + escC(c.name) + '</span></span>' : '">' + escC(c.name)) + '</span></a></li>';
    }).join('\n');
  };
  var megaItems = megaList(CATEGORIES, '/plant/', false, 'plant');
  var collabItems = megaList(COLLABS, '/collaboration/', true, 'collab');
  var matterItems = megaList(MATTERS, '/matter/', true, 'matter');
  var productItems = megaList(PRODUCT_LINES, '/products/', false, 'product');

  /* 로고(PLANT MATTER 워드마크) — 아이콘처럼 SVG 로 넣어 글자색(currentColor)을 따름: 어두운 첫 화면에서 흰색
     (예전 PNG + filter 방식은 삼성 인터넷 다크 모드 등에서 흰색으로 안 바뀌는 일이 있었음 · 사장님 지시 2026-12 · 원본 assets/img/wordmark.png 를 따라 그림 · 2026-12-17 새 로고로 바꿈 — 너비는 그대로) */
  var WORDMARK = '<svg class="gnb__mark" viewBox="16 16 8016 640" aria-hidden="true" focusable="false"><g transform="translate(0,672) scale(1,-1)"><path d="M15 654 c-2 0 -3 -2 -3 -3 0 -1 0 -143 0 -316 l0 -315 3 -3 2 -2 52 0 c52 0 55 0 57 3 1 1 1 54 1 119 0 118 0 118 2 120 l2 3 72 0 c59 0 74 0 77 1 2 1 11 2 21 2 20 1 28 2 38 6 4 1 11 2 15 3 4 1 9 2 12 3 2 2 7 4 11 5 3 0 7 2 9 4 2 1 6 3 9 4 2 0 6 2 7 4 2 1 5 3 7 4 2 1 5 3 6 4 2 2 4 3 4 3 3 0 34 31 37 36 1 2 3 4 4 5 1 1 3 3 4 6 1 2 3 6 4 8 2 1 4 5 4 8 1 3 3 7 4 9 2 2 4 7 4 10 1 4 3 9 4 11 2 5 4 12 5 29 1 7 1 14 2 15 1 4 1 35 0 39 -1 1 -2 9 -3 18 -1 11 -1 16 -4 22 -1 3 -3 9 -4 12 0 4 -2 9 -4 11 -2 3 -3 8 -4 10 -1 2 -2 6 -4 7 -1 1 -3 5 -4 7 -2 5 -7 12 -12 17 -1 1 -3 4 -4 5 -2 4 -25 25 -31 28 -1 1 -4 3 -7 5 -2 1 -5 3 -6 3 -1 0 -4 2 -8 4 -4 2 -7 4 -8 4 -1 0 -4 2 -7 3 -3 3 -8 4 -12 5 -4 1 -8 2 -10 3 -5 3 -11 4 -21 5 -3 1 -11 2 -18 4 l-12 3 -145 1 c-129 0 -146 0 -148 -2z m280 -110 c6 0 13 -2 15 -3 2 0 7 -2 11 -3 8 -3 13 -5 13 -6 0 -1 2 -2 5 -3 6 -3 18 -15 21 -22 1 -2 3 -5 4 -7 2 -2 3 -6 4 -10 1 -4 2 -11 3 -14 1 -8 1 -31 0 -35 -1 -1 -2 -7 -3 -12 -1 -7 -2 -10 -4 -13 -1 -2 -3 -5 -4 -7 -1 -2 -3 -5 -4 -7 -2 -2 -4 -5 -5 -6 -1 -2 -3 -3 -3 -3 -1 0 -4 -2 -7 -4 -3 -2 -7 -4 -8 -5 -1 0 -5 -2 -9 -4 -4 -2 -8 -3 -15 -4 -5 -1 -11 -2 -13 -3 -2 0 -6 -1 -8 -1 -2 0 -6 -1 -10 -1 -6 -2 -145 -3 -148 -1 -3 2 -3 5 -3 88 0 77 0 83 2 85 1 2 5 2 78 2 42 0 81 0 88 -1z M698 654 c-2 -2 -3 -633 -1 -637 1 -2 5 -2 229 -2 230 0 230 0 232 3 1 2 1 97 0 100 -2 6 9 6 -173 6 -182 0 -173 0 -175 6 -1 1 -1 91 -1 263 0 245 0 261 -2 262 -3 2 -107 2 -109 -1z M1534 654 c-4 -2 -5 -5 -6 -12 -1 -2 -2 -6 -4 -8 -1 -3 -3 -7 -4 -10 -1 -3 -2 -7 -4 -9 -1 -2 -3 -7 -4 -10 0 -4 -2 -9 -4 -11 -1 -3 -3 -8 -4 -11 -1 -3 -2 -7 -4 -9 -1 -2 -3 -6 -4 -10 0 -3 -2 -8 -4 -10 -2 -3 -3 -8 -4 -11 -1 -3 -2 -7 -4 -9 -1 -2 -3 -7 -4 -11 -1 -5 -3 -9 -4 -11 -1 -1 -3 -6 -4 -10 -1 -4 -3 -8 -4 -10 -1 -2 -3 -6 -4 -10 -1 -4 -3 -9 -4 -10 -1 -1 -3 -6 -4 -10 -1 -4 -3 -8 -4 -11 -2 -2 -3 -6 -4 -9 -1 -4 -2 -9 -4 -11 -2 -3 -4 -8 -4 -11 -1 -4 -3 -8 -4 -10 -2 -2 -3 -6 -4 -9 -1 -3 -2 -8 -4 -10 -2 -3 -4 -8 -4 -11 -1 -4 -3 -8 -4 -10 -2 -2 -3 -6 -4 -10 -1 -3 -2 -7 -4 -9 -2 -4 -4 -7 -4 -13 -1 -2 -2 -6 -4 -8 -1 -2 -3 -6 -4 -10 -1 -4 -3 -8 -4 -10 -2 -2 -3 -6 -4 -8 0 -6 -2 -9 -4 -13 -2 -2 -3 -6 -4 -9 -1 -4 -2 -8 -4 -10 -1 -2 -3 -6 -4 -10 0 -3 -2 -8 -4 -10 -2 -3 -3 -8 -4 -11 -1 -3 -2 -7 -4 -9 -1 -2 -3 -6 -4 -10 0 -3 -2 -8 -4 -10 -1 -3 -3 -8 -4 -12 -1 -4 -3 -8 -4 -10 -1 -2 -3 -6 -4 -10 -1 -4 -3 -9 -4 -10 -1 -1 -3 -6 -4 -10 -1 -4 -3 -8 -4 -10 -1 -2 -3 -6 -4 -10 -1 -4 -3 -9 -4 -10 -1 -2 -3 -6 -4 -11 -1 -4 -3 -9 -4 -11 -2 -2 -3 -6 -4 -9 -1 -3 -2 -8 -4 -10 -2 -3 -4 -8 -4 -11 -1 -4 -3 -8 -4 -10 -2 -2 -3 -6 -4 -9 -1 -3 -2 -8 -4 -10 -2 -3 -3 -8 -4 -11 -1 -6 -2 -8 -5 -11 -2 -2 -3 -7 -1 -9 1 -1 15 -1 59 -1 56 0 57 0 59 2 3 3 6 9 8 17 1 4 3 8 4 11 2 2 3 6 4 10 1 3 2 8 4 11 2 2 4 7 4 11 1 3 3 8 4 10 2 2 3 6 4 9 1 3 2 7 4 9 1 2 3 7 4 10 0 4 2 9 4 11 2 3 3 8 4 12 1 3 2 8 4 10 1 2 3 7 4 11 2 5 3 8 6 11 l5 5 133 0 133 0 3 -4 c2 -3 4 -5 5 -7 0 -1 2 -5 3 -10 1 -4 3 -8 4 -10 1 -1 3 -6 4 -11 1 -4 3 -9 5 -11 1 -2 2 -6 3 -9 1 -3 3 -8 4 -11 2 -2 4 -7 4 -11 1 -3 3 -8 4 -10 2 -2 3 -6 4 -9 1 -3 2 -8 4 -10 1 -3 3 -8 4 -10 1 -3 2 -7 4 -10 1 -3 3 -8 4 -12 2 -8 4 -12 8 -14 4 -2 117 -2 119 1 2 2 1 9 -3 15 -1 2 -3 6 -4 10 -1 4 -3 8 -4 10 -1 2 -3 6 -4 10 -1 4 -3 9 -4 10 -1 2 -3 6 -4 11 -1 4 -3 9 -4 11 -2 2 -3 6 -4 9 -1 3 -2 8 -4 11 -2 2 -4 7 -4 10 -1 4 -3 8 -4 10 -2 2 -3 6 -4 9 -1 3 -2 8 -4 11 -2 2 -3 7 -4 10 -1 3 -2 8 -4 10 -1 2 -3 6 -4 10 -1 4 -3 8 -4 10 -2 2 -3 6 -4 8 0 5 -2 9 -4 13 -2 2 -3 6 -4 9 -1 3 -2 7 -4 9 -1 2 -3 7 -4 10 0 4 -2 9 -4 11 -1 3 -3 8 -4 11 -1 3 -2 7 -4 9 -1 2 -3 6 -4 10 0 3 -2 8 -4 11 -2 2 -3 7 -4 10 -1 3 -2 7 -3 9 -2 2 -4 7 -5 11 -1 5 -3 10 -4 11 -1 1 -3 6 -4 10 -1 4 -3 8 -4 10 -1 2 -3 6 -4 10 -1 4 -3 9 -4 10 -1 1 -3 6 -4 11 -1 4 -3 9 -5 11 -1 2 -2 6 -3 9 -1 3 -2 8 -4 11 -2 2 -4 7 -4 10 -1 4 -3 8 -4 10 -2 2 -3 6 -4 9 -1 3 -2 8 -4 11 -2 2 -3 7 -4 10 -1 2 -3 7 -4 10 -2 2 -3 7 -4 10 -1 3 -2 7 -4 9 -2 4 -4 8 -4 13 -1 2 -2 6 -4 8 -1 2 -3 6 -4 10 -1 4 -3 8 -4 10 -2 2 -3 7 -4 10 -1 3 -2 8 -4 11 -2 2 -3 7 -4 10 -1 3 -2 7 -4 9 -1 2 -3 6 -4 10 0 3 -2 8 -4 11 -2 2 -3 7 -4 10 -1 3 -2 7 -4 9 -1 2 -3 6 -4 10 0 3 -2 7 -3 10 -2 3 -4 7 -4 10 -1 4 -3 6 -4 7 -1 1 -26 1 -67 1 -59 0 -65 0 -68 -2z m69 -138 c3 -3 4 -5 5 -10 1 -4 2 -9 4 -11 2 -3 3 -8 4 -10 1 -3 3 -8 4 -10 2 -3 3 -8 4 -11 1 -3 2 -7 4 -9 1 -2 3 -7 4 -10 0 -4 2 -9 4 -11 1 -3 3 -8 4 -11 1 -3 2 -7 3 -9 2 -2 4 -7 5 -11 1 -5 3 -10 4 -11 1 -1 3 -6 4 -11 1 -4 3 -9 5 -11 1 -2 2 -6 3 -9 1 -3 2 -8 4 -10 2 -3 3 -8 4 -11 1 -3 2 -8 4 -10 1 -2 3 -6 4 -10 1 -4 3 -9 4 -11 6 -11 7 -21 4 -23 -3 -2 -172 -3 -176 -1 -4 1 -5 5 -2 11 1 2 2 6 2 9 1 2 2 6 4 9 2 2 3 7 4 10 1 2 3 7 4 10 2 2 3 7 4 10 1 3 2 7 4 9 1 2 3 7 4 10 0 4 2 9 4 11 1 3 3 8 4 11 1 3 2 7 3 9 2 2 4 7 5 11 1 5 3 10 4 11 1 2 3 6 4 11 1 4 3 9 4 11 2 2 3 6 4 9 1 3 2 8 4 11 2 2 3 7 4 10 1 3 2 8 4 10 2 3 3 7 4 10 1 4 2 8 4 11 2 2 3 6 4 8 2 12 5 15 11 9z M2097 655 c-3 -2 -3 -635 0 -638 2 -3 108 -3 110 0 2 2 2 17 2 215 0 226 0 217 4 215 1 0 2 -1 3 -3 1 -2 3 -3 4 -4 1 0 3 -2 4 -3 1 -2 2 -5 4 -6 2 -2 6 -7 11 -14 3 -5 9 -12 13 -17 2 -3 4 -5 4 -5 0 -1 2 -3 4 -5 2 -3 4 -6 4 -6 0 0 2 -3 4 -5 2 -3 4 -5 4 -6 0 0 2 -2 4 -5 4 -5 10 -12 13 -17 5 -7 9 -12 11 -14 2 -1 3 -4 4 -6 1 -1 3 -3 3 -3 1 -1 3 -3 5 -6 10 -14 14 -19 20 -26 2 -2 4 -4 4 -5 0 0 2 -3 4 -5 2 -3 4 -6 4 -6 0 -1 2 -3 4 -6 3 -3 6 -7 8 -9 2 -3 5 -7 8 -10 6 -8 11 -15 13 -18 1 -1 3 -4 4 -6 4 -3 9 -10 12 -14 1 -2 4 -6 7 -9 3 -4 6 -8 7 -9 1 -2 3 -5 5 -7 2 -2 4 -5 5 -7 1 -1 4 -5 7 -8 2 -3 6 -8 8 -11 2 -3 4 -5 5 -6 0 0 2 -2 3 -4 1 -2 3 -4 4 -5 0 0 2 -2 3 -3 1 -3 5 -9 14 -19 2 -3 5 -7 7 -9 2 -3 5 -7 8 -10 2 -3 4 -5 4 -6 0 0 2 -3 4 -5 2 -3 4 -6 4 -6 0 -1 2 -3 4 -5 4 -4 10 -12 13 -17 5 -6 9 -12 11 -14 2 -1 3 -4 4 -5 1 -1 2 -4 4 -5 3 -3 9 -11 11 -14 1 -2 3 -5 6 -8 2 -3 4 -6 5 -7 l2 -2 49 -1 50 0 2 2 3 3 0 315 c0 173 0 315 0 316 0 5 -3 5 -59 5 -48 0 -54 0 -55 -2 -2 -1 -2 -22 -2 -215 0 -145 0 -214 -1 -215 -2 -3 -5 -2 -7 2 -1 3 -3 6 -5 7 -1 2 -4 5 -6 8 -4 5 -6 7 -13 17 -2 3 -4 5 -5 6 0 0 -2 2 -3 3 -1 2 -2 5 -4 6 -2 2 -6 7 -11 14 -3 5 -9 12 -13 17 -2 3 -4 5 -4 5 0 1 -2 3 -4 6 -2 2 -4 5 -4 5 0 1 -2 3 -4 6 -3 3 -6 7 -8 9 -2 3 -5 7 -7 10 -9 11 -13 16 -14 19 -1 1 -3 3 -3 3 -1 1 -3 3 -4 5 -1 2 -3 4 -3 4 -1 1 -3 3 -5 6 -2 3 -6 8 -8 11 -3 3 -6 7 -7 8 -1 2 -3 5 -5 7 -2 2 -4 5 -5 7 -1 1 -4 5 -7 8 -2 3 -6 8 -8 11 -2 3 -4 5 -5 6 0 0 -2 2 -3 4 -1 2 -3 4 -4 5 -1 1 -2 2 -3 3 0 3 -13 19 -21 28 -2 3 -4 5 -4 5 0 1 -2 3 -4 6 -2 2 -4 5 -4 5 0 0 -2 3 -4 6 -2 2 -4 4 -4 5 0 0 -2 2 -4 5 -4 5 -10 12 -13 17 -5 7 -9 12 -11 14 -2 1 -3 4 -4 6 -1 1 -3 3 -3 3 -1 1 -3 3 -5 6 -9 13 -14 19 -20 26 -2 2 -4 5 -5 7 -1 1 -4 5 -7 9 -3 3 -6 7 -7 9 -3 4 -8 11 -12 15 -2 2 -4 4 -4 5 0 1 -2 3 -4 6 -3 3 -5 7 -6 8 -1 1 -3 4 -4 6 -2 1 -4 4 -5 5 -2 2 -3 2 -51 2 -37 0 -49 0 -50 -1z M2833 655 c-2 -2 -2 -5 -2 -53 0 -51 0 -54 3 -56 1 -1 45 -1 99 -1 93 0 97 0 98 -2 2 -2 2 -21 2 -263 0 -143 0 -261 1 -262 2 -3 5 -3 57 -3 51 0 52 0 54 2 l3 2 0 261 0 261 3 2 c2 2 3 2 100 2 90 0 98 0 99 2 2 2 3 105 0 107 -2 3 -514 3 -517 1z M3906 653 c-2 -2 -3 -633 -1 -636 2 -3 108 -3 110 0 2 2 2 19 2 234 0 156 0 233 1 234 1 3 4 1 5 -3 1 -2 3 -6 5 -9 1 -3 4 -8 4 -12 1 -4 3 -8 4 -9 1 -2 3 -6 4 -9 1 -4 3 -9 4 -11 2 -2 3 -6 4 -9 1 -3 2 -7 4 -9 1 -2 3 -6 4 -10 0 -3 2 -8 4 -10 2 -3 3 -8 4 -11 1 -3 2 -7 3 -8 2 -1 5 -7 5 -13 1 -2 2 -6 4 -8 1 -3 3 -7 4 -10 1 -3 2 -7 4 -9 1 -2 3 -7 4 -10 1 -4 3 -9 4 -11 2 -2 3 -6 4 -9 1 -3 2 -8 4 -10 2 -3 4 -8 4 -11 1 -4 3 -8 4 -10 2 -2 4 -6 4 -9 1 -4 3 -8 4 -9 1 -1 3 -6 4 -10 1 -4 3 -8 4 -10 1 -2 3 -6 4 -9 1 -4 3 -9 4 -11 2 -2 3 -6 4 -9 1 -3 2 -7 4 -9 1 -2 3 -6 4 -10 0 -3 2 -8 4 -10 2 -3 3 -8 4 -11 1 -3 2 -7 4 -9 1 -2 3 -7 4 -11 1 -3 3 -8 4 -10 2 -2 3 -6 4 -9 1 -3 3 -7 4 -10 2 -2 3 -6 4 -8 0 -6 3 -12 5 -14 1 0 2 -4 3 -7 1 -6 2 -8 7 -11 3 -2 4 -2 56 -2 l53 0 5 3 c4 3 6 6 7 13 1 2 2 5 4 7 1 3 3 7 4 11 1 4 3 9 4 10 1 1 3 6 4 10 1 4 3 8 4 10 1 2 3 6 4 10 1 4 3 9 4 10 1 1 3 5 4 9 0 3 2 7 4 9 1 2 3 6 4 10 0 3 2 8 4 11 2 2 3 7 4 10 1 3 2 7 4 9 1 2 3 6 4 10 0 3 2 8 4 11 2 2 3 7 4 10 1 3 2 7 4 9 1 2 3 6 4 10 0 3 2 8 4 11 2 2 3 7 4 10 1 3 2 7 4 9 1 2 3 7 4 11 1 3 3 8 4 10 2 2 3 6 4 9 1 3 2 7 4 9 2 4 4 8 4 13 1 2 2 6 4 8 1 2 3 6 4 10 1 4 3 8 4 10 2 2 3 6 4 8 1 6 2 10 4 12 1 2 3 6 4 10 1 3 3 8 4 10 2 2 3 6 4 8 0 6 3 12 5 13 1 1 2 5 3 8 1 3 3 8 5 12 1 3 3 7 3 8 0 5 2 9 5 11 2 1 4 2 5 4 1 1 1 2 2 2 0 0 0 -105 0 -233 l0 -232 3 -2 c4 -3 110 -3 112 0 2 3 1 632 0 635 l-2 3 -81 0 -81 0 -3 -7 c-2 -3 -4 -7 -5 -8 -1 -1 -2 -4 -3 -7 -1 -3 -2 -8 -4 -10 -2 -3 -4 -8 -4 -11 -1 -4 -3 -8 -4 -10 -2 -2 -3 -6 -4 -9 -1 -3 -3 -8 -5 -11 -1 -4 -3 -8 -3 -10 -1 -2 -2 -5 -4 -7 -1 -3 -3 -7 -4 -11 -1 -4 -3 -9 -4 -10 -1 -1 -3 -6 -4 -10 -1 -4 -3 -8 -4 -11 -2 -2 -3 -6 -4 -8 -1 -2 -2 -7 -4 -9 -2 -3 -3 -8 -4 -11 -1 -3 -2 -7 -4 -9 -1 -2 -3 -7 -4 -10 -1 -4 -3 -9 -4 -11 -2 -2 -3 -6 -4 -9 -1 -3 -3 -7 -4 -10 -2 -2 -3 -6 -4 -8 0 -5 -2 -9 -4 -13 -2 -2 -3 -6 -4 -9 -1 -3 -2 -7 -4 -9 -1 -2 -3 -7 -4 -11 -1 -3 -3 -8 -4 -10 -2 -2 -3 -6 -4 -9 -1 -3 -2 -8 -4 -10 -2 -3 -3 -8 -4 -10 -1 -2 -2 -6 -4 -8 -1 -3 -3 -7 -4 -11 -1 -4 -3 -9 -4 -10 -1 -1 -3 -6 -4 -10 -1 -4 -3 -8 -4 -11 -2 -2 -3 -5 -4 -7 0 -2 -2 -6 -3 -9 -2 -4 -4 -9 -5 -12 -1 -3 -2 -7 -4 -9 -1 -2 -3 -6 -4 -10 0 -3 -2 -8 -4 -10 -2 -3 -3 -7 -3 -9 -2 -10 -5 -13 -11 -13 -3 0 -4 1 -7 11 0 4 -2 8 -3 9 -1 1 -3 6 -4 10 -1 4 -3 8 -4 11 -2 2 -3 5 -4 7 0 2 -2 6 -3 10 -2 3 -4 8 -5 11 -1 3 -2 7 -4 9 -1 2 -3 6 -4 10 0 3 -2 8 -4 11 -2 2 -3 7 -4 10 -1 3 -2 6 -4 8 -2 3 -3 7 -4 13 -1 2 -2 6 -4 8 -1 3 -3 7 -4 10 -1 3 -2 7 -4 9 -1 2 -3 7 -4 11 -1 3 -3 8 -4 10 -2 2 -3 6 -4 9 -1 3 -2 8 -4 11 -2 2 -3 7 -4 9 -1 2 -2 6 -4 8 -1 3 -3 7 -4 11 -1 4 -3 9 -4 10 -1 1 -3 6 -4 10 -1 4 -3 8 -4 10 -1 2 -3 6 -4 9 -1 4 -3 9 -4 11 -2 2 -3 6 -4 9 -1 3 -2 7 -4 9 -1 2 -3 6 -4 10 0 3 -2 8 -4 11 -2 2 -3 7 -4 10 -1 3 -2 7 -3 8 -2 1 -5 7 -5 13 -1 2 -2 6 -4 8 -1 3 -3 7 -4 10 -1 3 -2 7 -4 9 -1 2 -3 7 -4 10 -1 4 -3 9 -4 11 -2 2 -3 6 -4 9 -1 3 -3 9 -6 14 l-5 10 -81 0 c-74 0 -81 0 -82 -2z M5018 654 c-3 -2 -8 -11 -10 -18 -1 -3 -3 -8 -4 -10 -2 -2 -3 -6 -4 -9 -1 -3 -2 -8 -4 -10 -2 -3 -3 -8 -4 -10 -1 -3 -3 -8 -4 -10 -2 -3 -3 -8 -4 -11 -1 -3 -2 -7 -4 -9 -2 -4 -4 -8 -4 -13 -1 -2 -2 -6 -4 -8 -1 -2 -3 -6 -4 -10 -1 -4 -3 -8 -4 -10 -2 -2 -3 -7 -4 -10 -1 -3 -2 -8 -4 -10 -2 -3 -3 -8 -4 -11 -1 -3 -2 -7 -4 -9 -1 -2 -3 -6 -4 -10 0 -3 -2 -8 -4 -10 -2 -3 -3 -8 -4 -11 -1 -3 -2 -7 -4 -9 -1 -2 -3 -6 -4 -10 0 -3 -2 -8 -4 -10 -1 -3 -3 -8 -4 -12 -1 -4 -3 -8 -4 -10 -1 -2 -3 -6 -4 -10 -1 -4 -3 -9 -4 -10 -1 -1 -3 -6 -4 -10 -1 -4 -3 -8 -4 -10 -1 -2 -3 -6 -4 -10 -1 -4 -3 -9 -4 -12 -2 -2 -4 -7 -4 -10 -1 -4 -3 -8 -4 -10 -2 -2 -3 -6 -4 -9 -1 -3 -2 -8 -4 -10 -2 -3 -4 -8 -4 -11 -1 -4 -3 -8 -4 -10 -2 -2 -3 -6 -4 -9 -1 -3 -2 -8 -4 -10 -2 -3 -3 -8 -4 -11 -1 -3 -2 -8 -4 -10 -1 -2 -3 -6 -4 -10 -1 -4 -3 -8 -4 -10 -2 -2 -3 -6 -4 -8 0 -5 -2 -9 -4 -13 -2 -2 -3 -6 -4 -9 -1 -3 -2 -8 -4 -10 -1 -3 -3 -8 -4 -10 -1 -3 -2 -8 -4 -10 -2 -3 -3 -8 -4 -11 -1 -3 -2 -7 -4 -9 -1 -2 -3 -6 -4 -10 0 -3 -2 -8 -4 -10 -2 -3 -3 -8 -4 -11 -1 -4 -2 -8 -4 -10 -1 -3 -3 -7 -4 -11 -1 -4 -3 -9 -4 -10 -1 -1 -3 -6 -4 -10 -1 -4 -3 -8 -4 -10 -1 -2 -3 -6 -4 -10 -1 -4 -3 -8 -4 -10 -1 -1 -3 -7 -5 -12 l-2 -9 2 -2 c2 -2 5 -2 57 -2 65 0 61 -1 64 13 1 3 2 8 4 10 2 3 3 7 4 10 1 4 2 8 4 10 1 2 3 6 4 10 0 3 2 8 4 10 1 3 3 8 4 12 1 4 3 8 4 11 2 2 3 6 4 10 1 3 2 8 4 11 2 2 4 7 4 11 1 3 3 8 4 10 2 2 3 6 4 9 1 3 2 7 3 8 1 1 3 5 5 8 l3 7 133 0 133 0 5 -5 c3 -4 4 -6 6 -12 1 -5 3 -10 5 -12 1 -2 2 -6 3 -9 1 -3 2 -8 4 -10 2 -3 3 -8 4 -11 1 -3 2 -8 4 -10 2 -3 3 -7 4 -10 1 -4 2 -8 4 -10 1 -2 3 -6 4 -10 0 -3 2 -8 4 -10 1 -3 3 -8 4 -12 1 -4 3 -8 4 -11 2 -2 3 -6 4 -9 1 -8 3 -11 7 -15 l3 -4 58 0 c56 0 58 0 60 2 2 3 0 11 -4 16 -2 3 -3 7 -4 13 -1 2 -2 6 -4 8 -1 3 -3 7 -4 10 -1 3 -2 8 -4 11 -1 2 -3 7 -4 10 -1 2 -2 7 -4 10 -2 2 -3 7 -4 10 -1 3 -2 7 -4 9 -1 2 -3 6 -4 10 0 3 -2 8 -4 11 -2 2 -3 7 -4 10 -1 3 -2 7 -3 9 -2 2 -4 7 -5 11 -1 5 -3 10 -4 11 -1 1 -3 6 -4 10 -1 4 -3 8 -4 10 -1 2 -3 6 -4 10 -1 4 -3 9 -4 10 -1 1 -3 6 -4 11 -1 4 -3 9 -5 11 -1 2 -2 6 -3 9 -1 3 -2 8 -4 11 -2 2 -4 7 -4 10 -1 4 -3 8 -4 10 -2 2 -3 6 -4 9 -1 3 -2 8 -4 11 -2 2 -3 7 -4 10 -1 2 -3 7 -4 10 -2 2 -3 7 -4 10 -1 3 -2 7 -4 9 -2 4 -4 8 -4 13 -1 2 -2 6 -4 8 -1 2 -3 6 -4 10 -1 4 -3 8 -4 10 -2 2 -3 7 -4 10 -1 3 -2 8 -4 11 -2 2 -3 7 -4 10 -1 3 -2 7 -4 9 -1 2 -3 6 -4 10 0 3 -2 8 -4 11 -2 2 -3 7 -4 10 -1 3 -2 7 -4 9 -1 2 -3 6 -4 10 0 3 -2 8 -4 10 -1 3 -3 8 -4 12 -1 4 -3 8 -4 10 -1 2 -3 6 -4 10 -1 4 -3 9 -4 10 -1 1 -3 6 -4 10 -1 4 -3 8 -4 10 -1 2 -3 6 -4 10 -1 4 -3 9 -4 12 -2 2 -4 7 -4 10 -1 4 -3 8 -4 10 -2 2 -3 6 -4 9 -1 3 -2 8 -4 11 -2 2 -4 7 -4 10 -1 4 -3 8 -4 10 -2 2 -3 6 -4 10 -1 3 -2 7 -3 8 -1 1 -3 5 -4 8 l-3 7 -65 0 c-41 0 -66 0 -67 -1z m67 -137 c1 -2 3 -6 3 -9 1 -4 3 -9 4 -11 2 -2 3 -6 4 -9 1 -3 2 -7 4 -9 1 -2 3 -7 4 -10 0 -4 2 -9 4 -11 2 -3 3 -8 4 -11 1 -4 2 -8 4 -10 1 -3 3 -7 4 -11 1 -4 3 -9 4 -10 1 -2 3 -6 4 -11 1 -4 3 -9 4 -11 2 -2 3 -6 4 -10 1 -3 2 -7 4 -9 2 -4 4 -7 4 -13 1 -2 2 -6 4 -8 2 -3 3 -7 4 -10 1 -4 2 -8 4 -10 1 -2 3 -6 4 -10 0 -3 2 -7 3 -9 2 -5 8 -20 9 -24 0 -1 -1 -3 -1 -4 -3 -4 -175 -4 -178 -1 -3 3 -2 14 3 20 1 2 3 6 4 10 0 3 2 8 4 10 1 3 3 8 4 12 1 4 3 8 4 11 2 2 3 6 4 10 1 3 2 8 4 11 2 2 3 7 4 10 1 2 3 7 4 10 2 2 3 7 4 10 1 3 2 7 4 9 1 2 3 7 4 10 0 4 2 9 4 11 1 3 3 8 4 11 1 3 2 7 3 9 2 2 4 7 5 11 1 5 3 10 4 11 1 1 3 6 4 11 1 4 3 9 5 11 1 2 2 6 3 9 2 7 3 10 7 13 4 4 5 4 6 1z M5510 654 c-5 -2 -5 -3 -5 -58 l1 -49 2 -2 c2 -1 23 -1 98 -1 103 0 102 0 102 -5 0 -1 0 -118 0 -261 l0 -259 3 -2 c4 -3 110 -3 112 0 1 1 1 85 1 263 0 236 0 261 2 262 1 2 11 2 98 2 79 0 98 0 99 1 2 2 2 5 2 53 0 51 0 54 -3 56 -2 1 -508 1 -512 0z M6146 653 c-2 -2 -3 -105 0 -107 1 -2 11 -2 98 -2 77 0 98 0 99 -1 2 -1 2 -17 2 -263 0 -143 0 -261 1 -262 2 -3 5 -3 58 -3 53 0 56 0 58 3 1 1 1 119 1 262 0 246 0 262 2 263 1 1 22 1 99 1 87 0 97 0 98 2 3 2 2 105 0 107 -1 2 -20 2 -258 2 -238 0 -257 0 -258 -2z M6846 654 c-2 -1 -3 -2 -4 -5 -1 -4 -1 -629 0 -631 2 -3 2 -3 236 -3 228 0 232 0 233 2 1 1 1 19 1 51 0 32 0 50 -1 51 -1 2 -4 2 -174 2 -112 0 -174 0 -175 1 -6 2 -6 1 -6 81 l0 74 3 2 2 2 162 0 c109 0 164 0 166 1 6 2 6 3 6 54 0 51 0 52 -6 54 -2 1 -57 1 -166 1 l-162 0 -2 2 -3 2 0 73 0 73 3 2 2 2 170 0 c93 0 170 0 171 1 3 2 3 5 3 54 0 49 0 52 -3 54 -2 1 -452 1 -456 0z M7545 654 c-5 -2 -4 21 -5 -320 l0 -315 3 -2 c4 -3 110 -3 112 0 1 1 1 40 1 119 0 127 0 124 5 124 10 0 32 0 35 -1 4 -1 6 -2 8 -5 2 -3 4 -5 5 -5 0 -1 2 -3 3 -5 1 -2 3 -4 3 -4 1 -1 3 -3 5 -6 2 -3 6 -8 8 -11 3 -3 6 -7 7 -8 2 -4 6 -9 11 -14 2 -2 5 -5 6 -7 2 -3 5 -7 8 -10 3 -4 6 -8 7 -10 2 -2 4 -5 6 -7 3 -3 7 -9 14 -17 3 -3 5 -5 5 -6 0 -1 6 -9 12 -14 1 -2 3 -5 4 -6 1 -1 3 -4 4 -6 6 -5 12 -13 12 -14 0 -1 6 -9 12 -14 1 -2 3 -5 4 -6 1 -1 3 -4 4 -6 6 -5 12 -13 12 -14 0 -1 5 -8 12 -15 2 -2 4 -5 5 -7 1 -2 2 -3 3 -3 1 0 2 -1 3 -3 0 -2 3 -6 5 -8 2 -2 4 -6 5 -7 4 -6 3 -6 75 -6 65 0 67 0 68 2 3 2 2 5 -4 12 -3 3 -7 8 -9 10 -2 3 -5 7 -7 9 -2 3 -4 5 -4 5 0 1 -2 3 -4 6 -2 2 -4 5 -4 5 0 1 -7 10 -12 15 -1 1 -3 4 -4 5 -1 1 -2 4 -4 5 -3 3 -9 11 -11 14 -1 3 -7 10 -13 17 -6 7 -12 14 -13 17 -2 3 -8 11 -11 14 -2 1 -3 4 -4 5 -1 1 -3 4 -4 5 -5 5 -12 14 -12 15 0 0 -2 3 -4 6 -2 2 -4 4 -4 5 0 0 -2 2 -4 5 -4 4 -9 10 -16 20 -7 9 -12 16 -15 19 -2 2 -4 5 -6 7 -1 2 -4 6 -7 9 -2 3 -6 8 -8 11 -2 3 -4 5 -5 6 -2 0 -7 12 -6 13 1 2 8 3 15 3 8 0 17 2 25 5 4 1 11 2 14 3 4 0 10 2 14 4 3 2 9 3 11 4 6 1 9 2 12 5 1 1 3 2 6 3 2 1 5 2 7 4 2 1 5 3 7 4 2 0 5 3 8 5 2 1 5 3 5 3 1 0 3 2 6 5 3 2 7 6 9 7 6 5 8 7 12 12 2 3 6 6 8 9 6 7 10 12 12 18 2 2 4 5 5 6 1 1 2 4 3 7 1 3 2 6 4 8 1 2 3 6 4 10 0 3 2 9 4 13 4 10 4 18 4 52 0 34 0 44 -5 55 -1 3 -2 8 -3 11 -1 3 -3 9 -4 13 -2 4 -4 8 -4 10 -1 1 -2 4 -4 5 -1 2 -3 5 -4 8 -2 4 -3 6 -12 16 -4 5 -14 15 -19 20 -3 1 -6 4 -8 6 -2 2 -5 4 -6 5 -2 1 -5 3 -7 4 -2 2 -5 3 -8 4 -2 1 -6 2 -8 4 -2 2 -6 3 -9 4 -2 1 -7 3 -10 4 -2 2 -7 3 -11 4 -4 1 -9 2 -12 3 -6 3 -15 5 -29 6 -5 0 -11 1 -13 2 -3 0 -7 1 -10 1 -4 0 -9 1 -12 2 -6 1 -284 2 -289 0z m296 -111 c4 0 9 -2 11 -3 2 -1 7 -3 12 -4 4 -1 10 -3 13 -5 3 -1 6 -3 7 -3 1 0 3 -2 11 -10 4 -4 9 -9 9 -10 0 -1 2 -4 3 -7 5 -7 6 -14 6 -36 0 -20 -1 -29 -4 -34 -2 -2 -4 -6 -5 -8 -1 -3 -3 -7 -5 -8 -9 -9 -12 -13 -16 -14 -2 -1 -5 -3 -7 -5 -3 -2 -6 -3 -11 -4 -4 -1 -10 -2 -12 -4 -9 -4 -15 -4 -107 -5 -83 0 -87 0 -89 2 -1 2 -2 155 0 158 1 2 1 2 89 2 53 -1 90 -1 95 -2z"/></g></svg>';
  var TOP = `  <!-- ───────── 상단 바 ───────── -->
  <header class="gnb">
    <a class="gnb__logo" href="/" aria-label="PLANT MATTER 홈" data-i18n-attr="aria-label: home">
      ${WORDMARK}
    </a>

    <nav class="gnb__menu" aria-label="주요 메뉴" data-i18n-attr="aria-label: menu">
      <a href="/plant/" data-label="PLANT" data-menu="plant"${plantHere} aria-controls="menu-plant" aria-expanded="false">PLANT</a>
      <a href="/products/" data-label="PRODUCT" data-menu="product"${productHere} aria-controls="menu-product" aria-expanded="false">PRODUCT</a>
      <a href="/collaboration/" data-label="COLLAB" data-menu="collab"${collabHere} aria-controls="menu-collab" aria-expanded="false">COLLAB</a>
      <a href="/matter/" data-label="MATTER"${matterMenu}${matterHere}>MATTER</a>
      <a href="/contact/" data-label="CONTACT"${contactHere}>CONTACT</a>
    </nav>

    <div class="gnb__util">
      <button class="icon-btn" type="button" data-search-open aria-label="검색" data-i18n-attr="aria-label: search" aria-controls="search" aria-expanded="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>
      </button>
      <a class="icon-btn icon-acct" href="/account/" aria-label="내 정보" data-i18n-attr="aria-label: account">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3-7 8-7s8 2 8 7"/></svg>
        <span class="alert-badge" data-rs-badge hidden></span>   <!-- 안 본 재입고 알림 수 (빨강 · shop.js rsBadge · 사장님 지시 2026-12-22) -->
      </a>
      <button class="icon-btn icon-cart${cartCls}" type="button" data-cart-open aria-label="장바구니" data-i18n-attr="aria-label: cart" aria-controls="cart-drawer" aria-expanded="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path class="bag__body" d="M4.5 8.5h15l-1.2 12h-12.6z"/><path d="M8.5 8.5V7a3.5 3.5 0 0 1 7 0v1.5"/></svg>
        <span class="cart-badge" data-cart-count${cartN ? '' : ' hidden'}>${cartText}</span>
      </button>
    </div>
  </header>

  <!-- ───────── PLANT 탭 아래로 내려오는 메뉴 (분류는 위 CATEGORIES) ───────── -->
  <div class="mega" id="menu-plant" aria-hidden="true">
    <div class="mega__panel" aria-label="PLANT">
      <ul class="mega__list">
${megaItems}
      </ul>
    </div>
    <div class="mega__dim" data-menu-close></div>
  </div>

  <!-- ───────── PRODUCT 탭 아래로 내려오는 메뉴 (항목은 위 PRODUCT_LINES) — PLANT 메뉴와 같은 모양 ───────── -->
  <div class="mega" id="menu-product" aria-hidden="true">
    <div class="mega__panel" aria-label="PRODUCT">
      <ul class="mega__list">
${productItems}
      </ul>
    </div>
    <div class="mega__dim" data-menu-close></div>
  </div>

${MATTERS.length ? `  <!-- ───────── MATTER 탭 아래로 내려오는 메뉴 (항목은 위 MATTERS) — PLANT 메뉴와 같은 모양 ───────── -->
  <div class="mega" id="menu-matter" aria-hidden="true">
    <div class="mega__panel" aria-label="MATTER">
      <ul class="mega__list">
${matterItems}
      </ul>
    </div>
    <div class="mega__dim" data-menu-close></div>
  </div>
` : ''}
  <!-- ───────── COLLABORATION 탭 아래로 내려오는 메뉴 (항목은 위 COLLABS) — PLANT 메뉴와 같은 모양 ───────── -->
  <div class="mega" id="menu-collab" aria-hidden="true">
    <div class="mega__panel" aria-label="COLLAB">
      <ul class="mega__list">
${collabItems}
      </ul>
    </div>
    <div class="mega__dim" data-menu-close></div>
  </div>
`;

  /* ---------- 사업자 정보 — 하단 · 이용약관 · 개인정보처리방침이 함께 씀 (두 사이트 layout.js 에 똑같이) ----------
     전자상거래법 제10조에 따라 모든 페이지 하단에 표시. 통신판매업 신고증(제2026-용인수지-3916호 · 2026-12-09 소재지 변경) 기준.
     빈 값('')인 항목은 화면에 안 보임 · 신고증의 생년월일 같은 다른 개인정보는 넣지 않음
     이용약관 · 개인정보처리방침 본문의 <span data-biz="email"> 같은 칸도 여기 값으로 채움 (없으면 그 줄을 숨김) */
  var BIZ = {
    name: '플랜트매터 (PLANT MATTER)',
    ceo: '이성범',
    bizNo: '740-10-03079',   // 사업자등록번호 — '사업자정보확인'(공정거래위원회) 링크도 이 번호로
    mailOrderNo: '제2026-용인수지-3916호',
    escrowMid: 'plantmat46',   // 구매안전서비스(KG이니시스 에스크로) 상점아이디 — 하단 마크 · '가입 사실 확인' 링크 (비우면 안 보임) · 2026-12-23 넣었다가 확인 창이 '중지 또는 해지'라 숨김 → 2026-12-28 확인 창 '인증 (2026-12-23 ~ 2027-12-22)' 이라 다시 켬
    addr: '경기도 용인시 수지구 용구대로2771번길 66, 상가동 지하1층 B04호 (죽전동, 용인수지벽산타운2단지)',
    phone: '010-8746-3917',  // 고객센터 전화 (하단 '대표번호')
    hours: '평일 10:00 - 18:00',   // 고객센터 운영 시간 (대표번호 옆에 괄호로)
    email: 'plantmatter.biz@gmail.com',   // 고객 문의 이메일
    privacyOfficer: '이성범',
    hosting: 'GitHub, Supabase',
    courier: '',             // 택배사 (개인정보처리방침 › 처리 위탁에 표시)
    instagram: 'plant.matter_',   // 인스타그램 계정 이름 — 하단 '소셜 미디어'에 나옴
    kakao: ''                // 카카오톡 채널 주소 (예: https://pf.kakao.com/_abcd)
  };
  var escH = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  /* 탬버린즈처럼: 위 — 묶음별 링크 (고객서비스 · 법적 고지 · 소셜 미디어) / 아래 — 사업자 정보 한 줄 ('|' 로 구분) + 사업자정보확인 */
  var footCol = function (key, title, links) {
    links = links.filter(Boolean);
    return links.length ? '<section class="foot__col"><h2 data-i18n="' + key + '">' + title + '</h2><ul>' + links.join('') + '</ul></section>' : '';
  };
  /* 주문 조회 (사장님 지시 2026-12-10): 로그인했으면 마이페이지 › 주문 내역, 안 했으면 비회원 주문 조회 (/order/)
     누르는 순간 다시 확인해 주소를 맞춤 — 같은 화면에서 로그인 · 로그아웃해도 맞게 (로그인 정보 'pm-web-auth' = auth.js storageKey) */
  var ordersHref = function () { var on = false; try { on = Boolean(localStorage.getItem('pm-web-auth')); } catch (e) {} return on ? '/account/#orders' : '/order/'; };
  if (!window.PM_ORDERS_LINK) {
    window.PM_ORDERS_LINK = true;
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[data-orders-link]') : null;
      if (a) a.setAttribute('href', ordersHref());
    }, true);
  }
  var footLink = function (key, label, href, extra) { return '<li><a href="' + href + '"' + (extra || '') + ' data-i18n="' + key + '">' + label + '</a></li>'; };
  var OUT = ' target="_blank" rel="noopener"';
  var bizDigits = BIZ.bizNo.replace(/\D/g, '');
  var bizBit = function (key, label, value, html, wrap) { return value ? '<span class="foot__bi' + (wrap ? ' is-wrap' : '') + '">' + (key ? '<span data-i18n="' + key + '">' + label + '</span>: ' : '') + (html || escH(value)) + '</span>' : ''; };
  /* 구매안전서비스 표시 (전자상거래법 · 현금 결제를 받으므로 · 사장님 2026-12-23) — 이니시스가 준 인증마크(에스크로 60x60 gray)와 가입 사실 확인 창
     모바일은 사업자 정보를 접어 두어도 이 줄은 늘 보임 · PC 는 이니시스 코드처럼 작은 창(565×683)으로, 모바일은 새 탭으로 엶 */
  var ESCROW_URL = BIZ.escrowMid ? 'https://mark.inicis.com/mark/escrow_popup_v3.php?mid=' + encodeURIComponent(BIZ.escrowMid) : '';
  var ESCROW = ESCROW_URL ? '<div class="foot__escrow">'
    + '<a class="foot__escrow-mark" href="' + ESCROW_URL + '"' + OUT + ' data-escrow-check aria-label="구매안전서비스 가입 사실 확인" data-i18n-attr="aria-label: footEscrowAria">'
    + '<img src="https://image.inicis.com/mkt/certmark/escrow/escrow_60x60_gray.png" alt="" width="30" height="30" loading="lazy" onerror="this.parentNode.hidden=true"></a>'
    + '<p><span class="foot__escrow-t" data-i18n="footEscrow">구매안전서비스</span> <span data-i18n="footEscrowText">현금(계좌이체 · 무통장입금)으로 결제하실 때 플랜트매터가 가입한 KG이니시스의 구매안전서비스(에스크로)를 이용하실 수 있습니다.</span>'
    + ' <a class="foot__check" href="' + ESCROW_URL + '"' + OUT + ' data-escrow-check data-i18n="footEscrowCheck">가입 사실 확인</a></p></div>' : '';
  if (ESCROW_URL && !window.PM_ESCROW_LINK) {
    window.PM_ESCROW_LINK = true;
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[data-escrow-check]') : null;
      if (!a || !window.matchMedia('(hover: hover) and (min-width: 900px)').matches) return;   // 모바일 · 태블릿은 새 탭 그대로
      var w = window.open(a.href, 'mark', 'scrollbars=no,resizable=no,width=565,height=683');
      if (w) e.preventDefault();
    });
  }
  var FOOT_INFO = '<div class="foot__cols">'
    + footCol('footColCs', '고객서비스', [
      footLink('footOrders', '주문 조회', ordersHref(), ' data-orders-link'),   // 로그인 → 마이페이지 › 주문 내역 · 아니면 비회원 주문 조회 /order/ (사장님 지시 2026-12-10)
      footLink('footReturns', '배송 · 교환 · 환불', '/guide/'),
      footLink('footInquiry', '1:1 문의하기', '/contact/'),   // 1:1 문의 = CONTACT 맨 앞 CUSTOMER SUPPORT (inquiry.js · 답변은 이용자 관리 · 사장님 지시 2026-12-10 · 2026-12-14)
      footLink('footB2B', '도매 문의', '/contact/?c=b2b'),
      footLink('footCollab', '협업 제안', '/contact/?c=collab')
    ])
    + footCol('footColLegal', '법적 고지', [
      footLink('footNotice', '공지사항', '/notice/'),   // 공지사항 (notice.js · 사장님 지시 2026-12-10)
      footLink('footTerms', '이용약관', '/terms/'),
      footLink('footPrivacy', '개인정보처리방침', '/privacy/', ' class="is-strong"')
    ])
    + footCol('footColSocial', '소셜 미디어', [
      BIZ.instagram ? footLink('footInstagram', '인스타그램', 'https://www.instagram.com/' + encodeURIComponent(BIZ.instagram) + '/', OUT) : '',
      BIZ.kakao ? footLink('footKakao', '카카오톡', BIZ.kakao, OUT) : ''
    ])
    + '</div>\n    <div class="foot__legal"><p class="foot__biz">'
    + [
      bizBit('', '', BIZ.name),
      bizBit('footBizNo', '사업자등록번호', BIZ.bizNo),
      bizBit('footCeo', '대표자', BIZ.ceo),
      bizBit('', '', BIZ.addr, '', true),   // 주소만 중간에서 줄바꿈 (나머지는 한 덩어리로)
      bizBit('footTel', '대표번호', BIZ.phone, BIZ.phone ? '<a href="tel:' + BIZ.phone.replace(/[^\d+]/g, '') + '">' + escH(BIZ.phone) + '</a>' + (BIZ.hours ? ' (' + escH(BIZ.hours) + ')' : '') : ''),
      bizBit('footEmail', '이메일', BIZ.email, BIZ.email ? '<a href="mailto:' + escH(BIZ.email) + '">' + escH(BIZ.email) + '</a>' : ''),
      bizBit('footPrivacyOfficer', '개인정보 보호 책임자', BIZ.privacyOfficer),
      bizBit('footHosting', '호스팅 서비스 사업자', BIZ.hosting),
      bizBit('footMailOrder', '통신판매업신고', BIZ.mailOrderNo)
    ].filter(Boolean).join('<span class="foot__sep" aria-hidden="true"> | </span>')
    + (bizDigits.length === 10 ? ' <a class="foot__check" href="https://www.ftc.go.kr/bizCommPop.do?wrkr_no=' + bizDigits + '"' + OUT + ' data-i18n="footBizCheck">사업자정보확인</a>' : '')
    + '</p>' + ESCROW + '</div>';

  var BOTTOM = `  <!-- ───────── 하단 ───────── -->
  <footer class="foot">
    ${FOOT_INFO}
    <div class="foot__bar">
      <span class="foot__copy">© PLANT MATTER</span>
      <button class="foot__lang" type="button" data-lang-open aria-controls="lang-drawer" aria-expanded="false"><span data-i18n="footLang">VIEW IN KOREAN</span><svg viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg></button>
    </div>
  </footer>

  <!-- ───────── 검색 ───────── -->
  <div class="search" id="search" aria-hidden="true">
    <div class="search__panel" role="dialog" aria-modal="true" aria-label="검색" data-i18n-attr="aria-label: search">
      <form class="search__form" role="search">
        <label class="sr-only" for="search-input" data-i18n="searchLabel">검색어</label>
        <input id="search-input" type="search" name="q" placeholder="식물 이름, 학명으로 검색" data-i18n-attr="placeholder: searchPlaceholder" autocomplete="off">
        <button class="icon-btn" type="submit" aria-label="검색하기" data-i18n-attr="aria-label: searchSubmit">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>
        </button>
      </form>
      <p class="search__msg" aria-live="polite"></p>
      <div class="search__browse" data-search-browse></div>   <!-- 검색어가 없을 때 보이는 추천 (main.js renderBrowse) -->
      <ul class="search__results"></ul>
      <button class="search__close" type="button" data-search-close>CLOSE</button>
    </div>
    <div class="search__dim" data-search-close></div>
  </div>

  <!-- ───────── 언어 설정 (오른쪽에서 열리는 창) ───────── -->
  <div class="drawer" id="lang-drawer" aria-hidden="true">
    <div class="drawer__dim" data-drawer-close></div>
    <section class="drawer__panel" role="dialog" aria-modal="true" aria-labelledby="lang-title">
      <header class="drawer__head">
        <h2 id="lang-title" data-i18n="langTitle">언어 설정</h2>
        <button class="icon-btn drawer__close" type="button" data-drawer-close aria-label="닫기" data-i18n-attr="aria-label: close">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>
        </button>
      </header>
      <form class="drawer__body" id="lang-form">
        <label class="drawer__label" for="lang-select" data-i18n="language">언어 선택</label>
        <div class="select">
          <select id="lang-select" name="lang">
            <option value="ko" lang="ko">한국어</option>
            <option value="en" lang="en">English</option>
            <option value="ja" lang="ja">日本語</option>
          </select>
          <svg class="select__chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg>
        </div>
        <button class="btn-solid" type="submit" data-i18n="langApply">적용하기</button>
      </form>
    </section>
  </div>

  <div class="toast" role="status" aria-live="polite"></div>
`;

  /* COLLABORATION 메뉴의 긴 이름: 칸에 다 들어가면 그대로, 넘치면 한쪽(왼쪽)으로만 계속 흐름 —
     뒤에 같은 이름을 하나 더 이어 붙여 끊김 없이 돌고, 한 바퀴마다 처음 자리에서 잠깐 멈춤
     PC(마우스) 는 그 이름에 마우스를 올렸을 때만, 모바일(터치) 은 메뉴가 열려 있는 동안 항상.
     '동작 줄이기' 설정이면 움직이지 않고 끝을 … 으로 줄임 (style.css) */
  function setupMarquee() { ['menu-collab', 'menu-matter'].forEach(setupMarqueeIn); }
  function setupMarqueeIn(menuId) {
    var hover = window.matchMedia('(hover: hover)').matches;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    var menu = document.getElementById(menuId);
    if (!menu || !Element.prototype.animate) return;
    var boxes = Array.prototype.slice.call(menu.querySelectorAll('.mega__name.is-marquee'));
    var runs = boxes.map(function (box) {
      var track = box.querySelector('.mega__track');
      var txt = track.querySelector('.mega__txt');
      var anim = null;
      var over = function () { return txt.offsetWidth - box.clientWidth; };
      var stop = function () { if (anim) { anim.cancel(); anim = null; } };
      var start = function () {
        if (over() <= 1 || reduce.matches || anim) return;
        var dup = track.querySelector('.mega__dup');
        if (!dup) {                                    // 이어 붙는 두 번째 이름 (읽어 주기에서는 숨김)
          dup = txt.cloneNode(true);
          dup.classList.add('mega__dup');
          dup.setAttribute('aria-hidden', 'true');
          track.appendChild(dup);
        }
        var d = dup.offsetLeft - txt.offsetLeft;       // 이름 하나 + 사이 간격 = 한 바퀴
        var wait = hover ? 400 : 1400;                 // 한 바퀴마다 처음 자리에서 멈춤 (마우스는 짧게)
        var slide = d / 30 * 1000;                     // 1초에 30px 정도
        var total = wait + slide;
        anim = track.animate([
          { transform: 'translateX(0)', offset: 0 },
          { transform: 'translateX(0)', offset: wait / total },
          { transform: 'translateX(' + (-d) + 'px)', offset: 1 }
        ], { duration: total, iterations: Infinity });
      };
      var link = box.closest('.mega__item');
      if (hover) {
        link.addEventListener('mouseenter', start);
        link.addEventListener('mouseleave', stop);
        link.addEventListener('focus', start);
        link.addEventListener('blur', stop);
      }
      return { start: start, stop: stop };
    });
    /* 모바일: 메뉴가 열리면 흐르기 시작, 닫히면 멈춤 */
    if (!hover) {
      var sync = function () { runs.forEach(function (r) { if (menu.classList.contains('is-open')) r.start(); else r.stop(); }); };
      new MutationObserver(sync).observe(menu, { attributes: true, attributeFilter: ['class'] });
    }
    /* 글꼴이 늦게 들어오거나 화면 크기가 바뀌면 길이를 다시 잼 */
    var restart = function () { runs.forEach(function (r) { r.stop(); }); if (!hover && menu.classList.contains('is-open')) runs.forEach(function (r) { r.start(); }); };
    window.addEventListener('resize', restart);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(restart);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupMarquee);
  else setTimeout(setupMarquee, 0);
  /* 하위 카테고리가 바뀌면 (PM_SET_CATEGORIES) 내려오는 메뉴 4개를 다시 그림 */
  redrawCats = function () {
    [['plant', CATEGORIES, '/plant/'], ['product', PRODUCT_LINES, '/products/'], ['collab', COLLABS, '/collaboration/', true], ['matter', MATTERS, '/matter/', true]].forEach(function (m) {
      var ul = document.querySelector('#menu-' + m[0] + ' .mega__list');
      if (ul) ul.innerHTML = megaList(m[1], m[2], m[3], m[0]);
    });
    setupMarquee();
  };
  /* 상품을 다 읽으면 메뉴를 한 번 더 그림 — 사진 없는 분류에 첫 상품 사진 · 빈 분류 숨김 (products.js 는 defer 라 DOMContentLoaded 때 PM_PRODUCTS_READY 가 있음) */
  document.addEventListener('DOMContentLoaded', function () {
    if (window.PM_PRODUCTS_READY) window.PM_PRODUCTS_READY.then(function () { productsKnown = true; redrawCats(); });
  });

  function insertHere(html) { document.currentScript.insertAdjacentHTML('afterend', html); }
  window.PM_LAYOUT = {
    top: function () { insertHere(TOP); },
    bottom: function () {
      insertHere(BOTTOM);
      /* 이용약관 · 개인정보처리방침 본문의 사업자 정보 칸 채우기 */
      document.querySelectorAll('[data-biz]').forEach(function (el) {
        var v = BIZ[el.getAttribute('data-biz')];
        if (v) { el.textContent = v; return; }
        var row = el.closest('[data-biz-row]');
        if (row) row.hidden = true;
      });

      /* 표 제목 사이 간격을 모두 같게 (table[data-even] · 개인정보처리방침 국외 이전 표)
         칸 너비 = 제목 글자 폭 + 같은 간격 — 글자 폭은 CSS 로 알 수 없어 여기서 잼 (글꼴이 늦게 와도 다시) */
      var evenTables = function () {
        Array.prototype.forEach.call(document.querySelectorAll('table[data-even]'), function (t) {
          var ths = t.querySelectorAll('thead th');
          var cols = t.querySelectorAll('col');
          if (!ths.length || ths.length !== cols.length) return;
          var w = [];
          var sum = 0;
          Array.prototype.forEach.call(ths, function (th) {
            var r = document.createRange();
            r.selectNodeContents(th);
            var x = r.getBoundingClientRect().width;
            w.push(x);
            sum += x;
          });
          var total = t.getBoundingClientRect().width;
          var gap = (total - sum) / ths.length;
          if (!total || gap < 24) return;   // 너무 좁으면 CSS 의 같은 너비 그대로
          Array.prototype.forEach.call(cols, function (c, i) { c.style.width = ((w[i] + gap) / total * 100) + '%'; });
        });
      };
      evenTables();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(evenTables);
      window.addEventListener('resize', evenTables);
    }
  };
})();

/* 방문 통계 (관리자 › 이용자 관리 · supabase/web28 log_visit) — 페이지를 열 때 한 번 알림
   쿠키 · 브라우저 저장소에 아무것도 남기지 않음 (같은 날 방문자 수는 서버가 접속 정보를 되돌릴 수 없게 바꿔서 셈 · IP 저장 안 함)
   관리자 페이지 · 검색 로봇 · 자동 브라우저 · 관리자로 로그인했던 기기(pm-no-visit)는 세지 않음 · 실패해도 화면에는 영향 없음 */
(function () {
  /* PC ↔ 모바일 사이트로 넘어올 때 함께 온 앞 사이트 이름(pm_from · 각 페이지 머리의 스크립트 · 공유 페이지 /p/) — 읽고 주소창에서는 바로 뺌 (사장님 지시 2027-01-02) */
  var from = '';
  try {
    var sp = new URLSearchParams(location.search);
    if (sp.has('pm_from')) {
      from = sp.get('pm_from');
      if (!/^[A-Za-z0-9.-]{1,100}$/.test(from)) from = '';
      sp.delete('pm_from');
      var rest = sp.toString();
      history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    }
  } catch (e) { /* 없음 */ }
  try {
    if (!window.fetch || navigator.webdriver || !/(^|\.)plantmatter\.kr$/.test(location.hostname)) return;
    if (/^\/(ja\/)?admin\//.test(location.pathname)) return;
    try { if (localStorage.getItem('pm-no-visit') === '1') return; } catch (e) { /* 저장소를 못 쓰면 그냥 셈 */ }
    var id = new URLSearchParams(location.search).get('id');
    var path = location.pathname + (id && /^\/(ja\/)?(product|event)\/$/.test(location.pathname) && /^[A-Za-z0-9_-]{1,80}$/.test(id) ? '?id=' + id : '');
    var ref = '';
    try {
      /* 로그인 · 결제를 마치고 돌아온 것은 유입이 아님 */
      if (!/[?&]sns=/.test(location.search) && !/[#&]state=/.test(location.hash) && !/^\/(ja\/)?checkout\//.test(location.pathname)) {
        var host = from || (document.referrer ? new URL(document.referrer).hostname : '');
        if (!/(^|\.)plantmatter\.kr$/.test(host)) ref = host;
      }
    } catch (e) { /* 없음 */ }
    var send = function () {
      fetch('https://qssrtzvipwvxcfszxomo.supabase.co/rest/v1/rpc/log_visit', {
        method: 'POST', keepalive: true,
        headers: { apikey: 'sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu', 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_site: 'pc', p_path: path, p_ref: ref })
      }).catch(function () {});
    };
    if (document.readyState === 'complete') setTimeout(send, 800); else window.addEventListener('load', function () { setTimeout(send, 800); });
  } catch (e) { /* 방문 통계는 실패해도 그만 */ }
})();

/* 일본어 화면 속 한국어 글 — 번역이 없어 한국어로 보이는 약관 · 안내 · 행사 소개 · 사업자 정보 · 공지 등에 lang="ko" 를 붙임
   일본어는 글자 사이 어디서나 줄을 바꾸고(word-break: normal) 한국어는 어절 단위로(keep-all) 바꿔야 해서 (style.css 맨 아래 :root:lang(ja) [lang="ko"])
   한글이 있고 가나 · 한자가 없는 글만 · 나중에 일본어로 바뀐 칸은 표시를 뗌 · 화면 읽기 프로그램도 한국어로 읽음 */
(function () {
  var HANGUL = /[\uAC00-\uD7A3]/, JA = /[\u3040-\u30FF\u3400-\u9FFF]/;
  var queued = false;
  var mark = function () {
    queued = false;
    var ja = document.documentElement.lang === 'ja';
    document.querySelectorAll('[data-ko-auto]').forEach(function (el) {
      if (!ja || JA.test(el.textContent) || !HANGUL.test(el.textContent)) { el.removeAttribute('lang'); el.removeAttribute('data-ko-auto'); }
    });
    if (!ja || !document.body) return;
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n, seen = [];
    while ((n = w.nextNode())) {
      var el = n.parentElement;
      if (!el || !HANGUL.test(n.data) || seen.indexOf(el) >= 0) continue;
      seen.push(el);
      if (el.hasAttribute('lang') || /^(SCRIPT|STYLE|TEXTAREA|INPUT|OPTION)$/.test(el.tagName) || JA.test(el.textContent)) continue;
      el.setAttribute('lang', 'ko'); el.setAttribute('data-ko-auto', '');
    }
  };
  var queue = function () { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(mark); } };
  var start = function () {
    queue();
    if (window.MutationObserver) new MutationObserver(queue).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['lang'] });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
