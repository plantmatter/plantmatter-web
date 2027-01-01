/* PLANT MATTER — 관리자 › 매출 관리 (/admin/sales/ · 관리자 계정만 · 사장님 지시 2027-01-02 '따로 페이지 관리처럼 페이지를' → 시안 A 탭형)
   주문 관리 안의 탭이던 매출 · 제품 통계 · 세금을 페이지 관리(/admin/)와 같은 모양(큰 제목 + 옆 탭)으로 옮김
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요.
   ▸ 매출: 오늘 · 기간 매출 · 주문당 평균 · 면세/과세 → 최근 14일 매출 막대 (마우스를 올리면 주문 수) + 표
   ▸ 제품 통계: 많이 본 제품 · 구매율 높은 제품 · 많이 팔린 제품(매출) + 전체 표 (머리를 누르면 그 순서로 · 기록 없는 제품은 접어 둠)
     조회 = 상품 페이지 방문 기록(같은 사람이 30분 안에 다시 본 것은 한 번 · 관리자 기기 · 로봇 제외) · 구매율 = 주문 수 ÷ 그 상품을 본 사람 수
   ▸ 세금: 부가세 신고 준비표 — 1년(간이과세자 신고 단위)마다 과세 · 면세 · 받은 방법별 금액 + 세무사 전달용 엑셀 (사장님 지시 2026-12-31 · 시안 B · 아래 '세금')
   기간(7 · 30 · 90일) · '테스트 결제 포함'은 매출 · 제품 통계에만
   DB: supabase/web33_sales_stats.sql (admin_sales_stats — 관리자인지 서버가 다시 확인) */
(() => {
  const body = document.querySelector('[data-sales-page]');
  if (!body) return;
  const WIDE = window.PM_GALLERY === 'stack';   // PC 사이트 (layout.js)
  const A = window.PM_AUTH;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const won = (n) => `₩ ${Number(n || 0).toLocaleString('ko-KR')}`;
  const num = (n) => Number(n || 0).toLocaleString('ko-KR');
  const db = () => (A && A.client ? A.client() : null);
  const errText = (err) => (err && (err.message || err.error_description)) || String(err || '');
  const METHOD = { card: '카드', bank: '계좌이체', trans: '계좌이체', vbank: '가상계좌', points: '적립금', test: '테스트 결제' };
  const methodName = (m) => METHOD[String(m || '').toLowerCase()] || m || '';   // admin-orders.js 와 같게

  const TABS = { sales: '매출', products: '제품 통계', tax: '세금' };
  const ORDER = Object.keys(TABS);
  const stateEl = body.querySelector('[data-sales-state]');
  const app = body.querySelector('[data-sales-app]');
  const barEl = body.querySelector('[data-sales-bar]');
  const optsEl = body.querySelector('[data-ado-opts]');
  const titleEl = body.querySelector('[data-sales-title]');
  const headEl = titleEl.closest('.list__head');
  let tab = 'sales';
  let days = 30;
  let withTest = false;
  let stats = null;
  let sortKey = 'views';   // 제품 표 순서
  let allRows = false;     // 기록 없는 제품까지 보기
  try { withTest = localStorage.getItem('pm-ado-test') === '1'; } catch (e) { /* 없음 */ }
  body.querySelector('[data-ado-days]').value = String(days);
  body.querySelector('[data-ado-test]').checked = withTest;

  /* ---------- 탭 (페이지 관리 admin.js 와 같은 모양 · 같은 움직임) ---------- */
  const secOf = (k) => body.querySelector(`[data-ado-sec="${k}"]`);
  const setTab = (t) => {
    tab = TABS[t] ? t : 'sales';
    body.querySelectorAll('[data-ado-tab]').forEach((a) => {
      const on = a.dataset.adoTab === tab;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    ORDER.forEach((k) => { secOf(k).hidden = k !== tab; });
    optsEl.hidden = tab === 'tax';   // 세금은 해마다 · 테스트 결제는 늘 뺌
    titleEl.textContent = TABS[tab];
    document.title = `ADMIN · ${TABS[tab]} — PLANT MATTER`;
    if (tab === 'tax') loadTax();
  };
  if (window.PM_TITLE_FOLLOW) window.PM_TITLE_FOLLOW(headEl, barEl);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let running = [];
  const slideTab = (to) => {
    const from = tab;
    const dir = Math.sign(ORDER.indexOf(to) - ORDER.indexOf(from));
    running.forEach((a) => a.cancel());
    running = [];
    if (!dir || calm.matches || !headEl.animate) { setTab(to); return; }
    const dist = Math.round(Math.min(72, window.innerWidth * 0.08));
    const outs = [headEl, secOf(from)].map((el) => el.animate(
      [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-dir * dist}px)`, opacity: 0 }],
      { duration: 220, easing: 'cubic-bezier(.55, 0, .75, .3)', fill: 'forwards' }));
    running = outs;
    Promise.all(outs.map((a) => a.finished)).then(() => {
      setTab(to);
      outs.forEach((a) => a.cancel());
      running = [headEl, secOf(to)].map((el, i) => el.animate(
        [{ transform: `translateX(${dir * dist}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 560, delay: i ? 40 : 0, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
    }, () => {});
  };

  /* ---------- 매출 숫자 네 칸 ---------- */
  const renderSum = () => {
    const el = body.querySelector('[data-ado-sum]');
    if (!stats) { el.innerHTML = '<div><dt>매출</dt><dd>—</dd></div>'; return; }
    const s = stats.sum || {};
    const n = Number(s.period_orders || 0);
    el.innerHTML = `
      <div><dt>오늘 매출</dt><dd>${esc(won(s.today_sales))}<small>주문 ${num(s.today_orders)}건</small></dd></div>
      <div><dt>최근 ${num(stats.days)}일 매출</dt><dd>${esc(won(s.period_sales))}<small>주문 ${num(n)}건${s.period_canceled ? ` · 취소 ${num(s.period_canceled)}건` : ''}</small></dd></div>
      <div><dt>주문당 평균</dt><dd>${n ? esc(won(Math.round(s.period_sales / n))) : '—'}<small>회원 주문 ${num(s.period_members)}건</small></dd></div>
      <div><dt>면세 (식물)</dt><dd>${esc(won(s.period_tax_free || 0))}<small>과세 (제품) ${esc(won(s.period_taxable || 0))}</small></dd></div>`;
  };

  /* ---------- 통계 (admin_sales_stats · supabase/web33) ---------- */
  const loadStats = async () => {
    const c = db();
    if (!c) return;
    const { data, error } = await c.rpc('admin_sales_stats', { p_days: days, p_include_test: withTest });
    stats = error ? null : data;
    if (error) console.error(error);
    renderSum();
    renderProducts();
    renderSales(error);
  };
  const S = () => window.PM_SHOP;
  const pname = (id) => { const p = S() && S().find ? S().find(id) : null; return p && S().nameOf ? S().nameOf(p, 'ko') + (p.sub ? ` ${p.sub}` : '') : id; };   // 이름이 같은 화분은 모델명으로 구분
  const pct = (r) => (r == null ? '—' : `${(Math.round(r * 1000) / 10).toLocaleString('ko-KR')}%`);
  const rateOf = (r) => (r.visitors ? Math.min(1, r.orders / r.visitors) : null);
  const productRows = () => {
    const by = new Map();
    (window.PM_PRODUCTS || []).forEach((p) => by.set(p.id, { id: p.id, views: 0, visitors: 0, orders: 0, qty: 0, revenue: 0 }));   // 아직 기록이 없는 상품도 0 으로
    ((stats && stats.products) || []).forEach((r) => by.set(r.id, { ...r }));
    return [...by.values()].map((r) => ({ ...r, name: pname(r.id), rate: rateOf(r) }));
  };
  const SORTS = { views: ['조회', (r) => r.views], visitors: ['본 사람', (r) => r.visitors], orders: ['주문', (r) => r.orders], qty: ['판매 수량', (r) => r.qty], revenue: ['매출', (r) => r.revenue], rate: ['구매율', (r) => (r.rate == null ? -1 : r.rate)] };
  const renderProducts = () => {
    const el = body.querySelector('[data-ado-products]');
    if (!el) return;
    if (!stats) { el.innerHTML = '<p class="adu__msg">통계를 불러오지 못했습니다. supabase/web33_sales_stats.sql 을 실행했는지 확인해 주세요.</p>'; return; }
    const rows = productRows();
    const top = (key, val, label, filt) => {
      const list = rows.filter(filt || ((r) => SORTS[key][1](r) > 0)).sort((a, b) => SORTS[key][1](b) - SORTS[key][1](a) || b.views - a.views).slice(0, 5);
      return `<section><h3 class="adu-h">${esc(label)}</h3>${list.length
        ? `<ol class="adu-rank">${list.map((r) => `<li><span><a href="/product/?id=${encodeURIComponent(r.id)}" target="_blank" rel="noopener">${esc(r.name)}</a></span><b>${esc(val(r))}</b></li>`).join('')}</ol>`
        : '<p class="adu__msg">아직 기록이 없습니다.</p>'}</section>`;
    };
    const sorted = rows.slice().sort((a, b) => SORTS[sortKey][1](b) - SORTS[sortKey][1](a) || b.views - a.views || a.name.localeCompare(b.name));
    const known = sorted.filter((r) => r.views || r.orders || r.qty);
    const none = sorted.length - known.length;
    const shown = allRows ? sorted : known;
    const s = stats.sum || {};
    el.innerHTML = `
      <p class="ado-cap">최근 ${num(stats.days)}일 · 상품 페이지 조회 ${num(s.product_views)}회 · 본 사람 ${num(s.product_visitors)}명 · 구매율 = 그 상품이 들어 있는 주문 ÷ 그 상품을 본 사람${withTest ? ' · 테스트 결제 포함' : ''}</p>
      <div class="ado-three">
        ${top('views', (r) => `${num(r.views)}회`, '많이 본 제품')}
        ${top('rate', (r) => `${pct(r.rate)} (${num(r.orders)}/${num(r.visitors)})`, '구매율 높은 제품', (r) => r.rate != null && r.orders > 0)}
        ${top('revenue', (r) => won(r.revenue), '많이 팔린 제품 (매출)')}
      </div>
      <div class="ado-tablewrap"><table class="ado-table">
        <thead><tr><th>제품</th>${Object.entries(SORTS).map(([k, [label]]) => `<th><button type="button" data-ado-sort="${k}" class="${k === sortKey ? 'is-on' : ''}" aria-pressed="${k === sortKey}">${esc(label)}${k === sortKey ? ' ↓' : ''}</button></th>`).join('')}</tr></thead>
        <tbody>${shown.map((r) => `<tr><td><a href="/product/?id=${encodeURIComponent(r.id)}" target="_blank" rel="noopener">${esc(r.name)}</a></td><td>${num(r.views)}</td><td>${num(r.visitors)}</td><td>${num(r.orders)}</td><td>${num(r.qty)}</td><td>${esc(won(r.revenue))}</td><td>${esc(pct(r.rate))}</td></tr>`).join('')}</tbody>
      </table></div>${none ? `<button type="button" class="st-more" data-ado-all aria-expanded="${allRows}">${allRows ? '기록 없는 제품 접기' : `아직 기록이 없는 제품 ${num(none)}개 보기`}</button>` : ''}`;
  };
  const dayLabel = (d) => { const x = new Date(`${d}T00:00:00+09:00`); return `${x.getMonth() + 1}/${x.getDate()}`; };
  const dayFull = (d) => new Date(`${d}T00:00:00+09:00`).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' });
  const renderSales = (err) => {
    const el = body.querySelector('[data-ado-sales]');
    if (!el) return;
    if (!stats) { el.innerHTML = `<p class="adu__msg">매출을 불러오지 못했습니다.${err ? ` ${esc(errText(err))}` : ''}</p>`; return; }
    const daily = stats.daily || [];
    const max = Math.max(0, ...daily.map((d) => d.sales));
    const top = Math.max(1, max);
    const last = daily.length - 1;
    const cols = daily.map((d, i) => {
      const h = d.sales ? Math.max(2, Math.round((d.sales / top) * 100)) : 0;
      const tip = `${dayFull(d.day)} · 매출 ${won(d.sales)} · 주문 ${num(d.orders)}건`;
      return `<div class="adu-col${i === last ? ' is-today' : ''}" tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(tip)}">
          <span class="adu-col__plot">${i === last || (d.sales === max && max > 0) ? `<span class="adu-col__val" style="bottom:${h}%">${d.sales ? `${Math.round(d.sales / 1000).toLocaleString('ko-KR')}천` : '0'}</span>` : ''}<span class="adu-col__bar" style="height:${h}%"></span></span>
          <span class="adu-col__x">${esc(dayLabel(d.day))}</span>
        </div>`;
    }).join('');
    const sum = daily.reduce((a, d) => a + d.sales, 0);
    const cnt = daily.reduce((a, d) => a + d.orders, 0);
    el.innerHTML = `
      <figure class="adu-chart">
        <figcaption class="adu-chart__cap"><b>최근 ${daily.length}일 매출</b><span>결제 완료 · 배송 중 · 배송 완료 주문의 실제 결제 금액 · ${esc(won(sum))} · ${num(cnt)}건${cnt ? ` · 주문당 평균 ${esc(won(Math.round(sum / cnt)))}` : ''}${withTest ? ' · 테스트 결제 포함' : ''}</span></figcaption>
        <div class="adu-chart__plot" data-adu-plot>
          <span class="adu-chart__max">${esc(won(max))}</span>
          ${cols}
          <div class="adu-tip" data-adu-tip hidden></div>
        </div>
        ${max === 0 ? '<p class="adu__msg">이 기간에 결제된 주문이 없습니다.</p>' : ''}
      </figure>
      <details class="adu-table">
        <summary>표로 보기</summary>
        <table><thead><tr><th>날짜</th><th>주문</th><th>매출</th></tr></thead>
          <tbody>${daily.slice().reverse().map((d) => `<tr><td>${esc(dayFull(d.day))}</td><td>${num(d.orders)}</td><td>${esc(won(d.sales))}</td></tr>`).join('')}</tbody></table>
      </details>`;
  };

  /* ---------- 세금 = 부가세 신고 준비표 (사장님 지시 2026-12-31 · 시안 B · 같은 날 '간이과세자' 확인 → 1년 단위) ----------
     간이과세자: 1월 1일 ~ 12월 31일 → 다음 해 1월 25일까지 한 번 신고
     부가세 = 과세 매출(공급대가 · 부가세 포함) × 업종별 부가가치율(소매업 15%) × 10% − 공제 · 한 해 과세 공급대가가 4,800만원 미만이면 납부 면제(신고는 해야 함 · 그해 개업했으면 12개월로 환산 · 부가가치세법 제69조 · 시행령 제111조 ②)
     · 날짜 = 결제가 끝난 날(approved_at · 가상계좌는 입금된 날) · 한국 시간 · 테스트 결제와 적립금만으로 낸 주문(0원)은 뺌
     · 취소 · 환불은 취소한 날의 해에서 뺌(음수) → 이미 신고한 해의 숫자가 나중에 바뀌지 않음
     · 면세 · 과세 = 주문할 때 결제 서버가 저장한 값 (web38 taxSplit · 배송비 · 적립금은 상품 비율대로)
     · 받은 방법 = 카드 또는 현금영수증이 나간 결제 / 그 밖의 입금(현금영수증 없는 계좌이체 · 가상계좌)
     읽기 = shop_orders 를 바로 (관리자만 읽힘 · RLS) — 숫자는 파일에 남지 않음 · 엑셀에는 이름 · 연락처를 넣지 않음
     일반과세자로 바뀌면 반기 단위 · 공급가액/세액 표로 (2026-12-31 커밋 '주문 관리 › 세금'에 그 모양이 있음) */
  const TAX_FIRST = 2026;     // 홈페이지 문을 연 해
  const TAX_RATE = 0.15;      // 부가가치율 — 소매업
  const TAX_EXEMPT = 48e6;    // 납부 면제 기준 (한 해 과세 공급대가)
  const taxKst = (iso) => new Date(new Date(iso).getTime() + 9 * 3600e3);   // getUTC… 로 읽으면 한국 시간
  const taxP = (y) => {
    const due = new Date(Date.UTC(y + 1, 0, 25));
    if (due.getUTCDay() === 6) due.setUTCDate(27); else if (due.getUTCDay() === 0) due.setUTCDate(26);   // 주말이면 월요일
    return { k: y, y, due, label: `${y}년 (1~12월)`, from: new Date(Date.UTC(y, 0, 1) - 9 * 3600e3), to: new Date(Date.UTC(y + 1, 0, 1) - 9 * 3600e3) };
  };
  const today = () => { const d = taxKst(new Date()); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); };
  const taxNow = () => today().getUTCFullYear();
  let taxK = null;
  let taxRun = 0;
  let taxData = null;
  const minus = (n) => (n < 0 ? `−${num(-n)}` : num(n));
  const fetchTax = async (P) => {
    const a = P.from.toISOString();
    const b = P.to.toISOString();
    const rows = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await db().from('shop_orders')
        .select('id,order_name,amount,amount_tax_free,amount_taxable,method,status,approved_at,canceled_at,updated_at,kind:pay_info->>type,cash:pay_info->cashReceipt->>type')
        .eq('test', false).gt('amount', 0).not('approved_at', 'is', null).in('status', ['paid', 'shipped', 'delivered', 'canceled'])
        .or(`and(approved_at.gte."${a}",approved_at.lt."${b}"),and(status.eq.canceled,canceled_at.gte."${a}",canceled_at.lt."${b}")`)
        .order('approved_at', { ascending: true }).order('id', { ascending: true }).range(i, i + 999);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < 1000) return rows;
    }
  };
  const taxSum = (P, rows) => {
    const inP = (iso) => { const t = new Date(iso); return t >= P.from && t < P.to; };
    const lines = [];
    rows.forEach((o) => {
      const free = Number(o.amount_tax_free || 0);
      const taxable = o.amount_taxable == null ? o.amount - free : Number(o.amount_taxable);
      const card = o.kind === 'CARD' || /^카드/.test(o.method || '');
      const line = (at, s) => ({ o, at, sign: s, slip: card || Boolean(o.cash), doc: card ? '카드' : o.cash ? '현금영수증' : '없음', free: s * free, tax: s * taxable, all: s * (free + taxable) });
      if (inP(o.approved_at)) lines.push(line(o.approved_at, 1));
      const off = o.status === 'canceled' ? o.canceled_at || o.updated_at : null;
      if (off && inP(off)) lines.push(line(off, -1));
    });
    lines.sort((x, y) => new Date(x.at) - new Date(y.at));
    const add = (list) => list.reduce((t, l) => ({ n: t.n + (l.sign > 0 ? 1 : 0), free: t.free + l.free, tax: t.tax + l.tax, all: t.all + l.all }), { n: 0, free: 0, tax: 0, all: 0 });
    const now = taxKst(new Date());
    const first = P.y > TAX_FIRST ? 1 : lines.length ? taxKst(lines[0].at).getUTCMonth() + 1 : 12;   // 문을 연 해는 첫 주문이 있는 달부터
    const months = Array.from({ length: 12 }, (_, i) => i + 1)
      .filter((m) => m >= first && (P.y < now.getUTCFullYear() || m <= now.getUTCMonth() + 1))
      .map((m) => ({ m, ...add(lines.filter((l) => taxKst(l.at).getUTCMonth() + 1 === m)) }));
    const off = lines.filter((l) => l.sign < 0);
    const all = add(lines);
    return { P, lines, months, all, due: Math.max(0, Math.floor(all.tax * TAX_RATE * 0.1)), left: TAX_EXEMPT - all.tax, slip: add(lines.filter((l) => l.slip)), etc: add(lines.filter((l) => !l.slip)), offN: off.length, offSum: -add(off).all };
  };
  const renderTax = (msg) => {
    const el = body.querySelector('[data-ado-sec="tax"]');
    if (!el) return;
    const P = taxP(taxK);
    const past = today() > P.due;
    const top = `<div class="adt__top">
        <p class="adt__per"><button type="button" data-adt-go="-1" aria-label="앞 해"${taxK <= TAX_FIRST ? ' disabled' : ''}>‹</button><span>${P.label}</span><button type="button" data-adt-go="1" aria-label="다음 해"${taxK >= taxNow() ? ' disabled' : ''}>›</button></p>
        <p class="adt__due${past ? ' is-past' : ''}">신고 기한 ${P.due.getUTCMonth() + 1}월 ${P.due.getUTCDate()}일${past ? ' 지남' : ''}</p>
      </div>`;
    if (!taxData) { el.innerHTML = `${top}<p class="adu__msg">${esc(msg || '불러오는 중…')}</p>`; return; }
    const D = taxData;
    const more = el.querySelector('.adt__more');
    const opened = more ? more.open : WIDE;   // PC 는 오른쪽에 자리가 넉넉해 펼쳐 둠
    el.innerHTML = `${top}
      <div class="adt__l">
      <div class="adt__sum"><span>예상 부가세<small>과세 매출 × 15% × 10% · 공제 전</small></span><b>${esc(won(D.due))}</b></div>
      <div class="adt__sec"><h3>과세 매출<small>화분 등 제품</small></h3>
        <table><thead><tr><th>받은 방법</th><th>공급대가 (부가세 포함)</th></tr></thead>
          <tbody><tr><td>카드 · 현금영수증</td><td>${minus(D.slip.tax)}</td></tr><tr><td>그 밖의 입금</td><td>${minus(D.etc.tax)}</td></tr></tbody>
          <tfoot><tr><td>합계</td><td>${minus(D.all.tax)}</td></tr></tfoot></table></div>
      <div class="adt__sec"><h3>면세 매출<small>식물</small></h3>
        <table><thead><tr><th>받은 방법</th><th>수입 금액</th></tr></thead>
          <tbody><tr><td>카드 · 현금영수증</td><td>${minus(D.slip.free)}</td></tr><tr><td>그 밖의 입금</td><td>${minus(D.etc.free)}</td></tr></tbody>
          <tfoot><tr><td>합계</td><td>${minus(D.all.free)}</td></tr></tfoot></table></div>
      </div>
      <div class="adt__r">
      <details class="adt__more"${opened ? ' open' : ''}><summary>월별로 보기</summary>
        <table><thead><tr><th>월</th><th>매출</th><th>면세</th><th>과세</th></tr></thead>
          <tbody>${D.months.slice().reverse().map((r) => `<tr><td>${r.m}월</td><td>${minus(r.all)}</td><td>${minus(r.free)}</td><td>${minus(r.tax)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td>합계</td><td>${minus(D.all.all)}</td><td>${minus(D.all.free)}</td><td>${minus(D.all.tax)}</td></tr></tfoot></table></details>
      <p class="adt__off"><span>취소 · 환불로 뺀 주문 ${num(D.offN)}건</span><span>${num(D.offSum)}</span></p>
      <p class="adt__off"><span>납부 면제 기준 4,800만원까지</span><span>${D.left > 0 ? `${num(D.left)} 남음` : '넘음 · 납부 대상'}</span></p>
      <button class="btn-buy adt__xls" type="button" data-adt-xls${D.lines.length ? '' : ' disabled'}>세무사 전달용 엑셀 받기</button>
      <p class="adt__note">${D.lines.length ? '' : '이 해에 결제된 주문이 아직 없습니다. '}홈페이지 주문만 · 결제일 기준 · 납부 면제여도 신고는 해야 합니다${P.y === TAX_FIRST ? `<br>${P.y}년에 개업했다면 면제 기준은 12개월로 환산한 매출로 봅니다` : ''}</p>
      </div>`;
  };
  const loadTax = async () => {
    if (taxK == null) { const k = taxNow(); taxK = k > TAX_FIRST && today() <= taxP(k - 1).due ? k - 1 : k; }   // 1월 신고 기간에는 지난해부터
    const run = ++taxRun;
    const P = taxP(taxK);
    if (!taxData || taxData.P.k !== taxK) taxData = null;
    renderTax();
    try {
      const rows = await fetchTax(P);
      if (run !== taxRun) return;
      taxData = taxSum(P, rows);
      renderTax();
    } catch (err) {
      if (run !== taxRun) return;
      taxData = null;
      renderTax(`세금 자료를 불러오지 못했습니다. ${errText(err)}`);
    }
  };

  /* 엑셀 파일(.xlsx) 만들기 — 라이브러리 없이 (압축하지 않은 zip) · sheets: [{ name, widths, rows: [[값 …]], head: 굵은 줄 번호들 }] · 숫자는 #,##0 */
  const xlsx = (sheets) => {
    const enc = new TextEncoder();
    const x = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const NS = 'http://schemas.openxmlformats.org/';
    const col = (i) => String.fromCharCode(65 + i);
    const sheet = (s) => `<worksheet xmlns="${NS}spreadsheetml/2006/main"><cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, i) => {
      const b = s.head.includes(i);
      return `<row r="${i + 1}">${r.map((v, j) => (v === '' || v == null ? '' : typeof v === 'number' ? `<c r="${col(j)}${i + 1}" s="${b ? 3 : 1}"><v>${v}</v></c>` : `<c r="${col(j)}${i + 1}" s="${b ? 2 : 0}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`)).join('')}</row>`;
    }).join('')}</sheetData></worksheet>`;
    const files = [
      ['[Content_Types].xml', `<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<Relationships xmlns="${NS}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `<styleSheet xmlns="${NS}spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s)]),
    ].map(([n, t]) => [enc.encode(n), enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${t}`)]);
    const T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc = (u) => { let c = 0xffffffff; for (let i = 0; i < u.length; i += 1) c = T[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const le = (list) => { const u = new Uint8Array(list.reduce((t, [, n]) => t + n, 0)); const v = new DataView(u.buffer); let p = 0; list.forEach(([val, n]) => { if (n === 2) v.setUint16(p, val, true); else v.setUint32(p, val, true); p += n; }); return u; };
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const out = [];
    const dir = [];
    let pos = 0;
    files.forEach(([n, t]) => {
      const c = crc(t);
      const mid = [[20, 2], [0x0800, 2], [0, 2], [time, 2], [date, 2], [c, 4], [t.length, 4], [t.length, 4], [n.length, 2], [0, 2]];
      const h = le([[0x04034b50, 4], ...mid]);
      dir.push(le([[0x02014b50, 4], [20, 2], ...mid, [0, 2], [0, 2], [0, 2], [0, 4], [pos, 4]]), n);
      out.push(h, n, t);
      pos += h.length + n.length + t.length;
    });
    const size = dir.reduce((t, u) => t + u.length, 0);
    return new Blob([...out, ...dir, le([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [pos, 4], [0, 2]])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  };
  const taxExcel = () => {
    const D = taxData;
    if (!D || !D.lines.length) return;
    const { P } = D;
    const day = (iso) => taxKst(iso).toISOString().slice(0, 10);
    const blob = xlsx([
      { name: '요약', widths: [34, 22], head: [0, 4, 7, 9, 12, 14], rows: [
        [`플랜트매터 부가가치세 자료 — ${P.y}년 · 간이과세자`],
        ['사업자등록번호', '740-10-03079'],
        ['기간', `${P.y}-01-01 ~ ${P.y}-12-31`],
        ['자료 받은 날', day(new Date().toISOString())],
        ['과세 매출', '공급대가 (부가세 포함)'],
        ['카드 · 현금영수증', D.slip.tax],
        ['그 밖의 입금', D.etc.tax],
        ['합계', D.all.tax],
        [],
        ['면세 매출', '수입 금액'],
        ['카드 · 현금영수증', D.slip.free],
        ['그 밖의 입금', D.etc.free],
        ['합계', D.all.free],
        [],
        ['예상 부가세 (공제 전)', D.due],
        [`취소 · 환불로 뺀 주문 ${D.offN}건`, D.offSum],
        [],
        ['예상 부가세 = 과세 공급대가 × 부가가치율 15%(소매업) × 10% — 한 해 과세 공급대가가 4,800만원 미만이면 납부가 면제되고, 신고는 해야 합니다.'],
        ['그해에 새로 개업했으면 4,800만원은 개업한 달부터의 매출을 12개월로 환산해서 봅니다.'],
        ['홈페이지(plantmatter.kr) 주문만 들어 있습니다. 매장 · 행사 · 다른 쇼핑몰 매출은 따로 더해 주세요.'],
        ['결제가 끝난 날(가상계좌는 입금된 날) 기준이며, 취소 · 환불은 취소한 날에 음수로 넣었습니다.'],
        ['배송비와 적립금은 상품 금액 비율대로 면세 · 과세에 나누었습니다.'],
        ['그 밖의 입금 = 결제 때 현금영수증이 발급되지 않은 계좌이체 · 가상계좌입니다.'],
        ['발송한 뒤 이니시스에서 따로 환불한 금액은 들어 있지 않습니다.'],
      ] },
      { name: '월별', widths: [10, 10, 16, 16, 22], head: [0, D.months.length + 1], rows: [
        ['월', '결제 건수', '매출', '면세', '과세 (부가세 포함)'],
        ...D.months.map((r) => [`${r.m}월`, r.n, r.all, r.free, r.tax]),
        ['합계', D.all.n, D.all.all, D.all.free, D.all.tax],
      ] },
      { name: '주문별', widths: [12, 8, 24, 40, 20, 12, 14, 20, 14], head: [0], rows: [
        ['날짜', '구분', '주문번호', '상품', '결제 수단', '증빙', '면세', '과세 (부가세 포함)', '합계'],
        ...D.lines.map((l) => [day(l.at), l.sign > 0 ? '매출' : '취소', l.o.id, l.o.order_name || '', methodName(l.o.method), l.doc, l.free, l.tax, l.all]),
      ] },
    ]);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `플랜트매터_부가세_${P.y}년.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };

  /* ---------- 고르기 · 표 순서 ---------- */
  body.addEventListener('click', (e) => {
    const t = e.target.closest('[data-ado-tab]');
    if (t) {
      e.preventDefault();
      const k = t.dataset.adoTab;
      if (k === tab) return;
      history.replaceState(null, '', k === 'sales' ? location.pathname : `${location.pathname}?t=${k}`);
      slideTab(k);
      return;
    }
    const go = e.target.closest('[data-adt-go]');   // 세금: 앞 · 뒤 해
    if (go) { taxK = Math.max(TAX_FIRST, Math.min(taxNow(), taxK + Number(go.dataset.adtGo))); loadTax(); return; }
    if (e.target.closest('[data-adt-xls]')) { taxExcel(); return; }
    if (e.target.closest('[data-ado-all]')) { allRows = !allRows; renderProducts(); return; }
    const so = e.target.closest('[data-ado-sort]');
    if (so) { sortKey = so.dataset.adoSort; renderProducts(); }
  });
  body.addEventListener('change', (e) => {
    if (e.target.matches('[data-ado-days]')) { days = Number(e.target.value) || 30; loadStats(); return; }
    if (e.target.matches('[data-ado-test]')) {
      withTest = e.target.checked;
      try { localStorage.setItem('pm-ado-test', withTest ? '1' : '0'); } catch (x) { /* 없음 */ }
      loadStats();
    }
  });
  /* 매출 막대에 마우스를 올리거나 키보드로 고르면 그날 숫자 (이용자 관리와 같은 모양) */
  const tipAt = (col) => {
    const plot = col.closest('[data-adu-plot]');
    const tip = plot && plot.querySelector('[data-adu-tip]');
    if (!tip) return;
    tip.textContent = col.dataset.tip;
    tip.hidden = false;
    const pr = plot.getBoundingClientRect();
    const cr = col.getBoundingClientRect();
    const x = cr.left - pr.left + cr.width / 2;
    tip.style.left = `${Math.min(Math.max(x, tip.offsetWidth / 2), pr.width - tip.offsetWidth / 2)}px`;
  };
  const tipOff = (e) => { const plot = e.target.closest && e.target.closest('[data-adu-plot]'); if (plot && !plot.contains(e.relatedTarget)) plot.querySelector('[data-adu-tip]').hidden = true; };
  body.addEventListener('mouseover', (e) => { const col = e.target.closest('.adu-col'); if (col) tipAt(col); });
  body.addEventListener('focusin', (e) => { const col = e.target.closest('.adu-col'); if (col) tipAt(col); });
  body.addEventListener('mouseout', tipOff);
  body.addEventListener('focusout', tipOff);

  /* ---------- 시작: 로그인 · 관리자 확인 (페이지 관리와 같음) ---------- */
  const setState = (html) => { stateEl.innerHTML = html; stateEl.hidden = !html; };
  let run = 0;
  const start = async () => {
    const my = ++run;
    app.hidden = true;
    barEl.hidden = true;   // 탭은 관리자 확인 뒤에만
    if (!A || !A.available()) { setState('<p>로그인 서버에 연결하지 못했습니다. 잠시 후 새로고침해 주세요.</p>'); return; }
    const u = await A.ready;
    if (my !== run) return;
    if (!u) {
      setState(`<p>관리자 계정으로 로그인해 주세요.</p><a class="btn-buy" href="/account/?next=${encodeURIComponent('/admin/sales/' + location.search)}">로그인</a>`);
      return;
    }
    setState('<p>관리자 확인 중…</p>');
    const ok = await A.isAdmin();
    if (my !== run) return;
    if (!ok) {
      setState(`<p>관리자 계정이 아닙니다. (${esc(u.email || '')})</p><a class="btn-line" href="/account/">마이페이지</a>`);
      return;
    }
    setState('');
    app.hidden = false;
    barEl.hidden = false;
    setTab(new URLSearchParams(location.search).get('t'));
    await (window.PM_PRODUCTS_READY || Promise.resolve());
    if (my === run) loadStats();
  };
  A && A.onChange(() => start());
  start();
})();
