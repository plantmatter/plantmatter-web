/* PLANT MATTER — 마이페이지 › 관리자 › 주문 관리 (관리자 계정만 · 사장님 지시 2026-12-10)
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요.
   ▸ 맨 위 처리할 일 한 줄 → 상태별 칸(처리할 주문 · 배송 중 · 완료 · 취소 · 전체) + 찾기(주문번호 · 이름 · 휴대폰 · 이메일 · 상품)
     주문마다 결제 확인 · 발송 처리(송장) · 배송 완료 · 취소 요청 수락/거부 · 관리자 주문 취소
   ▸ 매출 · 제품 통계 · 세금은 매출 관리 페이지(/admin/sales/ · admin-sales.js)로 옮김 (사장님 지시 2027-01-02 · 시안 A)
   주문 처리는 결제 서버 shop-payment */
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
  let orders = null;       // 불러온 주문 (최근 500건)
  let filter = 'todo';     // 상태 (처음엔 처리할 주문 · 없으면 전체)
  let firstLoad = true;
  const openIds = new Set();   // 펼쳐 둔 주문 (목록을 새로 그려도 그대로)
  let query = '';

  /* ---------- 틀 ---------- */
  const SEARCH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';
  const shell = () => {
    /* 시안 2 (사장님 지시 2026-12-18 · '할 일 중심 · 한 줄 목록'): 맨 위 처리할 일 한 줄 → 주문은 한 줄씩, 누르면 아래로 상세 · 버튼 */
    body.innerHTML = `
      <div class="ado-todo" data-ado-todo></div>
      <section>
        <div class="ado-bar">
          <div class="ado-seg" data-ado-filter role="group" aria-label="주문 상태"></div>
          <form class="ado-search" data-ado-search role="search">
            <input name="q" type="search" maxlength="60" autocomplete="off" placeholder="주문번호 · 이름 · 상품" aria-label="주문 찾기 (주문번호 · 이름 · 휴대폰 · 이메일 · 상품)">
            <button type="submit" aria-label="찾기">${SEARCH_ICON}</button>
          </form>
        </div>
        <div data-adm-orders><p class="adu__msg">불러오는 중…</p></div>
      </section>`;
    ordersEl = body.querySelector('[data-adm-orders]');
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
  const ALL_FILTERS = [...FILTERS, ...TODO];
  const visible = () => orders || [];   // 주문 목록에는 테스트 결제 주문도 늘 보임 ('테스트' 표시 · 사장님 지시 2026-12-17)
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
      const items = TODO.map(([k, label, f, cls]) => {
        const n = list.filter(f).length;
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
  /* 한 줄 목록의 상태 글자 — 할 일은 주황 · 급한 것은 빨강 · 진행 중 초록 · 끝난 것 회색 */
  const rowStatus = (o) => {
    const pick = o.delivery === 'pickup';
    if (o.status === 'canceled') return ['취소', 'is-done'];
    if (isReq(o)) return ['취소 요청', 'is-warn'];
    if (o.status === 'waiting') return ['입금 대기', 'is-todo'];
    if (o.status === 'paid') return [pick ? '수령 대기' : '발송 대기', 'is-todo'];
    if (noTrackNo(o)) return ['송장 미입력', 'is-warn'];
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
      const flags = [o.preorder ? '프리오더' : '', pick ? '방문 수령' : ''].filter(Boolean);
      return `<li class="adm-card ado-row${isOpen ? ' is-open' : ''}" data-id="${esc(o.id)}"${pick ? ' data-pickup' : ''}>
        <button class="ado-row__sum" type="button" data-ado-toggle aria-expanded="${isOpen}" title="${esc(when(o.created_at))}">
          <span class="ado-row__date">${t.md}<small>${t.hm}</small></span>
          <span class="ado-row__main"><b>${esc(o.order_name)}${o.test ? '<span class="ado-row__test">테스트</span>' : ''}</b><small>${esc([b.name || '—', methodName(o.method), ...flags].filter(Boolean).join(' · '))}</small></span>
          <span class="ado-row__amt">${esc(won(o.amount))}</span>
          <span class="ado-row__st ${stCls}">${esc(stLabel)}</span>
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
          <div><dt>상품</dt><dd class="adm-card__msg">${(o.items || []).map((i) => `${esc(i.name)} × ${esc(i.qty)}  ${esc(won(i.price * i.qty))}`).join('\n')}${o.shipping ? `\n배송비 ${esc(won(o.shipping))}` : ''}${o.coupon_off ? `\n쿠폰 −${esc(won(o.coupon_off))} (${esc(o.coupon_name || '')})` : ''}${o.points_used ? `\n적립금 사용 −${esc(won(o.points_used))}` : ''}</dd></div>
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
          ${req ? `<div><dt>취소 요청</dt><dd class="adm-card__msg"><b>${esc(when(o.cancel_requested_at))}</b>\n${esc(o.cancel_reason || '')}${vaPaid ? '\n가상계좌 입금 주문 — 자동 환불이 되지 않습니다. 고객에게 환불 계좌를 받아 이니시스 가맹점관리자에서 먼저 환불한 뒤 수락해 주세요.' : ''}</dd></div>` : ''}
          ${open && !req && o.cancel_rejected_at ? `<div><dt>취소 요청</dt><dd class="adm-card__msg">거부함 (${esc(when(o.cancel_rejected_at))})\n${esc(o.cancel_reason || '')}</dd></div>` : ''}
          ${o.status === 'canceled' && o.canceled_at ? `<div><dt>취소</dt><dd class="adm-card__msg">${esc(when(o.canceled_at))}${o.cancel_reason ? `\n${esc(o.cancel_reason)}` : ''}</dd></div>` : ''}
          ${mailLogHtml(o.mail_log)}
        </dl>
        <div class="adm-card__btns">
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
    PM.toast(reject ? '취소 요청을 거부했습니다. 그대로 발송해 주세요.' : conf ? (conf.dataset.confirm === '1' ? '결제를 확인했습니다. 이제 고객은 취소 요청만 할 수 있습니다.' : '결제 확인을 되돌렸습니다.')
      : (btn.closest('[data-pickup]') ? { delivered: '수령 완료로 표시했습니다. (회원이면 적립금이 쌓입니다)', paid: '수령 전으로 되돌렸습니다.' } : { shipped: '배송 중으로 표시했습니다.', delivered: '배송 완료로 표시했습니다.', paid: '발송 전으로 되돌렸습니다.' })[ship.dataset.ship] || '바꿨습니다.');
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
    PM.toast(`${f.dataset.edit ? '송장을 저장했습니다.' : '배송 중으로 바꿨습니다.'} ${mail}${!trackingNo && courier !== 'direct' ? ' 송장번호는 [송장 입력]으로 넣어 주세요 — 그때 고객에게 발송 안내 메일이 갑니다.' : ''}`.trim());
    loadOrders();
  });


  /* ---------- 고르기 · 찾기 ---------- */
  body.addEventListener('click', (e) => {
    const f = e.target.closest('[data-ado-filter-k]');
    if (f) {
      const k = f.dataset.adoFilterK;
      filter = filter === k && TODO.some((x) => x[0] === k) ? 'todo' : k;   // 처리할 일을 한 번 더 누르면 처리할 주문 전체로
      renderFilter(); renderOrders(); return;
    }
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
