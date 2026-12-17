/* PLANT MATTER — 주문·결제 설정 (제품 상세 · 주문/결제 · 결제 결과 페이지가 함께 씀)
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요.

   ▸ 결제: KG이니시스 INIpay PRO (PC · 모바일 같은 결제창 · checkout 페이지가 INIPayPro_v2.js 를 불러옴)
     - 이 파일에는 비밀값이 없습니다. 상점아이디(MID) · 위변조 Hash Key · INIAPI Key 는 모두 서버(Supabase > Edge Functions > Secrets)에만:
       INICIS_MID · INICIS_HASHKEY · INICIS_API_KEY (supabase/functions/shop-payment/index.ts 맨 위 설명)
     - 지금은 이니시스 공용 테스트 상점(INIpayTest) → payTest: true 로 화면에 '테스트 결제' 표시
     - 주문 · 결제 승인은 서버(Supabase Edge Function 'shop-payment', payUrl)가 합니다:
       주문 버튼 → 서버가 DB 가격으로 금액 계산 · 주문번호 · 결제창 값 발급 → 이니시스 결제창 → 서버가 재고 확인 후 승인 → 주문 저장
     - 실제 판매: 이니시스 계약 후 위 Secrets 3개를 넣고, 아래 payTest 를 false 로 바꿉니다.
       배송비를 바꾸면 supabase/functions/shop-payment/index.ts 의 SHIPPING 도 같게 바꿔 주세요.
 */
(() => {
  const config = {
    payTest: true,           // 이니시스 테스트 상점(INIpayTest)으로 결제 중이면 true (실제 판매를 시작하면 false)
    payUrl: 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/shop-payment',   // 주문 · 결제 승인 서버
    shippingFee: 4500,       // 배송비(원). 0 이면 화면에 표시하지 않음 (사장님 지시 2026-12: 4,500원)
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
    if (!en || v('qualifier') !== 'sp.' || v('epithet') || v('ident')) return n;
    return n.replace(/\bsp\.(\s*#\S+)?\s*$/, (m, tag) => `sp. (from ${en})${tag || ''}`);
  };
  const nameOf = (p, lang) => {
    const n = (p.name && (p.name[lang] || p.name.ko)) || p.id;
    return p.taxon && !p.sub ? regionName(n, p.taxon, p.origin) : n;
  };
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
    out.push([v('genus'), true]);
    if (v('qualifier')) out.push([v('qualifier'), false]);
    if (v('epithet')) out.push([v('epithet'), true]);
    if (v('rank') && v('infra')) out.push([v('rank'), false], [v('infra'), true]);
    if (withAuthor && v('author')) out.push([v('author'), false]);
    const ident = String(t.ident || '').trim().replace(/^['‘’"“”]+|['‘’"“”]+$/g, '').trim();
    if (ident) out.push([/^\(.+\)$/.test(ident) ? ident : `‘${ident}’`, false]);   // (Malaysia) 처럼 괄호로 쓴 산지 표기는 따옴표 없이 그대로 (사장님 지시 2026-12-12 · Piper sp. (Malaysia))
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
    if (v('qualifier') === 'sp.' && !v('epithet') && !v('ident') && en) n.ident = `(from ${en})`;
    return n;
  };
  const taxonOf = (p) => withRegion(p.taxon, p.origin);
  /* 학명 (식물 상세 › 개체 정보 · 명명자 포함): taxon → 없으면 sciName [이탤릭, 나머지] → 없으면 유통명(sci) */
  const sciNameHtml = (p) => {
    if (hasTaxon(p)) return taxonHtml(taxonOf(p), true);
    if (p.sub || !(p.sciName && (p.sciName[0] || p.sciName[1]))) return sciHtml(p);
    const [italic = '', rest = ''] = p.sciName;
    return `<i>${esc(italic)}</i>${rest ? ' ' + esc(rest) : ''}`;
  };
  const codeHtml = (p) => (p && p.code ? `<span class="sci-code">${esc(p.code)}</span>` : '');
  /* 이름 끝의 '(from 산지)' 는 다음 줄로 (사장님 지시 2026-12-17) — 화면의 이름 줄만 (목록 카드 · 상품 화면 · 장바구니 · 결제) · 아래 학명 줄은 한 줄 그대로 ("밑에 영어는 줄 내리지 말고")
     글자는 그대로라 복사 · 화면 낭독은 한 줄처럼 · style.css .nm-from */
  const FROM_RE = /\s*(\((?:from|From) [^()]*\))\s*$/;
  const fromBreak = (html) => html.replace(FROM_RE, ' <span class="nm-from">$1</span>');
  const nameHtml = (name) => fromBreak(esc(name));
  const sciHtml = (p) => {
    if (p.sub) return esc(p.sub);
    if (hasTaxon(p)) return taxonHtml(taxonOf(p));   // 유통명: 명명자 없이
    const [italic = '', rest = ''] = p.sci || [];
    return `<i>${esc(italic)}</i>${rest ? ' ' + esc(rest) : ''}`;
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

  /* 배송 추적 (사장님 지시 2026-12-17 · 네이버 주문처럼 사이트 안에서 배송 단계) — 마이페이지 주문 내역 · 주문 조회 · 관리자 주문 관리
     결제 서버(shop-payment)가 딜리버리트래커에서 읽어 shop_orders.tracking 에 저장: { state, events: [{ time, code, status, desc, where }], checkedAt, error }
     단계 막대 = 상품 인수 → 이동 중 → 배송 출발 → 배송 완료 · 아래 [배송 단계 전체 보기] (최근 것부터)
     자동 추적되는 택배사 = 서버 CARRIER_ID 와 같게 (그 밖의 택배사 · 직접 배송은 [배송 조회] 링크만) */
  const TRACKABLE = ['cj', 'epost', 'hanjin', 'lotte', 'logen', 'kdexp'];
  const TRK_STEP = { INFORMATION_RECEIVED: 0, AT_PICKUP: 1, IN_TRANSIT: 2, OUT_FOR_DELIVERY: 3, ATTEMPT_FAIL: 3, AVAILABLE_FOR_PICKUP: 3, DELIVERED: 4 };
  const TRK_OFF = 'pm-trk-off';   // 서버에 추적 키가 없으면 이 탭에서는 다시 묻지 않음
  const trackable = (o) => !!(o && o.tracking_no && TRACKABLE.includes(o.courier) && o.delivery !== 'pickup' && (o.status === 'shipped' || o.status === 'delivered'));
  /* 한국 시각으로: ko 12.18 (목) 14:20 · ja 12/18(木) 14:20 · en Dec 18, 14:20 */
  const trkTime = (iso, lang) => {
    const d = new Date(iso || '');
    if (Number.isNaN(d.getTime())) return '';
    const parts = new Intl.DateTimeFormat({ ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[lang] || 'ko-KR', {
      timeZone: 'Asia/Seoul', month: lang === 'en' ? 'short' : 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(d).reduce((a, x) => ({ ...a, [x.type]: x.value }), {});
    const hm = `${parts.hour}:${parts.minute}`;
    return lang === 'en' ? `${parts.month} ${parts.day}, ${hm}` : lang === 'ja' ? `${parts.month}/${parts.day}(${parts.weekday}) ${hm}` : `${parts.month}.${parts.day} (${parts.weekday}) ${hm}`;
  };
  const trackHtml = (o, lang) => {
    const t = window.PM.t;
    const tr = o && o.tracking;
    if (!trackable(o) || !tr) return '';
    const evs = Array.isArray(tr.events) ? tr.events.filter((e) => e && (e.time || e.desc)) : [];
    if (!evs.length) return tr.error === 'not_found' ? `<div class="trk"><p class="trk__none">${esc(t('trkNone'))}</p></div>` : '';
    let step = TRK_STEP[tr.state];
    if (step == null) step = Math.max(0, ...evs.map((e) => TRK_STEP[e.code] ?? 0));
    if (o.status === 'delivered') step = 4;   // 관리자가 배송 완료로 바꿨으면 그대로
    const label = (e) => { const k = `trkC_${e.code}`; const v = t(k); return v && v !== k ? v : e.status || e.code; };
    const sub = (e) => [trkTime(e.time, lang), e.where, lang === 'ko' ? e.desc : ''].filter(Boolean).map(esc).join(' · ');
    const last = evs[evs.length - 1];
    const warn = ['EXCEPTION', 'ATTEMPT_FAIL'].includes(last.code) && o.status !== 'delivered';
    return `<div class="trk${warn ? ' is-warn' : ''}">
      <ol class="trk__steps">${[1, 2, 3, 4].map((i) => `<li class="${i < step ? 'is-done' : i === step ? 'is-now' : ''}">${esc(t(`trkS${i}`))}</li>`).join('')}</ol>
      <p class="trk__now"><b>${esc(label(last))}</b> <span>${sub(last)}</span></p>
      ${evs.length > 1 ? `<details class="trk__log"><summary>${esc(t('trkAll'))} (${evs.length})</summary><ol>${evs.slice().reverse().map((e) => `<li><b>${esc(label(e))}</b><span>${sub(e)}</span></li>`).join('')}</ol></details>` : ''}
    </div>`;
  };
  /* 배송 단계를 서버에서 새로 받음 (오래됐거나 아직 없을 때만 · 서버도 20분 안에 읽었으면 그대로) → { tracking, status } 또는 null
     opts: { contact } 비회원(주문 조회) · { token } 회원 · 관리자 · { force } 관리자 '다시 조회' */
  const trackStale = (o, ms = 3600e3) => trackable(o) && o.status === 'shipped'
    && (!o.tracking || !o.tracking.checkedAt || Date.now() - Date.parse(o.tracking.checkedAt) > ms);
  const trackFetch = async (o, opts = {}) => {
    try { if (!opts.force && sessionStorage.getItem(TRK_OFF)) return null; } catch (e) { /* 없음 */ }
    try {
      const r = await payCall({ action: 'track', orderId: o.id, contact: opts.contact || undefined, force: !!opts.force }, opts.token);
      if (!r.ok) return null;
      if (r.data.on === false) { try { sessionStorage.setItem(TRK_OFF, '1'); } catch (e) { /* 없음 */ } return null; }
      return { tracking: r.data.tracking || null, status: r.data.status || o.status };
    } catch (e) { return null; }
  };
  /* 주문/결제 → 결제 결과 페이지로 주문 내용을 넘기는 임시 보관 (이 탭에서만) */
  const ORDER_KEY = 'pm-order';
  const saveOrder = (o) => { try { sessionStorage.setItem(ORDER_KEY, JSON.stringify(o)); } catch (e) {} };
  const loadOrder = () => { try { return JSON.parse(sessionStorage.getItem(ORDER_KEY) || 'null'); } catch (e) { return null; } };

  window.PM_SHOP = { config, esc, nameHtml, won, fx, money, moneySum, find, nameOf, category, collabOf, groupOf, maxQty, shippingFor, shipRowHtml, isTest,
    isPre, preMix, preShipOf, dateText, soldLabel, todayKst, onSale, isNew, mountSaleToggle, sciHtml, sciNameHtml, taxonText, taxonHtml, normTaxon, withRegion, regionName, codeHtml, textOf, cardHtml, payCall, saveOrder, loadOrder, COURIERS, courierName, trackUrl,
    TRACKABLE, trackable, trackHtml, trackStale, trackFetch };
})();
