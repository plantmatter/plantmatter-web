/* PLANT MATTER — 마이페이지 › 관리자 › 주문 관리 (관리자 계정만 · 사장님 지시 2026-12-10)
   관리자 페이지(/admin/)에 있던 주문 목록을 여기로 옮기고, 이용자 관리처럼 한눈에 보는 숫자 · 통계를 더함
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요.
   ▸ 위: 기간(최근 7 · 30 · 90일) · 테스트 결제 포함 여부 → 한눈에 (오늘 주문 · 기간 매출 · 발송 대기 · 취소 요청 · 입금 대기)
   ▸ 주문: 상태별 칸(전체 · 입금 대기 · 결제 완료 · 취소 요청 · 배송 중 · 배송 완료 · 취소) + 찾기(주문번호 · 이름 · 휴대폰 · 이메일 · 상품)
     카드마다 결제 확인 · 발송 처리(송장) · 배송 완료 · 취소 요청 수락/거부 · 관리자 주문 취소 (예전 관리자 페이지 ORDERS 와 같음)
   ▸ 제품 통계: 많이 본 제품 · 구매율 높은 제품 · 많이 팔린 제품(매출) + 전체 표 (머리를 누르면 그 순서로)
     조회 = 상품 페이지 방문 기록(같은 사람이 30분 안에 다시 본 것은 한 번 · 관리자 기기 · 로봇 제외) · 구매율 = 주문 수 ÷ 그 상품을 본 사람 수
   ▸ 매출: 최근 14일 매출 막대 (마우스를 올리면 주문 수) + 표
   ▸ 세금: 부가세 신고 준비표 — 1년(간이과세자 신고 단위)마다 과세 · 면세 · 받은 방법별 금액 + 세무사 전달용 엑셀 (사장님 지시 2026-12-31 · 시안 B · 아래 '세금')
   DB: supabase/web33_sales_stats.sql (admin_sales_stats — 관리자인지 서버가 다시 확인) · 주문 처리는 결제 서버 shop-payment */
(() => {
  const box = document.querySelector('[data-adm-sales]');
  if (!box) return;
  const body = box.querySelector('[data-ado-body]');
  const PM = window.PM;
  const A = window.PM_AUTH;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const won = (n) => `₩ ${Number(n || 0).toLocaleString('ko-KR')}`;
  const num = (n) => Number(n || 0).toLocaleString('ko-KR');
  const when = (iso) => (iso ? new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
  const phoneFmt = (p) => (p && p.length === 11 ? `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}` : p || '');
  const db = () => (A && A.client ? A.client() : null);
  const errText = (err) => (err && (err.message || err.error_description)) || String(err || '');

  let isAdmin = null;
  let started = false;
  let tab = 'orders';
  let days = 30;
  let withTest = false;
  let stats = null;
  let orders = null;       // 불러온 주문 (최근 500건)
  let filter = 'todo';     // 상태 (처음엔 처리할 주문 · 없으면 전체)
  let firstLoad = true;
  const openIds = new Set();   // 펼쳐 둔 주문 (목록을 새로 그려도 그대로)
  let query = '';
  let sortKey = 'views';   // 제품 표 순서
  try { withTest = localStorage.getItem('pm-ado-test') === '1'; } catch (e) { /* 없음 */ }

  /* ---------- 틀 ---------- */
  const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
  const shell = () => {
    /* 시안 2 (사장님 지시 2026-12-18 · '할 일 중심 · 한 줄 목록'): 맨 위 처리할 일 한 줄 → 글자 탭 → 주문은 한 줄씩, 누르면 아래로 상세 · 버튼
       기간 · '테스트 결제 포함'은 제품 통계 · 매출 탭에서만 (주문 처리에는 필요 없음) · 한눈에 숫자 칸은 매출 탭 맨 위 */
    body.innerHTML = `
      <div class="ado-todo" data-ado-todo></div>
      <div class="ado-tabs" role="tablist">
        <button type="button" role="tab" data-ado-tab="orders">주문</button>
        <button type="button" role="tab" data-ado-tab="products">제품 통계</button>
        <button type="button" role="tab" data-ado-tab="sales">매출</button>
        <button type="button" role="tab" data-ado-tab="tax">세금</button>
      </div>
      <div class="ado-opts" data-ado-opts hidden>
        <span class="select ado-days"><select data-ado-days aria-label="기간"><option value="7">최근 7일</option><option value="30">최근 30일</option><option value="90">최근 90일</option></select><svg class="select__chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg></span>
        <label class="ado-test"><input type="checkbox" data-ado-test> 매출 · 통계에 테스트 결제 포함</label>
      </div>
      <section data-ado-sec="orders">
        <div class="ado-bar">
          <div class="ado-seg" data-ado-filter role="group" aria-label="주문 상태"></div>
          <form class="ado-search" data-ado-search role="search">
            <input name="q" type="search" maxlength="60" autocomplete="off" placeholder="주문번호 · 이름 · 상품" aria-label="주문 찾기 (주문번호 · 이름 · 휴대폰 · 이메일 · 상품)">
            <button type="submit" aria-label="찾기">${SEARCH_ICON}</button>
          </form>
        </div>
        <div data-adm-orders><p class="adu__msg">불러오는 중…</p></div>
      </section>
      <section data-ado-sec="products" hidden><div data-ado-products><p class="adu__msg">불러오는 중…</p></div></section>
      <section data-ado-sec="sales" hidden><dl class="adu-sum" data-ado-sum><div><dt>오늘 주문</dt><dd>…</dd></div></dl><div data-ado-sales><p class="adu__msg">불러오는 중…</p></div></section>
      <section class="adt" data-ado-sec="tax" hidden></section>`;
    ordersEl = body.querySelector('[data-adm-orders]');
    body.querySelector('[data-ado-days]').value = String(days);
    body.querySelector('[data-ado-test]').checked = withTest;
    setTab(tab);
  };
  const setTab = (t) => {
    tab = t;
    body.querySelectorAll('[data-ado-tab]').forEach((b) => {
      const on = b.dataset.adoTab === t;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    body.querySelectorAll('[data-ado-sec]').forEach((s) => { s.hidden = s.dataset.adoSec !== t; });
    const opts = body.querySelector('[data-ado-opts]');
    if (opts) opts.hidden = t === 'orders' || t === 'tax';   // 기간 · 테스트 결제 포함은 통계 탭에서만
    if (t === 'tax') loadTax();
  };

  /* 탭을 누르면 옆으로 넘기며 바뀜 (layout.js PM_SLIDE · 관리자 페이지 탭과 같은 효과) */
  const slideTab = (t) => {
    if (t === tab) return;
    const order = [...body.querySelectorAll('[data-ado-tab]')].map((b) => b.dataset.adoTab);
    const sec = (k) => body.querySelector(`[data-ado-sec="${k}"]`);
    const go = () => setTab(t);
    if (window.PM_SLIDE) window.PM_SLIDE([sec(tab)], () => [sec(t)], Math.sign(order.indexOf(t) - order.indexOf(tab)), go); else go();
  };

  /* ---------- 한눈에 ---------- */
  const renderSum = () => {
    const el = body.querySelector('[data-ado-sum]');
    if (!el) return;
    if (!stats) { el.innerHTML = '<div><dt>주문 통계</dt><dd>—</dd></div>'; return; }
    const s = stats.sum || {};
    el.innerHTML = `
      <div><dt>오늘 주문</dt><dd>${num(s.today_orders)}건<small>${esc(won(s.today_sales))}</small></dd></div>
      <div><dt>최근 ${num(stats.days)}일 매출</dt><dd>${esc(won(s.period_sales))}<small>${num(s.period_orders)}건 · 회원 ${num(s.period_members)}건${s.period_canceled ? ` · 취소 ${num(s.period_canceled)}건` : ''}</small><small>면세 ${esc(won(s.period_tax_free || 0))} · 과세 ${esc(won(s.period_taxable || 0))}</small></dd></div>
      <div class="${s.to_ship ? 'is-alert' : ''}"><dt>발송 대기</dt><dd>${num(s.to_ship)}건<small>${s.to_confirm ? `결제 확인 전 ${num(s.to_confirm)}건` : '결제 완료 · 발송 전'}</small></dd></div>
      <div class="${s.cancel_requests ? 'is-alert' : ''}"><dt>취소 요청</dt><dd>${num(s.cancel_requests)}건<small>입금 대기 ${num(s.waiting)}건</small></dd></div>`;
  };

  /* ---------- 주문: 상태 칸 · 찾기 ---------- */
  const isReq = (o) => o.status === 'paid' && !!o.cancel_requested_at;
  /* 글자 상태 (위 줄) — 처리할 주문 = 입금 대기 · 결제 완료(발송 전) · 취소 요청 · 송장 미입력 / 프리오더 · 방문 수령은 있을 때만 */
  const FILTERS = [
    ['todo', '처리할 주문', (o) => o.status === 'waiting' || o.status === 'paid' || noTrackNo(o)],
    ['shipped', '배송 중', (o) => o.status === 'shipped'],
    ['delivered', '완료', (o) => o.status === 'delivered'],
    ['canceled', '취소', (o) => o.status === 'canceled'],
    ['all', '전체', () => true],
    ['preorder', '프리오더', (o) => !!o.preorder && ['waiting', 'paid', 'shipped'].includes(o.status), true],   // 진행 중인 프리오더 (supabase/web35)
    ['pickup', '방문 수령', (o) => o.delivery === 'pickup' && ['waiting', 'paid'].includes(o.status), true],     // 아직 안 받아 간 방문 수령
  ];
  /* 맨 위 '처리할 일' — 누르면 그 주문만 (사장님 지시 2026-12-18 · 시안 2) */
  const TODO = [
    ['paid', '발송', (o) => o.status === 'paid' && !isReq(o), 'is-todo'],
    ['waiting', '입금 대기', (o) => o.status === 'waiting', 'is-todo'],
    ['cancelreq', '취소 요청', isReq, 'is-warn'],
    ['notrack', '송장 입력', (o) => noTrackNo(o), 'is-warn'],   // 배송 중으로 먼저 바꾸고 송장번호를 아직 안 넣은 주문 (사장님 지시 2026-12-17)
  ];
  /* 에스크로 (supabase/web48): 이니시스 배송 등록 실패 · 아직 등록 안 된 송장 · 구매 거절 → 확인할 주문 */
  const escUnreg = (o) => o.escrow && !o.test && ['shipped', 'delivered'].includes(o.status) && !noTrackNo(o) && (!(o.escrow_info || {}).dlv || !!(o.escrow_info || {}).dlv_err);
  const escDenied = (o) => window.PM_SHOP.escrowStep(o) === 'deny';
  TODO.push(['escrow', '에스크로 확인', (o) => o.status !== 'canceled' && (escUnreg(o) || escDenied(o)), 'is-warn', true]);
  const ALL_FILTERS = [...FILTERS, ...TODO];
  const visible = () => orders || [];   // 주문 목록에는 테스트 결제 주문도 늘 보임 ('테스트' 표시 · 사장님 지시 2026-12-17) — 위 '테스트 결제 포함'은 한눈에 · 제품 통계 · 매출 숫자에만
  function noTrackNo(o) { return o.status === 'shipped' && !o.tracking_no && o.courier !== 'direct' && o.delivery !== 'pickup'; }
  const matches = (o, q) => {
    if (!q) return true;
    const b = o.buyer || {};
    const s = o.ship || {};
    const hay = [o.id, o.order_name, b.name, b.email, b.phone, s.name, s.phone, ...(o.items || []).map((i) => i.name)].join(' ').toLowerCase();
    const digits = q.replace(/\D/g, '');
    return hay.includes(q.toLowerCase()) || (digits.length >= 4 && [b.phone, s.phone].some((p) => String(p || '').includes(digits)));
  };
  const shownOrders = () => {
    const f = (ALL_FILTERS.find((x) => x[0] === filter) || FILTERS[0])[2];
    return visible().filter((o) => f(o) && matches(o, query));
  };
  const renderFilter = () => {
    const el = body.querySelector('[data-ado-filter]');
    if (!el) return;
    const list = visible();
    el.innerHTML = FILTERS.map(([k, label, f, onlyIfAny]) => {
      const n = list.filter(f).length;
      if (onlyIfAny && !n && filter !== k) return '';
      return `<button type="button" class="${k === filter ? 'is-on' : ''}" data-ado-filter-k="${k}" aria-pressed="${k === filter}">${esc(label)} ${num(n)}</button>`;
    }).join('');
    const todo = body.querySelector('[data-ado-todo]');
    if (todo) {
      const items = TODO.map(([k, label, f, cls, onlyIfAny]) => {
        const n = list.filter(f).length;
        if (onlyIfAny && !n && filter !== k) return '';
        return `<button type="button" class="${n ? cls : 'is-zero'}${k === filter ? ' is-on' : ''}" data-ado-filter-k="${k}" aria-pressed="${k === filter}">${esc(label)} <b>${num(n)}</b></button>`;
      }).join('');
      todo.innerHTML = `<span class="ado-todo__h">처리할 일</span>${items}`;
    }
  };

  /* ---------- 주문 (shop_orders — 결제 서버 'shop-payment' 가 저장) ----------
     취소 (네이버 주문처럼 · supabase/web22): '결제 확인'(발주 확인)을 누르기 전에는 고객이 마이페이지에서 바로 취소할 수 있고,
     누른 뒤에는 고객이 '취소 요청'만 보냄 → 여기서 수락(결제 서버가 이니시스 결제 취소 · 재고 되돌림) 또는 거부(그대로 발송)
     취소 요청이 걸린 주문은 발송 처리하지 않음 (수락 · 거부 먼저) · 배송 중 · 배송 완료는 취소할 수 없음
     배송 중으로 변경 (supabase/web23): 택배사 · 송장번호 → 결제 서버(action=ship)가 배송 중으로 바꾸고 고객에게 발송 안내 메일
     송장번호는 비워 두고 나중에 [송장 입력]으로 넣어도 됨 — 그때 발송 안내 메일 (사장님 지시 2026-12-17 · 자동 배송 추적은 하지 않음)
     고객 메일 기록(mail_log): 주문 완료 · 입금 안내 · 입금 확인 · 발송 안내 · 취소 안내 — 실패하면 빨간 글씨로 이유 */
  let ordersEl = null;   // shell() 이 만든 뒤 채움
  const MAIL_KIND = { paid: '주문 완료', waiting: '입금 안내', deposit: '입금 확인', shipped: '발송 안내', canceled: '취소 안내' };
  const COURIER_KEY = 'pm-adm-courier';   // 마지막으로 고른 택배사 (다음 발송 때 미리 골라 둠)
  const mailLogHtml = (log) => {
    if (!log || typeof log !== 'object') return '';
    const sent = Object.keys(MAIL_KIND).filter((k) => log[k] && !log[`${k}_error`]).map((k) => MAIL_KIND[k]);
    const bad = Object.keys(MAIL_KIND).filter((k) => log[`${k}_error`]).map((k) => `<span class="adm-card__warn">${esc(MAIL_KIND[k])} 실패 — ${esc(log[`${k}_error`])}</span>`);
    if (!sent.length && !bad.length) return '';
    return `<div><dt>고객 메일</dt><dd class="adm-card__msg">${sent.length ? esc(sent.join(' · ')) : ''}${sent.length && bad.length ? '\n' : ''}${bad.join('\n')}</dd></div>`;
  };
  /* 배송: 택배사 · 송장번호 · 택배사 배송 조회 링크 (송장번호를 아직 안 넣었으면 빨간 '송장번호 미입력') */
  const trackingHtml = (o) => {
    if (!o.courier && !o.tracking_no) return '';
    const S = window.PM_SHOP;
    const url = S.trackUrl(o.courier, o.tracking_no);
    return `<div><dt>배송</dt><dd>${esc(S.courierName(o.courier, 'ko') || o.courier || '')}${o.tracking_no ? ` ${esc(o.tracking_no)}` : noTrackNo(o) ? ' <span class="adm-card__warn">송장번호 미입력</span>' : ''}${url ? ` · <a href="${esc(url)}" target="_blank" rel="noopener">배송 조회</a>` : ''}${o.shipped_at ? ` <span class="adm-card__sub">(${esc(when(o.shipped_at))} 발송)</span>` : ''}</dd></div>`;
  };
  /* 에스크로 한 줄: 배송 등록 → 고객 구매 확정(또는 자동 확정) → 정산 · 확정된 상태는 이니시스 통보(…/shop-payment/escrow-noti)로 들어옴 */
  const escrowHtml = (o) => {
    if (!o.escrow) return '';
    const i = o.escrow_info || {};
    const step = window.PM_SHOP.escrowStep(o);
    const warn = (x) => `<span class="adm-card__warn">${x}</span>`;
    const m = escAt(o);
    const at = m ? ` (${m[1]}.${m[2]}.${m[3]}${m[4] ? ` ${m[4]}:${m[5]}` : ''})` : '';
    const text = step === 'confirm' && !escFinal(i) ? `${window.PM_SHOP.escrowAuto(o) ? '자동 구매 확정' : '구매 확정'}${at} — 배송 완료 후 7일이 지나 홈페이지에서 확정\n정산은 이니시스가 확정한 뒤에 됩니다. 이니시스의 확정 통보는 아직 오지 않았습니다.`
      : step === 'confirm' ? `${{ confirm: '구매 확정', auto: '자동 구매 확정', forced: '강제 구매 확정' }[i.state]}${at}`
      : step === 'refund' ? (i.state === 'dncf' ? '구매 거절 확인' : '거래 취소')
      : step === 'deny' ? `${warn(`구매 거절${i.deny_msg ? ` — ${esc(i.deny_msg)}` : ''}`)}\n고객에게 연락해 상품을 돌려받은 뒤, 이니시스 가맹점관리자에서 거절 확인(환불)을 해 주세요.`
      : step === 'claimed' ? `고객이 구매 확정을 눌렀습니다 (${esc(when(i.claim_at))}) — 이니시스 통보를 기다리는 중`
      : step === 'ready' ? `이니시스 배송 등록 완료 — 고객의 구매 확정을 기다리는 중\n${o.status === 'delivered' ? `확정하지 않으면 ${escDue(o) ? `${escDue(o)}에` : '배송 완료 7일 뒤에'} 홈페이지에서 자동 확정됩니다.` : '[배송 완료]로 바꾸면 그날부터 7일이 지난 뒤 홈페이지에서 자동 확정됩니다.'}`
      : o.status === 'canceled' ? '취소된 주문' : o.delivery === 'pickup' ? '매장에서 드린 뒤 [수령 완료로 표시]를 누르면 이니시스에 배송 등록되고, 고객이 구매 확정할 수 있습니다' : '송장번호를 넣으면 이니시스에 배송 등록됩니다';
    const fail = escUnreg(o) ? `\n${warn(`이니시스 배송 등록 ${i.dlv_err ? `실패 — ${esc(i.dlv_err.msg || i.dlv_err.code || '')}` : '전'}`)}` : '';
    return `<div><dt>에스크로</dt><dd class="adm-card__msg">${text}${fail}</dd></div>`;
  };
  /* 배송 중으로 변경 버튼 글씨: 송장번호를 넣었거나 직접 배송이면 고객에게 알림 · 비우면 송장은 나중에 */
  const shipLabel = (courier, no) => (no || courier === 'direct' ? '배송 중으로 변경 · 고객에게 알림' : '배송 중으로 변경 (송장은 나중에)');
  /* 배송 중으로 변경 · 송장 입력 · 송장 수정 칸 (카드 안에서 열림) — 송장번호는 비워 두고 나중에 넣어도 됨 (사장님 지시 2026-12-17) */
  const shipFormHtml = (o, edit) => {
    const S = window.PM_SHOP;
    let last = '';
    try { last = localStorage.getItem(COURIER_KEY) || ''; } catch (e) { /* 없음 */ }
    const cur = o.courier || (S.COURIERS[last] ? last : 'cj');
    return `<form class="adm-ship" data-ship-form data-edit="${edit ? '1' : ''}" hidden novalidate>
      <label class="adm-row__field"><span>택배사</span><span class="select"><select name="courier">${Object.entries(S.COURIERS).map(([k, c]) => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(c.ko)}</option>`).join('')}</select><svg class="select__chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg></span></label>
      <label class="adm-row__field"><span>송장번호</span><input name="trackingNo" value="${esc(o.tracking_no || '')}" inputmode="numeric" autocomplete="off" maxlength="40" placeholder="숫자만 · 나중에 넣어도 됨"></label>
      ${edit ? `<label class="adm-ship__check"><input type="checkbox" name="notify" checked> ${o.tracking_no ? '바뀐 송장을 고객에게 메일로 다시 알림' : '고객에게 발송 안내 메일 보내기 (택배사 · 송장번호 · 배송 조회 링크)'}</label>`
        : '<p class="adm-ship__note">송장번호를 넣으면 배송 중으로 바뀌고 고객에게 택배사 · 송장번호 · 배송 조회 링크가 담긴 메일이 갑니다. 비워 두면 배송 중으로만 바뀌고, 나중에 [송장 입력]으로 넣을 때 메일이 갑니다.</p>'}
      <p class="adm-ship__err" data-ship-err hidden></p>
      <div class="adm-ship__btns"><button class="btn-line" type="submit" data-ship-submit>${edit ? '송장 저장' : shipLabel(cur, o.tracking_no)}</button><button class="btn-line" type="button" data-ship-close>닫기</button></div>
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
  const p2 = (n) => String(n).padStart(2, '0');
  const kst = (iso) => { const d = new Date(new Date(iso).getTime() + 9 * 3600e3); return { md: `${p2(d.getUTCMonth() + 1)}.${p2(d.getUTCDate())}`, hm: `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` }; };
  const METHOD = { card: '카드', bank: '계좌이체', trans: '계좌이체', vbank: '가상계좌', points: '적립금', test: '테스트 결제' };
  const methodName = (m) => METHOD[String(m || '').toLowerCase()] || m || '';
  /* 에스크로 구매 확정 = 시안 B '두 줄형' (사장님 지시 2026-12-31 '확정된거 관리자도 볼 수 있게'): 배송 완료 아래 작은 글씨로 확정 대기 · 구매 확정 01.12 · 자동 확정 01.11
     확정되는 때 = 이니시스 상태 통보(…/shop-payment/escrow-noti · state_at YYYYMMDDhhmmss) 또는 배송 완료 후 7일이 지나 우리 홈페이지가 자동 확정(site_auto · supabase/web48 · 사장님 지시 2026-12-31) */
  const escFinal = (i) => ['confirm', 'auto', 'forced', 'dncf', 'cancel'].includes(i.state);
  const escAt = (o) => {
    const i = o.escrow_info || {};
    const iso = i.claim === 'confirm' && i.claim_at ? i.claim_at : i.site_auto;
    const v = escFinal(i) || !i.site_auto ? i.state_at : new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().replace(/\D/g, '');
    return /^(\d{4})(\d\d)(\d\d)(?:(\d\d)(\d\d))?/.exec(String(v || ''));
  };
  /* 홈페이지가 자동 확정하는 날 = 배송 완료 날짜 + 8일째 0시 10분 (7일이 다 지난 다음 날 · 한국 시간) */
  const escDue = (o) => { if (!o.delivered_at) return ''; const d = new Date(new Date(o.delivered_at).getTime() + 9 * 3600e3 + 8 * 86400e3); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
  const escLine = (o) => {
    const step = window.PM_SHOP.escrowStep(o);
    const m = escAt(o);
    const day = m ? ` ${m[2]}.${m[3]}` : '';
    if (step === 'confirm') return [`${window.PM_SHOP.escrowAuto(o) ? '자동 확정' : '구매 확정'}${day}`, 'is-go'];
    if (step === 'refund') return [`${o.escrow_info.state === 'dncf' ? '거절 처리' : '거래 취소'}${day}`, 'is-done'];
    return o.status === 'delivered' && ['ready', 'claimed'].includes(step) ? ['확정 대기', 'is-todo'] : null;
  };
  const escLineHtml = (o) => { const x = escLine(o); return x && o.status !== 'canceled' ? `<small class="ado-row__esc ${x[1]}">${esc(x[0])}</small>` : ''; };
  /* 한 줄 목록의 상태 글자 — 할 일은 주황 · 급한 것은 빨강 · 진행 중 초록 · 끝난 것 회색 */
  const rowStatus = (o) => {
    const pick = o.delivery === 'pickup';
    if (o.status === 'canceled') return ['취소', 'is-done'];
    if (isReq(o)) return ['취소 요청', 'is-warn'];
    if (o.status === 'waiting') return ['입금 대기', 'is-todo'];
    if (o.status === 'paid') return [pick ? '수령 대기' : '발송 대기', 'is-todo'];
    if (noTrackNo(o)) return ['송장 미입력', 'is-warn'];
    if (escDenied(o)) return ['구매 거절', 'is-warn'];
    if (escUnreg(o)) return ['배송 등록 전', 'is-warn'];   // 에스크로: 이니시스에 배송 등록이 안 되면 정산되지 않음
    if (o.status === 'shipped') return ['배송 중', 'is-go'];
    if (o.status === 'delivered') return [pick ? '수령 완료' : '배송 완료', 'is-done'];
    return [ORDER_STATUS[o.status] || o.status, 'is-done'];
  };
  const CHEV = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
  const ORDER_STATUS = { paid: '결제 완료', waiting: '입금 대기', shipped: '배송 중', delivered: '배송 완료', canceled: '취소' };   // 배송 완료(delivered): supabase/web19
  const loadOrders = async () => {
    if (!orders) ordersEl.innerHTML = '<p class="adm__empty">불러오는 중…</p>';
    const { data, error } = await db().from('shop_orders').select('*').in('status', Object.keys(ORDER_STATUS)).order('created_at', { ascending: false }).limit(500);
    if (error) { ordersEl.innerHTML = `<p class="adm__err">불러오지 못했습니다. ${esc(errText(error))}</p>`; return; }
    orders = data || [];
    if (firstLoad) { firstLoad = false; if (filter === 'todo' && !orders.some(FILTERS[0][2])) filter = 'all'; }   // 처리할 주문이 없으면 전체
    renderFilter();
    renderOrders();
    if (started) loadStats();   // 한눈에 숫자도 새로
  };
  const renderOrders = () => {
    const data = shownOrders();
    ordersEl.innerHTML = data.length ? `<ul class="adm-cards">${data.map((o) => {
      const b = o.buyer || {};
      const s = o.ship || {};
      const va = o.pay_info && o.pay_info.virtualAccount;
      const open = o.status === 'paid' || o.status === 'waiting';
      const req = open && !!o.cancel_requested_at;
      const pick = o.delivery === 'pickup';   // 방문 수령 (supabase/web35)
      const vaPaid = o.status === 'paid' && !!va;   // 입금 끝난 가상계좌: 환불 계좌가 필요해 이니시스 가맹점관리자에서 직접 환불
      const isOpen = openIds.has(o.id) || data.length === 1;
      const [stLabel, stCls] = rowStatus(o);
      const t = kst(o.created_at);
      const flags = [o.preorder ? '프리오더' : '', pick ? '방문 수령' : '', o.escrow ? '에스크로' : ''].filter(Boolean);
      return `<li class="adm-card ado-row${isOpen ? ' is-open' : ''}" data-id="${esc(o.id)}"${pick ? ' data-pickup' : ''}>
        <button class="ado-row__sum" type="button" data-ado-toggle aria-expanded="${isOpen}" title="${esc(when(o.created_at))}">
          <span class="ado-row__date">${t.md}<small>${t.hm}</small></span>
          <span class="ado-row__main"><b>${esc(o.order_name)}${o.test ? '<span class="ado-row__test">테스트</span>' : ''}</b><small>${esc([b.name || '—', methodName(o.method), ...flags].filter(Boolean).join(' · '))}</small></span>
          <span class="ado-row__amt">${esc(won(o.amount))}</span>
          <span class="ado-row__st ${stCls}">${esc(stLabel)}${escLineHtml(o)}</span>
          <span class="ado-row__chev">${CHEV}</span>
        </button>
        <div class="ado-row__detail"${isOpen ? '' : ' hidden'}>
        <p class="adm-card__top"><span>${esc(when(o.created_at))}</span><span class="adm-card__tags">
          ${o.preorder ? `<span class="adm-status adm-status--pre">프리오더${o.ship_from ? ` ${esc(o.ship_from.slice(5).replace('-', '.'))} 발송` : ''}</span>` : ''}
          ${pick ? '<span class="adm-status adm-status--pickup">방문 수령</span>' : ''}
          ${req ? '<span class="adm-status adm-status--cancelreq">취소 요청</span>' : ''}
          ${o.status === 'paid' && o.confirmed_at && !req ? '<span class="adm-status adm-status--confirmed">결제 확인</span>' : ''}
          ${noTrackNo(o) ? '<span class="adm-card__warn">송장 미입력</span>' : ''}
          ${o.mail_log && Object.keys(o.mail_log).some((k) => /_error$/.test(k)) ? '<span class="adm-card__warn">고객 메일 실패</span>' : ''}
          ${o.test ? '<span class="adm-status adm-status--test">테스트</span>' : ''}
          ${o.email_error ? '<span class="adm-card__warn">메일 발송 실패</span>' : ''}</span></p>
        <dl class="adm-card__dl">
          <div><dt>주문번호</dt><dd>${esc(o.id)}</dd></div>
          <div><dt>상품</dt><dd class="adm-card__msg">${(o.items || []).map((i) => `${esc(i.name)} × ${esc(i.qty)}  ${esc(won(i.price * i.qty))}`).join('\n')}${o.shipping ? `\n배송비 ${esc(won(o.shipping))}` : ''}${o.points_used ? `\n적립금 사용 −${esc(won(o.points_used))}` : ''}</dd></div>
          <div><dt>결제 수단</dt><dd>${esc(methodName(o.method) || '—')}${o.receipt_url && /^https:\/\//.test(o.receipt_url) ? ` · <a href="${esc(o.receipt_url)}" target="_blank" rel="noopener">영수증</a>` : ''}</dd></div>
          ${va ? `<div><dt>입금 계좌</dt><dd>${esc(va.bank)} ${esc(va.accountNumber)}${va.dueDate ? ` (기한 ${esc(when(va.dueDate))})` : ''}</dd></div>` : ''}
          <div><dt>주문자</dt><dd>${esc(b.name || '')} · <a href="tel:${esc(b.phone || '')}">${esc(phoneFmt(b.phone))}</a><br><a href="mailto:${esc(b.email || '')}">${esc(b.email || '')}</a>${o.user_id ? ' · 회원' : ' · 비회원'}</dd></div>
          ${o.preorder ? `<div><dt>프리오더</dt><dd>발송 예정 ${esc(o.ship_from || '—')}부터 순차 발송</dd></div>` : ''}
          <div><dt>수령 방법</dt><dd>${pick ? '방문 수령 (배송비 없음) — 준비되면 고객에게 연락해 방문 일정을 정해 주세요' : '택배 배송'}</dd></div>
          <div><dt>${pick ? '수령인' : '받는 분'}</dt><dd>${esc(s.name || '')} · <a href="tel:${esc(s.phone || '')}">${esc(phoneFmt(s.phone))}</a></dd></div>
          ${pick ? '' : `<div><dt>주소</dt><dd>(${esc(s.zip || '')}) ${esc(s.addr || '')} ${esc(s.addr2 || '')}</dd></div>`}
          ${s.memo ? `<div><dt>${pick ? '요청 사항' : '배송 메모'}</dt><dd class="adm-card__msg">${esc(s.memo)}</dd></div>` : ''}
          ${o.confirmed_at && o.status !== 'canceled' ? `<div><dt>결제 확인</dt><dd>${esc(when(o.confirmed_at))}</dd></div>` : ''}
          ${trackingHtml(o)}
          ${escrowHtml(o)}
          ${req ? `<div><dt>취소 요청</dt><dd class="adm-card__msg"><b>${esc(when(o.cancel_requested_at))}</b>\n${esc(o.cancel_reason || '')}${vaPaid ? '\n가상계좌 입금 주문 — 자동 환불이 되지 않습니다. 고객에게 환불 계좌를 받아 이니시스 가맹점관리자에서 먼저 환불한 뒤 수락해 주세요.' : ''}</dd></div>` : ''}
          ${open && !req && o.cancel_rejected_at ? `<div><dt>취소 요청</dt><dd class="adm-card__msg">거부함 (${esc(when(o.cancel_rejected_at))})\n${esc(o.cancel_reason || '')}</dd></div>` : ''}
          ${o.status === 'canceled' && o.canceled_at ? `<div><dt>취소</dt><dd class="adm-card__msg">${esc(when(o.canceled_at))}${o.cancel_reason ? `\n${esc(o.cancel_reason)}` : ''}</dd></div>` : ''}
          ${mailLogHtml(o.mail_log)}
        </dl>
        <div class="adm-card__btns">
          ${escUnreg(o) ? '<button class="btn-line is-main" type="button" data-esc-dlv>이니시스 배송 등록</button>' : ''}
          ${req ? `<button class="btn-line" type="button" data-cancel-accept data-label="${vaPaid ? '취소 수락 (환불은 이니시스에서 직접)' : '취소 수락 (전액 환불)'}">${vaPaid ? '취소 수락 (환불은 이니시스에서 직접)' : '취소 수락 (전액 환불)'}</button><button class="btn-line" type="button" data-cancel-reject data-label="취소 거부 (그대로 발송)">취소 거부 (그대로 발송)</button>` : ''}
          ${o.status === 'paid' && !req && !o.confirmed_at ? '<button class="btn-line" type="button" data-confirm="1">결제 확인 (발주 확인)</button>' : ''}
          ${o.status === 'paid' && !req && !pick ? '<button class="btn-line is-main" type="button" data-ship-open>배송 중으로 변경</button>' : ''}
          ${o.status === 'paid' && !req && pick ? '<button class="btn-line is-main" type="button" data-ship="delivered">수령 완료로 표시</button>' : ''}
          ${o.status === 'paid' && !req && o.confirmed_at ? '<button class="btn-line" type="button" data-confirm="0">결제 확인 되돌리기</button>' : ''}
          ${o.status === 'shipped' ? `${noTrackNo(o) ? '<button class="btn-line is-main" type="button" data-ship-open>송장 입력</button>' : ''}<button class="btn-line${noTrackNo(o) ? '' : ' is-main'}" type="button" data-ship="delivered">배송 완료로 표시</button>${noTrackNo(o) ? '' : '<button class="btn-line" type="button" data-ship-open>송장 수정</button>'}<button class="btn-line" type="button" data-ship="paid">발송 전으로 되돌리기</button>` : ''}
          ${o.status === 'delivered' && !pick ? '<button class="btn-line" type="button" data-ship-open>송장 수정</button><button class="btn-line" type="button" data-ship="shipped">배송 중으로 되돌리기</button>' : ''}
          ${o.status === 'delivered' && pick ? '<button class="btn-line" type="button" data-ship="paid">수령 전으로 되돌리기</button>' : ''}
          ${(o.status === 'waiting' || o.status === 'paid') && !req ? '<button class="btn-line adm-cx__open" type="button" data-admcx-open>주문 취소</button>' : ''}
        </div>
        ${(o.status === 'waiting' || o.status === 'paid') && !req ? adminCancelHtml(o, vaPaid) : ''}
        ${!pick && ((o.status === 'paid' && !req) || o.status === 'shipped' || o.status === 'delivered') ? shipFormHtml(o, o.status !== 'paid') : ''}
        </div>
      </li>`;
    }).join('')}</ul>` : `<p class="adm__empty">${!orders.length ? '아직 주문이 없습니다.' : filter === 'todo' ? '처리할 주문이 없습니다.' : '조건에 맞는 주문이 없습니다.'}</p>`;
  };
  /* 한 번 더 눌러야 실행 (취소 수락 · 거부) */
  const armed = (btn, text) => {
    if (btn.dataset.armed) return true;
    btn.dataset.armed = '1';
    btn.textContent = text;
    setTimeout(() => { btn.dataset.armed = ''; btn.textContent = btn.dataset.label; }, 4000);
    return false;
  };
  body.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-adm-orders]')) return;
    const tg = e.target.closest('[data-ado-toggle]');
    if (tg) {   // 한 줄을 누르면 아래로 상세 · 버튼이 펼쳐짐 (다시 누르면 접힘)
      const row = tg.closest('.adm-card');
      const open = !row.classList.contains('is-open');
      row.classList.toggle('is-open', open);
      tg.setAttribute('aria-expanded', String(open));
      row.querySelector('.ado-row__detail').hidden = !open;
      if (open) openIds.add(row.dataset.id); else openIds.delete(row.dataset.id);
      return;
    }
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
      q = db().from('shop_orders').update({ cancel_requested_at: null, cancel_rejected_at: now, updated_at: now }).eq('id', id).eq('status', 'paid').not('cancel_requested_at', 'is', null);
    } else if (conf) {
      q = db().from('shop_orders').update({ confirmed_at: conf.dataset.confirm === '1' ? now : null, updated_at: now }).eq('id', id).eq('status', 'paid').is('cancel_requested_at', null);
    } else if (ship.dataset.ship === 'shipped') {   // 배송 완료 → 배송 중으로 되돌리기 (결제 완료 → 배송 중은 '발송 처리' 칸에서 결제 서버가)
      q = db().from('shop_orders').update({ status: 'shipped', updated_at: now }).eq('id', id).eq('status', 'delivered');
    } else {
      // 발송 전으로 되돌릴 때는 결제 확인도 된 것으로 둠 (한 번 발송한 주문이 고객에게 '바로 취소'로 다시 열리지 않게)
      q = db().from('shop_orders').update({ status: ship.dataset.ship, ...(ship.dataset.ship === 'paid' ? { confirmed_at: now } : {}), updated_at: now }).eq('id', id);
    }
    const { data, error } = await q.select('id');
    if (error) { btn.disabled = false; PM.toast(`바꾸지 못했습니다: ${errText(error)}`); return; }
    if (!data || !data.length) { PM.toast('그 사이 주문 상태가 바뀌었습니다 (고객 취소 · 취소 요청). 목록을 새로 불러옵니다.'); loadOrders(); return; }
    /* 방문 수령 에스크로: 매장에서 드린 것으로 표시하면 바로 이니시스에 배송 등록 → 고객에게 [구매 확정]이 보임 (사장님 지시 2026-12-31) */
    let esc48 = '';
    const escO = ship && ship.dataset.ship === 'delivered' && btn.closest('[data-pickup]') ? orders.find((x) => x.id === id && x.escrow) : null;
    if (escO) {
      let r = { ok: false, data: {} };
      try { r = await window.PM_SHOP.payCall({ action: 'escrow_dlv', orderId: id }, await A.accessToken()); } catch (x) { console.error(x); }
      esc48 = ` ${escSay(r.ok ? r.data.escrow : { ok: false })}`;
    }
    PM.toast(reject ? '취소 요청을 거부했습니다. 그대로 발송해 주세요.' : conf ? (conf.dataset.confirm === '1' ? '결제를 확인했습니다. 이제 고객은 취소 요청만 할 수 있습니다.' : '결제 확인을 되돌렸습니다.')
      : (btn.closest('[data-pickup]') ? { delivered: `수령 완료로 표시했습니다. (회원이면 적립금이 쌓입니다)${esc48}`, paid: '수령 전으로 되돌렸습니다.' } : { shipped: '배송 중으로 표시했습니다.', delivered: '배송 완료로 표시했습니다.', paid: '발송 전으로 되돌렸습니다.' })[ship.dataset.ship] || '바꿨습니다.');
    loadOrders();
  });

  /* 에스크로 배송 등록 결과 → 알림 글 */
  const escSay = (x) => (!x || x.skip ? '' : x.ok ? '이니시스 배송 등록도 마쳤습니다.' : `이니시스 배송 등록은 실패했습니다 (${x.message || x.code || '연결 실패'}). 주문을 열어 [이니시스 배송 등록]을 다시 눌러 주세요.`);
  body.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-esc-dlv]');
    if (!btn) return;
    btn.disabled = true;
    let r = { ok: false, data: {} };
    try { r = await window.PM_SHOP.payCall({ action: 'escrow_dlv', orderId: btn.closest('.adm-card').dataset.id }, await A.accessToken()); } catch (x) { console.error(x); }
    PM.toast(r.ok ? (r.data.escrow && r.data.escrow.ok ? '이니시스에 배송 등록했습니다.' : escSay(r.data.escrow) || '송장번호를 먼저 넣어 주세요.') : '배송 등록을 하지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
    loadOrders();
  });
  /* 발송 처리 · 송장 수정 저장 → 결제 서버 (action=ship · 관리자 확인 · 고객 메일) */
  body.addEventListener('change', (e) => {   // 사유를 고르면 '사유를 골라 주세요' 문구는 지움
    const f = e.target.closest('[data-admcx-form]');
    if (f && e.target.name === 'reason' && e.target.value) f.querySelector('[data-admcx-err]').hidden = true;
  });
  /* 관리자 주문 취소 제출 — 한 번 더 눌러야 실행 */
  body.addEventListener('submit', async (e) => {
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
  const shipLabelSync = (e) => {   // 배송 중으로 변경 칸: 송장번호를 넣으면 '· 고객에게 알림', 비우면 '(송장은 나중에)'
    const f = e.target.closest('[data-ship-form]');
    if (!f || f.dataset.edit) return;
    const b = f.querySelector('[data-ship-submit]');
    if (b) b.textContent = shipLabel(f.elements.courier.value, f.elements.trackingNo.value.trim());
  };
  body.addEventListener('input', shipLabelSync);
  body.addEventListener('change', shipLabelSync);
  body.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-ship-form]');
    if (!f) return;
    e.preventDefault();
    const li = f.closest('.adm-card');
    const errEl = f.querySelector('[data-ship-err]');
    const showErr = (t) => { errEl.textContent = t; errEl.hidden = !t; };
    const courier = f.elements.courier.value;
    const trackingNo = f.elements.trackingNo.value.replace(/\s+/g, '');
    if (trackingNo && !/^[A-Za-z0-9-]{4,40}$/.test(trackingNo)) { showErr('송장번호를 확인해 주세요 (숫자 · 영문 · -, 4~40자).'); f.elements.trackingNo.focus(); return; }   // 비워도 됨 (나중에 송장 입력)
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
    PM.toast(`${f.dataset.edit ? '송장을 저장했습니다.' : '배송 중으로 바꿨습니다.'} ${mail}${!trackingNo && courier !== 'direct' ? ' 송장번호는 [송장 입력]으로 넣어 주세요 — 그때 고객에게 발송 안내 메일이 갑니다.' : ''} ${escSay(r.data.escrow)}`.trim());
    loadOrders();
  });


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
  const pname = (id) => { const p = S() && S().find ? S().find(id) : null; return p && S().nameOf ? S().nameOf(p, 'ko') : id; };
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
        <tbody>${sorted.map((r) => `<tr><td><a href="/product/?id=${encodeURIComponent(r.id)}" target="_blank" rel="noopener">${esc(r.name)}</a></td><td>${num(r.views)}</td><td>${num(r.visitors)}</td><td>${num(r.orders)}</td><td>${num(r.qty)}</td><td>${esc(won(r.revenue))}</td><td>${esc(pct(r.rate))}</td></tr>`).join('')}</tbody>
      </table></div>`;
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
    const opened = Boolean(el.querySelector('.adt__more[open]'));
    el.innerHTML = `${top}
      <div class="adt__sum"><span>예상 부가세<small>과세 매출 × 15% × 10% · 공제 전</small></span><b>${esc(won(D.due))}</b></div>
      <div class="adt__sec"><h3>과세 매출<small>화분 등 제품</small></h3>
        <table><thead><tr><th>받은 방법</th><th>공급대가 (부가세 포함)</th></tr></thead>
          <tbody><tr><td>카드 · 현금영수증</td><td>${minus(D.slip.tax)}</td></tr><tr><td>그 밖의 입금</td><td>${minus(D.etc.tax)}</td></tr></tbody>
          <tfoot><tr><td>합계</td><td>${minus(D.all.tax)}</td></tr></tfoot></table></div>
      <div class="adt__sec"><h3>면세 매출<small>식물</small></h3>
        <table><thead><tr><th>받은 방법</th><th>수입 금액</th></tr></thead>
          <tbody><tr><td>카드 · 현금영수증</td><td>${minus(D.slip.free)}</td></tr><tr><td>그 밖의 입금</td><td>${minus(D.etc.free)}</td></tr></tbody>
          <tfoot><tr><td>합계</td><td>${minus(D.all.free)}</td></tr></tfoot></table></div>
      <details class="adt__more"${opened ? ' open' : ''}><summary>월별로 보기</summary>
        <table><thead><tr><th>월</th><th>매출</th><th>면세</th><th>과세</th></tr></thead>
          <tbody>${D.months.slice().reverse().map((r) => `<tr><td>${r.m}월</td><td>${minus(r.all)}</td><td>${minus(r.free)}</td><td>${minus(r.tax)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td>합계</td><td>${minus(D.all.all)}</td><td>${minus(D.all.free)}</td><td>${minus(D.all.tax)}</td></tr></tfoot></table></details>
      <p class="adt__off"><span>취소 · 환불로 뺀 주문 ${num(D.offN)}건</span><span>${num(D.offSum)}</span></p>
      <p class="adt__off"><span>납부 면제 기준 4,800만원까지</span><span>${D.left > 0 ? `${num(D.left)} 남음` : '넘음 · 납부 대상'}</span></p>
      <button class="btn-buy adt__xls" type="button" data-adt-xls${D.lines.length ? '' : ' disabled'}>세무사 전달용 엑셀 받기</button>
      <p class="adt__note">${D.lines.length ? '' : '이 해에 결제된 주문이 아직 없습니다. '}홈페이지 주문만 · 결제일 기준 · 납부 면제여도 신고는 해야 합니다${P.y === TAX_FIRST ? `<br>${P.y}년에 개업했다면 면제 기준은 12개월로 환산한 매출로 봅니다` : ''}</p>`;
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

  /* ---------- 고르기 · 찾기 · 표 순서 ---------- */
  body.addEventListener('click', (e) => {
    const t = e.target.closest('[data-ado-tab]');
    if (t) { slideTab(t.dataset.adoTab); return; }
    const go = e.target.closest('[data-adt-go]');   // 세금: 앞 · 뒤 해
    if (go) { taxK = Math.max(TAX_FIRST, Math.min(taxNow(), taxK + Number(go.dataset.adtGo))); loadTax(); return; }
    if (e.target.closest('[data-adt-xls]')) { taxExcel(); return; }
    const f = e.target.closest('[data-ado-filter-k]');
    if (f) {
      const k = f.dataset.adoFilterK;
      filter = filter === k && TODO.some((x) => x[0] === k) ? 'todo' : k;   // 처리할 일을 한 번 더 누르면 처리할 주문 전체로
      renderFilter(); renderOrders(); return;
    }
    const so = e.target.closest('[data-ado-sort]');
    if (so) { sortKey = so.dataset.adoSort; renderProducts(); }
  });
  body.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-ado-search]');
    if (!f) return;
    e.preventDefault();
    query = f.elements.q.value.trim();
    renderOrders();
  });
  body.addEventListener('input', (e) => {
    if (e.target.closest('[data-ado-search]') && !e.target.value) { query = ''; renderOrders(); }   // 지우면 전체로
  });
  body.addEventListener('change', (e) => {
    if (e.target.matches('[data-ado-days]')) { days = Number(e.target.value) || 30; loadStats(); return; }
    if (e.target.matches('[data-ado-test]')) {
      withTest = e.target.checked;
      try { localStorage.setItem('pm-ado-test', withTest ? '1' : '0'); } catch (x) { /* 없음 */ }
      renderFilter();
      renderOrders();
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

  /* ---------- 시작: 이 칸이 보이고 관리자일 때 한 번 ---------- */
  /* 이용자 관리 › 1:1 문의의 주문번호를 누르고 오면 그 주문을 찾아 둠 */
  const takeQuery = () => {
    let q = '';
    try { q = sessionStorage.getItem('pm-ado-q') || ''; sessionStorage.removeItem('pm-ado-q'); } catch (e) { /* 없음 */ }
    if (!q) return;
    query = q;
    filter = 'all';
    const input = body.querySelector('[data-ado-search] input');
    if (input) input.value = q;
    setTab('orders');
    if (orders) { renderFilter(); renderOrders(); }
  };
  const maybeStart = () => {
    if (box.hidden) return;
    if (started) { takeQuery(); return; }
    if (isAdmin === false) { body.innerHTML = '<p class="adu__msg">관리자 계정만 볼 수 있습니다.</p>'; return; }
    if (!isAdmin || started) return;
    started = true;
    shell();
    takeQuery();
    (window.PM_PRODUCTS_READY || Promise.resolve()).then(() => { loadOrders(); });
  };
  document.addEventListener('pm:admin', (e) => {
    isAdmin = Boolean(e.detail);
    if (!isAdmin) started = false;
    maybeStart();
  });
  new MutationObserver(maybeStart).observe(box, { attributes: true, attributeFilter: ['hidden'] });
  if (A && A.ready && A.isAdmin) A.ready.then((u) => (u ? A.isAdmin() : false)).then((ok) => { if (isAdmin === null) { isAdmin = Boolean(ok); maybeStart(); } }).catch(() => {});
})();
