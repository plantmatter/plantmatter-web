/* PLANT MATTER — PC (plantmatter.kr) */
(() => {
  const LANGS = ['ko', 'en', 'ja'];
  const DICT = window.PM_I18N || {};
  const root = document.documentElement;
  let lang = LANGS.includes(root.lang) ? root.lang : 'ko';

  const t = (key, vars = {}) => {
    const s = (DICT[lang] && DICT[lang][key]) ?? (DICT.ko && DICT.ko[key]) ?? key;
    return s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  };
  const langListeners = [];

  const toast = document.querySelector('.toast');
  const search = document.getElementById('search');
  const searchOpen = document.querySelector('[data-search-open]');
  const input = document.getElementById('search-input');
  const msg = search.querySelector('.search__msg');

  /* ---------- 언어 ---------- */
  const applyLang = (next, save) => {
    lang = LANGS.includes(next) ? next : 'ko';
    root.lang = lang;
    if (save) { try { localStorage.setItem('pm-lang', lang); } catch (e) {} }
    if (window.PM_SYNC_URL) window.PM_SYNC_URL();   // 일본어면 주소 앞에 /ja (assets/js/layout.js)
    document.title = t('title');
    const pageTitle = document.querySelector('[data-page-title]');   // 이용약관 · 개인정보처리방침처럼 제목 하나뿐인 페이지
    if (pageTitle) document.title = `${t(pageTitle.dataset.i18n)} — PLANT MATTER`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('description'));
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-attr]').forEach((el) => {
      el.dataset.i18nAttr.split(';').forEach((pair) => {
        const [attr, key] = pair.split(':').map((s) => s.trim());
        if (attr && key) el.setAttribute(attr, t(key));
      });
    });
    msg.textContent = '';
    langListeners.forEach((fn) => fn(lang));
  };
  applyLang(lang, false);

  /* 주소의 ?lang= 은 적용 후 지워서 주소를 깔끔하게 (?c= 같은 다른 값은 유지) */
  const params = new URLSearchParams(location.search);
  if (params.has('lang') || params.has('view')) {
    params.delete('lang');
    params.delete('view');
    const qs = params.toString();
    history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : '') + location.hash);
  }

  /* ---------- 탭 아래로 내려오는 메뉴 (PLANT) ---------- */
  /* 마우스를 올리면 열리고(PC), 눌러도 열립니다. 바깥·어두운 부분·Esc로 닫힘 */
  const gnb = document.querySelector('.gnb');
  const menuTabs = document.querySelectorAll('[data-menu]');
  let openMenu = null;
  let openedAt = 0;
  let hoverTimer;
  const setMenu = (id) => {
    document.querySelectorAll('.mega').forEach((m) => {
      const on = m.id === `menu-${id}`;
      m.classList.toggle('is-open', on);
      m.setAttribute('aria-hidden', String(!on));
    });
    menuTabs.forEach((tab) => {
      const on = tab.dataset.menu === id;
      tab.classList.toggle('is-current', on);
      tab.setAttribute('aria-expanded', String(on));
    });
    gnb.classList.toggle('is-menu-open', Boolean(id));
    if (id && id !== openMenu) openedAt = Date.now();
    openMenu = id || null;
  };
  const canHover = window.matchMedia('(hover: hover)').matches;
  menuTabs.forEach((tab) => {
    tab.addEventListener('click', (e) => {
      if (canHover) return;   /* 마우스: 메뉴는 올리면 열리고, 누르면 PLANT 전체 목록으로 이동 */
      e.preventDefault();     /* 터치(아이패드 등): 누르면 메뉴 열기/닫기 */
      const id = tab.dataset.menu;
      /* 마우스를 올려 막 열린 직후의 클릭은 닫지 않음 */
      if (openMenu === id && Date.now() - openedAt > 600) setMenu(null);
      else setMenu(id);
    });
  });
  document.querySelectorAll('[data-menu-close]').forEach((el) => el.addEventListener('click', () => setMenu(null)));
  if (canHover) {
    const stay = () => clearTimeout(hoverTimer);
    const leave = () => { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => setMenu(null), 220); };
    menuTabs.forEach((tab) => tab.addEventListener('mouseenter', () => {
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => setMenu(tab.dataset.menu), 80);
    }));
    document.querySelectorAll('.gnb__menu a:not([data-menu])').forEach((a) => a.addEventListener('mouseenter', () => { clearTimeout(hoverTimer); setMenu(null); }));
    gnb.addEventListener('mouseenter', stay);
    gnb.addEventListener('mouseleave', leave);
    document.querySelectorAll('.mega__panel').forEach((p) => {
      p.addEventListener('mouseenter', stay);
      p.addEventListener('mouseleave', leave);
    });
  }

  /* ---------- 아직 없는 페이지·기능: '준비 중' 안내 ---------- */
  let toastTimer;
  const showToast = (text) => {
    toast.textContent = text;
    toast.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-show'), 2200);
  };
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-soon]');
    if (!el) return;
    e.preventDefault();
    if (!el.closest('.mega')) setMenu(null);
    showToast(t('soon', { name: t(el.dataset.soon) }));
  });

  /* ---------- 검색 ---------- */
  const setSearch = (open) => {
    search.classList.toggle('is-open', open);
    search.setAttribute('aria-hidden', String(!open));
    searchOpen.setAttribute('aria-expanded', String(open));
    if (open) setTimeout(() => input.focus({ preventScroll: true }), 320);   // 판이 거의 내려온 뒤 커서 (화면 흔들림 없이)
    else { input.value = ''; showResults(''); searchOpen.focus(); }
  };
  searchOpen.addEventListener('click', () => { setMenu(null); renderBrowse(); setSearch(true); if (!popular) loadPopular().then(renderBrowse); });
  search.querySelectorAll('[data-search-close]').forEach((el) => el.addEventListener('click', () => setSearch(false)));
  /* 등록된 식물(products.js) 중 이름(한·영·일)이나 학명이 맞는 것을 입력하는 동안 바로 보여줌.
     띄어쓰기·따옴표는 무시 ('무룽라야' → 무룽 라야) */
  const resultsEl = search.querySelector('.search__results');
  const norm = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s'"‘’“”「」・.·-]/g, '');
  const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const findPlants = (q) => {
    const nq = norm(q);
    if (!nq) return [];
    return (window.PM_PRODUCTS || []).filter((p) => !/^pm-test/.test(p.id) &&   // 결제 테스트 상품(pm-test-…)은 검색에 안 나옴 — 주소로만 (2026-12-21)
      [p.id, ...Object.values(p.name || {}), (p.sci || []).join(' '), (p.sciName || []).join(' '), p.sub || '', p.code || '', ...Object.values(p.origin || {})].some((v) => norm(v).includes(nq)));
  };
  /* ---------- 검색어가 없을 때 추천 (시안 — 사장님 지시 2026-12-23 'PC 검색창도 모바일처럼 누르면 다양하게 추천') ---------- */
  const SV = new URLSearchParams(location.search).get('sv') || 'a';
  const browseEl = search.querySelector('[data-search-browse]');
  const POP_N = 5;
  const POP_KEY = 'pm-popcats';
  const SB_KEY = 'sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu';   // 공개 키 (auth.js · products.js 와 같음). 시크릿 키는 절대 넣지 말 것
  let popular = null;
  let popLoading = null;
  const loadPopular = () => {
    if (popLoading) return popLoading;
    try {
      const c = JSON.parse(sessionStorage.getItem(POP_KEY) || 'null');
      if (c && Array.isArray(c.rows) && Date.now() - c.t < 3600e3) { popular = c.rows; return (popLoading = Promise.resolve()); }
    } catch (e) { /* 저장소를 못 쓰면 새로 읽음 */ }
    popLoading = fetch('https://qssrtzvipwvxcfszxomo.supabase.co/rest/v1/rpc/popular_categories', {
      method: 'POST', headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' }, body: '{}',
    }).then((r) => (r.ok ? r.json() : [])).catch(() => []).then((rows) => {
      popular = Array.isArray(rows) ? rows.filter((x) => x && x.kind && x.id) : [];
      try { sessionStorage.setItem(POP_KEY, JSON.stringify({ t: Date.now(), rows: popular })); } catch (e) { /* 없음 */ }
    });
    return popLoading;
  };
  const popularCats = (S) => {
    const prods = window.PM_PRODUCTS || [];
    const GROUPS = [
      ['plant', 'PLANT', '/plant/', window.PM_CATEGORIES, (p, id) => p.category === id],
      ['collab', 'COLLAB', '/collaboration/', window.PM_COLLABS, (p, id) => !p.category && p.collab === id],
      ['product', 'PRODUCT', '/products/', window.PM_PRODUCT_LINES, (p, id) => !p.category && !p.collab && p.line === id],
    ];
    const cands = GROUPS.flatMap(([kind, label, base, list, has]) => (list || []).map((c) => {
      const mine = prods.filter((p) => has(p, c.id));
      return { kind, label, id: c.id, name: c.name, img: c.img || (mine[0] && mine[0].image) || '', href: `${base}?c=${encodeURIComponent(c.id)}`, n: mine.length, sale: S ? mine.filter(S.onSale).length : mine.length };
    })).filter((c) => c.n > 0);
    const rank = (c) => { const i = (popular || []).findIndex((r) => r.kind === c.kind && r.id === c.id); return i < 0 ? 1e9 : i; };
    return cands.sort((a, b) => rank(a) - rank(b) || b.sale - a.sale || b.n - a.n).slice(0, POP_N);
  };
  const freshPlants = (S, n) => {
    const plants = (window.PM_PRODUCTS || []).filter((p) => p.category && (!S || S.category(p.category)))
      .sort((a, b) => (Date.parse(b.created) || 0) - (Date.parse(a.created) || 0));
    return [...(S ? plants.filter(S.onSale) : []), ...plants].filter((p, i, all) => all.indexOf(p) === i).slice(0, n);
  };
  /* 추천 검색어 = 판매 중인 식물이 많은 속(屬) — 이름 첫 낱말(지금 언어)로 보여 주고 누르면 그 말로 검색 */
  const keywordList = (S, n) => {
    const by = new Map();
    (window.PM_PRODUCTS || []).filter((p) => p.category && !/^pm-test/.test(p.id)).forEach((p) => {
      const genus = String((p.sci || [])[0] || '').trim().split(/\s+/)[0];
      if (!genus) return;
      const nm = S ? S.nameOf(p, lang) : (p.name && (p.name[lang] || p.name.ko)) || '';
      const word = String(nm).split(/[\s・·]/)[0] || genus;
      const g = by.get(genus) || { word, n: 0, sale: 0 };
      g.n += 1; if (!S || S.onSale(p)) g.sale += 1;
      by.set(genus, g);
    });
    return [...by.values()].sort((a, b) => b.sale - a.sale || b.n - a.n).slice(0, n).map((g) => g.word);
  };
  /* 최근 검색어 (이 기기에만 · 서버로 보내지 않음) */
  const RECENT_KEY = 'pm-recent-q';
  const recentList = () => { try { const a = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(a) ? a.filter((x) => typeof x === 'string' && x).slice(0, 8) : []; } catch (e) { return []; } };
  const recentSave = (a) => { try { if (a.length) localStorage.setItem(RECENT_KEY, JSON.stringify(a.slice(0, 8))); else localStorage.removeItem(RECENT_KEY); } catch (e) { /* 없음 */ } };
  const recentAdd = (q) => { const v = String(q || '').trim().slice(0, 40); if (v) recentSave([v, ...recentList().filter((x) => x !== v)]); };
  const priceOf = (S, p) => (p.price == null ? t('priceAsk') : S ? S.money(p.price, lang) : `₩ ${Number(p.price).toLocaleString('ko-KR')}`);
  const nameOf = (S, p) => (S ? S.nameOf(p, lang) : (p.name && (p.name[lang] || p.name.ko)) || p.id);
  const thumb = (p, cls) => `<span class="${cls}${p.plain ? ' is-plain' : ''}"><img src="${escHtml(p.image)}" alt="" width="750" height="1000" loading="lazy"></span>`;
  const head = (k) => `<p class="search__h">${escHtml(t(k))}</p>`;
  const kwBtn = (w) => `<button class="pill" type="button" data-q="${escHtml(w)}">${escHtml(w)}</button>`;
  const VIEWS = {
    /* 시안 A — 모바일과 같게: 추천 카테고리(글자 버튼) + 새롭게 입고된 식물(사진 5개 한 줄) */
    a: (S) => {
      const cats = popularCats(S);
      const fresh = freshPlants(S, 5);
      return (cats.length ? `<section class="sb-sec">${head('searchBrowse')}<div class="search__chips">${cats.map((c) => `<a class="pill" href="${c.href}">${escHtml(c.name)}</a>`).join('')}</div></section>` : '')
        + (fresh.length ? `<section class="sb-sec">${head('searchNew')}<ul class="sb-new">${fresh.map((p) => `<li><a href="/product/?id=${encodeURIComponent(p.id)}">${thumb(p, 'sb-new__img')}<span class="sb-new__name">${S ? S.nameHtml(nameOf(S, p)) : escHtml(nameOf(S, p))}</span></a></li>`).join('')}</ul></section>` : '');
    },
    /* 시안 B — 세 칸 글자형: 추천 검색어 · 추천 카테고리 · 새롭게 입고된 식물(작은 사진 + 이름 + 가격) */
    b: (S) => {
      const kws = keywordList(S, 6);
      const cats = popularCats(S);
      const fresh = freshPlants(S, 3);
      return `<div class="sb-cols">
        <section class="sb-col">${head('searchKeywords')}<ul class="sb-list">${kws.map((w) => `<li><button type="button" data-q="${escHtml(w)}">${escHtml(w)}</button></li>`).join('')}</ul></section>
        <section class="sb-col">${head('searchBrowse')}<ol class="sb-list sb-list--num">${cats.map((c, i) => `<li><a href="${c.href}"><span class="sb-num">${String(i + 1).padStart(2, '0')}</span>${escHtml(c.name)}</a></li>`).join('')}</ol></section>
        <section class="sb-col sb-col--wide">${head('searchNew')}<ul class="sb-rows">${fresh.map((p) => `<li><a href="/product/?id=${encodeURIComponent(p.id)}">${thumb(p, 'sb-rows__img')}<span class="sb-rows__text"><span class="sb-rows__name">${S ? S.nameHtml(nameOf(S, p)) : escHtml(nameOf(S, p))}</span><span class="sb-rows__price">${escHtml(priceOf(S, p))}</span></span></a></li>`).join('')}</ul></section>
      </div>`;
    },
    /* 시안 C — 사진 카드형: 최근 검색어(이 기기) · 추천 검색어 + 추천 카테고리 사진 카드 5개 */
    c: (S) => {
      const rec = recentList();
      const kws = keywordList(S, 6);
      const cats = popularCats(S);
      return (rec.length ? `<section class="sb-sec sb-sec--row"><div class="sb-row-h">${head('searchRecent')}<button class="sb-clear" type="button" data-recent-clear>${escHtml(t('searchRecentClear'))}</button></div><div class="search__chips">${rec.map((w) => `<span class="pill sb-recent"><button type="button" data-q="${escHtml(w)}">${escHtml(w)}</button><button class="sb-recent__x" type="button" data-recent-del="${escHtml(w)}" aria-label="${escHtml(t('searchRecentDel'))}">×</button></span>`).join('')}</div></section>` : '')
        + (kws.length ? `<section class="sb-sec">${head('searchKeywords')}<div class="search__chips">${kws.map(kwBtn).join('')}</div></section>` : '')
        + (cats.length ? `<section class="sb-sec">${head('searchBrowse')}<ul class="sb-cards">${cats.map((c) => `<li><a href="${c.href}"><span class="sb-cards__img">${c.img ? `<img src="${escHtml(c.img)}" alt="" width="720" height="960" loading="lazy">` : ''}</span><span class="sb-cards__label">${c.label}</span><span class="sb-cards__name">${escHtml(c.name)}</span></a></li>`).join('')}</ul></section>` : '');
    },
  };
  const renderBrowse = () => {
    if (!browseEl) return;
    browseEl.className = `search__browse sv-${SV}`;
    browseEl.innerHTML = (VIEWS[SV] || VIEWS.a)(window.PM_SHOP);
  };
  browseEl && browseEl.addEventListener('click', (e) => {
    const q = e.target.closest('[data-q]');
    if (q) { input.value = q.dataset.q; recentAdd(q.dataset.q); showResults(input.value, true); input.focus({ preventScroll: true }); return; }
    const del = e.target.closest('[data-recent-del]');
    if (del) { recentSave(recentList().filter((x) => x !== del.dataset.recentDel)); renderBrowse(); return; }
    if (e.target.closest('[data-recent-clear]')) { recentSave([]); renderBrowse(); }
  });
  resultsEl.addEventListener('click', (e) => { if (e.target.closest('a.hit')) recentAdd(input.value); });
  (window.PM_PRODUCTS_READY || Promise.resolve()).then(renderBrowse, () => {});
  const showResults = (q, submitted = false) => {
    const query = q.trim();
    if (browseEl) browseEl.hidden = Boolean(query);
    if (!query) {
      if (browseEl) renderBrowse();   // 검색어를 지우면 방금 쓴 최근 검색어까지 바로
      resultsEl.innerHTML = '';
      msg.textContent = submitted ? t('searchEmpty') : '';
      return;
    }
    const list = findPlants(query);
    msg.textContent = list.length ? t('searchCount', { n: list.length }) : t('searchNone', { q: query });
    resultsEl.innerHTML = list.map((p) => {
      const name = (p.name && (p.name[lang] || p.name.ko)) || p.id;
      const [italic = '', rest = ''] = p.sci || [];
      const price = p.price == null ? t('priceAsk') : `₩ ${Number(p.price).toLocaleString('ko-KR')}`;
      return `<li><a class="hit" href="/product/?id=${encodeURIComponent(p.id)}">
        <span class="hit__img${p.plain ? ' is-plain' : ''}"><img src="${escHtml(p.image)}" alt="" width="750" height="1000" loading="lazy"></span>
        <span class="hit__text"><span class="hit__name">${escHtml(name)}</span><span class="hit__sci">${p.sub ? escHtml(p.sub) : `<i>${escHtml(italic)}</i> ${escHtml(rest)}`}</span></span>
        <span class="hit__price">${escHtml(price)}</span>
      </a></li>`;
    }).join('');
  };
  let searchTimer;
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => showResults(input.value), 120);
  });
  langListeners.push(() => { renderBrowse(); if (search.classList.contains('is-open')) showResults(input.value); });
  search.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(searchTimer);
    if (findPlants(input.value).length) recentAdd(input.value);
    showResults(input.value, true);
  });

  /* ---------- 언어 설정 창 ---------- */
  const drawer = document.getElementById('lang-drawer');
  const drawerOpen = document.querySelector('[data-lang-open]');
  const langSelect = document.getElementById('lang-select');
  const setDrawer = (open) => {
    drawer.classList.toggle('is-open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    drawerOpen.setAttribute('aria-expanded', String(open));
    if (open) { langSelect.value = lang; setTimeout(() => langSelect.focus(), 250); }
    else drawerOpen.focus();
  };
  drawerOpen.addEventListener('click', () => { setMenu(null); setDrawer(true); });
  drawer.querySelectorAll('[data-drawer-close]').forEach((el) => el.addEventListener('click', () => setDrawer(false)));
  document.getElementById('lang-form').addEventListener('submit', (e) => {
    e.preventDefault();
    applyLang(langSelect.value, true);
    setDrawer(false);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (openMenu) setMenu(null);
    else if (drawer.classList.contains('is-open')) setDrawer(false);
    else if (search.classList.contains('is-open')) setSearch(false);
  });

  /* 다른 페이지 스크립트(PLANT 목록 등)와 공유 */
  window.PM = {
    t,
    getLang: () => lang,
    onLang: (fn) => langListeners.push(fn),
    closeMenu: () => setMenu(null),
    closeSearch: () => { if (search.classList.contains('is-open')) setSearch(false); },
    toast: showToast,
  };

  /* ---------- 홈 사진 슬라이드 (자동으로 넘어감) ---------- */
  const SLIDE_INTERVAL = 6000;   /* 한 장이 머무는 시간 (밀리초) */
  const hero = document.querySelector('.hero');
  const track = hero && hero.querySelector('.slides__track');
  if (track) {
    const bars = [...hero.querySelectorAll('.bar')];
    const count = bars.length;
    /* 마지막 → 첫 장으로 이어지게 첫 장 복사본을 맨 뒤에 붙임 */
    const clone = track.children[0].cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    clone.querySelector('img')?.removeAttribute('fetchpriority');
    track.appendChild(clone);
    /* 영상 칸: 보이는 동안만 처음부터 재생 (소리 없음, 반복). 다른 칸으로 가면 멈춤.
       '동작 줄이기' 설정을 켠 기기는 첫 장면(poster)만 보여 줌 */
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const videoAt = (i) => (track.children[i] ? track.children[i].querySelector('video') : null);
    const syncVideos = (i, restart = true) => {
      [...track.children].forEach((s, j) => {
        const v = s.querySelector('video');
        if (!v) return;
        if (j === i && !still.matches && !document.hidden) {
          v.muted = true;
          if (restart) { try { v.currentTime = 0; } catch (e) { /* 아직 못 읽음 */ } }
          const pr = v.play();
          if (pr && pr.catch) pr.catch(() => {});
        } else v.pause();
      });
    };
    hero.style.setProperty('--interval', `${SLIDE_INTERVAL}ms`);

    let index = 0;
    let busy = false;
    let busyTimer;
    const setPos = (i, animate) => {
      track.style.transition = animate ? '' : 'none';
      track.style.transform = `translateX(${-i * 100}%)`;
      if (!animate) void track.offsetWidth;   /* 즉시 적용 */
    };
    const activate = (k) => {
      bars.forEach((b) => { b.classList.remove('is-active'); b.setAttribute('aria-current', 'false'); });
      void bars[k].offsetWidth;               /* 막대 채우기 처음부터 다시 */
      bars[k].classList.add('is-active');
      bars[k].setAttribute('aria-current', 'true');
      [...track.children].forEach((s, j) => {
        if (j < count) s.setAttribute('aria-hidden', String(j !== k));
        s.querySelectorAll('a').forEach((l) => { l.tabIndex = j === k ? 0 : -1; });   /* 안 보이는 사진의 '제품 보기'는 Tab 으로 가지 않게 */
      });
      document.body.classList.toggle('is-hero-dark', track.children[k].dataset.tone === 'dark');   /* 어두운 사진이면 위쪽 메뉴를 흰색으로 (style.css) */
    };
    const goTo = (target) => {
      if (busy || target === index) return;
      busy = true;
      clearTimeout(busyTimer);
      busyTimer = setTimeout(() => { busy = false; }, 1400);
      if (target < 0) { setPos(count, false); target = count - 1; }   /* 첫 장에서 뒤로: 복사본 위치로 옮긴 뒤 이동 */
      index = target;
      setPos(index, true);
      activate(index % count);
      syncVideos(index);
    };
    const next = () => goTo(index + 1);
    const prev = () => goTo(index - 1);
    track.addEventListener('transitionend', (e) => {
      if (e.target !== track) return;
      busy = false;
      if (index === count) {   /* 복사본에 도착하면 진짜 첫 장으로 조용히 교체 (영상이면 이어서 재생) */
        const cv = videoAt(count);
        const rv = videoAt(0);
        index = 0;
        setPos(0, false);
        if (cv && rv) { try { rv.currentTime = cv.currentTime; } catch (e) { /* 무시 */ } syncVideos(0, false); }
      }
    });

    bars.forEach((b, k) => {
      /* 막대가 다 차면 다음 사진으로 */
      b.querySelector('.bar__fill').addEventListener('animationend', () => { if (b.classList.contains('is-active')) next(); });
      b.addEventListener('click', () => {
        const cur = index % count;
        if (k === cur) return;
        goTo(k === 0 && cur === count - 1 ? count : k);
      });
    });

    /* 손가락으로 밀어 넘기기 */
    let sx = null;
    let sy = null;
    const area = hero.querySelector('.slides');
    area.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    area.addEventListener('touchend', (e) => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) (dx < 0 ? next : prev)();
      sx = null;
    }, { passive: true });

    /* 다른 탭을 보고 있을 때는 멈춤 */
    document.addEventListener('visibilitychange', () => { hero.classList.toggle('is-paused', document.hidden); syncVideos(index, false); });

    setPos(0, false);
    activate(0);
    syncVideos(0);
  }
})();
