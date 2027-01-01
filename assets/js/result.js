/* PLANT MATTER — 결제 결과 (/checkout/success/ · /checkout/fail/)
   KG이니시스 결제창이 끝나면 결제 서버(Edge Function 'shop-payment' ?hook=next)가 재고 확인 · 승인을 마치고 이 페이지로 보냅니다.
   - 성공: ?orderId=… → 서버에서 주문 요약을 다시 읽음 (action=status · 주문할 때 이 탭에 저장한 viewKey 로만)
           완료 (가상계좌는 '입금 대기' + 입금 계좌 안내)
   - 실패/취소: ?code=…&message=…&orderId=… (결제창 닫기: code=USER_CANCEL)
   장바구니에서 한 주문이면 결제가 끝난 뒤 주문한 식물을 장바구니에서 뺍니다 (assets/js/cart.js). */
(() => {
  const PM = window.PM;
  const S = window.PM_SHOP;
  if (!PM || !S) return;
  const { t } = PM;
  const { esc, won } = S;

  const root = document.querySelector('[data-result]');
  const kind = root.dataset.result;   // 'success' | 'fail'
  const q = new URLSearchParams(location.search);
  const order = S.loadOrder();
  const orderId = q.get('orderId') || '';
  const mine = order && order.orderId === orderId ? order : null;

  /* state: confirming | done | waiting | test | error | fail */
  let state = 'fail';
  let detail = '';
  let server = mine && mine.server ? mine.server : null;   // 서버가 돌려준 주문 요약

  const kdate = (iso) => { try { return new Date(iso).toLocaleString(PM.getLang() === 'ko' ? 'ko-KR' : PM.getLang() === 'ja' ? 'ja-JP' : 'en-US', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
  /* 주문 완료 화면 = 시안 B '요약 카드형' (사장님 지시 2026-12-28) — 체크 표시 · 주문번호(복사) · 회색 둥근 칸에 요약 · 결제 금액은 칸 맨 아래 크게 · 버튼은 세로로 같은 너비 */
  const ICON = {
    check: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="23" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M15 24.5l6 6 12-13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    clock: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="23" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M24 13v12l7 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  const ok = () => state === 'done' || state === 'test' || state === 'waiting';
  const card = () => {
    const rows = [];
    let total = '';
    const o = server || mine;
    if (!ok() && orderId) rows.push([t('orderNo'), esc(orderId)]);   // 실패 화면은 주문번호 칸이 따로 없어 칸 안에
    if (o) {
      rows.push([t('orderItems'), esc(o.orderName)]);
      const cpn = (server && server.couponOff) || (mine && mine.couponOff) || 0;   // 쿠폰 할인 (supabase/web53)
      if (cpn) rows.push([t('coCpnUsed'), `− ${esc(won(cpn))}`]);
      const used = (server && server.pointsUsed) || (mine && mine.points) || 0;   // 적립금 사용 (supabase/web30)
      if (used) rows.push([t('coPtsUsed'), esc(won(used))]);
      if (server && server.method) {
        const receipt = server.receiptUrl && /^https:\/\//.test(server.receiptUrl) ? `<a class="res__receipt" href="${esc(server.receiptUrl)}" target="_blank" rel="noopener">${esc(t('receiptView'))}</a>` : '';
        rows.push([t('payMethod'), `${esc(server.method)}${receipt}`]);
      }
      const va = server && server.virtualAccount;
      if (state === 'waiting' && va) {
        rows.push([t('vaAccount'), `${esc(va.bank)} ${esc(va.accountNumber)}${va.holder ? `<br>${esc(va.holder)}` : ''}`]);
        if (va.dueDate) rows.push([t('vaDue'), esc(kdate(va.dueDate))]);
      }
      const sh = (server && server.ship) || (mine && mine.ship) || {};
      const dlv = (server && server.delivery) || (mine && mine.delivery) || 'ship';   // 수령 방법 (supabase/web35)
      const preFrom = (server && server.preorder && server.shipFrom) || (mine && mine.preorder && mine.shipFrom) || '';
      if (ok() && preFrom) rows.push([t('preTag'), esc(t('preShip', { date: S.dateText(preFrom, PM.getLang()) }))]);
      if (ok() && dlv === 'pickup') {
        rows.push([t('dlvTitle'), `${esc(t('viaPickup'))}${sh.name ? ` · ${esc(sh.name)} · ${esc(sh.phone)}` : ''}<br>${esc(S.config.pickup[PM.getLang()] || S.config.pickup.ko)}<small>${esc(t('pickupNote'))}</small>`]);
      }
      if (ok() && dlv !== 'pickup' && sh.addr) rows.push([t('shipTo'), `${esc(sh.name)} · ${esc(sh.phone)}<br>(${esc(sh.zip)}) ${esc(sh.addr)} ${esc(sh.addr2 || '')}`]);
      total = esc(won(o.amount));
    } else if (q.get('amount')) {
      total = esc(won(Number(q.get('amount'))));
    }
    if (!rows.length && !total) return '';
    return `<div class="res__card"><dl>${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}${total ? `<div class="res__total"><dt>${esc(t('paidAmount'))}</dt><dd>${total}</dd></div>` : ''}</dl></div>`;
  };

  const render = () => {
    const title = { confirming: t('confirming'), done: t('doneTitle'), waiting: t('waitingTitle'), test: t('testDoneTitle'), error: t('failTitle'), fail: t('failTitle') }[state];
    document.title = `${title} — PLANT MATTER`;
    let text = '';
    if (state === 'done' && !(server && server.test)) text = t('resMailNote');
    if (state === 'test' || ((state === 'done' || state === 'waiting') && server && server.test)) text = t('testDoneText');
    if (state === 'waiting') text = [t('waitingText'), server && server.test ? t('testDoneText') : ''].filter(Boolean).join(' ');
    if (state === 'error' || state === 'fail') text = detail;
    const retry = !mine ? '' : mine.fromCart ? `/checkout/?from=cart${mine.buyNow ? `&add=${encodeURIComponent(mine.buyNow.id)}&qty=${mine.buyNow.qty}` : ''}`
      : mine.items && mine.items[0] ? `/checkout/?id=${encodeURIComponent(mine.items[0].id)}&qty=${mine.items[0].qty}` : '';
    const actions = state === 'confirming' ? '' : `<div class="res__actions">
        ${!ok() && retry ? `<a class="btn-buy" href="${retry}">${esc(t('retry'))}</a>` : ''}
        ${ok() && orderId ? `<a class="btn-buy" href="/order/?id=${encodeURIComponent(orderId)}">${esc(t('resLookup'))}</a>` : ''}
        <a class="btn-line" href="/plant/">${esc(t('continueShopping'))}</a>
      </div>
      ${ok() && orderId ? `<p class="res__lookup">${esc(t('resLookupNote'))}</p>` : ''}`;
    const icon = state === 'waiting' ? ICON.clock : ok() ? ICON.check : '';
    root.innerHTML = `
      ${icon ? `<span class="res__icon">${icon}</span>` : `<p class="res__eyebrow">ORDER</p>`}
      <h1 class="res__title">${esc(title)}</h1>
      ${text ? `<p class="res__text">${esc(text)}</p>` : ''}
      ${S.isTest() && state !== 'test' ? `<p class="co__test">${esc(t('testMode'))}</p>` : ''}
      ${ok() && orderId ? `<p class="res__no"><span>${esc(t('orderNo'))}</span><b>${esc(orderId)}</b><button type="button" class="res__copy" data-res-copy>${esc(t('resCopy'))}</button></p>` : ''}
      ${state === 'confirming' ? '' : card()}
      ${actions}`;
  };
  /* 주문번호 복사 */
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-res-copy]');
    if (!btn) return;
    const done = () => { btn.textContent = t('resCopied'); setTimeout(() => { btn.textContent = t('resCopy'); }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(orderId).then(done, () => {});
    else { const ta = document.createElement('textarea'); ta.value = orderId; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (err) {} ta.remove(); }
  });
  PM.onLang(render);

  const setState = (next, msg = '') => { state = next; detail = msg; render(); };

  if (kind === 'fail') {
    const code = q.get('code') || '';
    const msg = code === 'USER_CANCEL' ? t('canceled')
      : code === 'soldout' ? t('soldoutNoCharge') : code === 'amount' ? t('amountMismatch') : code === 'state' ? t('orderState') : code === 'points' ? t('failPoints') : code === 'coupon' ? t('failCoupon') : code === 'closed' ? t('payClosedText')
      : (q.get('message') || t('payError', { msg: code }));
    setState('fail', msg);
    return;
  }

  /* ---------- 성공으로 돌아온 경우 (승인은 서버가 이미 마침) ---------- */
  if (!orderId) { setState('error', t('payError', { msg: 'missing order' })); return; }
  /* 장바구니에서 주문한 식물 빼기 */
  const clearCart = () => {
    if (mine && mine.fromCart && window.PM_CART && Array.isArray(mine.items)) window.PM_CART.remove(mine.items.map((i) => i.id));
  };
  const finish = (data) => {
    server = data;
    if (mine) S.saveOrder({ ...mine, confirmed: true, server: data });
    if (!(mine && mine.confirmed)) clearCart();
    setState(data.status === 'waiting' ? 'waiting' : 'done');
  };
  if (!mine || !mine.viewKey) { setState('done'); return; }   // 다른 탭 · 브라우저에서 연 경우: 주문번호만 보여 줌
  if (!S.config.payUrl) { setState('error', t('noServer')); return; }
  setState('confirming');
  S.payCall({ action: 'status', orderId, key: mine.viewKey })
    .then(({ ok, data }) => {
      if (ok && ['paid', 'waiting', 'shipped', 'delivered'].includes(data.status)) { finish(data); return; }
      if (ok) { setState('error', t('orderState')); return; }
      setState('error', t('confirmFail', { msg: (data && (data.message || data.error)) || '' }));
    })
    .catch((err) => setState('error', t('confirmFail', { msg: err.message })));
})();
