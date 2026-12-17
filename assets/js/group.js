/* PLANT MATTER — 묶음 페이지 공통: PRODUCT (/products/) · MATTER (/matter/) · COLLABORATION (/collaboration/) — PLANT 목록(assets/js/plant.js)과 같은 형식
   페이지의 <main data-group="product | matter | collab"> 로 어느 묶음인지 정합니다.
   분류 탭(ALL · 각 항목)을 누르면 새로고침 없이 옆으로 넘기며 바뀌고, 주소도 /products/?c=origin 처럼 바뀌어 그대로 공유할 수 있습니다.
   - 항목(이름 · 메뉴 썸네일): assets/js/layout.js 의 PRODUCT_LINES · MATTERS · COLLABS
   - 제품: 관리자 페이지(/admin/) 에서 구분을 그 항목으로 고른 제품 (products.js 의 line: '…' · matter: '…' · collab: '…')
   - ALL: COLLABORATION 은 협업 카드 목록, PRODUCT · MATTER 는 그 묶음의 모든 제품 (PLANT 의 ALL 과 같음)
   - 항목이 하나도 없으면(지금 MATTER) 분류 탭을 숨기고 제목은 묶음 이름
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요. */
/* 제품 목록(products.js → Supabase)을 다 읽은 뒤 시작 */
(window.PM_PRODUCTS_READY || Promise.resolve()).then(() => {
  const GROUPS = {
    product: { name: 'PRODUCT', items: () => window.PM_PRODUCT_LINES || [], base: '/products/', field: 'line', allCards: false, empty: 'productSoon' },
    matter: { name: 'MATTER', items: () => window.PM_MATTERS || [], base: '/matter/', field: 'matter', allCards: false, empty: 'matterSoon' },
    collab: { name: 'COLLAB', items: () => window.PM_COLLABS || [], base: '/collaboration/', field: 'collab', allCards: true, empty: 'collabSoon' },
  };
  const PM = window.PM;
  const main = document.querySelector('[data-group]');
  const G = main && GROUPS[main.dataset.group];
  if (!PM || !G) return;
  const { t } = PM;
  const ITEMS = G.items();

  const pillsEl = document.querySelector('[data-pills]');
  const gridEl = document.querySelector('[data-grid]');
  const titleEl = document.querySelector('[data-title]');
  const countEl = document.querySelector('[data-count]');
  const emptyEl = document.querySelector('[data-empty]');

  const valid = (c) => (ITEMS.some((x) => x.id === c) ? c : 'all');
  const fromUrl = () => valid(new URLSearchParams(location.search).get('c'));
  const urlFor = (c) => (c === 'all' ? G.base : `${G.base}?c=${c}`);
  let cur = fromUrl();

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  /* 분류 탭 */
  pillsEl.innerHTML = [{ id: 'all', name: 'ALL' }, ...ITEMS]
    .map((c) => `<a class="pill" href="${urlFor(c.id)}" data-cat="${esc(c.id)}">${esc(c.name)}</a>`)
    .join('');
  const pills = [...pillsEl.querySelectorAll('.pill')];
  pillsEl.hidden = !ITEMS.length;   // 항목이 없으면 ALL 하나뿐이라 탭을 숨김
  if (window.PM_TITLE_FOLLOW) window.PM_TITLE_FOLLOW(titleEl.closest('.list__head'), document.querySelector('.list__bar'));   // 제목 길이에 맞춰 탭이 따라 움직임 (layout.js)

  /* COLLABORATION 의 ALL: 협업 카드 (PLANT 목록의 식물 카드와 같은 모양) */
  /* 메뉴 사진을 아직 안 올린 협업은 그 협업의 첫 상품 사진으로 (빈 회색 칸 대신 · 사장님 지시 2026-12-18 · 관리자에서 사진을 올리면 그 사진) */
  const cardImg = (c) => c.img || ((window.PM_PRODUCTS || []).find((p) => p && p[G.field] === c.id && p.image) || {}).image || '';
  const card = (c) => `<li class="card">
      <a class="card__link" href="${urlFor(c.id)}">
        <span class="card__img">${cardImg(c) ? `<img src="${esc(cardImg(c))}" alt="${esc(c.name)}" width="750" height="1000" loading="lazy">` : ''}</span>
        <span class="card__body"><span class="card__name">${esc(c.name)}</span></span>
      </a>
    </li>`;

  const renderPills = () => {
    pills.forEach((p) => {
      const on = p.dataset.cat === cur;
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
  /* '판매 중인 상품만 보기' 체크 — 제품 목록이 있는 PRODUCT · COLLAB 만 (COLLAB 의 ALL 협업 카드 화면에서는 숨김) */
  const sale = G.field !== 'matter' && window.PM_SHOP && window.PM_SHOP.mountSaleToggle ? window.PM_SHOP.mountSaleToggle(countEl, () => renderContent()) : null;
  const noneEl = document.createElement('p');
  noneEl.className = 'list__empty';
  noneEl.hidden = true;
  if (emptyEl) emptyEl.after(noneEl);
  const renderContent = () => {
    const c = ITEMS.find((x) => x.id === cur);
    const label = c ? c.name : ITEMS.length ? 'ALL' : G.name;
    titleEl.textContent = window.PM_FIXED_TITLE ? G.name : label;   // 모바일: 제목은 메뉴 이름 그대로 · 고른 분류는 탭으로 (layout.js PM_FIXED_TITLE · 사장님 지시 2026-12-18)
    document.title = `${label} — PLANT MATTER`;
    noneEl.hidden = true;
    if (sale) sale.show(!(!c && G.allCards));
    if (!c && G.allCards) {
      countEl.textContent = t('collabCount', { n: ITEMS.length });
      gridEl.innerHTML = ITEMS.map(card).join('');
      emptyEl.hidden = ITEMS.length > 0;
      return;
    }
    /* 이 항목의 제품 (ALL 이면 이 묶음의 모든 제품) — PLANT 목록과 같은 카드 */
    const all = (window.PM_PRODUCTS || []).filter((p) => (c ? p[G.field] === c.id : ITEMS.some((x) => x.id === p[G.field])));
    const list = sale && sale.on() ? all.filter(window.PM_SHOP.onSale) : all;
    const lang = PM.getLang();
    countEl.textContent = all.length ? t('countItems', { n: list.length }) : '';
    gridEl.innerHTML = window.PM_SHOP ? list.map((p) => window.PM_SHOP.cardHtml(p, lang)).join('') : '';
    emptyEl.hidden = all.length > 0;
    noneEl.hidden = !(all.length && !list.length);
    noneEl.textContent = t('onSaleNone');
  };
  const render = () => { renderPills(); renderContent(); };

  /* 분류를 바꿀 때 옆으로 넘기는 애니메이션 (PLANT 목록과 같은 거리·시간·곡선, '동작 줄이기'면 바로) */
  const ORDER = ['all', ...ITEMS.map((c) => c.id)];
  const headEl = titleEl.closest('.list__head');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let running = [];
  const slideTo = (from, update) => {
    const dir = Math.sign(ORDER.indexOf(cur) - ORDER.indexOf(from));
    running.forEach((a) => a.cancel());
    running = [];
    if (!dir || reduceMotion.matches || !gridEl.animate) { update(); return; }
    /* 개수와 '판매 중인 상품만 보기' 체크는 한 줄(.list__tools)로 같이 움직임 — 체크만 혼자 서 있지 않게 (사장님 지시 2026-12-18) */
    const targets = [window.PM_FIXED_TITLE ? null : headEl, countEl.closest('.list__tools') || countEl, gridEl, emptyEl, noneEl].filter(Boolean);   // 제목이 그대로면 제목은 움직이지 않음
    const dist = Math.round(Math.min(72, window.innerWidth * 0.08));
    const outs = targets.map((el) => el.animate(
      [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-dir * dist}px)`, opacity: 0 }],
      { duration: 220, easing: 'cubic-bezier(.55, 0, .75, .3)', fill: 'forwards' }));
    running = outs;
    Promise.all(outs.map((a) => a.finished)).then(() => {
      update();
      outs.forEach((a) => a.cancel());
      running = targets.map((el, i) => el.animate(
        [{ transform: `translateX(${dir * dist}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 560, delay: i === 2 ? 40 : 0, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
    }, () => { /* 더 빨리 다른 탭을 눌러 중간에 취소됨 */ });
  };

  const go = (next, push = true) => {
    const from = cur;
    cur = valid(next);
    if (push) history.pushState(null, '', urlFor(cur));
    renderPills();
    slideTo(from, renderContent);
  };

  /* 탭 · 카드 · 메뉴의 항목 링크는 이 페이지 안에서 바로 바꿈 (COLLABORATION 탭 자체는 제외) */
  document.addEventListener('click', (e) => {
    const a = e.target.closest(`a[href^="${G.base}"]`);
    if (!a || a.hasAttribute('data-menu') || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    PM.closeMenu();
    if (PM.closeSearch) PM.closeSearch();
    go(new URL(a.href, location.href).searchParams.get('c'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  window.addEventListener('popstate', () => go(fromUrl(), false));
  PM.onLang(render);
  render();
});
