/* PLANT MATTER — 제품 상세 (/product/?id=식물id)
   왼쪽 큰 사진 · 오른쪽 이름 · 학명 · 가격 · 수량 · 총 금액 · 장바구니에 담기 / 구매하기 · 제품 정보 (탬버린즈 · 무지개맨션 참고)
   장바구니에 담기는 assets/js/cart.js 가 처리합니다 ([data-cart-add] · data-qty = 고른 수량).
   내용은 assets/js/products.js 에서 읽습니다. 사진 여러 장은 products.js 에 images: ['…', '…'] 로 넣으면 차례로 보입니다.
   아래쪽 그라데이션은 첫 장(목록 썸네일과 같은 사진)에만 · 둘째 장부터는 그라데이션이 끝나는 회색 톤을 고르게(.is-tone) → 첫 장에서 이어지는 느낌
   가로 사진은 제 비율(16:9 등)로
   사진 틀: 식물의 대표 사진(첫 장)은 세로 3:4 · 둘째 장부터는 1:1 — 3:4 틀은 1:1 틀과 같은 가로 (사장님 지시 2026-12)
     협업 제품(collab)은 모두 1:1
   설명 문구는 desc: { ko: '…', en: '…', ja: '…' } 로 넣으면 가격 아래에 보입니다.
   같은 속(屬) 식물: 학명 첫 단어(예: Ficus)가 같은 PLANT 식물의 종마다 사진 한 칸씩 줄로 (탬버린즈 참고 · 지금 종은 테두리),
   같은 종의 여러 개체(#1 · #2 · #3)는 그 아래 '개체' 단추로 고름 (탬버린즈 사이즈 단추처럼)
   이름 아래 둘째 줄은 학명만. 계통 코드 · 원산지 · 자생지는 '개체 정보'를 펼쳤을 때만 보임 (Supabase code · origin · habitat)
   줄에서 다른 식물을 누르면 새로고침 없이 사진 · 이름 · 가격이 옆으로 밀리며 바뀜 (주소도 바뀌어 뒤로 가기 됨 · 움직임 줄이기 설정이면 바로 바뀜) */
/* 제품 목록(products.js → Supabase)을 다 읽은 뒤 시작 */
(window.PM_PRODUCTS_READY || Promise.resolve()).then(() => {
  const PM = window.PM;
  const S = window.PM_SHOP;
  if (!PM || !S) return;
  const { t } = PM;
  const { esc, won } = S;

  const main = document.querySelector('[data-product]');
  const crumb = document.querySelector('[data-pd-crumb]');
  let p = S.find(new URLSearchParams(location.search).get('id') || window.PM_PID);   // PM_PID = 검색엔진용 상품 주소 /product/<id>/ (tools/make_share_pages.py)
  let max = S.maxQty(p);
  let qty = 1;

  /* 상세 페이지 사진 보기 방식: 'slide' = 옆으로 넘기기 · 'stack' = 세로로 길게 이어 붙이기
     사이트마다 assets/js/layout.js 의 window.PM_GALLERY 한 줄로 정함 (지금: PC stack · 모바일 slide) */
  const GALLERY = window.PM_GALLERY === 'stack' ? 'stack' : 'slide';   // 사이트마다 layout.js 의 PM_GALLERY (PC: stack · 모바일: slide)
  /* 첫 사진(대표) 틀: 세로 3:4 — 사이트마다 layout.js 의 window.PM_MAIN_TALL (PC true · 모바일도 true = 넘기는 사진 모두 3:4 틀 · 사장님 지시 2026-12-28 시안 A · 예전 모바일은 1:1) */
  const MAIN_TALL = window.PM_MAIN_TALL === true;
  const CHEV = '<svg class="acc__chev" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg>';
  const MINUS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10"/></svg>';
  const PLUS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M8 3v10"/></svg>';

  /* ---------- 식물 상세의 펼침 칸: 개체 정보 (학명 · 계통 코드 · 원산지 · 자생 환경 · 자생 해발 · 자생지 온도 · 습도)
                               · 재배 정보 (분류 · 증식지 · 증식 방식 · 판매 형태 · 발근 상태 · 판매 규격) — 각각 따로 접고 펼침
     재배 정보 줄은 스마트스토어 'PLANT MATTER SPECIMEN INFO.' 와 같은 내용 ----------
     Supabase specimen = { place{ko,en,ja}, method, form, rooted, size{min,max} cm } (supabase/web14_plant_specimen.sql)
     없는 칸은 줄이 안 보임 · 문구는 i18n.js 의 sp… */
  const SP = { method: ['division', 'cutting', 'leaf_cutting', 'division_cutting', 'seed', 'tissue'], form: ['pot', 'bareroot', 'cutting', 'mounted_plate'], rooted: ['rooted', 'rooting', 'unrooted'] };
  const cm = (n) => (Number.isFinite(Number(n)) && n !== '' && n != null ? String(Number(n)) : '');
  const row = (label, value, extra = '') => (value ? `<dt>${esc(t(label))}</dt><dd>${esc(value)}${extra}</dd>` : '');
  /* 자생지 기후 (Supabase climate · supabase/web17_plant_climate.sql) — 숫자만 저장, 표기는 언어마다 i18n.js
     { elevation: [1400] 또는 [1200, 1600], day: [22, 25], night: [15, 18], humidity: [75, 95] } */
  const nums = (v) => (Array.isArray(v) ? v : v != null ? [v] : []).map((x) => (x === '' || x == null ? NaN : Number(x))).filter(Number.isFinite);
  const span = (v, fmt = String) => {
    const n = nums(v);
    if (!n.length) return '';
    const a = Math.min(...n);
    const b = Math.max(...n);
    return a === b ? fmt(a) : t('spRange', { a: fmt(a), b: fmt(b) });
  };
  const climateRows = () => {
    const c = p.climate;
    if (!c || p.sub) return '';
    const thousands = (x) => x.toLocaleString('en-US');
    const ev = nums(c.elevation);
    const eLo = ev.length ? Math.min(...ev) : 0;
    const eHi = ev.length ? Math.max(...ev) : 0;
    const elev = !ev.length ? '' : eLo === eHi ? t('elevOne', { n: thousands(eHi) }) : eLo === 0 ? t('elevMax', { n: thousands(eHi) }) : t('elevRange', { r: span(ev, thousands) });   // [0, 1700] → '1,700m 이하'
    const day = span(c.day);
    const night = span(c.night);
    const temp = [day ? t('tempDay', { r: day }) : '', night ? t('tempNight', { r: night }) : ''].filter(Boolean).join(' / ');
    const hum = span(c.humidity);
    return row('elevLabel', elev) + row('tempLabel', temp) + row('humidLabel', hum ? t('humidValue', { r: hum }) : '');
  };
  /* 제품 정보 표 (Supabase spec · web37 — 테라 베이스 사양표 등): 용도 · 소재 · 마감 방식 · 사이즈 … 한 줄씩 · n = 작은 글씨
     spec.note = '구매 전 참고 사항' 칸 · 언어가 비면 한국어로 */
  const L3 = (o, lang) => (o && (o[lang] || o.ko)) || '';
  const specRows = (lang) => ((p.spec && p.spec.rows) || []).filter((r) => L3(r.k, lang) && L3(r.v, lang))
    .map((r) => `<dt>${esc(L3(r.k, lang))}</dt><dd>${esc(L3(r.v, lang))}${L3(r.n, lang) ? `<small class="acc__sub">${esc(L3(r.n, lang))}</small>` : ''}</dd>`).join('');
  const specNote = (lang) => L3(p.spec && p.spec.note, lang);
  const specimenRows = (lang) => {
    const sp = p.specimen;
    if (!sp || p.sub) return '';
    const pick = (k, key) => (SP[k].includes(sp[k]) ? t(`${key}_${sp[k]}`) : '');
    const a = cm(sp.size && sp.size.min);
    const b = cm(sp.size && sp.size.max);
    const range = a && b && a !== b ? t('spRange', { a, b }) : a || b;
    return row('spPlace', S.textOf(sp.place, lang))
      + row('spMethod', pick('method', 'spMethod'))
      + row('spForm', pick('form', 'spForm'))
      + row('spRooted', pick('rooted', 'spRooted'))
      + row('spSize', range ? t('spSizeValue', { r: range }) : '', range ? ` <small class="acc__hint">${esc(t('spSizeNote'))}</small>` : '');
  };

  /* ---------- 같은 속 식물 줄 + 개체 고르기 (탬버린즈의 향 사진 줄 + 사이즈 단추처럼) ----------
     사진 줄: 같은 속 안의 '종'마다 한 칸 (예: 비오피툼 › 에스키노메니폴리아 · 덴드로이디스) — 종이 2개 이상일 때만
     개체 단추: 지금 종에 개체가 여러 개(#1 · #2 · #3)면 줄 아래에 단추로 — 품절 개체는 흐리게 줄 그어 보임(눌러서 볼 수는 있음) */
  const genusOf = (x) => (!x || x.sub || S.groupOf(x) ? '' : String((x.sci || [])[0] || '').trim().split(/\s+/)[0]);
  const speciesOf = (x) => (x.sci || []).join(' ').trim().toLowerCase();
  /* '피커스 푼타타' → ['피커스', '푼타타'] · 'フィカス・プンクタタ' → ['フィカス', 'プンクタタ'] (나눌 수 없으면 [이름, '']) */
  const splitName = (x, lang) => {
    const n = S.bareName(x, lang);
    const m = n.match(/^(\S+?)[\s・·]+(.+)$/u);
    return m ? [m[1], m[2]] : [n, ''];
  };
  const siblingsOf = (x) => {
    const genus = genusOf(x);
    const list = genus ? (window.PM_PRODUCTS || []).filter((y) => y.status !== 'hidden' && genusOf(y) === genus) : [];
    return list.length < 2 ? [] : list;
  };
  const tagOf = (x, lang) => { const m = S.bareName(x, lang).match(/\s*(#\S+)$/); return m ? m[1] : ''; };
  const speciesName = (x, lang) => { const rest = splitName(x, lang)[1] || S.bareName(x, lang); return rest.replace(/\s*#\S+$/, '') || rest; };
  /* 줄 아래 작은 이름: '(from …)' 산지는 뺌 (상품 이름 · 마우스를 올리면 나오는 글에는 그대로) — 산지를 빼면 'sp.' 만 남거나 같은 이름이 둘이 되는 식물은 그대로 둠 */
  const shortNames = (groups, lang) => {
    const full = groups.map((g) => speciesName(leadOf(g), lang));
    const cut = full.map((n) => { const c = n.replace(/\s*\((?:from|From) [^()]*\)\s*$/, '').trim(); return !c || /(^|\s)(sp|gen)\.?$/i.test(c) ? n : c; });
    return cut.map((c, i) => (cut.filter((x) => x === c).length > 1 ? full[i] : c));
  };
  const groupsOf = (list) => {
    const by = new Map();
    list.forEach((x) => { const k = speciesOf(x); if (!by.has(k)) by.set(k, []); by.get(k).push(x); });
    // 한 종 안의 개체는 번호 순(#1 · #2 · #3) — 목록은 최근 올린 순이라 나중에 올린 #2 가 앞에 오던 것 바로잡음 (라비시아 푸밀라 ‘실버 크롬’ 2026-12-27)
    const tagNo = (x) => { const m = tagOf(x, 'ko').match(/^#(\d+)/); return m ? Number(m[1]) : Infinity; };
    return [...by.values()].map((g) => g.slice().sort((a, b) => (tagNo(a) - tagNo(b)) || 0));
  };
  const leadOf = (g) => g.find((x) => x.status !== 'soldout') || g[0];   // 줄 사진 · 누르면 갈 개체: 판매 중인 첫 개체
  const siblingsHtml = (lang) => {
    const list = siblingsOf(p);
    if (!list.length) return '';
    const genus = genusOf(p);
    const groups = groupsOf(list);
    const mine = groups.find((g) => g.some((x) => x.id === p.id)) || [p];
    let html = '';
    if (groups.length > 1) {
      const local = splitName(p, lang)[0];
      const label = lang === 'en' || local.toLowerCase() === genus.toLowerCase()
        ? `<i>${esc(genus)}</i>` : `${esc(local)} <i>${esc(genus)}</i>`;
      const names = shortNames(groups, lang);
      html += `<nav class="pd-sib pd-sib--row" aria-label="${esc(t('sameGenus', { genus: lang === 'en' ? genus : local }))}">
          <div class="pd-sib__head">
            <p class="pd-sib__label">${label}<span class="pd-sib__n">${esc(t('sibCount', { n: groups.length }))}</span></p>
            <div class="pd-sib__arr" hidden><button type="button" data-sib="-1" aria-label="${esc(t('sibPrev'))}"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M7 1L3 5l4 4"/></svg></button><button type="button" data-sib="1" aria-label="${esc(t('sibNext'))}"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1l4 4-4 4"/></svg></button></div>
          </div>
          <ul class="pd-sib__list">${groups.map((g, i) => {
            const here = g === mine;
            const lead = leadOf(g);
            return `<li><a class="pd-sib__item${here ? ' is-here' : ''}${g.every((x) => x.status === 'soldout') ? ' is-sold' : ''}" href="/product/?id=${encodeURIComponent(lead.id)}" data-species="${esc(speciesOf(lead))}"${here ? ' aria-current="true"' : ''} title="${esc(speciesName(lead, lang))}">
              <span class="pd-sib__img">${lead.image ? `<img src="${esc(lead.image)}" alt="" loading="lazy">` : ''}</span>
              <span class="pd-sib__name">${esc(names[i])}</span>
            </a></li>`;
          }).join('')}</ul>
          <div class="pd-sib__bar" aria-hidden="true" hidden><i></i></div>
        </nav>`;
    }
    if (mine.length > 1) {
      html += `<div class="pd-pick" role="group" aria-label="${esc(t('pickSpecimen'))}">
          <p class="pd-pick__label">${esc(t('pickSpecimen'))}</p>
          <div class="pd-pick__list">${mine.map((x) => {
            const here = x.id === p.id;
            const sold = x.status === 'soldout';
            return `<a class="pd-pick__opt${here ? ' is-here' : ''}${sold ? ' is-sold' : ''}" href="/product/?id=${encodeURIComponent(x.id)}"${here ? ' aria-current="page"' : ''} title="${esc(S.nameOf(x, lang))}${sold ? ` · ${esc(t('soldOut'))}` : ''}">${esc(tagOf(x, lang) || speciesName(x, lang))}</a>`;
          }).join('')}</div>
        </div>`;
    }
    return html;
  };

  /* 줄이 칸보다 길 때 (사장님 지시 2026-12-29 '가지수가 많아지면 짤리는데' · 시안 B '한 줄 + 화살표')
     PC: 칸이 반쯤 잘리지 않게 딱 맞는 개수(--n)만 보이고 ‹ › 로 한 화면씩 · 모바일: 밀기만 (화살표 · 위치 선을 보일지는 사이트마다 style.css)
     지금 식물이 안 보이면 보이는 곳으로 — 이 줄에서 다른 식물을 눌러 넘어가도 보던 자리 그대로 */
  const sibParts = (nav) => {
    const list = nav.querySelector('.pd-sib__list');
    const items = [...list.children];
    const step = items.length > 1 ? items[1].offsetLeft - items[0].offsetLeft : 1;
    return { list, items, step, max: list.scrollWidth - list.clientWidth };
  };
  const sibSync = (nav) => {
    const { list, max } = sibParts(nav);
    const over = max > 4;
    nav.classList.toggle('is-over', over);
    nav.querySelector('.pd-sib__arr').hidden = !over;
    nav.querySelector('.pd-sib__bar').hidden = !over;
    if (!over) return;
    const [prev, next] = nav.querySelectorAll('[data-sib]');
    prev.disabled = list.scrollLeft < 4;
    next.disabled = list.scrollLeft > max - 4;
    const bar = nav.querySelector('.pd-sib__bar i');
    bar.style.width = `${(list.clientWidth / list.scrollWidth) * 100}%`;
    bar.style.left = `${(list.scrollLeft / list.scrollWidth) * 100}%`;
  };
  const sibTo = (nav, first, smooth) => {
    const { list, items, max } = sibParts(nav);
    const el = items[Math.max(0, Math.min(items.length - 1, first))];
    const left = Math.max(0, Math.min(max, el.offsetLeft - items[0].offsetLeft));
    list.scrollTo({ left, behavior: smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' });
  };
  const sibReveal = (nav, smooth) => {
    const { list, items, step, max } = sibParts(nav);
    const i = items.findIndex((li) => li.querySelector('.is-here'));
    if (i < 0 || max <= 4) return;
    const x = items[i].offsetLeft - items[0].offsetLeft;
    const room = list.clientWidth - parseFloat(getComputedStyle(list).paddingRight);
    if (x >= list.scrollLeft - 4 && x + items[i].offsetWidth <= list.scrollLeft + room + 4) return;   // 이미 다 보임
    sibTo(nav, i - Math.floor((Math.round(room / step) - 1) / 2), smooth);
  };
  const setupSib = () => {
    const nav = main.querySelector('.pd-sib--row');
    if (!nav) return;
    const { list } = sibParts(nav);
    let w = 0;
    const fit = () => {
      if (!list.clientWidth || list.clientWidth === w) return;
      const first = !w;
      w = list.clientWidth;
      nav.style.setProperty('--n', String(Math.max(3, Math.floor((nav.clientWidth + 8) / 98))));   // 칸 최소 90px + 사이 8px
      if (first) sibReveal(nav, false); else sibTo(nav, Math.round(list.scrollLeft / sibParts(nav).step), false);
      sibSync(nav);
    };
    fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe(list);
    list.addEventListener('scroll', () => sibSync(nav), { passive: true });
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sib]');
      if (!b) return;
      const { step } = sibParts(nav);
      const page = Math.max(1, Math.round((list.clientWidth + 4) / step));
      sibTo(nav, Math.round(list.scrollLeft / step) + Number(b.dataset.sib) * page, true);
    });
  };

  /* ---------- 사진 (첫 장 = 목록 썸네일 · 아래 그라데이션) ----------
     slide: 옆으로 넘기기 — 6초마다 저절로 (메인 화면처럼) · 사진 위 점: 지금 사진은 진하게 · 점을 누르면 그 사진 · 모바일은 밀어서 · 키보드 ← → · 트랙패드
            모든 사진이 같은 틀 (모바일: 1:1 · 대표 사진이 3:4 인 사이트(MAIN_TALL)면 3:4 — 1:1 · 가로 사진은 잘리지 않게 가로 가득 놓고
            위아래는 흰 배경 (사진 배경도 흰색이라 이어져 보임)) · 넘길 때 높이가 안 바뀜
     stack: 세로로 이어 붙이기 (가로 사진은 제 비율) */
  /* 사진 배경 처리 (둘째 장부터)
     · PC (stack, 세로로 이어 붙임): 모두 같은 회색 톤 — 사진끼리 경계 없이 이어지게
     · 모바일 (slide, 한 장씩): 기본은 회색 톤 · 주소 끝 #white = 흰 배경 그대로 · #grad = 첫 장처럼 흰 배경 + 아래 그라데이션
       (예: …/staurogyne-subglabra-3.jpg?v=5#white · …/ficus-murung-raya-2.jpg?v=2#grad)
     틀과 비율이 다른 사진은 가운데를 잘라 보임 — 주소 끝 #y84 = 위에서 84% 지점 기준으로 위아래를 자름 · #x20 = 왼쪽에서 20% 지점 기준으로 양옆을 자름
       (0 = 맨 위 / 맨 왼쪽 · 50 = 가운데 · 100 = 맨 아래 / 맨 오른쪽 — 피사체가 가운데가 아닌 사진용)
       #x 는 모바일 3:4 틀에 정사각 사진을 채울 때 (사장님 지시 2026-12-28 · 시안 A — 모바일 상세 사진은 모두 3:4 · 정사각 사진은 양옆을 잘라 채움) · PC 1:1 틀에서는 영향 없음 */
  /* 주소 끝 표시는 여러 개 붙일 수 있음 (예: …-2.jpg?v=1#tall#grad)
     #tall = 이 사진은 세로 3:4 틀 (PC · 사장님 지시 2026-12-14 — 이번 부케팔란드라처럼 모든 사진을 3:4 로 올릴 때)
             모바일(옆으로 넘김)은 모든 사진이 #tall 일 때만 3:4 틀 (넘길 때 높이가 안 바뀌게) */
  const MARKS_RE = /(#(?:white|grad|tall|[xy]\d{1,3}))+$/;
  const marksOf = (raw) => ((String(raw).match(MARKS_RE) || [''])[0]).split('#').filter(Boolean);
  const isTall = (raw) => marksOf(raw).includes('tall');
  const figureHtml = (raw, i, name, lazy, solo) => {
    const marks = marksOf(raw);
    const mark = marks.find((m) => m === 'white' || m === 'grad') || '';   // 배경 처리 표시
    const src = String(raw).replace(MARKS_RE, '');
    const at = (axis) => { const m = marks.find((x) => x[0] === axis && /^\d+$/.test(x.slice(1))); return m ? Math.min(100, Number(m.slice(1))) : null; };
    const posX = at('x');   // #x20 → 양옆을 자를 때 기준 (모바일 3:4 틀 · 정사각 사진)
    const posY = at('y');   // #y84 → 위아래를 자를 때 기준
    let cls = '';
    if (p.plain) cls = ' is-plain';
    else if (!i) cls = '';
    else if (GALLERY === 'stack') cls = ' is-tone';
    else if (mark === 'white') cls = ' is-plain';
    else if (mark === 'grad') cls = '';
    else cls = ' is-tone';
    if ((!i && MAIN_TALL) || ((GALLERY === 'stack' || solo) && marks.includes('tall'))) cls += ' is-main';   // 3:4 틀 (style.css .pd__img.is-main) — PC: 대표 사진 + #tall 사진 · 모바일은 아래 is-tall · 사진이 한 장(solo)이면 모바일도 #tall 이면 3:4 (소네릴라 에렉타 · 2026-12-15)
    return `<figure class="pd__img${cls}"><img src="${esc(src)}" alt="${i ? '' : esc(name)}" width="750" height="1000"${posX === null && posY === null ? '' : ` style="object-position: ${posX === null ? 50 : posX}% ${posY === null ? 50 : posY}%"`}${i && lazy ? ' loading="lazy"' : ''}></figure>`;
  };
  const mediaHtml = (images, name) => {
    if (GALLERY !== 'slide' || images.length < 2) {
      /* PC (stack): 사진 옆 세로 점 — 지금 보고 있는 사진 · 누르면 그 사진으로 (setupStackDots) */
      const vdots = GALLERY === 'stack' && images.length > 1
        ? `<nav class="pd-vdots" data-vdots aria-label="${esc(t('galPick'))}"><div class="pd-vdots__list">${images.map((_, i) => `<button class="pd-vdot${i ? '' : ' is-active'}" type="button" data-vdot="${i}" aria-label="${esc(t('galGo', { n: i + 1, total: images.length }))}" aria-current="${i ? 'false' : 'true'}"></button>`).join('')}</div></nav>`
        : '';
      return `<div class="pd__media">${images.map((src, i) => figureHtml(src, i, name, true, images.length < 2)).join('')}${vdots}</div>`;
    }
    return `<div class="pd__media is-slide${MAIN_TALL || images.every(isTall) ? ' is-tall' : ''}" data-gal>
        <div class="pd-gal">
          <div class="pd-gal__track" data-gal-track tabindex="0" role="group" aria-roledescription="carousel" aria-label="${esc(t('galLabel', { n: images.length }))}">${images.map((src, i) => figureHtml(src, i, name, false)).join('')}</div>
          <div class="pd-gal__dots" role="group" aria-label="${esc(t('galPick'))}">${images.map((_, i) => `<button class="pd-dot${i ? '' : ' is-active'}" type="button" data-gal-bar="${i}" aria-label="${esc(t('galGo', { n: i + 1, total: images.length }))}" aria-current="${i ? 'false' : 'true'}"><span class="pd-dot__timer"></span></button>`).join('')}</div>
        </div>
      </div>`;
  };
  /* ---------- 원산지 지도 (사장님 지시 2026-12-17) — 이름 · 학명 · 가격 줄 오른쪽에 원산지 모양(섬 · 나라 · 지역)만 녹색으로 (위치 점 · 지명 없음)
     상품의 origin_map = { shape: 'borneo' } (supabase/web40) · 모양은 assets/maps/<shape>.json (Natural Earth 50m 를 그린 것 · tools 는 CLAUDE.md)
     모양을 처음 볼 때 한 번만 읽고 기억 · 못 읽으면 지도 칸을 뺌 · 세로로 긴 모양(태국 등)은 같은 높이 안에서 좁게 */
  const MAPS = {};
  const loadMap = (shape) => (MAPS[shape] = MAPS[shape] || fetch(`/assets/maps/${encodeURIComponent(shape)}.json?v=2`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  const SHOW_MAP = window.PM_ORIGIN_MAP !== false;   // 사이트마다 layout.js — PC 는 보임 · 모바일은 지도 없음 (사장님 지시 2026-12-18)
  const mapHtml = () => (SHOW_MAP && p && p.originMap ? '<figure class="pd-map" data-pd-map><span class="pd-map__box" data-pd-map-box></span></figure>' : '');
  const fillMap = (lang) => {
    const fig = main.querySelector('[data-pd-map]');
    if (!fig || !p.originMap) return;
    const id = p.id;
    loadMap(p.originMap.shape).then((m) => {
      if (!p || p.id !== id || !fig.isConnected) return;
      if (!m || !m.d) { fig.closest('.pd__head').classList.remove('has-map'); fig.remove(); return; }
      const box = fig.querySelector('[data-pd-map-box]');
      box.style.aspectRatio = `${m.w} / ${m.h}`;
      box.style.width = `${Math.round((100 * m.w) / Math.max(m.w, m.h))}%`;
      const label = `${t('mapLabel')}${S.textOf(p.origin, lang) ? `: ${S.textOf(p.origin, lang)}` : ''}`;
      box.innerHTML = `<svg viewBox="0 0 ${m.w} ${m.h}" role="img" aria-label="${esc(label)}"><path class="pd-map__land" d="${m.d}"/></svg>`;
    });
  };
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* 자동 넘김: 메인 화면 슬라이드처럼 6초마다 다음 사진 · 마지막 다음은 다시 첫 장 (되감지 않고 계속 앞으로)
     넘어가는 움직임도 메인과 같게 (1.1초 · 천천히 출발 → 천천히 멈춤)
     화면을 위아래로 스크롤하거나 마우스를 올려도 계속 넘어감 (메인과 같게)
     잠깐 멈추는 때는 손가락으로 사진을 옆으로 미는 동안 · 다른 탭을 볼 때 · '동작 줄이기' 설정뿐
     직접 넘기면 (점 · 키보드 · 밀기) 그때부터 다시 6초 */
  const GAL_INTERVAL = 6000;   // 한 장이 머무는 시간 6초 (사장님 지시 2026-12-27 · 예전 3초) — 넘어가는 움직임은 GAL_SPEED
  const GAL_SPEED = 1100;
  const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);   // = cubic-bezier(.65, 0, .35, 1) (메인 슬라이드와 같은 곡선)
  let galStop = () => {};
  let galStep = null;   // 키보드 ← → 용
  /* PC (stack) 세로 점: 화면(메뉴 아래) 가운데를 지나고 있는 사진을 표시 · 점을 누르면 그 사진이 메뉴 바로 아래로 */
  let vdotsOff = () => {};
  const setupStackDots = () => {
    vdotsOff();
    vdotsOff = () => {};
    const media = main.querySelector('.pd__media:not(.is-slide)');
    const nav = media && media.querySelector('[data-vdots]');
    if (!nav) return;
    const figs = [...media.querySelectorAll(':scope > .pd__img')];
    const dots = [...nav.querySelectorAll('[data-vdot]')];
    const gnbH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gnb-h')) || 96;
    let cur = 0;
    const mark = () => {
      const mid = (innerHeight + gnbH()) / 2;
      let k = 0;
      figs.forEach((f, i) => { if (f.getBoundingClientRect().top <= mid) k = i; });
      if (k === cur) return;
      cur = k;
      dots.forEach((d, i) => { d.classList.toggle('is-active', i === k); d.setAttribute('aria-current', i === k ? 'true' : 'false'); });
    };
    let raf = 0;
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; mark(); }); };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    nav.addEventListener('click', (e) => {
      const d = e.target.closest('[data-vdot]');
      if (!d) return;
      const k = Number(d.dataset.vdot);
      const top = k ? figs[k].getBoundingClientRect().top + scrollY - gnbH() : 0;
      scrollTo({ top, behavior: reduceMotion() ? 'auto' : 'smooth' });
    });
    vdotsOff = () => { removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); };
    mark();
  };
  const setupGallery = () => {
    galStop();
    galStop = () => {};
    galStep = null;
    const gal = main.querySelector('[data-gal]');
    if (!gal) return;
    const track = gal.querySelector('[data-gal-track]');
    const n = track.children.length;
    const bars = [...gal.querySelectorAll('[data-gal-bar]')];
    gal.style.setProperty('--interval', `${GAL_INTERVAL}ms`);   // 점마다 보이지 않는 6초 타이머 (style.css .pd-dot__timer)
    /* 마지막 → 첫 장으로 이어지게 첫 장 복사본을 맨 뒤에 (도착하면 진짜 첫 장으로 조용히 바꿈) */
    const clone = track.children[0].cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    clone.querySelector('img').alt = '';
    track.appendChild(clone);

    const w = () => Math.max(1, track.clientWidth);
    const idx = () => Math.round(track.scrollLeft / w());
    let active = 0;
    const activate = (k) => {   // 점 k 를 진하게 + 6초 타이머 처음부터
      active = k;
      bars.forEach((b) => { b.classList.remove('is-active'); b.setAttribute('aria-current', 'false'); });
      void bars[k].offsetWidth;
      bars[k].classList.add('is-active');
      bars[k].setAttribute('aria-current', 'true');
    };
    const jump = (i) => { track.style.scrollSnapType = 'none'; track.scrollLeft = i * w(); track.style.scrollSnapType = ''; };
    const settle = () => { if (idx() >= n) jump(idx() - n); };
    let raf = 0;
    let moving = false;
    const animateTo = (to) => {
      const from = track.scrollLeft;
      const dest = to * w();
      if (reduceMotion() || Math.abs(dest - from) < 1) { jump(to); settle(); return; }
      moving = true;
      track.style.scrollSnapType = 'none';
      const t0 = performance.now();
      const frame = (now) => {
        const k = Math.min(1, (now - t0) / GAL_SPEED);
        track.scrollLeft = from + (dest - from) * easeInOut(k);
        if (k < 1) { raf = requestAnimationFrame(frame); return; }
        moving = false;
        track.style.scrollSnapType = '';
        settle();
      };
      raf = requestAnimationFrame(frame);
    };
    const step = (dir) => {
      if (moving) return;
      let cur = idx();
      if (cur >= n) { jump(cur - n); cur -= n; }
      let to = cur + dir;
      if (to < 0) { jump(n); to = n - 1; }   // 첫 장에서 뒤로: 복사본(= 첫 장) 자리로 옮긴 뒤 마지막 장으로
      animateTo(to);
      activate(to % n);
    };
    galStep = step;

    /* 멈춤: 타이머를 멈추면 다음 사진으로도 안 넘어감 ('동작 줄이기' 설정이면 style.css 가 타이머를 꺼서 저절로 넘어가지 않음) */
    let fingerDown = false;
    let swiping = false;   // 손가락으로 옆으로 미는 중 (위아래 스크롤은 해당 없음)
    let focused = false;
    const syncPause = () => gal.classList.toggle('is-paused', swiping || focused || document.hidden);
    bars.forEach((b, k) => {
      b.querySelector('.pd-dot__timer').addEventListener('animationend', () => { if (b.classList.contains('is-active') && !moving) step(1); });
      b.addEventListener('click', () => {
        if (moving || k === active) return;
        let cur = idx();
        if (cur >= n) { jump(cur - n); cur -= n; }
        animateTo(k);
        activate(k);
      });
    });
    /* 손가락으로 옆으로 밀기 (화면이 손을 따라오는 기본 스크롤) → 멈추면 그 사진의 점부터 다시 6초
       사진 위에서 위아래로 스크롤하는 것은 사진 넘김에 영향 없음 */
    let endTimer = 0;
    track.addEventListener('scroll', () => {
      if (moving) return;
      if (fingerDown && !swiping) { swiping = true; syncPause(); }
      clearTimeout(endTimer);
      endTimer = setTimeout(() => {
        if (fingerDown) return;
        settle();
        const k = idx() % n;
        if (k !== active) activate(k);
        if (swiping) { swiping = false; syncPause(); }
      }, 160);
    }, { passive: true });
    track.addEventListener('touchstart', () => { fingerDown = true; }, { passive: true });
    const lift = () => {
      fingerDown = false;
      if (!swiping) return;
      clearTimeout(endTimer);   // 손을 뗀 뒤 제자리에 붙는 움직임이 끝나면 정리 (위 scroll → 160ms)
      endTimer = setTimeout(() => { settle(); const k = idx() % n; if (k !== active) activate(k); swiping = false; syncPause(); }, 400);
    };
    track.addEventListener('touchend', lift, { passive: true });
    track.addEventListener('touchcancel', lift, { passive: true });
    gal.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) { focused = true; syncPause(); } });   // 키보드(Tab)로 점에 왔을 때만
    gal.addEventListener('focusout', () => { focused = false; syncPause(); });
    document.addEventListener('visibilitychange', syncPause);
    galStop = () => {
      clearTimeout(endTimer);
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', syncPause);
    };
    syncPause();
  };
  /* 키보드 ← → 로 사진 넘기기 (입력 칸에 있을 때는 그대로) */
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (!galStep) return;
    e.preventDefault();
    galStep(e.key === 'ArrowRight' ? 1 : -1);
  });

  /* 구매하기: 장바구니에 담긴 식물이 있으면 장바구니 + 이 상품을 함께 결제 (checkout.js ?from=cart&add=), 없으면 이 상품만
     누르는 순간 다시 정함 (이 페이지에서 '장바구니에 담기'를 먼저 눌렀을 수도 있어서 — 아래 click) */
  const buyHref = () => {
    const C = window.PM_CART;
    /* 장바구니와 함께 결제 — 단, 프리오더 상품이거나 장바구니에 프리오더(또는 반대로 일반) 상품이 섞이면 이 상품만 따로 (프리오더는 따로 주문) */
    const along = C && C.orderable().length && !S.isPre(p) && !C.orderable().some((x) => S.isPre(x.p));
    return along
      ? `/checkout/?from=cart&add=${encodeURIComponent(p.id)}&qty=${qty}`
      : `/checkout/?id=${encodeURIComponent(p.id)}&qty=${qty}`;
  };
  const pcs = (n) => t('pieces', { n });

  /* keepField: 숫자를 직접 입력하는 중에는 입력 칸은 그대로 두고 금액만 바꿈 */
  const update = (keepField) => {
    const field = main.querySelector('[data-qty-field]');
    if (field.tagName === 'INPUT') { if (!keepField) field.value = qty; } else field.textContent = qty;
    main.querySelector('[data-total]').textContent = S.money(p.price, null, qty);
    main.querySelector('[data-pcs]').textContent = pcs(qty);
    const down = main.querySelector('[data-step="-1"]');
    const up = main.querySelector('[data-step="1"]');
    if (down) down.disabled = qty <= 1;   // 한 개체뿐인 식물은 +/− 버튼·입력 없이 수량 1
    if (up) up.disabled = qty >= max;
    main.querySelector('[data-buy]').href = buyHref();
    const add = main.querySelector('[data-cart-add]');
    if (add) add.dataset.qty = qty;
  };


  /* ---------- 재입고 알림 (사장님 지시 2026-12-14 · supabase/web36_restock.sql) ----------
     품절 상품: [품절] 옆 [재입고 알림 신청] → 이메일 + 개인정보 동의 → 결제 서버 action=restock_sub
     다시 판매 중이 되면 서버가 메일을 한 번 보냄 (DB 트리거) · 신청 취소용 token 은 이 기기에만 (localStorage pm-restock)
     로그인한 회원은 이메일을 채워 두고, 다른 기기에서도 신청 상태 · 취소가 이어짐 */
  const RS_KEY = 'pm-restock';
  const rsLocal = () => { try { return JSON.parse(localStorage.getItem(RS_KEY) || '{}') || {}; } catch (e) { return {}; } };
  const rsSave = (id, v) => {
    try {
      const all = rsLocal();
      if (v) all[id] = v; else delete all[id];
      localStorage.setItem(RS_KEY, JSON.stringify(all));
    } catch (e) { /* 저장 못 해도 신청은 됨 */ }
  };
  const rsState = {};   // 상품 id → { pending, email } (서버에서 확인한 상태)
  let rsOpen = false;
  const rsSite = () => (/^m\./.test(location.hostname) ? 'm' : 'pc');
  /* 회원(로그인해 둔 기기)이면 로그인 토큰을 함께 보냄 → 신청이 계정에 이어져 마이페이지 › 재입고 알림에 보임
     상품 화면에는 auth.js 가 없어 shop.js loadAuth 로 늦게 불러옴 (비회원은 아무것도 받지 않음) */
  const rsAuth = () => (S.loadAuth ? S.loadAuth() : Promise.resolve(window.PM_AUTH || null));
  const rsToken = async () => {
    const A = await rsAuth();
    if (!A || !A.available()) return null;
    try { await A.ready; return await A.accessToken(); } catch (e) { return null; }
  };
  /* 관심 상품 (사장님 지시 2026-12-22): 버튼 아래 가운데 한 줄 '♡ 관심 상품에 담기' → 담으면 '♥ 관심 상품에 담았습니다 · 보기'
     (모바일은 버튼 막대가 화면 아래에 붙어 있어 총 금액 아래에 보임) · 담기/빼기는 shop.js PM_WISH 가 [data-wish] 를 보고 처리
     관심 상품은 상품 화면에서만 담음 — 목록 카드에는 ♡ 없음 (사장님 지시 2026-12-22) */
  const wishHtml = () => {
    const W = window.PM_WISH;
    if (!W || !p) return '';
    W.start();   // 로그인해 둔 기기면 회원 목록을 불러옴 (비회원은 이 기기 목록)
    const on = W.has(p.id);
    return `
        <p class="pd-wish${on ? ' is-on' : ''}" data-wish-box>
          <button class="pd-wish__btn${on ? ' is-on' : ''}" type="button" data-wish="${esc(p.id)}" aria-pressed="${on}">${S.HEART}<span class="pd-wish__add">${esc(t('wishAdd'))}</span><span class="pd-wish__done">${esc(t('wishDone'))}</span></button>
          <a class="pd-wish__view" href="/account/#wish">${esc(t('wishView'))}</a>
        </p>`;
  };
  /* 공유하기 (사장님 지시 2026-12-23): 관심 상품 줄 옆 — 보내는 주소는 공유 미리보기 페이지 https://plantmatter.kr/p/<id>/
     (카톡 · 인스타 · 문자 미리보기에 이 상품 사진 · 이름 · tools/make_share_pages.py 가 만듦 · 사람이 열면 바로 이 상품 화면, 휴대폰은 모바일 사이트)
     휴대폰 · 태블릿 = 기기 공유 창 · PC = 링크 복사 + 알림 · 영어 · 일본어 화면에서 보내면 받는 쪽도 같은 언어 (?lang=) */
  const SHARE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M8 11H6.5a1.5 1.5 0 0 0-1.5 1.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>';
  const shareUrl = (lang) => `https://plantmatter.kr/p/${encodeURIComponent(p.id)}/${lang && lang !== 'ko' ? `?lang=${lang}` : ''}`;
  const SHARE_ON = false;   // [공유하기] 버튼 — 사장님 지시 2026-12-23 '우선은 지워두자' (true 로 바꾸면 다시 보임 · 공유 미리보기 페이지 /p/<id>/ 는 그대로 둠)
  const actsHtml = () => (!SHARE_ON ? wishHtml() : `
        <div class="pd-acts">${wishHtml()}
          <button class="pd-share" type="button" data-share>${SHARE_ICON}<span>${esc(t('shareBtn'))}</span></button>
        </div>`);
  const copyText = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    const ta = document.createElement('textarea');   // 예전 브라우저 · 권한 없을 때
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove();
    return ok;
  };
  const shareNow = async () => {
    if (!p) return;
    const lang = PM.getLang();
    const url = shareUrl(lang);
    const touch = window.matchMedia('(hover: none), (pointer: coarse)').matches;
    if (touch && navigator.share) {
      try { await navigator.share({ title: `${S.nameOf(p, lang)} — PLANT MATTER`, url }); return; } catch (e) {
        if (e && e.name === 'AbortError') return;   // 공유 창을 닫음
      }
    }
    const ok = await copyText(url);
    if (PM.toast) PM.toast(ok ? t('shareCopied') : `${t('shareFail')} ${url}`);
  };
  const restockHtml = () => `
        <div class="pd-rs" data-rs hidden>
          <p class="pd-rs__title">${esc(t('rsTitle'))}</p>
          <form class="pd-rs__form" data-rs-form novalidate>
            <p class="pd-rs__text">${esc(t('rsText'))}</p>
            <div class="pd-rs__row">
              <input class="pd-rs__input" type="email" name="email" autocomplete="email" inputmode="email" maxlength="200" placeholder="${esc(t('rsEmail'))}" aria-label="${esc(t('rsEmail'))}">
              <button class="btn-line pd-rs__go" type="submit">${esc(t('rsGo'))}</button>
            </div>
            <div class="agree__row pd-rs__agree">
              <label class="check"><input type="checkbox" name="agree"><span class="check__box" aria-hidden="true"></span><span>${esc(t('rsAgree'))}</span></label>
              <button class="agree__view" type="button" data-rs-view aria-expanded="false">${esc(t('view'))}</button>
              <p class="agree__text" data-rs-terms hidden>${esc(t('rsAgreeText'))}</p>
              <a class="agree__text agree__full" href="/privacy/" target="_blank" rel="noopener" data-rs-terms hidden>${esc(t('privacyFull'))}</a>
            </div>
            <p class="pd-rs__err" role="alert"></p>
          </form>
          <div class="pd-rs__done" data-rs-done hidden>
            <p class="pd-rs__text" data-rs-done-text></p>
            <button class="pd-rs__cancel" type="button" data-rs-cancel>${esc(t('rsCancel'))}</button>
          </div>
        </div>`;
  /* 좁은 화면 버튼 이름 (사장님 지시 2026-12-23 · 시안 B) — 갤럭시 폴드 접은 화면 · 일본어 등에서 [장바구니에 담기]가 두 줄로 나뉘면
     그 버튼만 짧은 이름(i18n '…Short' · 장바구니 · 재입고 알림 · カート …), 그래도 넘치면 글자 사이 · 옆 여백만 조금 줄임(.is-tight) — 넓은 화면은 그대로 */
  const lbl = (key) => ` data-full="${esc(key)}"`;
  const lineCount = (el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; };
  const fitBtn = (el) => {
    const key = el.dataset.full;
    el.classList.remove('is-tight');
    el.textContent = t(key);
    if (lineCount(el) < 2) return;   // 한 줄이면 그대로 (화면에 안 보일 때도 0)
    const sk = `${key}Short`;
    if (t(sk) !== sk) el.textContent = t(sk);   // 짧은 이름이 없는 말(SOLD OUT)은 그대로
    if (lineCount(el) > 1) el.classList.add('is-tight');
  };
  const setLabel = (el, key) => { el.dataset.full = key; fitBtn(el); };
  const fitCta = () => main.querySelectorAll('.pd__cta [data-full]').forEach(fitBtn);
  let fitRaf = 0;
  addEventListener('resize', () => { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fitCta); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitCta);   // 글꼴이 늦게 오면 폭이 달라져 다시 맞춤

  /* 상태에 맞게 버튼 글자 · 칸 보이기 */
  const paintRestock = () => {
    const box = main.querySelector('[data-rs]');
    if (!box || !p) return;
    const st = rsState[p.id] || {};
    const on = Boolean(st.pending);
    const openBtn = main.querySelector('[data-rs-open]');
    if (openBtn) {
      setLabel(openBtn, on ? 'rsBtnOn' : 'rsBtn');
      openBtn.classList.toggle('is-on', on);
      openBtn.setAttribute('aria-expanded', String(rsOpen));
    }
    box.hidden = !rsOpen;
    box.querySelector('[data-rs-form]').hidden = on;
    box.querySelector('[data-rs-done]').hidden = !on;
    if (on) box.querySelector('[data-rs-done-text]').textContent = t(st.member ? 'rsDoneMember' : 'rsDone', { email: st.email || '' });   // 회원 = 마이페이지 › 재입고 알림에도
  };
  /* 메일의 '재입고 알림 그만 받기' 링크 (…/product/?id=…&rs_off=token · shop-payment mailRestock · 사장님 지시 2026-12-22 반복 알림)
     → 그 신청을 지우고 주소에서 rs_off 를 뺌 (다시 열어도 또 지우지 않게) */
  (() => {
    const q = new URLSearchParams(location.search);
    const token = q.get('rs_off');
    const id = q.get('id');
    if (!token || !id) return;
    q.delete('rs_off');
    history.replaceState(history.state, '', `${location.pathname}?${q.toString()}${location.hash}`);
    if (!/^[a-f0-9]{36}$/.test(token)) return;
    S.payCall({ action: 'restock_unsub', id, token }).then((r) => {
      if (!r || !r.ok) { PM.toast(t('rsErr')); return; }
      rsSave(id, null);
      rsState[id] = { pending: false };
      if (p && p.id === id) paintRestock();
      PM.toast(t('rsOff'));
    }).catch(() => PM.toast(t('rsErr')));
  })();
  const setupRestock = () => {
    if (!main.querySelector('[data-rs]') || !p) return;
    const id = p.id;
    paintRestock();
    /* 회원이면 이메일 채우기 */
    rsAuth().then((A) => (A && A.available() ? A.ready : null)).then((u) => {
      const input = main.querySelector('[data-rs-form] input[name="email"]');
      if (u && u.email && input && !input.value && p && p.id === id) input.value = u.email;
    }).catch(() => {});
    if (rsState[id]) return;
    const local = rsLocal()[id];
    (async () => {
      const auth = await rsToken();
      if (!local && !auth) { rsState[id] = { pending: false }; return; }
      const r = await S.payCall({ action: 'restock_state', id, token: local && local.token }, auth).catch(() => null);
      if (!r || !r.ok) return;
      rsState[id] = { pending: Boolean(r.data.pending), email: r.data.email || '', member: Boolean(auth) };
      if (!r.data.pending && local) rsSave(id, null);   // 이미 보냈거나 취소됨
      if (p && p.id === id) paintRestock();
    })();
  };
  main.addEventListener('click', async (e) => {
    if (e.target.closest('[data-rs-open]')) {
      rsOpen = !rsOpen;
      paintRestock();
      if (rsOpen) {
        const box = main.querySelector('[data-rs]');
        const input = box.querySelector('input[name="email"]');
        if (input && !box.querySelector('[data-rs-form]').hidden) input.focus({ preventScroll: true });
        box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
      }
      return;
    }
    const view = e.target.closest('[data-rs-view]');
    if (view) {
      const open = view.getAttribute('aria-expanded') !== 'true';
      view.setAttribute('aria-expanded', String(open));
      main.querySelectorAll('[data-rs-terms]').forEach((x) => { x.hidden = !open; });
      return;
    }
    const cancel = e.target.closest('[data-rs-cancel]');
    if (cancel && p) {
      const id = p.id;
      cancel.disabled = true;
      const local = rsLocal()[id];
      const r = await S.payCall({ action: 'restock_unsub', id, token: local && local.token }, await rsToken()).catch(() => null);
      cancel.disabled = false;
      if (!r || !r.ok) { PM.toast(t('rsErr')); return; }
      rsSave(id, null);
      rsState[id] = { pending: false };
      if (p && p.id === id) paintRestock();
      PM.toast(t('rsCanceled'));
    }
  });
  main.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-rs-form]');
    if (!form || !p) return;
    e.preventDefault();
    const id = p.id;
    const err = form.querySelector('.pd-rs__err');
    const email = form.email.value.trim();
    err.textContent = '';
    form.classList.remove('is-invalid');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = t('rsErrEmail'); form.email.focus(); return; }
    if (!form.agree.checked) { err.textContent = t('rsErrAgree'); return; }
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    const tok = await rsToken();
    const r = await S.payCall({ action: 'restock_sub', id, email, agree: true, lang: PM.getLang(), site: rsSite() }, tok).catch(() => null);
    btn.disabled = false;
    if (!r || !r.ok) {
      const code = r && r.data && r.data.error;
      err.textContent = t(code === 'rate' ? 'rsErrRate' : code === 'available' ? 'rsErrAvail' : code === 'invalid' && (r.data.fields || []).includes('email') ? 'rsErrEmail' : 'rsErr');
      return;
    }
    if (r.data.token) rsSave(id, { token: r.data.token });
    rsState[id] = { pending: true, email: r.data.email || email, member: Boolean(tok) };
    if (p && p.id === id) paintRestock();
  });

  /* 검색엔진에 알리는 이 상품의 대표 주소 · 소개 (사장님 지시 2026-12-31 '검색 등록') — 상품마다 다른 주소로 알려야 하나씩 검색됨
     한국어 · 영어 = https://plantmatter.kr/product/<id>/ (tools/make_share_pages.py 가 만든 페이지) · 일본어 = /ja/product/?id=<id> · 모바일도 PC 주소를 대표로
     product/index.html 에는 대표 주소를 적어 두지 않음 (모든 상품이 같은 HTML 이라 여기서 하나만 넣음) */
  const SITE = 'https://plantmatter.kr';
  const headLink = (rel, attr, value, href) => {
    let el = document.head.querySelector(`link[rel="${rel}"]${attr ? `[${attr}="${value}"]` : ''}`);
    if (!el) { el = document.createElement('link'); el.rel = rel; if (attr) el.setAttribute(attr, value); document.head.appendChild(el); }
    if (el.getAttribute('href') !== href) el.setAttribute('href', href);
  };
  const seoHead = (lang, desc) => {
    const id = encodeURIComponent(p.id);
    const base = `${SITE}/product/${id}/`;
    const ja = `${SITE}/ja/product/?id=${id}`;
    headLink('canonical', '', '', /^\/ja\//.test(location.pathname) ? ja : base);
    if (rsSite() === 'pc') {
      ['ko', 'en', 'x-default'].forEach((l) => headLink('alternate', 'hreflang', l, base));
      headLink('alternate', 'hreflang', 'ja', ja);
      headLink('alternate', 'media', 'only screen and (max-width: 640px)', `https://m.plantmatter.kr/product/?id=${id}`);
    }
    const text = String(desc || '').replace(/\s+/g, ' ').trim();
    const meta = document.head.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', text ? (text.length > 150 ? `${text.slice(0, 149)}…` : text) : [S.textOf(p.name, lang), p.sub, 'PLANT MATTER'].filter(Boolean).join(' — '));
  };

  const render = () => {
    const lang = PM.getLang();
    if (!p) {
      if (window.PM_PID && main.children.length) return;   // 상품을 못 읽었으면 페이지에 적혀 있는 내용 그대로
      document.title = 'PLANT MATTER';
      main.innerHTML = `<div class="pd-none"><p>${esc(t('notFound'))}</p><a class="btn-line" href="/plant/">${esc(t('backToList'))}</a></div>`;
      crumb.hidden = true;
      return;
    }
    const name = S.nameOf(p, lang);
    const cat = S.category(p.category);
    const col = S.groupOf(p);   // COLLABORATION · PRODUCT · MATTER 제품
    const sold = p.status === 'soldout';
    const canBuy = !sold && p.price != null;
    const images = (p.images && p.images.length ? p.images : [p.image]).filter(Boolean);
    const desc = p.desc && (p.desc[lang] || p.desc.ko);
    document.title = `${name}${p.sub ? ` ${p.sub}` : ''} — PLANT MATTER`;
    seoHead(lang, desc);

    main.innerHTML = `
      ${mediaHtml(images, name)}
      <div class="pd__info"><div class="pd__inner">
        <div class="pd__head${p.originMap ? ' has-map' : ''}"><div class="pd__head-text">
        <h1 class="pd__name">${S.nameHtml(name)}</h1>
        <p class="pd__sci">${S.sciHtml(p)}</p>
        <p class="pd__price">${esc(p.price == null ? t('priceAsk') : S.money(p.price, lang))}</p>
        ${window.PM_REVIEWS && window.PM_REVIEWS.reviewable(p) ? '<p class="pd__rv" data-rv-top hidden></p>' : ''}
        </div>${mapHtml()}</div>
        ${S.isPre(p) ? `<div class="pd__pre"><p class="pd__exact"><span>${esc(t(p.pre.closed ? 'preClosed' : 'preTag'))}</span>${esc(t('preShip', { date: S.dateText(p.pre.ship, lang) }))}${p.pre.until ? ` · ${esc(t('preUntil', { date: S.dateText(p.pre.until, lang, true) }))}` : ''}</p>${p.pre.closed ? '' : `<p class="pd__pre-text">${esc(t('preText'))}</p>`}</div>` : ''}
        ${p.exact ? `<p class="pd__exact"><span>${esc(t('exactShip'))}</span>${esc(t('exactShipText'))}</p>` : ''}
        ${desc ? `<p class="pd__desc">${esc(desc)}</p>` : ''}
        ${siblingsHtml(lang)}
        ${canBuy ? `
        <div class="pd__opt">
          <span class="pd__opt-label">${esc(t('qty'))}</span>
          <div class="qty" role="group" aria-label="${esc(t('qty'))}">
            ${max > 1 ? `<button class="qty__btn" type="button" data-step="-1" aria-label="${esc(t('qtyDown'))}">${MINUS}</button>` : ''}
            ${max > 1
              ? `<input class="qty__val" data-qty-field type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" value="${qty}" aria-label="${esc(t('qty'))}">`
              : `<output class="qty__val" data-qty-field>${qty}</output>`}
            ${max > 1 ? `<button class="qty__btn" type="button" data-step="1" aria-label="${esc(t('qtyUp'))}">${PLUS}</button>` : ''}
          </div>
        </div>
        <div class="pd__total"><span>${esc(t('total'))}</span><span><strong data-total>${esc(S.money(p.price, lang, qty))}</strong> <small data-pcs>${esc(pcs(qty))}</small></span></div>
        <div class="pd__cta">
          ${window.PM_CART ? `<button class="btn-buy btn-buy--line" type="button" data-cart-add="${esc(p.id)}" data-qty="${qty}"${lbl('addToCart')}>${esc(t('addToCart'))}</button>` : ''}
          <a class="btn-buy" data-buy href="${buyHref()}"${lbl(S.isPre(p) ? 'preBuy' : 'buyNow')}>${esc(t(S.isPre(p) ? 'preBuy' : 'buyNow'))}</a>
        </div>${actsHtml()}` : `
        <div class="pd__cta">${sold ? `<button class="btn-buy is-sold" type="button" disabled${lbl(p.pre && p.pre.closed ? 'preClosed' : 'soldOut')}>${esc(S.soldLabel(p, t))}</button>` : `<a class="btn-buy" href="/contact/?product=${encodeURIComponent(p.id)}">${esc(t('askBtn'))}</a>`}${sold ? `<button class="btn-buy btn-buy--line" type="button" data-rs-open aria-expanded="false"${lbl('rsBtn')}>${esc(t('rsBtn'))}</button>` : ''}</div>
        ${sold ? restockHtml() : ''}${actsHtml()}`}
        <div class="acc">
          ${p.sub || col ? `<details class="acc__item">
            <summary>${esc(t('infoTitle'))}${CHEV}</summary>
            <dl class="acc__body">
              <dt>${esc(t(p.sub ? 'modelLabel' : 'sciLabel'))}</dt><dd>${S.sciNameHtml(p)}</dd>
              ${col ? `<dt>${esc(col.section === 'COLLAB' ? t('collabLabel') : col.section)}</dt><dd><a href="${col.base}?c=${esc(col.id)}">${esc(col.name)}</a></dd>` : ''}
              ${specRows(lang)}
            </dl>
          </details>
          ${specNote(lang) ? `<details class="acc__item">
            <summary>${esc(t('buyNoteTitle'))}${CHEV}</summary>
            <p class="acc__text">${esc(specNote(lang))}</p>
          </details>` : ''}` : `<details class="acc__item">
            <summary>${esc(t('specimenTitle'))}${CHEV}</summary>
            <dl class="acc__body">
              <dt>${esc(t('sciLabel'))}</dt><dd>${S.sciNameHtml(p)}</dd>
              ${p.code ? `<dt>${esc(t('codeLabel'))}</dt><dd>${S.codeHtml(p)}</dd>` : ''}
              ${row('originLabel', S.textOf(p.origin, lang))}
              ${row('habitatLabel', S.textOf(p.habitat, lang))}
              ${climateRows()}
            </dl>
          </details>
          ${cat || p.specimen ? `<details class="acc__item">
            <summary>${esc(t('grpCulture'))}${CHEV}</summary>
            <dl class="acc__body">
              ${cat ? `<dt>${esc(t('catLabel'))}</dt><dd><a href="/plant/?c=${esc(cat.id)}">${esc(cat.name)}</a></dd>` : ''}
              ${specimenRows(lang)}
            </dl>
          </details>` : ''}`}
          ${p.sub || col ? '' : `<details class="acc__item">
            <summary>${esc(t('buyNoteTitle'))}${CHEV}</summary>
            <p class="acc__text">${esc(t('buyNote'))}</p>
          </details>`}
          <details class="acc__item">
            <summary>${esc(t('polTitle'))}${CHEV}</summary>
            <dl class="acc__body acc__pol">
              <dt>${esc(t('polShip'))}</dt><dd>${esc(S.isPre(p) ? t('polShipPre', { date: S.dateText(p.pre.ship, lang) }) : t(p.sub || col ? 'polShipGoods' : 'polShipPlant'))} ${esc(t('polPickup'))}</dd>
              <dt>${esc(t('polCancel'))}</dt><dd>${esc(t('polCancelText'))}</dd>
              <dt>${esc(t('polReturn'))}</dt><dd>${esc(t(p.sub || col ? 'polReturnGoods' : 'polReturnPlant'))}</dd>
              <dt>${esc(t('polRefund'))}</dt><dd>${esc(t('polRefundText'))} <a class="acc__more" href="/guide/">${esc(t('polMore'))}</a></dd>
            </dl>
          </details>
        </div>
      </div></div>`;

    crumb.innerHTML = `<a href="/">HOME</a><span aria-hidden="true">/</span>`
      + (col ? `<a href="${col.base}">${col.section}</a><span aria-hidden="true">/</span><a href="${col.base}?c=${esc(col.id)}">${esc(col.name)}</a>`
        : `<a href="/plant/">PLANT</a>` + (cat ? `<span aria-hidden="true">/</span><a href="/plant/?c=${esc(cat.id)}">${esc(cat.name)}</a>` : ''))
      + `<span aria-hidden="true">/</span><span aria-current="page">${esc(name)}</span>`;
    /* 상단 메뉴(PC): 이 상품이 속한 메뉴(PLANT · PRODUCT · COLLAB · MATTER)에 밑줄 — 목록 화면 · 행사 화면과 같게 (모바일은 상단 메뉴 글자가 없어 그냥 지나감) */
    const navBase = col ? col.base : '/plant/';
    document.querySelectorAll('.gnb__menu a[href]').forEach((a) => {
      const on = new URL(a.href, location.href).pathname.replace(/^\/ja(?=\/)/, '') === navBase;
      a.classList.toggle('is-here', on);
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
    if (window.PM_CRUMB_TOP) { const head = main.querySelector('.pd__head'); if (head) { crumb.classList.add('is-top'); head.before(crumb); } }   // 모바일: 위치 표시를 이름 위 작은 한 줄로 (layout.js PM_CRUMB_TOP · 사장님 지시 2026-12-18) · PC 는 맨 아래 그대로
    if (canBuy) update();
    setupGallery();
    setupRestock();
    fitCta();
    fillMap(PM.getLang());
    setupStackDots();
    /* 가로 사진(예: 16:9): stack 이면 제 비율로, slide 면 같은 틀 가운데에 (.pd__img.is-wide) */
    main.querySelectorAll('.pd__img img').forEach((img) => {
      const fit = () => { if (img.naturalWidth) img.parentElement.classList.toggle('is-wide', img.naturalWidth > img.naturalHeight * 1.05); };
      if (img.complete) fit(); else img.addEventListener('load', fit, { once: true });
    });
    setupSib();   // 같은 속 줄: 칸 수 맞추기 · 화살표 · 지금 식물이 보이게
    if (window.PM_REVIEWS) window.PM_REVIEWS.mount(p, main);   // 제품 리뷰 (PRODUCT · COLLAB 만 · reviews.js · 사장님 지시 2027-01-01)
  };

  main.addEventListener('click', (e) => {
    if (e.target.closest('[data-share]')) shareNow();
  });
  main.addEventListener('click', (e) => {
    const buy = e.target.closest('[data-buy]');
    if (buy && p) buy.href = buyHref();
  });
  main.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-step]');
    if (!btn || !p) return;
    qty = Math.min(max, Math.max(1, qty + Number(btn.dataset.step)));
    update();
  });
  /* 수량 직접 입력: 숫자만 · 입력하는 동안 금액 바로 반영 · 칸을 벗어나거나 Enter 를 누르면 1 ~ 최대 수량으로 맞춤 */
  main.addEventListener('input', (e) => {
    const field = e.target.closest('input[data-qty-field]');
    if (!field) return;
    const digits = field.value.replace(/\D/g, '').slice(0, 3);
    if (digits !== field.value) field.value = digits;
    const n = parseInt(digits, 10);
    if (n >= 1) { qty = Math.min(max, n); update(true); }
  });
  main.addEventListener('change', (e) => {
    const field = e.target.closest('input[data-qty-field]');
    if (!field) return;
    const n = parseInt(field.value, 10);
    if (n > max) PM.toast(t('qtyMax', { n: max }));
    qty = Math.min(max, Math.max(1, n || 1));
    update();
  });
  main.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches('input[data-qty-field]')) e.target.blur();
  });

  /* ---------- 같은 속 식물로 넘어가기 (새로고침 없이) ----------
     나가는 사진 · 글은 누른 쪽 반대로 밀리며 사라지고, 새 사진 · 글이 누른 쪽에서 들어옴 (assets/css/style.css 의 .is-leaving · .is-entering)
     사진 줄은 그대로 두고 테두리만 옮김 · 줄이 화면에서 같은 자리에 있도록 스크롤을 맞춤 */
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const firstImage = (x) => ((x.images && x.images[0]) || x.image || '');
  const preload = (src) => new Promise((done) => {
    if (!src) { done(); return; }
    const im = new Image();
    im.onload = im.onerror = () => done();
    im.src = src;
    setTimeout(done, 700);   // 느린 연결이면 기다리지 않음
  });
  let swapping = false;
  const swapTo = async (id, push) => {
    const next = S.find(id);
    if (!next || !p || next.id === p.id || swapping) return;
    swapping = true;
    const order = siblingsOf(p).map((x) => x.id);
    const dir = order.indexOf(next.id) < order.indexOf(p.id) ? -1 : 1;   // 왼쪽 식물이면 -1
    const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const oldRow = main.querySelector('.pd-sib');
    const anchor = oldRow || main.querySelector('.pd-pick');   // 이 줄이 화면에서 같은 자리에 머물게
    const rowTop = anchor ? anchor.getBoundingClientRect().top : null;
    const rowLeft = oldRow ? oldRow.querySelector('.pd-sib__list').scrollLeft : 0;   // 다시 끼우면 맨 앞으로 돌아가므로 보던 자리를 기억 (지금 식물이 가려지던 것)
    main.style.setProperty('--pd-dir', String(dir));
    if (animate) {
      main.classList.add('is-leaving');
      await Promise.all([wait(230), preload(firstImage(next))]);
    }
    p = next;
    rsOpen = false;   // 다른 식물로 넘어가면 재입고 알림 칸은 닫힘
    max = S.maxQty(p);
    qty = 1;
    if (push) history.pushState({ pmProduct: p.id }, '', `/product/?id=${encodeURIComponent(p.id)}`);
    main.classList.remove('is-leaving');
    if (animate) main.classList.add('is-entering');
    render();
    /* 사진 줄은 원래 것을 다시 끼움 (사진이 다시 그려지며 깜빡이지 않게) → 테두리만 옮겨감 · 개체 단추는 새로 */
    const newRow = main.querySelector('.pd-sib');
    const sameRow = (x, y) => [...x.querySelectorAll('.pd-sib__item')].map((a) => a.dataset.species).join('|') === [...y.querySelectorAll('.pd-sib__item')].map((a) => a.dataset.species).join('|');
    if (oldRow && newRow && sameRow(oldRow, newRow)) {
      newRow.replaceWith(oldRow);
      oldRow.querySelectorAll('.pd-sib__item').forEach((a) => {
        const here = a.dataset.species === speciesOf(p);
        a.classList.toggle('is-here', here);
        if (here) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
      oldRow.querySelector('.pd-sib__list').scrollTo({ left: rowLeft, behavior: 'instant' });
      sibReveal(oldRow, true);
      sibSync(oldRow);
    }
    const row = main.querySelector(oldRow ? '.pd-sib' : '.pd-pick');
    if (row && rowTop != null) window.scrollBy(0, row.getBoundingClientRect().top - rowTop);
    if (animate) {
      void main.offsetWidth;   // 들어오기 전 자리를 먼저 그린 다음
      main.classList.remove('is-entering');
      await wait(420);
    }
    swapping = false;
  };
  main.addEventListener('click', (e) => {
    const a = e.target.closest('.pd-sib__item, .pd-pick__opt');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (a.classList.contains('is-here')) return;
    swapTo(new URLSearchParams(a.search).get('id'), true);
  });
  window.addEventListener('popstate', () => {
    const id = new URLSearchParams(location.search).get('id');
    if (p && id && id !== p.id) swapTo(id, false);
  });

  PM.onLang(render);
  render();
  /* 같은 속 식물 사진을 미리 받아 둠 (넘어갈 때 빈 화면 없이) */
  if (p) setTimeout(() => {
    main.querySelectorAll('.pd-sib--row img').forEach((i) => { i.loading = 'eager'; });   // 화살표로 넘길 때 빈 칸 없이
    siblingsOf(p).forEach((x) => { if (x.id !== p.id) preload(firstImage(x)); });
  }, 1200);
});
