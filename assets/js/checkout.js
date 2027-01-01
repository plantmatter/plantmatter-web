/* PLANT MATTER — 주문/결제
   /checkout/?id=식물id&qty=수량 → 그 식물 하나만 바로 구매
   /checkout/?from=cart           → 장바구니(assets/js/cart.js)에 담긴 식물 전부 (품절·가격 미정은 빠짐)
   주문자 정보 · 배송지(주소 찾기: assets/js/postcode.js) · 결제 수단(KG이니시스 결제창) · 주문 금액
   로그인한 회원은 저장된 이름·휴대폰·배송지가 자동으로 채워집니다 (assets/js/auth.js). 비회원 주문도 됩니다.
   회원은 보유 적립금을 1원부터 바로 사용 (사장님 지시 2026-12 · 결제 금액까지 · 남는 금액은 0원이거나 1,000원 이상)
     → 0원이 되면 결제창 없이 바로 주문 완료 · 서버(shop-payment)와 DB(supabase/web30)가 잔액을 다시 확인하고 뺌
   회원은 쿠폰 한 장을 적립금과 함께 (coupons.js · supabase/web53 · 사장님 지시 2027-01-01) — 할인 금액은 서버가 다시 계산
   수령 방법: 택배 배송 · 방문 수령(배송비 0원 · 주소 입력 없음 · 장소는 shop.js config.pickup) — 사장님 지시 2026-12-14
   프리오더: 발송 예정일 동의(필수) · 일반 상품과 섞이면 주문을 막음 (supabase/web35 · 서버도 확인)
   결제 설정(키, 배송비)은 assets/js/shop.js 에 있습니다. */
/* 제품 목록(products.js → Supabase)을 다 읽은 뒤 시작 */
(window.PM_PRODUCTS_READY || Promise.resolve()).then(() => {
  const PM = window.PM;
  const S = window.PM_SHOP;
  if (!PM || !S || !window.PM_FORM) return;
  const { t } = PM;
  const { esc, won } = S;

  const form = document.querySelector('[data-form]');
  const none = document.querySelector('[data-none]');
  const testBadge = document.querySelector('[data-test]');
  const itemsEl = document.querySelector('[data-items]');
  const sumEl = document.querySelector('[data-sum]');
  const payBtn = document.querySelector('[data-pay]');
  const payErr = document.querySelector('[data-pay-err]');
  const memberNote = document.querySelector('[data-member-note]');
  const recvEl = document.querySelector('[data-recv]');
  const F = form.elements;
  const sameBox = F.same;

  const q = new URLSearchParams(location.search);
  const fromCart = q.get('from') === 'cart';
  /* 상품 페이지 '구매하기'를 장바구니에 담긴 것이 있을 때 누르면 ?from=cart&add=상품&qty=수량
     → 장바구니의 식물 + 이 상품을 함께 결제 (이 상품은 장바구니에 넣지 않고 주문에만 더함) */
  const addOne = fromCart && q.get('add') ? S.find(q.get('add')) : null;
  const addQty = Math.max(1, parseInt(q.get('qty'), 10) || 1);   // 상품 페이지에서 고른 수량
  const C = window.PM_CART;
  testBadge.hidden = !S.isTest();
  /* 결제를 막아 둔 때 (shop.js config.payOpen false · 사장님 지시 2026-12-23 · 이니시스 상점 서비스 개시 전)
     → 제목 아래 '지금은 결제할 수 없습니다' 안내 + 결제 버튼 막음 · 결제 테스트 상품(pm-test-…)만 든 주문은 그대로 결제
     config.payNotice 면 버튼은 열어 둔 채 '결제 서비스 준비 중입니다' 안내만 (.co__closed--soft · 사장님 지시 2026-12-23 '안내만 올려두고 버튼은 열어놔') */
  let closedEl = null;
  const closed = () => Boolean(S.payClosed && S.payClosed(lines.map((l) => l.p)));
  const syncClosed = () => {
    const block = lines.length > 0 && closed();
    const soft = !block && lines.length > 0 && Boolean(S.payNotice && S.payNotice(lines.map((l) => l.p)));   // 버튼은 열어 둔 채 안내만 (config.payNotice)
    const on = block || soft;
    if (on && !closedEl) {
      closedEl = document.createElement('div');
      closedEl.className = 'co__closed';
      closedEl.setAttribute('role', 'status');
      document.querySelector('.co__head').after(closedEl);
    }
    if (closedEl) {
      closedEl.hidden = !on;
      closedEl.classList.toggle('co__closed--soft', soft);
      closedEl.innerHTML = on ? `<strong>${esc(t(soft ? 'payNoticeTitle' : 'payClosedTitle'))}</strong><p>${esc(t(soft ? 'payNoticeText' : 'payClosedText'))} <a href="/contact/">${esc(t('payClosedLink'))}</a></p>` : '';
    }
  };

  /* 주문할 식물들: [{ p, qty }] */
  const single = fromCart ? null : S.find(q.get('id'));
  const getLines = () => {
    if (fromCart) {
      const base = C ? C.orderable().map((x) => ({ p: x.p, qty: x.qty })) : [];
      if (!addOne || addOne.status === 'soldout' || addOne.price == null) return base;
      const inCart = base.find((l) => l.p.id === addOne.id);
      const now = { p: addOne, qty: Math.min(S.maxQty(addOne), addQty + (inCart ? inCart.qty : 0)) };   // 장바구니에도 있으면 수량을 더함 (살 수 있는 만큼까지)
      return [now, ...base.filter((l) => l.p.id !== addOne.id)];   // 지금 산 상품을 맨 앞에
    }
    const p = single;
    if (!p || p.status === 'soldout' || p.price == null) return [];
    return [{ p, qty: Math.min(S.maxQty(p), Math.max(1, parseInt(q.get('qty'), 10) || 1)) }];
  };
  let lines = [];
  let subtotal = 0;
  let shipping = 0;
  let total = 0;     // 상품 + 배송비
  let amount = 0;    // 실제 결제 금액 = total − 쿠폰 할인 − 사용 적립금
  const CPN = window.PM_COUPON;   // 쿠폰 (coupons.js · 회원만)
  let coupons = [];  // 내 쿠폰 중 지금 쓸 수 있는 기한의 것
  let cpn = null;    // 고른 쿠폰 (한 장)
  let cpnOff = 0;    // 그 쿠폰의 할인 금액 (서버가 다시 계산 — supabase/web53 private.coupon_off 와 같은 규칙)
  let usePts = 0;    // 사용할 적립금 (회원만)
  let balance = 0;   // 보유 적립금
  let ptsCapped = 0; // '전액 사용'을 눌렀는데 결제창 최소 금액 때문에 줄여 쓴 경우 그 금액
  const MIN_PAY = 1000;   // 결제창 최소 금액 (shop-payment MIN_PAY 와 같게)
  let orderName = '';
  let pickup = false;   // 방문 수령 (배송비 0원)
  let pre = false;      // 프리오더 주문
  let preDate = '';     // 발송 예정일 (가장 늦은 날)
  let mix = false;      // 프리오더 + 일반 상품 → 주문 불가
  const compute = () => {
    lines = getLines();
    pre = lines.some((l) => S.isPre(l.p));
    preDate = S.preShipOf(lines);
    mix = S.preMix(lines);
    subtotal = lines.reduce((sum, l) => sum + l.p.price * l.qty, 0);
    shipping = S.shippingFor(subtotal, pickup);
    total = subtotal + shipping;
    cpnOff = cpn ? CPN.offOf(cpn, lines, shipping).off : 0;
    if (!cpnOff) cpn = null;   // 수량 · 수령 방법이 바뀌어 쓸 수 없게 된 쿠폰은 뺌
    usePts = Math.max(0, Math.min(usePts, balance, total - cpnOff));
    amount = total - cpnOff - usePts;
    /* 결제창·영수증에 보이는 주문명 (서버가 다시 정함 · 이니시스 결제창은 80byte 까지) */
    const first = lines[0] ? S.nameOf(lines[0].p, 'ko') : '';
    orderName = (lines.length > 1 ? `${first} 외 ${lines.length - 1}건`
      : `${first}${lines[0] && lines[0].qty > 1 ? ` × ${lines[0].qty}` : ''}`).slice(0, 100);
  };

  /* 살 수 없는 경우: 없는 식물 · 품절 · 가격 미정 · 장바구니가 빔 */
  const showNone = () => {
    form.hidden = true;
    none.hidden = false;
    const p = single;
    let msg; let href; let label;
    if (fromCart) { msg = t('cartNone'); href = '/plant/'; label = t('backToList'); }
    else {
      msg = !p ? t('notFound') : p.status === 'soldout' ? t('soldOutMsg') : t('priceAsk');
      href = p ? `/product/?id=${encodeURIComponent(p.id)}` : '/plant/';
      label = t(p ? 'backToProduct' : 'backToList');
    }
    none.innerHTML = `<p>${esc(msg)}</p><a class="btn-line" href="${href}">${esc(label)}</a>`;
  };

  compute();
  if (!lines.length) {
    showNone();
    PM.onLang(() => { if (!form.hidden) return; showNone(); });
    /* 장바구니 주문인데 다른 탭에서 다시 담은 경우 */
    if (fromCart && C) C.onChange(() => { if (C.orderable().length) location.reload(); });
    return;
  }

  /* ---------- 주문 상품 · 금액 ---------- */
  /* 적립 예정 (회원만 · 배송 완료 후 상품 금액의 1% — supabase/web26 · account.js 와 같은 값) */
  const POINT_RATE = 0.01;
  let member = false;
  const paySec = form.querySelector('[aria-labelledby="h-pay"]');   // 결제 수단 칸 (적립금 칸이 이 위에 들어감)
  let ptsSec = null;   // 적립금 칸 (회원만 · setupPts)
  const renderSummary = () => {
    const lang = PM.getLang();
    document.title = `${t('checkout')} — PLANT MATTER`;
    /* 영어 · 일본어: 환산 금액(올림) — 합계 = 줄마다 올림한 상품 + 배송비 − 적립금(내림) · 실제 결제는 아래 원화 금액 (shop.js fx) */
    const F = S.fx(lang);
    const down = (n) => Math.floor(n * Number(window.PM_FX[F.cur]) / (F.cur === 'JPY' ? 100 : 1)) * (F.cur === 'JPY' ? 100 : 1);   // 빼는 금액(적립금 · 쿠폰)은 내림
    const offLocal = !F || !cpnOff ? 0 : cpn.kind === 'ship' ? F.unit(shipping) : down(cpnOff);   // 무료 배송 쿠폰은 보이는 배송비만큼
    const localTotal = F && amount > 0 ? Math.max(0, lines.reduce((s2, { p, qty }) => s2 + F.unit(p.price) * qty, 0) + F.unit(shipping) - offLocal - (usePts ? down(usePts) : 0)) : 0;
    itemsEl.innerHTML = lines.map(({ p, qty }) => `<li class="co-item">
      <a class="co-item__img${p.plain ? ' is-plain' : ''}" href="/product/?id=${encodeURIComponent(p.id)}"><img src="${esc(p.image)}" alt="" width="750" height="1000"></a>
      <span class="co-item__text">
        <span class="co-item__name">${S.nameHtml(S.nameOf(p, lang))}</span>
        <span class="co-item__sci">${S.sciHtml(p)}</span>
        <span class="co-item__meta">${esc(t('qty'))} ${qty} · ${esc(S.money(p.price, lang, qty))}</span>
        ${S.isPre(p) ? `<span class="co-item__pre">${esc(t('preCard', { date: S.dateText(p.pre.ship, lang, true) }))}</span>` : ''}
      </span>
    </li>`).join('');
    sumEl.innerHTML = `
      <div><dt>${esc(t('subtotal'))}</dt><dd>${esc(S.moneySum(lines.map(({ p, qty }) => [p.price, qty]), lang))}</dd></div>
      ${S.shipRowHtml(shipping, t, pickup)}
      ${cpnOff ? `<div class="co-sum__use"><dt>${esc(t('coCpnUsed'))}</dt><dd>− ${esc(F ? F.fmt(offLocal) : won(cpnOff))}</dd></div>` : ''}
      ${usePts ? `<div class="co-sum__use"><dt>${esc(t('coPtsUsed'))}</dt><dd>− ${esc(F ? F.fmt(down(usePts)) : won(usePts))}</dd></div>` : ''}
      <div class="co-sum__total"><dt>${esc(t('payTotal'))}</dt><dd>${esc(F ? F.fmt(localTotal) : won(amount))}</dd></div>${F ? `<div class="co-sum__krw"><dt>${esc(t('fxCharge'))}</dt><dd>${esc(won(amount))}</dd></div><p class="co-sum__fx">${esc(t('fxNote'))}</p>` : ''}
      ${member ? `<div class="co-sum__pts"><dt>${esc(t('coPoints'))}${S.isTest && S.isTest() ? `<small>${esc(t('coPointsTest'))}</small>` : ''}</dt><dd>${esc(won(Math.floor(Math.max(0, subtotal - (cpn && cpn.kind !== 'ship' ? cpnOff : 0) - usePts) * POINT_RATE)))}</dd></div>` : ''}`;
    syncEsc();
    payBtn.textContent = closed() ? t('payClosedBtn') : amount === 0 && usePts ? t('payPointsBtn') : amount === 0 && cpn ? t('payFreeBtn') : t('payBtn', { amount: won(amount) });
    syncClosed();
    if (paySec) paySec.hidden = amount === 0 && (usePts > 0 || cpnOff > 0);   // 적립금 · 쿠폰으로 전액 → 결제 수단 고를 필요 없음
    syncPts();
    syncCpn();
    syncPre();
  };
  /* ---------- 에스크로 고르기 (사장님 지시 2026-12-31 시안 B 체크형) ----------
     계좌이체 · 무통장입금일 때만 결제 수단 아래에 · 지금은 보이기만 하고 잠겨 있음 (시안 B '오픈 안내형') · 에스크로 결제 기능은 claude/escrow 가지에 있음 → 2027-01-08 에 합침 */
  /* 계좌이체 · 무통장입금 잠시 빼기 (사장님 지시 2027-01-02 '카드만 받기' — 에스크로가 열릴 때까지) · shop.js config.cashOpen · 결제 서버 CASH_OPEN 과 같게 */
  if (paySec && S.config.cashOpen !== true) {
    paySec.querySelectorAll('input[value="BANK"], input[value="VBANK"]').forEach((i) => i.closest('.co-pay__opt').remove());
    const note = paySec.querySelector('.co-pay__note');
    if (note) { note.dataset.i18n = 'payNoteCard'; note.textContent = t('payNoteCard'); }
  }
  let escBox = null;
  const payMethod = () => (form.querySelector('input[name="payMethod"]:checked') || {}).value || 'CARD';
  function syncEsc() {
    const pays = paySec && paySec.querySelector('.co-pay');
    if (!pays || !S.config.escrow) return;
    if (!escBox) {
      escBox = document.createElement('div');
      escBox.className = 'co-esc';
      escBox.innerHTML = '<label class="check"><input type="checkbox" name="escrow" aria-describedby="co-esc-note"><span class="check__box" aria-hidden="true"></span><span data-esc-opt></span></label><p id="co-esc-note" data-esc-note></p>';
      pays.after(escBox);
      paySec.addEventListener('change', (e) => { if (e.target.name === 'payMethod') syncEsc(); });
    }
    escBox.querySelector('[data-esc-opt]').textContent = t('escOpt');
    const locked = S.escrowLocked(lines.map(({ p }) => p));   // 정식 오픈 전 잠금 (시안 B · config.escrowOpen)
    const box = escBox.querySelector('input');
    box.disabled = locked;
    if (locked) box.checked = false;
    escBox.classList.toggle('is-locked', locked);
    escBox.querySelector('[data-esc-note]').textContent = t(locked ? 'escSoonNote' : 'escOptNote');
    escBox.hidden = !['BANK', 'VBANK'].includes(payMethod());
  }
  /* ---------- 프리오더: 발송 예정일 동의 (필수) · 일반 상품과 섞이면 막음 ---------- */
  let preBox = null;   // 동의 칸 (결제 동의 위)
  let mixEl = null;    // 섞였을 때 안내
  function syncPre() {
    const agree = form.querySelector('.co__agree:not(.co__agree--pre)');
    if (!agree) return;
    if (pre && !mix) {
      if (!preBox) {
        preBox = document.createElement('label');
        preBox.className = 'check co__agree co__agree--pre';
        preBox.innerHTML = '<input type="checkbox" name="preAgree"><span class="check__box" aria-hidden="true"></span><span data-pre-text></span>';
        preBox.querySelector('input').addEventListener('change', (e) => { if (e.target.checked) showPayErr(''); });
        agree.before(preBox);
      }
      preBox.querySelector('[data-pre-text]').textContent = t('coPreAgree', { date: S.dateText(preDate, PM.getLang()) });
    }
    if (preBox) preBox.hidden = !(pre && !mix);
    if (mix && !mixEl) {
      mixEl = document.createElement('p');
      mixEl.className = 'co__err co__mix';
      mixEl.setAttribute('role', 'alert');
      agree.before(mixEl);
    }
    if (mixEl) { mixEl.hidden = !mix; mixEl.innerHTML = mix ? `${esc(t('preMixNote'))} <a href="#" data-cart-open-link>${esc(t('cart'))}</a>` : ''; }
    payBtn.disabled = !lines.length || mix || closed();
  }
  form.addEventListener('click', (e) => {
    if (!e.target.closest('[data-cart-open-link]')) return;
    e.preventDefault();
    if (C && C.open) C.open(); else location.href = '/';
  });

  /* ---------- 쿠폰 (회원만 · 적립금 칸 위 · 시안 B '쿠폰 카드형' · 사장님 지시 2027-01-01) ----------
     쓸 수 있는 쿠폰이 있을 때만 칸이 보임 · 누르면 고르고 다시 누르면 빠짐 · 조건이 안 맞는 쿠폰은 흐리게 + 까닭 */
  let cpnSec = null;
  const offFor = (c) => CPN.offOf(c, lines, shipping);
  const cpnLine = (c) => {
    const o = offFor(c);
    if (o.why === 'min') return t(`coCpnMore_${c.target}`, { amount: CPN.money(o.more) });
    if (o.why) return t(o.why === 'ship' ? 'coCpnNoShip' : `coCpnOnly_${c.target}`);
    if (c.kind !== 'amount' || o.off !== c.value) return t('coCpnThis', { amount: CPN.money(o.off) });
    return c.min_order ? t('coCpnMin', { amount: CPN.money(c.min_order) }) : t(`cpnT_${c.target}`);
  };
  /* 카드는 그대로 두고 고름 · 조건 줄만 고침 (옆으로 밀어 둔 자리 · 초점이 그대로) */
  function syncCpn() {
    if (!cpnSec) return;
    cpnSec.hidden = !coupons.length;
    cpnSec.querySelectorAll('[data-cpn]').forEach((b) => {
      const c = coupons.find((x) => String(x.id) === b.dataset.cpn);
      b.setAttribute('aria-pressed', String(Boolean(cpn && cpn.id === c.id)));
      b.disabled = !offFor(c).off;
      b.querySelector('.cpn-sm').textContent = cpnLine(c);
    });
    const note = cpnSec.querySelector('[data-cpn-note]');
    const warn = Boolean(cpn) && !usePts && ptsBad();
    note.textContent = warn ? t('coCpnPay') : cpn && !usePts && amount === 0 ? t('coCpnFull') : t('coCpnNote');
    note.classList.toggle('is-warn', warn);
  }
  const renderCpn = () => {
    if (!cpnSec) return;
    coupons.sort((a, b) => offFor(b).off - offFor(a).off);   // 많이 할인되는 것부터 (같으면 기한이 가까운 순 그대로)
    cpnSec.innerHTML = `
      <h2 class="co__h" id="h-cpn">${esc(t('cpnTitle'))}</h2>
      <ul class="cpn-pick">${coupons.map((c) => `<li><button type="button" data-cpn="${esc(c.id)}" aria-pressed="false"><i class="cpn-ck" aria-hidden="true"></i><span class="cpn-v">${CPN.valueHtml(c)}</span><span class="cpn-nm">${esc(CPN.nameOf(c))}</span><span class="cpn-sm"></span><span class="cpn-ft">${esc(CPN.untilText(c))}</span></button></li>`).join('')}</ul>
      <p class="cpn-note" data-cpn-note aria-live="polite"></p>`;
    syncCpn();
  };
  const setupCpn = async () => {
    if (!CPN) return;
    coupons = ((await CPN.mine()) || []).filter((c) => c.state === 'ready');
    cpn = (cpn && coupons.find((c) => c.id === cpn.id)) || null;
    if (!cpnSec) {
      cpnSec = document.createElement('section');
      cpnSec.className = 'co__sec co-cpn';
      cpnSec.setAttribute('aria-labelledby', 'h-cpn');
      (ptsSec || paySec).before(cpnSec);
      cpnSec.addEventListener('click', (e) => {
        const b = e.target.closest('[data-cpn]');
        if (!b) return;
        const c = coupons.find((x) => String(x.id) === b.dataset.cpn);
        cpn = cpn && cpn.id === c.id ? null : c;
        ptsCapped = 0;
        showPayErr('');
        compute();
        syncPtsInput();
        renderSummary();
      });
      PM.onLang(renderCpn);
    }
    compute();
    renderCpn();
    renderSummary();
  };

  /* ---------- 적립금 사용 (회원만 · 결제 수단 위) ---------- */
  const ptsBad = () => amount > 0 && amount < MIN_PAY;   // 1~999원이 남음 → 결제할 수 없음
  /* 설명 줄 · 결제 수단 칸만 고침 (입력 칸은 그대로 — 쓰는 중에 커서가 튀지 않게) */
  function syncPts() {
    if (!ptsSec) return;
    const note = ptsSec.querySelector('[data-pts-note]');
    const bad = ptsBad() && !(cpn && !usePts);   // 쿠폰만 써서 생긴 1~999원은 쿠폰 칸에서 알림
    const parts = [balance ? `${t('coPtsHave', { amount: won(balance) })} · ${t('coPtsHint')}` : t('coPtsNone')];
    if (bad) parts.push(t('coPtsMin'));
    else if (amount === 0 && usePts) parts.push(t('coPtsFull'));
    else if (ptsCapped && ptsCapped === usePts) parts.push(t('coPtsCapped', { amount: won(usePts) }));
    if (usePts && S.isTest && S.isTest()) parts.push(t('coPtsTest'));
    note.innerHTML = parts.map((x, i) => `<span${i && bad && x === t('coPtsMin') ? ' class="is-warn"' : ''}>${esc(x)}</span>`).join('');
    const input = ptsSec.querySelector('[name="usePoints"]');
    input.disabled = ptsSec.querySelector('[data-pts-all]').disabled = !balance;
  }
  const renderPts = () => {
    if (!ptsSec) return;
    ptsSec.innerHTML = `
      <h2 class="co__h" id="h-pts">${esc(t('coPts'))}</h2>
      <div class="co-pts__row">
        <label class="co-pts__field"><input name="usePoints" inputmode="numeric" autocomplete="off" maxlength="9" placeholder="0" value="${usePts || ''}" aria-label="${esc(t('coPtsUse'))}"><span>${esc(t('coPtsUnit'))}</span></label>
        <button class="btn-line co-pts__all" type="button" data-pts-all>${esc(t('coPtsAll'))}</button>
      </div>
      <p class="co-pts__note" data-pts-note aria-live="polite"></p>`;
    syncPts();
  };
  /* 쓸 수 있는 금액이 줄어 적립금이 같이 줄었으면 입력 칸도 (쿠폰을 고를 때 등) */
  const syncPtsInput = () => {
    const input = ptsSec && ptsSec.querySelector('[name="usePoints"]');
    if (input && String(usePts || '') !== input.value) input.value = usePts ? String(usePts) : '';
  };
  const setPts = (n, capped = 0) => {
    usePts = Math.max(0, Math.min(Number(n) || 0, balance, total - cpnOff));
    ptsCapped = capped;
    payErr.textContent = ''; payErr.hidden = true;   // 금액을 고쳤으면 아래 오류 문구는 지움
    compute();
    syncPtsInput();
    renderSummary();
  };
  const setupPts = async () => {
    try { const { data, error } = await A.client().rpc('my_points'); balance = error ? 0 : Math.max(0, Number(data) || 0); } catch (e) { balance = 0; }
    if (!ptsSec) {
      ptsSec = document.createElement('section');
      ptsSec.className = 'co__sec co-pts';
      ptsSec.setAttribute('aria-labelledby', 'h-pts');
      if (paySec) paySec.before(ptsSec); else form.querySelector('.co__main').append(ptsSec);
      ptsSec.addEventListener('input', (e) => {
        if (e.target.name !== 'usePoints') return;
        const d = e.target.value.replace(/[^\d]/g, '');
        if (d !== e.target.value) e.target.value = d;
        setPts(d);
      });
      ptsSec.addEventListener('click', (e) => {
        if (!e.target.closest('[data-pts-all]')) return;
        const rest = total - cpnOff;
        let n = Math.min(balance, rest);
        let capped = 0;
        if (rest - n > 0 && rest - n < MIN_PAY) { n = Math.max(0, rest - MIN_PAY); capped = n; }   // 1~999원이 남지 않게
        setPts(n, capped);
      });
      PM.onLang(renderPts);
    }
    renderPts();
    setPts(usePts);
  };
  PM.onLang(() => { if (form.hidden) showNone(); else renderSummary(); });
  renderSummary();

  /* ---------- 수령 방법: 택배 배송 · 방문 수령 (배송지 칸 위) ---------- */
  const shipSec = form.querySelector('[aria-labelledby="h-ship"]');
  const shipH = document.getElementById('h-ship');
  const memoLabel = form.querySelector('label[for="f-memo"]');
  const addrFields = ['zip', 'addr', 'addr2'].map((n) => F[n] && F[n].closest('.field')).filter(Boolean);
  const dlvSec = document.createElement('section');
  dlvSec.className = 'co__sec co-dlv';
  dlvSec.setAttribute('aria-labelledby', 'h-dlv');
  const renderDlv = () => {
    const lang = PM.getLang();
    dlvSec.innerHTML = `
      <h2 class="co__h" id="h-dlv">${esc(t('dlvTitle'))}</h2>
      <div class="co-pay co-pay--2" role="radiogroup" aria-labelledby="h-dlv">
        <label class="co-pay__opt"><input type="radio" name="delivery" value="ship"${pickup ? '' : ' checked'}><span>${esc(t('viaShip'))}</span></label>
        <label class="co-pay__opt"><input type="radio" name="delivery" value="pickup"${pickup ? ' checked' : ''}><span>${esc(t('viaPickup'))}</span></label>
      </div>
      <div class="co-dlv__info" ${pickup ? '' : 'hidden'}>
        <p class="co-dlv__at"><b>${esc(t('pickupAt'))}</b>${esc(S.config.pickup[lang] || S.config.pickup.ko)}</p>
        <p class="co-pay__note">${esc(t('pickupNote'))}</p>
      </div>`;
  };
  const syncDelivery = () => {
    addrFields.forEach((f) => { f.hidden = pickup; });
    if (pickupEl) pickupEl.hidden = pickup || !pickOpts.length;
    F.zip.required = F.addr.required = !pickup;
    if (pickup) ['zip', 'addr', 'addr2'].forEach((n) => check.setErr && check.setErr(F[n], null));
    shipH.dataset.i18n = pickup ? 'pickupWho' : 'shipTo';
    shipH.textContent = t(shipH.dataset.i18n);
    if (memoLabel) { memoLabel.dataset.i18n = pickup ? 'fMemoPickup' : 'fMemo'; memoLabel.textContent = t(memoLabel.dataset.i18n); }
    const info = dlvSec.querySelector('.co-dlv__info');
    if (info) info.hidden = !pickup;
  };
  if (shipSec) {
    renderDlv();
    shipSec.before(dlvSec);
    dlvSec.addEventListener('change', (e) => {
      if (e.target.name !== 'delivery') return;
      pickup = e.target.value === 'pickup';
      syncDelivery();
      showPayErr('');
      compute();
      renderSummary();
    });
    PM.onLang(() => { renderDlv(); syncDelivery(); });
  }
  let pickupEl = null;   // 회원 배송지 고르기 (아래에서 정함)

  /* ---------- 입력 칸 ---------- */
  const check = window.PM_FORM.bind(form);
  /* '주문자 정보와 같음' = 받는 분 · 휴대폰 번호를 주문자 것으로 채우고 회색 · 고칠 수 없게 (사장님 지시 2027-01-01 · 시안 A)
     주문자 칸을 고치면 바로 따라 바뀜 · 체크를 풀면 전에 따로 적어 둔 값(없으면 빈 칸)으로 */
  const RECV = { recvName: 'buyerName', recvPhone: 'buyerPhone' };
  let ownRecv = {};   // 체크하기 전에 따로 적어 둔 받는 분
  const syncSame = () => {
    const same = sameBox.checked;
    recvEl.classList.toggle('is-same', same);
    Object.entries(RECV).forEach(([to, from]) => {
      const el = F[to];
      el.required = !same;
      el.readOnly = same;
      if (same) { el.value = F[from].value; el.tabIndex = -1; check.setErr(el, null); } else el.removeAttribute('tabindex');
    });
  };
  sameBox.addEventListener('change', () => {
    Object.keys(RECV).forEach((k) => { if (sameBox.checked) ownRecv[k] = F[k].value; else F[k].value = ownRecv[k] || ''; });
    syncSame();
  });
  Object.values(RECV).forEach((k) => ['input', 'change'].forEach((ev) => F[k].addEventListener(ev, () => { if (sameBox.checked) syncSame(); })));
  window.addEventListener('pageshow', syncSame);   // 뒤로 가기 · 새로고침으로 브라우저가 칸을 되살렸을 때도 맞춤

  const fillEmpty = (values) => Object.entries(values).forEach(([k, v]) => { if (v && F[k] && !F[k].value) F[k].value = v; });
  /* 다시 결제하러 온 경우: 방금 쓴 정보를 다시 채워 둠 (이 탭 안에서만) */
  const prev = S.loadOrder();
  if (prev && prev.buyer && prev.ship) {
    fillEmpty({ buyerName: prev.buyer.name, buyerPhone: prev.buyer.phone, buyerEmail: prev.buyer.email,
      recvName: prev.ship.name, recvPhone: prev.ship.phone, zip: prev.ship.zip, addr: prev.ship.addr, addr2: prev.ship.addr2, memo: prev.ship.memo });
    sameBox.checked = prev.ship.same !== false;
    if (prev.delivery === 'pickup' && shipSec) { pickup = true; renderDlv(); compute(); renderSummary(); }
  }
  syncSame();
  if (shipSec) syncDelivery();

  /* 회원 배송지 고르기: [기본 배송지] [추가 배송지들] [새로 입력] — 추가 배송지가 있을 때만 보임 */
  const pickEl = document.querySelector('[data-addr-pick]');
  pickupEl = pickEl;
  let pickOpts = [];
  let picked = '';
  const renderPick = () => {
    pickEl.innerHTML = pickOpts.map((o) => `<button class="pill${o.key === picked ? ' is-active' : ''}" type="button" data-pick="${esc(o.key)}" aria-pressed="${o.key === picked}">${esc(o.label())}</button>`).join('');
  };
  const applyPick = (key) => {
    const o = pickOpts.find((x) => x.key === key);
    if (!o) return;
    const v = o.fill();
    sameBox.checked = v.same;
    ['recvName', 'recvPhone', 'zip', 'addr', 'addr2'].forEach((k) => { if (k in v) { F[k].value = v[k] || ''; check.setErr(F[k], null); } });
    if (v.same) ownRecv = {};
    syncSame();
    picked = key;
    renderPick();
    if (key === 'new') F.zip.focus();
  };
  pickEl.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) applyPick(b.dataset.pick); });
  PM.onLang(renderPick);
  /* 기본 배송지: 받는 분을 저장해 두었으면 받는 분 · 연락처도 채움 (supabase/web25) · 없으면 예전처럼 '주문자와 같음' */
  const defaultFill = (c) => (c.ship_name
    ? { same: false, recvName: c.ship_name, recvPhone: c.ship_phone || c.phone || '', zip: c.zip, addr: c.addr, addr2: c.addr2 }
    : { same: true, recvName: '', recvPhone: '', zip: c.zip, addr: c.addr, addr2: c.addr2 });
  const setupPick = (c, extras) => {
    if (!extras.length) return;
    pickOpts = [];
    if (c && c.addr) pickOpts.push({ key: 'default', label: () => c.ship_label || t('addrDefault'), fill: () => defaultFill(c) });
    extras.forEach((a, i) => pickOpts.push({
      key: String(a.id), label: () => a.label || t('addrNoLabel', { n: i + 1 }),
      fill: () => ({ same: false, recvName: a.name, recvPhone: a.phone, zip: a.zip, addr: a.addr, addr2: a.addr2 }),
    }));
    pickOpts.push({ key: 'new', label: () => t('addrNew'), fill: () => ({ same: true, recvName: '', recvPhone: '', zip: '', addr: '', addr2: '' }) });
    /* 지금 칸에 들어 있는 주소와 같은 배송지를 선택 상태로 */
    const match = pickOpts.find((o) => o.key !== 'new' && o.fill().zip === F.zip.value && o.fill().addr === F.addr.value.trim());
    picked = match ? match.key : '';
    renderPick();
    pickEl.hidden = pickup;   // 방문 수령이면 배송지 고르기는 숨김
  };

  /* 회원: 저장된 정보로 채움 · 비회원: 로그인 안내 */
  const A = window.PM_AUTH;
  if (A && A.available()) {
    A.ready.then(async (u) => {
      if (!u) {
        memberNote.querySelector('a').href = `/account/?next=${encodeURIComponent(location.pathname + location.search)}`;
        memberNote.hidden = false;
        return;
      }
      member = true;
      if (!form.hidden) { renderSummary(); setupPts(); setupCpn(); }
      const [c, extras] = await Promise.all([A.getCustomer().catch(() => undefined), A.listAddresses().catch(() => [])]);
      if (c === null && A.socialOnly()) {   // 간편 가입을 끝내지 않음(아이디 · 휴대폰 · 동의) → 그것부터 마치고 돌아옴
        location.replace(`/account/?next=${encodeURIComponent(location.pathname + location.search)}`);
        return;
      }
      fillEmpty({ buyerName: c && c.real_name, buyerEmail: u.email, buyerPhone: c && c.phone, zip: c && c.zip, addr: c && c.addr, addr2: c && c.addr2 });   // 주문자 이름 = 회원 정보의 이름 (가입할 때 받음 · supabase/web45)
      syncSame();   // 채운 주문자 이름 · 번호를 받는 분 칸에도
      /* 기본 배송지로 채워졌고 받는 분이 저장돼 있으면 받는 분 · 연락처도 (아직 아무것도 안 쓴 경우만) */
      if (c && c.addr && c.ship_name && !(prev && prev.ship) && (sameBox.checked || !F.recvName.value) && F.zip.value === c.zip && F.addr.value.trim() === c.addr) {
        const v = defaultFill(c);
        sameBox.checked = false;
        syncSame();
        F.recvName.value = v.recvName;
        F.recvPhone.value = v.recvPhone;
      }
      setupPick(c, extras);
    });
  }

  /* ---------- 결제 수단 · 동의 → KG이니시스 결제창 (INIpay PRO · PC / 모바일 같은 결제창) ----------
     1) 서버(shop-payment action=create)가 DB 가격으로 금액을 다시 계산하고 주문번호와 결제창 값(P_* · 위변조 해시)을 만듦
     2) INIPayPro.requestPayment → 이니시스 결제창 → 인증이 끝나면 이니시스가 서버(?hook=next)로 보냄
     3) 서버가 재고 확인 후 승인 → /checkout/success/ (실패 · 닫기는 /checkout/fail/) */
  const showPayErr = (text) => { payErr.textContent = text; payErr.hidden = !text; };
  const agreeBox = F.payAgree;
  /* 결제 동의 위: 발송 기간 · 취소 규정 + 배송 · 교환 · 환불 안내 링크 (사장님 지시 2026-12 · /guide/) */
  const agreeLabel = form.querySelector('.co__agree');
  if (agreeLabel) {
    const pol = document.createElement('p');
    pol.className = 'co__policy';
    const fill = () => { pol.innerHTML = `${esc(t('coPolicy'))} <a href="/guide/" target="_blank" rel="noopener">${esc(t('olkGuideLink'))}</a>`; };
    fill();
    PM.onLang(fill);
    agreeLabel.before(pol);
  }
  const PC = window.PM_GALLERY === 'stack';   // PC 사이트 (layout.js) — 결제창 P_DEVICE_TYPE
  const proReady = () => Boolean(window.INIPayPro && typeof window.INIPayPro.requestPayment === 'function');
  if (agreeBox) agreeBox.addEventListener('change', () => { if (agreeBox.checked) showPayErr(''); });
  payBtn.disabled = !lines.length || mix || closed();
  /* 장바구니 주문: 이 화면을 연 채로 장바구니를 바꾸면 주문 상품·금액도 바로 바뀜 */
  if (fromCart && C) {
    C.onChange(() => {
      compute();
      if (!lines.length) { showNone(); return; }
      renderSummary();
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showPayErr('');
    if (closed()) { showPayErr(t('payClosedText')); return; }
    if (!check.validate() || !lines.length) return;
    if (mix) { showPayErr(t('preMixNote')); return; }
    if (pre && preBox && !preBox.querySelector('input').checked) { showPayErr(t('coPreAgreeErr')); preBox.querySelector('input').focus(); return; }
    if (agreeBox && !agreeBox.checked) { showPayErr(t('payAgreeErr')); agreeBox.focus(); return; }
    if (ptsBad()) { showPayErr(t(cpn && !usePts ? 'coCpnPay' : 'coPtsMin')); return; }
    const byPoints = amount === 0 && (usePts > 0 || cpnOff > 0);   // 적립금 · 쿠폰으로 전액 → 결제창 없음
    if (!byPoints && !proReady()) { showPayErr(t('payLoadFail')); return; }
    const method = (form.querySelector('input[name="payMethod"]:checked') || {}).value || 'CARD';
    const same = sameBox.checked;
    const buyer = { name: F.buyerName.value.trim(), phone: F.buyerPhone.value, email: F.buyerEmail.value.trim() };
    const order = {
      orderId: '', orderName, amount, subtotal, shipping, points: usePts, fromCart, method: byPoints ? 'POINTS' : method,
      coupon: cpn ? cpn.id : null, couponOff: cpnOff,
      buyNow: addOne && lines.some((l) => l.p.id === addOne.id) ? { id: addOne.id, qty: addQty } : null,   // 결제 실패 → '다시 시도'에서도 함께 (result.js) · 고른 수량만 (장바구니 몫은 다시 더해짐)
      items: lines.map(({ p, qty }) => ({ id: p.id, name: S.nameOf(p, 'ko'), price: p.price, qty })),
      buyer,
      ship: { same, name: same ? buyer.name : F.recvName.value.trim(), phone: same ? buyer.phone : F.recvPhone.value,
        zip: pickup ? '' : F.zip.value, addr: pickup ? '' : F.addr.value.trim(), addr2: pickup ? '' : F.addr2.value.trim(), memo: F.memo.value.trim() },
      delivery: pickup ? 'pickup' : 'ship', preorder: pre, shipFrom: pre ? preDate : null,
      member: (A && A.user() && A.user().id) || null,
      lang: PM.getLang(), createdAt: new Date().toISOString(),
    };
    payBtn.disabled = true;
    /* 1) 서버에 주문 만들기 — 금액은 서버가 DB 가격으로 다시 계산하고 주문번호 · 결제창 값을 정함 */
    let made;
    try {
      const token = A && A.accessToken ? await A.accessToken() : null;
      made = await S.payCall({ action: 'create', items: order.items.map(({ id, qty }) => ({ id, qty })), buyer, ship: order.ship, lang: order.lang, method, points: usePts, site: PC ? 'pc' : 'm',
        ...(cpn ? { coupon: cpn.id } : {}),
        delivery: order.delivery, ...(pre ? { preorderAgree: true } : {}) }, token);
    } catch (err) {
      console.error(err);
      payBtn.disabled = false;
      showPayErr(t('payError', { msg: '' }));
      return;
    }
    if (!made.ok) {
      payBtn.disabled = false;
      const d = made.data || {};
      if (d.error === 'soldout') {
        const p = S.find(d.id);
        showPayErr(t('paySoldout', { name: p ? S.nameOf(p, PM.getLang()) : '' }));
      } else if (d.error === 'closed') {   // 정식 오픈 전 (shop-payment PAY_OPEN)
        showPayErr(t('payClosedText'));
      } else if (d.error === 'cash_closed') {   // 카드만 받는 동안 (shop-payment CASH_OPEN)
        showPayErr(t('payNoteCard'));
      } else if (d.error === 'preorder_mix') {
        showPayErr(t('preMixNote'));
      } else if (d.error === 'invalid' && (d.fields || []).includes('preorderAgree')) {
        showPayErr(t('coPreAgreeErr'));
      } else if (d.error === 'invalid') {
        (d.fields || []).forEach((n) => { if (F[n] && check.setErr) check.setErr(F[n], 'errRequired'); });
        showPayErr(t('payInvalid'));
      } else if (d.error === 'points' || d.error === 'login') {   // 그 사이 적립금을 다른 곳에 씀 → 잔액을 다시 읽음
        showPayErr(t('payPoints'));
        if (member) setupPts();
      } else if (d.error === 'coupon') {   // 그 사이 쓴 쿠폰 · 끝난 쿠폰 → 다시 읽음
        showPayErr(t('payCoupon'));
        cpn = null;
        setupCpn();
      } else if (d.error === 'points_min') {
        showPayErr(t('coPtsMin'));
      } else showPayErr(d.error === 'rate' ? t('payRate') : d.error === 'setup' ? t('noServer') : t('payError', { msg: '' }));
      return;
    }
    if (made.data.amount !== amount) { payBtn.disabled = false; showPayErr(t('payPriceChanged')); return; }   // 화면의 가격이 예전 것
    order.orderId = made.data.orderId;
    order.orderName = made.data.orderName;
    order.viewKey = made.data.viewKey;   // 결과 화면에서 이 주문을 다시 읽는 열쇠 (이 탭에만)
    S.saveOrder(order);
    if (made.data.paid) {   // 적립금 · 쿠폰으로 전액 결제 — 서버가 이미 결제 완료로 저장함
      location.href = `/checkout/success/?orderId=${encodeURIComponent(order.orderId)}`;
      return;
    }
    /* 2) 이니시스 결제창 */
    const req = {
      ...made.data.pay,
      P_DEVICE_TYPE: PC ? 'WEB' : 'MOBILE',
      P_CLOSE_URL: `${location.origin}/checkout/fail/?code=USER_CANCEL&orderId=${encodeURIComponent(order.orderId)}`,
      P_LANG: { ko: 'ko', en: 'en', ja: 'jp' }[PM.getLang()] || 'ko',
    };
    try {
      window.INIPayPro.requestPayment(req);
    } catch (err) {
      console.error(err);
      payBtn.disabled = false;
      showPayErr(t('payError', { msg: (err && err.message) || '' }));
      return;
    }
    setTimeout(() => { payBtn.disabled = mix || closed(); }, 5000);   // 결제창을 그냥 닫았을 때 다시 누를 수 있게
  });
  /* 결제창에서 '뒤로'로 돌아온 경우 버튼 다시 켜기 */
  window.addEventListener('pageshow', (e) => { if (e.persisted && lines.length && !mix && !closed()) payBtn.disabled = false; });
});
