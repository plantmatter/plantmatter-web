/* PLANT MATTER — 관리자 페이지 (/admin/)
   관리자 명단(public.app_admins, 앱과 같음)에 있는 계정으로 로그인하면 열립니다.
   - 제품: 가격 · 재고 · 판매 상태(판매 중 / 품절 / 숨김) 바로 고치기, 순서 바꾸기, 새 제품 등록 · 수정 · 삭제(사진 올리기 포함)
     식물(PLANT 분류)과 제품(PRODUCT · COLLAB)은 탭부터 따로: PLANTS 탭 '+ 새 식물' · PRODUCTS 탭 '+ 새 제품' (사장님 지시 2026-12)
   - B2B 도매 문의 · COLLAB 협업 제안: 목록 보기, 사업자등록증 열기, 지우기
   고친 내용은 Supabase 의 shop_products 표에 바로 저장되고 사이트에 바로 반영됩니다 (supabase/web08_admin_products.sql).
   읽기·쓰기 권한은 서버(RLS)가 관리자인지 다시 확인하므로, 이 화면을 흉내 내도 관리자가 아니면 아무것도 바뀌지 않습니다.
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요. */
(() => {
  const PM = window.PM;
  const A = window.PM_AUTH;
  if (!PM || !A) return;

  const IMG_BUCKET = 'product-images';
  const OUT_W = 750;
  const OUT_H = 1000;
  const STATUS = { available: '판매 중', soldout: '품절', hidden: '숨김' };
  const TABS = { plants: 'PLANTS', products: 'PRODUCTS', orders: 'ORDERS', events: 'EVENTS', notices: 'NOTICES', b2b: 'B2B', collab: 'COLLAB' };   // 회원 · 적립금 · 방문 통계는 마이페이지 › 관리자 › 이용자 관리 (admin-users.js)   // 식물 · 제품은 탭을 따로 (사장님 지시 2026-12)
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
    if (p.taxon && p.taxon.genus && window.PM_SHOP) return window.PM_SHOP.taxonHtml(p.taxon, true) + code;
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
  let tab = 'plants';
  const showTab = (next) => {
    tab = TABS[next] ? next : 'plants';
    document.querySelectorAll('[data-adm-tab]').forEach((a) => {
      const on = a.dataset.admTab === tab;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-adm-panel]').forEach((p) => { p.hidden = !p.dataset.admPanel.split(' ').includes(tab); });   // PLANTS · PRODUCTS 는 같은 칸을 나눠 씀
    titleEl.textContent = TABS[tab];
    document.title = `ADMIN · ${TABS[tab]} — PLANT MATTER`;
    if ((tab === 'plants' || tab === 'products') && productsLoaded) renderProducts();
    if (tab === 'orders') loadOrders();
    if (tab === 'events') loadEvents();
    if (tab === 'notices') loadNotices();
    if (tab === 'b2b') loadB2B();
    if (tab === 'collab') loadCollab();
  };
  /* 탭은 제목 바로 오른쪽 (PLANT · MATTER 목록과 같음) — 제목 길이가 바뀌면 탭이 따라 미끄러짐 (layout.js PM_TITLE_FOLLOW)
     탭을 바꿀 때 옆으로 넘기는 애니메이션도 MATTER 목록(events.js slideTo)과 같은 거리 · 시간 · 곡선 */
  const barEl = $('[data-adm-bar]');
  const headEl = titleEl.closest('.list__head');
  if (window.PM_TITLE_FOLLOW) window.PM_TITLE_FOLLOW(headEl, barEl);
  const ORDER = Object.keys(TABS);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const panelOf = (k) => [...document.querySelectorAll('[data-adm-panel]')].find((p) => p.dataset.admPanel.split(' ').includes(k));
  let running = [];
  const slideTab = (next) => {
    const from = tab;
    const to = TABS[next] ? next : 'plants';
    const dir = Math.sign(ORDER.indexOf(to) - ORDER.indexOf(from));
    running.forEach((a) => a.cancel());
    running = [];
    if (!dir || reduceMotion.matches || !headEl.animate) { showTab(to); return; }
    const dist = Math.round(Math.min(72, window.innerWidth * 0.08));
    const outs = [headEl, panelOf(from)].filter(Boolean).map((el) => el.animate(
      [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-dir * dist}px)`, opacity: 0 }],
      { duration: 220, easing: 'cubic-bezier(.55, 0, .75, .3)', fill: 'forwards' }));
    running = outs;
    Promise.all(outs.map((a) => a.finished)).then(() => {
      showTab(to);
      outs.forEach((a) => a.cancel());
      running = [headEl, panelOf(to)].filter(Boolean).map((el, i) => el.animate(
        [{ transform: `translateX(${dir * dist}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 560, delay: i ? 40 : 0, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
    }, () => {});
  };
  document.querySelectorAll('[data-adm-tab]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    if (a.dataset.admTab === tab) return;
    history.replaceState(null, '', a.dataset.admTab === 'plants' ? '/admin/' : `/admin/?t=${a.dataset.admTab}`);
    slideTab(a.dataset.admTab);
  }));

  /* ---------- 제품 목록 ---------- */
  const listEl = $('[data-adm-products]');
  const loadProducts = async () => {
    const { data, error } = await db.from('shop_products').select('*').order('sort', { ascending: true }).order('id', { ascending: true });
    if (error) { listEl.innerHTML = `<p class="adm__err">제품을 불러오지 못했습니다. ${esc(errText(error))}</p>`; return; }
    products = data || [];
    productsLoaded = true;
    renderProducts();
  };
  const rowHtml = (p, i, n) => `<li class="adm-row${p.status === 'hidden' ? ' is-hidden' : ''}" data-id="${esc(p.id)}">
      <span class="adm-row__img${p.plain ? ' is-plain' : ''}">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : ''}</span>
      <span class="adm-row__text">
        <a class="adm-row__name" href="/product/?id=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">${esc((p.name && p.name.ko) || p.id)}</a>
        <span class="adm-row__sub">${secondLine(p)}</span>
        <span class="adm-row__where">${esc(where(p))}${p.exact ? ' · 동일 개체 배송' : ''}</span>
      </span>
      <label class="adm-row__field"><span>가격 (원)</span><input name="price" inputmode="numeric" value="${p.price ?? ''}" placeholder="가격 문의"></label>
      <label class="adm-row__field"><span>재고</span><input name="stock" inputmode="numeric" value="${p.stock ?? ''}" placeholder="관리 안 함"></label>
      <label class="adm-row__field"><span>상태</span><span class="select"><select name="status">${Object.entries(STATUS).map(([v, l]) => `<option value="${v}"${p.status === v ? ' selected' : ''}>${l}</option>`).join('')}</select><svg class="select__chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg></span></label>
      <span class="adm-row__btns">
        <button class="adm-icon" type="button" data-move="-1" aria-label="위로"${i === 0 ? ' disabled' : ''}>↑</button>
        <button class="adm-icon" type="button" data-move="1" aria-label="아래로"${i === n - 1 ? ' disabled' : ''}>↓</button>
        <button class="btn-line adm-row__edit" type="button" data-edit>편집</button>
        <button class="btn-buy adm-row__save" type="button" data-save hidden>저장</button>
      </span>
    </li>`;
  /* PLANTS 탭 = 식물(PLANT 분류가 있는 것)만 · PRODUCTS 탭 = 제품(PRODUCT · COLLAB)만 — 순서 ↑↓ 도 그 탭 안에서만 */
  const isPlant = (p) => Boolean(p.category);
  const groupOf = (p) => products.filter((x) => isPlant(x) === isPlant(p));
  const renderProducts = () => {
    const plantTab = tab !== 'products';
    const list = products.filter((p) => isPlant(p) === plantTab);
    const selling = list.filter((p) => p.status === 'available' && p.stock !== 0).length;
    $('[data-adm-count]').textContent = `${plantTab ? '식물' : '제품'} ${list.length}개 · 판매 중 ${selling}`;
    document.querySelectorAll('[data-adm-new]').forEach((b) => { b.hidden = (b.dataset.admNew === 'plant') !== plantTab; });   // '+ 새 식물' / '+ 새 제품'
    listEl.innerHTML = list.length ? `<ul class="adm-list">${list.map((p, i) => rowHtml(p, i, list.length)).join('')}</ul>` : `<p class="adm__empty">${plantTab ? '등록된 식물이 없습니다.' : '등록된 제품이 없습니다.'}</p>`;
  };
  const numOrNull = (v) => { const d = String(v).replace(/[^\d]/g, ''); return d === '' ? null : Number(d); };

  /* 칸을 바꾸면 그 줄에 '저장' 버튼 */
  listEl.addEventListener('input', (e) => {
    const li = e.target.closest('.adm-row');
    if (!li) return;
    if (e.target.name === 'price' || e.target.name === 'stock') {
      const d = e.target.value.replace(/[^\d]/g, '');
      if (d !== e.target.value) e.target.value = d;
    }
    li.querySelector('[data-save]').hidden = false;
  });
  listEl.addEventListener('change', (e) => { const li = e.target.closest('.adm-row'); if (li) li.querySelector('[data-save]').hidden = false; });
  listEl.addEventListener('click', async (e) => {
    const li = e.target.closest('.adm-row');
    if (!li) return;
    const p = products.find((x) => x.id === li.dataset.id);
    if (!p) return;
    if (e.target.closest('[data-edit]')) { openEditor(p); return; }
    if (e.target.closest('[data-save]')) {
      const btn = e.target.closest('[data-save]');
      const patch = { price: numOrNull(li.querySelector('[name=price]').value), stock: numOrNull(li.querySelector('[name=stock]').value), status: li.querySelector('[name=status]').value };
      btn.disabled = true;
      const { error } = await db.from('shop_products').update(patch).eq('id', p.id);
      btn.disabled = false;
      if (error) { PM.toast(`저장하지 못했습니다: ${errText(error)}`); return; }
      Object.assign(p, patch);
      PM.toast('저장했습니다');
      renderProducts();
      return;
    }
    const mv = e.target.closest('[data-move]');
    if (mv) {
      const g = groupOf(p);
      const q = g[g.indexOf(p) + Number(mv.dataset.move)];   // 같은 묶음(식물 / 제품)에서 바로 위 · 아래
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
  const imgPreview = $('[data-adm-img]');
  const formErr = $('[data-adm-form-err]');
  const delBtn = $('[data-adm-delete]');
  let editing = null;      // 고치는 제품 (새 제품이면 null)
  let pendingImage = null; // 새로 고른 사진 (750×1000 JPEG Blob)

  /* 구분 칸 (layout.js 목록): 식물 → PLANT 분류만 · 제품 → PRODUCT · (MATTER) · COLLAB 만 — 식물과 제품은 따로 등록 */
  const whereLabel = $('[data-adm-where-label]');
  const KIND = {
    plant: { title: ['새 식물', '식물 편집'], del: '식물 삭제', label: '분류 (PLANT)', idPh: '예: ficus-punctata', namePh: '예: 피커스 푼타타 · 같은 종 여러 개체는 끝에 #1, #2',
      options: () => `<optgroup label="PLANT">${cats().map((c) => `<option value="category:${esc(c.id)}">${esc(c.name)}</option>`).join('')}</optgroup>` },
    product: { title: ['새 제품', '제품 편집'], del: '제품 삭제', label: '구분 (PRODUCT · COLLAB)', idPh: '예: terra-base-s', namePh: '예: 테라 베이스',
      options: () => `<optgroup label="PRODUCT">${lines().map((c) => `<option value="line:${esc(c.id)}">${esc(c.name)}</option>`).join('')}</optgroup>`
        + (matters().length ? `<optgroup label="MATTER">${matters().map((c) => `<option value="matter:${esc(c.id)}">${esc(c.name)}</option>`).join('')}</optgroup>` : '')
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

  const showPreview = (src) => { imgPreview.innerHTML = src ? `<img src="${esc(src)}" alt="">` : '<span>사진 없음</span>'; };
  const openEditor = (p, k) => {
    editing = p || null;
    pendingImage = null;
    form.reset();
    setKind(p ? (isPlant(p) ? 'plant' : 'product') : k);   // 고칠 때는 그 제품이 식물인지로
    formErr.hidden = true;
    delBtn.hidden = !p;
    delBtn.dataset.armed = '';
    delBtn.textContent = KIND[kind].del;
    editTitle.textContent = KIND[kind].title[p ? 1 : 0];
    F.id.readOnly = Boolean(p);
    if (p) {
      F.id.value = p.id;
      F.name_ko.value = (p.name && p.name.ko) || '';
      F.name_en.value = (p.name && p.name.en) || '';
      F.name_ja.value = (p.name && p.name.ja) || '';
      F.where.value = p.category ? `category:${p.category}` : p.collab ? `collab:${p.collab}` : p.line ? `line:${p.line}` : p.matter ? `matter:${p.matter}` : F.where.options[0].value;
      const tx = window.PM_SHOP.normTaxon((p.taxon && p.taxon.genus) ? p.taxon : taxonFromLegacy(p));
      TX_FIELDS.forEach(([k, n]) => { F[n].value = tx[k] || ''; });
      F.sub.value = p.sub || '';
      F.code.value = p.code || '';
      F.price.value = p.price ?? '';
      F.stock.value = p.stock ?? '';
      F.status.value = p.status || 'available';
      F.exact.checked = Boolean(p.exact);
      F.plain.checked = Boolean(p.plain);
      F.desc_ko.value = (p.description && p.description.ko) || '';
      F.desc_en.value = (p.description && p.description.en) || '';
      F.desc_ja.value = (p.description && p.description.ja) || '';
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
    showPreview(p && p.image);
    F.id.dataset.touched = p ? '1' : '';
    applyKind();
    showTaxon();
    setEditor(true);
  };
  document.querySelectorAll('[data-adm-new]').forEach((b) => b.addEventListener('click', () => openEditor(null, b.dataset.admNew)));   // '+ 새 식물' · '+ 새 제품'

  /* ID 자동 제안 (새 제품): 식물은 학명 + 개체 번호, 제품은 영어 이름에서 */
  const slug = (v) => String(v).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const suggestId = (text) => { if (!editing && !F.id.dataset.touched && text) F.id.value = slug(text); };
  F.name_en.addEventListener('input', () => { if (!isPlantKind()) suggestId(F.name_en.value); });

  /* ---------- 식물 이름 구성 → 유통명 · 학명 · 영어 이름 ----------
     속명 · 동정 한정어(종소명 앞: sp. aff. cf.) · 종소명 · 종하 분류 계급(종소명 뒤: subsp. var. f.) · 종하소명 · 명명자 · 별칭 및 식별명 */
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
    const m = r.match(/^(sp\.|aff\.|cf\.|var\.|subsp\.|f\.)\s*(.*)$/);
    if (m) { t[['var.', 'subsp.', 'f.'].includes(m[1]) ? 'rank' : 'qualifier'] = m[1]; r = m[2]; }
    if (t.rank) { const w2 = r.split(/\s+/); if (w2[0] && !/^['‘’"“”]/.test(w2[0])) { t.infra = w2.shift(); r = w2.join(' '); } }
    const q = r.match(/['‘’"“”]([^'‘’"“”]+)['‘’"“”]/);
    if (q) { t.ident = q[1]; r = r.replace(q[0], '').trim(); }
    if (r && !t.epithet) t.epithet = r;
    if (p.sci_name && p.sci_name[1]) t.author = p.sci_name[1];
    return t;
  };
  const numTag = () => (F.name_ko.value.trim().match(/\s*(#\S+)$/) || [])[1] || '';
  const englishName = (t) => { const base = window.PM_SHOP.taxonText(t); return base ? `${base}${numTag() ? ` ${numTag()}` : ''}` : ''; };
  const taxonEl = $('[data-adm-taxon]');
  const showTaxon = () => {
    const t = taxonFromForm();
    if (!t.genus) { taxonEl.innerHTML = ''; return; }
    const S = window.PM_SHOP;
    taxonEl.innerHTML = `<span>이름 아래</span> ${S.taxonHtml(t)}<br><span>개체 정보 학명</span> ${S.taxonHtml(t, true)}<br><span>English</span> ${esc(englishName(t))}`;
    if (isPlantKind()) suggestId(englishName(t));
  };
  [...TX_FIELDS.map(([, n]) => n), 'name_ko'].forEach((k) => F[k].addEventListener('input', showTaxon));
  ['tx_qual', 'tx_rank'].forEach((k) => F[k].addEventListener('change', showTaxon));
  /* 맞지 않는 조합은 저장 전에 알려 줌 → [메시지, 고칠 칸] */
  const taxonProblem = (t) => {
    const word = /^[a-z][a-z-]*$/;
    if (t.epithet && !word.test(t.epithet)) return ['종소명은 영문 소문자 한 단어로 써 주세요. (예: punctata)', 'tx_epithet'];
    if (t.infra && !word.test(t.infra)) return ['종하소명은 영문 소문자 한 단어로 써 주세요. (예: borneensis)', 'tx_infra'];
    if (t.qualifier === 'sp.' && t.epithet) return ['sp. 는 종소명이 정해지지 않았다는 뜻이라 종소명과 함께 쓸 수 없습니다. 종소명을 비우거나 동정 한정어를 바꿔 주세요.', 'tx_epithet'];
    if ((t.qualifier === 'aff.' || t.qualifier === 'cf.') && !t.epithet) return [`${t.qualifier} 뒤에 올 종소명을 써 주세요. (예: Ficus ${t.qualifier} punctata)`, 'tx_epithet'];
    if (t.rank && !t.epithet) return ['종하 분류 계급(subsp. · var. · f.)은 종소명 뒤에 붙습니다. 종소명을 써 주세요.', 'tx_epithet'];
    if (t.rank && !t.infra) return [`${t.rank} 뒤에 올 종하소명을 써 주세요.`, 'tx_infra'];
    if (t.infra && !t.rank) return ['종하소명을 쓰셨다면 종하 분류 계급(subsp. · var. · f.)을 골라 주세요.', 'tx_rank'];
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
      ] : [{ id: 'name', ko: F.name_ko, en: F.name_en, ja: F.name_ja, was: was.name }]),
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
      const t = taxonFromForm();
      const wn = was.name || {};
      const nameChanged = F.name_ko.value.trim() !== (wn.ko || '') || JSON.stringify(t) !== wasTaxon;
      const en = englishName(t);
      if (en && (!F.name_en.value.trim() || (nameChanged && F.name_en.value.trim() === (wn.en || '')))) F.name_en.value = en;
      setJaName = Boolean(en) && (!F.name_ja.value.trim() || (nameChanged && F.name_ja.value.trim() === (wn.ja || '')));
      if (setJaName) plantReq = { ko_name: F.name_ko.value.trim(), latin: window.PM_SHOP.taxonText(t), tag: numTag() };
    }
    if (!plan.length && !plantReq) return null;
    if (!AUTO_TRANSLATE) return 'pending';   // 번역할 칸이 있음 → 저장 후 안내
    const res = await callTranslate(plan.map((x) => ({ id: x.f.id, ko: x.ko })), plantReq);
    (res.items || []).forEach((it) => {
      const x = plan.find((y) => y.f.id === it.id);
      if (!x) return;
      if (x.setEn && it.en) x.f.en.value = it.en;
      if (x.setJa && it.ja) x.f.ja.value = it.ja;
    });
    if (setJaName && res.ja_name) F.name_ja.value = res.ja_name;
    return true;
  };
  F.id.addEventListener('input', () => { F.id.dataset.touched = '1'; });
  ['price', 'stock'].forEach((k) => F[k].addEventListener('input', () => { const d = F[k].value.replace(/[^\d]/g, ''); if (d !== F[k].value) F[k].value = d; }));

  /* 사진: 세로 3:4 (750×1000) 로 가운데를 기준으로 맞춰 JPEG 로 */
  const toCover = (file) => new Promise((resolve, reject) => {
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
  F.photo.addEventListener('change', async () => {
    const file = F.photo.files && F.photo.files[0];
    if (!file) return;
    try {
      pendingImage = await toCover(file);
      showPreview(URL.createObjectURL(pendingImage));
      if (!formErr.hidden && /사진/.test(formErr.textContent)) formErr.hidden = true;
    } catch (e) {
      pendingImage = null;
      PM.toast('이 사진을 열 수 없습니다. JPG · PNG 사진을 골라 주세요.');
    }
  });

  /* 이름 구성 → 저장할 칸: taxon 그대로 + 예전 칸(sci 유통명 [앞, 나머지] · sci_name 학명)도 함께 (검색 · 묶음 · 예전 화면용) */
  const taxonColumns = (t) => {
    if (!t || !t.genus) return { taxon: null, sci: null, sci_name: null };
    const S = window.PM_SHOP;
    const head = t.qualifier ? t.genus : [t.genus, t.epithet].filter(Boolean).join(' ');
    const trade = S.taxonText(t);
    const full = S.taxonText(t, true);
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
    if (!editing && !pendingImage) { showFormErr('제품 사진을 골라 주세요. (맨 위 [사진 고르기])'); imgPreview.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    const plant = isPlantKind();
    const tx = plant ? taxonFromForm() : null;
    if (plant && !tx.genus) { showFormErr('속명을 써 주세요. (예: Ficus)'); F.tx_genus.focus(); return; }
    if (plant && !/^[A-Z][a-z-]+$/.test(tx.genus.replace(/^×\s*/, ''))) { showFormErr('속명은 영문으로, 첫 글자만 대문자로 써 주세요. (예: Ficus)'); F.tx_genus.focus(); return; }
    const txBad = plant ? taxonProblem(tx) : null;
    if (txBad) { showFormErr(txBad[0]); F[txBad[1]].focus(); return; }
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    if (AUTO_TRANSLATE) btn.textContent = '번역하는 중…';
    let trWarn = '';
    let trPending = false;
    try { trPending = (await autoTranslate(plant)) === 'pending'; } catch (err) { trWarn = errText(err); }
    btn.textContent = '저장하는 중…';
    const [kind, place] = F.where.value.split(':');
    const nm = { ko: F.name_ko.value.trim() };
    if (F.name_en.value.trim()) nm.en = F.name_en.value.trim();
    if (F.name_ja.value.trim()) nm.ja = F.name_ja.value.trim();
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
    const byLang = (k) => { const o = {}; ['ko', 'en', 'ja'].forEach((l) => { const v = F[`${k}_${l}`].value.trim(); if (v) o[l] = v.slice(0, 200); }); return Object.keys(o).length ? o : null; };
    const row = {
      id,
      category: kind === 'category' ? place : null,
      collab: kind === 'collab' ? place : null,
      line: kind === 'line' ? place : null,
      matter: kind === 'matter' ? place : null,
      name: nm,
      ...taxonColumns(tx),   // taxon · sci(유통명) · sci_name(학명) — 제품이면 모두 비움
      sub: plant ? null : (F.sub.value.trim() || null),
      code: plant ? (code || null) : null,
      price: numOrNull(F.price.value),
      stock: numOrNull(F.stock.value),
      status: F.status.value,
      exact: F.exact.checked,
      plain: F.plain.checked,
      description: Object.keys(desc).length ? desc : null,
      origin: byLang('origin'),
      habitat: byLang('habitat'),
      climate: plant && Object.keys(climate).length ? climate : null,
      specimen: Object.keys(specimen).length ? specimen : null,
    };
    try {
      if (pendingImage) {
        const path = `${id}/${Date.now()}.jpg`;
        const up = await db.storage.from(IMG_BUCKET).upload(path, pendingImage, { contentType: 'image/jpeg', upsert: false });
        if (up.error) throw up.error;
        row.image = db.storage.from(IMG_BUCKET).getPublicUrl(path).data.publicUrl;
      }
      let res;
      if (editing) res = await db.from('shop_products').update(row).eq('id', editing.id);
      else res = await db.from('shop_products').insert({ ...row, sort: (products.reduce((m, p) => Math.max(m, p.sort || 0), 0)) + 10 });
      if (res.error) throw res.error;
      const done = editing ? '저장했습니다' : kind === 'plant' ? '새 식물을 등록했습니다' : '새 제품을 등록했습니다';
      PM.toast(trWarn ? `저장했습니다 · 자동 번역은 못 했습니다 (${trWarn}) — 영어 · 일본어는 한국어로 보입니다`
        : trPending ? `${done} · 영어 · 일본어 번역이 아직 없는 칸이 있습니다 (번역을 올리기 전까지는 한국어로 보입니다)` : done);
      setEditor(false);
      await loadProducts();
    } catch (err) {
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

  /* ---------- 주문 (shop_orders — 결제 서버 'shop-payment' 가 저장) ----------
     취소 (네이버 주문처럼 · supabase/web22): '결제 확인'(발주 확인)을 누르기 전에는 고객이 마이페이지에서 바로 취소할 수 있고,
     누른 뒤에는 고객이 '취소 요청'만 보냄 → 여기서 수락(결제 서버가 이니시스 결제 취소 · 재고 되돌림) 또는 거부(그대로 발송)
     취소 요청이 걸린 주문은 발송 처리하지 않음 (수락 · 거부 먼저) · 배송 중 · 배송 완료는 취소할 수 없음
     발송 처리 (supabase/web23): 택배사 · 송장번호를 넣으면 결제 서버(action=ship)가 배송 중으로 바꾸고 고객에게 발송 안내 메일
     고객 메일 기록(mail_log): 주문 완료 · 입금 안내 · 입금 확인 · 발송 안내 · 취소 안내 — 실패하면 빨간 글씨로 이유 */
  const ordersEl = $('[data-adm-orders]');
  const MAIL_KIND = { paid: '주문 완료', waiting: '입금 안내', deposit: '입금 확인', shipped: '발송 안내', canceled: '취소 안내' };
  const COURIER_KEY = 'pm-adm-courier';   // 마지막으로 고른 택배사 (다음 발송 때 미리 골라 둠)
  const mailLogHtml = (log) => {
    if (!log || typeof log !== 'object') return '';
    const sent = Object.keys(MAIL_KIND).filter((k) => log[k] && !log[`${k}_error`]).map((k) => MAIL_KIND[k]);
    const bad = Object.keys(MAIL_KIND).filter((k) => log[`${k}_error`]).map((k) => `<span class="adm-card__warn">${esc(MAIL_KIND[k])} 실패 — ${esc(log[`${k}_error`])}</span>`);
    if (!sent.length && !bad.length) return '';
    return `<div><dt>고객 메일</dt><dd class="adm-card__msg">${sent.length ? esc(sent.join(' · ')) : ''}${sent.length && bad.length ? '\n' : ''}${bad.join('\n')}</dd></div>`;
  };
  const trackingHtml = (o) => {
    if (!o.courier && !o.tracking_no) return '';
    const S = window.PM_SHOP;
    const url = S.trackUrl(o.courier, o.tracking_no);
    return `<div><dt>배송</dt><dd>${esc(S.courierName(o.courier, 'ko') || o.courier || '')}${o.tracking_no ? ` ${esc(o.tracking_no)}` : ''}${url ? ` · <a href="${esc(url)}" target="_blank" rel="noopener">배송 조회</a>` : ''}${o.shipped_at ? ` <span class="adm-card__sub">(${esc(when(o.shipped_at))} 발송)</span>` : ''}</dd></div>`;
  };
  /* 발송 처리 · 송장 수정 칸 (카드 안에서 열림) */
  const shipFormHtml = (o, edit) => {
    const S = window.PM_SHOP;
    let last = '';
    try { last = localStorage.getItem(COURIER_KEY) || ''; } catch (e) { /* 없음 */ }
    const cur = o.courier || (S.COURIERS[last] ? last : 'cj');
    return `<form class="adm-ship" data-ship-form data-edit="${edit ? '1' : ''}" hidden novalidate>
      <label class="adm-row__field"><span>택배사</span><span class="select"><select name="courier">${Object.entries(S.COURIERS).map(([k, c]) => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(c.ko)}</option>`).join('')}</select><svg class="select__chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg></span></label>
      <label class="adm-row__field"><span>송장번호</span><input name="trackingNo" value="${esc(o.tracking_no || '')}" inputmode="numeric" autocomplete="off" maxlength="40" placeholder="숫자만 (직접 배송은 비워도 됨)"></label>
      ${edit ? '<label class="adm-ship__check"><input type="checkbox" name="notify" checked> 바뀐 송장을 고객에게 메일로 다시 알림</label>' : '<p class="adm-ship__note">저장하면 배송 중으로 바뀌고, 고객에게 택배사 · 송장번호 · 배송 조회 링크가 담긴 메일이 갑니다.</p>'}
      <p class="adm-ship__err" data-ship-err hidden></p>
      <div class="adm-ship__btns"><button class="btn-line" type="submit">${edit ? '송장 저장' : '발송 완료 · 고객에게 알림'}</button><button class="btn-line" type="button" data-ship-close>닫기</button></div>
    </form>`;
  };
  /* 관리자 주문 취소 칸 (사장님 지시 2026-12 · 결제 서버 action=admin_cancel) — 발송 전 주문만 · 사유는 고객 취소 메일에 들어감 */
  const ADMCX = { soldout: '품절 · 재고 부족', customer: '고객 요청 (전화 · 메일 등)', payment: '결제 · 입금 문제', other: '기타' };
  const adminCancelHtml = (o, vaPaid) => `<form class="adm-ship adm-cx" data-admcx-form hidden novalidate>
      <label class="adm-row__field"><span>취소 사유</span><span class="select"><select name="reason"><option value="">선택해 주세요</option>${Object.entries(ADMCX).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}</select><svg class="select__chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg></span></label>
      <label class="adm-row__field"><span>덧붙일 말 (선택 · 고객 메일에 들어감)</span><input name="note" maxlength="200" autocomplete="off" placeholder="예: 촬영 개체가 상해 판매할 수 없게 되었습니다"></label>
      <p class="adm-ship__note">${o.status === 'waiting' ? '입금 전 주문이라 발급된 입금 계좌가 닫히고 바로 취소됩니다.' : vaPaid ? '가상계좌로 입금된 주문 — 자동 환불이 되지 않습니다. 고객에게 환불 계좌를 받아 이니시스 가맹점관리자에서 환불해 주세요.' : Number(o.amount) > 0 ? '결제가 취소되어 전액 환불됩니다.' : '적립금으로만 결제한 주문이라 적립금만 돌려줍니다.'} 재고 · 사용한 적립금은 되돌아가고, 고객에게 취소 메일이 갑니다. 되돌릴 수 없습니다.</p>
      <p class="adm-ship__err" data-admcx-err hidden></p>
      <div class="adm-ship__btns"><button class="btn-line adm-cx__go" type="submit" data-label="주문 취소하기">주문 취소하기</button><button class="btn-line" type="button" data-admcx-close>닫기</button></div>
    </form>`;
  const ORDER_STATUS = { paid: '결제 완료', waiting: '입금 대기', shipped: '배송 중', delivered: '배송 완료', canceled: '취소' };   // 배송 완료(delivered): supabase/web19
  const loadOrders = async () => {
    ordersEl.innerHTML = '<p class="adm__empty">불러오는 중…</p>';
    const { data, error } = await db.from('shop_orders').select('*').in('status', Object.keys(ORDER_STATUS)).order('created_at', { ascending: false }).limit(200);
    if (error) { ordersEl.innerHTML = `<p class="adm__err">불러오지 못했습니다. ${esc(errText(error))}</p>`; return; }
    ordersEl.innerHTML = data.length ? `<ul class="adm-cards">${data.map((o) => {
      const b = o.buyer || {};
      const s = o.ship || {};
      const va = o.pay_info && o.pay_info.virtualAccount;
      const open = o.status === 'paid' || o.status === 'waiting';
      const req = open && !!o.cancel_requested_at;
      const vaPaid = o.status === 'paid' && !!va;   // 입금 끝난 가상계좌: 환불 계좌가 필요해 이니시스 가맹점관리자에서 직접 환불
      return `<li class="adm-card" data-id="${esc(o.id)}">
        <p class="adm-card__top"><span>${esc(when(o.created_at))}</span><span class="adm-card__tags">
          <span class="adm-status adm-status--${esc(o.status)}">${esc(ORDER_STATUS[o.status] || o.status)}</span>
          ${req ? '<span class="adm-status adm-status--cancelreq">취소 요청</span>' : ''}
          ${o.status === 'paid' && o.confirmed_at && !req ? '<span class="adm-status adm-status--confirmed">결제 확인</span>' : ''}
          ${o.mail_log && Object.keys(o.mail_log).some((k) => /_error$/.test(k)) ? '<span class="adm-card__warn">고객 메일 실패</span>' : ''}
          ${o.test ? '<span class="adm-status adm-status--test">테스트</span>' : ''}
          ${o.email_error ? '<span class="adm-card__warn">메일 발송 실패</span>' : ''}</span></p>
        <p class="adm-card__title">${esc(o.order_name)} · ${esc(won(o.amount))}${o.points_used ? ` <small>(적립금 ${esc(won(o.points_used))} 사용)</small>` : ''}</p>
        <dl class="adm-card__dl">
          <div><dt>주문번호</dt><dd>${esc(o.id)}</dd></div>
          <div><dt>상품</dt><dd class="adm-card__msg">${(o.items || []).map((i) => `${esc(i.name)} × ${esc(i.qty)}  ${esc(won(i.price * i.qty))}`).join('\n')}${o.shipping ? `\n배송비 ${esc(won(o.shipping))}` : ''}${o.points_used ? `\n적립금 사용 −${esc(won(o.points_used))}` : ''}</dd></div>
          <div><dt>결제 수단</dt><dd>${esc(o.method || '—')}${o.receipt_url && /^https:\/\//.test(o.receipt_url) ? ` · <a href="${esc(o.receipt_url)}" target="_blank" rel="noopener">영수증</a>` : ''}</dd></div>
          ${va ? `<div><dt>입금 계좌</dt><dd>${esc(va.bank)} ${esc(va.accountNumber)}${va.dueDate ? ` (기한 ${esc(when(va.dueDate))})` : ''}</dd></div>` : ''}
          <div><dt>주문자</dt><dd>${esc(b.name || '')} · <a href="tel:${esc(b.phone || '')}">${esc(phoneFmt(b.phone))}</a><br><a href="mailto:${esc(b.email || '')}">${esc(b.email || '')}</a>${o.user_id ? ' · 회원' : ' · 비회원'}</dd></div>
          <div><dt>받는 분</dt><dd>${esc(s.name || '')} · <a href="tel:${esc(s.phone || '')}">${esc(phoneFmt(s.phone))}</a></dd></div>
          <div><dt>주소</dt><dd>(${esc(s.zip || '')}) ${esc(s.addr || '')} ${esc(s.addr2 || '')}</dd></div>
          ${s.memo ? `<div><dt>배송 메모</dt><dd class="adm-card__msg">${esc(s.memo)}</dd></div>` : ''}
          ${o.confirmed_at && o.status !== 'canceled' ? `<div><dt>결제 확인</dt><dd>${esc(when(o.confirmed_at))}</dd></div>` : ''}
          ${trackingHtml(o)}
          ${req ? `<div><dt>취소 요청</dt><dd class="adm-card__msg"><b>${esc(when(o.cancel_requested_at))}</b>\n${esc(o.cancel_reason || '')}${vaPaid ? '\n가상계좌 입금 주문 — 자동 환불이 되지 않습니다. 고객에게 환불 계좌를 받아 이니시스 가맹점관리자에서 먼저 환불한 뒤 수락해 주세요.' : ''}</dd></div>` : ''}
          ${open && !req && o.cancel_rejected_at ? `<div><dt>취소 요청</dt><dd class="adm-card__msg">거부함 (${esc(when(o.cancel_rejected_at))})\n${esc(o.cancel_reason || '')}</dd></div>` : ''}
          ${o.status === 'canceled' && o.canceled_at ? `<div><dt>취소</dt><dd class="adm-card__msg">${esc(when(o.canceled_at))}${o.cancel_reason ? `\n${esc(o.cancel_reason)}` : ''}</dd></div>` : ''}
          ${mailLogHtml(o.mail_log)}
        </dl>
        <div class="adm-card__btns">
          ${req ? `<button class="btn-line" type="button" data-cancel-accept data-label="${vaPaid ? '취소 수락 (환불은 이니시스에서 직접)' : '취소 수락 (전액 환불)'}">${vaPaid ? '취소 수락 (환불은 이니시스에서 직접)' : '취소 수락 (전액 환불)'}</button><button class="btn-line" type="button" data-cancel-reject data-label="취소 거부 (그대로 발송)">취소 거부 (그대로 발송)</button>` : ''}
          ${o.status === 'paid' && !req && !o.confirmed_at ? '<button class="btn-line" type="button" data-confirm="1">결제 확인 (발주 확인)</button>' : ''}
          ${o.status === 'paid' && !req ? '<button class="btn-line" type="button" data-ship-open>발송 처리 (송장번호 입력)</button>' : ''}
          ${o.status === 'paid' && !req && o.confirmed_at ? '<button class="btn-line" type="button" data-confirm="0">결제 확인 되돌리기</button>' : ''}
          ${o.status === 'shipped' ? '<button class="btn-line" type="button" data-ship="delivered">배송 완료로 표시</button><button class="btn-line" type="button" data-ship-open>송장 수정</button><button class="btn-line" type="button" data-ship="paid">발송 전으로 되돌리기</button>' : ''}
          ${o.status === 'delivered' ? '<button class="btn-line" type="button" data-ship-open>송장 수정</button><button class="btn-line" type="button" data-ship="shipped">배송 중으로 되돌리기</button>' : ''}
          ${(o.status === 'waiting' || o.status === 'paid') && !req ? '<button class="btn-line adm-cx__open" type="button" data-admcx-open>주문 취소</button>' : ''}
        </div>
        ${(o.status === 'waiting' || o.status === 'paid') && !req ? adminCancelHtml(o, vaPaid) : ''}
        ${(o.status === 'paid' && !req) || o.status === 'shipped' || o.status === 'delivered' ? shipFormHtml(o, o.status !== 'paid') : ''}
      </li>`;
    }).join('')}</ul>` : '<p class="adm__empty">아직 주문이 없습니다.</p>';
  };
  /* 한 번 더 눌러야 실행 (취소 수락 · 거부) */
  const armed = (btn, text) => {
    if (btn.dataset.armed) return true;
    btn.dataset.armed = '1';
    btn.textContent = text;
    setTimeout(() => { btn.dataset.armed = ''; btn.textContent = btn.dataset.label; }, 4000);
    return false;
  };
  ordersEl.addEventListener('click', async (e) => {
    const li = e.target.closest('.adm-card');
    const openShip = e.target.closest('[data-ship-open]');
    const closeShip = e.target.closest('[data-ship-close]');
    if (li && (openShip || closeShip)) {
      const f = li.querySelector('[data-ship-form]');
      if (!f) return;
      f.hidden = !!closeShip;
      li.querySelector('.adm-card__btns').hidden = !f.hidden;
      if (!f.hidden) f.elements.trackingNo.focus();
      return;
    }
    if (li && (e.target.closest('[data-admcx-open]') || e.target.closest('[data-admcx-close]'))) {
      const f = li.querySelector('[data-admcx-form]');
      if (f) { f.hidden = !!e.target.closest('[data-admcx-close]'); if (!f.hidden) f.elements.reason.focus(); }
      return;
    }
    const ship = e.target.closest('[data-ship]');
    const conf = e.target.closest('[data-confirm]');
    const accept = e.target.closest('[data-cancel-accept]');
    const reject = e.target.closest('[data-cancel-reject]');
    const btn = ship || conf || accept || reject;
    if (!btn || !li) return;
    const id = li.dataset.id;
    const now = new Date().toISOString();
    if (accept) {
      if (!armed(btn, '한 번 더 누르면 취소됩니다 (되돌릴 수 없음)')) return;
      btn.disabled = true;
      let r = { ok: false, data: {} };
      try { r = await window.PM_SHOP.payCall({ action: 'cancel_accept', orderId: id }, await A.accessToken()); } catch (x) { console.error(x); }
      btn.disabled = false;
      if (!r.ok) {
        const d = r.data || {};
        PM.toast(d.error === 'pg' ? `이니시스 결제 취소 실패: ${d.message || d.code || ''}` : d.error === 'setup' ? '이니시스 INIAPI 키(Supabase › Edge Functions › Secrets 의 INICIS_API_KEY)를 넣어야 취소할 수 있습니다.' : d.error === 'shipped' ? '이미 발송된 주문입니다.' : d.error === 'forbidden' ? '관리자만 할 수 있습니다.' : `취소하지 못했습니다 (${d.error || r.status}).`);
        loadOrders();
        return;
      }
      PM.toast(r.data.manualRefund ? '주문을 취소했습니다. 환불은 이니시스 가맹점관리자에서 해 주세요.' : '주문을 취소하고 전액 환불했습니다.');
      loadOrders();
      return;
    }
    if (reject && !armed(btn, '한 번 더 누르면 거부됩니다')) return;
    btn.disabled = true;
    let q;
    if (reject) {
      q = db.from('shop_orders').update({ cancel_requested_at: null, cancel_rejected_at: now, updated_at: now }).eq('id', id).eq('status', 'paid').not('cancel_requested_at', 'is', null);
    } else if (conf) {
      q = db.from('shop_orders').update({ confirmed_at: conf.dataset.confirm === '1' ? now : null, updated_at: now }).eq('id', id).eq('status', 'paid').is('cancel_requested_at', null);
    } else if (ship.dataset.ship === 'shipped') {   // 배송 완료 → 배송 중으로 되돌리기 (결제 완료 → 배송 중은 '발송 처리' 칸에서 결제 서버가)
      q = db.from('shop_orders').update({ status: 'shipped', updated_at: now }).eq('id', id).eq('status', 'delivered');
    } else {
      // 발송 전으로 되돌릴 때는 결제 확인도 된 것으로 둠 (한 번 발송한 주문이 고객에게 '바로 취소'로 다시 열리지 않게)
      q = db.from('shop_orders').update({ status: ship.dataset.ship, ...(ship.dataset.ship === 'paid' ? { confirmed_at: now } : {}), updated_at: now }).eq('id', id);
    }
    const { data, error } = await q.select('id');
    if (error) { btn.disabled = false; PM.toast(`바꾸지 못했습니다: ${errText(error)}`); return; }
    if (!data || !data.length) { PM.toast('그 사이 주문 상태가 바뀌었습니다 (고객 취소 · 취소 요청). 목록을 새로 불러옵니다.'); loadOrders(); return; }
    PM.toast(reject ? '취소 요청을 거부했습니다. 그대로 발송해 주세요.' : conf ? (conf.dataset.confirm === '1' ? '결제를 확인했습니다. 이제 고객은 취소 요청만 할 수 있습니다.' : '결제 확인을 되돌렸습니다.')
      : { shipped: '배송 중으로 표시했습니다.', delivered: '배송 완료로 표시했습니다.', paid: '발송 전으로 되돌렸습니다.' }[ship.dataset.ship] || '바꿨습니다.');
    loadOrders();
  });

  /* 발송 처리 · 송장 수정 저장 → 결제 서버 (action=ship · 관리자 확인 · 고객 메일) */
  ordersEl.addEventListener('change', (e) => {   // 사유를 고르면 '사유를 골라 주세요' 문구는 지움
    const f = e.target.closest('[data-admcx-form]');
    if (f && e.target.name === 'reason' && e.target.value) f.querySelector('[data-admcx-err]').hidden = true;
  });
  /* 관리자 주문 취소 제출 — 한 번 더 눌러야 실행 */
  ordersEl.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-admcx-form]');
    if (!f) return;
    e.preventDefault();
    const li = f.closest('.adm-card');
    const errEl = f.querySelector('[data-admcx-err]');
    const showErr = (m) => { errEl.textContent = m; errEl.hidden = !m; };
    const reason = f.elements.reason.value;
    if (!reason) { showErr('취소 사유를 골라 주세요.'); f.elements.reason.focus(); return; }
    showErr('');
    const btn = f.querySelector('.adm-cx__go');
    if (!armed(btn, '한 번 더 누르면 취소됩니다 (되돌릴 수 없음)')) return;
    btn.disabled = true;
    let r = { ok: false, data: {} };
    try { r = await window.PM_SHOP.payCall({ action: 'admin_cancel', orderId: li.dataset.id, reason, note: f.elements.note.value.trim() }, await A.accessToken()); } catch (x) { console.error(x); }
    btn.disabled = false;
    if (!r.ok) {
      const d = r.data || {};
      showErr(d.error === 'pg' ? `이니시스 결제 취소 실패: ${d.message || d.code || ''}` : d.error === 'setup' ? '이니시스 INIAPI 키(Supabase › Edge Functions › Secrets 의 INICIS_API_KEY)를 넣어야 결제를 취소할 수 있습니다.' : d.error === 'shipped' ? '이미 발송된 주문입니다.' : d.error === 'state' ? '그 사이 주문 상태가 바뀌었습니다. 목록을 새로 불러옵니다.' : d.error === 'forbidden' ? '관리자만 할 수 있습니다.' : `취소하지 못했습니다 (${d.error || r.status}).`);
      if (d.error === 'state' || d.error === 'shipped') loadOrders();
      return;
    }
    PM.toast(r.data.manualRefund ? '주문을 취소했습니다. 환불은 이니시스 가맹점관리자에서 해 주세요.' : '주문을 취소했습니다. 고객에게 취소 메일이 갑니다.');
    loadOrders();
  });
  ordersEl.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-ship-form]');
    if (!f) return;
    e.preventDefault();
    const li = f.closest('.adm-card');
    const errEl = f.querySelector('[data-ship-err]');
    const showErr = (t) => { errEl.textContent = t; errEl.hidden = !t; };
    const courier = f.elements.courier.value;
    const trackingNo = f.elements.trackingNo.value.replace(/\s+/g, '');
    if (courier !== 'direct' && !/^[A-Za-z0-9-]{4,40}$/.test(trackingNo)) { showErr('송장번호를 확인해 주세요 (숫자 · 영문 · -, 4~40자).'); f.elements.trackingNo.focus(); return; }
    if (trackingNo && !/^[A-Za-z0-9-]{4,40}$/.test(trackingNo)) { showErr('송장번호를 확인해 주세요 (숫자 · 영문 · -, 4~40자).'); return; }
    showErr('');
    const btn = f.querySelector('[type="submit"]');
    btn.disabled = true;
    let r = { ok: false, status: 0, data: {} };
    try {
      r = await window.PM_SHOP.payCall({ action: 'ship', orderId: li.dataset.id, courier, trackingNo, notify: !!(f.elements.notify && f.elements.notify.checked) }, await A.accessToken());
    } catch (x) { console.error(x); }
    btn.disabled = false;
    if (!r.ok) {
      const d = r.data || {};
      if (d.error === 'invalid') { showErr('택배사 · 송장번호를 확인해 주세요.'); return; }
      PM.toast(d.error === 'cancel_requested' ? '고객의 취소 요청이 있습니다. 먼저 수락하거나 거부해 주세요.' : d.error === 'state' ? '그 사이 주문 상태가 바뀌었습니다. 목록을 새로 불러옵니다.'
        : d.error === 'forbidden' ? '관리자만 할 수 있습니다.' : `저장하지 못했습니다 (${d.error || r.status || '연결 실패'}).`);
      loadOrders();
      return;
    }
    try { localStorage.setItem(COURIER_KEY, courier); } catch (x) { /* 없음 */ }
    const mail = { sent: '고객에게 메일을 보냈습니다.', failed: '고객 메일은 보내지 못했습니다 (카드의 고객 메일 줄을 확인).', skipped: '고객 메일은 이미 보냈습니다.', none: '' }[r.data.mail] || '';
    PM.toast(`${f.dataset.edit ? '송장을 저장했습니다.' : '배송 중으로 바꿨습니다.'} ${mail}`.trim());
    loadOrders();
  });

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
    await loadProducts();
    showTab(new URLSearchParams(location.search).get('t'));
  };
  A.onChange(() => start());
  start();
})();
