/* PLANT MATTER — PLANT 목록 페이지 (/plant/)
   분류 탭(ALL · Tropical Plant · Orchid · Fern · Caudex)을 누르면 새로고침 없이 목록이 바뀌고,
   주소도 /plant/?c=orchid 처럼 바뀌어서 그대로 공유·즐겨찾기할 수 있습니다.
   상품은 assets/js/products.js, 분류는 assets/js/layout.js 에서 관리합니다. */
/* 제품 목록(products.js → Supabase)을 다 읽은 뒤 시작 */
(window.PM_PRODUCTS_READY || Promise.resolve()).then(() => {
  const PM = window.PM;
  if (!PM) return;
  const { t } = PM;
  const CATS = window.PM_CATEGORIES || [];
  const PRODUCTS = window.PM_PRODUCTS || [];

  const pillsEl = document.querySelector('[data-pills]');
  const gridEl = document.querySelector('[data-grid]');
  const titleEl = document.querySelector('[data-title]');
  const countEl = document.querySelector('[data-count]');
  const emptyEl = document.querySelector('[data-empty]');

  const valid = (c) => (CATS.some((x) => x.id === c) ? c : 'all');
  const fromUrl = () => valid(new URLSearchParams(location.search).get('c'));
  const urlFor = (c) => (c === 'all' ? '/plant/' : `/plant/?c=${c}`);
  let cat = fromUrl();
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  /* 분류 탭 */
  pillsEl.innerHTML = [{ id: 'all', name: 'ALL' }, ...CATS]
    .map((c) => `<a class="pill" href="${urlFor(c.id)}" data-cat="${c.id}">${esc(c.name)}</a>`)
    .join('');
  const pills = [...pillsEl.querySelectorAll('.pill')];
  if (window.PM_TITLE_FOLLOW) window.PM_TITLE_FOLLOW(titleEl.closest('.list__head'), document.querySelector('.list__bar'));   // 제목 길이에 맞춰 탭이 따라 움직임 (layout.js)

  /* '판매 중인 상품만 보기' 체크 (shop.js mountSaleToggle) · 체크했는데 판매 중인 상품이 없을 때 안내 */
  const sale = window.PM_SHOP.mountSaleToggle(countEl, () => renderContent());
  const noneEl = document.createElement('p');
  noneEl.className = 'list__empty';
  noneEl.hidden = true;
  if (emptyEl) emptyEl.after(noneEl);
  /* ---------- 정렬 (사장님 지시 2027-01-01 · 시안 A '접는 목록' · '판매 중인 상품만 보기' 체크는 정렬 목록 안에 — 모바일 A-3 · PC 도 2027-01-02 부터 같게) ----------
     최신순(기본) · 인기순 · 높은 금액순 · 낮은 금액순 — 글씨를 누르면 네 줄이 펼쳐짐 · 같은 값이면 최신순 · 가격 없는(가격 문의) 식물은 금액순에서 늘 맨 뒤
     고른 순서는 분류 탭을 바꿔도, 상품을 보고 돌아와도 그대로 (이 탭에서만 기억 sessionStorage pm-sort) · 새로 들어오면 다시 최신순
     인기순 = 최근 30일 상품 화면을 본 방문자가 많은 순 (Supabase popular_plants · web54 — 순서만 받고 숫자는 안 받음 · 1시간 기억 pm-popplants) */
  const SORTS = [['new', 'sortNew'], ['pop', 'sortPop'], ['high', 'sortHigh'], ['low', 'sortLow']];
  const SORT_KEY = 'pm-sort';
  const POP_KEY = 'pm-popplants';
  let sort = 'new';
  try { const s = sessionStorage.getItem(SORT_KEY); if (SORTS.some(([id]) => id === s)) sort = s; } catch (e) { /* 저장소를 못 쓰면 늘 최신순부터 */ }
  let popRank = null;      // { 식물 id: 순위 }
  let popLoading = null;
  const loadPop = () => {
    if (popRank) return Promise.resolve();
    if (popLoading) return popLoading;
    const use = (ids) => { popRank = {}; ids.forEach((id, i) => { popRank[id] = i; }); };
    try {
      const c = JSON.parse(sessionStorage.getItem(POP_KEY) || 'null');
      if (c && Array.isArray(c.ids) && Date.now() - c.t < 3600e3) { use(c.ids); return Promise.resolve(); }
    } catch (e) { /* 없으면 새로 읽음 */ }
    const KEY = 'sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu';   // 공개 키 (auth.js · products.js 와 같음). 시크릿 키는 절대 넣지 말 것
    popLoading = fetch('https://qssrtzvipwvxcfszxomo.supabase.co/rest/v1/rpc/popular_plants', {
      method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: '{}',
    }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).then((rows) => {
      const ids = rows.map((x) => x.id);
      use(ids);
      try { sessionStorage.setItem(POP_KEY, JSON.stringify({ t: Date.now(), ids })); } catch (e) { /* 없음 */ }
    }).catch(() => { /* 못 읽으면 최신순 그대로 · 다음에 다시 */ }).then(() => { popLoading = null; });
    return popLoading;
  };
  const sorted = (list) => {
    if (sort === 'new' || (sort === 'pop' && !popRank)) return list;   // PRODUCTS 가 이미 최근 올린 순 (products.js plantsNewestFirst)
    const rank = (p) => (p.id in popRank ? popRank[p.id] : 1e9);
    const cost = (p) => (p.price == null ? Infinity : sort === 'high' ? -p.price : p.price);
    const key = sort === 'pop' ? rank : cost;
    return list.map((p, i) => ({ p, i, k: key(p) })).sort((a, b) => (a.k === b.k ? a.i - b.i : a.k - b.k)).map((x) => x.p);
  };
  const toolsEl = countEl.closest('.list__tools');
  const sortEl = document.createElement('div');
  sortEl.className = 'sort';
  sortEl.innerHTML = `<button class="sort__btn" type="button" aria-expanded="false" aria-controls="sort-menu"><span class="sort__sale" data-sort-sale hidden></span><span class="sort__now">${SORTS.map(([id]) => `<span data-sort-now="${id}"></span>`).join('')}</span><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 3l4 4 4-4"/></svg></button>
    <ul class="sort__menu" id="sort-menu" hidden>${SORTS.map(([id]) => `<li><button type="button" data-sort="${id}"><span></span></button></li>`).join('')}</ul>`;
  const sortBtn = sortEl.querySelector('.sort__btn');
  const sortMenu = sortEl.querySelector('.sort__menu');
  const saleTag = sortEl.querySelector('[data-sort-sale]');
  const merged = window.PM_SORT_MERGE === true && Boolean(sale);   // 체크를 정렬 목록 안으로 (layout.js · PC · 모바일 모두 true)
  const syncSort = () => {
    SORTS.forEach(([id, key]) => {
      const on = id === sort;
      const now = sortEl.querySelector(`[data-sort-now="${id}"]`);
      const item = sortEl.querySelector(`[data-sort="${id}"]`);
      now.textContent = t(key);
      now.classList.toggle('is-on', on);
      item.firstElementChild.textContent = t(key);
      item.classList.toggle('is-on', on);
      item.setAttribute('aria-pressed', String(on));
    });
    sortMenu.setAttribute('aria-label', t('sortLabel'));
    /* 체크가 목록 안에 숨어 있으므로 켜 둔 동안에는 '판매 중 · 최신순' 으로 알림 */
    saleTag.hidden = !(merged && sale.on());
    saleTag.textContent = `${t('sortSale')} ·`;
  };
  const openSort = (open) => {
    sortMenu.hidden = !open;
    sortEl.classList.toggle('is-open', open);
    sortBtn.setAttribute('aria-expanded', String(open));
    if (open) loadPop();   // 미리 읽어 두면 '인기순'을 누르자마자 바뀜
  };
  toolsEl.insertBefore(sortEl, countEl);
  if (merged) {
    const li = document.createElement('li');
    li.className = 'sort__check';
    li.append(sale.input.closest('label'));
    sortMenu.append(li);
  }
  sortBtn.addEventListener('click', () => openSort(sortMenu.hidden));
  sortMenu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sort]');
    if (!b) return;
    openSort(false);
    sortBtn.focus({ preventScroll: true });
    if (b.dataset.sort === sort) return;
    sort = b.dataset.sort;
    try { sessionStorage.setItem(SORT_KEY, sort); } catch (err) { /* 이 화면에서는 적용 */ }
    syncSort();
    (sort === 'pop' ? loadPop() : Promise.resolve()).then(() => {
      renderContent();
      if (gridEl.animate && !reduceMotion.matches) gridEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 560, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    });
  });
  document.addEventListener('click', (e) => { if (!sortMenu.hidden && !sortEl.contains(e.target)) openSort(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sortMenu.hidden) { openSort(false); sortBtn.focus({ preventScroll: true }); } });

  /* 상품 칸은 assets/js/shop.js 의 cardHtml (COLLABORATION 페이지와 같은 모양) */
  const card = (p, lang) => window.PM_SHOP.cardHtml(p, lang);

  /* 분류 탭 표시는 누르는 즉시, 제목·개수·식물 목록은 renderContent() 에서 */
  const renderPills = () => {
    pills.forEach((p) => {
      const on = p.dataset.cat === cat;
      p.classList.toggle('is-active', on);
      if (on) p.setAttribute('aria-current', 'page'); else p.removeAttribute('aria-current');
    });
    /* 고른 탭이 옆으로 밀리는 줄(모바일) 밖에 있으면 보이게 — 링크로 바로 들어왔을 때 'THICHI YUIITSUMUN|' 처럼 잘려 보이지 않게 · 페이지는 움직이지 않고 탭 줄만 */
    const on = pills.find((p) => p.classList.contains('is-active'));
    if (on && pillsEl.scrollWidth > pillsEl.clientWidth + 1) {
      const a = pillsEl.getBoundingClientRect(); const b = on.getBoundingClientRect();
      if (b.right > a.right) pillsEl.scrollLeft += b.right - a.right + 16;
      else if (b.left < a.left) pillsEl.scrollLeft -= a.left - b.left + 16;
    }
  };
  const renderContent = () => {
    const lang = PM.getLang();
    const c = CATS.find((x) => x.id === cat);
    const label = c ? c.name : 'ALL';
    titleEl.textContent = window.PM_FIXED_TITLE ? 'PLANT' : label;   // 모바일: 제목은 메뉴 이름 그대로 · 고른 분류는 탭으로 (layout.js PM_FIXED_TITLE · 사장님 지시 2026-12-18)
    document.title = `${label} — PLANT MATTER`;
    const all = PRODUCTS.filter((p) => (cat === 'all' ? CATS.some((c) => c.id === p.category) : p.category === cat));   // 식물만 (협업 화분 등은 COLLABORATION 페이지에)
    const list = sale && sale.on() ? all.filter(window.PM_SHOP.onSale) : all;
    countEl.textContent = list.length === 1 ? t('countOne') : t('count', { n: list.length });
    gridEl.innerHTML = sorted(list).map((p) => card(p, lang)).join('');
    syncSort();
    emptyEl.hidden = all.length > 0;
    noneEl.hidden = !(all.length && !list.length);
    noneEl.textContent = t('onSaleNone');
  };
  const render = () => { renderPills(); renderContent(); };

  /* 분류를 바꿀 때 옆으로 넘기는 애니메이션
     오른쪽 탭으로 가면 지금 목록이 왼쪽으로 빠지고 새 목록이 오른쪽에서 들어옴 (왼쪽 탭이면 반대)
     '동작 줄이기' 설정을 켠 기기에서는 바로 바뀜 */
  const ORDER = ['all', ...CATS.map((c) => c.id)];
  const headEl = titleEl.closest('.list__head');
  let running = [];
  const slideTo = (from, update) => {
    const dir = Math.sign(ORDER.indexOf(cat) - ORDER.indexOf(from));
    running.forEach((a) => a.cancel());
    running = [];
    if (!dir || reduceMotion.matches || !gridEl.animate) { update(); return Promise.resolve(); }
    /* '판매 중인 상품만 보기' 체크는 제자리에 그대로 (사장님 지시 2026-12-21 '위치 고정, 움직이지 않게') — 개수 글씨만 제목 · 목록과 같이 넘어감 */
    const targets = [window.PM_FIXED_TITLE ? null : headEl, countEl, gridEl, emptyEl, noneEl].filter(Boolean);   // 제목이 그대로면 제목은 움직이지 않음
    const dist = Math.round(Math.min(72, window.innerWidth * 0.08));
    const room = sortEl.getBoundingClientRect().left - countEl.getBoundingClientRect().right;   // PC 는 개수 바로 옆이 정렬 — 그 사이만큼만 움직여 글씨가 겹치지 않게
    const far = (el) => (el === countEl && room > 0 ? Math.min(dist, room) : dist);
    const outs = targets.map((el) => el.animate(
      [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-dir * far(el)}px)`, opacity: 0 }],
      { duration: 220, easing: 'cubic-bezier(.55, 0, .75, .3)', fill: 'forwards' }));
    running = outs;
    return Promise.all(outs.map((a) => a.finished)).then(() => {
      update();
      outs.forEach((a) => a.cancel());
      running = targets.map((el, i) => el.animate(
        [{ transform: `translateX(${dir * far(el)}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 560, delay: i === 2 ? 40 : 0, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
    }, () => { /* 더 빨리 다른 탭을 눌러 중간에 취소됨 */ });
  };

  /* 검색 결과에서 온 경우(#p-식물id): 그 칸까지 내려가서 잠깐 테두리로 표시 */
  const reveal = (hash) => {
    const el = hash && document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!el) return;
    const gnbH = document.querySelector('.gnb')?.offsetHeight || 0;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - gnbH - 24, behavior: 'smooth' });
    el.classList.remove('is-found');
    void el.offsetWidth;
    el.classList.add('is-found');
  };

  const go = (next, push = true, hash = '') => {
    const from = cat;
    cat = valid(next);
    if (push) history.pushState(null, '', urlFor(cat) + hash);
    renderPills();
    slideTo(from, renderContent).then(() => { if (hash) setTimeout(() => reveal(hash), 120); });
  };

  /* 탭·메뉴의 분류 링크는 이 페이지 안에서 바로 바꿈 (PLANT 탭 자체는 제외) */
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="/plant/"]');
    if (!a || a.hasAttribute('data-menu') || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    PM.closeMenu();
    if (PM.closeSearch) PM.closeSearch();
    const u = new URL(a.href, location.href);
    go(u.searchParams.get('c'), true, u.hash);
    if (!u.hash) window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  window.addEventListener('popstate', () => go(fromUrl(), false, location.hash));
  PM.onLang(render);
  render();
  if (sort === 'pop' && !popRank) loadPop().then(() => { if (sort === 'pop' && popRank) renderContent(); });   // 인기순으로 보다가 돌아온 때
  if (location.hash) setTimeout(() => reveal(location.hash), 150);
});
