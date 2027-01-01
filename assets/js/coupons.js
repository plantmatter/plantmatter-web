/* PLANT MATTER — 쿠폰 (손님 쪽 · 사장님 지시 2027-01-01 '쇼핑 정보에 쿠폰 탭을 만들자')
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요.
   ▸ 마이페이지 › 쇼핑정보 › 적립금 · 쿠폰 (#perks) = 시안 C '요약 카드형' (사장님 지시 2027-01-02) → 쿠폰 카드를 누르면 쿠폰 칸
   ▸ 쿠폰 칸 (#coupons) = 시안 B '쿠폰 카드형': 코드 등록(둥근 칸) → [사용 가능 · 지난 쿠폰] → 쿠폰 카드 → 쿠폰 사용 안내(눌러서 펼침)
     코드 칸은 탭 위 (사장님 지시 2027-01-02 '위에 탭이랑 구분이 쉽지 않아' · 시안 A) — 탭을 바꿔도 그대로 보임
   ▸ 결제 화면의 쿠폰 칸(checkout.js)도 여기 함수로 이름 · 금액 · 할인 금액을 구함
   규칙: 회원만 · 한 주문에 한 장 · 적립금과 함께 · 발송 전 취소하면 돌려줌 — 표 · 함수는 supabase/web53 (할인 금액은 서버가 다시 계산)
   만들기 · 중단은 마이페이지 › 관리자 › 이용자 관리 › 쿠폰 (admin-coupons.js) */
(() => {
  const PM = window.PM;
  const S = window.PM_SHOP;
  if (!PM || !S) return;
  const { t } = PM;
  const { esc } = S;
  const SOON = 7;   // 며칠 남으면 주황 'N일 남음'

  const money = (n) => t('cpnWon', { n: Number(n).toLocaleString('ko-KR') });   // 쿠폰은 적립금처럼 어느 언어에서도 원화
  const ymd = (d) => String(d || '').slice(0, 10).replace(/-/g, '.');
  const nameOf = (c) => { const l = PM.getLang(); return (l === 'en' && c.name_en) || (l === 'ja' && c.name_ja) || c.name; };
  /* 카드 맨 위 큰 글씨: 5,000원 할인 · 10% 할인 · 무료 배송 */
  const valueHtml = (c) => (c.kind === 'ship' ? esc(t('cpnShip')) : `${esc(c.kind === 'percent' ? `${c.value}%` : money(c.value))} <small>${esc(t('cpnOff'))}</small>`);
  const valueText = (c) => (c.kind === 'ship' ? t('cpnShip') : `${c.kind === 'percent' ? `${c.value}%` : money(c.value)} ${t('cpnOff')}`);
  /* 조건 한 줄: 모든 상품 · 30,000원 이상 구매 시 · 최대 10,000원 (점에서만 줄이 바뀌게) */
  const condHtml = (c) => [t(`cpnT_${c.target}`), c.min_order ? t('cpnMin', { amount: money(c.min_order) }) : '', c.max_off ? t('cpnMax', { amount: money(c.max_off) }) : '']
    .filter(Boolean).map((x, i) => `<span>${i ? '· ' : ''}${esc(x)}</span>`).join(' ');
  const untilText = (c) => (c.ends_on ? t('cpnUntil', { date: ymd(c.ends_on) }) : t('cpnNoEnd'));
  const leftText = (c) => (c.left == null || c.left > SOON ? '' : c.left <= 0 ? t('cpnToday') : t(c.left === 1 ? 'cpnLeft1' : 'cpnLeft', { n: c.left }));

  /* 이 주문의 할인 금액 — DB private.coupon_off 와 같게. why: 쓸 수 없는 까닭 (min · target · ship) */
  const offOf = (c, lines, shipping) => {
    const hit = (p) => c.target === 'all' || (c.target === 'plant') === Boolean(p.category);
    const base = lines.filter((l) => hit(l.p)).reduce((s, l) => s + l.p.price * l.qty, 0);
    if (base <= 0) return { off: 0, why: 'target' };
    if (base < c.min_order) return { off: 0, why: 'min', more: c.min_order - base };
    if (c.kind === 'ship') return shipping > 0 ? { off: shipping } : { off: 0, why: 'ship' };
    return { off: c.kind === 'percent' ? Math.min(Math.floor((base * c.value) / 100), c.max_off || base) : Math.min(c.value, base) };
  };

  const client = () => { const A = window.PM_AUTH; return A && A.client ? A.client() : null; };
  /* 내 쿠폰 모두 (쓸 수 있는 것 · 지난 것) — 못 읽으면 null */
  const mine = async () => {
    const c = client();
    if (!c) return null;
    try {
      const { data, error } = await c.rpc('my_coupons');
      if (error) throw error;
      return Array.isArray(data) ? data : [];
    } catch (err) { console.error(err); return null; }
  };

  /* 코드 등록 칸 — 쿠폰 칸과 '적립금 · 쿠폰' 첫 화면이 같이 씀 · done = 등록된 뒤 할 일 */
  const CODE_HTML = `<form class="cpn-code" data-cpn-form novalidate><input name="code" type="text" maxlength="30" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done"><button type="submit"></button></form>
      <p class="cpn-err" data-cpn-err role="alert" hidden></p>`;
  const codeForm = (form, errEl, done) => {
    const input = form.elements.code;
    const btn = form.querySelector('button');
    const showErr = (k) => { errEl.textContent = k ? t(k) : ''; errEl.hidden = !k; };
    form.addEventListener('input', () => showErr(''));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = input.value.trim();
      if (!code) { input.focus(); return; }
      btn.disabled = true;
      let r = null;
      try { const { data, error } = await client().rpc('coupon_register', { p_code: code }); if (error) throw error; r = data; } catch (err) { console.error(err); }
      btn.disabled = false;
      if (!r || !r.ok) { showErr(r && ['code', 'have', 'soon', 'ended', 'rate', 'login'].includes(r.error) ? `cpnErr_${r.error}` : 'cpnErr_fail'); input.focus(); return; }
      showErr('');
      input.value = '';
      input.blur();
      PM.toast(t('cpnAdded'));
      done();
    });
    return { showErr, label: () => { input.placeholder = t('cpnCode'); input.setAttribute('aria-label', t('cpnCode')); btn.textContent = t('cpnAdd'); } };
  };

  /* ---------- 마이페이지 '적립금 · 쿠폰' 첫 화면의 쿠폰 카드 (시안 C): 장수 + 기한이 가까운 두 장 · 코드 등록 ---------- */
  const brief = (box) => {
    if (!box) return () => {};
    const nEl = box.querySelector('[data-perk-n]');
    const rowsEl = box.querySelector('[data-perk-cpn]');
    const codeBox = box.querySelector('[data-perk-code]');
    codeBox.innerHTML = CODE_HTML;
    let list;          // undefined 불러오는 중 · null 실패 · 쓸 수 있는 쿠폰 (기한이 가까운 것부터 — my_coupons 순서)
    let who = '';
    const row = (c) => { const left = leftText(c); return `<span class="perk__r"><span>${esc(valueText(c))}</span>${left ? `<em>${esc(left)}</em>` : `<span>${esc(untilText(c))}</span>`}</span>`; };
    const render = () => {
      nEl.textContent = list ? t('perkCount', { n: list.length }) : list === null ? '–' : '…';
      rowsEl.innerHTML = list === undefined ? '' : list && list.length ? list.slice(0, 2).map(row).join('') : `<span class="perk__r">${esc(t(list ? 'cpnEmpty' : 'cpnLoadFail'))}</span>`;
      code.label();
    };
    const load = async () => {
      const u = window.PM_AUTH && window.PM_AUTH.user();
      if (!u) return;
      if (who !== u.id || !list) { who = u.id; list = undefined; code.showErr(''); render(); }
      const next = await mine();
      if (next || !list) { list = next && next.filter((c) => c.state === 'ready'); render(); }
    };
    const code = codeForm(codeBox.querySelector('form'), codeBox.querySelector('[data-cpn-err]'), load);
    PM.onLang(render);
    render();
    return load;
  };

  /* ---------- 마이페이지 쿠폰 칸 ---------- */
  const panel = (box) => {
    if (!box) return () => {};
    let list;          // undefined 불러오는 중 · null 실패
    let view = 'ready';
    const arrow = '<svg viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg>';
    box.innerHTML = `
      ${CODE_HTML}
      <div class="cpn-tabs" role="group" data-cpn-tabs></div>
      <div data-cpn-list></div>
      <details class="cpn-rules"><summary><span data-cpn-rh></span>${arrow}</summary><ul></ul></details>`;
    const q = (s) => box.querySelector(s);
    const form = q('[data-cpn-form]');
    const errEl = q('[data-cpn-err]');
    const card = (c) => {
      const past = c.state !== 'ready';
      const foot = c.state === 'used' ? t('cpnUsed', { date: ymd(new Date(new Date(c.used_at).getTime() + 9 * 3600e3).toISOString()) }) : c.state === 'expired' ? t('cpnExpired') : c.state === 'stopped' ? t('cpnStopped') : '';
      const left = past ? '' : leftText(c);
      return `<li class="cpn-card${past ? ' is-past' : ''}"><p class="cpn-v">${valueHtml(c)}</p><p class="cpn-nm">${esc(nameOf(c))}</p><p class="cpn-sm">${condHtml(c)}</p><p class="cpn-ft"><span>${esc(past ? foot : untilText(c))}</span>${left ? `<em>${esc(left)}</em>` : ''}</p></li>`;
    };
    const tabsEl = q('[data-cpn-tabs]');
    const listEl = q('[data-cpn-list]');
    const rowsOf = (k) => (list || []).filter((c) => (c.state === 'ready') === (k === 'ready'));
    const renderList = () => {
      const rows = rowsOf(view);
      listEl.innerHTML = list === undefined ? `<p class="cpn-none">${esc(t('loading'))}</p>` : list === null ? `<p class="cpn-none">${esc(t('cpnLoadFail'))}</p>`
        : rows.length ? `<ul class="cpn-cards">${rows.map(card).join('')}</ul>` : `<p class="cpn-none">${esc(t(view === 'ready' ? 'cpnEmpty' : 'cpnPastEmpty'))}</p>`;
    };
    const render = () => {
      const tab = (k, key, n) => `<button type="button" data-cpn-view="${k}" aria-pressed="${view === k}">${esc(t(key))}${list ? ` <i>${n}</i>` : ''}</button>`;
      tabsEl.setAttribute('aria-label', t('cpnTitle'));
      tabsEl.innerHTML = tab('ready', 'cpnReady', rowsOf('ready').length) + tab('past', 'cpnPast', rowsOf('past').length);
      code.label();
      renderList();
      q('[data-cpn-rh]').textContent = t('cpnRules');
      q('.cpn-rules ul').innerHTML = [1, 2, 3, 4, 5, 6, 7].map((n) => `<li>${esc(t(`cpnRule${n}`))}</li>`).join('');
    };
    /* 탭을 바꾸면 목록이 옆으로 넘어감 (layout.js PM_SLIDE — 사이트의 다른 탭과 같은 거리 · 시간 · 곡선 · 사장님 지시 2027-01-02)
       밑줄은 누른 탭으로 미끄러지고, 장수가 달라 목록 높이가 바뀌면 아래 '쿠폰 사용 안내'도 툭 튀지 않고 따라옴 · '동작 줄이기' 설정이면 바로 바뀜 */
    const MOVE = { duration: 560, easing: 'cubic-bezier(.22, 1, .36, 1)' };
    let grow = null;
    const go = (next) => {
      if (next === view) return;
      const btn = (k) => tabsEl.querySelector(`[data-cpn-view="${k}"]`);
      const from = btn(view);
      const to = btn(next);
      const move = Boolean(to.animate && from.offsetWidth && to.offsetWidth) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      view = next;
      from.setAttribute('aria-pressed', 'false');
      to.setAttribute('aria-pressed', 'true');
      if (move) to.animate([{ transform: `translateX(${from.offsetLeft - to.offsetLeft}px) scaleX(${from.offsetWidth / to.offsetWidth})` }, { transform: 'none' }], { ...MOVE, pseudoElement: '::after' });
      const swap = () => {
        const h0 = listEl.offsetHeight;
        renderList();
        if (!move) return;
        if (grow) grow.cancel();
        const h1 = listEl.offsetHeight;
        if (h0 === h1) return;
        listEl.classList.add('is-moving');
        const a = listEl.animate([{ height: `${h0}px` }, { height: `${h1}px` }], MOVE);
        grow = a;
        a.onfinish = a.oncancel = () => { if (grow === a) { grow = null; listEl.classList.remove('is-moving'); } };
      };
      if (window.PM_SLIDE) window.PM_SLIDE([listEl], [listEl], next === 'past' ? 1 : -1, swap); else swap();
    };
    let who = '';
    /* 칸을 열 때마다 다시 읽음 (주문 취소로 돌아온 쿠폰 등) — 이미 보이던 목록은 그대로 둔 채 · 다른 계정이면 비우고 */
    const load = async () => {
      const u = window.PM_AUTH && window.PM_AUTH.user();
      if (!u) return;
      if (who !== u.id || !list) { who = u.id; list = undefined; view = 'ready'; render(); }
      const next = await mine();
      if (next || !list) { list = next; render(); }
    };
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-cpn-view]'); if (b && b.dataset.cpnView !== view) { code.showErr(''); go(b.dataset.cpnView); } });
    const code = codeForm(form, errEl, async () => {
      const next = await mine();   // 목록은 그대로 둔 채 새 쿠폰만 더해지게
      if (next) list = next;
      render();
      go('ready');                 // '지난 쿠폰'을 보던 중이어도 방금 등록한 쿠폰이 보이게
    });
    PM.onLang(render);
    render();
    return load;
  };

  window.PM_COUPON = { mine, offOf, nameOf, valueHtml, valueText, untilText, money, panel, brief };
})();
