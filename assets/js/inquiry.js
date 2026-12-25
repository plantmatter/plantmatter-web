/* PLANT MATTER — 1:1 문의 (/inquiry/) · 사장님 지시 2026-12-10
   하단 고객서비스 '1:1 문의하기' · 마이페이지 고객센터 '1:1 문의' 에서 옴 (주소 끝 ?order=주문번호 면 주문번호를 채워 둠)
   ▸ 보내기: Edge Function 'wholesale-inquiry' (kind=support) — 내용 확인 · 1시간 5건 제한 · 표 support_inquiries 저장 · 운영자에게 메일
     로그인한 회원이면 로그인 토큰을 함께 보내 회원 문의로 저장 (이름 · 이메일은 회원 정보로 미리 채움)
   ▸ 회원: '내 문의 내역'에 내 문의와 답변 (본인 것만 — RLS · supabase/web34) · 비회원: 답변은 이메일로
     시안 C (사장님 지시 2026-12-25): 고객센터 제목 옆 '도움말 · 내 문의 내역' 글자 탭으로 같은 자리에서 바꿔 봄 (탭은 help.js)
     PC = 왼쪽 문의 목록(고른 줄 검정 + 점) · 오른쪽 그 문의의 내용과 답변 / 모바일 = 목록 → 누르면 내용 (‹ 목록으로)
     답변 대기 수는 hist.dataset.wait 로 help.js 에 알림 (탭 옆 '답변 대기 N')
   ▸ 답변: 마이페이지 › 관리자 › 이용자 관리 › 1:1 문의 (admin-users.js) — 저장하면 고객에게 답변 메일
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요. */
(() => {
  const PM = window.PM;
  const A = window.PM_AUTH;
  const FORM = window.PM_FORM;
  const root = document.querySelector('[data-inq]');
  if (!PM || !FORM || !root) return;
  const { t } = PM;
  const ENDPOINT = 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/wholesale-inquiry';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const form = root.querySelector('[data-inq-form]');
  const F = form.elements;
  const done = root.querySelector('[data-inq-done]');
  const doneText = root.querySelector('[data-inq-done-text]');
  const errBox = root.querySelector('[data-inq-err]');
  const sendBtn = root.querySelector('[data-inq-send]');
  const guestNote = root.querySelector('[data-inq-guest]');
  const hist = root.querySelector('[data-inq-history]');
  const listEl = root.querySelector('[data-inq-list]');
  const toHist = root.querySelector('[data-hc-to-hist]');
  const check = FORM.bind(form);
  const agree = FORM.bindAgree(form.querySelector('[data-agree-box]'));
  const FIELD_ERR = { topic: 'errRequired', title: 'errRequired', message: 'errRequired', name: 'errRequired', email: 'errEmail', phone: 'errPhone', orderId: 'errRequired' };
  let user = null;
  let rows = null;
  let failed = false;

  /* 주소 끝 ?order=… · ?topic=… 로 오면 채워 둠 (주문 조회 · 마이페이지 주문에서) */
  const qs = new URLSearchParams(location.search);
  const qOrder = (qs.get('order') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40);
  if (qOrder) { F.orderId.value = qOrder; if (!qs.get('topic')) F.topic.value = 'order'; }
  if (['order', 'shipping', 'return', 'product', 'member', 'etc'].includes(qs.get('topic'))) F.topic.value = qs.get('topic');
  /* ?product=상품 아이디 — 가격 문의 상품의 [1:1 문의하기]에서 옴 (product.js): 유형 '상품' + 제목 '가격 문의 — 상품 이름' */
  const qProduct = (qs.get('product') || '').slice(0, 80);
  if (qProduct) {
    F.topic.value = 'product';
    (window.PM_PRODUCTS_READY || Promise.resolve()).then(() => {
      const S = window.PM_SHOP; const p = S && S.find && S.find(qProduct);
      if (p && !F.title.value) F.title.value = `${t('inqAskTitle')} — ${S.nameOf(p, PM.getLang())}`.slice(0, 100);
    });
  }

  const showErr = (key) => { errBox.textContent = key ? t(key) : ''; errBox.hidden = !key; };

  /* 개인정보 동의 '보기' */
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view-toggle]');
    if (!b) return;
    const ps = [...b.closest('.agree__row').querySelectorAll('.agree__text')];
    const show = ps[0].hidden;
    ps.forEach((p) => { p.hidden = !show; });
    b.setAttribute('aria-expanded', String(show));
  });

  /* ---------- 내 문의 내역 (회원) ---------- */
  const when = (iso) => { try { return new Date(iso).toLocaleDateString({ ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[PM.getLang()] || 'ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { return ''; } };
  const answered = (r) => r.status !== 'open' && Boolean(r.answer);
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const BACK_SVG = '<svg viewBox="0 0 8 14" aria-hidden="true"><path d="M7 1L1 7l6 6"/></svg>';
  let sel = null;       // 고른 문의 (id)
  let detail = false;   // 모바일: 목록 대신 내용을 보는 중 (PC 는 늘 둘 다 보임)
  const askRow = (key) => `<div class="hc__ask inqv__ask"><span class="hc__ask-q">${esc(t(key))}</span><button class="btn-buy" type="button" data-hc-ask-topic="">${esc(t('footInquiry'))}</button></div>`;
  const detailHtml = (r) => {
    const order = r.order_id ? ` · ${esc(t('inqOrder').replace(/\s*[(（].*[)）]$/, ''))} ${esc(r.order_id)}` : '';
    return `<button class="inqv__back" type="button" data-inq-list-back>${BACK_SVG}<span>${esc(t('inqBackList'))}</span></button>
      <h3 class="inqv__h">${esc(r.title)}</h3>
      <p class="inqv__meta">${esc(t(`inqT_${r.topic}`))} · ${esc(when(r.created_at))}${order}</p>
      <p class="inqv__label">${esc(t('inqAsked'))}</p>
      <div class="inqv__text">${esc(r.message)}</div>
      ${answered(r)
        ? `<p class="inqv__label">${esc(t('inqAnswer'))} · ${esc(when(r.answered_at))}</p><div class="inqv__text is-answer">${esc(r.answer)}</div>`
        : `<p class="inqv__wait">${esc(t('inqWaitNote'))}</p>`}`;
  };
  const renderHist = () => {
    if (toHist) toHist.hidden = !user;
    if (!user) { hist.hidden = true; delete hist.dataset.wait; return; }
    hist.hidden = false;
    if (failed) { listEl.innerHTML = `<p class="inq-hist__msg">${esc(t('inqLoadFail'))}</p>`; return; }
    if (!rows) { listEl.innerHTML = `<p class="inq-hist__msg">${esc(t('loading'))}</p>`; return; }
    hist.dataset.wait = String(rows.filter((r) => !answered(r)).length);
    if (!rows.length) { listEl.innerHTML = `<div class="inqv is-empty">${askRow('inqEmpty')}</div>`; return; }
    if (!rows.some((r) => r.id === sel)) { sel = rows[0].id; detail = false; }
    const cur = rows.find((r) => r.id === sel);
    listEl.innerHTML = `<div class="inqv${detail ? ' is-detail' : ''}">
      <ul class="inqv__list">${rows.map((r) => {
        const on = r.id === sel;
        return `<li><button class="inqv__row${on ? ' is-on' : ''}" type="button" data-inq-pick="${esc(r.id)}"${on ? ' aria-current="true"' : ''}>
          <span class="inqv__st${answered(r) ? ' is-done' : ''}">${esc(t(answered(r) ? 'inqAnswered' : 'inqWaiting'))}</span><span class="inqv__date">${esc(when(r.created_at))}</span>
          <span class="inqv__title"><span>${esc(r.title)}</span></span>
        </button></li>`;
      }).join('')}</ul>
      <div class="inqv__detail" aria-live="polite">${detailHtml(cur)}</div>
      ${askRow('inqMoreQ')}
    </div>`;
  };
  /* 목록 줄을 누르면 그 문의 (PC: 오른쪽 내용만 바뀜 · 모바일: 목록 대신 내용) · ‹ 목록으로 */
  listEl.addEventListener('click', (e) => {
    const pickBtn = e.target.closest('[data-inq-pick]');
    const back = e.target.closest('[data-inq-list-back]');
    if (!pickBtn && !back) return;
    if (pickBtn) { sel = pickBtn.dataset.inqPick; detail = true; } else detail = false;
    renderHist();
    const box = listEl.querySelector('.inqv');
    if (!box) return;
    const stacked = getComputedStyle(box).display !== 'grid';   // 모바일 = 목록과 내용이 번갈아 보임
    if (stacked) {   // 칸 맨 위가 화면 밖이면 거기로
      const gnb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gnb-h')) || 0;
      const top = hist.getBoundingClientRect().top - gnb - 16;
      if (top < 0) window.scrollBy({ top, behavior: calm() ? 'auto' : 'smooth' });
    }
    const row = box.querySelector(`[data-inq-pick="${CSS.escape(sel)}"]`);
    const focusEl = pickBtn && stacked ? box.querySelector('[data-inq-list-back]') : row;
    if (focusEl) focusEl.focus({ preventScroll: true });
    const shown = pickBtn ? box.querySelector('.inqv__detail') : box.querySelector('.inqv__list');
    if (shown && shown.animate && !calm()) shown.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2, .7, .2, 1)' });
  });
  const loadHist = async () => {
    if (!user || !A || !A.client || !A.client()) return;
    const { data, error } = await A.client().from('support_inquiries')
      .select('id, created_at, topic, order_id, title, message, status, answer, answered_at')
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(100);   // 관리자는 모든 문의가 읽히므로 user_id 로 꼭 거름
    failed = Boolean(error);
    rows = error ? null : data || [];
    renderHist();
  };
  PM.onLang(renderHist);

  /* 회원이면 이름 · 이메일을 미리 채우고 내역을 보여 줌 */
  const setUser = async (u) => {
    user = u || null;
    guestNote.hidden = Boolean(user);
    if (user) {
      if (!F.email.value) F.email.value = user.email || '';
      try {
        const { data } = await A.client().from('shop_customers').select('name, phone').eq('id', user.id).maybeSingle();
        if (data) {
          if (!F.name.value && data.name) F.name.value = data.name;
          if (!F.phone.value && data.phone) F.phone.value = data.phone;
        }
      } catch (e) { /* 그대로 */ }
      rows = null;
      renderHist();
      loadHist();
    } else {
      renderHist();
    }
  };
  if (A && A.ready) A.ready.then(setUser).catch(() => setUser(null)); else setUser(null);

  /* ---------- 보내기 ---------- */
  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    showErr('');
    const okAgree = agree.ok();
    const okFields = check.validate();
    if (!okFields || !okAgree) return;
    const body = new FormData(form);
    body.set('kind', 'support');
    body.set('consent', 'yes');
    body.set('lang', PM.getLang());
    const headers = {};
    const token = user && A && A.accessToken ? await A.accessToken() : null;
    if (token) headers.Authorization = `Bearer ${token}`;
    sending = true;
    sendBtn.disabled = true;
    sendBtn.textContent = t('wsSending');
    try {
      const res = await fetch(ENDPOINT, { method: 'POST', body, headers });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        F.topic.value = '';
        F.orderId.value = '';
        F.title.value = '';
        F.message.value = '';
        form.querySelectorAll('[data-agree]').forEach((c) => { c.checked = false; });
        form.querySelectorAll('.agree__text').forEach((p) => { p.hidden = true; });
        doneText.textContent = t(user ? 'inqDoneMember' : 'inqDoneText');
        doneText.dataset.i18n = user ? 'inqDoneMember' : 'inqDoneText';
        form.hidden = true;
        done.hidden = false;
        done.focus({ preventScroll: true });
        done.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (user) { sel = null; loadHist(); }   // 새 문의(맨 위)를 고른 채로
        return;
      }
      if (data.error === 'invalid') {
        let first = null;
        (data.fields || []).forEach((name) => {
          if (name === 'consent') { agree.ok(); return; }
          const el = F[name];
          if (!el || !el.closest) return;
          check.setErr(el, FIELD_ERR[name] || 'errRequired');
          first = first || el;
        });
        if (first) first.focus();
        showErr('wsErrInvalid');
      } else if (data.error === 'rate') showErr('wsErrRate');
      else if (data.error === 'setup') showErr('wsErrSetup');
      else showErr('wsErrServer');
    } catch (err) {
      showErr('wsErrNetwork');
    } finally {
      sending = false;
      sendBtn.disabled = false;
      sendBtn.textContent = t('inqSend');
    }
  });
  root.querySelector('[data-inq-again]').addEventListener('click', () => {
    done.hidden = true;
    form.hidden = false;
    F.topic.focus();
  });
})();
