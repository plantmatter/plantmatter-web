/* PLANT MATTER — 입력 양식 공통 (주문/결제 · 회원가입 · 마이페이지 · 비밀번호)
   .field 안의 input 을 검사합니다.
     required          : 꼭 입력
     data-rule="…"     : userid(아이디) · phone(휴대폰) · email · zip(우편번호 5자리) · password(8자 이상 + 대문자·소문자·숫자·특수문자) · code(메일 인증 코드)
                         bizno(사업자등록번호 10자리 + 검증 숫자) · doc(사업자등록증 파일: PDF·JPG·PNG·HEIC·WEBP, 10MB 이하) · url(링크)
     textarea · select 도 .field 안에 있으면 같이 검사합니다.
     data-match="이름" : 다른 칸과 같아야 함 (비밀번호 확인)
     data-digits       : 숫자만 남김
   오류 문구는 칸 아래 .field__err 에 나오고, 고치는 즉시 사라집니다. */
(() => {
  const digits = (v) => String(v || '').replace(/\D/g, '');
  /* 사업자등록번호 검증 숫자 (국세청 방식: 가중치 1 3 7 1 3 7 1 3 5) */
  const bizOk = (d) => {
    if (!/^\d{10}$/.test(d)) return false;
    const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
    let s = 0;
    for (let i = 0; i < 9; i++) s += Number(d[i]) * w[i];
    s += Math.floor((Number(d[8]) * 5) / 10);
    return (10 - (s % 10)) % 10 === Number(d[9]);
  };
  /* 새 비밀번호 조건 (회원가입 · 비밀번호 찾기 · 비밀번호 변경). 로그인 칸에는 적용하지 않음 */
  const PW_CHECKS = [
    ['pwRuleLen', (v) => v.length >= 8],
    ['pwRuleUpper', (v) => /[A-Z]/.test(v)],
    ['pwRuleLower', (v) => /[a-z]/.test(v)],
    ['pwRuleDigit', (v) => /[0-9]/.test(v)],
    ['pwRuleSpecial', (v) => /[!-\/:-@[-`{-~]/.test(v)],   // ! " # $ % & ' ( ) * + , - . / : ; < = > ? @ [ \ ] ^ _ ` { | } ~
  ];
  const RULES = {
    phone: (v) => /^0\d{8,10}$/.test(v) || 'errPhone',
    mobile: (v) => /^01[016789]\d{7,8}$/.test(v) || 'errPhone',   // 회원가입 · 회원 정보 — 휴대폰 번호만 (가입 적립금은 번호 하나에 한 번 · supabase/web50 private.is_mobile 과 같게)
    email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || 'errEmail',
    zip: (v) => /^\d{5}$/.test(v) || 'errZip',
    password: (v) => PW_CHECKS.every(([, ok]) => ok(v)) || 'errPwRule',   // 8자 이상 + 영어 대문자 + 소문자 + 숫자 + 특수문자 (Supabase 'Lowercase, uppercase letters, digits and symbols' 와 같음)
    code: (v) => /^\d{6,10}$/.test(v) || 'errCodeFormat',   // 메일로 받은 인증 코드 (기본 6자리)
    userid: (v) => /^[가-힣A-Za-z0-9._-]{2,20}$/.test(v) || 'errIdFormat',   // 아이디: 2~20자, 한글·영문·숫자 . _ -
    realname: (v) => /^[\p{L}\p{M}][\p{L}\p{M} .'’·-]{0,39}$/u.test(v) || 'errRealName',   // 이름: 글자로 시작 · 40자까지 (숫자 · 기호 없이 · supabase/web45)
    bizno: (v) => bizOk(digits(v)) || 'errBizNo',
    url: (v) => /^(https?:\/\/)?[^\s/.]+(\.[^\s/.]+)+(\/\S*)?$/i.test(v) || 'errUrl',   // 링크 (https:// 는 없어도 됨)
    doc: (v, el) => {
      const f = el.files && el.files[0];
      if (!f) return 'errFileRequired';
      if (!/\.(pdf|jpe?g|png|hei[cf]|webp)$/i.test(f.name)) return 'errDocType';
      if (f.size > 10 * 1024 * 1024) return 'errDocSize';
      return true;
    },
  };

  const bind = (form) => {
    const t = (k) => window.PM.t(k);
    form.querySelectorAll('[data-digits]').forEach((el) => el.addEventListener('input', () => {
      const d = digits(el.value);
      if (el.value !== d) el.value = d;
    }));
    const setErr = (input, key) => {
      const field = input.closest('.field');
      if (!field) return;
      field.classList.toggle('is-invalid', Boolean(key));
      const box = field.querySelector('.field__err');
      if (box) box.textContent = key ? t(key) : '';
      input.setAttribute('aria-invalid', key ? 'true' : 'false');
    };
    const check = (input) => {
      const v = (input.type === 'password' || input.dataset.pwToggle) ? input.value : input.value.trim();   // 비밀번호는 보이게 해도 앞뒤 공백 그대로
      if (!input.required && !v) { setErr(input, null); return true; }
      let key = v ? null : input.type === 'file' ? 'errFileRequired' : 'errRequired';
      const rule = RULES[input.dataset.rule];
      const kept = input.dataset.keep && v === input.dataset.keep;   // 예전부터 쓰던 값을 그대로 두는 것은 통과
      if (!key && rule && !kept) { const r = rule(v, input); key = r === true ? null : r; }
      if (!key && input.dataset.match) {
        const other = form.elements[input.dataset.match];
        if (other && other.value !== input.value) key = 'errPwMatch';
      }
      setErr(input, key);
      return !key;
    };
    const FIELDS = '.field input, .field textarea, .field select';
    const inputs = () => [...form.querySelectorAll(FIELDS)].filter((el) => !el.readOnly && !el.disabled && !el.closest('[hidden]'));
    /* 틀린 칸은 고치는 즉시 다시 검사 (칸을 벗어날 때 검사하면 문구가 사라지며 화면이 움직여 버튼 클릭이 빗나감) */
    form.addEventListener('input', (e) => {
      const el = e.target;
      if (el.matches(FIELDS) && el.closest('.field').classList.contains('is-invalid')) check(el);
      if (el.name && form.querySelector(`[data-match="${el.name}"]`)) {
        const m = form.querySelector(`[data-match="${el.name}"]`);
        if (m.closest('.field').classList.contains('is-invalid')) check(m);
      }
    });
    form.addEventListener('change', (e) => {
      const el = e.target;
      if (el.matches('.field input[type="file"], .field select') && el.closest('.field').classList.contains('is-invalid')) check(el);
    });
    const validate = () => {
      const bad = inputs().filter((el) => !check(el));
      if (bad.length) bad[0].focus();
      return !bad.length;
    };
    const clear = () => inputs().forEach((el) => setErr(el, null));
    return { validate, check, setErr, clear };
  };

  /* 동의 체크: [data-agree-all] 이 나머지 [data-agree] 를 한꺼번에 켜고 끔 */
  const bindAgree = (box) => {
    if (!box) return { ok: () => true, values: () => ({}) };
    const all = box.querySelector('[data-agree-all]');
    const items = [...box.querySelectorAll('[data-agree]')];
    const sync = () => { if (all) all.checked = items.every((i) => i.checked); };
    if (all) all.addEventListener('change', () => { items.forEach((i) => { i.checked = all.checked; }); box.classList.remove('is-invalid'); });
    items.forEach((i) => i.addEventListener('change', () => { sync(); if (items.filter((x) => x.required).every((x) => x.checked)) box.classList.remove('is-invalid'); }));
    return {
      ok: () => {
        const good = items.filter((i) => i.required).every((i) => i.checked);
        box.classList.toggle('is-invalid', !good);
        const err = box.querySelector('.agree__err');
        if (err) err.textContent = good ? '' : window.PM.t('errAgree');
        if (!good) (items.find((i) => i.required && !i.checked) || all).focus();
        return good;
      },
      values: () => Object.fromEntries(items.map((i) => [i.dataset.agree, i.checked])),
    };
  };

  /* 비밀번호 칸: 오른쪽 눈 모양 버튼으로 보이기 ↔ 숨기기 (모든 .field 의 비밀번호 칸에 자동으로 붙음) */
  const EYE = '<svg class="pw__show" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>'
    + '<svg class="pw__hide" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/></svg>';
  const toggles = [];
  const label = (btn) => {
    const shown = btn.getAttribute('aria-pressed') === 'true';
    btn.setAttribute('aria-label', window.PM ? window.PM.t(shown ? 'pwHide' : 'pwShow') : '');
  };
  document.querySelectorAll('.field input[type="password"]').forEach((input) => {
    input.dataset.pwToggle = '1';   // (data-pw 는 비밀번호 변경 양식 이름이라 겹치지 않게)
    const wrap = document.createElement('div');
    wrap.className = 'pw';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pw__toggle';
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-controls', input.id);
    btn.innerHTML = EYE;
    wrap.appendChild(btn);
    label(btn);
    toggles.push(btn);
    const set = (show) => {
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(show));
      label(btn);
    };
    btn.addEventListener('click', () => {
      const pos = input.selectionStart;
      set(input.type === 'password');
      input.focus();
      if (pos != null) { try { input.setSelectionRange(pos, pos); } catch (e) { /* 일부 브라우저 */ } }
    });
    /* 양식을 비우거나(로그인·변경 완료) 다른 화면으로 넘어갈 때는 다시 숨김 */
    if (input.form) input.form.addEventListener('reset', () => set(false));
  });
  if (window.PM) window.PM.onLang(() => toggles.forEach(label));

  /* 새 비밀번호 칸 아래 = 시안 B '막대 + 남은 조건 한 줄' (사장님 지시 2026-12-23 · 회원가입 · 비밀번호 찾기 · 비밀번호 변경 같음):
     얇은 막대 다섯 칸이 조건을 맞출 때마다 초록으로 차고, 아래 한 줄은 — 비었을 때 조건 안내(pwHint · 입력 칸 안 예시 문구는 없앰)
     · 입력 중 '남은 조건 · 특수문자' · 다 맞추면 '✓ 사용할 수 있는 비밀번호입니다'
     비밀번호 확인 칸(data-match) 아래: 같으면 '✓ 비밀번호가 일치합니다' */
  const tr = (k) => (window.PM ? window.PM.t(k) : k);
  const painters = [];
  document.querySelectorAll('.field input[data-rule="password"]').forEach((input) => {
    const box = document.createElement('div');
    box.className = 'pw-meter';
    box.innerHTML = `<div class="pw-meter__bar" aria-hidden="true">${PW_CHECKS.map(() => '<i></i>').join('')}</div><p class="pw-meter__msg" aria-live="polite"></p>`;
    const field = input.closest('.field');
    field.insertBefore(box, field.querySelector('.field__err'));
    const bars = [...box.querySelectorAll('i')];
    const msg = box.querySelector('.pw-meter__msg');
    const paint = () => {
      const v = input.value;
      const left = PW_CHECKS.filter(([, ok]) => !ok(v)).map(([key]) => key);
      const done = v ? PW_CHECKS.length - left.length : 0;
      bars.forEach((b, i) => b.classList.toggle('on', i < done));
      box.classList.toggle('is-ok', Boolean(v) && !left.length);
      msg.textContent = !v ? tr('pwHint') : !left.length ? tr('pwAllOk') : `${tr('pwLeft')} · `;
      if (v && left.length) {
        const b = document.createElement('b');
        b.textContent = left.map(tr).join(' · ');
        msg.append(b);
      }
    };
    paint();
    input.addEventListener('input', paint);
    if (input.form) input.form.addEventListener('reset', () => setTimeout(paint, 0));
    painters.push(paint);
  });
  document.querySelectorAll('.field input[data-match]').forEach((input) => {
    const other = input.form && input.form.elements[input.dataset.match];
    if (!other) return;
    const field = input.closest('.field');
    const ok = document.createElement('p');
    ok.className = 'pw-match';
    ok.setAttribute('aria-live', 'polite');
    ok.hidden = true;
    field.insertBefore(ok, field.querySelector('.field__err'));
    const paint = () => {
      const same = Boolean(input.value) && input.value === other.value;
      ok.hidden = !same;
      ok.textContent = same ? tr('pwMatchOk') : '';
    };
    input.addEventListener('input', paint);
    other.addEventListener('input', paint);
    input.form.addEventListener('reset', () => setTimeout(paint, 0));
    painters.push(paint);
  });
  if (window.PM) window.PM.onLang(() => painters.forEach((fn) => fn()));

  window.PM_FORM = { bind, bindAgree, digits, bizOk, rules: RULES };
})();
