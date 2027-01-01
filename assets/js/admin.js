/* PLANT MATTER — 관리자 페이지 (/admin/)
   관리자 명단(public.app_admins, 앱과 같음)에 있는 계정으로 로그인하면 열립니다.
   - 탭은 사이트 상단 메뉴와 같은 이름 (사장님 지시 2026-12-10): PLANT · PRODUCT · COLLAB · MATTER · CONTACT · NOTICE
     주문은 여기서 빠져 마이페이지 › 관리자 › 주문 관리 (assets/js/admin-orders.js)
   - PLANT · PRODUCT · COLLAB · MATTER: 맨 위 '하위 카테고리'(추가 · 이름 · 메뉴 사진 · 순서 · 삭제 — 표 site_categories · supabase/web32)
     + 그 메뉴의 상품: 가격 · 재고 · 판매 상태(판매 중 / 품절 / 숨김) 바로 고치기, 순서 바꾸기, 새 상품 등록 · 수정 · 삭제(사진 올리기 포함)
     MATTER 는 상품 없이 행사 소식만 (앱과 같은 표 matter_events · 사장님 지시 2026-12-12)
   - CONTACT: 도매 문의 · 협업 제안 목록 보기, 사업자등록증 열기, 지우기 · NOTICE: 공지사항
   고친 내용은 Supabase 의 shop_products 표에 바로 저장되고 사이트에 바로 반영됩니다 (supabase/web08_admin_products.sql).
   읽기·쓰기 권한은 서버(RLS)가 관리자인지 다시 확인하므로, 이 화면을 흉내 내도 관리자가 아니면 아무것도 바뀌지 않습니다.
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요. */
(() => {
  const PM = window.PM;
  const A = window.PM_AUTH;
  if (!PM || !A) return;

  const IMG_BUCKET = 'product-images';
  const OUT_W0 = 750;
  const OUT_H0 = 1000;
  const STATUS = { available: '판매 중', soldout: '품절', hidden: '숨김' };
  /* 탭 = 사이트 상단 메뉴 이름 그대로 (사장님 지시 2026-12-10) · 회원 · 적립금 · 방문 통계 · 1:1 문의는 마이페이지 › 관리자 › 이용자 관리 (admin-users.js) · 주문은 주문 관리 (admin-orders.js) */
  const TABS = { plant: 'PLANT', product: 'PRODUCT', collab: 'COLLAB', matter: 'MATTER', contact: 'CONTACT', notice: 'NOTICE' };
  const OLD_TABS = { plants: 'plant', products: 'product', events: 'matter', b2b: 'contact', notices: 'notice' };   // 예전 주소 (?t=plants …)
  const CAT_TABS = ['plant', 'product', 'collab', 'matter'];   // 맨 위 '하위 카테고리'가 있는 탭
  const PRODUCT_TABS = ['plant', 'product', 'collab'];   // 상품 목록이 있는 탭 — MATTER 는 행사 소식만 (사장님 지시 2026-12-12)
  const B2B_TYPES = { shop: '식물 매장·꽃집', space: '카페·쇼룸 등 공간', landscape: '조경·인테리어', online: '온라인 판매', other: '기타' };

  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const won = (n) => (n == null ? '가격 문의' : `₩ ${Number(n).toLocaleString('ko-KR')}`);
  const when = (iso) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const phoneFmt = (p) => (p && p.length === 11 ? `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}` : p || '');
  const cats = () => window.PM_CATEGORIES || [];
  const collabs = () => window.PM_COLLABS || [];
  const lines = () => window.PM_PRODUCT_LINES || [];
  const matters = () => window.PM_MATTERS || [];
  /* 면세 (supabase/web38): 비어 있으면 식물(category)이면 면세 — 결제 서버 taxFreeOf 와 같게 */
  const taxFreeOf = (p) => (p.tax_free == null ? Boolean(p.category) : p.tax_free === true);
  const where = (p) => {
    const c = cats().find((x) => x.id === p.category);
    if (c) return `PLANT · ${c.name}`;
    const k = collabs().find((x) => x.id === p.collab);
    if (k) return `COLLAB · ${k.name}`;
    const l = lines().find((x) => x.id === p.line);
    if (l) return `PRODUCT · ${l.name}`;
    const m = matters().find((x) => x.id === p.matter);
    return m ? `MATTER · ${m.name}` : '—';
  };
  const secondLine = (p) => {
    if (p.sub) return esc(p.sub);
    const code = p.code ? ' ' + esc(p.code) : '';
    if (p.hybrid && p.hybrid.seed && window.PM_SHOP) return window.PM_SHOP.hybridHtml(p.hybrid) + code;   // 교배종: 모본 × 부본 (web47)
    if (p.taxon && p.taxon.genus && window.PM_SHOP) return window.PM_SHOP.taxonHtml(window.PM_SHOP.withRegion(p.taxon, p.origin), true) + code;   // sp. + 식별명 없음 → (원산지 영어)
    return p.sci ? `<i>${esc(p.sci[0] || '')}</i>${p.sci[1] ? ' ' + esc(p.sci[1]) : ''}${code}` : '';
  };

  const stateEl = $('[data-adm-state]');
  const app = $('[data-adm-app]');
  const titleEl = $('[data-adm-title]');
  let db = null;
  let products = [];
  let productsLoaded = false;

  const setState = (html) => { stateEl.innerHTML = html; stateEl.hidden = !html; };
  const errText = (err) => (err && (err.message || err.error_description)) || String(err || '');

  /* ---------- 탭 ---------- */
  let tab = 'plant';
  const showTab = (next) => {
    tab = TABS[next] ? next : 'plant';
    document.querySelectorAll('[data-adm-tab]').forEach((a) => {
      const on = a.dataset.admTab === tab;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-adm-panel]').forEach((p) => { p.hidden = !p.dataset.admPanel.split(' ').includes(tab); });   // PLANTS · PRODUCTS 는 같은 칸을 나눠 씀
    titleEl.textContent = TABS[tab];
    document.title = `ADMIN · ${TABS[tab]} — PLANT MATTER`;
    if (CAT_TABS.includes(tab)) renderCats();
    if (PRODUCT_TABS.includes(tab) && productsLoaded) renderProducts();
    if (tab === 'matter') loadEvents();
    if (tab === 'notice') loadNotices();
    if (tab === 'contact') showContact(contactSub);
  };
  /* 탭은 제목 바로 오른쪽 (PLANT · MATTER 목록과 같음) — 제목 길이가 바뀌면 탭이 따라 미끄러짐 (layout.js PM_TITLE_FOLLOW)
     탭을 바꿀 때 옆으로 넘기는 애니메이션도 MATTER 목록(events.js slideTo)과 같은 거리 · 시간 · 곡선 */
  const barEl = $('[data-adm-bar]');
  const headEl = titleEl.closest('.list__head');
  if (window.PM_TITLE_FOLLOW) window.PM_TITLE_FOLLOW(headEl, barEl);
  const ORDER = Object.keys(TABS);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const panelsOf = (k) => [...document.querySelectorAll('[data-adm-panel]')].filter((p) => p.dataset.admPanel.split(' ').includes(k));   // MATTER 는 칸이 여럿 (하위 카테고리 · 행사 · 제품)
  let running = [];
  const slideTab = (next) => {
    const from = tab;
    const to = TABS[next] ? next : 'plant';
    const dir = Math.sign(ORDER.indexOf(to) - ORDER.indexOf(from));
    running.forEach((a) => a.cancel());
    running = [];
    if (!dir || reduceMotion.matches || !headEl.animate) { showTab(to); return; }
    const dist = Math.round(Math.min(72, window.innerWidth * 0.08));
    const outs = [headEl, ...panelsOf(from)].map((el) => el.animate(
      [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-dir * dist}px)`, opacity: 0 }],
      { duration: 220, easing: 'cubic-bezier(.55, 0, .75, .3)', fill: 'forwards' }));
    running = outs;
    Promise.all(outs.map((a) => a.finished)).then(() => {
      showTab(to);
      outs.forEach((a) => a.cancel());
      running = [headEl, ...panelsOf(to)].map((el, i) => el.animate(
        [{ transform: `translateX(${dir * dist}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 560, delay: i ? 40 : 0, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
    }, () => {});
  };
  document.querySelectorAll('[data-adm-tab]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    if (a.dataset.admTab === tab) return;
    history.replaceState(null, '', a.dataset.admTab === 'plant' ? '/admin/' : `/admin/?t=${a.dataset.admTab}`);
    slideTab(a.dataset.admTab);
  }));

  /* ---------- 제품 목록 ---------- */
  const listEl = $('[data-adm-products]');
  let restockWait = new Map();   // 상품 id → 재입고 알림 신청 수
  const loadProducts = async () => {
    const { data, error } = await db.from('shop_products').select('*').order('sort', { ascending: true }).order('id', { ascending: true });
    if (error) { listEl.innerHTML = `<p class="adm__err">제품을 불러오지 못했습니다. ${esc(errText(error))}</p>`; return; }
    products = data || [];
    /* 재입고 알림을 기다리는 사람 수 (supabase/web36 · 관리자만 읽힘 · 못 읽어도 목록은 그대로) */
    restockWait = new Map();
    const rs = await db.from('restock_alerts').select('product_id').is('notified_at', null).limit(5000);
    if (!rs.error) (rs.data || []).forEach((x) => restockWait.set(x.product_id, (restockWait.get(x.product_id) || 0) + 1));
    productsLoaded = true;
    renderProducts();
  };
  const rowHtml = (p, i, n, fixed) => `<li class="adm-row${p.status === 'hidden' ? ' is-hidden' : ''}" data-id="${esc(p.id)}">
      <span class="adm-row__img${p.plain ? ' is-plain' : ''}">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : ''}</span>
      <span class="adm-row__text">
        <a class="adm-row__name" href="/product/?id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">${esc((p.name && p.name.ko) || p.id)}</a>
        <span class="adm-row__sub">${secondLine(p)}</span>
        <span class="adm-row__where">${esc(where(p))}${p.exact ? ' · 동일 개체 배송' : ''}${taxFreeOf(p) ? ' · 면세' : ''}${p.preorder_ship ? ` · 프리오더 ${esc(p.preorder_ship.slice(5).replace('-', '.'))} 발송${p.preorder_until ? ` (${esc(p.preorder_until.slice(5).replace('-', '.'))} 마감)` : ''}` : ''}${restockWait.get(p.id) ? ` · <b class="adm-row__rs">재입고 알림 ${restockWait.get(p.id)}명</b>` : ''}</span>
      </span>
      <label class="adm-row__field"><span>가격 (원)</span><input name="price" inputmode="numeric" value="${p.price ?? ''}" placeholder="가격 문의"></label>
      <label class="adm-row__field"><span>재고</span><input name="stock" inputmode="numeric" value="${p.stock ?? ''}" placeholder="관리 안 함"></label>
      <label class="adm-row__field"><span>상태</span><span class="select"><select name="status">${Object.entries(STATUS).map(([v, l]) => `<option value="${v}"${p.status === v ? ' selected' : ''}>${l}</option>`).join('')}</select><svg class="select__chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg></span></label>
      <span class="adm-row__btns">
        ${fixed ? '' : `<button class="adm-icon" type="button" data-move="-1" aria-label="위로"${i === 0 ? ' disabled' : ''}>↑</button>
        <button class="adm-icon" type="button" data-move="1" aria-label="아래로"${i === n - 1 ? ' disabled' : ''}>↓</button>`}
        <button class="btn-line adm-row__edit" type="button" data-edit>편집</button>
        <button class="btn-buy adm-row__save" type="button" data-save hidden>저장</button>
      </span>
    </li>`;
  /* 탭마다 그 메뉴의 상품만: PLANT = 식물(category) · PRODUCT = 제품(line, 구분 없음 포함) · COLLAB = 협업 제품(collab) · MATTER 는 상품 없음 (행사 소식만)
     순서 ↑↓ 도 그 탭 안에서만 */
  const isPlant = (p) => Boolean(p.category);
  const tabOf = (p) => (p.category ? 'plant' : p.collab ? 'collab' : 'product');   // 예전에 MATTER 로 둔 상품이 있으면 PRODUCT 에 보임
  const groupOf = (p) => products.filter((x) => tabOf(x) === tabOf(p));
  const NOUN = { plant: '식물', product: '제품', collab: '협업 제품' };
  /* ---------- PLANT = 카테고리별 묶음 + 목차 + 식물 찾기 (사장님 지시 2026-12-27 · 시안 B) ----------
     PC = 왼쪽(화면에 붙음) 찾기 칸 + 목차 — 누르면 그 묶음으로 · 지금 보는 묶음 진하게 · 오른쪽 목록은 카테고리 제목 아래 묶음
     모바일 = 위에 붙는 찾기 칸 + 둥근 카테고리 버튼 (식물이 없는 카테고리는 숨김)
     찾기 = 이름(한 · 영 · 일) · 학명 · ID · 띄어 쓴 낱말은 모두 들어간 식물만 · 걸러서 안 보이는 줄의 저장 안 한 값(pending)은 그대로
     PRODUCT · COLLAB 도 같은 찾기 칸 (사장님 지시 2026-12-27 '제품에도 찾기 추가') — 이름 · 모델명 · ID · 라인 · 협업사 이름 · 묶음 · 목차 없이 한 목록
     찾는 말은 탭마다 따로 기억 · 찾는 중에는 순서 ↑↓ 를 숨김 (가려진 줄과 자리가 바뀌어 헷갈리지 않게) */
  const fQ = { plant: '', product: '', collab: '' };
  const findWrap = document.createElement('div');
  findWrap.className = 'adm-findwrap is-on';
  listEl.before(findWrap);
  const findEl = document.createElement('div');
  findEl.className = 'adm-find';
  findWrap.append(findEl, listEl);
  const MAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/></svg>';
  const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKC');
  const nameOfSub = (list, id) => { const x = id && list.find((c) => c.id === id); return x ? x.name : ''; };
  const hay = (p) => norm([p.id, p.code, p.sub, p.name && p.name.ko, p.name && p.name.en, p.name && p.name.ja, ...[].concat(p.sci || []), ...Object.values(p.taxon || {}).filter((v) => typeof v === 'string'), p.category ? '' : nameOfSub(lines(), p.line), p.category ? '' : nameOfSub(collabs(), p.collab)].filter(Boolean).join(' '));
  const hit = (p, q) => { if (!q) return true; const h = hay(p); const hs = h.replace(/\s+/g, ''); return q.split(/\s+/).filter(Boolean).every((w) => h.includes(w) || hs.includes(w)); };
  const catKey = (p) => (cats().some((c) => c.id === p.category) ? p.category : 'etc');
  const groupsOf = (all) => [...cats().map((c) => ({ id: c.id, name: c.name })), ...(all.some((p) => catKey(p) === 'etc') ? [{ id: 'etc', name: '기타' }] : [])];
  let findBuilt = '';
  const renderFind = (all, shown) => {
    const raw = fQ[tab] || '';
    const q = norm(raw).trim();
    const plant = tab === 'plant';
    const groups = plant ? groupsOf(all) : [];
    const cnt = (id) => shown.filter((p) => id === 'all' || catKey(p) === id).length;
    const key = tab + '|' + groups.map((g) => `${g.id}:${g.name}`).join('|');
    if (findBuilt !== key) {
      findBuilt = key;
      const what = plant ? '이름 · 학명 · ID' : '이름 · 모델명 · ID';
      findEl.innerHTML = `<form class="ado-search adm-find__q" role="search"><input name="q" type="search" maxlength="60" autocomplete="off" placeholder="${what} 로 찾기" aria-label="${NOUN[tab]} 찾기 (${what})" value="${esc(raw)}"><button type="submit" aria-label="찾기">${MAG}</button></form>`
        + `<p class="adm-find__res" data-f-res hidden></p>`
        + (plant ? `<nav class="adm-toc" aria-label="카테고리 목차">${[{ id: 'all', name: '전체' }, ...groups].map((g) => `<button type="button" data-f-jump="${esc(g.id)}"><span class="adm-toc__l">${esc(g.name)}</span><span class="adm-find__n"></span></button>`).join('')}</nav>` : '');
    }
    findEl.querySelectorAll('[data-f-jump]').forEach((b) => {
      const n = cnt(b.dataset.fJump);
      b.querySelector('.adm-find__n').textContent = n;
      b.classList.toggle('is-empty', !n);
    });
    const res = findEl.querySelector('[data-f-res]');
    res.hidden = !q;
    res.innerHTML = q ? `‘${esc(raw.trim())}’ 찾은 ${NOUN[tab]} <b>${shown.length}</b>개 <button type="button" class="adm-find__clear" data-f-clear>지우기</button>${plant ? '' : '<span class="adm-find__tip">순서 ↑↓ 는 지운 뒤에</span>'}` : '';
  };
  findEl.addEventListener('input', (e) => { if (e.target.name === 'q') { fQ[tab] = e.target.value; renderProducts(); } });
  findEl.addEventListener('submit', (e) => { e.preventDefault(); });
  findEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-f-clear]')) { fQ[tab] = ''; findEl.querySelector('[name=q]').value = ''; renderProducts(); return; }
    const j = e.target.closest('[data-f-jump]');
    if (!j) return;
    const to = j.dataset.fJump === 'all' ? listEl : listEl.querySelector(`[data-grp="${CSS.escape(j.dataset.fJump)}"]`);
    if (!to) return;
    /* 위 메뉴 높이 + (모바일처럼 찾기 칸이 목록 위에 붙어 있으면) 그 높이만큼 덜 내려감 */
    const side = findEl.getBoundingClientRect().right <= listEl.getBoundingClientRect().left + 1;
    const off = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gnb-h')) || 64) + (side ? 0 : findEl.offsetHeight) + 12;
    window.scrollTo({ top: to.getBoundingClientRect().top + window.scrollY - off, behavior: 'smooth' });
  });
  /* 지금 보는 묶음 = 화면 위쪽 35% 선을 넘은 마지막 묶음 ('전체'는 진하게 하지 않음) */
  const syncToc = () => {
    if (tab !== 'plant') return;
    const line = window.innerHeight * 0.35;
    const grps = [...listEl.querySelectorAll('[data-grp]')];
    let cur = grps.length ? grps[0].dataset.grp : '';
    grps.forEach((g) => { if (g.getBoundingClientRect().top < line) cur = g.dataset.grp; });
    findEl.querySelectorAll('[data-f-jump]').forEach((b) => b.classList.toggle('is-active', b.dataset.fJump === cur));
  };
  window.addEventListener('scroll', syncToc, { passive: true });
  const renderProducts = () => {
    if (!PRODUCT_TABS.includes(tab)) return;
    /* 식물은 사이트와 같이 최근 올린 순 (products.js · 사장님 지시 2026-12-14) — 순서 ↑↓ 없음 · 제품 · 협업 제품은 정한 순서(sort) + ↑↓ */
    const fixed = tab === 'plant';
    const all = products.filter((p) => tabOf(p) === tab);
    if (fixed) all.sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0) || (a.sort || 0) - (b.sort || 0) || String(a.id).localeCompare(String(b.id)));
    const selling = all.filter((p) => p.status === 'available' && p.stock !== 0).length;
    $('[data-adm-count]').textContent = `${NOUN[tab]} ${all.length}개 · 판매 중 ${selling}${fixed ? ' · 최근 올린 순 (사이트와 같음)' : ''}`;
    $('[data-adm-new]').textContent = `+ 새 ${NOUN[tab]}`;
    /* 찾기는 세 탭 모두 · 카테고리별 묶음 + 목차는 PLANT 만 · PRODUCT · COLLAB 은 예전처럼 한 목록 (순서 ↑↓ · 찾는 중에는 숨김) */
    const grouped = tab === 'plant';
    findWrap.dataset.tab = tab;
    const q = norm(fQ[tab] || '').trim();
    const list = all.filter((p) => hit(p, q));
    const noMove = fixed || Boolean(q);
    const empty = q ? `<p class="adm__empty">‘${esc((fQ[tab] || '').trim())}’에 맞는 ${NOUN[tab]}이 없습니다.</p>` : `<p class="adm__empty">등록된 ${NOUN[tab]}이 없습니다.</p>`;
    if (grouped) {
      const html = groupsOf(all).map((g) => {
        const items = list.filter((p) => catKey(p) === g.id);
        return items.length ? `<section class="adm-grp" data-grp="${esc(g.id)}"><h3 class="adm-grp__h">${esc(g.name)}<span>${items.length}</span></h3><ul class="adm-list">${items.map((p, i) => rowHtml(p, i, items.length, fixed)).join('')}</ul></section>` : '';
      }).join('');
      listEl.innerHTML = html || empty;
    } else listEl.innerHTML = list.length ? `<ul class="adm-list">${list.map((p, i) => rowHtml(p, i, list.length, noMove)).join('')}</ul>` : empty;
    /* 저장하지 않은 값은 다시 그려도 그대로 (다른 줄을 저장하거나 탭을 오가도 사라지지 않게) */
    listEl.querySelectorAll('.adm-row').forEach((li) => {
      const v = pending.get(li.dataset.id);
      if (!v) return;
      ['price', 'stock', 'status'].forEach((k) => { li.querySelector(`[name=${k}]`).value = v[k]; });
      li.classList.add('is-dirty');
      li.querySelector('[data-save]').hidden = false;
    });
    renderFind(all, list);
    syncToc();
    updateBulk();
  };
  /* ---------- 여러 줄 한꺼번에 저장 (사장님 지시 2026-12-14) ----------
     가격 · 재고 · 상태를 고친 줄은 pending 에 모아 두고, 목록 아래 막대의 [모두 저장] 으로 한 번에 · 줄마다 [저장] 도 그대로 */
  const pending = new Map();   // 상품 id → { price, stock, status } (칸에 적힌 그대로의 글자)
  const bulkEl = $('[data-adm-bulk]');
  const rowValues = (li) => ({ price: li.querySelector('[name=price]').value, stock: li.querySelector('[name=stock]').value, status: li.querySelector('[name=status]').value });
  const patchOf = (v) => ({ price: numOrNull(v.price), stock: numOrNull(v.stock), status: v.status });
  const sameAsSaved = (p, v) => { const x = patchOf(v); return x.price === (p.price ?? null) && x.stock === (p.stock ?? null) && x.status === p.status; };
  function updateBulk() {
    if (!bulkEl) return;
    bulkEl.hidden = pending.size === 0;
    const here = [...pending.keys()].filter((id) => { const p = products.find((x) => x.id === id); return p && tabOf(p) === tab; }).length;
    bulkEl.querySelector('[data-adm-bulk-text]').textContent = `저장하지 않은 변경 ${pending.size}개${pending.size > here ? ` (다른 탭 ${pending.size - here}개 포함)` : ''}`;
  }
  const savePending = async (ids, btn) => {
    const jobs = ids.map((id) => ({ id, p: products.find((x) => x.id === id), patch: patchOf(pending.get(id)) })).filter((j) => j.p);
    if (!jobs.length) return;
    if (btn) btn.disabled = true;
    const results = await Promise.all(jobs.map((j) => db.from('shop_products').update(j.patch).eq('id', j.id).select('price,stock,status')));   // DB 가 맞춘 값(재고 0 ⇔ 품절 · web43)을 그대로 받음
    if (btn) btn.disabled = false;
    let ok = 0;
    const bad = [];
    results.forEach((r, k) => {
      const j = jobs[k];
      if (r.error) { bad.push(`${(j.p.name && j.p.name.ko) || j.id}: ${errText(r.error)}`); return; }
      Object.assign(j.p, j.patch, (r.data && r.data[0]) || {}); pending.delete(j.id); ok += 1;
    });
    PM.toast(bad.length ? `${ok}개 저장 · ${bad.length}개 저장하지 못했습니다 (${bad[0]}${bad.length > 1 ? ' 외' : ''})` : ok > 1 ? `${ok}개를 저장했습니다` : '저장했습니다');
    renderProducts();
  };
  if (bulkEl) {
    bulkEl.querySelector('[data-adm-bulk-save]').addEventListener('click', (e) => savePending([...pending.keys()], e.currentTarget));
    bulkEl.querySelector('[data-adm-bulk-undo]').addEventListener('click', () => { pending.clear(); renderProducts(); });
  }
  window.addEventListener('beforeunload', (e) => { if (pending.size) { e.preventDefault(); e.returnValue = ''; } });   // 저장 안 한 채 나가려 하면 확인
  const numOrNull = (v) => { const d = String(v).replace(/[^\d]/g, ''); return d === '' ? null : Number(d); };

  /* 재고 0 ⇔ 품절 (사장님 지시 2026-12-22 '재고가 0이 되면 자동으로 품절 처리, 품절 처리 시 재고가 바로 0으로') — 칸을 바로 맞춤
     재고 0 → 상태 '품절' · 상태 '품절' → 재고 0 · 품절인데 재고를 1 이상 → '판매 중' · 재고 0 인 채 '판매 중' → 재고 1 (고칠 수 있게 골라 둠)
     DB 트리거(supabase/web43)도 같은 규칙이라 주문 · 취소로 재고가 바뀔 때도 같음 · 바뀐 칸은 잠깐 노랗게 */
  const flash = (el) => { el.classList.remove('adm-auto'); void el.offsetWidth; el.classList.add('adm-auto'); };
  const syncStock = (stockEl, statusEl, changed) => {
    const st = statusEl.value;
    const v = stockEl.value.trim();
    if (changed === 'status') {
      if (st === 'soldout' && v !== '0') { stockEl.value = '0'; flash(stockEl); }
      else if (st === 'available' && v === '0') { stockEl.value = '1'; flash(stockEl); stockEl.select(); }
    } else if (changed === 'stock') {
      if (v === '0' && st === 'available') { statusEl.value = 'soldout'; flash(statusEl.closest('.select') || statusEl); }
      else if (v !== '' && Number(v) > 0 && st === 'soldout') { statusEl.value = 'available'; flash(statusEl.closest('.select') || statusEl); }
    }
  };

  /* 칸을 바꾸면 그 줄에 '저장' 버튼 */
  listEl.addEventListener('input', (e) => {
    const li = e.target.closest('.adm-row');
    if (!li) return;
    if (e.target.name === 'price' || e.target.name === 'stock') {
      const d = e.target.value.replace(/[^\d]/g, '');
      if (d !== e.target.value) e.target.value = d;
    }
    if (e.target.name === 'stock') syncStock(e.target, li.querySelector('[name=status]'), 'stock');
    markDirty(li);
  });
  listEl.addEventListener('change', (e) => {
    const li = e.target.closest('.adm-row');
    if (!li || !e.target.matches('[name=price], [name=stock], [name=status]')) return;
    if (e.target.name === 'status') syncStock(li.querySelector('[name=stock]'), e.target, 'status');
    markDirty(li);
  });
  function markDirty(li) {
    const p = products.find((x) => x.id === li.dataset.id);
    if (!p) return;
    const v = rowValues(li);
    if (sameAsSaved(p, v)) pending.delete(p.id); else pending.set(p.id, v);   // 원래 값으로 되돌리면 변경에서 빠짐
    const dirty = pending.has(p.id);
    li.classList.toggle('is-dirty', dirty);
    li.querySelector('[data-save]').hidden = !dirty;
    updateBulk();
  }
  listEl.addEventListener('click', async (e) => {
    const li = e.target.closest('.adm-row');
    if (!li) return;
    const p = products.find((x) => x.id === li.dataset.id);
    if (!p) return;
    if (e.target.closest('[data-edit]')) { openEditor(p); return; }
    if (e.target.closest('[data-save]')) {
      pending.set(p.id, rowValues(li));
      await savePending([p.id], e.target.closest('[data-save]'));
      return;
    }
    const mv = e.target.closest('[data-move]');
    if (mv) {
      const g = groupOf(p);
      const q = g[g.indexOf(p) + Number(mv.dataset.move)];   // 같은 탭(식물 · 제품 · 협업 · MATTER)에서 바로 위 · 아래
      if (!q) return;
      const i = products.indexOf(p);
      const j = products.indexOf(q);
      [products[i], products[j]] = [products[j], products[i]];
      /* 순서 번호를 10, 20, 30 … 으로 다시 매겨 바뀐 것만 저장 */
      const changes = products.map((x, k) => ({ x, sort: (k + 1) * 10 })).filter(({ x, sort }) => x.sort !== sort);
      renderProducts();
      const results = await Promise.all(changes.map(({ x, sort }) => db.from('shop_products').update({ sort }).eq('id', x.id)));
      const bad = results.find((r) => r.error);
      if (bad) { PM.toast(`순서를 저장하지 못했습니다: ${errText(bad.error)}`); loadProducts(); return; }
      changes.forEach(({ x, sort }) => { x.sort = sort; });
    }
  });

  /* ---------- 제품 편집 · 새 제품 (오른쪽에서 열리는 창) ---------- */
  const editor = $('[data-adm-editor]');
  const form = $('[data-adm-form]');
  const F = form.elements;
  const editTitle = $('[data-adm-editor-title]');
  const photoBox = $('[data-ph-box]');      // 사진 칸 (아래 '상품 사진')
  const formErr = $('[data-adm-form-err]');
  const delBtn = $('[data-adm-delete]');
  let editing = null;      // 고치는 제품 (새 제품이면 null)

  /* 구분 칸 (layout.js 목록): 식물 → PLANT 분류만 · 제품 → PRODUCT · (MATTER) · COLLAB 만 — 식물과 제품은 따로 등록 */
  const whereLabel = $('[data-adm-where-label]');
  const KIND = {
    plant: { title: ['새 식물', '식물 편집'], del: '식물 삭제', label: '분류 (PLANT)', idPh: '예: ficus-punctata', namePh: '예: 피커스 푼타타 · 같은 종 여러 개체는 끝에 #1, #2',
      options: () => `<optgroup label="PLANT">${cats().map((c) => `<option value="category:${esc(c.id)}">${esc(c.name)}</option>`).join('')}</optgroup>` },
    product: { title: ['새 제품', '제품 편집'], del: '제품 삭제', label: '구분 (PRODUCT · COLLAB 하위 카테고리)', idPh: '예: terra-base-s', namePh: '예: 테라 베이스',
      options: () => `<optgroup label="PRODUCT">${lines().map((c) => `<option value="line:${esc(c.id)}">${esc(c.name)}</option>`).join('')}</optgroup>`
        + `<optgroup label="COLLAB">${collabs().map((c) => `<option value="collab:${esc(c.id)}">${esc(c.name)}</option>`).join('')}</optgroup>` },
  };
  let kind = 'plant';
  const setKind = (k) => {
    kind = KIND[k] ? k : 'plant';
    const K = KIND[kind];
    F.where.innerHTML = K.options();
    if (whereLabel) whereLabel.textContent = K.label;
    F.id.placeholder = K.idPh;
    F.name_ko.placeholder = K.namePh;
  };
  setKind('plant');

  const setEditor = (open) => {
    editor.classList.toggle('is-open', open);
    editor.setAttribute('aria-hidden', String(!open));
    if (PM.lockScroll) PM.lockScroll();
    if (open) setTimeout(() => (editing ? F.name_ko : F.id).focus({ preventScroll: true }), 300);
  };
  editor.querySelectorAll('[data-adm-close]').forEach((el) => el.addEventListener('click', () => setEditor(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && editor.classList.contains('is-open')) setEditor(false); });

  const openEditor = (p, k) => {
    editing = p || null;
    form.reset();
    setKind(p ? (isPlant(p) ? 'plant' : 'product') : k);   // 고칠 때는 그 제품이 식물인지로
    formErr.hidden = true;
    delBtn.hidden = !p;
    delBtn.dataset.armed = '';
    delBtn.textContent = KIND[kind].del;
    editTitle.textContent = KIND[kind].title[p ? 1 : 0];
    F.id.readOnly = Boolean(p);
    F.tax_free.checked = taxFreeOf(p || { category: kind === 'plant' ? 'x' : null });   // 면세 (web38) — 새 식물은 켜짐 · 새 제품은 꺼짐
    if (p) {
      F.id.value = p.id;
      F.name_ko.value = (p.name && p.name.ko) || '';
      F.name_en.value = (p.name && p.name.en) || '';
      F.name_ja.value = (p.name && p.name.ja) || '';
      F.where.value = p.category ? `category:${p.category}` : p.collab ? `collab:${p.collab}` : p.line ? `line:${p.line}` : p.matter ? `matter:${p.matter}` : F.where.options[0].value;
      const tx = window.PM_SHOP.normTaxon((p.taxon && p.taxon.genus) ? p.taxon : taxonFromLegacy(p));
      TX_FIELDS.forEach(([k, n]) => { F[n].value = tx[k] || ''; });
      const hy = p.hybrid && p.hybrid.seed ? p.hybrid : null;   // 교배종 (web47)
      F.tx_kind.value = hy ? 'hybrid' : 'species';
      [['hy_s_genus', hy && hy.seed.genus], ['hy_s_epithet', hy && hy.seed.epithet], ['hy_p_genus', hy && hy.pollen && hy.pollen.genus], ['hy_p_epithet', hy && hy.pollen && hy.pollen.epithet]].forEach(([n, v]) => { F[n].value = v || ''; });
      if (hy) TX_FIELDS.forEach(([, n]) => { F[n].value = ''; });
      F.sub.value = p.sub || '';
      F.code.value = p.code || '';
      F.price.value = p.price ?? '';
      F.stock.value = p.stock ?? '';
      F.status.value = p.status || 'available';
      F.exact.checked = Boolean(p.exact);
      F.plain.checked = Boolean(p.plain);
      F.pre_ship.value = p.preorder_ship || '';     // 프리오더 (supabase/web35)
      F.pre_until.value = p.preorder_until || '';
      F.desc_ko.value = (p.description && p.description.ko) || '';
      F.desc_en.value = (p.description && p.description.en) || '';
      F.desc_ja.value = (p.description && p.description.ja) || '';
      ['ko', 'en', 'ja'].forEach((l) => {   // 제품 정보 표 · 구매 전 참고 사항 (web37)
        F[`spec_${l}`].value = specText(p.spec, l);
        F[`note_${l}`].value = (p.spec && p.spec.note && p.spec.note[l]) || '';
      });
      ['ko', 'en', 'ja'].forEach((l) => {
        F[`origin_${l}`].value = (p.origin && p.origin[l]) || '';
        F[`habitat_${l}`].value = (p.habitat && p.habitat[l]) || '';
      });
      const sp = p.specimen || {};
      ['ko', 'en', 'ja'].forEach((l) => { F[`sp_place_${l}`].value = (sp.place && sp.place[l]) || ''; });
      F.sp_method.value = sp.method || '';
      F.sp_form.value = sp.form || '';
      F.sp_rooted.value = sp.rooted || '';
      F.sp_min.value = (sp.size && sp.size.min) ?? '';
      F.sp_max.value = (sp.size && sp.size.max) ?? '';
      const cl = p.climate || {};
      CLIMATE.forEach(([k, a, b]) => {
        const v = Array.isArray(cl[k]) ? cl[k] : cl[k] != null ? [cl[k]] : [];
        F[a].value = v[0] ?? '';
        F[b].value = v.length > 1 && v[1] !== v[0] ? v[1] : '';
      });
    }
    openPhotos(p);
    F.id.dataset.touched = p ? '1' : '';
    applyKind();
    applyTxKind();
    showTaxon();
    setEditor(true);
    form.scrollTop = 0;   // 늘 맨 위(사진 칸)부터 — 예전엔 지난번에 내려간 자리에서 열렸음
  };
  /* '+ 새 식물' · '+ 새 제품' · '+ 새 협업 제품' · '+ 새 MATTER 제품' — 구분은 지금 탭의 첫 하위 카테고리로 미리 골라 둠 */
  const TAB_FIELD = { product: 'line', collab: 'collab' };
  $('[data-adm-new]').addEventListener('click', () => {
    openEditor(null, tab === 'plant' ? 'plant' : 'product');
    const f = TAB_FIELD[tab];
    const opt = f && [...F.where.options].find((o) => o.value.startsWith(`${f}:`));
    if (opt) F.where.value = opt.value;
  });

  /* ID 자동 제안 (새 제품): 식물은 학명 + 개체 번호, 제품은 영어 이름에서 */
  const slug = (v) => String(v).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const suggestId = (text) => { if (!editing && !F.id.dataset.touched && text) F.id.value = slug(text); };
  F.name_en.addEventListener('input', () => { if (!isPlantKind()) suggestId(F.name_en.value); });

  /* ---------- 식물 이름 구성 → 유통명 · 학명 · 영어 이름 ----------
     속명 · 동정 한정어(종소명 앞: sp. aff. cf.) · 종소명 · 종하 분류 계급(종소명 뒤: subsp. var. fma.) · 종하소명 · 명명자 · 별칭 및 식별명 */
  const isPlantKind = () => F.where.value.startsWith('category:');
  /* 자생지 기후 칸: [climate 키, 최소 칸, 최대 칸, 허용 최소, 허용 최대, 이름] */
  const CLIMATE = [
    ['elevation', 'cl_elev_min', 'cl_elev_max', 0, 6000, '자생 해발'],
    ['day', 'cl_day_min', 'cl_day_max', -20, 50, '주간 기온'],
    ['night', 'cl_night_min', 'cl_night_max', -20, 50, '야간 기온'],
    ['humidity', 'cl_hum_min', 'cl_hum_max', 0, 100, '습도'],
  ];
  /* '1,400' → 1400 · '22.5' / '22,5' → 22.5 · 빈칸 → null · 숫자가 아니면 NaN */
  const climateNum = (raw) => {
    let v = String(raw).trim().replace(/\s/g, '').replace(/(m|°C|℃|%)$/i, '');
    if (!v) return null;
    v = /^-?\d{1,3}(,\d{3})+$/.test(v) ? v.replace(/,/g, '') : v.replace(',', '.');
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 10) / 10 : NaN;
  };
  const TX_FIELDS = [['genus', 'tx_genus'], ['qualifier', 'tx_qual'], ['epithet', 'tx_epithet'], ['rank', 'tx_rank'], ['infra', 'tx_infra'], ['author', 'tx_author'], ['ident', 'tx_ident']];
  /* 교배종 (사장님 지시 2026-12-28 · 시안 A '교배식 칸형'): 학명 형태 = 교배종 → 모본(속명 · 종소명) × 부본(속명 · 종소명)
     모본 · 부본은 이 등록 화면에만 · 손님 화면은 '모본 × 부본' 교배식으로만 (shop.js hybridHtml) · 저장 = shop_products.hybrid { seed, pollen } (supabase/web47) */
  const HY_FIELDS = ['hy_s_genus', 'hy_s_epithet', 'hy_p_genus', 'hy_p_epithet'];
  const isHybrid = () => F.tx_kind.value === 'hybrid';
  const hybridFromForm = () => {
    const v = (n) => F[n].value.trim().replace(/\s+/g, ' ');
    return { seed: { genus: v('hy_s_genus'), epithet: v('hy_s_epithet') }, pollen: { genus: v('hy_p_genus'), epithet: v('hy_p_epithet') } };
  };
  const applyTxKind = () => {
    const h = isHybrid();
    form.querySelector('[data-tx-hybrid]').hidden = !h;
    form.querySelector('[data-tx-normal]').hidden = h;
  };
  const hybridProblem = (h) => {
    const G = /^[A-Z][a-z-]+$/;
    const E = /^[A-Za-z][A-Za-z-]*(?: [A-Za-z][A-Za-z-]*)*$/;
    for (const [x, role, g, e, eg, ee] of [[h.seed, '모본', 'hy_s_genus', 'hy_s_epithet', 'Ludochilus', 'Dominyi'], [h.pollen, '부본', 'hy_p_genus', 'hy_p_epithet', 'Anoectochilus', 'roxburghii']]) {
      if (!x.genus) return [`${role}의 속명을 써 주세요. (예: ${eg})`, g];
      if (!G.test(x.genus)) return [`${role}의 속명은 영문으로, 첫 글자만 대문자로 써 주세요. (예: ${eg})`, g];
      if (!x.epithet) return [`${role}의 종소명 또는 교배종 이름을 써 주세요. (예: ${ee})`, e];
      if (!E.test(x.epithet)) return [`${role}의 종소명 · 교배종 이름은 영문으로 써 주세요. (종소명은 소문자 · 교배종 이름은 첫 글자 대문자)`, e];
    }
    return null;
  };
  const hybridColumns = (h) => ({ taxon: null, sci: [h.seed.genus, `${h.seed.epithet} × ${h.pollen.genus} ${h.pollen.epithet}`.trim()], sci_name: null });   // 예전 칸(sci)에도 교배식 (검색 · 공유 미리보기)
  const taxonFromForm = () => {
    const t = {};
    TX_FIELDS.map(([k, n]) => [k, F[n]]).forEach(([k, el]) => {
      const v = el.value.trim().replace(/\s+/g, ' ');
      if (v) t[k] = k === 'ident' ? v.replace(/^['‘’"“”]+|['‘’"“”]+$/g, '').trim() : v;
    });
    return t;
  };
  /* 예전 식으로 저장된 식물(유통명 [이탤릭, 나머지] · 학명)은 칸으로 풀어서 보여 줌 */
  const taxonFromLegacy = (p) => {
    const [it = '', rest = ''] = p.sci || [];
    const w = String(it).trim().split(/\s+/).filter(Boolean);
    const t = { genus: w[0] || '', epithet: w.slice(1).join(' ') };
    let r = String(rest).trim();
    const m = r.match(/^(sp\.|gen\.|aff\.|cf\.|var\.|subsp\.|fma\.|f\.)\s*(.*)$/);
    if (m) { t[['var.', 'subsp.', 'fma.', 'f.'].includes(m[1]) ? 'rank' : 'qualifier'] = m[1] === 'f.' ? 'fma.' : m[1]; r = m[2]; }
    if (t.rank) { const w2 = r.split(/\s+/); if (w2[0] && !/^['‘’"“”]/.test(w2[0])) { t.infra = w2.shift(); r = w2.join(' '); } }
    const q = r.match(/['‘’"“”]([^'‘’"“”]+)['‘’"“”]/);
    if (q) { t.ident = q[1]; r = r.replace(q[0], '').trim(); }
    if (r && !t.epithet) t.epithet = r;
    if (p.sci_name && p.sci_name[1]) t.author = p.sci_name[1];
    return t;
  };
  const numTag = () => (F.name_ko.value.trim().match(/\s*(#\S+)$/) || [])[1] || '';
  const regionOf = () => ({ en: F.origin_en.value.trim() });   // sp. + 식별명 없음 → 원산지(영어)를 괄호로 (shop.js withRegion)
  const englishName = (t) => { const base = window.PM_SHOP.taxonText(window.PM_SHOP.withRegion(t, regionOf())); return base ? `${base}${numTag() ? ` ${numTag()}` : ''}` : ''; };
  const hybridEnglish = () => { const base = window.PM_SHOP.hybridText(hybridFromForm()); return base ? `${base}${numTag() ? ` ${numTag()}` : ''}` : ''; };
  const taxonEl = $('[data-adm-taxon]');
  const showTaxon = () => {
    if (isPlantKind() && isHybrid()) {
      const h = hybridFromForm();
      if (!h.seed.genus && !h.pollen.genus) { taxonEl.innerHTML = ''; return; }
      taxonEl.innerHTML = `<span>이름 아래</span> ${window.PM_SHOP.hybridHtml(h)}<br><span>English</span> ${esc(hybridEnglish())}<br><span>손님 화면</span> × 로만 (모본 · 부본 표시 없음)`;
      suggestId(hybridEnglish().replace(/\s+×\s+/g, ' x '));   // 주소(id)는 '모본-x-부본' (예: ludochilus-dominyi-x-anoectochilus-roxburghii)
      return;
    }
    const t = taxonFromForm();
    if (!t.genus) { taxonEl.innerHTML = ''; return; }
    const S = window.PM_SHOP;
    const tr = S.withRegion(t, regionOf());
    taxonEl.innerHTML = `<span>이름 아래</span> ${S.taxonHtml(tr)}<br><span>개체 정보 학명</span> ${S.taxonHtml(tr, true)}<br><span>English</span> ${esc(englishName(t))}`;
    if (isPlantKind()) suggestId(englishName(t));
  };
  [...TX_FIELDS.map(([, n]) => n), 'name_ko', 'origin_en'].forEach((k) => F[k].addEventListener('input', showTaxon));   // 원산지(영어)를 바꾸면 sp. 뒤 (산지) 표기도 바로
  ['tx_qual', 'tx_rank'].forEach((k) => F[k].addEventListener('change', showTaxon));
  HY_FIELDS.forEach((k) => F[k].addEventListener('input', showTaxon));
  F.tx_kind.addEventListener('change', () => { applyTxKind(); showTaxon(); });
  /* 맞지 않는 조합은 저장 전에 알려 줌 → [메시지, 고칠 칸] */
  const taxonProblem = (t) => {
    const word = /^[a-z][a-z-]*$/;
    if (t.epithet && !word.test(t.epithet)) return ['종소명은 영문 소문자 한 단어로 써 주세요. (예: punctata)', 'tx_epithet'];
    if (t.infra && !word.test(t.infra)) return ['종하소명은 영문 소문자 한 단어로 써 주세요. (예: borneensis)', 'tx_infra'];
    const fam = /aceae$/.test(t.genus || '');   // 과 이름 (속을 모를 때만)
    if (t.qualifier === 'gen.' && !fam) return ['gen. 은 속을 모를 때 과 이름 뒤에 붙입니다. 속명 칸에 과 이름을 써 주세요. (예: Acanthaceae)', 'tx_genus'];
    if (t.qualifier === 'gen.' && t.epithet) return ['gen. 은 속이 정해지지 않았다는 뜻이라 종소명과 함께 쓸 수 없습니다.', 'tx_epithet'];
    if (fam && !['sp.', 'gen.'].includes(t.qualifier)) return ['과 이름(…aceae)만 아는 식물은 동정 한정어를 sp. 또는 gen. 으로 골라 주세요.', 'tx_qual'];
    if (t.qualifier === 'sp.' && t.epithet) return ['sp. 는 종소명이 정해지지 않았다는 뜻이라 종소명과 함께 쓸 수 없습니다. 종소명을 비우거나 동정 한정어를 바꿔 주세요.', 'tx_epithet'];
    if ((t.qualifier === 'aff.' || t.qualifier === 'cf.') && !t.epithet) return [`${t.qualifier} 뒤에 올 종소명을 써 주세요. (예: Ficus ${t.qualifier} punctata)`, 'tx_epithet'];
    if (t.rank && !t.epithet) return ['종하 분류 계급(subsp. · var. · fma.)은 종소명 뒤에 붙습니다. 종소명을 써 주세요.', 'tx_epithet'];
    if (t.rank && !t.infra) return [`${t.rank} 뒤에 올 종하소명을 써 주세요.`, 'tx_infra'];
    if (t.infra && !t.rank) return ['종하소명을 쓰셨다면 종하 분류 계급(subsp. · var. · fma.)을 골라 주세요.', 'tx_rank'];
    return null;
  };
  /* 구분에 따라 칸 나누기: 식물이면 모델명 숨김, 제품이면 식물 칸(학명 · 계통 코드 · 개체 정보) 숨김 (값은 지우지 않음) */
  const applyKind = () => {
    const plant = isPlantKind();
    form.querySelectorAll('[data-only]').forEach((el) => { el.hidden = (el.dataset.only === 'plant') !== plant; });
  };
  F.where.addEventListener('change', () => { applyKind(); showTaxon(); });

  /* ---------- 자동 번역 (한국어 → English · 日本語 · supabase/functions/translate) ----------
     비어 있는 칸, 또는 한국어를 고쳤는데 영어 · 일본어는 그대로인 칸만 번역해서 채움 (직접 고친 번역은 그대로)
     지금은 꺼 둠 (false): 영어 · 일본어는 채팅으로 Claude 에게 보내 번역해서 올림 · 식물의 영어 이름만 학명에서 바로 채움
     다시 켜려면 true + translate 함수 배포 + Supabase 에 ANTHROPIC_API_KEY */
  const AUTO_TRANSLATE = false;
  const TRANSLATE_URL = 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/translate';
  const PUBLISHABLE_KEY = 'sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu';   // 공개 키
  const TR_ERRORS = { no_key: '번역 키가 아직 설정되지 않았습니다', bad_key: '번역 키가 맞지 않습니다', forbidden: '관리자 로그인이 필요합니다', rate_limited: '번역 요청이 많습니다. 잠시 뒤 다시 저장해 주세요' };
  /* 제품 정보 표 (supabase/web37 spec) ↔ 편집 칸 글: 한 줄에 '항목 | 내용 | 작은 글씨(선택)' */
  const specText = (spec, l) => ((spec && spec.rows) || []).map((r) => {
    const cell = (o) => (o && o[l]) || '';
    return [cell(r.k), cell(r.v), cell(r.n)].filter((x, i) => i < 2 || x).join(' | ');
  }).filter((line) => line.replace(/[\s|]/g, '')).join('\n');
  const specLines = (txt) => String(txt || '').split('\n').map((line) => line.split('|').map((x) => x.trim()))
    .filter((c) => c[0] || c[1]).slice(0, 20);
  const specFromForm = () => {
    const ko = specLines(F.spec_ko.value);
    const other = { en: specLines(F.spec_en.value), ja: specLines(F.spec_ja.value) };
    const was = specLines(specText(editing && editing.spec, 'ko'));
    const wasOther = { en: specLines(specText(editing && editing.spec, 'en')), ja: specLines(specText(editing && editing.spec, 'ja')) };
    const rows = ko.filter((c) => c[0] && c[1]).map((c) => {
      const i = ko.indexOf(c);
      const row = {};
      ['k', 'v', 'n'].forEach((key, j) => {
        const o = {};
        if (c[j]) o.ko = c[j].slice(0, 200);
        ['en', 'ja'].forEach((l) => {
          const x = other[l][i] && other[l][i][j];
          /* 한국어만 고치고 번역은 예전 그대로면 그 칸 번역은 빼 둠 (틀린 영어 · 일본어 대신 한국어로 보임 · 번역은 나중에) */
          const stale = was[i] && c[j] !== (was[i][j] || '') && x === (wasOther[l][i] && wasOther[l][i][j]);
          if (c[j] && x && !stale) o[l] = x.slice(0, 200);
        });
        if (o.ko) row[key] = o;
      });
      return row;
    });
    const note = {};
    ['ko', 'en', 'ja'].forEach((l) => { const v = F[`note_${l}`].value.trim(); if (v) note[l] = v.slice(0, 1000); });
    const out = {};
    if (rows.length) out.rows = rows;
    if (note.ko) out.note = note;
    return Object.keys(out).length ? out : null;
  };
  const callTranslate = async (items, plant) => {
    const token = A && A.accessToken ? await A.accessToken() : null;
    const r = await fetch(TRANSLATE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token || ''}` },
      body: JSON.stringify({ items, plant }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(TR_ERRORS[data.error] || `번역 서버 오류 (${data.error || r.status})`);
    return data;
  };
  /* 저장 전에 번역이 필요한 칸을 찾아 채움 → 실패하면 한국어만 저장 (사이트는 한국어로 보임) */
  const autoTranslate = async (plant) => {
    const was = editing || {};
    const wasTaxon = JSON.stringify((was.taxon && was.taxon.genus) ? was.taxon : {});
    const fields = [
      { id: 'desc', ko: F.desc_ko, en: F.desc_en, ja: F.desc_ja, was: was.description },
      ...(plant ? [
        { id: 'origin', ko: F.origin_ko, en: F.origin_en, ja: F.origin_ja, was: was.origin },
        { id: 'habitat', ko: F.habitat_ko, en: F.habitat_en, ja: F.habitat_ja, was: was.habitat },
        { id: 'place', ko: F.sp_place_ko, en: F.sp_place_en, ja: F.sp_place_ja, was: was.specimen && was.specimen.place },
      ] : [
        { id: 'name', ko: F.name_ko, en: F.name_en, ja: F.name_ja, was: was.name },
        { id: 'note', ko: F.note_ko, en: F.note_en, ja: F.note_ja, was: was.spec && was.spec.note },
      ]),
    ];
    const plan = [];
    fields.forEach((f) => {
      const ko = f.ko.value.trim();
      if (!ko) return;
      const w = f.was || {};
      const changed = ko !== (w.ko || '');
      const setEn = !f.en.value.trim() || (changed && f.en.value.trim() === (w.en || ''));
      const setJa = !f.ja.value.trim() || (changed && f.ja.value.trim() === (w.ja || ''));
      if (setEn || setJa) plan.push({ f, setEn, setJa, ko });
    });
    /* 식물 이름: 영어는 학명에서 바로, 일본어는 번역 (가타카나) */
    let plantReq = null;
    let setJaName = false;
    if (plant) {
      const hy = isHybrid();
      const t = hy ? hybridFromForm() : taxonFromForm();
      const wn = was.name || {};
      const nameChanged = F.name_ko.value.trim() !== (wn.ko || '') || JSON.stringify(t) !== (hy ? JSON.stringify(was.hybrid || {}) : wasTaxon);
      const en = hy ? hybridEnglish() : englishName(t);
      if (en && (!F.name_en.value.trim() || (nameChanged && F.name_en.value.trim() === (wn.en || '')))) F.name_en.value = en;
      setJaName = Boolean(en) && (!F.name_ja.value.trim() || (nameChanged && F.name_ja.value.trim() === (wn.ja || '')));
      if (setJaName) plantReq = { ko_name: F.name_ko.value.trim(), latin: hy ? window.PM_SHOP.hybridText(t) : window.PM_SHOP.taxonText(t), tag: numTag() };
    }
    /* 제품 정보 표: 한국어 줄이 바뀌었거나 영어 · 일본어 칸이 비면 줄마다 번역 ('항목 | 내용 | 작은 글씨' 그대로) */
    let specPlan = null;
    if (!plant && F.spec_ko.value.trim()) {
      const ko = specLines(F.spec_ko.value);
      const changed = ko.map((c) => c.join(' | ')).join('\n') !== specLines(specText(was.spec, 'ko')).map((c) => c.join(' | ')).join('\n');
      const keep = (l) => F[`spec_${l}`].value.trim() && !(changed && F[`spec_${l}`].value.trim() === specText(was.spec, l));
      const setEn = !keep('en');
      const setJa = !keep('ja');
      if (setEn || setJa) specPlan = { ko, setEn, setJa };
    }
    if (!plan.length && !plantReq && !specPlan) return null;
    if (!AUTO_TRANSLATE) return 'pending';   // 번역할 칸이 있음 → 저장 후 안내
    const items = plan.map((x) => ({ id: x.f.id, ko: x.ko }));
    if (specPlan) specPlan.ko.forEach((c, i) => items.push({ id: `spec_${i}`, ko: c.filter((x, j) => j < 2 || x).join(' | ') }));
    const out = [];   // 번역 서버는 한 번에 12칸까지 → 나눠 보냄
    let jaName = '';
    for (let i = 0; i < Math.max(items.length, 1); i += 12) {
      const res = await callTranslate(items.slice(i, i + 12), i === 0 ? plantReq : null);
      out.push(...(res.items || []));
      if (i === 0 && res.ja_name) jaName = res.ja_name;
    }
    out.forEach((it) => {
      const x = plan.find((y) => y.f.id === it.id);
      if (!x) return;
      if (x.setEn && it.en) x.f.en.value = it.en;
      if (x.setJa && it.ja) x.f.ja.value = it.ja;
    });
    if (specPlan) {
      const line = (l) => specPlan.ko.map((c, i) => {
        const it = out.find((y) => y.id === `spec_${i}`);
        const tr = it && it[l] ? it[l].split('|').map((x) => x.trim()) : [];
        return c.map((ko, j) => (ko ? tr[j] || ko : '')).filter((x, j) => j < 2 || x).join(' | ');   // 못 받은 칸은 한국어 그대로
      }).join('\n');
      if (specPlan.setEn) F.spec_en.value = line('en');
      if (specPlan.setJa) F.spec_ja.value = line('ja');
    }
    if (setJaName && jaName) F.name_ja.value = jaName;
    return true;
  };
  F.id.addEventListener('input', () => { F.id.dataset.touched = '1'; });
  ['price', 'stock'].forEach((k) => F[k].addEventListener('input', () => { const d = F[k].value.replace(/[^\d]/g, ''); if (d !== F[k].value) F[k].value = d; }));
  F.stock.addEventListener('input', () => syncStock(F.stock, F.status, 'stock'));     // 재고 0 ⇔ 품절 (위 syncStock · 편집 창도 같게)
  F.status.addEventListener('change', () => syncStock(F.stock, F.status, 'status'));

  /* 사진: 세로 3:4 (750×1000) 로 가운데를 기준으로 맞춰 JPEG 로 */
  /* 사진을 OUT_W × OUT_H (3:4) 틀에 맞춰 자름 — MATTER 하위 카테고리 메뉴 사진은 A 판형(720 × 1018 · 사장님 지시 2026-12-14) */
  const toCover = (file, OUT_W = OUT_W0, OUT_H = OUT_H0) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas');
      c.width = OUT_W; c.height = OUT_H;
      const s = Math.max(OUT_W / im.naturalWidth, OUT_H / im.naturalHeight);
      const w = im.naturalWidth * s; const h = im.naturalHeight * s;
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, OUT_W, OUT_H);
      g.imageSmoothingQuality = 'high';
      g.drawImage(im, (OUT_W - w) / 2, (OUT_H - h) / 2, w, h);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('image'))), 'image/jpeg', 0.88);
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    im.src = url;
  });
  /* ---------- 상품 사진 — 대표 크게 · 최대 5장 · 끌어서 순서 바꾸기 (사장님 지시 2026-12-31 · 시안 B) ----------
     첫 장 = 대표 = 목록 썸네일(image) + 상세 첫 장 · 나머지는 상세에서 차례로 (images)
     순서: 끌기(마우스는 바로 · 손가락은 잠깐 누른 뒤 — 그냥 밀면 화면 스크롤) 또는 사진을 누르고 아래 줄의 [앞으로] [뒤로] [대표로]
     사진을 건드리지 않고 저장하면 image · images 는 보내지 않음 (다른 곳에서 바꾼 사진을 되돌리지 않게)
     주소 끝 표시(product.js MARKS_RE): 첫 장 #tall · 둘째 장부터 #tall#grad (모두 3:4) · 자르는 위치 #x #y 는 그대로 따라감
     뺀 사진의 파일은 지우지 않음 — 검색용 상품 페이지(product/<id>/)가 다시 만들어질 때까지 그 사진을 가리킴 */
  const PH_MAX = 5;
  const PH_W = 2000;   // 상세 사진 가로 최대 (web_photo.py 와 같게 · 작은 사진은 늘리지 않음)
  const PH_MARKS = /(#(?:white|grad|tall|[xy]\d{1,3}))+$/;
  const phBare = (raw) => String(raw).replace(PH_MARKS, '');
  const phSlots = [...photoBox.querySelectorAll('[data-ph]')];
  const phBar = photoBox.querySelector('[data-ph-bar]');
  const phBtn = (k) => phBar.querySelector(`[data-ph-do="${k}"]`);
  let photos = [];      // [{ raw } 지금 사진 | { blob, url } 새로 고른 사진]
  let phBefore = [];    // 열었을 때의 사진 주소 (바뀌었는지 볼 것)
  let phSel = 0;
  let phBusy = 0;       // 사진을 줄이는 중인 장수
  let phRun = 0;        // 편집 창을 다시 열면 +1 (예전 창에서 고르던 사진이 새 창에 들어가지 않게)
  let phDrag = null;

  const phName = (i) => (i ? `${i + 1}번 사진` : '대표 사진');
  const renderPhotos = () => {
    const n = photos.length;
    phSel = Math.max(0, Math.min(phSel, n - 1));
    photoBox.querySelector('[data-ph-n]').textContent = `${n} / ${PH_MAX}`;
    phSlots.forEach((el, i) => {
      const ph = photos[i];
      const add = !ph && i === n;
      el.disabled = !ph && (!add || phBusy > 0);
      el.className = `ph__c${ph ? '' : ' is-empty'}${ph && i === phSel ? ' is-sel' : ''}${phDrag && phDrag.on && i === phDrag.at ? ' is-hole' : ''}`;
      el.setAttribute('aria-label', ph ? phName(i) : add ? '사진 추가' : '빈 칸');
      if (ph) el.setAttribute('aria-pressed', String(i === phSel)); else el.removeAttribute('aria-pressed');
      const src = ph ? ph.url || phBare(ph.raw) : '';
      const box = el.querySelector('i');
      const im = box.querySelector('img');
      if (src && im) { if (im.getAttribute('src') !== src) im.setAttribute('src', src); }
      else box.innerHTML = src ? `<img src="${esc(src)}" alt="" draggable="false">` : add ? (phBusy ? '<small>넣는 중</small>' : '<b>+</b>') : '';
      el.querySelector('em').textContent = ph ? (i ? i + 1 : '대표') : add ? '추가' : '';
    });
    phBar.hidden = !n;
    phBar.querySelector('span').textContent = phName(phSel);
    phBtn('prev').disabled = phSel < 1;
    phBtn('next').disabled = phSel >= n - 1;
    phBtn('first').disabled = phSel < 1;
  };
  const movePhoto = (from, to) => { photos.splice(to, 0, photos.splice(from, 1)[0]); };
  const openPhotos = (p) => {
    photos.forEach((x) => { if (x.url) URL.revokeObjectURL(x.url); });
    phRun += 1;
    phBusy = 0;
    phSel = 0;
    phBefore = p ? (p.images && p.images.length ? p.images : [p.image]).filter(Boolean).map(String) : [];
    photos = phBefore.map((raw) => ({ raw }));
    renderPhotos();
  };
  const photosChanged = () => photos.length !== phBefore.length || photos.some((x, i) => x.raw !== phBefore[i]);

  /* 고른 사진 → 세로 3:4 로 가운데를 기준으로 자르고 가로 2000px 까지만 줄인 JPEG (저장소 한 장 5MB 까지) */
  const toDetail = async (file) => {
    const url = URL.createObjectURL(file);
    try {
      const im = new Image();
      await new Promise((ok, no) => { im.onload = ok; im.onerror = () => no(new Error('image')); im.src = url; });
      const cw = Math.min(im.naturalWidth, im.naturalHeight * 3 / 4);
      const ch = cw * 4 / 3;
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(Math.min(PH_W, cw)));
      c.height = Math.round(c.width * 4 / 3);
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      g.imageSmoothingQuality = 'high';
      g.drawImage(im, (im.naturalWidth - cw) / 2, (im.naturalHeight - ch) / 2, cw, ch, 0, 0, c.width, c.height);
      for (const q of [0.9, 0.8, 0.65]) {
        const b = await new Promise((ok) => { c.toBlob(ok, 'image/jpeg', q); });
        if (b && b.size < 4.8e6) return b;
      }
      throw new Error('image');
    } finally { URL.revokeObjectURL(url); }
  };
  F.photo.addEventListener('change', async () => {
    const all = [...F.photo.files];
    F.photo.value = '';   // 같은 파일을 다시 골라도 되게
    if (!all.length || phBusy) return;
    const run = phRun;
    const files = all.slice(0, PH_MAX - photos.length);
    let bad = 0;
    phBusy = files.length;
    renderPhotos();
    for (const f of files) {
      let blob = null;
      try { blob = await toDetail(f); } catch (e) { bad += 1; }
      if (run !== phRun) return;   // 그사이 창을 다시 열었음
      phBusy -= 1;
      if (blob) { photos.push({ blob, url: URL.createObjectURL(blob) }); phSel = photos.length - 1; }
      renderPhotos();
    }
    if (photos.length && !formErr.hidden && /사진/.test(formErr.textContent)) formErr.hidden = true;
    if (bad) PM.toast(`열 수 없는 사진이 ${bad}장 있습니다. JPG · PNG 사진으로 골라 주세요.`);
    else if (all.length > files.length) PM.toast(`사진은 ${PH_MAX}장까지입니다. 앞의 ${files.length}장만 넣었습니다.`);
  });

  /* 누르면 고르기(빈 칸은 사진 추가) */
  let phSkipClick = false;   // 끌고 놓은 뒤에 오는 click 은 넘김
  photoBox.addEventListener('click', (e) => {
    const el = e.target.closest('[data-ph]');
    if (el) {
      if (phSkipClick) { phSkipClick = false; return; }
      const i = Number(el.dataset.ph);
      if (i < photos.length) { phSel = i; renderPhotos(); } else if (i === photos.length && !phBusy) F.photo.click();
      return;
    }
    const b = e.target.closest('[data-ph-do]');
    if (!b || !photos.length) return;
    const to = { prev: phSel - 1, next: phSel + 1, first: 0 }[b.dataset.phDo];
    if (b.dataset.phDo === 'del') {
      const [x] = photos.splice(phSel, 1);
      if (x.url) URL.revokeObjectURL(x.url);
    } else if (to >= 0 && to < photos.length) { movePhoto(phSel, to); phSel = to; }
    renderPhotos();
  });

  /* 끌어서 순서 바꾸기 — 칸은 그대로 두고 안의 사진만 바꿔 그림 (끄는 동안 칸이 사라지면 손가락 움직임이 끊김) */
  const phGhostAt = (x, y) => { phDrag.ghost.style.transform = `translate(${x - phDrag.w / 2}px, ${y - phDrag.w * 2 / 3}px)`; };
  const phLift = () => {
    const d = phDrag;
    d.on = true;
    d.w = phSlots[1].offsetWidth * 1.08;
    d.ghost = document.createElement('span');
    d.ghost.className = 'ph-ghost';
    d.ghost.style.width = `${d.w}px`;
    d.ghost.innerHTML = `<img src="${esc(photos[d.at].url || phBare(photos[d.at].raw))}" alt="">`;
    document.body.appendChild(d.ghost);
    phGhostAt(d.x, d.y);
    phSel = d.at;
    renderPhotos();
  };
  const phDrop = (cancel) => {
    const d = phDrag;
    if (!d) return;
    clearTimeout(d.timer);
    phDrag = null;
    if (!d.on) return;
    d.ghost.remove();
    if (cancel) { photos = d.from; phSel = d.start; }
    phSkipClick = true;
    setTimeout(() => { phSkipClick = false; }, 0);
    renderPhotos();
  };
  photoBox.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-ph]');
    const i = el ? Number(el.dataset.ph) : -1;
    if (phDrag || i < 0 || i >= photos.length || photos.length < 2 || !e.isPrimary || (e.pointerType === 'mouse' && e.button)) return;
    phDrag = { id: e.pointerId, at: i, start: i, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, touch: e.pointerType !== 'mouse', from: [...photos] };
    if (phDrag.touch) phDrag.timer = setTimeout(phLift, 220);
  });
  window.addEventListener('pointermove', (e) => {
    const d = phDrag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.touch && !e.buttons) { phDrop(); return; }   // 창 밖에서 놓은 경우
    d.x = e.clientX; d.y = e.clientY;
    if (!d.on) {
      const far = Math.hypot(d.x - d.x0, d.y - d.y0);
      if (d.touch) { if (far > 10) phDrop(); return; }   // 누르기 전에 밀면 스크롤
      if (far < 5) return;
      phLift();
    }
    phGhostAt(d.x, d.y);
    const hit = document.elementFromPoint(d.x, d.y);
    const el = hit && hit.closest('[data-ph]');
    const to = el ? Math.min(Number(el.dataset.ph), photos.length - 1) : d.at;
    if (to !== d.at) { movePhoto(d.at, to); d.at = to; phSel = to; renderPhotos(); }
  });
  window.addEventListener('pointerup', (e) => { if (phDrag && e.pointerId === phDrag.id) phDrop(); });
  window.addEventListener('pointercancel', (e) => { if (phDrag && e.pointerId === phDrag.id) phDrop(true); });
  photoBox.addEventListener('touchmove', (e) => { if (phDrag && phDrag.on && e.cancelable) e.preventDefault(); }, { passive: false });   // 끄는 동안 화면이 같이 밀리지 않게
  photoBox.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-ph]')) e.preventDefault(); });   // 길게 눌러도 이미지 메뉴가 뜨지 않게
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && phDrag && phDrag.on) { e.stopImmediatePropagation(); phDrop(true); } }, true);

  /* 저장: 새 사진을 올리고 image · images 로 — 올린 파일 이름은 uploaded 에 (상품 저장이 실패하면 지움) */
  const savePhotos = async (id, uploaded, step) => {
    if (!photosChanged()) return {};
    const fresh = photos.filter((x) => x.blob).length;
    const raws = [];
    for (let i = 0; i < photos.length; i += 1) {
      const x = photos[i];
      if (!x.blob) { raws.push(x.raw); continue; }
      step(uploaded.length + 1, fresh);
      const path = `${id}/${Date.now().toString(36)}${i}.jpg`;
      const up = await db.storage.from(IMG_BUCKET).upload(path, x.blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
      if (up.error) throw up.error;
      uploaded.push(path);
      raws.push(db.storage.from(IMG_BUCKET).getPublicUrl(path).data.publicUrl);
    }
    const pos = (raw) => ((raw.match(PH_MARKS) || [''])[0].match(/#[xy]\d{1,3}/g) || []).join('');
    const out = { images: raws.map((raw, i) => `${phBare(raw)}#tall${i ? '#grad' : ''}${pos(raw)}`) };
    if (raws[0] !== phBefore[0]) out.image = phBare(raws[0]);   // 대표가 그대로면 목록 썸네일(따로 맞춘 파일일 수 있음)도 그대로
    return out;
  };

  /* 이름 구성 → 저장할 칸: taxon 그대로 + 예전 칸(sci 유통명 [앞, 나머지] · sci_name 학명)도 함께 (검색 · 묶음 · 예전 화면용) */
  const taxonColumns = (t) => {
    if (!t || !t.genus) return { taxon: null, sci: null, sci_name: null };
    const S = window.PM_SHOP;
    const head = t.qualifier ? t.genus : [t.genus, t.epithet].filter(Boolean).join(' ');
    const tr = S.withRegion(t, regionOf());   // 예전 칸(sci)에도 자동 산지 표기를 넣어 둠 (검색 · 앱)
    const trade = S.taxonText(tr);
    const full = S.taxonText(tr, true);
    return {
      taxon: t,
      sci: [head, trade.slice(head.length).trim()],
      sci_name: t.author ? [head, full.slice(head.length).trim()] : null,
    };
  };
  const showFormErr = (text) => { formErr.textContent = text; formErr.hidden = !text; };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showFormErr('');
    const id = F.id.value.trim();
    if (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(id)) { showFormErr('ID 는 영문 소문자 · 숫자 · - 로 2자 이상 써 주세요. (예: ficus-punctata)'); F.id.focus(); return; }
    if (!editing && products.some((p) => p.id === id)) { showFormErr('이미 있는 ID 입니다. 다른 ID 를 써 주세요.'); F.id.focus(); return; }
    if (!F.name_ko.value.trim()) { showFormErr('이름(한국어)을 써 주세요.'); F.name_ko.focus(); return; }
    const code = F.code.value.trim().replace(/\s+/g, ' ');
    if (code && !/^[A-Za-z0-9][A-Za-z0-9 ._#+/_-]{0,39}$/.test(code)) { showFormErr('계통 코드는 영문 · 숫자 · - _ . # / 로 40자까지 써 주세요. (예: LA0515-05, LA0022-05z)'); F.code.focus(); return; }
    if (phBusy) { showFormErr('사진을 넣는 중입니다. 잠시 뒤에 다시 저장해 주세요.'); return; }
    if (!photos.length && (!editing || photosChanged())) { showFormErr('사진을 한 장 이상 넣어 주세요. (맨 위 사진 칸)'); photoBox.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    const plant = isPlantKind();
    const hy = plant && isHybrid() ? hybridFromForm() : null;   // 교배종 (web47)
    const hyBad = hy ? hybridProblem(hy) : null;
    if (hyBad) { showFormErr(hyBad[0]); F[hyBad[1]].focus(); return; }
    const tx = plant && !hy ? taxonFromForm() : null;
    if (tx && !tx.genus) { showFormErr('속명을 써 주세요. (예: Ficus)'); F.tx_genus.focus(); return; }
    if (tx && !/^[A-Z][a-z-]+$/.test(tx.genus.replace(/^×\s*/, ''))) { showFormErr('속명은 영문으로, 첫 글자만 대문자로 써 주세요. (예: Ficus)'); F.tx_genus.focus(); return; }
    const txBad = tx ? taxonProblem(tx) : null;
    if (txBad) { showFormErr(txBad[0]); F[txBad[1]].focus(); return; }
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    if (AUTO_TRANSLATE) btn.textContent = '번역하는 중…';
    let trWarn = '';
    let trPending = false;
    try { trPending = (await autoTranslate(plant)) === 'pending'; } catch (err) { trWarn = errText(err); }
    btn.textContent = '저장하는 중…';
    const [kind, place] = F.where.value.split(':');
    const qf = window.PM_SHOP.quoteFix;   // 따옴표는 유통명에만 · '(from 산지)' 는 따옴표 밖 (사장님 지시 2026-12-28)
    const nm = { ko: qf(F.name_ko.value.trim()) };
    if (F.name_en.value.trim()) nm.en = qf(F.name_en.value.trim());
    if (F.name_ja.value.trim()) nm.ja = qf(F.name_ja.value.trim());
    if (tx) Object.keys(nm).forEach((l) => { nm[l] = window.PM_SHOP.regionName(nm[l], taxonFromForm(), regionOf()); });   // '… sp.' → '… sp. (from Malaysia)' (원산지 영어 · 사장님 지시 2026-12-12)
    const desc = {};
    ['ko', 'en', 'ja'].forEach((l) => { if (F[`desc_${l}`].value.trim()) desc[l] = F[`desc_${l}`].value.trim(); });
    /* 원산지 · 자생지 { ko, en, ja } (비운 언어는 빼고 · 모두 비면 null) */
    /* 개체 정보 (증식지 · 증식 방식 · 판매 형태 · 발근 · 크기) → specimen (빈 칸은 빼고 · 모두 비면 null) */
    const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n > 0 && n < 1000 ? Math.round(n * 10) / 10 : null; };
    const specimen = {};
    const spPlace = {};
    ['ko', 'en', 'ja'].forEach((l) => { const v = F[`sp_place_${l}`].value.trim(); if (v) spPlace[l] = v.slice(0, 120); });
    if (Object.keys(spPlace).length) specimen.place = spPlace;
    ['method', 'form', 'rooted'].forEach((k) => { if (F[`sp_${k}`].value) specimen[k] = F[`sp_${k}`].value; });
    const size = {};
    if (num(F.sp_min.value) != null) size.min = num(F.sp_min.value);
    if (num(F.sp_max.value) != null) size.max = num(F.sp_max.value);
    if (size.min != null && size.max != null && size.min > size.max) [size.min, size.max] = [size.max, size.min];
    if (Object.keys(size).length) specimen.size = size;
    /* 자생지 기후 → climate { elevation, day, night, humidity } — 칸마다 [값] 또는 [최소, 최대] · 모두 비면 null (web17) */
    const climate = {};
    let climateBad = '';
    CLIMATE.forEach(([k, a, b, lo, hi, label]) => {
      const vals = [F[a].value, F[b].value].map(climateNum).filter((v) => v !== null);
      if (vals.some((v) => Number.isNaN(v) || v < lo || v > hi)) { climateBad = climateBad || `${label}는 ${lo}~${hi} 사이 숫자로 써 주세요.`; return; }
      if (!vals.length) return;
      const mn = Math.min(...vals);
      const mx = Math.max(...vals);
      climate[k] = mn === mx ? [mn] : [mn, mx];
    });
    if (plant && climateBad) { showFormErr(climateBad); btn.disabled = false; btn.textContent = '저장'; return; }
    /* 프리오더: 마감일만 있고 발송 예정일이 없으면 저장하지 않음 */
    if (F.pre_until.value && !F.pre_ship.value) { showFormErr('프리오더 주문 마감일을 쓰려면 발송 예정일도 넣어 주세요.'); F.pre_ship.focus(); btn.disabled = false; btn.textContent = '저장'; return; }
    const byLang = (k) => { const o = {}; ['ko', 'en', 'ja'].forEach((l) => { const v = F[`${k}_${l}`].value.trim(); if (v) o[l] = v.slice(0, 200); }); return Object.keys(o).length ? o : null; };
    const row = {
      id,
      category: kind === 'category' ? place : null,
      collab: kind === 'collab' ? place : null,
      line: kind === 'line' ? place : null,
      matter: kind === 'matter' ? place : null,
      name: nm,
      ...(hy ? hybridColumns(hy) : taxonColumns(tx)),   // taxon · sci(유통명) · sci_name(학명) — 제품이면 모두 비움
      hybrid: hy,   // 교배종 { seed: 모본, pollen: 부본 } — 아니면 비움 (web47)
      sub: plant ? null : (F.sub.value.trim() || null),
      code: plant ? (code || null) : null,
      price: numOrNull(F.price.value),
      stock: numOrNull(F.stock.value),
      status: F.status.value,
      exact: F.exact.checked,
      plain: F.plain.checked,
      tax_free: F.tax_free.checked,   // 면세 상품 (식물 = 미가공 농산물 · supabase/web38)
      preorder_ship: F.pre_ship.value || null,      // 있으면 프리오더 상품 (supabase/web35)
      preorder_until: F.pre_ship.value ? (F.pre_until.value || null) : null,
      description: Object.keys(desc).length ? desc : null,
      origin: byLang('origin'),
      habitat: byLang('habitat'),
      climate: plant && Object.keys(climate).length ? climate : null,
      specimen: Object.keys(specimen).length ? specimen : null,
      spec: plant ? null : specFromForm(),   // 제품 정보 표 · 구매 전 참고 사항 (web37 · 제품만)
    };
    const uploaded = [];
    let saved = false;
    try {
      Object.assign(row, await savePhotos(id, uploaded, (i, n) => { btn.textContent = `사진 올리는 중 ${i} / ${n}`; }));
      btn.textContent = '저장하는 중…';
      let res;
      if (editing) res = await db.from('shop_products').update(row).eq('id', editing.id);
      else res = await db.from('shop_products').insert({ ...row, sort: (products.reduce((m, p) => Math.max(m, p.sort || 0), 0)) + 10 });
      if (res.error) throw res.error;
      saved = true;
      const done = editing ? '저장했습니다' : kind === 'plant' ? '새 식물을 등록했습니다' : '새 제품을 등록했습니다';
      PM.toast(trWarn ? `저장했습니다 · 자동 번역은 못 했습니다 (${trWarn}) — 영어 · 일본어는 한국어로 보입니다`
        : trPending ? `${done} · 영어 · 일본어 번역이 아직 없는 칸이 있습니다 (번역을 올리기 전까지는 한국어로 보입니다)` : done);
      setEditor(false);
      await loadProducts();
    } catch (err) {
      if (!saved && uploaded.length) await db.storage.from(IMG_BUCKET).remove(uploaded).catch(() => {});   // 상품 저장이 안 됐으면 올린 사진도 되돌림
      showFormErr(`저장하지 못했습니다: ${errText(err)}`);
    } finally {
      btn.disabled = false;
      btn.textContent = '저장';
    }
  });

  /* 삭제: 한 번 더 눌러야 지워짐 (숨김으로 두는 것을 권장) */
  delBtn.addEventListener('click', async () => {
    if (!editing) return;
    if (!delBtn.dataset.armed) {
      delBtn.dataset.armed = '1';
      delBtn.textContent = '한 번 더 누르면 삭제됩니다';
      setTimeout(() => { delBtn.dataset.armed = ''; delBtn.textContent = KIND[kind].del; }, 4000);
      return;
    }
    const { error } = await db.from('shop_products').delete().eq('id', editing.id);
    if (error) { showFormErr(`삭제하지 못했습니다: ${errText(error)}`); return; }
    PM.toast('삭제했습니다');
    setEditor(false);
    loadProducts();
  });

  /* ---------- 하위 카테고리 (사장님 지시 2026-12-10 · 표 site_categories · supabase/web32) ----------
     PLANT · PRODUCT · COLLAB · MATTER 탭 맨 위 '하위 카테고리' — 추가 · 이름 · 메뉴 사진(세로 3:4) · 순서 ↑↓ · 삭제
     사이트 상단 메뉴(내려오는 메뉴 · 모바일 ☰)와 그 페이지의 분류 탭에 이 순서로 나옴 (layout.js PM_SET_CATEGORIES · products.js)
     주소 이름(id)은 만들 때만 정함 (상품이 이 값으로 연결) · 상품이 들어 있는 카테고리는 지울 수 없음 (상품의 구분을 먼저 바꿈)
     MATTER 는 '행사 이름 시작 글자'(match) — 행사 이름이 이 글자로 시작하면 그 묶음 (예: THE BOTANICAL VOL.03) */
  const CAT_KIND = {
    plant: { field: 'category', label: 'PLANT', base: '/plant/' },
    product: { field: 'line', label: 'PRODUCT', base: '/products/' },
    collab: { field: 'collab', label: 'COLLAB', base: '/collaboration/' },
    matter: { field: 'matter', label: 'MATTER', base: '/matter/' },
  };
  const catsEl = $('[data-adm-cats]');
  let catRows = [];     // DB 그대로 (못 읽으면 null)
  let catErr = null;
  let catEdit = null;   // { kind, id } 고치는 중 · { kind, id: '' } 새로 만드는 중
  let catImg = null;    // 새로 고른 메뉴 사진 { blob, url } · 'none' = 사진 빼기
  const catList = (k) => (catRows || []).filter((c) => c.kind === k).sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id));
  const countIn = (k, id) => products.filter((p) => p[CAT_KIND[k].field] === id).length;
  const PUBLIC_IMG = `/storage/v1/object/public/${IMG_BUCKET}/`;
  const ownMenuPath = (url) => { const i = String(url || '').indexOf(PUBLIC_IMG); const path = i < 0 ? '' : decodeURIComponent(String(url).slice(i + PUBLIC_IMG.length).split('?')[0]); return path.startsWith('menu/') ? path : ''; };
  const loadCats = async () => {
    const { data, error } = await db.from('site_categories').select('*').order('sort', { ascending: true });
    catErr = error || null;
    catRows = error ? null : data || [];
    if (catRows && catRows.length && window.PM_SET_CATEGORIES) window.PM_SET_CATEGORIES(catRows);   // 이 페이지의 메뉴 · 상품 구분 칸도 새 목록으로
    renderCats();
    if (productsLoaded) renderProducts();
  };
  const catImgHtml = (src) => (src ? `<img src="${esc(src)}" alt="" loading="lazy">` : '<span>사진 없음</span>');
  const catFormHtml = (c) => {
    const K = CAT_KIND[tab];
    const shown = catImg === 'none' ? '' : catImg ? catImg.url : (c && c.img) || '';
    return `<li class="adm-cat is-edit"><form class="adm-cat__form" data-cat-form novalidate>
      <div class="adm-cat__pic">
        <span class="adm-cat__img">${catImgHtml(shown)}</span>
        <span class="adm-cat__picbtns"><label class="btn-line">메뉴 사진 고르기<input type="file" name="img" accept="image/jpeg,image/png,image/webp" hidden></label>${shown ? '<button class="btn-line" type="button" data-cat-noimg>사진 빼기</button>' : ''}</span>
        <span class="field__hint">상단 메뉴에 나오는 세로 3:4 사진 (가운데를 잘라 750×1000 으로 올림) · 없으면 빈 칸</span>
      </div>
      <div class="field"><label for="cat-name">이름 (메뉴 · 탭에 보이는 글자)</label><input id="cat-name" name="name" maxlength="60" autocomplete="off" value="${esc((c && c.name) || '')}" placeholder="${tab === 'plant' ? '예: Aroid' : '예: NEW SERIES'}"></div>
      ${c ? '' : `<div class="field"><label for="cat-id">주소 이름 (영문 소문자 · 숫자 · - · 만든 뒤에는 바꿀 수 없음 · 예: ${esc(K.base)}?c=aroid)</label><input id="cat-id" name="id" maxlength="60" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="이름을 쓰면 자동으로 채워짐"></div>`}
      ${tab === 'matter' ? `<div class="field"><label for="cat-match">행사 이름 시작 글자 (행사 이름이 이 글자로 시작하면 이 묶음 · 비우면 이름)</label><input id="cat-match" name="match" maxlength="60" autocomplete="off" value="${esc((c && c.match) || '')}"></div>` : ''}
      <p class="auth__err" data-cat-err hidden></p>
      <div class="adm-cat__formbtns"><button class="btn-buy" type="submit">${c ? '저장' : '추가'}</button><button class="btn-line" type="button" data-cat-cancel>취소</button></div>
    </form></li>`;
  };
  const catRowHtml = (c, i, n) => {
    if (catEdit && catEdit.kind === c.kind && catEdit.id === c.id) return catFormHtml(c);
    const K = CAT_KIND[c.kind];
    const cnt = countIn(c.kind, c.id);
    return `<li class="adm-cat" data-id="${esc(c.id)}">
      <span class="adm-cat__img">${catImgHtml(c.img)}</span>
      <span class="adm-cat__text"><b>${esc(c.name)}</b><small><a href="${esc(K.base)}?c=${encodeURIComponent(c.id)}" target="_blank" rel="noopener">${esc(K.base)}?c=${esc(c.id)}</a>${c.kind === 'matter' ? ` · 행사 이름이 '${esc(c.match || c.name)}'(으)로 시작하면 이 묶음` : ` · ${NOUN[c.kind]} ${cnt}개`}</small></span>
      <span class="adm-cat__btns">
        <button class="adm-icon" type="button" data-cat-move="-1" aria-label="위로"${i === 0 ? ' disabled' : ''}>↑</button>
        <button class="adm-icon" type="button" data-cat-move="1" aria-label="아래로"${i === n - 1 ? ' disabled' : ''}>↓</button>
        <button class="btn-line" type="button" data-cat-edit>편집</button>
        <button class="btn-line adm-cat__del" type="button" data-cat-del data-label="삭제">삭제</button>
      </span>
    </li>`;
  };
  const renderCats = () => {
    const K = CAT_KIND[tab];
    if (!K || !catsEl) return;
    const wasOpen = catsEl.open;
    if (!catRows) {
      catsEl.innerHTML = `<summary>하위 카테고리</summary><p class="adm__err">불러오지 못했습니다. ${esc(errText(catErr))} — supabase/web32_categories.sql 을 실행했는지 확인해 주세요.</p>`;
      catsEl.open = wasOpen;
      return;
    }
    const list = catList(tab);
    const adding = catEdit && catEdit.kind === tab && !catEdit.id;
    catsEl.innerHTML = `<summary>하위 카테고리 <span class="adm-cats__sum">${list.length ? esc(list.map((c) => c.name).join(' · ')) : '없음'}</span></summary>
      <p class="field__hint adm-cats__hint">상단 메뉴 ${K.label} 아래와 ${K.label} 페이지의 분류 탭에 이 순서로 나옵니다. 상품이 들어 있는 카테고리는 상품의 구분을 다른 곳으로 바꾼 뒤에 지울 수 있습니다.</p>
      ${list.length || adding ? `<ul class="adm-cats__list">${list.map((c, i) => catRowHtml(c, i, list.length)).join('')}${adding ? catFormHtml(null) : ''}</ul>` : '<p class="adm__empty">아직 하위 카테고리가 없습니다.</p>'}
      ${adding ? '' : '<button class="btn-line adm-cats__add" type="button" data-cat-new>+ 하위 카테고리 추가</button>'}`;
    catsEl.open = wasOpen || Boolean(catEdit && catEdit.kind === tab);
  };
  const catFormErr = (text) => { const el = catsEl.querySelector('[data-cat-err]'); if (el) { el.textContent = text; el.hidden = !text; } };
  const editCat = (next) => {
    if (catImg && catImg.url) URL.revokeObjectURL(catImg.url);
    catImg = null;
    catEdit = next;
    renderCats();
    const f = catsEl.querySelector('[data-cat-form]');
    if (f) f.elements.name.focus();
  };
  catsEl.addEventListener('click', async (e) => {
    if (e.target.closest('[data-cat-new]')) { editCat({ kind: tab, id: '' }); return; }
    if (e.target.closest('[data-cat-cancel]')) { editCat(null); return; }
    if (e.target.closest('[data-cat-noimg]')) { if (catImg && catImg.url) URL.revokeObjectURL(catImg.url); catImg = 'none'; const f = catsEl.querySelector('[data-cat-form]'); const keep = f ? { name: f.elements.name.value, id: f.elements.id ? f.elements.id.value : '', match: f.elements.match ? f.elements.match.value : '' } : null; renderCats(); restoreCatForm(keep); return; }
    const li = e.target.closest('.adm-cat[data-id]');
    if (!li) return;
    const list = catList(tab);
    const c = list.find((x) => x.id === li.dataset.id);
    if (!c) return;
    if (e.target.closest('[data-cat-edit]')) { editCat({ kind: c.kind, id: c.id }); return; }
    const mv = e.target.closest('[data-cat-move]');
    if (mv) {
      const i = list.indexOf(c);
      const j = i + Number(mv.dataset.catMove);
      if (j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      const changes = list.map((x, k) => ({ x, sort: (k + 1) * 10 })).filter(({ x, sort }) => x.sort !== sort);
      changes.forEach(({ x, sort }) => { x.sort = sort; });
      renderCats();
      const results = await Promise.all(changes.map(({ x, sort }) => db.from('site_categories').update({ sort, updated_at: new Date().toISOString() }).eq('kind', x.kind).eq('id', x.id)));
      const bad = results.find((r) => r.error);
      if (bad) PM.toast(`순서를 저장하지 못했습니다: ${errText(bad.error)}`);
      loadCats();
      return;
    }
    const del = e.target.closest('[data-cat-del]');
    if (del) {
      const n = countIn(c.kind, c.id);
      if (n) { PM.toast(`'${c.name}'에 ${NOUN[c.kind] || '상품'} ${n}개가 있어 지울 수 없습니다. 상품의 구분을 먼저 바꿔 주세요.`); return; }
      if (!del.dataset.armed) {
        del.dataset.armed = '1';
        del.textContent = '한 번 더 누르면 삭제';
        setTimeout(() => { del.dataset.armed = ''; del.textContent = del.dataset.label; }, 4000);
        return;
      }
      del.disabled = true;
      const { error } = await db.from('site_categories').delete().eq('kind', c.kind).eq('id', c.id);
      if (error) { del.disabled = false; PM.toast(`지우지 못했습니다: ${errText(error)}`); return; }
      const path = ownMenuPath(c.img);
      if (path) await db.storage.from(IMG_BUCKET).remove([path]).catch(() => {});
      PM.toast(`'${c.name}' 카테고리를 지웠습니다.`);
      loadCats();
    }
  });
  const restoreCatForm = (keep) => {
    const f = catsEl.querySelector('[data-cat-form]');
    if (!f || !keep) return;
    f.elements.name.value = keep.name;
    if (f.elements.id) f.elements.id.value = keep.id;
    if (f.elements.match) f.elements.match.value = keep.match;
  };
  catsEl.addEventListener('input', (e) => {
    const f = e.target.closest('[data-cat-form]');
    if (!f) return;
    if (e.target.name === 'name' && f.elements.id && !f.elements.id.dataset.touched) f.elements.id.value = slug(e.target.value);
    if (e.target.name === 'id') { f.elements.id.dataset.touched = '1'; }
  });
  catsEl.addEventListener('change', async (e) => {
    if (e.target.name !== 'img' || !e.target.files || !e.target.files[0]) return;
    const f = e.target.closest('[data-cat-form]');
    const keep = { name: f.elements.name.value, id: f.elements.id ? f.elements.id.value : '', match: f.elements.match ? f.elements.match.value : '' };
    try {
      const blob = tab === 'matter' ? await toCover(e.target.files[0], 720, 1018) : await toCover(e.target.files[0]);
      if (catImg && catImg.url) URL.revokeObjectURL(catImg.url);
      catImg = { blob, url: URL.createObjectURL(blob) };
      renderCats();
      restoreCatForm(keep);
    } catch (err) { catFormErr('사진을 읽지 못했습니다. JPG · PNG 파일로 다시 골라 주세요.'); }
  });
  catsEl.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-cat-form]');
    if (!f) return;
    e.preventDefault();
    const kind = tab;
    const old = catEdit && catEdit.id ? catList(kind).find((x) => x.id === catEdit.id) : null;
    const name = f.elements.name.value.replace(/\s+/g, ' ').trim();
    const id = old ? old.id : (f.elements.id.value || '').trim();
    const match = f.elements.match ? f.elements.match.value.replace(/\s+/g, ' ').trim() : '';
    if (!name) { catFormErr('이름을 써 주세요.'); f.elements.name.focus(); return; }
    if (!old) {
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) { catFormErr('주소 이름은 영문 소문자 · 숫자와 - 로 써 주세요 (예: aroid, new-series).'); f.elements.id.focus(); return; }
      if (catList(kind).some((x) => x.id === id)) { catFormErr('같은 주소 이름이 이미 있습니다.'); f.elements.id.focus(); return; }
    }
    if (catList(kind).some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) { catFormErr('같은 이름의 카테고리가 이미 있습니다.'); f.elements.name.focus(); return; }
    const btn = f.querySelector('[type="submit"]');
    btn.disabled = true;
    catFormErr('');
    let uploaded = '';
    try {
      let img = old ? old.img : '';
      if (catImg === 'none') img = '';
      else if (catImg && catImg.blob) {
        uploaded = `menu/${kind}-${id}-${Date.now().toString(36)}.jpg`;
        const up = await db.storage.from(IMG_BUCKET).upload(uploaded, catImg.blob, { contentType: 'image/jpeg', upsert: false });
        if (up.error) throw up.error;
        img = db.storage.from(IMG_BUCKET).getPublicUrl(uploaded).data.publicUrl;
      }
      const now = new Date().toISOString();
      const row = { name, img, match: kind === 'matter' ? match : '', updated_at: now };
      const { error } = old
        ? await db.from('site_categories').update(row).eq('kind', kind).eq('id', id)
        : await db.from('site_categories').insert({ kind, id, ...row, sort: Math.max(0, ...catList(kind).map((x) => x.sort)) + 10 });
      if (error) throw error;
      const dropped = old && old.img !== img ? ownMenuPath(old.img) : '';
      if (dropped) await db.storage.from(IMG_BUCKET).remove([dropped]).catch(() => {});
      PM.toast(old ? '카테고리를 저장했습니다.' : `'${name}' 카테고리를 추가했습니다. 상단 메뉴에도 나옵니다.`);
      editCat(null);
      loadCats();
    } catch (err) {
      if (uploaded) await db.storage.from(IMG_BUCKET).remove([uploaded]).catch(() => {});
      btn.disabled = false;
      catFormErr(`저장하지 못했습니다. ${errText(err)}`);
    }
  });

  /* ---------- CONTACT: 도매 문의 · 협업 제안 (사이트 CONTACT 페이지의 두 양식) ---------- */
  let contactSub = 'b2b';
  const showContact = (sub) => {
    contactSub = sub === 'collab' ? 'collab' : 'b2b';
    document.querySelectorAll('[data-adm-sub]').forEach((b) => {
      const on = b.dataset.admSub === contactSub;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    document.querySelectorAll('[data-adm-subsec]').forEach((x) => { x.hidden = x.dataset.admSubsec !== contactSub; });
    if (contactSub === 'b2b') loadB2B(); else loadCollab();
  };
  /* 작은 탭도 옆으로 넘기며 바뀜 (layout.js PM_SLIDE · 사장님 지시 2026-12-10) */
  document.querySelectorAll('[data-adm-sub]').forEach((b) => b.addEventListener('click', () => {
    const next = b.dataset.admSub;
    if (next === contactSub) return;
    const sec = (k) => document.querySelector(`[data-adm-subsec="${k}"]`);
    const go = () => showContact(next);
    if (window.PM_SLIDE) window.PM_SLIDE([sec(contactSub)], () => [sec(next)], next === 'collab' ? 1 : -1, go); else go();
  }));

  /* ---------- 행사 (MATTER) — 앱과 같은 표 matter_events · 포스터는 공개 저장소 matter-media 의 events/<행사 id>/ ----------
     앱 규칙과 같게: 이름 80자 · 한 줄 소개 80자 · 장소 160자 · 소개 글 2000자 · 포스터 6장 · 링크는 http(s)
     지도 링크는 사이트 전용 옆 표 matter_event_extras (앱 표는 그대로 · supabase/web11_event_map.sql) */
  const EV_BUCKET = 'matter-media';
  const EV_MAX = 6;
  const EVX = () => window.PM_EVENTS;
  const evList = $('[data-adm-events]');
  const evCount = $('[data-adm-ev-count]');
  const evEditor = $('[data-adm-ev-editor]');
  const evForm = $('[data-adm-ev-form]');
  const EF = evForm.elements;
  const evErr = $('[data-adm-ev-err]');
  const evDel = $('[data-adm-ev-delete]');
  const evSave = $('[data-adm-ev-save]');
  const evPostersEl = $('[data-adm-ev-posters]');
  const EV_STATE = { now: '진행 중', soon: '예정', past: '종료' };
  let evRows = [];
  let evEditing = null;
  let evPosters = [];   // [{ path }] 이미 올린 것 · [{ blob, url }] 새로 고른 것
  const posterSrc = (p) => (p.path ? EVX().posterUrl(p.path) : p.url);

  const loadEvents = async () => {
    evList.innerHTML = '<p class="adm__empty">불러오는 중…</p>';
    const { data, error } = await db.from('matter_events').select('*, matter_event_extras(*)').order('starts_on', { ascending: false });   // 옆 표: 지도 링크 · 참여 업체 · 스폰서
    if (error) { evList.innerHTML = `<p class="adm__err">불러오지 못했습니다. ${esc(errText(error))}</p>`; return; }
    evRows = data || [];
    evCount.textContent = `${evRows.length}개의 행사`;
    evList.innerHTML = evRows.length ? `<ul class="adm-evs">${evRows.map((e) => {
      const first = (e.poster_paths || [])[0];
      return `<li class="adm-ev" data-id="${esc(e.id)}">
        <span class="adm-ev__img">${first ? `<img src="${esc(EVX().posterUrl(first))}" alt="" loading="lazy">` : ''}</span>
        <span class="adm-ev__text">
          <span class="adm-ev__meta">${esc(EV_STATE[EVX().stateOf(e)])} · ${esc(EVX().dateRange(e, 'ko'))}</span>
          <span class="adm-ev__title">${esc(e.title)}</span>
          ${e.venue ? `<span class="adm-ev__venue">${esc(e.venue)}</span>` : ''}
        </span>
        <span class="adm-ev__btns"><a class="btn-line" href="/event/?id=${encodeURIComponent(e.id)}" target="_blank" rel="noopener">보기</a><button class="btn-line" type="button" data-ev-edit>편집</button></span>
      </li>`;
    }).join('')}</ul>` : '<p class="adm__empty">아직 행사가 없습니다. [+ 새 행사]로 첫 행사를 올려 보세요.</p>';
  };

  const setEvEditor = (open) => {
    evEditor.classList.toggle('is-open', open);
    evEditor.setAttribute('aria-hidden', String(!open));
    if (PM.lockScroll) PM.lockScroll();
    if (open) setTimeout(() => EF.title.focus({ preventScroll: true }), 300);
  };
  evEditor.querySelectorAll('[data-adm-ev-close]').forEach((el) => el.addEventListener('click', () => setEvEditor(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && evEditor.classList.contains('is-open')) setEvEditor(false); });
  const showEvErr = (text) => { evErr.textContent = text; evErr.hidden = !text; };
  const renderPosters = () => {
    evPostersEl.innerHTML = evPosters.length ? evPosters.map((p, i) => `<span class="adm-evp__item" data-i="${i}">
        <img src="${esc(posterSrc(p))}" alt="">
        ${i === 0 ? '<em class="adm-evp__main">대표</em>' : ''}
        <span class="adm-evp__btns">${i ? '<button type="button" data-p-first aria-label="대표로">대표로</button>' : ''}<button type="button" data-p-del aria-label="빼기">빼기</button></span>
      </span>`).join('') : '<span class="adm-evp__none">포스터 없음</span>';
  };
  const openEv = (e) => {
    evEditing = e || null;
    evPosters = (e && e.poster_paths ? e.poster_paths : []).map((path) => ({ path }));
    $('[data-adm-ev-title]').textContent = e ? '행사 편집' : '새 행사';
    EF.title.value = (e && e.title) || '';
    EF.subtitle.value = (e && e.subtitle) || '';
    EF.starts_on.value = (e && e.starts_on) || '';
    EF.ends_on.value = (e && e.ends_on) || '';
    EF.venue.value = (e && e.venue) || '';
    EF.description.value = (e && e.description) || '';
    EF.link_url.value = (e && e.link_url) || '';
    EF.map_url.value = (e && EVX().extrasOf(e).map_url) || '';
    EF.vendors.value = e ? EVX().peopleText(EVX().extrasOf(e).vendors) : '';   // 한 줄에 한 곳 '이름 @인스타그램아이디'
    EF.sponsors.value = e ? EVX().peopleText(EVX().extrasOf(e).sponsors) : '';
    evDel.hidden = !e;
    evDel.dataset.armed = '';
    evDel.textContent = '행사 삭제';
    showEvErr('');
    renderPosters();
    setEvEditor(true);
  };
  $('[data-adm-ev-new]').addEventListener('click', () => openEv(null));
  evList.addEventListener('click', (e) => {
    if (!e.target.closest('[data-ev-edit]')) return;
    const li = e.target.closest('.adm-ev');
    openEv(evRows.find((x) => x.id === li.dataset.id));
  });

  /* 포스터: 자르지 않고 긴 쪽 2000px 로 줄인 JPEG (저장소가 JPEG 만 받음) */
  const toFit = (file, max = 2000) => new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('image'))), 'image/jpeg', 0.88);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
  EF.posters.addEventListener('change', async () => {
    const files = [...EF.posters.files];
    EF.posters.value = '';
    showEvErr('');
    for (const f of files) {
      if (evPosters.length >= EV_MAX) { showEvErr(`포스터는 ${EV_MAX}장까지 올릴 수 있습니다.`); break; }
      try { const blob = await toFit(f); evPosters.push({ blob, url: URL.createObjectURL(blob) }); }
      catch (err) { showEvErr('사진을 읽지 못했습니다. JPG · PNG 파일로 다시 골라 주세요.'); }
    }
    renderPosters();
  });
  evPostersEl.addEventListener('click', (e) => {
    const item = e.target.closest('.adm-evp__item');
    if (!item) return;
    const i = Number(item.dataset.i);
    if (e.target.closest('[data-p-del]')) evPosters.splice(i, 1);
    else if (e.target.closest('[data-p-first]')) evPosters.unshift(evPosters.splice(i, 1)[0]);
    else return;
    renderPosters();
  });

  evForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showEvErr('');
    const title = EF.title.value.trim();
    const start = EF.starts_on.value;
    const end = EF.ends_on.value;
    const link = EF.link_url.value.trim();
    if (!title) { showEvErr('행사 이름을 써 주세요.'); EF.title.focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) { showEvErr('시작일을 골라 주세요.'); EF.starts_on.focus(); return; }
    if (end && end < start) { showEvErr('종료일이 시작일보다 앞입니다.'); EF.ends_on.focus(); return; }
    if (link && !/^https?:\/\/\S+$/i.test(link)) { showEvErr('링크는 https:// 로 시작하는 주소로 써 주세요.'); EF.link_url.focus(); return; }
    const mapRaw = EF.map_url.value.trim();
    const map = EVX().cleanMap(mapRaw);
    if (mapRaw && !map) { showEvErr('지도 링크는 https:// 로 시작하는 주소로 써 주세요. (네이버 지도에서 장소를 열고 주소창 주소 복사)'); EF.map_url.focus(); return; }
    const mapBefore = (evEditing && EVX().extrasOf(evEditing).map_url) || '';
    /* 참여 업체 · 스폰서 (supabase/web20) — 이름을 누르면 인스타그램 */
    const vendors = EVX().parsePeople(EF.vendors.value);
    const sponsors = EVX().parsePeople(EF.sponsors.value);
    if (vendors.length > 80) { showEvErr('참여 업체는 80곳까지 쓸 수 있습니다.'); EF.vendors.focus(); return; }
    if (sponsors.length > 40) { showEvErr('스폰서는 40곳까지 쓸 수 있습니다.'); EF.sponsors.focus(); return; }
    const xBefore = (evEditing && EVX().extrasOf(evEditing)) || {};
    const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
    const extrasChanged = map !== mapBefore || !same(vendors, xBefore.vendors) || !same(sponsors, xBefore.sponsors);
    evSave.disabled = true;
    evSave.textContent = '저장하는 중…';
    const id = evEditing ? evEditing.id : crypto.randomUUID();
    const before = evEditing && evEditing.poster_paths ? [...evEditing.poster_paths] : [];   // 저장 전 포스터 (빠진 것은 저장소에서 지움)
    const uploaded = [];
    let saved = false;   // 행사 표 저장까지 끝났는지 (그 뒤 지도 링크만 실패하면 올린 포스터는 지우지 않음)
    try {
      const paths = [];
      for (let i = 0; i < evPosters.length; i += 1) {
        const p = evPosters[i];
        if (p.path) { paths.push(p.path); continue; }
        const path = `events/${id}/${Date.now().toString(36)}${i}.jpg`;
        const { error } = await db.storage.from(EV_BUCKET).upload(path, p.blob, { contentType: 'image/jpeg', upsert: true });
        if (error) throw error;
        uploaded.push(path);
        paths.push(path);
      }
      const row = {
        id, title: title.slice(0, 80), subtitle: EF.subtitle.value.trim().slice(0, 80), starts_on: start, ends_on: end || null,
        venue: EF.venue.value.trim().slice(0, 160), description: EF.description.value.trim().slice(0, 2000), link_url: link, poster_paths: paths,
      };
      const { error } = evEditing ? await db.from('matter_events').update(row).eq('id', id) : await db.from('matter_events').insert(row);
      if (error) throw error;
      saved = true;
      const dropped = before.filter((x) => !paths.includes(x));
      if (dropped.length) await db.storage.from(EV_BUCKET).remove(dropped);
      evEditing = { ...row, matter_event_extras: { map_url: mapBefore, vendors: xBefore.vendors || [], sponsors: xBefore.sponsors || [] } };   // 옆 표만 실패해도 다시 [저장]하면 수정으로
      evPosters = paths.map((path) => ({ path }));
      if (extrasChanged) {   // 지도 링크 · 참여 업체 · 스폰서 — 모두 비면 옆 표 줄을 지움
        const { error: xErr } = !map && !vendors.length && !sponsors.length
          ? await db.from('matter_event_extras').delete().eq('event_id', id)
          : await db.from('matter_event_extras').upsert({ event_id: id, map_url: map || null, vendors, sponsors, updated_at: new Date().toISOString() }, { onConflict: 'event_id' });
        if (xErr) throw xErr;
      }
      setEvEditor(false);
      PM.toast('행사를 저장했습니다.');
      loadEvents();
    } catch (err) {
      if (!saved && uploaded.length) await db.storage.from(EV_BUCKET).remove(uploaded).catch(() => {});
      if (saved) {
        $('[data-adm-ev-title]').textContent = '행사 편집';
        evDel.hidden = false;
        renderPosters();
        loadEvents();
      }
      showEvErr(saved ? `행사는 저장했지만 지도 링크를 저장하지 못했습니다. 다시 [저장]을 눌러 주세요. ${errText(err)}` : `저장하지 못했습니다. ${errText(err)}`);
    } finally {
      evSave.disabled = false;
      evSave.textContent = '저장';
    }
  });
  evDel.addEventListener('click', async () => {
    if (!evEditing) return;
    if (!evDel.dataset.armed) { evDel.dataset.armed = '1'; evDel.textContent = '한 번 더 누르면 삭제 (앱에서도 사라짐)'; setTimeout(() => { evDel.dataset.armed = ''; evDel.textContent = '행사 삭제'; }, 4000); return; }
    const { error } = await db.from('matter_events').delete().eq('id', evEditing.id);
    if (error) { showEvErr(`삭제하지 못했습니다. ${errText(error)}`); return; }
    if ((evEditing.poster_paths || []).length) await db.storage.from(EV_BUCKET).remove(evEditing.poster_paths);
    setEvEditor(false);
    PM.toast('행사를 삭제했습니다.');
    loadEvents();
  });

  /* ---------- 공지사항 (/notice/ · 표 site_notices · supabase/web31_notices.sql · 사장님 지시 2026-12-10) ----------
     제목 · 게시일 · 공개 · 본문 (영어 · 일본어는 선택 — 비우면 한국어로 보임) · 삭제는 두 번 눌러 */
  const ntList = $('[data-adm-notices]');
  const ntCount = $('[data-adm-nt-count]');
  const ntEditor = $('[data-adm-nt-editor]');
  const ntForm = $('[data-adm-nt-form]');
  const NF = ntForm.elements;
  const ntErr = $('[data-adm-nt-err]');
  const ntDel = $('[data-adm-nt-delete]');
  const ntSave = $('[data-adm-nt-save]');
  let ntRows = [];
  let ntEditing = null;
  const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const ntText = (v, max) => String(v || '').replace(/\r\n?/g, '\n').trim().slice(0, max);

  const loadNotices = async () => {
    ntList.innerHTML = '<p class="adm__empty">불러오는 중…</p>';
    const { data, error } = await db.from('site_notices').select('*').order('posted_on', { ascending: false }).order('created_at', { ascending: false });
    if (error) { ntList.innerHTML = `<p class="adm__err">불러오지 못했습니다. ${esc(errText(error))}</p>`; return; }
    ntRows = data || [];
    const hidden = ntRows.filter((n) => !n.visible).length;
    ntCount.textContent = `${ntRows.length}개의 공지${hidden ? ` (숨김 ${hidden})` : ''}`;
    ntList.innerHTML = ntRows.length ? `<ul class="adm-nts">${ntRows.map((n) => {
      const missing = [!n.title_en && 'English', !n.title_ja && '日本語'].filter(Boolean);
      return `<li class="adm-nt${n.visible ? '' : ' is-off'}" data-id="${esc(n.id)}">
        <span class="adm-nt__text">
          <span class="adm-nt__meta">${esc(String(n.posted_on).replace(/-/g, '.'))} · ${n.visible ? '공개' : '숨김'}${missing.length ? ` · ${esc(missing.join(' · '))} 없음 (한국어로 보임)` : ''}</span>
          <span class="adm-nt__title">${esc(n.title)}</span>
        </span>
        <span class="adm-ev__btns">${n.visible ? `<a class="btn-line" href="/notice/?id=${encodeURIComponent(n.id)}" target="_blank" rel="noopener">보기</a>` : ''}<button class="btn-line" type="button" data-nt-edit>편집</button></span>
      </li>`;
    }).join('')}</ul>` : '<p class="adm__empty">아직 공지가 없습니다. [+ 새 공지]로 첫 공지를 올려 보세요.</p>';
  };

  const setNtEditor = (open) => {
    ntEditor.classList.toggle('is-open', open);
    ntEditor.setAttribute('aria-hidden', String(!open));
    if (PM.lockScroll) PM.lockScroll();
    if (open) setTimeout(() => NF.title.focus({ preventScroll: true }), 300);
  };
  ntEditor.querySelectorAll('[data-adm-nt-close]').forEach((el) => el.addEventListener('click', () => setNtEditor(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ntEditor.classList.contains('is-open')) setNtEditor(false); });
  const showNtErr = (text) => { ntErr.textContent = text; ntErr.hidden = !text; };
  const openNt = (n) => {
    ntEditing = n || null;
    $('[data-adm-nt-title]').textContent = n ? '공지 편집' : '새 공지';
    NF.title.value = (n && n.title) || '';
    NF.posted_on.value = (n && n.posted_on) || kstToday();
    NF.visible.checked = n ? Boolean(n.visible) : true;
    NF.body.value = (n && n.body) || '';
    ['title_en', 'body_en', 'title_ja', 'body_ja'].forEach((k) => { NF[k].value = (n && n[k]) || ''; });
    ntForm.querySelector('.adm-more').open = Boolean(n && (n.title_en || n.title_ja));
    ntDel.hidden = !n;
    ntDel.dataset.armed = '';
    ntDel.textContent = '공지 삭제';
    showNtErr('');
    setNtEditor(true);
  };
  $('[data-adm-nt-new]').addEventListener('click', () => openNt(null));
  ntList.addEventListener('click', (e) => {
    if (!e.target.closest('[data-nt-edit]')) return;
    const li = e.target.closest('.adm-nt');
    openNt(ntRows.find((x) => x.id === li.dataset.id));
  });
  ntForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    showNtErr('');
    const title = NF.title.value.replace(/\s+/g, ' ').trim();
    const date = NF.posted_on.value;
    const body = ntText(NF.body.value, 10000);
    if (!title) { showNtErr('제목을 써 주세요.'); NF.title.focus(); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { showNtErr('게시일을 골라 주세요.'); NF.posted_on.focus(); return; }
    if (!body) { showNtErr('본문을 써 주세요.'); NF.body.focus(); return; }
    const row = {
      title: title.slice(0, 120), posted_on: date, visible: NF.visible.checked, body,
      title_en: NF.title_en.value.replace(/\s+/g, ' ').trim().slice(0, 160), body_en: ntText(NF.body_en.value, 12000),
      title_ja: NF.title_ja.value.replace(/\s+/g, ' ').trim().slice(0, 160), body_ja: ntText(NF.body_ja.value, 12000),
      updated_at: new Date().toISOString(),
    };
    ntSave.disabled = true;
    ntSave.textContent = '저장하는 중…';
    try {
      const { error } = ntEditing ? await db.from('site_notices').update(row).eq('id', ntEditing.id) : await db.from('site_notices').insert(row);
      if (error) throw error;
      setNtEditor(false);
      PM.toast(ntEditing ? '공지를 저장했습니다.' : '공지를 올렸습니다.');
      loadNotices();
    } catch (err) {
      showNtErr(`저장하지 못했습니다. ${errText(err)}`);
    } finally {
      ntSave.disabled = false;
      ntSave.textContent = '저장';
    }
  });
  ntDel.addEventListener('click', async () => {
    if (!ntEditing) return;
    if (!ntDel.dataset.armed) { ntDel.dataset.armed = '1'; ntDel.textContent = '한 번 더 누르면 삭제 (되돌릴 수 없음 · 잠시 내리려면 공개를 끄세요)'; setTimeout(() => { ntDel.dataset.armed = ''; ntDel.textContent = '공지 삭제'; }, 4000); return; }
    const { error } = await db.from('site_notices').delete().eq('id', ntEditing.id);
    if (error) { showNtErr(`삭제하지 못했습니다. ${errText(error)}`); return; }
    setNtEditor(false);
    PM.toast('공지를 삭제했습니다.');
    loadNotices();
  });

  /* ---------- B2B 도매 문의 ---------- */
  const b2bEl = $('[data-adm-b2b]');
  const loadB2B = async () => {
    b2bEl.innerHTML = '<p class="adm__empty">불러오는 중…</p>';
    const { data, error } = await db.from('wholesale_inquiries').select('*').order('created_at', { ascending: false });
    if (error) { b2bEl.innerHTML = `<p class="adm__err">불러오지 못했습니다. ${esc(errText(error))}</p>`; return; }
    b2bEl.innerHTML = data.length ? `<ul class="adm-cards">${data.map((q) => `<li class="adm-card" data-id="${esc(q.id)}" data-doc="${esc(q.doc_path || '')}">
        <p class="adm-card__top"><span>${esc(when(q.created_at))}</span>${q.email_error ? '<span class="adm-card__warn">메일 발송 실패</span>' : ''}</p>
        <p class="adm-card__title">${esc(q.company)} · ${esc(q.contact_name)}</p>
        <dl class="adm-card__dl">
          <div><dt>이메일</dt><dd><a href="mailto:${esc(q.email)}">${esc(q.email)}</a></dd></div>
          <div><dt>휴대폰</dt><dd><a href="tel:${esc(q.phone)}">${esc(phoneFmt(q.phone))}</a></dd></div>
          <div><dt>업종</dt><dd>${esc(B2B_TYPES[q.biz_type] || '—')}</dd></div>
          ${q.biz_no ? `<div><dt>사업자번호</dt><dd>${esc(q.biz_no.replace(/^(\d{3})(\d{2})(\d{5})$/, '$1-$2-$3'))}</dd></div>` : ''}
          ${q.items ? `<div><dt>관심 식물</dt><dd class="adm-card__msg">${esc(q.items)}</dd></div>` : ''}
          ${q.region ? `<div><dt>지역 · 시기</dt><dd>${esc(q.region)}</dd></div>` : ''}
          <div><dt>문의 내용</dt><dd class="adm-card__msg">${esc(q.message || '—')}</dd></div>
        </dl>
        <div class="adm-card__btns">
          ${q.doc_path ? '<button class="btn-line" type="button" data-doc-open>사업자등록증 보기</button>' : ''}
          <button class="btn-line adm-card__del" type="button" data-del>삭제</button>
        </div>
      </li>`).join('')}</ul>` : '<p class="adm__empty">아직 도매 문의가 없습니다.</p>';
  };
  b2bEl.addEventListener('click', async (e) => {
    const li = e.target.closest('.adm-card');
    if (!li) return;
    if (e.target.closest('[data-doc-open]')) {
      const win = window.open('', '_blank');   // 팝업 차단을 피하려고 누르는 즉시 창을 열고 주소는 뒤에
      const { data, error } = await db.storage.from('wholesale-docs').createSignedUrl(li.dataset.doc, 120);
      if (error || !data) { if (win) win.close(); PM.toast(`파일을 열 수 없습니다: ${errText(error)}`); return; }
      if (win) win.location = data.signedUrl; else location.href = data.signedUrl;
      return;
    }
    const del = e.target.closest('[data-del]');
    if (del) {
      if (!del.dataset.armed) { del.dataset.armed = '1'; del.textContent = '한 번 더 누르면 삭제'; setTimeout(() => { del.dataset.armed = ''; del.textContent = '삭제'; }, 4000); return; }
      if (li.dataset.doc) await db.storage.from('wholesale-docs').remove([li.dataset.doc]);
      const { error } = await db.from('wholesale_inquiries').delete().eq('id', li.dataset.id);
      if (error) { PM.toast(`삭제하지 못했습니다: ${errText(error)}`); return; }
      li.remove();
      if (!b2bEl.querySelector('.adm-card')) loadB2B();
    }
  });

  /* ---------- COLLAB 협업 제안 ---------- */
  const collabEl = $('[data-adm-collab]');
  const loadCollab = async () => {
    collabEl.innerHTML = '<p class="adm__empty">불러오는 중…</p>';
    const { data, error } = await db.from('collab_proposals').select('*').order('created_at', { ascending: false });
    if (error) { collabEl.innerHTML = `<p class="adm__err">불러오지 못했습니다. ${esc(errText(error))}</p>`; return; }
    collabEl.innerHTML = data.length ? `<ul class="adm-cards">${data.map((q) => `<li class="adm-card" data-id="${esc(q.id)}">
        <p class="adm-card__top"><span>${esc(when(q.created_at))}</span>${q.email_error ? '<span class="adm-card__warn">메일 발송 실패</span>' : ''}</p>
        <p class="adm-card__title">${esc(q.name)} · ${esc(q.collab_type)}</p>
        <dl class="adm-card__dl">
          <div><dt>이메일</dt><dd><a href="mailto:${esc(q.email)}">${esc(q.email)}</a></dd></div>
          <div><dt>관련 링크</dt><dd>${q.link && /^https?:\/\//.test(q.link) ? `<a href="${esc(q.link)}" target="_blank" rel="noopener">${esc(q.link)}</a>` : '—'}</dd></div>
          <div><dt>제안 내용</dt><dd class="adm-card__msg">${esc(q.message)}</dd></div>
        </dl>
        <div class="adm-card__btns"><button class="btn-line adm-card__del" type="button" data-del>삭제</button></div>
      </li>`).join('')}</ul>` : '<p class="adm__empty">아직 협업 제안이 없습니다.</p>';
  };
  collabEl.addEventListener('click', async (e) => {
    const li = e.target.closest('.adm-card');
    const del = e.target.closest('[data-del]');
    if (!li || !del) return;
    if (!del.dataset.armed) { del.dataset.armed = '1'; del.textContent = '한 번 더 누르면 삭제'; setTimeout(() => { del.dataset.armed = ''; del.textContent = '삭제'; }, 4000); return; }
    const { error } = await db.from('collab_proposals').delete().eq('id', li.dataset.id);
    if (error) { PM.toast(`삭제하지 못했습니다: ${errText(error)}`); return; }
    li.remove();
    if (!collabEl.querySelector('.adm-card')) loadCollab();
  });

  /* ---------- 시작: 로그인 · 관리자 확인 ---------- */
  const start = async () => {
    app.hidden = true;
    barEl.hidden = true;   // 탭은 관리자 확인 뒤에만
    if (!A.available()) { setState('<p>로그인 서버에 연결하지 못했습니다. 잠시 후 새로고침해 주세요.</p>'); return; }
    const u = await A.ready;
    if (!u) {
      setState(`<p>관리자 계정으로 로그인해 주세요.</p><a class="btn-buy" href="/account/?next=${encodeURIComponent('/admin/' + location.search)}">로그인</a>`);
      return;
    }
    setState('<p>관리자 확인 중…</p>');
    if (!(await A.isAdmin())) {
      setState(`<p>관리자 계정이 아닙니다. (${esc(u.email || '')})</p><a class="btn-line" href="/account/">마이페이지</a>`);
      return;
    }
    db = A.client();
    setState('');
    app.hidden = false;
    barEl.hidden = false;
    const want = new URLSearchParams(location.search).get('t');
    if (want === 'orders') { location.replace('/account/#sales'); return; }   // 주문은 마이페이지 › 관리자 › 주문 관리로 옮김
    await Promise.all([loadProducts(), loadCats()]);
    showTab(OLD_TABS[want] || want);
  };
  A.onChange(() => start());
  start();
})();
