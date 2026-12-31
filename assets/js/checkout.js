/* PLANT MATTER — 주문/결제
   /checkout/?id=식물id&qty=수량 → 그 식물 하나만 바로 구매
   /checkout/?from=cart           → 장바구니(assets/js/cart.js)에 담긴 식물 전부 (품절·가격 미정은 빠짐)
   주문자 정보 · 배송지(주소 찾기: assets/js/postcode.js) · 결제 수단(KG이니시스 결제창) · 주문 금액
   로그인한 회원은 저장된 이름·휴대폰·배송지가 자동으로 채워집니다 (assets/js/auth.js). 비회원 주문도 됩니다.
   회원은 보유 적립금을 1원부터 바로 사용 (사장님 지시 2026-12 · 결제 금액까지 · 남는 금액은 0원이거나 1,000원 이상)
     → 0원이 되면 결제창 없이 바로 주문 완료 · 서버(shop-payment)와 DB(supabase/web30)가 잔액을 다시 확인하고 뺌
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
  let amount = 0;    // 실제 결제 금액 = total − 사용 적립금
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
    usePts = Math.max(0, Math.min(usePts, balance, total));
    amount = total - usePts;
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
    const localTotal = F ? Math.max(0, lines.reduce((s2, { p, qty }) => s2 + F.unit(p.price) * qty, 0) + F.unit(shipping) - (usePts ? Math.floor(usePts * Number(window.PM_FX[F.cur]) / (F.cur === 'JPY' ? 100 : 1)) * (F.cur === 'JPY' ? 100 : 1) : 0)) : 0;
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
      ${usePts ? `<div class="co-sum__use"><dt>${esc(t('coPtsUsed'))}</dt><dd>− ${esc(F ? F.fmt(Math.floor(usePts * Number(window.PM_FX[F.cur]) / (F.cur === 'JPY' ? 100 : 1)) * (F.cur === 'JPY' ? 100 : 1)) : won(usePts))}</dd></div>` : ''}
      <div class="co-sum__total"><dt>${esc(t('payTotal'))}</dt><dd>${esc(F ? F.fmt(localTotal) : won(amount))}</dd></div>${F ? `<div class="co-sum__krw"><dt>${esc(t('fxCharge'))}</dt><dd>${esc(won(amount))}</dd></div><p class="co-sum__fx">${esc(t('fxNote'))}</p>` : ''}
      ${member ? `<div class="co-sum__pts"><dt>${esc(t('coPoints'))}${S.isTest && S.isTest() ? `<small>${esc(t('coPointsTest'))}</small>` : ''}</dt><dd>${esc(won(Math.floor(Math.max(0, subtotal - usePts) * POINT_RATE)))}</dd></div>` : ''}`;
    syncEsc();
    payBtn.textContent = closed() ? t('payClosedBtn') : amount === 0 && usePts ? t('payPointsBtn') : t('payBtn', { amount: won(amount) });
    syncClosed();
    syncPts();
    syncPre();
  };
  /* ---------- 에스크로 고르기 (사장님 지시 2026-12-31 시안 B 체크형) ----------
     계좌이체 · 무통장입금일 때만 결제 수단 아래에 (방문 수령도 됨 · 2026-12-31) · 처음엔 꺼짐 · 카드는 없음 (서버도 막음) */
  let escBox = null;
  const payMethod = () => (form.querySelector('input[name="payMethod"]:checked') || {}).value || 'CARD';
  const escOn = () => Boolean(escBox && !escBox.hidden && escBox.querySelector('input').checked);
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

  /* ---------- 적립금 사용 (회원만 · 결제 수단 위) ---------- */
  const ptsBad = () => amount > 0 && amount < MIN_PAY;   // 1~999원이 남음 → 결제할 수 없음
  /* 설명 줄 · 결제 수단 칸만 고침 (입력 칸은 그대로 — 쓰는 중에 커서가 튀지 않게) */
  function syncPts() {
    if (!ptsSec) return;
    const note = ptsSec.querySelector('[data-pts-note]');
    const bad = ptsBad();
    const parts = [balance ? `${t('coPtsHave', { amount: won(balance) })} · ${t('coPtsHint')}` : t('coPtsNone')];
    if (bad) parts.push(t('coPtsMin'));
    else if (amount === 0 && usePts) parts.push(t('coPtsFull'));
    else if (ptsCapped && ptsCapped === usePts) parts.push(t('coPtsCapped', { amount: won(usePts) }));
    if (usePts && S.isTest && S.isTest()) parts.push(t('coPtsTest'));
    note.innerHTML = parts.map((x, i) => `<span${i && bad && x === t('coPtsMin') ? ' class="is-warn"' : ''}>${esc(x)}</span>`).join('');
    const input = ptsSec.querySelector('[name="usePoints"]');
    input.disabled = ptsSec.querySelector('[data-pts-all]').disabled = !balance;
    if (paySec) paySec.hidden = amount === 0 && usePts > 0;   // 적립금으로 전액 → 결제 수단 고를 필요 없음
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
  const setPts = (n, capped = 0) => {
    usePts = Math.max(0, Math.min(Number(n) || 0, balance, total));
    ptsCapped = capped;
    payErr.textContent = ''; payErr.hidden = true;   // 금액을 고쳤으면 아래 오류 문구는 지움
    compute();
    const input = ptsSec && ptsSec.querySelector('[name="usePoints"]');
    if (input && String(usePts || '') !== input.value) input.value = usePts ? String(usePts) : '';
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
        let n = Math.min(balance, total);
        let capped = 0;
        if (total - n > 0 && total - n < MIN_PAY) { n = Math.max(0, total - MIN_PAY); capped = n; }   // 1~999원이 남지 않게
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
  const syncSame = () => {
    recvEl.hidden = sameBox.checked;
    F.recvName.required = F.recvPhone.required = !sameBox.checked;
  };
  sameBox.addEventListener('change', syncSame);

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
    syncSame();
    ['recvName', 'recvPhone', 'zip', 'addr', 'addr2'].forEach((k) => { if (k in v) { F[k].value = v[k] || ''; check.setErr(F[k], null); } });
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
      if (!form.hidden) { renderSummary(); setupPts(); }
      const [c, extras] = await Promise.all([A.getCustomer().catch(() => null), A.listAddresses().catch(() => [])]);
      fillEmpty({ buyerName: c && c.real_name, buyerEmail: u.email, buyerPhone: c && c.phone, zip: c && c.zip, addr: c && c.addr, addr2: c && c.addr2 });   // 주문자 이름 = 회원 정보의 이름 (가입할 때 받음 · supabase/web45)
      /* 기본 배송지로 채워졌고 받는 분이 저장돼 있으면 받는 분 · 연락처도 (아직 아무것도 안 쓴 경우만) */
      if (c && c.addr && c.ship_name && !(prev && prev.ship) && !F.recvName.value && F.zip.value === c.zip && F.addr.value.trim() === c.addr) {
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
    if (ptsBad()) { showPayErr(t('coPtsMin')); return; }
    const byPoints = amount === 0 && usePts > 0;   // 적립금으로 전액 → 결제창 없음
    if (!byPoints && !proReady()) { showPayErr(t('payLoadFail')); return; }
    const method = payMethod();
    const escrow = !byPoints && escOn();
    const same = sameBox.checked;
    const buyer = { name: F.buyerName.value.trim(), phone: F.buyerPhone.value, email: F.buyerEmail.value.trim() };
    const order = {
      orderId: '', orderName, amount, subtotal, shipping, points: usePts, fromCart, method: byPoints ? 'POINTS' : method,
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
        delivery: order.delivery, ...(pre ? { preorderAgree: true } : {}), ...(escrow ? { escrow: true } : {}) }, token);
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
      } else if (d.error === 'escrow_closed') {
        showPayErr(t('escSoonNote'));
      } else if (d.error === 'escrow') {
        showPayErr(t('escErr'));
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
    if (made.data.paid) {   // 적립금으로 전액 결제 — 서버가 이미 결제 완료로 저장함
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
