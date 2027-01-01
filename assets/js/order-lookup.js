/* PLANT MATTER — 주문 조회 (/order/) · 비회원도 (사장님 지시 2026-12)
   주문번호 + 주문할 때 입력한 이메일 또는 휴대폰 번호 → 결제 서버(shop-payment action=lookup)가 확인하고 주문 내용을 돌려줌
   (번호만으로는 주소 · 연락처가 보이고 취소도 되므로 확인 값을 함께 받음)
   발송 전이면 취소: 판매자 확인 전 = 바로 취소 · 확인 후 = 취소 요청 (마이페이지와 같은 규칙 · action=cancel 에 같은 확인 값)
   회원 주문은 조회만 되고 취소는 로그인해서 마이페이지에서
   주소 /order/?id=주문번호 로 오면 번호를 채워 둠 (주문 완료 화면 · 주문 메일의 '주문 조회' 버튼)
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요. */
(window.PM_PRODUCTS_READY || Promise.resolve()).then(() => {
  const PM = window.PM;
  const S = window.PM_SHOP;
  const form = document.querySelector('[data-olk-form]');
  if (!PM || !S || !form) return;
  const { t } = PM;
  const { esc, won } = S;
  const errEl = form.querySelector('[data-olk-err]');
  const out = document.querySelector('[data-olk-result]');
  const F = form.elements;
  const CANCEL_CODES = ['change', 'mistake', 'reorder', 'delay', 'other'];
  let order = null;
  let contact = '';
  let cxOpen = false;
  let myRv = null;   // 이 주문으로 쓴 리뷰 { 제품 id: 리뷰 } (reviews.js · 사장님 지시 2027-01-01) — 비회원 주문만 · 회원 주문은 마이페이지에서
  const rvHtml = (id) => { const b = window.PM_REVIEWS && order.status === 'delivered' && !order.member && !order.test ? window.PM_REVIEWS.btnHtml(id, myRv, true) : ''; return b ? `<span class="rv-item">${b}</span>` : ''; };
  const loadRv = async () => {
    const o = order;
    if (!window.PM_REVIEWS || !o || o.status !== 'delivered' || o.member || o.test) return;
    const m = await window.PM_REVIEWS.mine({ orderId: o.id, contact }).catch(() => null);
    if (m && order === o) { myRv = m; render(); }
  };

  const showErr = (msg) => { errEl.textContent = msg || ''; errEl.hidden = !msg; };
  const when = (iso) => { try { return new Date(iso).toLocaleString({ ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[PM.getLang()] || 'ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso || ''; } };
  const phoneFmt = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : d; };

  /* 취소: '' 못 함 · now 바로 취소 · request 취소 요청 · pending 요청 보내 둔 상태 (서버가 다시 판단함) */
  const cancelMode = (o) => {
    if (o.status === 'canceled' || o.status === 'shipped' || o.status === 'delivered') return '';
    if (o.cancel_requested_at) return 'pending';
    if (o.status === 'waiting') return 'now';
    if (o.status === 'paid') {
      if (o.cancel_rejected_at) return '';
      return o.confirmed_at || o.vbank_paid ? 'request' : 'now';
    }
    return '';
  };
  const cxInfo = (o, mode) => t(o.status === 'waiting' ? 'ordCxInfoWaiting' : mode === 'now' ? 'ordCxInfoNow' : o.vbank_paid ? 'ordCxInfoVa' : 'ordCxInfoReq');

  const render = () => {
    if (!order) { out.hidden = true; out.innerHTML = ''; return; }
    const o = order;
    const lang = PM.getLang();
    const items = (o.items || []).map((it) => {
      const p = S.find(it.id);
      const name = p ? S.nameOf(p, lang) : it.name;
      return `<li class="olk-item">
          ${p && p.image ? `<a class="olk-item__img" href="/product/?id=${encodeURIComponent(p.id)}"><img src="${esc(p.image)}" alt="" loading="lazy"></a>` : '<span class="olk-item__img"></span>'}
          <span class="olk-item__text"><span class="olk-item__name">${esc(name)}</span><span class="olk-item__meta">${esc(t('qty'))} ${esc(it.qty)} · ${esc(won(it.price * it.qty))}</span>${rvHtml(it.id)}</span>
        </li>`;
    }).join('');
    const va = o.pay_info && o.pay_info.virtualAccount;
    const track = S.trackUrl(o.courier, o.tracking_no);
    const s = o.ship || {};
    const mode = cancelMode(o);
    const row = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>` : '');
    let action = '';
    if (o.status === 'shipped' || o.status === 'delivered') {
      /* 에스크로: 받은 뒤 [구매 확정] 칸 (시안 B · shop.js escrowBox) — 회원 주문은 로그인해서 마이페이지에서 */
      const box = S.escrowBox(o);
      action = (box && o.member ? `<p class="olk-note olk-note--esc">${esc(t('escMember'))} <a href="/account/#orders">${esc(t('olkMemberLink'))}</a></p>` : box)
        + `<p class="olk-note">${esc(t('olkReturnNote'))} <a href="/guide/#refund">${esc(t('olkGuideLink'))}</a></p>`;
    } else if (mode === 'pending') {
      action = `<p class="olk-note is-req">${esc(t('ordCancelPending'))}</p>`;
    } else if (o.status === 'paid' && o.cancel_rejected_at) {
      action = `<p class="olk-note">${esc(t('ordCancelRejected'))}</p>`;
    } else if (mode && o.member) {
      action = `<p class="olk-note">${esc(t('olkMemberOrder'))} <a href="/account/#orders">${esc(t('olkMemberLink'))}</a></p>`;
    } else if (mode && !cxOpen) {
      action = `<button class="btn-line olk-cx__open" type="button" data-olk-cx>${esc(t(mode === 'now' ? 'ordCancelBtn' : 'ordCancelReqBtn'))}</button>`;
    } else if (mode && cxOpen) {
      action = `<form class="olk-cx" data-olk-cx-form novalidate>
          <p class="olk-cx__info">${esc(cxInfo(o, mode))}</p>
          <label class="olk-cx__f"><span>${esc(t('ordCxReason'))}</span>
            <span class="select"><select name="reason"><option value="">${esc(t('ordCxPick'))}</option>${CANCEL_CODES.map((c) => `<option value="${c}">${esc(t(`ordCxR_${c}`))}</option>`).join('')}</select><svg class="select__chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg></span></label>
          <label class="olk-cx__f"><span>${esc(t('ordCxNote'))}</span><textarea name="note" rows="3" maxlength="200"></textarea></label>
          <p class="co__err" data-olk-cx-err role="alert" hidden></p>
          <div class="olk-cx__btns">
            <button class="btn-buy" type="submit">${esc(t(mode === 'now' ? 'ordCxGoNow' : 'ordCxGoReq'))}</button>
            <button class="btn-line" type="button" data-olk-cx-close>${esc(t('olkBack'))}</button>
          </div>
        </form>`;
    }
    out.innerHTML = `<article class="olk-card">
        <header class="olk-card__head">
          <p class="olk-card__no"><span>${esc(t('olkId'))}</span> <b>${esc(o.id)}</b>${o.test ? ' <span class="ord__test">TEST</span>' : ''}</p>
          <span class="ord__st is-${esc(o.status)}">${esc(o.delivery === 'pickup' && o.status === 'delivered' ? t('ordSt_pickedUp') : t(`ordSt_${o.status}`))}</span>
        </header>
        <ul class="olk-items">${items}</ul>
        <dl class="olk-dl">
          ${row(t('olkDate'), esc(when(o.created_at)))}
          ${o.subtotal != null ? row(t('subtotal'), esc(won(o.subtotal))) : ''}
          ${o.shipping != null ? row(t('shipFee'), esc(o.shipping ? won(o.shipping) : t('free'))) : ''}
          ${o.points_used ? row(t('coPtsUsed'), `− ${esc(won(o.points_used))}`) : ''}
          ${row(t('ordTotal'), `<b>${esc(won(o.amount))}</b>`)}
          ${row(t('payMethod'), `${esc(o.method || '')}${o.escrow ? ` · ${esc(t('escTag'))}${S.escrowDone(o) ? `<br>${S.escrowDone(o)}` : ''}` : ''}`)}
          ${va ? row(t('olkVa'), `${esc(va.bank)} ${esc(va.accountNumber)}${va.holder ? ` (${esc(va.holder)})` : ''}${va.dueDate ? `<br><small>${esc(t('olkVaDue'))} ${esc(when(va.dueDate))}</small>` : ''}`) : ''}
          ${o.preorder && o.ship_from ? row(t('preTag'), esc(t('preShip', { date: S.dateText(o.ship_from, lang) }))) : ''}
          ${o.delivery === 'pickup'
            ? row(t('dlvTitle'), `${esc(t('viaPickup'))}${s.name ? ` · ${esc(s.name)} · ${esc(phoneFmt(s.phone))}` : ''}<br>${esc(S.config.pickup[lang] || S.config.pickup.ko)}<br><small>${esc(t('pickupNote'))}${s.memo ? `<br>${esc(s.memo)}` : ''}</small>`)
            : s.name ? row(t('olkShipTo'), `${esc(s.name)} · ${esc(phoneFmt(s.phone))}<br>(${esc(s.zip)}) ${esc(s.addr)} ${esc(s.addr2 || '')}${s.memo ? `<br><small>${esc(s.memo)}</small>` : ''}`) : ''}
          ${o.courier ? row(t('ordShipInfo'), `${esc(S.courierName(o.courier, lang))}${o.tracking_no ? ` ${esc(o.tracking_no)}` : ''}${track ? ` · <a href="${esc(track)}" target="_blank" rel="noopener">${esc(t('ordTrack'))}</a>` : ''}${!o.tracking_no && o.status === 'shipped' && o.courier !== 'direct' ? ` · ${esc(t('ordTrackSoon'))}` : ''}`) : ''}
        </dl>
        <div class="olk-act">${action}</div>
      </article>`;
    out.hidden = false;
  };

  const lookup = async (id, c, quiet) => {
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    let r;
    try { r = await S.payCall({ action: 'lookup', orderId: id, contact: c }); } catch (e) { r = { ok: false, data: { error: 'network' } }; }
    btn.disabled = false;
    if (!r.ok) {
      order = null; render();
      if (!quiet) showErr(t(r.data && r.data.error === 'not_found' ? 'olkNotFound' : r.data && r.data.error === 'invalid' ? 'olkInvalid' : 'ordLoadFail'));
      return false;
    }
    order = r.data.order;
    contact = c;
    cxOpen = false;
    myRv = null;
    showErr('');
    render();
    loadRv();
    return true;
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = F.orderId.value.trim().toUpperCase();
    const c = F.contact.value.trim();
    if (!id || !c) { showErr(t('olkInvalid')); (id ? F.contact : F.orderId).focus(); return; }
    F.orderId.value = id;
    if (await lookup(id, c)) out.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });
  out.addEventListener('click', (e) => {
    const g = e.target.closest('[data-esc-go]');
    if (g) { S.escrowOpen(g, contact); return; }
    const rv = e.target.closest('[data-rv-item]');
    if (rv) { const id = rv.dataset.rvItem; window.PM_REVIEWS.write({ productId: id, review: myRv[id] || null, orderedAt: order.created_at, guest: { orderId: order.id, contact }, done: (r) => { if (r) myRv[id] = r; else delete myRv[id]; render(); } }); return; }
    if (e.target.closest('[data-olk-cx]')) { cxOpen = true; render(); const sel = out.querySelector('select[name=reason]'); if (sel) sel.focus(); return; }
    if (e.target.closest('[data-olk-cx-close]')) { cxOpen = false; render(); }
  });
  out.addEventListener('change', (e) => {   // 사유를 고르면 '사유를 골라 주세요' 문구는 지움
    const f = e.target.closest('[data-olk-cx-form]');
    const err = f && f.querySelector('[data-olk-cx-err]');
    if (err && e.target.name === 'reason' && e.target.value) err.hidden = true;
  });
  out.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-olk-cx-form]');
    if (!f) return;
    e.preventDefault();
    const err = f.querySelector('[data-olk-cx-err]');
    const reason = f.elements.reason.value;
    if (!reason) { err.textContent = t('ordCxPickErr'); err.hidden = false; f.elements.reason.focus(); return; }
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    let r;
    try { r = await S.payCall({ action: 'cancel', orderId: order.id, contact, reason, note: f.elements.note.value.trim() }); } catch (x) { r = { ok: false, data: {} }; }
    if (!r.ok) {
      btn.disabled = false;
      const code = r.data && r.data.error;
      err.textContent = t(code === 'shipped' ? 'ordCancelShipped' : code === 'state' ? 'ordCancelState' : code === 'login' ? 'olkMemberOrder' : 'ordCancelFail');
      err.hidden = false;
      return;
    }
    PM.toast(t(r.data.result === 'requested' ? 'ordCancelReqDone' : 'ordCancelDone'));
    await lookup(order.id, contact, true);   // 바뀐 상태로 다시 그림
  });

  /* /order/?id=… 로 오면 주문번호를 채워 둠 */
  const qid = new URLSearchParams(location.search).get('id');
  if (qid && /^[A-Za-z0-9_-]{6,64}$/.test(qid)) { F.orderId.value = qid.toUpperCase(); F.contact.focus(); }
  S.escrowBack();   // 이니시스 구매 결정 창에서 돌아온 경우 (?esc=)
  PM.onLang(render);
});
