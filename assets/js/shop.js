/* PLANT MATTER — 주문·결제 설정 (제품 상세 · 주문/결제 · 결제 결과 페이지가 함께 씀)
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요.

   ▸ 결제: KG이니시스 INIpay PRO (PC · 모바일 같은 결제창 · checkout 페이지가 INIPayPro_v2.js 를 불러옴)
     - 이 파일에는 비밀값이 없습니다. 상점아이디(MID) · 위변조 Hash Key · INIAPI Key 는 모두 서버(Supabase > Edge Functions > Secrets)에만:
       INICIS_MID · INICIS_HASHKEY · INICIS_API_KEY (supabase/functions/shop-payment/index.ts 맨 위 설명)
     - 2026-12-21 부터 실제 상점아이디(Secrets INICIS_MID)로 실제 결제 → payTest: false (테스트 상점으로 돌리면 Secrets 를 지우고 true)
     - 주문 · 결제 승인은 서버(Supabase Edge Function 'shop-payment', payUrl)가 합니다:
       주문 버튼 → 서버가 DB 가격으로 금액 계산 · 주문번호 · 결제창 값 발급 → 이니시스 결제창 → 서버가 재고 확인 후 승인 → 주문 저장
     - 실제 판매: 이니시스 계약 후 위 Secrets 3개를 넣고, 아래 payTest 를 false 로 바꿉니다.
       배송비를 바꾸면 supabase/functions/shop-payment/index.ts 의 SHIPPING 도 같게 바꿔 주세요.
 */
(() => {
  const config = {
    payTest: false,          // 이니시스 테스트 상점(INIpayTest)으로 결제 중이면 true — 2026-12-21 실제 상점(plantmat46) 키를 넣고 false (실제 판매)
    payOpen: false,          // 결제 받기 — 정식 오픈 전이라 막아 둠 (사장님 지시 2026-12-31 '정식 오픈 전에는 결제는 불가능하게'): 장바구니 · 결제 화면에 '지금은 결제할 수 없습니다' + 버튼 막음
                             //   오픈할 때 true — 결제 서버 shop-payment 의 PAY_OPEN 도 같이 true 로 바꿔 다시 배포 (결제 테스트 상품 pm-test-… 만 든 주문은 막지 않음)
    joinOpen: false,         // 회원가입 받기 — 정식 오픈 전이라 막아 둠 (사장님 지시 2026-12-31 · 시안 B '버튼 잠금형'): 로그인 · 비회원 주문 조회 화면의 [회원가입]이 회색 '회원가입 오픈 준비 중' · /account/signup/ 은 로그인 화면으로
                             //   오픈할 때 true — DB 의 private.shop_signup_open() 도 같이 true (supabase/web49_signup_open.sql) · 기존 회원 로그인 · 앱 가입은 막지 않음
    payNotice: false,        // 꺼 둠 (사장님 지시 2026-12-28 '이거 지우자' · 첫 실결제 신한카드 1,000원 승인 · 취소 확인 뒤) — true 면 장바구니 · 결제 화면에 '결제 서비스 준비 중입니다 · 지금은 결제가 되지 않을 수 있습니다 … [1:1 문의하기]' (버튼은 그대로 눌림)
                             //   이니시스 상점 서비스 개시 · 실결제 확인 뒤 false (결제 테스트 상품 pm-test-… 만 든 주문에는 안 보임)
    payUrl: 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/shop-payment',   // 주문 · 결제 승인 서버
    shippingFee: 4500,       // 배송비(원). 0 이면 화면에 표시하지 않음 (사장님 지시 2026-12: 4,500원)
    escrow: true,            // 에스크로(구매안전서비스) 고르기 — 계좌이체 · 무통장입금일 때만 결제 화면에 체크 칸 (사장님 지시 2026-12-31 시안 B · false 면 숨김)
    escrowOpen: false,       // 에스크로 고르기 열기 — 정식 오픈 전이라 보이기만 하고 막아 둠 (사장님 지시 2026-12-31 '우선 보이게 해두고 막아만 두자' · 시안 B '오픈 안내형'): 체크 칸을 흐리게 잠그고 '정식 오픈 후 선택하실 수 있습니다' · 결제를 열 때 함께 true (서버 shop-payment ESCROW_OPEN 도)
    freeShippingOver: 50000, // 상품 합계가 이 금액(원) 이상이면 배송비 무료. 쓰지 않으면 null
    maxQty: 9,               // 한 번에 살 수 있는 최대 수량 (식물별로 products.js 의 stock 이 있으면 그 수만큼)
    /* 방문 수령 장소 (사장님 지시 2026-12-14 · 결제 화면 · 주문 메일 — 서버 shop-payment 의 PICKUP 과 같게)
       방문 수령: 배송비 0원 · 주소 입력 없음 · 방문 일정은 결제 확인 후 연락드려 정함 */
    pickup: {
      ko: '경기도 용인시 수지구 용구대로2771번길 66, 상가동 지하1층 B04호',
      en: 'B04, B1F, Commercial Bldg., 66 Yonggu-daero 2771beon-gil, Suji-gu, Yongin-si, Gyeonggi-do, Korea',
      ja: 'B04, B1F, Commercial Bldg., 66 Yonggu-daero 2771beon-gil, Suji-gu, Yongin-si, Gyeonggi-do, Korea',
    },
  };

  /* 택배사 (관리자 '발송 처리' · 마이페이지 배송 조회 · 고객 발송 메일) — 서버 supabase/functions/shop-payment/index.ts 의 COURIERS 와 같게
     url 의 {no} 자리에 송장번호가 들어감 · url 이 비어 있으면 송장번호만 보이고 [배송 조회] 링크 없음
     ▸ 택배사 사이트가 조회 주소를 바꾸면 여기와 서버 두 곳을 고쳐 주세요 */
  const COURIERS = {
    cj: { ko: 'CJ대한통운', en: 'CJ Logistics', ja: 'CJ大韓通運', url: 'https://trace.cjlogistics.com/next/tracking.html?wblNo={no}' },
    epost: { ko: '우체국택배', en: 'Korea Post', ja: '韓国郵便', url: 'https://service.epost.go.kr/trace.RetrieveDomRigiTraceList.comm?sid1={no}' },
    hanjin: { ko: '한진택배', en: 'Hanjin Express', ja: '韓進宅配', url: 'https://www.hanjin.com/kor/CMS/DeliveryMgr/WaybillResult.do?mCode=MN038&schLang=KR&wblnumText2={no}' },
    lotte: { ko: '롯데택배', en: 'Lotte Global Logistics', ja: 'ロッテ宅配', url: 'https://www.lotteglogis.com/home/reservation/tracking/linkView?InvNo={no}' },
    logen: { ko: '로젠택배', en: 'Logen', ja: 'ロジェン宅配', url: 'https://www.ilogen.com/web/personal/trace/{no}' },
    kdexp: { ko: '경동택배', en: 'Kyungdong Express', ja: '慶東宅配', url: 'https://kdexp.com/service/delivery/etc/delivery.do?barcode={no}' },
    direct: { ko: '직접 배송', en: 'Direct delivery', ja: '直接配送', url: '' },
    etc: { ko: '기타 택배', en: 'Other courier', ja: 'その他の宅配', url: '' },
  };
  const courierName = (code, lang) => { const c = COURIERS[code]; return c ? c[lang] || c.ko : ''; };
  const trackUrl = (code, no) => { const c = COURIERS[code]; return c && c.url && no ? c.url.replace('{no}', encodeURIComponent(no)) : ''; };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const won = (n) => `₩ ${Number(n).toLocaleString('ko-KR')}`;
  /* 영어 · 일본어 화면 금액 = 환율로 바꾼 금액 (사장님 지시 2026-12-17 · supabase/web39 fx_rates · 하루 한 번 자동 갱신)
     영어 = 달러(1달러 단위 올림) · 일본어 = 엔(100엔 단위 올림 · 예: 3,323엔 → 3,400엔) · 한국어 = 원화 그대로
     값마다(한 개 가격 · 배송비) 올림한 뒤 수량을 곱하고 더함 → 화면 합계가 줄 합과 맞음 · 환율이 없으면 원화
     실제 결제는 원화 (결제 화면에 원화 결제 금액 + i18n fxNote) · 환율은 products.js 가 읽어 window.PM_FX */
  const FX_CUR = { en: 'USD', ja: 'JPY' };
  const fx = (lang) => {
    const cur = FX_CUR[lang || (window.PM && PM.getLang && PM.getLang()) || 'ko'];
    const r = cur && window.PM_FX ? Number(window.PM_FX[cur]) : 0;
    if (!r) return null;
    const step = cur === 'JPY' ? 100 : 1;
    return {
      cur,
      unit: (krw) => (Number(krw) > 0 ? Math.ceil((Number(krw) * r) / step - 1e-9) * step : 0),   // 1원 단위 오차로 한 칸 더 올라가지 않게 (-1e-9)
      fmt: (n) => (cur === 'JPY' ? `¥ ${Number(n).toLocaleString('ja-JP')}` : `US$ ${Number(n).toLocaleString('en-US')}`),
    };
  };
  /* 화면 금액: money(한 개 가격, lang, 수량) — 영어 · 일본어는 환산(올림) · 한국어 · 환율 없음은 원화 */
  const money = (krw, lang, qty = 1) => { const F = fx(lang); return F ? F.fmt(F.unit(krw) * qty) : won(Number(krw) * qty); };
  /* 합계: moneySum([[가격, 수량], …], lang) — 줄마다 올림한 금액을 더함 */
  const moneySum = (parts, lang) => {
    const F = fx(lang);
    if (!F) return won(parts.reduce((s, [k, q = 1]) => s + Number(k) * q, 0));
    return F.fmt(parts.reduce((s, [k, q = 1]) => s + F.unit(k) * q, 0));
  };
  const find = (id) => (window.PM_PRODUCTS || []).find((p) => p.id === id) || null;
  /* 이름이 'sp.' 로 끝나고(뒤에 #1 같은 번호만 있어도) 유통명이 없으면 산지(원산지 영어)를 괄호로 — 한국어 · 일본어 이름에도 영어로
     (사장님 지시 2026-12-12 · 예: 파이퍼 sp. (from Malaysia)) · 관리자 저장 때도 같은 규칙으로 이름에 붙여 둠 (주문 이름 · 메일) */
  const regionName = (name, taxon, origin) => {
    const n = String(name || '');
    const t = taxon || {};
    const v = (k) => String(t[k] || '').trim();
    const en = origin && String(origin.en || '').trim();
    if (!en || !['sp.', 'gen.'].includes(v('qualifier')) || v('epithet') || v('ident')) return n;
    return n.replace(/\b(sp|gen)\.(\s*#\S+)?\s*$/, (m, q, tag) => `${q}. (from ${en})${tag || ''}`);
  };
  /* 계통 번호의 앞 영어를 이름 앞에 [ ] 로 (사장님 지시 2026-12-27 · 예: code 'LA0515-05' → [LA] 피커스 sp. ‘무룽 라야’) — 코드가 없으면 그대로
     화면의 이름 · 장바구니 · 결제 · 주문 · 메일(shop-payment codeTag) · 공유 미리보기(tools/make_share_pages.py) 모두 같게 · 저장된 이름 글자는 그대로 */
  /* 따옴표는 유통명에만 · '(from 산지)' 는 따옴표 밖 (사장님 지시 2026-12-28) — ‘狐尾 (from Aceh, Sumatra)’ → ‘狐尾’ (from Aceh, Sumatra) · 「…」 · '…' 도 같게
     화면의 이름(bareName)과 관리자 저장(admin.js) 모두 이것을 거침 */
  const quoteFix = (name) => String(name || '')
    .replace(/([‘'"“「])([^’'"”」]*?)\s*(\((?:from|From) [^()]*\))\s*([’'"”」])/g, (m, a, b, r, z) => `${a}${b.trim()}${z} ${r}`);
  const codeTag = (p) => { const m = p && p.code ? String(p.code).trim().match(/^[A-Za-z]+/) : null; return m ? m[0].toUpperCase() : ''; };
  /* 이름 (계통 표시 없이) — 같은 속 식물 줄 · 추천 검색어처럼 이름 첫 낱말을 쓰는 곳 */
  const bareName = (p, lang) => {
    const n = (p.name && (p.name[lang] || p.name.ko)) || p.id;
    return quoteFix(p.taxon && !p.sub ? regionName(n, p.taxon, p.origin) : n);
  };
  const nameOf = (p, lang) => { const n = bareName(p, lang); const c = codeTag(p); return c ? `[${c}] ${n}` : n; };
  const category = (id) => (window.PM_CATEGORIES || []).find((c) => c.id === id) || null;
  const maxQty = (p) => Math.max(1, Math.min(config.maxQty, p && Number.isFinite(p.stock) ? p.stock : config.maxQty));
  /* 배송비: 방문 수령(pickup)이면 0원 */
  const shippingFor = (subtotal, pickup) =>
    !pickup && config.shippingFee > 0 && !(config.freeShippingOver != null && subtotal >= config.freeShippingOver) ? config.shippingFee : 0;
  /* ---------- 프리오더 (사장님 지시 2026-12-14 · supabase/web35) ----------
     상품 p.pre = { ship: 'YYYY-MM-DD' 발송 예정일, until: 주문 마감일 | null, closed: 마감됨 } (products.js)
     프리오더 상품은 일반 상품과 한 주문에 담을 수 없음 (장바구니 · 결제 화면 · 서버가 막음) */
  const todayKst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const isPre = (p) => Boolean(p && p.pre && p.pre.ship);
  /* 날짜 'YYYY-MM-DD' → 2026년 12월 28일 · December 28, 2026 · 2026年12月28日 (short: 12월 28일 · Dec 28 · 12月28日) */
  const dateText = (d, lang, short) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ''));
    if (!m) return String(d || '');
    const loc = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[lang] || 'ko-KR';
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString(loc, short ? { timeZone: 'UTC', month: lang === 'en' ? 'short' : 'long', day: 'numeric' } : { timeZone: 'UTC', dateStyle: 'long' });
  };
  /* 주문 상품 [{ p }] 이 프리오더와 일반 상품을 섞었는지 · 가장 늦은 발송 예정일 */
  const preMix = (lines) => { const n = lines.filter((l) => isPre(l.p)).length; return n > 0 && n < lines.length; };
  const preShipOf = (lines) => lines.reduce((d, l) => (isPre(l.p) && l.p.pre.ship > d ? l.p.pre.ship : d), '');
  /* ---------- '판매 중인 상품만 보기' (사장님 지시 2026-12-14 · PLANT · PRODUCT · COLLAB 목록) ----------
     판매 중 = 품절 아님 · 가격 있음 (진행 중인 프리오더 포함 · 마감된 프리오더 · 가격 문의 제외)
     고른 값은 이 기기에 기억 (localStorage pm-onsale — 목록 세 곳이 같이 씀) */
  const SALE_KEY = 'pm-onsale';
  const onSale = (p) => Boolean(p) && p.status !== 'soldout' && p.price != null;
  const saleOnly = () => { try { return localStorage.getItem(SALE_KEY) === '1'; } catch (e) { return false; } };
  /* 목록 개수 글씨(countEl) 옆에 체크 칸을 붙임 → onChange(체크 여부) · 돌려주는 show(false) 로 숨김 */
  const mountSaleToggle = (countEl, onChange) => {
    if (!countEl || countEl.closest('.list__tools')) return null;
    const wrap = document.createElement('div');
    wrap.className = 'list__tools';
    countEl.before(wrap);
    const label = document.createElement('label');
    label.className = 'check list__sale';
    label.innerHTML = '<input type="checkbox" data-onsale><span class="check__box" aria-hidden="true"></span><span data-onsale-text></span>';
    wrap.append(label, countEl);
    const input = label.querySelector('input');
    const fill = () => { label.querySelector('[data-onsale-text]').textContent = window.PM.t('onSaleOnly'); };
    fill();
    window.PM.onLang(fill);
    input.checked = saleOnly();
    input.addEventListener('change', () => {
      try { localStorage.setItem(SALE_KEY, input.checked ? '1' : '0'); } catch (e) { /* 저장 못 해도 이 화면에서는 적용 */ }
      onChange(input.checked);
    });
    return { input, on: () => input.checked && !label.hidden, show: (v) => { label.hidden = !v; } };
  };
  /* 품절 문구: 마감된 프리오더면 '프리오더 마감' */
  const soldLabel = (p, t) => t(p && p.pre && p.pre.closed ? 'preClosed' : 'soldOut');
  const isTest = () => config.payTest === true;
  /* 결제를 막아 둔 때(config.payOpen false): 결제 테스트 상품(pm-test-…)만 든 주문만 결제창으로 */
  const payClosed = (products) => config.payOpen !== true && (products || []).some((p) => !(p && /^pm-test/.test(p.id)));
  /* 에스크로 고르기를 잠가 둔 때 (config.escrowOpen false) — 결제 테스트 상품(pm-test-…)만 든 주문은 시험할 수 있게 열림 */
  const escrowLocked = (products) => config.escrowOpen !== true && !((products || []).length && products.every((p) => p && /^pm-test/.test(p.id)));
  /* 정식 오픈 전 회원가입 막기 (config.joinOpen false · 시안 B): [회원가입] 버튼을 회색으로 잠그고 위 글씨도 바꿈 (로그인 화면 · 비회원 주문 조회) */
  const joinClosed = () => config.joinOpen !== true;
  if (joinClosed()) {
    document.querySelectorAll('main a[href^="/account/signup"]').forEach((a) => {
      const note = a.parentElement.querySelector('[data-i18n="noAccount"]');
      [[a, 'joinSoonBtn'], [note, 'joinSoonNote']].forEach(([el, key]) => { if (el) { el.dataset.i18n = key; if (window.PM) el.textContent = PM.t(key); } });
      a.removeAttribute('href');
      a.setAttribute('role', 'link');
      a.setAttribute('aria-disabled', 'true');
      a.classList.add('is-soon');
    });
  }
  /* 버튼은 열어 둔 채 '결제 서비스 준비 중' 안내만 (config.payNotice) */
  const payNotice = (products) => config.payNotice === true && (products || []).some((p) => !(p && /^pm-test/.test(p.id)));
  /* 장바구니 · 주문/결제의 배송비 줄: 배송비 [5만원 이상 구매 시 무료]   ₩ 4,500 (무료면 ₩ 0)
     사장님 지시 2026-12: 배송비는 장바구니 · 결제에서만 보임 (제품 상세에는 없음) */
  const shipRowHtml = (shipping, t, pickup) => {
    if (pickup) return `<div class="ship-row"><dt>${esc(t('shipFee'))} <span class="ship-badge">${esc(t('viaPickup'))}</span></dt><dd>${esc(money(0))}</dd></div>`;
    if (!(config.shippingFee > 0)) return '';
    const over = config.freeShippingOver;
    const lang = (window.PM && PM.getLang && PM.getLang()) || 'ko';
    const amount = over != null && lang === 'ko' && over % 10000 === 0 ? `${over / 10000}만원` : money(over, lang);
    const badge = over != null ? ` <span class="ship-badge">${esc(t('freeOver', { amount }))}</span>` : '';
    return `<div class="ship-row"><dt>${esc(t('shipFee'))}${badge}</dt><dd>${esc(money(shipping, lang))}</dd></div>`;
  };
  /* 이름 아래 둘째 줄: 식물은 학명(앞부분 이탤릭), 협업 제품은 sub (예: BOWL LONG - 4)
     계통 코드(예: LA0515-05)는 여기 붙이지 않고 식물 상세 › 개체 정보를 펼쳤을 때만 보임 (codeHtml) */
  /* ---------- 식물 이름 구성 (Supabase taxon · supabase/web16_taxon.sql) ----------
     { genus 속명, qualifier 동정 한정어, epithet 종소명, rank 종하 분류 계급, infra 종하소명, author 명명자, ident 별칭 및 식별명 }
     → Genus [sp. | aff. | cf.] epithet [subsp. | var. | f. infra] [Author] [‘ident’ | (산지)]
     속명 · 종소명 · 종하소명만 이탤릭 · 한정어 · 계급 · 명명자 · 식별명은 바른 글씨 · 식별명은 ‘ ’ 안에 */
  const INFRA = ['subsp.', 'var.', 'f.', 'ssp.'];
  /* 예전 저장 방식(qualifier 에 var. · 종소명 칸에 '종소명 변종명')도 같은 꼴로 */
  const normTaxon = (t) => {
    if (!t) return {};
    const n = { ...t };
    const q = String(n.qualifier || '').trim();
    if (INFRA.includes(q) && !n.rank) {
      const ep = String(n.epithet || '').trim().split(/\s+/).filter(Boolean);
      n.rank = q;
      delete n.qualifier;
      if (!n.infra && ep.length > 1) { n.infra = ep.pop(); n.epithet = ep.join(' '); }
    }
    return n;
  };
  const taxonParts = (raw, withAuthor) => {
    const out = [];
    const t = normTaxon(raw);
    const v = (k) => String(t[k] || '').trim();
    if (!v('genus')) return out;
    out.push([v('genus'), !/aceae$/.test(v('genus'))]);   // 속을 몰라 과 이름으로 적는 식물(Acanthaceae gen.)은 과 이름을 바른 글씨로 (2026-12-29)
    if (v('qualifier')) out.push([v('qualifier'), false]);
    if (v('epithet')) out.push([v('epithet'), true]);
    if (v('rank') && v('infra')) out.push([v('rank'), false], [v('infra'), true]);
    if (withAuthor && v('author')) out.push([v('author'), false]);
    const ident = String(t.ident || '').trim().replace(/^['‘’"“”]+|['‘’"“”]+$/g, '').trim();
    if (ident) {
      if (/^\(.+\)$/.test(ident)) out.push([ident, false]);   // (Malaysia) 처럼 괄호로 쓴 산지 표기는 따옴표 없이 그대로 (사장님 지시 2026-12-12 · Piper sp. (Malaysia))
      else {
        /* 따옴표는 유통명에만 · 끝의 '(from 산지)' 는 따옴표 밖 (사장님 지시 2026-12-28 · 하세이 ‘狐尾’ (from Aceh, Sumatra)) */
        const m = ident.match(/^(.*?)\s*(\([^()]*\))$/);
        const trade = (m ? m[1] : ident).replace(/^['‘’"“”]+|['‘’"“”]+$/g, '').trim();
        out.push([m && trade ? `‘${trade}’ ${m[2]}` : `‘${ident}’`, false]);
      }
    }
    return out;
  };
  const taxonText = (t, withAuthor = false) => taxonParts(t, withAuthor).map(([s]) => s).join(' ');
  const taxonHtml = (t, withAuthor = false) => {
    const runs = [];   // 이웃한 이탤릭끼리 한 <i> 로
    taxonParts(t, withAuthor).forEach(([s, it]) => { const last = runs[runs.length - 1]; if (last && last[1] === it) last[0] += ` ${s}`; else runs.push([s, it]); });
    return runs.map(([s, it]) => (it ? `<i>${esc(s)}</i>` : esc(s))).join(' ');
  };
  const hasTaxon = (p) => Boolean(p && !p.sub && p.taxon && String(p.taxon.genus || '').trim());
  /* sp. 뒤에 유통명(식별명)이 없으면 산지를 괄호 안에 'from + 영어'로 자동 표기 (사장님 지시 2026-12-12) — 예: Piper sp. (from Malaysia)
     산지 = 상품의 원산지 영어(origin.en) · 종소명이 있거나(aff. · cf.) 식별명을 직접 쓴 식물은 그대로 */
  const withRegion = (t, origin) => {
    const n = normTaxon(t);
    const v = (k) => String(n[k] || '').trim();
    const en = origin && String(origin.en || '').trim();
    if (['sp.', 'gen.'].includes(v('qualifier')) && !v('epithet') && !v('ident') && en) n.ident = `(from ${en})`;
    return n;
  };
  const taxonOf = (p) => withRegion(p.taxon, p.origin);
  /* 학명 (식물 상세 › 개체 정보 · 명명자 포함): taxon → 없으면 sciName [이탤릭, 나머지] → 없으면 유통명(sci) */
  /* 학명 줄 뒷부분: 교배식 '× 속명 종소명' 의 속명 · 종소명도 이탤릭 (2026-12-28 · Ludochilus Dominyi × Anoectochilus roxburghii) — 교배종 이름(Dominyi 등 대문자 grex)은 그대로 */
  const restHtml = (rest) => esc(rest).replace(/(×\s+)([A-Z][a-z]+(?:\s+[a-z][a-z-]+)?)/g, '$1<i>$2</i>');
  /* 교배종 (사장님 지시 2026-12-28 · 시안 A '교배식 칸형'): hybrid = { seed: 모본 { genus, epithet }, pollen: 부본 { genus, epithet } } (supabase/web47)
     모본 · 부본은 관리자 등록 화면에만 — 손님 화면은 '모본 × 부본' 교배식으로만 · 속명 이탤릭 · 종소명(소문자)도 이탤릭 · 대문자 교배종 이름(grex · Dominyi)은 그대로 */
  const hybridOf = (p) => (p && !p.sub && p.hybrid && p.hybrid.seed && p.hybrid.pollen && String(p.hybrid.seed.genus || '').trim() ? p.hybrid : null);
  const hybridPart = (x, html) => {
    const g = String((x && x.genus) || '').trim(); const e = String((x && x.epithet) || '').trim();
    if (!html) return [g, e].filter(Boolean).join(' ');
    return !e ? `<i>${esc(g)}</i>` : /^[a-z]/.test(e) ? `<i>${esc(g)} ${esc(e)}</i>` : `<i>${esc(g)}</i> ${esc(e)}`;
  };
  const hybridText = (h) => (h ? `${hybridPart(h.seed)} × ${hybridPart(h.pollen)}` : '');
  const hybridHtml = (h) => (h ? `${hybridPart(h.seed, true)} × ${hybridPart(h.pollen, true)}` : '');
  const sciNameHtml = (p) => {
    if (hybridOf(p)) return hybridHtml(hybridOf(p));
    if (hasTaxon(p)) return taxonHtml(taxonOf(p), true);
    if (p.sub || !(p.sciName && (p.sciName[0] || p.sciName[1]))) return sciHtml(p);
    const [italic = '', rest = ''] = p.sciName;
    return `<i>${esc(italic)}</i>${rest ? ' ' + restHtml(rest) : ''}`;
  };
  const codeHtml = (p) => (p && p.code ? `<span class="sci-code">${esc(p.code)}</span>` : '');
  /* 이름 끝의 '(from 산지)' 는 다음 줄로 (사장님 지시 2026-12-17) — 화면의 이름 줄만 (목록 카드 · 상품 화면 · 장바구니 · 결제) · 아래 학명 줄은 한 줄 그대로 ("밑에 영어는 줄 내리지 말고")
     글자는 그대로라 복사 · 화면 낭독은 한 줄처럼 · style.css .nm-from */
  const FROM_RE = /\s*(\((?:from|From) [^()]*\)(?:\s+#\S+)?)\s*$/;   // 뒤에 개체 번호(#1)가 붙어도 '(from …) #1' 을 한 덩어리로 (사장님 지시 2026-12-28 · 2026-12-27 번호 규칙 뒤 끊기던 것)
  const fromBreak = (html) => html.replace(FROM_RE, ' <span class="nm-from">$1</span>');
  const nameHtml = (name) => fromBreak(esc(name)).replace(/^(\[[A-Z]+\]) /, '$1&nbsp;');   // [LA] 와 이름 첫 낱말은 한 덩어리
  const sciHtml = (p) => {
    if (p.sub) return esc(p.sub);
    if (hybridOf(p)) return hybridHtml(hybridOf(p));   // 교배종: 모본 × 부본
    if (hasTaxon(p)) return taxonHtml(taxonOf(p));   // 유통명: 명명자 없이
    const [italic = '', rest = ''] = p.sci || [];
    return `<i>${esc(italic)}</i>${rest ? ' ' + restHtml(rest) : ''}`;
  };
  /* 언어별 글 { ko, en, ja } → 지금 언어 (없으면 한국어) */
  const textOf = (v, lang) => (v && typeof v === 'object' ? v[lang] || v.ko || '' : v || '');
  const collabOf = (p) => (p && p.collab && (window.PM_COLLABS || []).find((c) => c.id === p.collab)) || null;
  /* 제품이 속한 묶음: COLLABORATION · PRODUCT · MATTER → { section, base, id, name } (PLANT 분류 제품이면 null) */
  const groupOf = (p) => {
    const k = collabOf(p);
    if (k) return { section: 'COLLAB', base: '/collaboration/', id: k.id, name: k.name };
    const l = p && p.line && (window.PM_PRODUCT_LINES || []).find((x) => x.id === p.line);
    if (l) return { section: 'PRODUCT', base: '/products/', id: l.id, name: l.name };
    const m = p && p.matter && (window.PM_MATTERS || []).find((x) => x.id === p.matter);
    return m ? { section: 'MATTER', base: '/matter/', id: m.id, name: m.name } : null;
  };
  /* 목록 카드 (PLANT 목록 · COLLABORATION 페이지 공통): 사진 · 이름 · 둘째 줄 · 가격 · 동일 개체 배송 · 가방 버튼 */
  const BAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 8.5h15l-1.2 12h-12.6z"/><path d="M8.5 8.5V7a3.5 3.5 0 0 1 7 0v1.5"/></svg>';
  /* ───── 관심 상품 (사장님 지시 2026-12-22 · supabase/web42) ─────
     상품 화면 '관심 상품에 담기' (product.js) · 마이페이지 › 관심 상품 (account.js) — 목록 카드에는 ♡ 없음 (사장님 지시 2026-12-22 '상세에서만 보이게')
     회원 = 표 shop_wishlist (PC · 모바일 어디서나 같은 목록) · 비회원 = 이 기기에만 (localStorage pm-wish) → 로그인하면 계정 목록에 합침 (wishlist_merge)
     auth.js 가 없는 화면(상품)은 관심 상품 줄을 그릴 때(start) 로그인해 둔 기기에서만 auth.js 를 늦게 불러 씀 — 비회원 · 목록 화면은 아무것도 더 받지 않음
     ♡ 는 [data-wish="상품 id"] 를 누르면 담기/빼기 · 바뀌면 화면의 모든 [data-wish] 에 is-on (둘레의 [data-wish-box] 에도) */
  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>';
  const SHOP_V = (((document.currentScript && document.currentScript.src) || '').split('?v=')[1] || '').split('&')[0];
  /* 로그인 기능(auth.js)을 늦게 불러오기 — auth.js 가 없는 화면(상품 등)에서 로그인해 둔 기기만 (비회원은 아무것도 받지 않음)
     관심 상품(아래 PM_WISH) · 상품 화면 재입고 알림(product.js — 회원으로 신청해야 마이페이지 › 재입고 알림에 보임)이 같이 씀 */
  let authP = null;
  const loadScript = (src) => new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = rej; document.head.appendChild(el); });
  const hasSession = () => { try { const v = JSON.parse(localStorage.getItem('pm-web-auth') || 'null'); return Boolean(v && v.user && v.user.id); } catch (e) { return false; } };
  const loadAuth = () => {
    if (window.PM_AUTH) return Promise.resolve(window.PM_AUTH);
    if (authP) return authP;
    if (!hasSession()) return Promise.resolve(null);
    authP = (async () => {
      try {
        if (!(window.supabase && window.supabase.createClient)) await loadScript('/assets/vendor/supabase-2.118.0.js');
        if (!window.PM_AUTH) await loadScript(`/assets/js/auth.js${SHOP_V ? `?v=${SHOP_V}` : ''}`);
      } catch (e) { console.warn('auth load', e); }
      return window.PM_AUTH || null;
    })();
    return authP;
  };
  const wish = (() => {
    const GUEST = 'pm-wish';      // 비회원: [{ id, at }] (최근 담은 것 먼저)
    const CACHE = 'pm-wish-m';    // 회원 목록을 이 기기에 기억 → 다음 화면을 열 때 ♡ 가 바로 보임 (서버 목록이 오면 바뀜)
    const MAX = 200;
    const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 못 하면 이 화면에서만 */ } };
    const clean = (a) => (Array.isArray(a) ? a.filter((x) => x && typeof x.id === 'string' && x.id).slice(0, MAX) : []);
    const sessionUser = () => { const v = read('pm-web-auth'); return (v && v.user && v.user.id) || null; };   // auth.js storageKey
    let member = null;   // 서버 목록을 받아 온 회원 id
    let auth = null;
    let syncing = null;
    const fromDevice = () => {
      const su = sessionUser();
      const c = read(CACHE);
      return su && c && c.u === su ? clean(c.items) : clean(read(GUEST));
    };
    let items = fromDevice();
    const fns = [];
    const has = (id) => items.some((x) => x.id === id);
    const paint = (root) => {
      (root || document).querySelectorAll('[data-wish]').forEach((el) => {
        const on = has(el.dataset.wish);
        el.classList.toggle('is-on', on);
        el.setAttribute('aria-pressed', on ? 'true' : 'false');
        const box = el.closest('[data-wish-box]');
        if (box) box.classList.toggle('is-on', on);
      });
    };
    const emit = () => { paint(); fns.forEach((fn) => { try { fn(items.slice()); } catch (e) { console.error(e); } }); };
    const persist = () => { if (member) write(CACHE, { u: member, items }); else write(GUEST, items.length ? items : null); };
    const sync = async (u) => {
      if (!u) {   // 로그아웃: 회원 목록은 이 기기에서 지우고 비회원 목록으로
        if (member || read(CACHE)) { member = null; write(CACHE, null); items = clean(read(GUEST)); emit(); }
        return;
      }
      const c = auth.client();
      const guest = clean(read(GUEST));
      if (guest.length) {   // 비회원 때 담아 둔 것 → 계정 목록에 합침 (없는 상품은 서버가 뺌)
        const r = await c.rpc('wishlist_merge', { p_ids: guest.map((x) => x.id) });
        if (!r.error) write(GUEST, null);
      }
      const { data, error } = await c.from('shop_wishlist').select('product_id, created_at').order('created_at', { ascending: false }).limit(MAX);
      if (error) { console.warn('wishlist', error); return; }
      member = u.id;
      items = (data || []).map((r) => ({ id: r.product_id, at: r.created_at }));
      persist();
      emit();
    };
    const attach = (A) => {
      if (!A || !A.available()) return Promise.resolve();
      if (auth === A) return syncing || Promise.resolve();
      auth = A;
      A.onChange((u) => { syncing = sync(u).catch((e) => console.warn('wishlist', e)); });
      return A.ready.then((u) => sync(u)).catch((e) => console.warn('wishlist', e));
    };
    let started = false;
    const start = () => {   // 관심 상품을 보여 주는 화면(상품 · 마이페이지)이 부름
      if (started) return;
      started = true;
      if (window.PM_AUTH) { syncing = attach(window.PM_AUTH); return; }
      if (!sessionUser()) { if (read(CACHE)) write(CACHE, null); return; }   // 비회원
      syncing = loadAuth().then((A) => attach(A)).catch((e) => console.warn('wishlist', e));
    };
    const boot = () => { if (window.PM_AUTH) start(); };   // auth.js 가 이미 있는 화면(마이페이지 · 결제 등)은 바로 — 더 받는 것 없음
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
    /* 담기 · 빼기 — 화면은 바로 바뀌고, 회원은 서버에 저장 (실패하면 되돌리고 알림) */
    /* 누른 그 순간만 움직임 (사장님 지시 2026-12-22 '담기에서 담았습니다로 넘어갈 때 애니메이션') — 처음 그릴 때 · 실패로 되돌릴 때는 없음
       담을 때 wish-anim-on (♡ 가 살짝 커졌다 돌아오며 초록으로 · 글씨는 아래에서 부드럽게) · 뺄 때 wish-anim-off (글씨만 부드럽게) — style.css */
    const animate = (id, on) => {
      document.querySelectorAll('[data-wish]').forEach((el) => {
        if (el.dataset.wish !== id) return;
        [el, el.closest('[data-wish-box]')].forEach((x) => {
          if (!x) return;
          x.classList.remove('wish-anim-on', 'wish-anim-off');
          void x.offsetWidth;   // 같은 움직임을 다시 시작
          x.classList.add(on ? 'wish-anim-on' : 'wish-anim-off');
        });
      });
    };
    const toggle = async (id, force, opts) => {
      start();
      if (syncing) await Promise.race([syncing, new Promise((r) => setTimeout(r, 2500))]);
      const on = typeof force === 'boolean' ? force : !has(id);
      if (on === has(id)) return on;
      const prev = items;
      items = on ? [{ id, at: new Date().toISOString() }, ...items.filter((x) => x.id !== id)].slice(0, MAX) : items.filter((x) => x.id !== id);
      persist();
      emit();
      if (opts && opts.anim) animate(id, on);
      if (member && auth) {
        const c = auth.client();
        const r = on
          ? await c.from('shop_wishlist').insert({ user_id: member, product_id: id })
          : await c.from('shop_wishlist').delete().eq('user_id', member).eq('product_id', id);
        if (r.error && r.error.code !== '23505') {   // 23505 = 이미 담겨 있음
          console.warn('wishlist', r.error);
          items = prev;
          persist();
          emit();
          document.querySelectorAll('.wish-anim-on, .wish-anim-off').forEach((x) => x.classList.remove('wish-anim-on', 'wish-anim-off'));
          if (window.PM && window.PM.toast) window.PM.toast(window.PM.t('wishFail'));
          return !on;
        }
      }
      return on;
    };
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-wish]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      toggle(b.dataset.wish, undefined, { anim: true });
    });
    /* 다른 탭에서 바꾸거나, 뒤로 가기로 예전 화면이 돌아왔을 때 */
    window.addEventListener('storage', (e) => { if (e.key === GUEST || e.key === CACHE) { items = member ? clean((read(CACHE) || {}).items) : clean(read(GUEST)); emit(); } });
    window.addEventListener('pageshow', (e) => { if (e.persisted) { items = member ? clean((read(CACHE) || {}).items) : fromDevice(); emit(); } });
    return {
      has, toggle, paint, start,
      list: () => items.slice(),
      onChange: (fn) => fns.push(fn),
      ready: () => syncing || Promise.resolve(),
      isMember: () => Boolean(member),
    };
  })();
  window.PM_WISH = wish;

  /* ───── 재입고 알림 숫자 (사장님 지시 2026-12-22 '입고되면 사람 아이콘 위에 빨간 숫자 알람') ─────
     회원의 재입고 알림 중 아직 안 본 입고 알림 수 — PC = 상단 사람 아이콘 위 · 모바일 = ☰ 위와 메뉴 안 '마이페이지' 옆 ([data-rs-badge] · layout.js)
     마이페이지 › 재입고 알림을 열면 0 (account.js · 본 때 = localStorage pm-rs-seen) · 9 넘으면 9+
     supabase 를 불러오지 않고 이 기기의 로그인 토큰으로 표 restock_alerts 를 바로 한 번 읽음 (본인 것만 RLS · 3분 동안은 기억한 숫자 pm-rs-badge) · 토큰이 지났으면 기억한 숫자 */
  const rsBadge = (() => {
    const KEY = 'pm-rs-badge';
    const SEEN = 'pm-rs-seen';
    const REST = 'https://qssrtzvipwvxcfszxomo.supabase.co/rest/v1/restock_alerts';
    const PUB = 'sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu';   // 공개 키 (auth.js · products.js 와 같음)
    const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 이 화면에서만 */ } };
    const session = () => { const v = read('pm-web-auth'); return v && v.user && v.user.id ? v : null; };
    const paint = (n) => {
      document.querySelectorAll('[data-rs-badge]').forEach((el) => {
        el.textContent = n > 9 ? '9+' : String(n || '');
        el.hidden = !n;
      });
    };
    const set = (n) => { const s = session(); if (!s) { write(KEY, null); paint(0); return; } write(KEY, { u: s.user.id, n, t: Date.now() }); paint(n); };
    let busy = null;
    const refresh = (force) => {
      const s = session();
      if (!s) { if (read(KEY)) write(KEY, null); paint(0); return Promise.resolve(); }
      const u = s.user.id;
      const c = read(KEY);
      if (c && c.u === u) paint(c.n);
      if (!force && c && c.u === u && Date.now() - c.t < 180e3) return Promise.resolve();
      if (!s.access_token || !(Number(s.expires_at) * 1000 > Date.now() + 30e3)) return Promise.resolve();   // 토큰이 지났음 — 마이페이지 등에서 새로 받으면 그때
      if (busy) return busy;
      const seen = read(SEEN);
      const since = seen && seen.u === u && seen.at ? `&notified_at=gt.${encodeURIComponent(seen.at)}` : '';
      busy = fetch(`${REST}?select=notified_at&user_id=eq.${encodeURIComponent(u)}&notified_at=not.is.null${since}&limit=50`, { headers: { apikey: PUB, Authorization: `Bearer ${s.access_token}` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((rows) => { if (Array.isArray(rows)) set(rows.length); })
        .catch(() => {})
        .finally(() => { busy = null; });
      return busy;
    };
    const boot = () => refresh(false);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
    window.addEventListener('pageshow', (e) => { if (e.persisted) refresh(false); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(false); });
    window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === 'pm-web-auth') { const c = read(KEY); const s = session(); paint(s && c && c.u === s.user.id ? c.n : 0); } });
    return { refresh, set };
  })();

  /* NEW: 새로 올린 식물은 올린 때부터 3일(72시간) 동안 이름 위에 작은 초록 'NEW' (사장님 지시 2026-12-14 · 품절이면 SOLD OUT 만)
     SOLD OUT 도 사진 위가 아니라 같은 자리(이름 위 작은 글씨)에 — products.js 가 created_at 을 p.created 로 넘김 */
  const NEW_HOURS = 72;
  const isNew = (p) => Boolean(p && p.category && p.created) && Date.now() - Date.parse(p.created) < NEW_HOURS * 3600e3;
  const cardHtml = (p, lang) => {
    const t = window.PM.t;
    const name = nameOf(p, lang);
    const sold = p.status === 'soldout';
    const canAdd = window.PM_CART && !sold && p.price != null;   // 가방 버튼 → 장바구니에 담기 (assets/js/cart.js)
    return `<li class="card${sold ? ' is-soldout' : ''}" id="p-${esc(p.id)}">
      <a class="card__link" href="/product/?id=${encodeURIComponent(p.id)}">
        <span class="card__img${p.plain ? ' is-plain' : ''}"><img src="${esc(p.image)}" alt="${esc(name)}" width="750" height="1000" loading="lazy"></span>
        <span class="card__body">
          ${sold ? `<span class="card__tag card__tag--sold">${esc(soldLabel(p, t))}</span>` : isNew(p) ? `<span class="card__tag card__tag--new">${esc(t('newTag'))}</span>` : ''}
          <span class="card__name">${nameHtml(name)}</span>
          <span class="card__sci">${sciHtml(p)}</span>
          <span class="card__price">${esc(p.price == null ? t('priceAsk') : money(p.price, lang))}</span>
          ${isPre(p) && !sold ? `<span class="card__note card__note--pre">${esc(t('preCard', { date: dateText(p.pre.ship, lang, true) }))}</span>` : ''}
          ${p.exact ? `<span class="card__note">${esc(t('exactShip'))}</span>` : ''}
        </span>
      </a>
      ${canAdd ? `<button class="card__cart" type="button" data-cart-add="${esc(p.id)}" aria-label="${esc(t('addToCartName', { name }))}">${BAG}</button>` : ''}
    </li>`;
  };
  /* 주문 · 결제 승인 서버 부르기 → { ok, status, data } (주문번호와 금액은 서버가 정함) */
  const payCall = async (body, token) => {
    const res = await fetch(config.payUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.ok === true, status: res.status, data };
  };
  /* 에스크로 주문의 지금 단계 (o.escrow · o.escrow_info — supabase/web48)
       hold 발송 · 배송 등록 전 · ready 구매 확정을 누를 수 있음 · claimed 손님이 방금 고름(이니시스 통보 전) · confirm 구매 확정(자동 · 강제 포함) · deny 구매 거절 · refund 거절 확인 · 거래 취소 */
  const escrowStep = (o) => {
    if (!o || !o.escrow) return '';
    const i = o.escrow_info || {};
    if (['confirm', 'auto', 'forced'].includes(i.state)) return 'confirm';
    if (['dncf', 'cancel'].includes(i.state)) return 'refund';
    if (i.state === 'deny') return 'deny';
    if (i.claim === 'deny') return 'deny';
    if (i.site_auto) return 'confirm';
    if (i.claim) return 'claimed';
    return i.dlv && ['shipped', 'delivered'].includes(o.status) ? 'ready' : 'hold';
  };
  /* 자동 확정인지 (손님이 직접 누른 것이 아닌지) — 이니시스 통보 auto · 통보가 없으면 우리 홈페이지의 자동 확정(site_auto · 배송 완료 후 3일 · 사장님 지시 2026-12-31 '네이버처럼 우리 홈페이지에서' · '3일후 자동 확정으로') */
  const escrowAuto = (o) => {
    const i = (o && o.escrow_info) || {};
    return i.state === 'auto' || (!['confirm', 'forced'].includes(i.state) && Boolean(i.site_auto) && i.claim !== 'confirm');
  };
  /* 구매 확정 = 시안 B '안내 칸형' (사장님 지시 2026-12-31) — 마이페이지 › 주문 및 배송(account.js) · 비회원 주문 조회(order-lookup.js)
       누를 수 있을 때(ready)만 회색 둥근 칸 + [구매 확정] · 끝난 뒤에는 작은 글씨 (구매 확정 완료 · 자동 구매 확정 · 구매 거절 접수 · 구매 거절 처리 완료) */
  const tr = (k) => (window.PM ? window.PM.t(k) : k);
  const escrowBox = (o) => (escrowStep(o) !== 'ready' ? ''
    : `<div class="esc-box"><p><b>${esc(tr('escGoHead'))}</b>${esc(tr('escGoText'))}</p><button class="esc-go" type="button" data-esc-go="${esc(o.id)}">${esc(tr('escGo'))}</button></div>`);
  const escrowDone = (o) => {
    const st = escrowStep(o);
    const k = st === 'confirm' && escrowAuto(o) ? 'escAuto' : { claimed: 'escDone', confirm: 'escDone', deny: 'escDeny', refund: 'escDenyDone' }[st];
    return k ? `<span class="esc-done${st === 'deny' ? ' is-deny' : ''}">${esc(tr(k))}</span>` : '';
  };
  /* [구매 확정] → 서버(action=escrow_confirm)가 준 값으로 이니시스 구매 결정 창을 엶 (구매 확인 · 구매 거절은 그 창에서 고름)
     끝나면 서버(…/shop-payment/escrow-pc · escrow-m)를 거쳐 ?esc=confirm · deny · fail 로 돌아옴 → escrowBack · 결제창 스크립트는 누를 때만 받음 */
  const PRO_SRC = 'https://paypro.inicis.com/std/payment/js/INIPayPro_v2.js';
  const escrowOpen = async (btn, contact, token) => {
    if (btn.disabled) return;
    btn.disabled = true;
    const PC = window.PM_GALLERY === 'stack';
    const fail = (k) => { btn.disabled = false; if (window.PM) window.PM.toast(tr(k)); };
    try {
      const ready = () => Boolean(window.INIPayPro && typeof window.INIPayPro.requestPayment === 'function');
      const [r] = await Promise.all([
        payCall({ action: 'escrow_confirm', orderId: btn.dataset.escGo, site: PC ? 'pc' : 'm', ...(contact ? { contact } : {}) }, token),
        ready() ? null : loadScript(PRO_SRC),
      ]);
      if (!r.ok || !r.data.pay) { fail(r.data && r.data.error === 'state' ? 'escState' : 'escFail'); return; }
      window.INIPayPro.requestPayment({ ...r.data.pay, P_DEVICE_TYPE: PC ? 'WEB' : 'MOBILE' });
      setTimeout(() => { btn.disabled = false; }, 5000);   // 창을 그냥 닫았을 때 다시 누를 수 있게
    } catch (e) { console.error(e); fail('escFail'); }
  };
  /* 구매 결정 창에서 돌아왔을 때: 결과를 한 번만 알리고 주소에서 esc 를 뺌 */
  const escrowBack = () => {
    const q = new URLSearchParams(location.search);
    const k = { confirm: 'escBackOk', deny: 'escBackDeny', fail: 'escFail' }[q.get('esc')];
    if (!q.has('esc')) return;
    q.delete('esc');
    history.replaceState(history.state, '', location.pathname + (q.toString() ? `?${q}` : '') + location.hash);
    if (k && window.PM) window.PM.toast(tr(k));
  };
  /* 주문/결제 → 결제 결과 페이지로 주문 내용을 넘기는 임시 보관 (이 탭에서만) */
  const ORDER_KEY = 'pm-order';
  const saveOrder = (o) => { try { sessionStorage.setItem(ORDER_KEY, JSON.stringify(o)); } catch (e) {} };
  const loadOrder = () => { try { return JSON.parse(sessionStorage.getItem(ORDER_KEY) || 'null'); } catch (e) { return null; } };

  window.PM_SHOP = { config, esc, nameHtml, won, fx, money, moneySum, find, nameOf, category, collabOf, groupOf, maxQty, shippingFor, shipRowHtml, isTest, payClosed, escrowLocked, joinClosed, payNotice,
    isPre, preMix, preShipOf, dateText, soldLabel, todayKst, onSale, isNew, mountSaleToggle, sciHtml, sciNameHtml, hybridHtml, hybridText, bareName, codeTag, taxonText, taxonHtml, normTaxon, withRegion, regionName, quoteFix, codeHtml, textOf, cardHtml, HEART, wish, loadAuth, rsBadge, payCall, escrowStep, escrowAuto, escrowBox, escrowDone, escrowOpen, escrowBack, saveOrder, loadOrder, COURIERS, courierName, trackUrl };
})();
