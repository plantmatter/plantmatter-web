/* PLANT MATTER — 주문·결제 설정 (제품 상세 · 주문/결제 · 결제 결과 페이지가 함께 씀)
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요.

   ▸ 결제: 토스페이먼츠 결제위젯
     - clientKey 는 '클라이언트 키'(공개해도 되는 키)만 넣습니다. test_gck_… 또는 live_gck_…
     - 시크릿 키(test_gsk_… / live_gsk_…)는 절대 이 파일이나 사이트 어디에도 넣지 마세요.
     - 지금 키는 토스페이먼츠 개발 문서의 공용 테스트 키 → 결제 화면은 실제와 같지만 돈은 나가지 않습니다.
     - 주문 · 결제 승인은 서버(Supabase Edge Function 'shop-payment', payUrl)가 합니다:
       주문 버튼 → 서버가 DB 가격으로 금액 계산 · 주문번호 발급 → 토스 결제창 → 서버가 재고 확인 후 토스에 승인 요청 → 주문 저장
     - 실제 판매: 가맹 계약 후 상점관리자 > 개발 정보 > '결제위젯 연동 키'의 클라이언트 키(live_gck_…)를 아래 clientKey 에,
       시크릿 키(live_gsk_…)를 Supabase > Edge Functions > Secrets 의 TOSS_SECRET_KEY 에 넣습니다 (두 키는 같은 짝).
       배송비를 바꾸면 supabase/functions/shop-payment/index.ts 의 SHIPPING 도 같게 바꿔 주세요.
 */
(() => {
  const config = {
    clientKey: 'test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm',
    payUrl: 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/shop-payment',   // 주문 · 결제 승인 서버
    shippingFee: 4500,       // 배송비(원). 0 이면 화면에 표시하지 않음 (사장님 지시 2026-12: 4,500원)
    freeShippingOver: 50000, // 상품 합계가 이 금액(원) 이상이면 배송비 무료. 쓰지 않으면 null
    maxQty: 9,               // 한 번에 살 수 있는 최대 수량 (식물별로 products.js 의 stock 이 있으면 그 수만큼)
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
  const find = (id) => (window.PM_PRODUCTS || []).find((p) => p.id === id) || null;
  const nameOf = (p, lang) => (p.name && (p.name[lang] || p.name.ko)) || p.id;
  const category = (id) => (window.PM_CATEGORIES || []).find((c) => c.id === id) || null;
  const maxQty = (p) => Math.max(1, Math.min(config.maxQty, p && Number.isFinite(p.stock) ? p.stock : config.maxQty));
  const shippingFor = (subtotal) =>
    config.shippingFee > 0 && !(config.freeShippingOver != null && subtotal >= config.freeShippingOver) ? config.shippingFee : 0;
  const isTest = () => /^test_/.test(config.clientKey);
  /* 이름 아래 둘째 줄: 식물은 학명(앞부분 이탤릭), 협업 제품은 sub (예: BOWL LONG - 4)
     계통 코드(예: LA0515-05)는 여기 붙이지 않고 식물 상세 › 개체 정보를 펼쳤을 때만 보임 (codeHtml) */
  /* ---------- 식물 이름 구성 (Supabase taxon · supabase/web16_taxon.sql) ----------
     { genus 속명, qualifier 동정 한정어, epithet 종소명, rank 종하 분류 계급, infra 종하소명, author 명명자, ident 별칭 및 식별명 }
     → Genus [sp. | aff. | cf.] epithet [subsp. | var. | f. infra] [Author] [‘ident’]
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
    if (ident) out.push([`‘${ident}’`, false]);
    return out;
  };
  const taxonText = (t, withAuthor = false) => taxonParts(t, withAuthor).map(([s]) => s).join(' ');
  const taxonHtml = (t, withAuthor = false) => {
    const runs = [];   // 이웃한 이탤릭끼리 한 <i> 로
    taxonParts(t, withAuthor).forEach(([s, it]) => { const last = runs[runs.length - 1]; if (last && last[1] === it) last[0] += ` ${s}`; else runs.push([s, it]); });
    return runs.map(([s, it]) => (it ? `<i>${esc(s)}</i>` : esc(s))).join(' ');
  };
  const hasTaxon = (p) => Boolean(p && !p.sub && p.taxon && String(p.taxon.genus || '').trim());
  /* 학명 (식물 상세 › 개체 정보 · 명명자 포함): taxon → 없으면 sciName [이탤릭, 나머지] → 없으면 유통명(sci) */
  const sciNameHtml = (p) => {
    if (hasTaxon(p)) return taxonHtml(p.taxon, true);
    if (p.sub || !(p.sciName && (p.sciName[0] || p.sciName[1]))) return sciHtml(p);
    const [italic = '', rest = ''] = p.sciName;
    return `<i>${esc(italic)}</i>${rest ? ' ' + esc(rest) : ''}`;
  };
  const codeHtml = (p) => (p && p.code ? `<span class="sci-code">${esc(p.code)}</span>` : '');
  const sciHtml = (p) => {
    if (p.sub) return esc(p.sub);
    if (hasTaxon(p)) return taxonHtml(p.taxon);   // 유통명: 명명자 없이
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
  const cardHtml = (p, lang) => {
    const t = window.PM.t;
    const name = nameOf(p, lang);
    const sold = p.status === 'soldout';
    const canAdd = window.PM_CART && !sold && p.price != null;   // 가방 버튼 → 장바구니에 담기 (assets/js/cart.js)
    return `<li class="card${sold ? ' is-soldout' : ''}" id="p-${esc(p.id)}">
      <a class="card__link" href="/product/?id=${encodeURIComponent(p.id)}">
        <span class="card__img${p.plain ? ' is-plain' : ''}"><img src="${esc(p.image)}" alt="${esc(name)}" width="750" height="1000" loading="lazy"></span>
        ${sold ? `<span class="card__badge">${esc(t('soldOut'))}</span>` : ''}
        <span class="card__body">
          <span class="card__name">${esc(name)}</span>
          <span class="card__sci">${sciHtml(p)}</span>
          <span class="card__price">${esc(p.price == null ? t('priceAsk') : won(p.price))}</span>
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
  /* 주문/결제 → 결제 결과 페이지로 주문 내용을 넘기는 임시 보관 (이 탭에서만) */
  const ORDER_KEY = 'pm-order';
  const saveOrder = (o) => { try { sessionStorage.setItem(ORDER_KEY, JSON.stringify(o)); } catch (e) {} };
  const loadOrder = () => { try { return JSON.parse(sessionStorage.getItem(ORDER_KEY) || 'null'); } catch (e) { return null; } };

  window.PM_SHOP = { config, esc, won, find, nameOf, category, collabOf, groupOf, maxQty, shippingFor, isTest, sciHtml, sciNameHtml, taxonText, taxonHtml, normTaxon, codeHtml, textOf, cardHtml, payCall, saveOrder, loadOrder, COURIERS, courierName, trackUrl };
})();
