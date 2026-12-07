/* PLANT MATTER — 결제 결과 (/checkout/success/ · /checkout/fail/)
   KG이니시스 결제창이 끝나면 이니시스 → 결제 서버(Edge Function 'shop-payment')가 승인까지 마친 뒤 이 페이지로 보냅니다.
   - 성공: ?orderId=…&k=… (k = 서버 서명 · 주문번호만으로는 남의 주문을 못 봄) → 서버에서 주문 요약을 읽어 보여 줌
           (가상계좌는 '입금 대기' + 입금 계좌 안내 · 승인 처리 중이면 잠깐 기다렸다 다시 읽음)
   - 실패/취소: ?orderId=…&code=…&message=…
   PC 결제창 안(또는 팝업)에서 이 페이지가 열리면 바깥 창으로 옮겨 엽니다.
   장바구니에서 한 주문이면 결제가 끝난 뒤 주문한 식물을 장바구니에서 뺍니다 (assets/js/cart.js). */
(() => {
  /* 결제창 레이어(iframe) · 팝업 안이면 바깥 창에서 다시 열기 */
  try {
    if (window.top !== window.self && window.top.location.origin === location.origin) { window.top.location.replace(location.href); return; }
  } catch (e) { /* 다른 사이트 창 안: 그대로 */ }
  try {
    const op = window.opener;
    if (op && op !== window && op.location.origin === location.origin && /\/checkout\//.test(op.location.pathname)) {
      op.location.replace(location.href);
      window.close();
      return;
    }
  } catch (e) { /* 그대로 */ }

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

  /* state: confirming | done | waiting | error | fail */
  let state = 'fail';
  let detail = '';
  let server = mine && mine.server ? mine.server : null;   // 서버가 돌려준 주문 요약

  const kdate = (iso) => { try { return new Date(iso).toLocaleString(PM.getLang() === 'ko' ? 'ko-KR' : PM.getLang() === 'ja' ? 'ja-JP' : 'en-US', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
  const info = () => {
    const rows = [];
    if (orderId) rows.push([t('orderNo'), esc(orderId)]);
    const o = server || mine;
    if (o) {
      rows.push([t('orderItems'), esc(o.orderName)]);
      rows.push([t('paidAmount'), esc(won(o.amount))]);
      if (server && server.method) rows.push([t('payMethod'), esc(server.method)]);
      const va = server && server.virtualAccount;
      if (state === 'waiting' && va) {
        rows.push([t('vaAccount'), `${esc(va.bank)} ${esc(va.accountNumber)}${va.holder ? `<br>${esc(va.holder)}` : ''}`]);
        if (va.dueDate) rows.push([t('vaDue'), esc(kdate(va.dueDate))]);
      }
      const s = (server && server.ship) || (mine && mine.ship) || {};
      if (state !== 'fail' && state !== 'error' && s.addr) rows.push([t('shipTo'), `${esc(s.name)} · ${esc(s.phone)}<br>(${esc(s.zip)}) ${esc(s.addr)} ${esc(s.addr2 || '')}`]);
      if (server && server.receiptUrl && /^https:\/\//.test(server.receiptUrl) && state === 'done') rows.push(['', `<a class="res__receipt" href="${esc(server.receiptUrl)}" target="_blank" rel="noopener">${esc(t('receiptView'))}</a>`]);
    }
    return rows.length ? `<dl class="res__info">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '';
  };

  const render = () => {
    const title = { confirming: t('confirming'), done: server && server.test ? t('testDoneTitle') : t('doneTitle'), waiting: t('waitingTitle'), error: t('failTitle'), fail: t('failTitle') }[state];
    document.title = `${title} — PLANT MATTER`;
    let text = '';
    if ((state === 'done' || state === 'waiting') && server && server.test) text = t('testDoneText');
    if (state === 'waiting') text = [t('waitingText'), text].filter(Boolean).join(' ');
    if (state === 'error' || state === 'fail' || state === 'confirming') text = detail;
    const retry = !mine ? '' : mine.fromCart ? `/checkout/?from=cart${mine.buyNow ? `&add=${encodeURIComponent(mine.buyNow.id)}&qty=${mine.buyNow.qty}` : ''}`
      : mine.items && mine.items[0] ? `/checkout/?id=${encodeURIComponent(mine.items[0].id)}&qty=${mine.items[0].qty}` : '';
    const actions = state === 'confirming' && !detail ? '' : `<div class="res__actions">
        ${(state === 'fail' || state === 'error') && retry ? `<a class="btn-buy" href="${retry}">${esc(t('retry'))}</a>` : ''}
        <a class="btn-line" href="/plant/">${esc(t('continueShopping'))}</a>
      </div>`;
    root.innerHTML = `
      <p class="res__eyebrow">${state === 'done' || state === 'waiting' ? 'THANK YOU' : 'ORDER'}</p>
      <h1 class="res__title">${esc(title)}</h1>
      ${text ? `<p class="res__text">${esc(text)}</p>` : ''}
      ${server && server.test ? `<p class="co__test">${esc(t('testMode'))}</p>` : ''}
      ${state === 'confirming' ? '' : info()}
      ${actions}`;
  };
  PM.onLang(render);

  const setState = (next, msg = '') => { state = next; detail = msg; render(); };

  if (kind === 'fail') {
    const code = q.get('code') || '';
    const msg = q.get('message') || '';
    const text = {
      cancel: t('canceled'),
      soldout: t('soldoutNoCharge'),
      amount: t('amountMismatch'),
      state: t('orderState'),
    }[code] || t('payError', { msg: msg || (code && code !== 'pg' ? code : '') });
    setState('fail', text);
    return;
  }

  /* ---------- 성공으로 돌아온 경우: 서버에서 주문 요약 읽기 ---------- */
  const k = q.get('k') || '';
  if (!orderId || !/^[0-9a-f]{32}$/.test(k)) { setState('error', t('payError', { msg: 'missing parameters' })); return; }
  if (!S.config.payUrl) { setState('error', t('noServer')); return; }
  /* 장바구니에서 주문한 식물 빼기 */
  const clearCart = () => {
    if (mine && mine.fromCart && window.PM_CART && Array.isArray(mine.items)) window.PM_CART.remove(mine.items.map((i) => i.id));
  };
  const finish = (data) => {
    server = data;
    if (mine) S.saveOrder({ ...mine, confirmed: true, server: data });
    clearCart();
    setState(data.status === 'waiting' ? 'waiting' : 'done');
  };

  setState('confirming');
  let tries = 0;
  const load = () => S.payCall({ action: 'summary', orderId, k })
    .then(({ ok, data }) => {
      if (!ok) { setState('error', t('confirmFail', { msg: (data && data.error) || '' })); return; }
      if (['paid', 'shipped', 'delivered'].includes(data.status)) { finish({ ...data, status: 'paid' }); return; }
      if (data.status === 'waiting') { finish(data); return; }
      if (data.status === 'canceled' || data.status === 'failed') { server = null; setState('error', t('orderState')); return; }
      /* pending · reserved: 승인 처리 중 (같은 결과가 두 번 온 경우 등) → 잠깐 뒤 다시 */
      tries += 1;
      if (tries < 10) { setTimeout(load, 1500); return; }
      setState('confirming', t('confirmWait'));
    })
    .catch((err) => setState('error', t('confirmFail', { msg: err.message })));
  load();
})();
