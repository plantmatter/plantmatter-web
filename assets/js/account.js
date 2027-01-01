/* PLANT MATTER — 계정 페이지
   /account/         로그인 ↔ 마이페이지(회원 정보 · 기본 배송지 · 비밀번호 변경 · 주문 내역 · 로그아웃)
   /account/signup/  회원가입 (이메일 · 비밀번호 · 이름 · 휴대폰 · 기본 배송지 · 약관 동의 → 메일로 받은 코드 입력)
   /account/reset/   비밀번호 찾기 (메일로 받은 코드 + 새 비밀번호)
   가입 확인과 비밀번호 찾기는 앱과 같이 메일로 받은 6자리 코드를 씁니다.
   로그인 처리는 assets/js/auth.js, 입력 검사는 assets/js/form.js 에 있습니다.
   /account/?next=/checkout/… 처럼 next 를 붙이면 로그인 후 그 페이지로 돌아갑니다. */
(() => {
  const PM = window.PM;
  const A = window.PM_AUTH;
  const FORM = window.PM_FORM;
  if (!PM || !FORM) return;
  const { t } = PM;

  const root = document.querySelector('[data-account]');
  const page = root.dataset.account;
  const views = [...root.querySelectorAll('[data-view]')];
  const setTitle = () => {
    const v = views.find((x) => !x.hidden);
    const h = v && v.querySelector('h1');
    if (h) document.title = `${h.textContent} — PLANT MATTER`;
  };
  const show = (name) => {
    views.forEach((v) => { v.hidden = v.dataset.view !== name; });
    setTitle();
  };
  PM.onLang(setTitle);

  const showErr = (form, err) => {
    const box = form.querySelector('[data-err]');
    if (!box) return;
    let text = '';
    if (err) {
      const key = typeof err === 'string' ? err : (A && A.errorKey(err));
      text = key ? t(key) : String((err && err.message) || err);
    }
    box.textContent = text;
    box.hidden = !text;
  };
  const busy = (form, on) => { const b = form.querySelector('[type=submit]'); if (b) b.disabled = on; };
  const nextUrl = () => {
    const n = new URLSearchParams(location.search).get('next');
    return n && /^\/(?!\/)/.test(n) ? n : null;   // 이 사이트 안의 주소만
  };
  const val = (form, name) => (form.elements[name] ? form.elements[name].value.trim() : '');
  /* 로그인 정보 저장 (시안 C · 사장님 지시 2026-12-22): 이 기기에는 이메일만 기억 (localStorage pm-login-id)
     비밀번호는 사이트가 저장하지 않고 브라우저 비밀번호 저장(Chrome · Safari 키체인)에 맡김 — 로그인 뒤 storeCredential 이 저장을 요청 */
  const SAVED_KEY = 'pm-login-id';
  const savedId = () => { try { return localStorage.getItem(SAVED_KEY) || ''; } catch (e) { return ''; } };
  const setSavedId = (v) => { try { if (v) localStorage.setItem(SAVED_KEY, v); else localStorage.removeItem(SAVED_KEY); } catch (e) { /* 저장소를 못 쓰면 저장 없이 */ } };
  const maskId = (v) => { const [l, d] = String(v || '').split('@'); return d ? `${l.slice(0, Math.min(4, Math.ceil(l.length / 2)))}***@${d}` : String(v || ''); };
  const storeCredential = (id, password) => {
    try {
      if (!window.PasswordCredential || !navigator.credentials || !navigator.credentials.store) return Promise.resolve();
      return Promise.race([navigator.credentials.store(new window.PasswordCredential({ id, password })).catch(() => {}), new Promise((r) => setTimeout(r, 800))]);
    } catch (e) { return Promise.resolve(); }
  };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  /* '코드 다시 받기': 너무 자주 보내지 않도록 60초 동안 잠금 */
  const resendButton = (btn, send) => btn.addEventListener('click', async () => {
    btn.disabled = true;
    try { await send(); PM.toast(t('codeSent')); } catch (err) { PM.toast(t(A.errorKey(err) || 'errNetwork')); }
    setTimeout(() => { btn.disabled = false; }, 60000);
  });

  /* ---------- 네이버 · 카카오 · 구글 (사장님 지시 2027-01-02 · 시안 A '아래에 버튼 세 개') ----------
     로그인 화면은 [로그인] 아래 · 회원가입 화면은 맨 위 · 누를 수 있는지는 shop.js socialState (정식 오픈 전에는 흐리게 잠김)
     로고 모양 · 색은 세 회사 규정대로 — 카카오 #FEE500 + 검은 말풍선 · 구글 흰 바탕 + 네 색 G · 네이버 #03C75A + 흰 N */
  const SOC_ICON = {
    naver: '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="#fff" d="M13.6 10.7 6.2 0H0v20h6.4V9.3L13.8 20H20V0h-6.4z"/></svg>',
    kakao: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#000" d="M12 3C6.48 3 2 6.54 2 10.9c0 2.82 1.87 5.29 4.69 6.69-.15.53-.97 3.42-1 3.64 0 0-.02.17.09.23.11.07.24.02.24.02.32-.04 3.66-2.4 4.24-2.8.56.08 1.14.12 1.74.12 5.52 0 10-3.54 10-7.9S17.52 3 12 3z"/></svg>',
    google: '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  };
  const setupSocial = (form) => {
    const box = root.querySelector('[data-social]');
    if (!box || !window.PM_SHOP || !PM_SHOP.socialState) return;
    const join = box.dataset.social === 'join';
    const list = Object.keys(SOC_ICON).map((p) => [p, PM_SHOP.socialState(p)]).filter(([, s]) => s !== 'off');
    box.hidden = !list.length;
    if (!list.length) return;
    const wait = list.filter(([, s]) => s === 'soon').map(([p]) => p);   // 흐리게 잠긴 곳
    const soon = wait.length === list.length;
    const draw = () => {
      const line = `<p class="soc-or"><span>${esc(t(join ? 'socOrMail' : 'socOr'))}</span></p>`;
      const note = soon ? t('socSoon') : wait.length ? t('socSoonSome', { names: wait.map((p) => t(`socName_${p}`)).join(' · ') }) : '';
      const btns = `<div class="soc">${list.map(([p, s]) => `<button class="soc__b is-${p}${s === 'soon' ? ' is-soon' : ''}" type="button" data-soc="${p}"${s === 'soon' ? ' disabled' : ''}>${SOC_ICON[p]}<span>${esc(t(`${join ? 'socJoin' : 'socLogin'}_${p}`))}</span></button>`).join('')}</div>${note ? `<p class="soc-note">${esc(note)}</p>` : ''}`;
      box.innerHTML = join ? btns + line : line + btns;
    };
    draw();
    PM.onLang(draw);
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-soc]');
      if (!b || b.disabled) return;
      showErr(form, null);
      const all = [...box.querySelectorAll('[data-soc]:not(.is-soon)')];
      all.forEach((x) => { x.disabled = true; });
      const n = nextUrl();
      try {
        await A.socialStart(b.dataset.soc, `${location.origin}${location.pathname.replace(/signup\/$/, '')}?sns=${b.dataset.soc}${n ? `&next=${encodeURIComponent(n)}` : ''}`);
      } catch (err) {
        showErr(form, A.errorKey(err) || 'errSocial');
        all.forEach((x) => { x.disabled = false; });
      }
    });
    window.addEventListener('pageshow', (e) => { if (e.persisted) box.querySelectorAll('[data-soc]:not(.is-soon)').forEach((x) => { x.disabled = false; }); });   // 로그인하다 '뒤로' 왔을 때
  };
  /* 그 회사에서 돌아온 주소(?sns=…&code=… 또는 error=…)를 읽고 주소창은 바로 정리 (새로고침해도 다시 처리하지 않게) */
  const socialBack = () => {
    const g = A.googleBack();   // 구글은 우리 주소로 바로 돌아옴 (#id_token=…)
    if (g) return g;
    const q = new URLSearchParams(location.search);
    if (!q.get('sns')) return null;
    const h = new URLSearchParams(location.hash.slice(1));
    const r = { from: q.get('sns'), code: q.get('code'), error: q.get('error') || h.get('error'), errorCode: q.get('error_code') || h.get('error_code') || '', text: q.get('error_description') || h.get('error_description') || '' };
    ['sns', 'code', 'state', 'error', 'error_code', 'error_description'].forEach((k) => q.delete(k));
    history.replaceState(null, '', location.pathname + (q.toString() ? `?${q}` : ''));
    return r;
  };

  /* 약관 '보기' 펼치기 */
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view-toggle]');
    if (!b) return;
    const ps = [...b.closest('.agree__row').querySelectorAll('.agree__text')];   // 요약 + (있으면) 전문 링크
    const show = ps[0].hidden;
    ps.forEach((p) => { p.hidden = !show; });
    b.setAttribute('aria-expanded', String(show));
  });

  /* 로그인 서버(라이브러리)를 못 불러온 경우 */
  if (!A || !A.available()) {
    show(page === 'home' ? 'login' : views.find((v) => v.dataset.view !== 'loading').dataset.view);
    root.querySelectorAll('form').forEach((f) => showErr(f, 'errNetwork'));
    return;
  }

  /* ---------- 가입 확인 코드 입력 (회원가입 · 로그인 화면 공통: [data-view="verify"]) ---------- */
  const setupVerify = (onDone) => {
    const view = root.querySelector('[data-view="verify"]');
    const form = view.querySelector('[data-verify]');
    const text = view.querySelector('[data-verify-text]');
    const check = FORM.bind(form);
    let email = '';
    const setText = () => { text.textContent = t('verifyText', { email }); };
    PM.onLang(() => { if (email) setText(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showErr(form, null);
      if (!check.validate()) return;
      busy(form, true);
      try {
        await A.verifySignup(email, val(form, 'code'));
        PM.toast(t('welcome'));
        await onDone();
      } catch (err) {
        showErr(form, err);
      } finally {
        busy(form, false);
      }
    });
    resendButton(view.querySelector('[data-resend]'), () => A.resendSignup(email));
    return {
      open(address) {
        email = address;
        form.reset();
        check.clear();
        showErr(form, null);
        setText();
        show('verify');
        window.scrollTo(0, 0);
        form.elements.code.focus();
      },
    };
  };

  /* ---------- /account/ : 로그인 · 마이페이지 ---------- */
  const home = () => {
    const loginForm = root.querySelector('[data-login]');
    const infoForm = root.querySelector('[data-info]');
    const pwForm = root.querySelector('[data-pw]');
    const helloEl = root.querySelector('[data-hello]');
    const firstBox = infoForm.querySelector('[data-first-agree]');
    const loginCheck = FORM.bind(loginForm);
    const infoCheck = FORM.bind(infoForm);
    const pwCheck = FORM.bind(pwForm);
    const firstAgree = FORM.bindAgree(firstBox);
    let customer = null;

    /* 이름 변경 제한: 처음 정한 이름은 제외, 2번까지는 바로, 그 뒤로는 마지막 변경 후 60일 (서버에서도 막음 — supabase/web02) */
    const NAME_FREE = 2;
    const NAME_WAIT_DAYS = 60;
    const nameInput = infoForm.elements.name;
    const nameHint = infoForm.querySelector('[data-name-hint]');
    const fmtDate = (d) => d.toLocaleDateString({ ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[PM.getLang()] || 'ko-KR',
      { year: 'numeric', month: 'long', day: 'numeric' });
    const nameLockedUntil = () => {
      if (!customer || !customer.name) return null;
      const n = customer.name_change_count || 0;
      if (n < NAME_FREE || !customer.name_changed_at) return null;
      const until = new Date(new Date(customer.name_changed_at).getTime() + NAME_WAIT_DAYS * 86400000);
      return until > new Date() ? until : null;
    };
    const updateNameHint = () => {
      const saved = (customer && customer.name) || '';
      const n = (customer && customer.name_change_count) || 0;
      const until = nameLockedUntil();
      nameInput.readOnly = Boolean(until);
      let text = t('nameRule');
      let warn = false;
      if (until) {
        text = t('nameLocked', { date: fmtDate(until) });
      } else if (saved) {
        const editing = nameInput.value.trim() !== saved;
        if (editing && n + 1 >= NAME_FREE) { text = t('nameWarn'); warn = true; }   // 이번에 바꾸면 60일 기다려야 함
        else if (!editing && n < NAME_FREE) text = t('nameLeft', { n: NAME_FREE - n });
      }
      nameHint.textContent = text;
      nameHint.classList.toggle('is-warn', warn);
    };
    nameInput.addEventListener('input', updateNameHint);
    PM.onLang(updateNameHint);
    const showText = (form, text) => {
      const box = form.querySelector('[data-err]');
      box.textContent = text;
      box.hidden = !text;
    };

    /* ---------- 마이페이지 (탬버린즈처럼): 왼쪽 메뉴 → 오른쪽에 한 칸씩 · 주소 끝 #orders · #info · #address · #password ----------
       PC: 메뉴와 칸이 나란히, 아무것도 안 고르면 주문/배송 · 모바일: 메뉴 목록이 먼저, 고르면 그 칸만 ('‹ 마이페이지' 로 돌아감) */
    const myEl = root.querySelector('[data-view="my"]');
    const panels = [...myEl.querySelectorAll('[data-my-panel]')];
    const WIDE = window.PM_GALLERY === 'stack';   // PC 사이트 (layout.js)
    const panelHooks = {};   // 칸이 보일 때 할 일 (재입고 알림 = 본 것으로 표시)
    const PARENT = { points: 'perks', coupons: 'perks' };   // '적립금 · 쿠폰' 첫 화면의 카드를 눌러 들어가는 칸 (시안 C · 사장님 지시 2027-01-02)
    const goPanel = (name) => {
      const cur = panels.some((x) => x.dataset.myPanel === name) ? name : WIDE ? 'orders' : '';
      myEl.classList.toggle('is-menu', !cur);
      panels.forEach((x) => { x.hidden = x.dataset.myPanel !== cur; });
      myEl.classList.toggle('is-sub', Boolean(PARENT[cur]));   // '‹ 마이페이지' 대신 그 칸 안의 '‹ 적립금 · 쿠폰'
      myEl.querySelectorAll('.my-nav [data-my-go]').forEach((a) => {
        const on = a.dataset.myGo === (PARENT[cur] || cur);
        a.classList.toggle('is-active', on);
        if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      });
      if (panelHooks[cur]) panelHooks[cur]();
      return cur;
    };
    /* 칸을 바꿀 때 부드럽게 — 제품 상세에서 옆 식물로 넘어갈 때와 같은 느낌 (사장님 지시 2026-12):
       나가는 칸은 살짝 밀리며 사라지고(0.2초), 새 칸은 반대쪽에서 미끄러져 들어옴 (style.css .my-out · .my-in)
       방향 --my-dir: 메뉴에서 아래쪽 칸으로 가면 1 (오른쪽에서 들어옴) · 위쪽 칸 · 모바일에서 메뉴로 돌아가면 -1 */
    const navOrder = ['', ...new Set([...myEl.querySelectorAll('.my-nav [data-my-go]')].map((a) => a.dataset.myGo))]
      .flatMap((x) => [x, ...Object.keys(PARENT).filter((k) => PARENT[k] === x)]);
    const curName = () => (myEl.classList.contains('is-menu') ? '' : ((panels.find((x) => !x.hidden) || {}).dataset || {}).myPanel || '');
    const shownEl = () => (myEl.classList.contains('is-menu') ? myEl.querySelector('.my-nav') : panels.find((x) => !x.hidden)) || null;
    const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let swapT = 0;
    let swapN = 0;
    const showPanel = (name, animate, after) => {
      const target = panels.some((x) => x.dataset.myPanel === name) ? name : WIDE ? 'orders' : '';
      const from = curName();
      const outEl = shownEl();
      const n = ++swapN;
      clearTimeout(swapT);
      const swap = () => { goPanel(name); if (after) after(); };
      if (!animate || calm() || myEl.hidden || target === from || !outEl) {
        myEl.querySelectorAll('.my-out, .my-in').forEach((x) => x.classList.remove('my-out', 'my-in'));
        swap();
        return target;
      }
      myEl.style.setProperty('--my-dir', navOrder.indexOf(target) >= navOrder.indexOf(from) ? '1' : '-1');
      outEl.classList.remove('my-in');
      outEl.classList.add('my-out');
      swapT = setTimeout(() => {
        if (n !== swapN) return;
        outEl.classList.remove('my-out');
        swap();
        const inEl = shownEl();
        if (!inEl) return;
        inEl.classList.add('my-in');   // 들어올 쪽에 먼저 놓고
        void inEl.offsetWidth;
        inEl.classList.remove('my-in');   // → 제자리로 (transition)
      }, 200);
      return target;
    };
    const toTop = () => {
      window.scrollTo(0, 0);
      myEl.scrollTop = 0;   // PC: 마이페이지 칸이 따로 스크롤되므로 맨 위로
    };
    const openPanel = (name, push = true, animate = true) => {
      const from = curName();
      const cur = showPanel(name, animate, toTop);
      const url = cur ? `#${cur}` : location.pathname + location.search;
      if (push) history.pushState({ my: 1, from }, '', url); else history.replaceState(history.state, '', url);
    };
    myEl.addEventListener('click', (e) => {
      const a = e.target.closest('[data-my-go]');
      if (a) { e.preventDefault(); if (a.dataset.myGo !== location.hash.slice(1)) openPanel(a.dataset.myGo); return; }
      if (e.target.closest('[data-my-back]')) {
        const up = PARENT[curName()] || '';   // 한 단계 위 — 바로 그 화면에서 왔으면 뒤로, 주소로 바로 왔으면 새로 엶
        if (history.state && history.state.my && history.state.from === up) history.back(); else openPanel(up);
      }
    });
    window.addEventListener('popstate', () => { if (!myEl.hidden) showPanel(location.hash.slice(1), true, toTop); });
    const setOpen = (sec, open) => { if (open) openPanel(sec.dataset.myPanel); };   // 그 칸으로 이동 (회원 정보를 먼저 저장해야 할 때 등)

    /* ---------- 배송지: 기본 배송지(회원 정보에 저장, 받는 분 = 회원) + 추가 배송지 2곳(서버에서도 2곳 제한 — supabase/web03) ---------- */
    const ADDR_MAX = 2;
    const addrTitle = (el) => el.querySelector('[data-addr-form-title]');
    const extraFields = root.querySelector('[data-addr-extra-fields]');
    const book = root.querySelector('[data-addr-book]');
    const listEl = book.querySelector('[data-addr-list]');
    const addBtn = book.querySelector('[data-addr-add]');
    const addrForm = book.querySelector('[data-addr-form]');
    const addrCheck = FORM.bind(addrForm);
    let addresses = [];
    let editing = null;          // null · 'default'(기본 배송지) · 'new' · 추가 배송지 id
    let bookError = '';
    const renderBook = () => {
      if (bookError) {
        listEl.innerHTML = `<li class="addr-empty">${esc(t(bookError))}</li>`;
        addBtn.hidden = true;
        return;
      }
      /* 주소록 = 시안 A '정돈형' + 초록 '● 기본 배송지' (사장님 지시 2026-12-22 · 시안 C 카드형에서 바꿈): 상자 없이 줄로 나눔
         제목 = 배송지 이름(없으면 기본 배송지 · 추가 배송지 N) → '받는 분 · 연락처' 한 줄 / '우편번호 주소, 상세 주소' 한 줄 · 오른쪽 위 수정 · 삭제
         기본 배송지도 배송지 이름 · 받는 분 · 연락처를 따로 가짐 (supabase/web25 · 연락처를 비워 두면 회원 휴대폰 번호) */
      const c = customer;
      const tel = (v) => { const x = String(v || '').replace(/\D/g, ''); return x.length === 11 ? `${x.slice(0, 3)}-${x.slice(3, 7)}-${x.slice(7)}` : x.length === 10 ? `${x.slice(0, 3)}-${x.slice(3, 6)}-${x.slice(6)}` : x; };
      const body = (name, phone, x) => {
        const who = [name, tel(phone)].filter(Boolean).join(' · ');
        return `<div class="addr-item__text">${who ? `<p>${esc(who)}</p>` : ''}<p>${x.zip ? `<span class="addr-item__zip">${esc(x.zip)}</span>` : ''}${esc([x.addr, x.addr2].filter(Boolean).join(', '))}</p></div>`;
      };
      /* 제목 줄 = 배송지 이름 · '● 기본 배송지' · 오른쪽 끝 수정 · 삭제 — 한 줄의 같은 기준선에 (브라우저마다 줄 높이가 달라도 글자 아래끝이 맞음) */
      const head = (title, isDef, act) => `<div class="addr-item__head"><b class="addr-item__name">${esc(title)}</b>${isDef && title !== t('addrDefault') ? `<span class="addr-item__def">${esc(t('addrDefault'))}</span>` : ''}<span class="addr-item__act">${act}</span></div>`;
      const btn = (attr, key) => `<button class="link-btn" type="button" ${attr}>${esc(t(key))}</button>`;
      const def = c && c.addr
        ? `<li class="addr-item is-default" data-id="default">
          ${head(c.ship_label || t('addrDefault'), true, btn('data-addr-edit', 'addrEdit'))}
          ${body(c.ship_name, c.ship_phone || c.phone, c)}
        </li>`
        : `<li class="addr-item is-default is-empty" data-id="default">
          ${head(t('addrDefault'), true, btn('data-addr-edit', 'addrRegister'))}
          <div class="addr-item__text"><p>${esc(t('addrDefaultEmpty'))}</p></div>
        </li>`;
      listEl.innerHTML = def + addresses.map((a, i) => `<li class="addr-item" data-id="${esc(a.id)}">
          ${head(a.label || t('addrNoLabel', { n: i + 1 }), false, btn('data-addr-edit', 'addrEdit') + btn('data-addr-del', 'addrDelete'))}
          ${body(a.name, a.phone, a)}
        </li>`).join('');
      addBtn.hidden = addresses.length >= ADDR_MAX || editing !== null;
    };
    const loadBook = async () => {
      bookError = '';
      try { addresses = await A.listAddresses(); } catch (err) { addresses = []; bookError = A.errorKey(err) || 'errNetwork'; }
      renderBook();
    };
    /* 배송지 추가 · 수정 = 시안 C '양식만 보기' (사장님 지시 2026-12-22 '다른 배송지 추가 시 구분이 모호해'):
       양식을 여는 동안 목록 · 안내 · 추가 버튼을 숨기고(book.is-editing) 위에 '‹ 주소록으로 돌아가기' — 저장 · 취소 · 돌아가기면 다시 목록 */
    /* 목록 ↔ 양식 전환 움직임 = 마이페이지 칸을 바꿀 때와 같음 (사장님 지시 2026-12-23 '전환시 애니메이션'):
       '주소록' 제목 아래 내용만 — 나가는 쪽은 살짝 밀리며 사라지고(.2초) 새 쪽은 반대편에서 들어옴 · dir 1 = 양식으로, -1 = 목록으로 · 움직임 줄이기 설정이면 바로 */
    let addrSwapT = 0;
    let addrSwapFn = null;
    const addrSwap = (dir, fn) => {
      const pad = book.querySelector('.my__pad');
      if (addrSwapFn) { clearTimeout(addrSwapT); const f = addrSwapFn; addrSwapFn = null; f(); }   // 앞의 전환이 남았으면 먼저 끝냄
      if (!pad || calm() || book.hidden) { if (pad) pad.classList.remove('my-out', 'my-in'); fn(); return; }
      pad.style.setProperty('--my-dir', String(dir));
      pad.classList.remove('my-in');
      pad.classList.add('my-out');
      addrSwapFn = fn;
      addrSwapT = setTimeout(() => {
        addrSwapFn = null;
        pad.classList.remove('my-out');
        fn();
        pad.classList.add('my-in');   // 들어올 쪽에 먼저 놓고
        void pad.offsetWidth;
        pad.classList.remove('my-in');   // → 제자리로 (transition)
      }, 200);
    };
    /* 닫기 = 쓰던 내용은 버림 ('주소록으로 돌아가기' = 작성 취소 · 사장님 지시 2026-12-23 · 아래 [취소] 버튼은 없앰) · animate: 돌아가기 · 저장 뒤에만 움직임 */
    const closeAddrForm = (animate) => {
      const was = editing !== null;
      editing = null;
      const done = () => {
        addrForm.reset();
        addrCheck.clear();
        showErr(addrForm, null);
        addrForm.hidden = true;
        book.classList.remove('is-editing');
        renderBook();
        if (was) toTop();
      };
      if (animate === true && was) addrSwap(-1, done); else done();
    };
    const openAddrForm = (a) => {
      if (a === 'default' && !customer) {   // 기본 배송지는 회원 정보(동의 포함)를 먼저 저장해야 함
        PM.toast(t('saveInfoFirst'));
        setOpen(infoForm, true);
        return;
      }
      editing = a === 'default' ? 'default' : a ? a.id : 'new';
      addrForm.reset();
      addrCheck.clear();
      showErr(addrForm, null);
      const F = addrForm.elements;
      extraFields.hidden = false;   // 기본 배송지도 배송지 이름 · 받는 분 · 연락처를 고칠 수 있음 (사장님 지시 2026-12)
      if (editing === 'default') {
        const c = customer;
        Object.entries({ label: c.ship_label, name: c.ship_name, phone: c.ship_phone || c.phone, zip: c.zip, addr: c.addr, addr2: c.addr2 })
          .forEach(([k, v]) => { F[k].value = v || ''; });
      } else if (a) ['label', 'name', 'phone', 'zip', 'addr', 'addr2'].forEach((k) => { F[k].value = a[k] || ''; });
      addrTitle(book).textContent = t(editing === 'default' ? 'addrDefault' : editing === 'new' ? 'addrNewTitle' : 'addrEditTitle');
      addrSwap(1, () => {
        addrForm.hidden = false;
        book.classList.add('is-editing');
        renderBook();
        toTop();
        F.label.focus({ preventScroll: true });
      });
    };
    addBtn.addEventListener('click', () => openAddrForm(null));
    addrForm.querySelector('[data-addr-back]').addEventListener('click', () => closeAddrForm(true));
    listEl.addEventListener('click', async (e) => {
      const item = e.target.closest('.addr-item');
      if (!item) return;
      if (item.dataset.id === 'default') { if (e.target.closest('[data-addr-edit]')) openAddrForm('default'); return; }
      const a = addresses.find((x) => String(x.id) === item.dataset.id);
      if (!a) return;
      if (e.target.closest('[data-addr-edit]')) { openAddrForm(a); return; }
      const del = e.target.closest('[data-addr-del]');
      if (!del) return;
      if (!del.dataset.armed) {   // 한 번 더 눌러야 삭제
        del.dataset.armed = '1';
        del.textContent = t('addrDeleteConfirm');
        del.classList.add('is-armed');
        setTimeout(() => { if (del.isConnected) { delete del.dataset.armed; del.textContent = t('addrDelete'); del.classList.remove('is-armed'); } }, 3500);
        return;
      }
      del.disabled = true;
      try {
        await A.deleteAddress(a.id);
        if (editing === a.id) closeAddrForm();
        await loadBook();
        PM.toast(t('addrDeleted'));
      } catch (err) {
        PM.toast(t(A.errorKey(err) || 'errNetwork'));
        del.disabled = false;
      }
    });
    addrForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      showErr(addrForm, null);
      if (!addrCheck.validate()) return;
      const F = addrForm.elements;
      const data = { label: F.label.value, name: F.name.value, phone: F.phone.value, zip: F.zip.value, addr: F.addr.value, addr2: F.addr2.value };
      busy(addrForm, true);
      try {
        if (editing === 'default') {
          await A.saveDefaultAddress(data);   // 회원 아이디 · 휴대폰 번호는 그대로 (supabase/web25)
          customer = await A.getCustomer();
        } else if (editing === 'new') await A.addAddress(data);
        else await A.updateAddress(editing, data);
        closeAddrForm(true);
        await loadBook();
        PM.toast(t('addrSaved'));
      } catch (err) {
        showErr(addrForm, err);
      } finally {
        busy(addrForm, false);
      }
    });
    PM.onLang(renderBook);

    const setHello = () => {
      const n = customer && customer.name;   // 아이디 (이름·주민등록번호는 받지 않음)
      helloEl.textContent = n ? t('hello', { name: n }) : t('helloNoName');
    };
    PM.onLang(setHello);

    /* 관리자 계정이면 왼쪽 메뉴 맨 아래 '관리자' 묶음: 이용자 관리(#users · admin-users.js) · 주문 관리(#sales · admin-orders.js) · 매출 관리(/admin/sales/) · 페이지 관리(/admin/)
       관리자로 로그인한 기기는 방문 통계에서 빼도록 표시 (layout.js 가 pm-no-visit 를 보면 방문을 세지 않음) */
    /* PC: 마이페이지 칸(.my)은 창 높이만큼이지만, 왼쪽 메뉴가 그보다 길면(관리자 묶음 · 낮은 창) 메뉴 길이만큼 늘려
       메뉴 아래쪽이 칸 밖으로 잘리거나 바닥글에 가려지지 않게 (style.css .my min-height: var(--my-nav-h)) */
    if (WIDE && window.ResizeObserver) {
      const navEl = myEl.querySelector('.my-nav');
      if (navEl) new ResizeObserver(() => myEl.style.setProperty('--my-nav-h', `${Math.ceil(navEl.getBoundingClientRect().height)}px`)).observe(navEl);
    }
    const showAdminLink = async () => {
      const group = myEl.querySelector('[data-admin-group]');
      const ok = A.isAdmin ? await A.isAdmin() : false;
      if (group) group.hidden = !ok;
      if (ok) { try { localStorage.setItem('pm-no-visit', '1'); } catch (e) { /* 없음 */ } }
      document.dispatchEvent(new CustomEvent('pm:admin', { detail: ok }));   // admin-users.js · admin-orders.js
    };
    /* ---------- 주문내역/배송현황 (마이페이지 맨 위) ----------
       배송 현황 표: 입금 대기 › 결제 완료 › 배송 중 › 배송 완료 — 단계별 건수를 점 · 선으로 이은 줄 (네이버 주문처럼) · 누르면 그 단계 주문만, 한 번 더 누르면 전체
       주문 목록: PC 는 표 (주문일자 · 상품 정보 · 수량 · 상품 금액 · 주문 상태)
                  모바일은 같은 표를 줄인 모양 (시안 A · 사장님 지시 2026-12-18): 칸 제목 '상품 정보 · 수량 · 상품 금액' + 주문마다 윗줄(주문일자 · 주문번호 · 상태) · 아랫줄(결제 금액 · 버튼)
       내 주문만 읽음 (supabase/web10 RLS — 관리자는 모든 주문이 읽히므로 user_id 로 꼭 거름) · 배송 완료(delivered): supabase/web19
       결제를 시작만 하고 끝내지 않은 주문(pending · reserved · failed)은 보이지 않음
       주문 취소 (네이버 주문처럼 · supabase/web22 · 결제 서버 shop-payment action=cancel):
         관리자 결제 확인 전 → '주문 취소' (바로 취소 · 환불) · 결제 확인 후 / 입금 끝난 가상계좌 → '취소 요청' (관리자가 수락해야 취소)
         배송 중 · 배송 완료 → 버튼 없음 (취소할 수 없음) */
    const loadOrders = (() => {
      const ords = root.querySelector('.ords');
      const board = ords && ords.querySelector('[data-ord-board]');
      if (!board) return () => {};   // 예전 페이지(주문 칸 없음)와 섞여도 나머지 마이페이지는 그대로 동작
      const bar = ords.querySelector('[data-ord-bar]');
      const ordList = ords.querySelector('[data-ord-list]');
      const ordEmpty = ords.querySelector('[data-ord-empty]');
      const ordMsg = ords.querySelector('[data-ord-msg]');
      const PC = window.PM_GALLERY === 'stack';   // PC 사이트 (layout.js) — 표 · 모바일은 줄인 표 (mobileHtml)
      const SHOWN = ['waiting', 'paid', 'shipped', 'delivered', 'canceled'];
      const STEPS = ['waiting', 'paid', 'shipped', 'delivered'];
      const PAST = ['delivered', 'canceled'];   // '지난 주문' — 나머지(입금 대기 · 결제 완료 · 배송 중)는 '진행 중인 주문'
      let orders = null;   // null: 아직 읽는 중 · 실패
      let view = 'all';
      const ymd = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
      const when = (iso) => { try { return new Date(iso).toLocaleString({ ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[PM.getLang()] || 'ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return iso; } };
      const won = (n) => (window.PM_SHOP ? window.PM_SHOP.won(n) : `₩ ${Number(n).toLocaleString('ko-KR')}`);
      const itemsOf = (o) => (Array.isArray(o.items) && o.items.length ? o.items : [{ id: '', name: o.id, qty: 1, price: o.amount }]).map((it) => {
        const S = window.PM_SHOP;
        const p = S && it.id && S.find(it.id);
        const qty = Number(it.qty) || 1;
        return { id: it.id || '', name: p ? S.nameOf(p, PM.getLang()) : it.name, href: p ? `/product/?id=${encodeURIComponent(p.id)}` : '', img: p ? p.image : '', qty, sum: (Number(it.price) || 0) * qty };
      });
      const thumb = (x) => {
        const img = x.img ? `<img src="${esc(x.img)}" alt="" width="750" height="1000" loading="lazy">` : '';
        return x.href ? `<a class="ord__img" href="${x.href}" tabindex="-1" aria-hidden="true">${img}</a>` : `<span class="ord__img">${img}</span>`;
      };
      const nameText = (x) => (window.PM_SHOP && window.PM_SHOP.nameHtml ? window.PM_SHOP.nameHtml(x.name) : esc(x.name));   // 이름 끝 '(from …)' 는 한 덩어리 (shop.js nameHtml)
      const nameHtml = (x) => `<span class="ord__name">${x.href ? `<a href="${x.href}">${nameText(x)}</a>` : nameText(x)}</span>`;
      /* 상태 + 방문 수령 · 프리오더 표시 (supabase/web35) — 방문 수령을 받아 가면 '수령 완료' */
      const stOnly = (o) => {
        const label = o.delivery === 'pickup' && o.status === 'delivered' ? t('ordSt_pickedUp') : t(`ordSt_${o.status}`);
        return `<span class="ord__st is-${esc(o.status)}">${esc(label)}</span>`;
      };
      const tagsHtml = (o) => {
        const S = window.PM_SHOP;
        const tags = [
          o.preorder && o.ship_from && S && !['delivered', 'canceled'].includes(o.status) ? t('preCard', { date: S.dateText(o.ship_from, PM.getLang(), true) }) : '',
          o.delivery === 'pickup' ? t('viaPickup') : '',
        ].filter(Boolean);
        return tags.map((x) => `<span class="ord__note ord__note--tag">${esc(x)}</span>`).join('');
      };
      const stHtml = (o) => stOnly(o) + tagsHtml(o);
      /* 받은 제품(식물 제외) 옆 [리뷰 쓰기] · 이미 썼으면 [내 리뷰] (reviews.js · 사장님 지시 2027-01-01) — 내 리뷰를 읽은 뒤에 나타남 */
      let myRv = null;
      let rvTest = false;   // 관리자 계정은 테스트 주문에도 (써 보기용 · 적립금은 supabase/web52 review_test_ok 가 켜져 있을 때만 · 사장님 지시 2027-01-01 · 서버 shop-reviews memberOrder 도 같게)
      const rvOk = (o) => o.status === 'delivered' && (!o.test || rvTest);
      const rvHtml = (o, x) => { const b = window.PM_REVIEWS && rvOk(o) && x.id ? window.PM_REVIEWS.btnHtml(x.id, myRv) : ''; return b ? `<span class="rv-item" data-rv-at="${esc(o.created_at)}"${o.test ? ' data-rv-test' : ''}>${b}</span>` : ''; };
      const loadRv = async () => {
        const got = (orders || []).filter((o) => o.status === 'delivered');
        if (!window.PM_REVIEWS || !got.length) return;
        if (got.some((o) => o.test)) { try { rvTest = A.isAdmin ? !!(await A.isAdmin()) : false; } catch (e) { rvTest = false; } }
        if (!got.some(rvOk)) return;
        try { myRv = await window.PM_REVIEWS.mine(); } catch (e) { console.warn(e); }
        if (myRv) render();
      };
      const receipt = (o) => (o.receipt_url && /^https:\/\//.test(o.receipt_url) ? `<a class="ord__receipt" href="${esc(o.receipt_url)}" target="_blank" rel="noopener">${esc(t('receiptView'))}</a>` : '');
      const bank = (o) => {
        const va = o.status === 'waiting' && o.pay_info && o.pay_info.virtualAccount;
        return va ? `${esc(t('vaAccount'))}: ${esc(va.bank)} ${esc(va.accountNumber)}${va.dueDate ? ` · ${esc(t('vaDue'))} ${esc(when(va.dueDate))}` : ''}` : '';
      };
      /* 배송 중 · 배송 완료: 택배사 · 송장번호 · [배송 조회] (supabase/web23 · 택배사 목록은 shop.js 의 COURIERS)
         송장번호를 아직 안 넣었으면 '송장번호는 곧 알려 드립니다' (사장님 지시 2026-12-17 · 자동 배송 추적은 하지 않음) */
      const track = (o) => {
        const S = window.PM_SHOP;
        if (!S || !(o.status === 'shipped' || o.status === 'delivered') || !(o.courier || o.tracking_no)) return '';
        const url = S.trackUrl(o.courier, o.tracking_no);
        const soon = !o.tracking_no && o.status === 'shipped' && o.courier !== 'direct' ? ` · ${esc(t('ordTrackSoon'))}` : '';
        return `${esc(t('ordShipInfo'))}: ${esc(S.courierName(o.courier, PM.getLang()))}${o.tracking_no ? ` ${esc(o.tracking_no)}` : ''}${url ? ` · <a class="ord__track" href="${esc(url)}" target="_blank" rel="noopener">${esc(t('ordTrack'))}</a>` : ''}${soon}`;
      };
      const test = (o) => (o.test ? '<span class="ord__test">TEST</span>' : '');
      /* 취소: '' (못 함) · now (바로 취소) · request (취소 요청) · pending (요청을 보내 둔 상태) — 서버(shop-payment)가 다시 판단함 */
      const vaPaid = (o) => o.status === 'paid' && !!(o.pay_info && o.pay_info.virtualAccount);
      const cancelMode = (o) => {
        if (o.status !== 'paid' && o.status !== 'waiting') return '';
        if (o.cancel_requested_at) return 'pending';
        return o.status === 'waiting' || (!o.confirmed_at && !vaPaid(o)) ? 'now' : 'request';
      };
      const note = (o) => {
        const m = cancelMode(o);
        const k = m === 'pending' ? 'ordCancelPending' : o.status !== 'paid' ? '' : o.cancel_rejected_at ? 'ordCancelRejected' : o.confirmed_at ? 'ordPreparing' : '';
        return k ? `<span class="ord__note${m === 'pending' ? ' is-req' : ''}">${esc(t(k))}</span>` : '';
      };
      const cancelBtn = (o) => {
        const m = cancelMode(o);
        return m === 'now' || m === 'request' ? `<button class="ord__cancel" type="button" data-ord-cancel="${esc(o.id)}">${esc(t(m === 'now' ? 'ordCancelBtn' : 'ordCancelReqBtn'))}</button>` : '';
      };

      /* PC: 표 — 한 주문의 상품이 여러 개면 주문일자 · 주문 상태 칸을 세로로 합침 · 입금 계좌는 그 주문 아래 한 줄 (맨 앞 칸부터 · 사이 줄 없음) */
      const tableHtml = (rows) => `<div class="ord-scroll"><table class="ord-table">
        <colgroup><col class="ord-table__c1"><col><col class="ord-table__c3"><col class="ord-table__c4"><col class="ord-table__c5"></colgroup>
        <thead><tr><th>${esc(t('ordColDate'))}</th><th>${esc(t('ordColItem'))}</th><th>${esc(t('ordColQty'))}</th><th>${esc(t('ordColPrice'))}</th><th>${esc(t('ordColStatus'))}</th></tr></thead>
        ${rows.map((o) => {
          const items = itemsOf(o);
          const n = items.length;
          const b = bank(o) || track(o);
          return `<tbody class="ord-table__order${b ? ' has-bank' : ''}">${items.map((x, i) => `<tr>
            ${i ? '' : `<td class="ord-table__date" rowspan="${n}"><b>${esc(ymd(o.created_at))}</b><span>${esc(o.id)}</span>${test(o)}</td>`}
            <td class="ord-table__item">${thumb(x)}<div class="ord-table__nm">${nameHtml(x)}${rvHtml(o, x)}</div></td>
            <td class="ord-table__qty">${x.qty}</td>
            <td class="ord-table__price">${esc(won(x.sum))}</td>
            ${i ? '' : `<td class="ord-table__st" rowspan="${n}">${stHtml(o)}${note(o)}<span class="ord-table__sum">${esc(t('ordTotal'))} ${esc(won(o.amount))}${o.coupon_off ? `<small>${esc(t('ordCpn', { amount: won(o.coupon_off) }))}</small>` : ''}${o.points_used ? `<small>${esc(t('ordPts', { amount: won(o.points_used) }))}</small>` : ''}</span>${receipt(o)}${cancelBtn(o)}</td>`}
          </tr>`).join('')}${b ? `<tr class="ord-table__bank"><td colspan="5">${b}</td></tr>` : ''}</tbody>`;   // 입금 계좌 · 배송 정보: 맨 앞 칸부터 · 위 상품 줄과 구분선 없이
        }).join('')}
      </table></div>`;

      /* 모바일: 시안 B — 여백형 (사장님 지시 2026-12-18 · 탬버린즈 · 이솝 느낌) — 칸 제목 · 굵은 선 없이 주문마다
         윗줄 = 주문일자 · 주문번호 · TEST · 상태 (+ 프리오더 · 방문 수령 · 발송 준비 중 등 작은 글씨) → 상품(사진 · 이름 · 수량 · 금액)
         → 결제 금액(배송비 · 적립금) · 영수증 · 취소 버튼 → 입금 계좌 · 배송 정보 (style.css .ordb) */
      const mobileHtml = (rows) => `<div class="ordb">${rows.map((o) => {
        const b = bank(o) || track(o);
        const notes = tagsHtml(o) + note(o);
        const extra = [o.shipping ? `${esc(t('shipFee'))} ${esc(won(o.shipping))}` : '', o.coupon_off ? esc(t('ordCpn', { amount: won(o.coupon_off) })) : '', o.points_used ? esc(t('ordPts', { amount: won(o.points_used) })) : ''].filter(Boolean).map((x, i, a) => `<span>${x}${i < a.length - 1 ? ' ·' : ''}</span>`).join(' ');
        return `<div class="ordb__ord">
          <div class="ordb__top"><span class="ordb__date">${esc(ymd(o.created_at))}</span><span class="ordb__no">${esc(o.id)}</span>${test(o)}${stOnly(o)}</div>
          ${notes ? `<div class="ordb__notes">${notes}</div>` : ''}
          ${itemsOf(o).map((x) => `<div class="ordb__it">${thumb(x)}<div class="ordb__txt">${nameHtml(x)}<small>${esc(t('ordColQty'))} ${x.qty}</small><small class="ordb__pr">${esc(won(x.sum))}</small>${rvHtml(o, x)}</div></div>`).join('')}
          <div class="ordb__foot"><span class="ordb__sum">${esc(t('ordTotal'))} ${esc(won(o.amount))}${extra ? `<small>${extra}</small>` : ''}</span><span class="ordb__act">${receipt(o)}${cancelBtn(o)}</span></div>
          ${b ? `<p class="ordb__info">${b}</p>` : ''}
        </div>`;
      }).join('')}</div>`;
      const listHtml = (rs) => (PC ? tableHtml(rs) : mobileHtml(rs));

      const render = () => {
        const list = orders || [];
        const count = (st) => list.filter((o) => o.status === st).length;
        if (!PC) {
          /* 모바일 (시안 B): 위에 [전체 · 진행 중인 주문 · 지난 주문] 탭 + 건수 — 단계 표 대신 · 고른 탭의 주문만 */
          const tabs = [['all', 'ordAll', list], ['now', 'ordGroupNow', list.filter((o) => !PAST.includes(o.status))], ['past', 'ordGroupPast', list.filter((o) => PAST.includes(o.status))]];
          const cur = tabs.find((x) => x[0] === view) || tabs[0];
          board.innerHTML = tabs.map((x) => `<button class="my-tab" type="button" data-ord-view="${x[0]}" aria-pressed="${x === cur}">${esc(t(x[1]))}${orders === null ? '' : ` <span>${x[2].length}</span>`}</button>`).join('');
          if (orders === null) return;
          ordMsg.hidden = true;
          const none = !list.length;
          ordEmpty.hidden = !none;
          bar.hidden = true;
          bar.innerHTML = '';
          ordList.hidden = none;
          ordList.innerHTML = none ? '' : !cur[2].length ? `<p class="ords__none">${esc(t('ordNoneHere'))}</p>` : mobileHtml(cur[2]);
          return;
        }
        /* 단계마다 건수 · 점 · 단계 이름 — 점끼리 선으로 이어짐 (주문이 있는 단계의 점은 검게) */
        board.innerHTML = STEPS.map((st) => `<button class="ord-board__cell${view === st ? ' is-active' : ''}${orders && !count(st) ? ' is-zero' : ''}" type="button" data-ord-view="${st}" aria-pressed="${view === st}">
            <span class="ord-board__n">${orders === null ? '–' : count(st)}</span><span class="ord-board__track" aria-hidden="true"><i></i></span><span class="ord-board__label">${esc(t(`ordSt_${st}`))}</span></button>`).join('');
        if (orders === null) return;
        ordMsg.hidden = true;
        const none = !list.length;
        ordEmpty.hidden = !none;   // 주문이 하나도 없을 때만 '구매 내역이 없습니다' + 쇼핑하러 가기
        bar.hidden = none;
        ordList.hidden = none;
        if (none) { bar.innerHTML = ''; ordList.innerHTML = ''; return; }
        const rows = list.filter((o) => view === 'all' || o.status === view);
        const countHtml = (label, n) => `<p class="ords__count">${esc(label)} <b>${esc(t('ordCount', { n }))}</b></p>`;
        const links = view !== 'all' ? `<p class="ords__links"><button type="button" data-ord-view="all">${esc(t('ordShowAll'))}</button></p>` : '';   // 단계를 골랐을 때만 '전체 보기' (취소 완료는 '지난 주문'에 이미 보여서 따로 링크 없음)
        if (view === 'all') {
          /* 전체: '진행 중인 주문'(입금 대기 · 결제 완료 · 배송 중)과 '지난 주문'(배송 완료 · 취소 완료)을 나눠 보여 줌 (사장님 지시 2026-12) */
          const groups = [['ordGroupNow', rows.filter((o) => !PAST.includes(o.status))], ['ordGroupPast', rows.filter((o) => PAST.includes(o.status))]].filter((g) => g[1].length);
          bar.innerHTML = countHtml(t(groups[0][0]), groups[0][1].length) + links;
          ordList.innerHTML = groups.map((g, i) => `${i ? `<div class="ords__bar ords__bar--sub">${countHtml(t(g[0]), g[1].length)}</div>` : ''}${listHtml(g[1])}`).join('');
          return;
        }
        bar.innerHTML = countHtml(t(`ordSt_${view}`), rows.length) + links;
        ordList.innerHTML = !rows.length ? `<p class="ords__none">${esc(t('ordNoneHere'))}</p>` : listHtml(rows);
      };
      /* 취소 창 — 사유를 고르고 '주문 취소하기' / '취소 요청하기' */
      let dlg = null;
      let cur = null;
      const CX_REASONS = ['change', 'mistake', 'reorder', 'delay', 'other'];
      const dialog = () => {
        if (dlg) return dlg;
        dlg = document.createElement('dialog');
        dlg.className = 'ocx';
        dlg.setAttribute('aria-labelledby', 'ocx-title');
        dlg.innerHTML = `<form class="ocx__box" novalidate>
          <p class="ocx__title" id="ocx-title"></p>
          <div class="ocx__order"></div>
          <p class="ocx__info"></p>
          <div class="field"><label for="ocx-reason"></label><div class="select"><select id="ocx-reason" name="reason"></select>
            <svg class="select__chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg></div></div>
          <div class="field"><label for="ocx-note"></label><textarea id="ocx-note" name="note" rows="3" maxlength="200"></textarea></div>
          <p class="field__err ocx__err" aria-live="polite"></p>
          <div class="ocx__btns"><button class="btn-line" type="button" data-ocx-close></button><button class="btn-buy" type="submit" data-ocx-go></button></div>
        </form>`;
        document.body.appendChild(dlg);
        const form = dlg.querySelector('form');
        const err = dlg.querySelector('.ocx__err');
        dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-ocx-close]')) dlg.close(); });   // 바깥 · 닫기
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (!cur) return;
          const F = form.elements;
          if (!F.reason.value) { err.textContent = t('ordCxPickErr'); F.reason.focus(); return; }
          const go = dlg.querySelector('[data-ocx-go]');
          go.disabled = true;
          err.textContent = '';
          let r = { ok: false, data: {} };
          try {
            r = await window.PM_SHOP.payCall({ action: 'cancel', orderId: cur.id, reason: F.reason.value, note: F.note.value.trim() }, await A.accessToken());
          } catch (x) { console.error(x); }
          go.disabled = false;
          if (r.ok) {
            dlg.close();
            PM.toast(t(r.data.result === 'requested' ? 'ordCancelReqDone' : 'ordCancelDone'));
            loadOrders();
            return;
          }
          const code = r.data && r.data.error;
          err.textContent = t(code === 'shipped' ? 'ordCancelShipped' : code === 'state' || code === 'not_found' ? 'ordCancelState' : 'ordCancelFail');
          if (code === 'shipped' || code === 'state') loadOrders();   // 상태가 바뀌었으면 목록도 새로
        });
        return dlg;
      };
      const openCancel = (o) => {
        const d = dialog();
        cur = o;
        const m = cancelMode(o);
        const F = d.querySelector('form').elements;
        d.querySelector('.ocx__title').textContent = t(m === 'now' ? 'ordCancelBtn' : 'ordCancelReqBtn');
        const items = itemsOf(o);
        d.querySelector('.ocx__order').innerHTML = `<p class="ocx__no">${esc(o.id)}</p><p class="ocx__name">${esc(items[0].name)}${items.length > 1 ? ` ${esc(t('ordMore', { n: items.length - 1 }))}` : ''}</p><p class="ocx__sum">${esc(t('ordTotal'))} <b>${esc(won(o.amount))}</b></p>`;
        d.querySelector('.ocx__info').textContent = t(m === 'now' ? (o.status === 'waiting' ? 'ordCxInfoWaiting' : 'ordCxInfoNow') : vaPaid(o) ? 'ordCxInfoVa' : 'ordCxInfoReq');
        d.querySelector('label[for="ocx-reason"]').textContent = t('ordCxReason');
        d.querySelector('label[for="ocx-note"]').textContent = t('ordCxNote');
        F.reason.innerHTML = `<option value="">${esc(t('ordCxPick'))}</option>${CX_REASONS.map((k) => `<option value="${k}">${esc(t(`ordCxR_${k}`))}</option>`).join('')}`;
        F.note.value = '';
        d.querySelector('.ocx__err').textContent = '';
        d.querySelector('[data-ocx-close]').textContent = t('close');
        d.querySelector('[data-ocx-go]').textContent = t(m === 'now' ? 'ordCxGoNow' : 'ordCxGoReq');
        d.showModal();
      };
      ords.addEventListener('click', (e) => {
        const x = e.target.closest('[data-ord-cancel]');
        if (x) { const o = (orders || []).find((r) => r.id === x.dataset.ordCancel); if (o && cancelMode(o)) openCancel(o); return; }
        const rv = e.target.closest('[data-rv-item]');
        if (rv) { const id = rv.dataset.rvItem; window.PM_REVIEWS.write({ productId: id, review: myRv[id] || null, orderedAt: rv.closest('[data-rv-at]').dataset.rvAt, test: !!rv.closest('[data-rv-test]'), done: (r) => { if (r) myRv[id] = r; else delete myRv[id]; render(); loadPoints(); } }); return; }   // 리뷰 적립금도 새로 읽음 (web52)
        const b = e.target.closest('[data-ord-view]');
        if (!b) return;
        const next = b.dataset.ordView;
        view = next === view && b.classList.contains('ord-board__cell') ? 'all' : next;   // PC: 표의 같은 칸을 한 번 더 누르면 전체 (모바일 탭은 그대로)
        render();
      });
      PM.onLang(render);
      return async () => {
        orders = null;
        view = 'all';
        ordList.hidden = true;
        ordEmpty.hidden = true;
        bar.hidden = true;
        ordMsg.hidden = false;
        ordMsg.textContent = t('loading');
        render();
        const c = A.client && A.client();
        const u = A.user();
        if (!c || !u) { ordMsg.textContent = t('ordLoadFail'); return; }
        try {
          const { data, error } = await c.from('shop_orders')
            .select('id,status,test,amount,shipping,points_used,coupon_off,items,receipt_url,pay_info,created_at,confirmed_at,cancel_requested_at,cancel_rejected_at,courier,tracking_no,delivery,preorder,ship_from')
            .eq('user_id', u.id).in('status', SHOWN)
            .order('created_at', { ascending: false }).limit(100);
          if (error) throw error;
          await (window.PM_PRODUCTS_READY || Promise.resolve());   // 상품 이름 · 사진 (목록을 다 읽은 뒤)
          orders = data || [];
          render();
          loadRv();
        } catch (err) {
          console.error(err);
          ordMsg.textContent = t('ordLoadFail');
        }
      };
    })();

    /* ---------- 관심 상품 (사장님 지시 2026-12-22 · supabase/web42): 담은 순서(최근 먼저) 한 줄 목록
       사진 · 이름 · 가격(품절이면 빨간 SOLD OUT) · 오른쪽 ♡ 를 누르면 빠짐 (shop.js PM_WISH 가 담기/빼기 · 바뀌면 다시 그림) ---------- */
    const renderWish = (() => {
      const box = myEl.querySelector('[data-my-panel="wish"]');
      if (!box) return () => {};
      const listEl = box.querySelector('[data-wish-list]');
      const emptyEl = box.querySelector('[data-wish-empty]');
      const draw = () => {
        const W = window.PM_WISH;
        const S = window.PM_SHOP;
        if (!W || !S) return;
        const lang = PM.getLang();
        const rows = W.list().map((x) => S.find(x.id)).filter(Boolean);   // 지운 상품은 빼고
        emptyEl.hidden = rows.length > 0;
        listEl.hidden = !rows.length;
        listEl.innerHTML = rows.map((p) => {
          const name = S.nameOf(p, lang);
          const sold = p.status === 'soldout' || Boolean(p.pre && p.pre.closed);
          const href = `/product/?id=${encodeURIComponent(p.id)}`;
          return `<li class="wsh__row">
            <a class="wsh__link" href="${href}">
              <span class="wsh__img"><img src="${esc(p.image)}" alt="" width="750" height="1000" loading="lazy"></span>
              <span class="wsh__text">
                <span class="wsh__name">${S.nameHtml(name)}</span>
                <span class="wsh__price${sold ? ' is-sold' : ''}">${esc(sold ? S.soldLabel(p, t) : p.price == null ? t('priceAsk') : S.money(p.price, lang))}</span>
              </span>
            </a>
            <button class="wsh__heart is-on" type="button" data-wish="${esc(p.id)}" aria-pressed="true" aria-label="${esc(t('wishRemove'))}">${S.HEART}</button>
          </li>`;
        }).join('');
      };
      let hooked = false;
      return () => {
        (window.PM_PRODUCTS_READY || Promise.resolve()).then(() => {
          draw();
          if (!hooked && window.PM_WISH) { hooked = true; window.PM_WISH.start(); window.PM_WISH.onChange(draw); window.PM_WISH.ready().then(draw); }
        });
      };
    })();

    /* ---------- 재입고 알림 (사장님 지시 2026-12-22 '재입고 알림 받기를 누르면 마이페이지에서도 알람') ----------
       회원으로 신청한 재입고 알림 (표 restock_alerts · 본인 것만 RLS · supabase/web36) — 입고되면 메일과 함께 여기에도
       다시 입고됨(초록 · 알림 보낸 날 · 처음 보면 NEW) 먼저 → 기다리는 중(신청한 날 · 다시 기다리는 반복 신청은 '지난 알림' 날) · [신청 취소] (반복 신청은 보낸 뒤에도)
       반복 신청(web44 repeat)은 다시 품절되면 자동으로 기다리는 상태로 → 다음 입고 때 또 알림 · 예전 '한 번' 신청은 보낸 날부터 30일 뒤 지워짐
       아직 안 본 입고 알림이 있으면 왼쪽 메뉴 '재입고 알림' 옆에 빨간 점 — 그 칸을 열면 본 것으로 (이 기기 localStorage pm-rs-seen) */
    const loadRestock = (() => {
      const box = myEl.querySelector('[data-my-panel="restock"]');
      if (!box) return () => {};
      const listEl = box.querySelector('[data-rsm-list]');
      const emptyEl = box.querySelector('[data-rsm-empty]');
      const msgEl = box.querySelector('[data-rsm-msg]');
      const dots = [...myEl.querySelectorAll('[data-rs-dot]')];
      const SEEN = 'pm-rs-seen';
      let rows = [];
      let uid = '';
      const seenAt = () => { try { const v = JSON.parse(localStorage.getItem(SEEN) || 'null'); return v && v.u === uid ? v.at : ''; } catch (e) { return ''; } };
      const latest = () => rows.reduce((m, r) => (r.notified_at && r.notified_at > m ? r.notified_at : m), '');
      const paintDot = () => { const newer = latest() > seenAt(); dots.forEach((d) => { d.hidden = !newer; }); };
      const day = (iso) => { const d = new Date(iso); return PM.getLang() === 'en' ? d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'Asia/Seoul' }) : d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }).replace(/-/g, '.'); };
      let seenBefore = '';
      const draw = () => {
        const S = window.PM_SHOP;
        if (!S) return;
        const lang = PM.getLang();
        const list = rows.map((r) => ({ r, p: S.find(r.product_id) })).filter((x) => x.p)
          .sort((a, b) => (Boolean(b.r.notified_at) - Boolean(a.r.notified_at)) || String(b.r.notified_at || b.r.created_at).localeCompare(String(a.r.notified_at || a.r.created_at)));
        emptyEl.hidden = list.length > 0;
        listEl.hidden = !list.length;
        listEl.innerHTML = list.map(({ r, p }) => {
          const name = S.nameOf(p, lang);
          const sold = p.status === 'soldout' || Boolean(p.pre && p.pre.closed);
          const arrived = Boolean(r.notified_at);
          const fresh = arrived && r.notified_at > seenBefore;
          return `<li class="wsh__row rsm__row${arrived ? ' is-arrived' : ''}">
            <a class="wsh__link" href="/product/?id=${encodeURIComponent(p.id)}">
              <span class="wsh__img"><img src="${esc(p.image)}" alt="" width="750" height="1000" loading="lazy"></span>
              <span class="wsh__text">
                <span class="rsm__state">${fresh ? `<b class="rsm__new">${esc(t('newTag'))}</b>` : ''}${esc(t(arrived ? 'rsMyArrived' : 'rsMyWaiting'))} · ${esc(arrived ? day(r.notified_at) : r.last_notified_at ? `${t('rsMyLast')} ${day(r.last_notified_at)}` : `${t('rsMyAsked')} ${day(r.created_at)}`)}</span>
                <span class="wsh__name">${S.nameHtml(name)}</span>
                <span class="wsh__price${sold ? ' is-sold' : ''}">${esc(sold ? S.soldLabel(p, t) : p.price == null ? t('priceAsk') : S.money(p.price, lang))}</span>
              </span>
            </a>
            ${arrived && !r.repeat ? '' : `<button class="rsm__cancel" type="button" data-rsm-cancel="${esc(p.id)}">${esc(t('rsCancel'))}</button>`}
          </li>`;
        }).join('');
      };
      const badge = (n) => { if (window.PM_SHOP && window.PM_SHOP.rsBadge) window.PM_SHOP.rsBadge.set(n); };   // 상단 빨간 숫자 (shop.js rsBadge)
      const markSeen = () => {   // 칸을 열면 본 것으로 — 이번에 보는 동안은 NEW 그대로
        const at = latest();
        if (!at || at <= seenAt()) return;
        try { localStorage.setItem(SEEN, JSON.stringify({ u: uid, at })); } catch (e) { /* 이 화면에서만 */ }
        paintDot();
        badge(0);
      };
      panelHooks.restock = () => { seenBefore = seenAt(); draw(); markSeen(); };
      listEl.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-rsm-cancel]');
        if (!b || b.disabled) return;
        b.disabled = true;
        const id = b.dataset.rsmCancel;
        const r = await window.PM_SHOP.payCall({ action: 'restock_unsub', id }, await A.accessToken()).catch(() => null);
        if (!r || !r.ok) { b.disabled = false; PM.toast(t('rsErr')); return; }
        rows = rows.filter((x) => x.product_id !== id);   // 반복 신청은 보낸 뒤에도 남아 있으니 그 상품 줄을 모두
        draw();
        PM.toast(t('rsCanceled'));
      });
      return async () => {
        const c = A.client();
        const u = A.user();
        if (!c || !u) return;
        uid = u.id;
        try {
          const { data, error } = await c.from('restock_alerts').select('product_id,created_at,notified_at,last_notified_at,repeat').eq('user_id', u.id).order('created_at', { ascending: false }).limit(100);
          if (error) throw error;
          await (window.PM_PRODUCTS_READY || Promise.resolve());
          rows = data || [];
          msgEl.hidden = true;
          seenBefore = seenAt();
          draw();
          paintDot();
          badge(rows.filter((r) => r.notified_at && r.notified_at > seenBefore).length);
          if (!box.hidden) markSeen();   // 이미 이 칸을 보고 있으면 (주소 끝 #restock 으로 열었을 때)
        } catch (err) {
          console.error(err);
          msgEl.textContent = t('rsMyLoadFail');
          msgEl.hidden = false;
        }
      };
    })();

    /* ---------- 적립금 (supabase/web26): 배송 완료된 주문의 상품 금액(배송비 제외) × 1% — 사장님 지시 2026-12
       화면은 탬버린즈 적립금 화면 참고 (사장님 지시 2026-12-18): 적립금 현황(현재 · 사용한 · 적립 예정) · 이용 내역(전체 · 적립 · 사용) · 사용기준
       현재 = my_points · 사용한 = 결제에 쓴 적립금 − 취소로 돌려받은 것 · 적립 예정 = 입금 대기 · 결제 완료 · 배송 중인 실제 주문
       테스트 결제 주문은 적립되지 않음 · 단위는 P (1P = 1원)
       적립률을 바꾸면 supabase 의 shop_points_rate() · checkout.js 의 POINT_RATE · 적립 방법(account/index.html 의 1%) 도 같게 */
    const POINT_RATE = 0.01;
    const loadPoints = (() => {
      const box = root.querySelector('[data-points]');
      if (!box) return () => {};
      const balEl = box.querySelector('[data-pts-balance]');
      const usedEl = box.querySelector('[data-pts-used]');
      const penEl = box.querySelector('[data-pts-pending]');
      const listEl = box.querySelector('[data-pts-list]');
      const briefBal = root.querySelector('[data-perk-bal]');   // '적립금 · 쿠폰' 첫 화면의 적립금 카드
      const briefRows = root.querySelector('[data-perk-pts]');
      const filterEl = box.querySelector('[data-pts-filter]');
      /* 이용 내역 고르기 — PC: <select> · 모바일: [전체 · 적립 · 사용] 버튼 (data-pts-f · aria-pressed) */
      const filterVal = () => {
        if (!filterEl) return 'all';
        if (filterEl.tagName === 'SELECT') return filterEl.value;
        const on = filterEl.querySelector('[data-pts-f][aria-pressed="true"]');
        return (on && on.dataset.ptsF) || 'all';
      };
      const pt = (n) => `${Number(n).toLocaleString('ko-KR')} P`;
      const ymd = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
      const note = (msg) => `<tr class="pts__none"><td colspan="3">${esc(msg)}</td></tr>`;
      const rvItem = (r) => { const S = window.PM_SHOP; const p = S && r.product_id && S.find(r.product_id); return p ? [S.nameOf(p, PM.getLang()), p.sub].filter(Boolean).join(' ') : r.note; };   // 리뷰 적립금(web52)은 제품 이름으로 (지워진 제품이면 적어 둔 이름)
      let data = null;   // { balance, used, pending, rows } · 'fail'
      const kindText = (r) => t({ earn: 'ptsEarn', revoke: 'ptsRevoke', use: 'ptsUse', refund: 'ptsRefund', bonus: 'ptsBonus', review: r.amount > 0 ? 'ptsReview' : 'ptsReviewBack' }[r.kind] || 'ptsAdjust');
      const signed = (r) => `${r.amount > 0 ? '+' : '−'}${pt(Math.abs(r.amount))}`;
      /* 카드: 현재 적립금 · 적립 예정 · 가장 최근 내역 한 줄 */
      const renderBrief = () => {
        if (!briefBal) return;
        const ok = data && data !== 'fail';
        const row = (a, b) => `<span class="perk__r"><span>${esc(a)}</span><span>${esc(b)}</span></span>`;
        briefBal.textContent = ok ? pt(data.balance) : data ? '–' : '…';
        briefRows.innerHTML = ok ? row(t('ptsPending'), pt(data.pending)) + (data.rows[0] ? row(kindText(data.rows[0]), signed(data.rows[0])) : '') : data ? `<span class="perk__r">${esc(t('ptsLoadFail'))}</span>` : '';
      };
      const render = () => {
        renderBrief();
        const sums = [balEl, usedEl, penEl];
        if (data === 'fail') { sums.forEach((el) => { el.textContent = '–'; }); listEl.innerHTML = note(t('ptsLoadFail')); return; }
        if (!data) { sums.forEach((el) => { el.textContent = '…'; }); listEl.innerHTML = ''; return; }
        balEl.textContent = pt(data.balance);
        usedEl.textContent = pt(data.used);
        penEl.textContent = pt(data.pending);
        const f = filterVal();
        const rows = data.rows.filter((r) => f === 'all' || (f === 'plus' ? r.amount > 0 : r.amount < 0));
        listEl.innerHTML = !data.rows.length ? note(t('ptsEmpty')) : !rows.length ? note(t('ptsNone')) : rows.map((r) => `<tr>
            <td class="pts__date">${esc(ymd(r.created_at))}</td>
            <td class="pts__what">${esc(kindText(r))}${r.kind === 'review' ? ` <small class="pts__nm">${esc(rvItem(r))}</small>` : r.order_id ? `<small>${esc(r.order_id)}</small>` : r.note ? `<small>${esc(r.note)}</small>` : ''}</td>
            <td class="pts__amt${r.amount < 0 ? ' is-minus' : ''}">${esc(signed(r))}</td>
          </tr>`).join('');
      };
      if (filterEl) {
        filterEl.addEventListener('change', render);
        filterEl.addEventListener('click', (e) => {
          const b = e.target.closest('[data-pts-f]');
          if (!b) return;
          filterEl.querySelectorAll('[data-pts-f]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
          render();
        });
      }
      PM.onLang(render);
      return async () => {
        const c = A.client && A.client();
        const u = A.user();
        if (!c || !u) return;
        data = null;
        render();
        try {
          const [rows, bal, pend, spent] = await Promise.all([
            c.from('shop_points').select('id,order_id,product_id,kind,amount,note,created_at').eq('user_id', u.id).order('created_at', { ascending: false }).limit(100),
            c.rpc('my_points'),
            c.from('shop_orders').select('subtotal,amount,shipping,points_used,coupon_off,coupon_kind').eq('user_id', u.id).eq('test', false).in('status', ['waiting', 'paid', 'shipped']).limit(100),
            c.from('shop_points').select('amount').eq('user_id', u.id).in('kind', ['use', 'refund']),   // 사용한 적립금 (사용 − 취소로 반환)
          ]);
          if (rows.error || bal.error || pend.error || spent.error) throw rows.error || bal.error || pend.error || spent.error;
          const base = (o) => Math.max(0, (o.subtotal != null ? o.subtotal : (o.amount || 0) - (o.shipping || 0)) - (o.coupon_kind === 'ship' ? 0 : o.coupon_off || 0) - (o.points_used || 0));   // 적립금으로 낸 부분 · 쿠폰으로 할인된 상품 금액은 적립 제외 (supabase/web30 · web53)
          data = {
            balance: Number(bal.data) || 0,
            used: Math.max(0, -(spent.data || []).reduce((sum, r) => sum + (Number(r.amount) || 0), 0)),
            pending: (pend.data || []).reduce((sum, o) => sum + Math.floor(base(o) * POINT_RATE), 0),
            rows: rows.data || [],
          };
          if (data.rows.some((r) => r.kind === 'review')) (window.PM_PRODUCTS_READY || Promise.resolve()).then(render);   // 제품 이름을 지금 언어로
        } catch (err) {
          console.error(err);
          data = 'fail';
        }
        render();
      };
    })();

    /* 쿠폰 (coupons.js · 시안 B '쿠폰 카드형') — 칸을 열 때 읽음 · '적립금 · 쿠폰' 첫 화면의 쿠폰 카드도 */
    if (window.PM_COUPON) {
      panelHooks.coupons = window.PM_COUPON.panel(root.querySelector('[data-coupons]'));
      panelHooks.perks = window.PM_COUPON.brief(root.querySelector('[data-perks]'));
    }

    /* 간편 로그인으로 처음 온 분: 이름 · 아이디 · 휴대폰 번호 · 동의를 한 번만 받음 (휴대폰 번호 하나 = 계정 하나 · 가입 적립금 중복 방지는 이메일 가입과 같음) */
    const extraView = root.querySelector('[data-view="extra"]');
    const extraForm = extraView.querySelector('[data-extra]');
    const extraCheck = FORM.bind(extraForm);
    const extraAgree = FORM.bindAgree(extraForm.querySelector('[data-agree-box]'));
    const extraWho = () => {
      const p = A.socialOnly();
      extraView.querySelector('[data-extra-who]').innerHTML = p ? `<i class="is-${p}">${SOC_ICON[p]}</i>${esc(t('socWho', { name: t(`socName_${p}`) }))}` : '';
      extraView.querySelector('[data-extra-privacy]').textContent = p ? t('privacyTextSoc', { got: t(`socGot_${p}`) }) : t('privacyText');   // 고른 회사에서 받은 정보만 적음
    };
    PM.onLang(extraWho);
    /* 네이버에서 받아 채운 칸은 회색 · 고칠 수 없음 (사장님 지시 2027-01-02 '수정 못하게 막아줘' · 결제 화면 '주문자 정보와 같음'과 같은 모양) — 받지 못한 칸은 직접 적음 */
    const lockExtra = (n, on) => {
      const el = extraForm.elements[n];
      el.readOnly = on;
      if (on) el.tabIndex = -1; else el.removeAttribute('tabindex');
      el.closest('.field').classList.toggle('is-locked', on);
    };
    extraForm.addEventListener('reset', () => ['real_name', 'phone'].forEach((n) => lockExtra(n, false)));
    const openExtra = async () => {
      extraWho();
      const u = A.user();
      const m = (u && u.user_metadata) || {};
      if (!extraForm.elements.real_name.value && A.socialOnly() === 'google') extraForm.elements.real_name.value = String(m.full_name || '').trim().slice(0, 40);   // 카카오는 별명이라 채우지 않음
      if (A.socialOnly() === 'naver') {   // 네이버: 이름 · 휴대폰 번호를 받아 미리 채우고 잠금 — 늦으면 빈 칸으로 먼저 열고, 오면 그 값으로 바꿈
        const fill = A.naverProfile().then((p) => {
          if (!A.user() || A.user().id !== u.id) return;
          [['real_name', p.name, FORM.rules.realname], ['phone', p.phone, FORM.rules.mobile]].forEach(([n, v, ok]) => {
            if (!v || ok(v) !== true) return;
            extraForm.elements[n].value = v;
            extraCheck.setErr(extraForm.elements[n], null);
            lockExtra(n, true);
          });
        });
        await Promise.race([fill, new Promise((go) => { setTimeout(go, 3000); })]);
        if (!A.user() || A.user().id !== u.id) return;
      }
      showErr(extraForm, null);
      show('extra');
      window.scrollTo(0, 0);
    };
    extraForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      showErr(extraForm, null);
      if (!extraCheck.validate() || !extraAgree.ok()) return;
      const F = extraForm.elements;
      const fail = (input, key) => { extraCheck.setErr(input, key); input.focus(); };
      busy(extraForm, true);
      try {
        if (await A.idAvailable(val(extraForm, 'name')) === false) { fail(F.name, 'errIdTaken'); return; }
        await A.saveCustomer({ name: val(extraForm, 'name'), phone: val(extraForm, 'phone'), zip: '', addr: '', addr2: '', ...extraAgree.values() });
        try { await A.setRealName(val(extraForm, 'real_name')); } catch (x) { console.error(x); }   // 회원 정보에서 다시 넣을 수 있음
        PM.toast(t('welcome'));
        extraForm.reset();
        if (!goNext()) openMy();
      } catch (err) {
        const key = A.errorKey(err);
        if (key === 'errIdTaken' || key === 'errIdFormat') fail(F.name, key);
        else if (key === 'errPhoneTaken') fail(F.phone, 'errPhoneTakenSoc');   // 이미 다른 방법으로 가입한 분
        else if (key === 'errPhone') fail(F.phone, key);
        else showErr(extraForm, err);
      } finally {
        busy(extraForm, false);
      }
    });
    extraView.querySelector('[data-extra-out]').addEventListener('click', async () => {
      try { await A.signOut(); extraForm.reset(); extraCheck.clear(); } catch (err) { showErr(extraForm, A.errorKey(err) || 'errNetwork'); }
    });

    const back = socialBack();   // 네이버 · 카카오 · 구글에서 돌아온 때
    const openMy = async () => {
      showAdminLink();
      const u = A.user();
      if (!u) return;
      const soc = A.socialOnly();
      if (soc) {   // 간편 로그인 회원: 가입을 마쳤는지 먼저 보고
        show('loading');
        let c;
        try { c = await A.getCustomer(); } catch (err) { c = undefined; }   // 못 읽으면 마이페이지에서 오류를 보임
        if (!A.user() || A.user().id !== u.id) return;
        if (c === null) { openExtra(); return; }
        if (c && back && back.code) { back.code = null; PM.toast(t('loggedIn')); }
        if (c && goNext()) return;
      }
      root.querySelector('[data-my-go="password"]').hidden = Boolean(soc);   // 비밀번호가 없는 회원
      infoForm.elements.email.closest('.field').hidden = !u.email;
      show('my');
      showPanel(location.hash.slice(1), false);   // 처음 열 때는 효과 없이
      loadOrders();
      loadPoints();
      renderWish();
      loadRestock();
      const F = infoForm.elements;
      F.email.value = u.email || '';
      showErr(infoForm, null);
      try { customer = await A.getCustomer(); } catch (err) { customer = null; showErr(infoForm, err); }
      firstBox.hidden = Boolean(customer);
      setInfoMode(!customer);   // 처음 쓰는 회원은 바로 입력 칸, 아니면 보기
      if (!customer) openPanel('info', false, false);   // 웹을 처음 쓰는 회원: 정보·동의 입력이 필요하니 회원 정보 칸을 먼저
      const verified = Boolean(customer && customer.identity_verified_at);
      F.phone.readOnly = verified;   // 본인인증한 번호는 고정 (서버에서도 고정)
      F.real_name.readOnly = verified;   // 본인인증한 이름도 고정 (set_my_real_name)
      root.querySelector('[data-phone-hint]').textContent = verified ? t('phoneVerified') : '';
      nameInput.dataset.keep = (customer && customer.name) || '';
      if (customer) {
        ['name', 'real_name', 'phone'].forEach((k) => { F[k].value = customer[k] || ''; });
        F.marketing.checked = Boolean(customer.marketing_consent);
      } else if (!F.name.value) {
        const m = u.user_metadata || {};   // 앱에서 정한 이름이 있으면 미리 채움
        const guess = String(m.display_name || '').trim();
        if (/^[가-힣A-Za-z0-9._-]{2,20}$/.test(guess)) F.name.value = guess;   // 앱 표시 이름이 아이디 형식이면 미리 채움
      }
      updateNameHint();
      setHello();
      closeAddrForm();
      loadBook();
    };
    const savedBox = loginForm.querySelector('[data-saved]');
    const emailField = loginForm.querySelector('[data-email-field]');
    const remember = loginForm.querySelector('[data-remember]');
    /* 저장해 둔 계정이 있으면 이메일 칸을 숨기고 (값은 넣어 둠 — 브라우저가 비밀번호를 이 계정 것으로 채움) 가린 이메일 한 줄 */
    const applySaved = () => {
      const id = savedId();
      savedBox.hidden = !id;
      emailField.hidden = Boolean(id);
      if (id) { loginForm.elements.email.value = id; savedBox.querySelector('[data-saved-id]').textContent = maskId(id); }
      remember.checked = Boolean(id);
    };
    /* [다른 계정으로 로그인]: 빈 이메일 칸으로 (저장해 둔 계정은 새로 로그인할 때 체크에 따라 바뀜) */
    savedBox.querySelector('[data-saved-other]').addEventListener('click', () => {
      savedBox.hidden = true;
      emailField.hidden = false;
      loginForm.elements.email.value = '';
      loginForm.elements.password.value = '';
      remember.checked = false;
      showErr(loginForm, null);
      loginForm.elements.email.focus();
    });
    const openLogin = () => { show('login'); showErr(loginForm, null); applySaved(); };
    const goNext = () => { const n = nextUrl(); if (n) { location.href = n; return true; } return false; };
    A.onChange((u) => (u ? openMy() : openLogin()));
    A.onChange(() => { if (window.PM_SHOP && window.PM_SHOP.rsBadge) window.PM_SHOP.rsBadge.refresh(true); });   // 로그인 · 로그아웃하면 상단 숫자도 다시
    const verify = setupVerify(async () => { goNext(); });

    setupSocial(loginForm);
    A.ready.then(async (u) => {
      if (back) {
        const fail = (key) => { if (A.user()) openMy(); else { openLogin(); showErr(loginForm, key); } };
        if (!back.code && !back.token) {   // 그만두었거나(access_denied) 그 회사 · 서버가 거절
          fail(A.errorKey({ code: back.errorCode, message: back.text }) || (back.error === 'access_denied' ? 'errSocialStop' : 'errSocial'));
          return;
        }
        try {
          const before = u && u.id;
          await (back.token ? A.googleFinish(back) : A.socialFinish(back.code, back.from));   // → onChange 가 마이페이지 또는 '추가 정보'를 엶
          if (!A.socialOnly()) { PM.toast(t('loggedIn')); if (goNext()) return; }   // 처음 가입하는 중이면 '로그인했습니다'는 아직
          if (before === A.user().id) openMy();   // 이미 그 계정으로 로그인돼 있었으면 onChange 가 불리지 않음
        } catch (err) {
          console.error(err);
          fail(A.errorKey(err) || 'errSocial');
        }
        return;
      }
      if (u && nextUrl() && !A.socialOnly()) { location.replace(nextUrl()); return; }
      if (u) openMy(); else openLogin();
    });

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      showErr(loginForm, null);
      if (!loginCheck.validate()) return;
      const email = val(loginForm, 'email');
      const password = loginForm.elements.password.value;
      const keep = remember.checked;
      busy(loginForm, true);
      try {
        await A.signIn(email, password);
        setSavedId(keep ? email : '');   // 체크를 끄고 로그인하면 저장해 둔 계정을 지움
        if (keep) await storeCredential(email, password);   // Chrome: '비밀번호 저장' 창 (Safari 는 스스로 물음)
        loginForm.reset();
        PM.toast(t('loggedIn'));
        goNext();
      } catch (err) {
        if (A.errorKey(err) === 'errNotConfirmed') {
          /* 가입 확인을 안 마친 계정: 코드를 다시 보내고 입력 화면으로 */
          try { await A.resendSignup(email); } catch (e2) { /* 방금 보낸 코드가 있으면 그대로 사용 */ }
          verify.open(email);
        } else {
          showErr(loginForm, err);
        }
      } finally {
        busy(loginForm, false);
      }
    });

    /* ---------- 회원 정보 (탬버린즈처럼): 먼저 보기 (가린 이메일 · 아이디 · 가린 휴대폰 · 소식 받기) → 수정하기 · 회원 탈퇴하기 ---------- */
    const infoView = infoForm.querySelector('[data-info-view]');
    const infoEditBox = infoForm.querySelector('[data-info-form]');
    const maskEmail = (v) => {
      const [l, d] = String(v || '').split('@');
      return d ? `${l.slice(0, Math.min(4, Math.ceil(l.length / 2)))}***@${d}` : String(v || '');
    };
    const maskPhone = (v) => { const x = String(v || '').replace(/\D/g, ''); return x.length >= 10 ? `${x.slice(0, 3)}-****-${x.slice(-4)}` : x; };
    const renderInfoView = () => {
      const u = A.user();
      const rows = [
        ...(A.socialOnly() ? [[t('socWay'), t(`socName_${A.socialOnly()}`)]] : []),
        ...(A.socialOnly() && !(u && u.email) ? [] : [[t('fEmail'), maskEmail(u && u.email)]]),   // 이메일을 받지 않은 간편 로그인 회원
        [t('fRealName'), (customer && customer.real_name) || ''],
        [t('fUserId'), (customer && customer.name) || ''],
        [t('fPhone'), maskPhone(customer && customer.phone)],
        [t('infoMarketing'), t(customer && customer.marketing_consent ? 'infoMkOn' : 'infoMkOff')],
      ];
      infoView.querySelector('[data-info-list]').innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v || '—')}</dd></div>`).join('');
    };
    const setInfoMode = (edit) => {
      infoView.hidden = edit;
      infoEditBox.hidden = !edit;
      infoForm.querySelector('[data-info-cancel]').hidden = !customer;   // 처음 쓰는 회원은 저장해야 함
      if (!edit) renderInfoView();
    };
    PM.onLang(() => { if (!infoView.hidden) renderInfoView(); });
    infoForm.querySelector('[data-info-edit]').addEventListener('click', () => { setInfoMode(true); const f = infoForm.elements.name; if (f && !f.readOnly) f.focus(); });
    infoForm.querySelector('[data-info-cancel]').addEventListener('click', () => {
      const F = infoForm.elements;
      if (customer) { F.name.value = customer.name || ''; F.real_name.value = customer.real_name || ''; F.phone.value = customer.phone || ''; F.marketing.checked = Boolean(customer.marketing_consent); }
      infoCheck.clear();
      showErr(infoForm, null);
      updateNameHint();
      setInfoMode(false);
    });

    /* 회원 탈퇴: 앱과 같은 계정이라 계정 전체 삭제 (Edge Function 'delete-account' — 앱이 쓰는 것과 같음 · 사진 → 계정 삭제, 딸린 기록은 함께 지워짐)
       주문 기록은 법정 보관 기간 동안 남고 계정과 연결만 끊김 (shop_orders.user_id → null) · 진행 중인 주문(입금 대기 · 결제 완료 · 배송 중)이 있으면 탈퇴 불가 */
    const DELETE_URL = 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/delete-account';
    let wdx = null;
    const resetMy = () => {
      customer = null;
      infoForm.reset();
      addresses = [];
      closeAddrForm();
      history.replaceState(null, '', location.pathname + location.search);
      showPanel('', false);
      window.scrollTo(0, 0);
    };
    const withdrawDialog = () => {
      if (wdx) return wdx;
      wdx = document.createElement('dialog');
      wdx.className = 'ocx wdx';
      wdx.setAttribute('aria-labelledby', 'wdx-title');
      wdx.innerHTML = `<form class="ocx__box" novalidate>
        <p class="ocx__title" id="wdx-title"></p>
        <ul class="wdx__notes"></ul>
        <p class="wdx__block" hidden></p>
        <label class="check wdx__agree"><input type="checkbox" name="agree"><span class="check__box" aria-hidden="true"></span><span data-wdx-agree></span></label>
        <p class="field__err ocx__err" aria-live="polite"></p>
        <div class="ocx__btns"><button class="btn-line" type="button" data-wdx-close></button><button class="btn-buy" type="submit" data-wdx-go></button></div>
      </form>`;
      document.body.appendChild(wdx);
      const form = wdx.querySelector('form');
      const err = wdx.querySelector('.ocx__err');
      const go = wdx.querySelector('[data-wdx-go]');
      form.elements.agree.addEventListener('change', () => { go.disabled = !form.elements.agree.checked; });
      wdx.addEventListener('click', (e) => { if (e.target === wdx || e.target.closest('[data-wdx-close]')) wdx.close(); });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!form.elements.agree.checked || go.disabled) return;
        go.disabled = true;
        err.textContent = '';
        let ok = false;
        try {
          const token = await A.accessToken();
          const r = await fetch(DELETE_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: '{}' });
          const d = await r.json().catch(() => ({}));
          ok = r.ok && d.deleted === true;
          if (!ok) console.error('delete-account', r.status, d);
        } catch (x) { console.error(x); }
        if (!ok) { go.disabled = false; err.textContent = t('wdFail'); return; }
        wdx.close();
        const myEmail = String((A.user() && A.user().email) || '').toLowerCase();
        if (myEmail && savedId().toLowerCase() === myEmail) setSavedId('');   // 탈퇴한 계정은 저장해 둔 로그인 정보도 지움
        try { await A.signOut(); } catch (x) { /* 계정이 이미 없음 — 이 기기 로그인만 정리 */ }
        resetMy();
        PM.toast(t('wdDone'));
      });
      return wdx;
    };
    infoForm.querySelector('[data-withdraw]').addEventListener('click', async () => {
      const d = withdrawDialog();
      const form = d.querySelector('form');
      d.querySelector('#wdx-title').textContent = t('wdTitle');
      d.querySelector('.wdx__notes').innerHTML = ['wdNoteApp', 'wdNoteInfo', 'wdNoteOrders'].map((k) => `<li>${esc(t(k))}</li>`).join('');
      d.querySelector('[data-wdx-agree]').textContent = t('wdAgree');
      d.querySelector('[data-wdx-close]').textContent = t('close');
      const go = d.querySelector('[data-wdx-go]');
      go.textContent = t('wdGo');
      form.reset();
      go.disabled = true;
      d.querySelector('.ocx__err').textContent = '';
      // 진행 중인 주문이 있으면 탈퇴 불가 (배송 완료 · 취소된 주문만 있으면 가능)
      let busyOrders = 0;
      try {
        const { data } = await A.client().from('shop_orders').select('id').eq('user_id', A.user().id).in('status', ['waiting', 'paid', 'shipped']).limit(5);
        busyOrders = (data || []).length;
      } catch (x) { /* 확인 못 하면 서버(주문은 남음)에 맡김 */ }
      const block = d.querySelector('.wdx__block');
      block.hidden = !busyOrders;
      block.textContent = busyOrders ? t('wdBlocked') : '';
      d.querySelector('.wdx__agree').hidden = Boolean(busyOrders);
      go.hidden = Boolean(busyOrders);
      d.showModal();
    });

    infoForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      showErr(infoForm, null);
      if (!infoCheck.validate()) return;
      if (!firstBox.hidden && !firstAgree.ok()) return;
      busy(infoForm, true);
      try {
        await A.saveCustomer({
          name: val(infoForm, 'name'), phone: val(infoForm, 'phone'),
          zip: (customer && customer.zip) || '', addr: (customer && customer.addr) || '', addr2: (customer && customer.addr2) || '',   // 기본 배송지는 '배송지' 칸에서
          marketing: infoForm.elements.marketing.checked,
          ...(firstBox.hidden ? {} : firstAgree.values()),
        });
        const rn = val(infoForm, 'real_name');
        if (rn && !infoForm.elements.real_name.readOnly && rn !== ((customer && customer.real_name) || '')) await A.setRealName(rn);
        customer = await A.getCustomer();
        firstBox.hidden = Boolean(customer);
        updateNameHint();
        setHello();
        renderBook();   // 기본 배송지 카드의 이름·휴대폰도 새로
        setInfoMode(false);
        PM.toast(t('saved'));
      } catch (err) {
        const locked = /name_locked:(\S+)/.exec(String((err && err.message) || ''));
        const idKey = A.errorKey(err);
        if (idKey === 'errIdTaken' || idKey === 'errIdFormat') {
          infoCheck.setErr(nameInput, idKey);
          nameInput.focus();
        } else if (idKey === 'errPhoneTaken' || idKey === 'errPhone') {
          infoCheck.setErr(infoForm.elements.phone, idKey);
          infoForm.elements.phone.focus();
        } else if (locked) {
          showText(infoForm, t('nameLocked', { date: fmtDate(new Date(locked[1])) }));
          try { customer = await A.getCustomer(); } catch (e2) { /* 그대로 */ }
          if (customer) nameInput.value = customer.name || '';
          updateNameHint();
        } else {
          showErr(infoForm, err);
        }
      } finally {
        busy(infoForm, false);
      }
    });

    pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      showErr(pwForm, null);
      if (!pwCheck.validate()) return;
      busy(pwForm, true);
      try {
        await A.updatePassword(pwForm.elements.password.value);
        pwForm.reset();
        PM.toast(t('pwChanged'));
      } catch (err) {
        showErr(pwForm, err);
      } finally {
        busy(pwForm, false);
      }
    });

    root.querySelector('[data-logout]').addEventListener('click', async () => {
      try {
        await A.signOut();
        resetMy();
        PM.toast(t('loggedOut'));
      } catch (err) {
        PM.toast(t(A.errorKey(err) || 'errNetwork'));
      }
    });
  };

  /* ---------- /account/signup/ : 회원가입 → 코드 입력 ---------- */
  const signup = () => {
    /* 정식 오픈 전에는 가입을 받지 않음 (shop.js config.joinOpen · 시안 B) → 회색 '회원가입 오픈 준비 중' 버튼이 있는 로그인 화면으로 */
    if (window.PM_SHOP && PM_SHOP.joinClosed()) { location.replace(`/account/${nextUrl() ? `?next=${encodeURIComponent(nextUrl())}` : ''}`); return; }
    show('form');
    const form = root.querySelector('[data-signup]');
    const check = FORM.bind(form);
    const agree = FORM.bindAgree(form.querySelector('[data-agree-box]'));
    const done = () => { setTimeout(() => { location.href = nextUrl() || '/account/'; }, 700); };
    const verify = setupVerify(done);
    setupSocial(form);
    A.ready.then((u) => { if (u) location.replace(nextUrl() || '/account/'); });   // 이미 로그인 상태

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showErr(form, null);
      if (!check.validate() || !agree.ok()) return;
      const v = agree.values();
      const email = val(form, 'email');
      busy(form, true);
      /* 아이디가 이미 쓰이고 있으면 가입 전에 알려 줌 (서버에 못 물어보면 그냥 진행 — 가입 후 마이페이지에서 정함) */
      const free = await A.idAvailable(val(form, 'name'));
      if (free === false) {
        check.setErr(form.elements.name, 'errIdTaken');
        form.elements.name.focus();
        busy(form, false);
        return;
      }
      try {
        const r = await A.signUp(email, form.elements.password.value, {
          name: val(form, 'name'), real_name: val(form, 'real_name'), phone: val(form, 'phone'),
          zip: val(form, 'zip'), addr: val(form, 'addr'), addr2: val(form, 'addr2'),
          marketing: Boolean(v.marketing), terms: Boolean(v.terms), privacy: Boolean(v.privacy), age14: Boolean(v.age14),
        });
        if (r.confirm) verify.open(email);
        else { PM.toast(t('welcome')); done(); }
      } catch (err) {
        /* 휴대폰 번호 하나당 한 계정 (supabase/web45): 가입 트리거가 막으면 Supabase 는 'phone_taken' (예전 방식이면 'Database error saving new user' — auth.users 트리거는 그것 하나) */
        if (A.errorKey(err) === 'errPhone') {   // 휴대폰 번호 필수 (supabase/web50)
          check.setErr(form.elements.phone, 'errPhone');
          form.elements.phone.focus();
        } else if (A.errorKey(err) === 'errPhoneTaken' || /database error saving new user/i.test(String((err && err.message) || ''))) {
          check.setErr(form.elements.phone, 'errPhoneTaken');
          form.elements.phone.focus();
        } else showErr(form, err);
      } finally {
        busy(form, false);
      }
    });
  };

  /* ---------- /account/reset/ : 코드 받기 → 코드 + 새 비밀번호 ---------- */
  const reset = () => {
    const reqForm = root.querySelector('[data-reset]');
    const codeForm = root.querySelector('[data-newpw]');
    const text = root.querySelector('[data-sent-text]');
    const reqCheck = FORM.bind(reqForm);
    const codeCheck = FORM.bind(codeForm);
    let email = '';
    const setText = () => { text.textContent = t('resetCodeText', { email }); };
    PM.onLang(() => { if (email) setText(); });
    show('request');

    reqForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      showErr(reqForm, null);
      if (!reqCheck.validate()) return;
      busy(reqForm, true);
      try {
        await A.sendReset(val(reqForm, 'email'));
        email = val(reqForm, 'email');
        codeForm.reset();
        codeCheck.clear();
        setText();
        show('code');
        codeForm.elements.code.focus();
      } catch (err) {
        showErr(reqForm, err);
      } finally {
        busy(reqForm, false);
      }
    });

    codeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      showErr(codeForm, null);
      if (!codeCheck.validate()) return;
      busy(codeForm, true);
      try {
        await A.resetWithCode(email, val(codeForm, 'code'), codeForm.elements.password.value);
        PM.toast(t('pwChanged'));
        setTimeout(() => { location.href = '/account/'; }, 900);
      } catch (err) {
        showErr(codeForm, err);
        busy(codeForm, false);
      }
    });
    resendButton(root.querySelector('[data-view="code"] [data-resend]'), () => A.sendReset(email));
  };

  ({ home, signup, reset })[page]();
})();
