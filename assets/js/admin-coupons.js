/* PLANT MATTER — 마이페이지 › 관리자 › 이용자 관리 › 쿠폰 (관리자 계정만 · 시안 A '목록 먼저형' · 사장님 지시 2027-01-01)
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요.
   ▸ 위: 쿠폰 N + [새 쿠폰 만들기] (누르면 양식이 펼쳐짐) → 만든 쿠폰 목록 (받은 분 · 쓴 분 · [중단] · [다시 시작] · [삭제])
   ▸ 만든 쿠폰의 내용은 고치지 않음 (이미 받은 분이 있을 수 있어서) — 중단하거나, 아무도 안 썼으면 삭제하고 새로 만듦
   ▸ 회원에게 메일은 가지 않음 — 마이페이지 › 쿠폰과 결제 화면에 바로 보임 (손님 쪽 coupons.js)
   DB: supabase/web53 — admin_coupons · admin_coupon_create · admin_coupon_stop · admin_coupon_delete (모두 관리자인지 서버가 다시 확인)
   admin-users.js 가 틀을 그린 뒤 PM_COUPON_ADMIN(칸, 도구) 로 부름 */
window.PM_COUPON_ADMIN = (sec, { db, esc, errText, toast }) => {
  const num = (n) => Number(n || 0).toLocaleString('ko-KR');
  const dot = (d) => String(d || '').slice(0, 10).replace(/-/g, '.');
  const digits = (v) => Number(String(v || '').replace(/[^\d]/g, '')) || 0;
  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);   // 한국 날짜
  const TARGET = { all: '모든 상품', plant: '식물', product: '제품' };
  const STATE = { on: '진행 중', soon: '시작 전', ended: '기한 지남', stopped: '중단' };
  const ERR = {
    coupon_past: '끝나는 날이 이미 지났습니다.',
    coupon_code_taken: '이미 있는 코드입니다. 다른 코드를 적어 주세요.',
    coupon_code: '쿠폰 코드는 한글 · 영문 · 숫자 4~20자로 적어 주세요.',
    coupon_members: '쿠폰을 받을 회원을 골라 주세요.',
    coupon_used: '이미 쓴 분이 있어 삭제할 수 없습니다. 더 쓰지 못하게 하려면 [중단]을 눌러 주세요.',
    coupon_missing: '이미 지워진 쿠폰입니다. 목록을 새로 열어 주세요.',
  };
  const say = (err) => { const m = (err && err.message) || ''; const k = Object.keys(ERR).find((x) => m.includes(x)); return k ? ERR[k] : errText(err); };

  let list = null;
  let open = false;
  let picked = new Map();   // 고른 회원 user_id → 이름

  const input = (label, name, unit = '', attr = '') => `<label class="adu-f"><span>${label}</span><span class="cpa-in"><input name="${name}" autocomplete="off" ${attr}>${unit ? `<em>${unit}</em>` : ''}</span></label>`;
  const won = 'inputmode="numeric" maxlength="11" data-won';
  const seg = (label, name, opts) => `<div class="adu-f" role="radiogroup" aria-label="${label}"><span>${label}</span><div class="adu-seg">${opts.map(([v, x], i) => `<label class="adu-seg__o"><input type="radio" name="${name}" value="${v}"${i ? '' : ' checked'}><span>${x}</span></label>`).join('')}</div></div>`;
  sec.innerHTML = `
    <div class="cpa-top"><p>쿠폰 <b data-cpa-n></b></p><button class="btn-line" type="button" data-cpa-open aria-expanded="false">새 쿠폰 만들기</button></div>
    <form class="cpa-form" data-cpa-form novalidate hidden>
      ${input('쿠폰 이름 (손님에게 보입니다)', 'name', '', 'maxlength="40"')}
      ${seg('할인 방식', 'kind', [['amount', '금액'], ['percent', '%'], ['ship', '무료 배송']])}
      <div class="cpa-two">
        <div data-cpa-k="amount">${input('할인 금액', 'off', '원', won)}</div>
        <div data-cpa-k="percent" hidden>${input('할인율', 'percent', '%', 'inputmode="numeric" maxlength="3"')}</div>
        <div data-cpa-k="percent" hidden>${input('최대 할인 (비우면 없음)', 'max_off', '원', won)}</div>
        ${input('최소 주문 금액 (비우면 없음)', 'min_order', '원', won)}
      </div>
      ${seg('쓸 수 있는 상품', 'target', Object.entries(TARGET))}
      <div class="cpa-two">${input('시작', 'starts_on', '', 'type="date"')}${input('끝 (비우면 기한 없음)', 'ends_on', '', 'type="date"')}</div>
      ${seg('누구에게', 'audience', [['code', '코드 아는 분'], ['all', '모든 회원'], ['pick', '회원 고르기']])}
      <div data-cpa-a="code">${input('쿠폰 코드 (한글 · 영문 · 숫자 4~20자)', 'code', '', 'maxlength="24" autocapitalize="characters" spellcheck="false"')}</div>
      <div data-cpa-a="pick" hidden>
        <div class="adu-f"><span>받을 회원</span></div>
        <div class="adu-search cpa-find"><input name="q" type="search" maxlength="60" autocomplete="off" placeholder="아이디 · 이메일 · 휴대폰 번호" aria-label="쿠폰을 받을 회원 찾기"><button class="btn-line" type="button" data-cpa-find>찾기</button></div>
        <ul class="cpa-hits" data-cpa-hits hidden></ul>
        <div class="cpa-who" data-cpa-who hidden></div>
      </div>
      <p class="adu-err" data-cpa-err role="alert" hidden></p>
      <button class="btn-buy cpa-go" type="submit">쿠폰 만들기</button>
      <p class="cpa-note">만든 쿠폰의 내용은 고칠 수 없습니다. 회원에게 메일은 가지 않고, 마이페이지 쿠폰과 결제 화면에 바로 보입니다.</p>
    </form>
    <div data-cpa-list><p class="adu__msg">불러오는 중…</p></div>`;
  const $ = (s) => sec.querySelector(s);
  const form = $('[data-cpa-form]');
  const F = form.elements;
  const openBtn = $('[data-cpa-open]');

  const setOpen = (on) => {
    open = on;
    form.hidden = !on;
    openBtn.textContent = on ? '닫기' : '새 쿠폰 만들기';
    openBtn.setAttribute('aria-expanded', String(on));
  };
  const fail = (text, field) => { const e = $('[data-cpa-err]'); e.textContent = text || ''; e.hidden = !text; if (field) field.focus(); };
  const sync = () => {
    form.querySelectorAll('[data-cpa-k]').forEach((x) => { x.hidden = x.dataset.cpaK !== F.kind.value; });
    form.querySelectorAll('[data-cpa-a]').forEach((x) => { x.hidden = x.dataset.cpaA !== F.audience.value; });
  };
  const renderWho = () => {
    const el = $('[data-cpa-who]');
    el.hidden = !picked.size;
    el.innerHTML = [...picked].map(([id, n]) => `<button type="button" data-cpa-drop="${esc(id)}" aria-label="${esc(n)} 빼기">${esc(n)}<i aria-hidden="true">×</i></button>`).join('');
  };
  const clear = () => {
    form.reset();
    picked = new Map();
    F.starts_on.value = today();
    $('[data-cpa-hits]').hidden = true;
    fail('');
    sync();
    renderWho();
  };

  /* ---------- 목록 ---------- */
  const value = (c) => (c.kind === 'ship' ? '무료 배송' : `${c.kind === 'percent' ? `${c.value}%` : `${num(c.value)}원`} 할인`);
  const cond = (c) => [TARGET[c.target], c.min_order ? `${num(c.min_order)}원 이상` : '', c.max_off ? `최대 ${num(c.max_off)}원` : '',
    c.state === 'soon' ? `${dot(c.starts_on)}부터` : '', c.ends_on ? `${dot(c.ends_on)}까지` : '기한 없음'].filter(Boolean).join(' · ');
  const who = (c) => [c.audience === 'code' ? `코드 ${c.code}` : c.audience === 'all' ? '모든 회원' : '고른 회원',
    c.audience === 'all' ? '' : `받은 분 ${num(c.given)}명`, `쓴 분 ${num(c.used)}명`].filter(Boolean).join(' · ');
  const render = () => {
    $('[data-cpa-n]').textContent = list ? num(list.length) : '';
    const el = $('[data-cpa-list]');
    if (!list) return;
    el.innerHTML = list.length ? `<ul class="adu-list cpa-list">${list.map((c) => `<li class="adu-m${c.state === 'ended' || c.state === 'stopped' ? ' is-end' : ''}" data-id="${esc(c.id)}">
      <div class="cpa-h"><p class="cpa-nm">${esc(c.name)} <span class="cpa-st">${STATE[c.state] || ''}</span></p><p class="cpa-v">${esc(value(c))}</p></div>
      <p class="cpa-sm">${esc(cond(c))}</p>
      <div class="cpa-h"><p class="cpa-sm">${esc(who(c))}</p><p class="cpa-act">${c.state === 'stopped' ? '<button type="button" data-cpa-act="resume">다시 시작</button>' : c.state === 'ended' ? '' : '<button type="button" data-cpa-act="stop">중단</button>'}${c.used ? '' : '<button type="button" data-cpa-act="delete">삭제</button>'}</p></div>
    </li>`).join('')}</ul>` : '<p class="adu__msg">만든 쿠폰이 없습니다.</p>';
  };
  const load = async () => {
    const { data, error } = await db().rpc('admin_coupons');
    if (error) { list = null; $('[data-cpa-list]').innerHTML = `<p class="adu-err">${esc(say(error))}</p>`; return; }
    list = data || [];
    render();
  };

  /* ---------- 회원 고르기 ---------- */
  const find = async () => {
    const el = $('[data-cpa-hits]');
    const q = F.q.value.trim();
    if (!q) { F.q.focus(); return; }
    el.hidden = false;
    el.innerHTML = '<li class="adu__msg">찾는 중…</li>';
    const { data, error } = await db().rpc('admin_members', { p_query: q });
    if (error) { el.innerHTML = `<li class="adu-err">${esc(say(error))}</li>`; return; }
    el.innerHTML = (data || []).length ? data.slice(0, 20).map((m) => `<li><button type="button" data-cpa-pick="${esc(m.user_id)}" data-n="${esc(m.member_id || m.email)}"><b>${esc(m.member_id || '—')}</b> <span>${esc(m.email || '')}</span></button></li>`).join('') : '<li class="adu__msg">찾은 회원이 없습니다.</li>';
  };

  sec.addEventListener('click', async (e) => {
    if (e.target.closest('[data-cpa-open]')) { if (!open) clear(); setOpen(!open); if (open) F.name.focus({ preventScroll: true }); return; }
    if (e.target.closest('[data-cpa-find]')) { find(); return; }
    const pick = e.target.closest('[data-cpa-pick]');
    if (pick) { picked.set(pick.dataset.cpaPick, pick.dataset.n); renderWho(); fail(''); $('[data-cpa-hits]').hidden = true; F.q.value = ''; F.q.focus(); return; }
    const drop = e.target.closest('[data-cpa-drop]');
    if (drop) { picked.delete(drop.dataset.cpaDrop); renderWho(); return; }
    const act = e.target.closest('[data-cpa-act]');
    if (!act) return;
    const c = (list || []).find((x) => String(x.id) === act.closest('[data-id]').dataset.id);
    const a = act.dataset.cpaAct;
    if (a !== 'resume' && !act.classList.contains('is-sure')) {   // 중단 · 삭제는 두 번 눌러서
      act.classList.add('is-sure');
      act.textContent = a === 'stop' ? '한 번 더 누르면 중단' : '한 번 더 누르면 삭제';
      setTimeout(() => { if (act.isConnected && act.classList.contains('is-sure')) { act.classList.remove('is-sure'); act.textContent = a === 'stop' ? '중단' : '삭제'; } }, 4000);
      return;
    }
    act.disabled = true;
    const { error } = a === 'delete' ? await db().rpc('admin_coupon_delete', { p_id: c.id }) : await db().rpc('admin_coupon_stop', { p_id: c.id, p_stop: a === 'stop' });
    if (error) toast(say(error)); else toast({ stop: '쿠폰을 중단했습니다', resume: '쿠폰을 다시 시작했습니다', delete: '쿠폰을 삭제했습니다' }[a]);
    load();
  });
  form.addEventListener('change', sync);
  form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.name === 'q') { e.preventDefault(); find(); } });
  form.addEventListener('input', (e) => {
    fail('');
    if (e.target.hasAttribute('data-won')) { const n = digits(e.target.value); const v = n ? num(n) : ''; if (v !== e.target.value) e.target.value = v; }
    if (e.target.name === 'percent') e.target.value = e.target.value.replace(/[^\d]/g, '');
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    fail('');
    const kind = F.kind.value;
    const aud = F.audience.value;
    const name = F.name.value.trim();
    const val = kind === 'amount' ? digits(F.off.value) : kind === 'percent' ? digits(F.percent.value) : 0;
    const code = F.code.value.replace(/[\s-]/g, '').toUpperCase();
    if (!name) { fail('쿠폰 이름을 적어 주세요.', F.name); return; }
    if (kind === 'amount' && val < 100) { fail('할인 금액은 100원 이상으로 적어 주세요.', F.off); return; }
    if (kind === 'percent' && (val < 1 || val > 100)) { fail('할인율은 1~100 사이로 적어 주세요.', F.percent); return; }
    if (F.ends_on.value && F.ends_on.value < (F.starts_on.value || today())) { fail('끝나는 날이 시작하는 날보다 빠릅니다.', F.ends_on); return; }
    if (F.ends_on.value && F.ends_on.value < today()) { fail(ERR.coupon_past, F.ends_on); return; }
    if (aud === 'code' && !/^[0-9A-Z가-힣]{4,20}$/.test(code)) { fail(ERR.coupon_code, F.code); return; }
    if (aud === 'pick' && !picked.size) { fail(ERR.coupon_members, F.q); return; }
    const btn = form.querySelector('.cpa-go');
    btn.disabled = true;
    const { error } = await db().rpc('admin_coupon_create', { p: {
      name, kind, value: val, max_off: kind === 'percent' ? digits(F.max_off.value) || null : null, min_order: digits(F.min_order.value),
      target: F.target.value, starts_on: F.starts_on.value, ends_on: F.ends_on.value, audience: aud, code: aud === 'code' ? code : '', members: aud === 'pick' ? [...picked.keys()] : [],
    } });
    btn.disabled = false;
    if (error) { fail(say(error)); return; }
    toast('쿠폰을 만들었습니다');
    setOpen(false);
    load();
  });
  clear();
  return load;
};
