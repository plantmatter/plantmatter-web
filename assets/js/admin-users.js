/* PLANT MATTER — 마이페이지 › 관리자 › 이용자 관리 (관리자 계정만 · 사장님 지시 2026-12)
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요.
   ▸ 위: 한눈에 (오늘 방문자 · 최근 7일 방문자 · 최근 30일 페이지뷰 · 회원 수)
   ▸ 가입자: 아이디 · 이메일 · 휴대폰 찾기 → [관리] 를 열면 적립금 지급 · 차감(사유는 회원 마이페이지에 그대로 보임) · 내역 · 이용 제한
     이용 제한 (사장님 지시 2026-12) = 3일 이용 정지 · 7일 이용 정지 · 탈퇴 처리 중 하나 + 사유 (관리자 계정은 안 됨)
       이용 정지: 그 기간 웹 · 앱 로그인 불가, 기간이 끝나면 저절로 풀림 · [정지 풀기] · 회원 안내 메일 문구(메일 쓰기 · 복사) — supabase/web29
       탈퇴 처리 = 계정 전체 삭제 (회원 본인 탈퇴와 같음) · 먼저 안내 메일로 소명 기회 → 아이디를 한 번 더 입력 + 체크 · 진행 중인 주문이 있으면 안 됨
   ▸ 1:1 문의 (사장님 지시 2026-12-10): 하단 '1:1 문의하기'(/inquiry/)로 들어온 문의 — 답변 대기 · 답변 완료 · 전체 · 찾기
     답변을 쓰고 [답변 저장]을 누르면 Edge Function 'wholesale-inquiry'(kind=support_answer)가 저장하고 고객에게 답변 메일 (회원은 /inquiry/ 에서도 봄) — supabase/web34
   ▸ 쿠폰 (사장님 지시 2027-01-01): 만들기 · 중단 · 삭제 — admin-coupons.js · supabase/web53
   ▸ 방문 통계: 최근 14일 방문자 막대(마우스를 올리면 페이지뷰 · 모바일) · 표로 보기 · 많이 본 페이지 · 유입 경로 (최근 30일)
     방문은 layout.js 가 페이지를 열 때 log_visit 으로 셈 — 쿠키 · 저장소 식별자 없음, 같은 날 같은 사람은 한 명 (supabase/web28)
   DB: supabase/web26_points · web27_points_admin · web28_admin_users · web29_member_suspend (모두 관리자인지 서버가 다시 확인) */
(() => {
  const box = document.querySelector('[data-adm-users]');
  if (!box) return;
  const body = box.querySelector('[data-adu-body]');
  const A = window.PM_AUTH;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const won = (n) => `₩ ${Number(n || 0).toLocaleString('ko-KR')}`;
  const num = (n) => Number(n || 0).toLocaleString('ko-KR');
  const ymd = (iso) => { if (!iso) return '—'; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\s/g, '').replace(/\.$/, ''); };
  const when = (iso) => (iso ? new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
  const longWhen = (d) => new Date(d).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const longDay = (d) => new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' });
  const shortDay = (d) => new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' }).replace(/\.\s*/g, '.').replace(/\.$/, '');
  const phoneFmt = (p) => (p && p.length === 11 ? `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}` : p || '—');
  const toast = (t) => (window.PM && PM.toast ? PM.toast(t) : null);
  const db = () => (A && A.client ? A.client() : null);
  const ERR = {
    open_orders: '진행 중인 주문(입금 대기 · 결제 완료 · 배송 중)이 있어 탈퇴 처리할 수 없습니다. 주문을 먼저 마무리해 주세요.',
    confirm_mismatch: '확인용 아이디가 맞지 않습니다.',
    reason_required: '사유를 적어 주세요.',
    target_admin: '관리자 계정은 이용을 제한할 수 없습니다.',
    self: '본인 계정은 여기서 제한할 수 없습니다.',
    days_invalid: '정지 기간은 3일 또는 7일 중에서 골라 주세요.',
    member_missing: '회원 정보를 찾지 못했습니다 (이미 탈퇴했을 수 있습니다).',
    insufficient: '보유 적립금보다 많이 차감할 수 없습니다.',
    note_required: '사유를 적어 주세요.',
    amount_invalid: '금액을 확인해 주세요 (1원 ~ 1,000만 원).',
    review_missing: '이미 지워진 리뷰입니다. 목록을 새로 열어 주세요.',
    'not admin': '관리자 계정만 할 수 있습니다.',
  };
  const errText = (err) => {
    const m = (err && (err.message || err.error_description)) || String(err || '');
    const k = Object.keys(ERR).find((x) => m.includes(x));
    if (k) return ERR[k];
    if (/admin_suspend_member|admin_unsuspend_member/i.test(m)) return 'DB 준비가 필요합니다 — supabase/web29_member_suspend.sql 을 실행해 주세요.';
    if (/admin_members|admin_visit_stats|admin_delete_member|function .* does not exist/i.test(m)) return 'DB 준비가 필요합니다 — supabase/web28_admin_users.sql 을 실행해 주세요.';
    return `처리하지 못했습니다: ${m}`;
  };

  let isAdmin = null;
  let started = false;
  let tab = 'members';
  let stats = null;
  let members = [];
  let openId = '';

  /* ---------- 틀 ---------- */
  const shell = () => {
    body.innerHTML = `
      <dl class="adu-sum" data-adu-sum><div><dt>오늘 방문자</dt><dd>…</dd></div></dl>
      <div class="adu-tabs" role="tablist">
        <button class="pill" type="button" role="tab" data-adu-tab="members">가입자</button>
        <button class="pill" type="button" role="tab" data-adu-tab="inquiries">1:1 문의<b class="adu-tab__n" data-adu-inq-n hidden></b></button>
        <button class="pill" type="button" role="tab" data-adu-tab="reviews">리뷰</button>
        <button class="pill" type="button" role="tab" data-adu-tab="coupons">쿠폰</button>
        <button class="pill" type="button" role="tab" data-adu-tab="visits">방문 통계</button>
      </div>
      <section data-adu-sec="members">
        <form class="adu-search" data-adu-search role="search">
          <input name="q" type="search" maxlength="60" autocomplete="off" placeholder="아이디 · 이메일 · 휴대폰 번호 (비우면 최근 가입 순)" aria-label="회원 찾기">
          <button class="btn-line" type="submit">찾기</button>
        </form>
        <div data-adu-members><p class="adu__msg">불러오는 중…</p></div>
      </section>
      <section data-adu-sec="inquiries" hidden>
        <div class="ado-filter" data-adu-inq-filter role="group" aria-label="1:1 문의"></div>
        <form class="adu-search" data-adu-inq-search role="search">
          <input name="q" type="search" maxlength="60" autocomplete="off" placeholder="이름 · 이메일 · 아이디 · 제목 · 내용 · 주문번호" aria-label="문의 찾기">
          <button class="btn-line" type="submit">찾기</button>
        </form>
        <div data-adu-inqs><p class="adu__msg">불러오는 중…</p></div>
      </section>
      <section data-adu-sec="reviews" hidden>
        <div class="ado-filter" data-adu-rv-filter role="group" aria-label="리뷰"></div>
        <form class="adu-search" data-adu-rv-search role="search">
          <input name="q" type="search" maxlength="60" autocomplete="off" placeholder="제품 · 내용 · 이름 · 주문번호" aria-label="리뷰 찾기">
          <button class="btn-line" type="submit">찾기</button>
        </form>
        <div data-adu-rvs><p class="adu__msg">불러오는 중…</p></div>
      </section>
      <section class="cpa" data-adu-sec="coupons" hidden></section>
      <section data-adu-sec="visits" hidden><div data-adu-visits><p class="adu__msg">불러오는 중…</p></div></section>`;
    setTab(tab);
  };
  const setTab = (t) => {
    tab = t;
    body.querySelectorAll('[data-adu-tab]').forEach((b) => {
      const on = b.dataset.aduTab === t;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    body.querySelectorAll('[data-adu-sec]').forEach((s) => { s.hidden = s.dataset.aduSec !== t; });
  };

  /* 탭을 누르면 옆으로 넘기며 바뀜 (layout.js PM_SLIDE · 관리자 페이지 탭과 같은 효과 · 사장님 지시 2026-12-10) */
  const slideTab = (t) => {
    if (t === tab) return;
    const order = [...body.querySelectorAll('[data-adu-tab]')].map((b) => b.dataset.aduTab);
    const sec = (k) => body.querySelector(`[data-adu-sec="${k}"]`);
    const go = () => setTab(t);
    if (window.PM_SLIDE) window.PM_SLIDE([sec(tab)], () => [sec(t)], Math.sign(order.indexOf(t) - order.indexOf(tab)), go); else go();
  };

  /* ---------- 한눈에 · 방문 통계 ---------- */
  const PAGE_NAMES = { '/': '홈', '/plant/': 'PLANT 목록', '/products/': 'PRODUCT 목록', '/collaboration/': 'COLLAB 목록', '/matter/': 'MATTER 목록', '/contact/': 'CONTACT', '/account/': '마이페이지 · 로그인', '/checkout/': '주문/결제', '/checkout/success/': '결제 완료', '/checkout/fail/': '결제 실패', '/terms/': '이용약관', '/privacy/': '개인정보처리방침' };
  const pageName = (path) => {
    const m = String(path).match(/^(\/ja)?(\/[^?]*)(?:\?id=(.+))?$/);
    if (!m) return path;
    const [, ja, base, id] = m;
    let name = PAGE_NAMES[base] || base;
    if (id && base === '/product/') {
      const S = window.PM_SHOP;
      const p = S && S.find ? S.find(id) : null;
      name = `상품 · ${p && S.nameOf ? S.nameOf(p, 'ko') : id}`;
    } else if (id && base === '/event/') name = `행사 · ${id.slice(0, 8)}`;
    return ja ? `${name} (日本語)` : name;
  };
  const renderSum = () => {
    const el = body.querySelector('[data-adu-sum]');
    if (!el) return;
    if (!stats) { el.innerHTML = '<div><dt>방문 통계</dt><dd>—</dd></div>'; return; }
    const s = stats.sum || {};
    const m = stats.members || {};
    el.innerHTML = `
      <div><dt>오늘 방문자</dt><dd>${num(s.today_visitors)}</dd></div>
      <div><dt>최근 7일 방문자</dt><dd>${num(s.week_visitors)}</dd></div>
      <div><dt>최근 30일 페이지뷰</dt><dd>${num(s.month_views)}</dd></div>
      <div><dt>회원</dt><dd>${num(m.total)}<small>${m.today ? `오늘 +${num(m.today)}` : `7일 +${num(m.week)}`}</small></dd></div>`;
  };
  const dayLabel = (d) => { const x = new Date(`${d}T00:00:00+09:00`); return `${x.getMonth() + 1}/${x.getDate()}`; };
  const dayFull = (d) => new Date(`${d}T00:00:00+09:00`).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' });
  const renderVisits = () => {
    const el = body.querySelector('[data-adu-visits]');
    if (!el) return;
    if (!stats) { el.innerHTML = '<p class="adu__msg">방문 통계를 불러오지 못했습니다.</p>'; return; }
    const daily = stats.daily || [];
    const max = Math.max(0, ...daily.map((d) => d.visitors));
    const top = Math.max(1, max);
    const last = daily.length - 1;
    const cols = daily.map((d, i) => {
      const h = d.visitors ? Math.max(2, Math.round((d.visitors / top) * 100)) : 0;
      const tip = `${dayFull(d.day)} · 방문자 ${num(d.visitors)}명 · 페이지뷰 ${num(d.views)}회 · 모바일 ${num(d.mobile)}명`;
      return `<div class="adu-col${i === last ? ' is-today' : ''}" tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(tip)}">
          <span class="adu-col__plot">${i === last || (d.visitors === max && max > 0) ? `<span class="adu-col__val" style="bottom:${h}%">${num(d.visitors)}</span>` : ''}<span class="adu-col__bar" style="height:${h}%"></span></span>
          <span class="adu-col__x">${esc(dayLabel(d.day))}</span>
        </div>`;
    }).join('');
    const list = (rows, key, label) => (rows && rows.length
      ? `<ol class="adu-rank">${rows.map((r) => `<li><span>${esc(label(r[key]))}</span><b>${num(r.views)}</b></li>`).join('')}</ol>`
      : '<p class="adu__msg">아직 기록이 없습니다.</p>');
    const mobile = daily.reduce((a, d) => a + d.mobile, 0);
    const visitors = daily.reduce((a, d) => a + d.visitors, 0);
    el.innerHTML = `
      <figure class="adu-chart">
        <figcaption class="adu-chart__cap"><b>최근 ${daily.length}일 방문자</b><span>같은 날 같은 사람은 한 명 · 관리자 기기 · 검색 로봇 제외${visitors ? ` · 모바일 ${Math.round((mobile / visitors) * 100)}%` : ''}</span></figcaption>
        <div class="adu-chart__plot" data-adu-plot>
          <span class="adu-chart__max">${num(max)}명</span>
          ${cols}
          <div class="adu-tip" data-adu-tip hidden></div>
        </div>
        ${max === 0 ? '<p class="adu__msg">아직 방문 기록이 없습니다. 오늘(2026년 12월 9일)부터 셉니다.</p>' : ''}
      </figure>
      <details class="adu-table">
        <summary>표로 보기</summary>
        <table><thead><tr><th>날짜</th><th>방문자</th><th>페이지뷰</th><th>모바일</th></tr></thead>
          <tbody>${daily.slice().reverse().map((d) => `<tr><td>${esc(dayFull(d.day))}</td><td>${num(d.visitors)}</td><td>${num(d.views)}</td><td>${num(d.mobile)}</td></tr>`).join('')}</tbody></table>
      </details>
      <div class="adu-two">
        <section><h3 class="adu-h">많이 본 페이지 <small>최근 30일 · 페이지뷰</small></h3>${list(stats.pages, 'path', pageName)}</section>
        <section><h3 class="adu-h">유입 경로 <small>최근 30일 · 다른 사이트에서 온 방문</small></h3>${list(stats.refs, 'ref', (x) => x)}</section>
      </div>`;
  };
  const loadStats = async () => {
    const c = db();
    if (!c) return;
    const { data, error } = await c.rpc('admin_visit_stats', { p_days: 14 });
    stats = error ? null : data;
    if (error) console.error(error);
    renderSum();
    renderVisits();
  };

  /* ---------- 이용 제한 (3일 · 7일 이용 정지 · 탈퇴 처리) ---------- */
  const LIMITS = { 3: '3일 이용 정지', 7: '7일 이용 정지', del: '탈퇴 처리' };
  const SIGN = 'PLANT MATTER 드림';
  /* 회원에게 보낼 안내 메일 문구 — 관리자가 메일 앱에서 고쳐 보낼 수 있음 (이용약관 제7조 ③ · ⑤) */
  const banMail = (m) => {
    const at = m.suspended_at ? new Date(m.suspended_at) : new Date();
    const until = new Date(m.suspended_until);
    const days = Math.max(1, Math.round((until - at) / 86400000));
    return {
      subject: '[PLANT MATTER] 계정 이용 정지 안내',
      body: [
        `안녕하세요, ${m.member_id || '회원'} 님. PLANT MATTER 입니다.`,
        '',
        '이용약관 제7조에 따라 회원님의 계정 이용을 아래와 같이 잠시 정지하게 되어 안내드립니다.',
        '',
        `· 정지 기간: ${longWhen(at)} ~ ${longWhen(until)} (${days}일)`,
        `· 사유: ${m.suspend_reason || ''}`,
        '',
        '정지 기간에는 웹사이트와 앱에 로그인하실 수 없으며, 이미 접수된 주문은 그대로 처리됩니다. 기간이 끝나면 따로 신청하지 않으셔도 다시 이용하실 수 있습니다.',
        '',
        '안내드린 내용에 대해 하실 말씀이 있으시면 이 메일로 회신해 주세요. 꼼꼼히 살펴본 뒤 답변드리겠습니다.',
        '',
        SIGN,
      ].join('\n'),
    };
  };
  const delMail = (m, reason) => ({
    subject: '[PLANT MATTER] 회원 자격 상실 예정 안내',
    body: [
      `안녕하세요, ${m.member_id || '회원'} 님. PLANT MATTER 입니다.`,
      '',
      '회원님의 계정 이용과 관련하여 아래 사유가 이용약관 제7조에 해당하여, 회원 자격 상실(탈퇴 처리)에 앞서 미리 안내드립니다.',
      '',
      `· 사유: ${reason || ''}`,
      '',
      `이 내용에 대해 소명하실 부분이 있으시면 ${longDay(Date.now() + 7 * 86400000)}까지 이 메일로 회신해 주세요. 보내 주신 내용을 충분히 살펴본 뒤 처리 여부를 결정하겠습니다.`,
      '',
      '기한까지 회신이 없으면 탈퇴 처리되며, 이때 회원 정보와 적립금은 삭제되어 되돌릴 수 없습니다. 주문 기록은 관련 법령에 따라 정해진 기간 동안 보관됩니다.',
      '',
      SIGN,
    ].join('\n'),
  });
  const mailHref = (m, mail) => `mailto:${encodeURI(m.email || '')}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`;
  const mailTools = (kind, href) => `<p class="adu-mail"><span>회원 안내 메일</span><a href="${esc(href)}" data-adu-mail="${kind}">메일 쓰기</a><button type="button" data-adu-copy="${kind}">문구 복사</button></p>`;
  const limitHtml = (m) => {
    if (m.is_admin) return '<p class="adu__msg">관리자 계정은 이용을 제한할 수 없습니다.</p>';
    const now = m.suspended_until ? `<div class="adu-ban-now">
          <p class="adu-ban-now__t"><b>${esc(longWhen(m.suspended_until))}까지 이용 정지 중</b>${m.suspend_reason ? `<span>사유: ${esc(m.suspend_reason)}</span>` : ''}</p>
          ${mailTools('ban', mailHref(m, banMail(m)))}
          <button class="btn-line adu-go" type="button" data-adu-unban>정지 풀기</button>
        </div>` : '';
    return `${now}
        <form class="adu-ban" data-adu-ban novalidate>
          <div class="adu-seg" role="radiogroup" aria-label="제한 방법">
            ${['3', '7', 'del'].map((k, i) => `<label class="adu-seg__o"><input type="radio" name="kind" value="${k}"${i === 0 ? ' checked' : ''}><span>${LIMITS[k]}</span></label>`).join('')}
          </div>
          <p class="adu-note" data-adu-ban-note></p>
          <label class="adu-f adu-f--wide"><span data-adu-reason-label>사유</span><input name="reason" maxlength="300" autocomplete="off" placeholder="예: 허위 주문 반복 · 다른 회원 정보 도용"></label>
          <div class="adu-ban__del" data-adu-del-only hidden>
            ${mailTools('del', '#')}
            <label class="adu-f adu-f--wide"><span>확인을 위해 아이디 <b>${esc(m.member_id || '')}</b> 를 그대로 입력</span><input name="confirm" maxlength="40" autocomplete="off" spellcheck="false"></label>
            <label class="adu-chk"><input type="checkbox" name="notified"> 회원에게 사유를 알리고 소명할 기회를 드렸습니다</label>
          </div>
          <p class="adu-err" data-adu-ban-err hidden></p>
          <button class="btn-line adu-del__go" type="submit" disabled>${LIMITS[3]}</button>
        </form>`;
  };
  const memberOf = (el) => { const li = el.closest('.adu-m'); return li ? members.find((x) => x.user_id === li.dataset.uid) : null; };
  /* 고른 방법에 맞게 설명 · 칸 · 버튼을 바꿈 (입력할 때마다) */
  const syncBan = (form) => {
    const m = memberOf(form);
    if (!m) return;
    const k = form.elements.kind.value;
    const del = k === 'del';
    const reason = form.elements.reason.value.trim();
    form.querySelector('[data-adu-ban-note]').innerHTML = del
      ? `계정이 완전히 삭제되며 되돌릴 수 없습니다. 회원 정보 · 주소록 · 적립금 · 앱 기록이 함께 지워지고, 주문 기록은 법정 보관을 위해 남되 계정과의 연결만 끊깁니다.<br>이용약관 제7조 ⑤에 따라, 먼저 아래 안내 메일로 사유를 알리고 소명할 기회를 드린 뒤 처리해 주세요.${m.suspensions ? ` (지난 1년 이용 정지 ${num(m.suspensions)}회)` : ''}`
      : `${k}일 동안 웹사이트와 앱에 로그인할 수 없으며, 지금 정지하면 ${esc(longWhen(Date.now() + Number(k) * 86400000))}에 저절로 풀립니다. 이미 접수된 주문과 적립금은 그대로 둡니다.${m.suspended_until ? '<br>지금 정지 중인 회원이라 남은 기간 대신 지금부터 새로 셉니다.' : ''}`;
    form.querySelector('[data-adu-reason-label]').textContent = del ? '탈퇴 사유 (관리 기록에 1년 보관 · 안내 메일에 들어감)' : '정지 사유 (관리 기록에 1년 보관 · 안내 메일에 들어감)';
    const blocked = del && m.open_orders;
    form.querySelector('[data-adu-del-only]').hidden = !del || Boolean(blocked);
    const errEl = form.querySelector('[data-adu-ban-err]');
    if (blocked || errEl.dataset.auto) {
      errEl.textContent = blocked ? `진행 중인 주문 ${num(m.open_orders)}건이 있어 지금은 탈퇴 처리할 수 없습니다. 주문을 먼저 마무리해 주세요. (이용 정지는 할 수 있습니다)` : '';
      errEl.hidden = !blocked;
      errEl.dataset.auto = blocked ? '1' : '';
    }
    if (del) form.querySelector('[data-adu-mail="del"]').href = mailHref(m, delMail(m, reason));
    const btn = form.querySelector('[type=submit]');
    btn.textContent = LIMITS[k];
    btn.disabled = !reason || (del && (blocked || form.elements.confirm.value.trim() !== (m.member_id || '').trim() || !form.elements.notified.checked));
  };

  /* ---------- 가입자 ---------- */
  const memberHtml = (m) => {
    const open = openId === m.user_id;
    const orders = m.orders ? `주문 ${num(m.orders)}건 · ${won(m.orders_amount)}` : '주문 없음';
    return `<li class="adu-m${open ? ' is-open' : ''}" data-uid="${esc(m.user_id)}">
      <div class="adu-m__head">
        <p class="adu-m__id">${esc(m.member_id || '(아이디 없음)')}${m.is_admin ? '<span class="adu-badge">관리자</span>' : ''}${m.suspended_until ? `<span class="adu-badge is-ban">${esc(shortDay(m.suspended_until))}까지 이용 정지</span>` : ''}</p>
        <p class="adu-m__bal">적립금 <b>${won(m.balance)}</b></p>
      </div>
      <p class="adu-m__line">${esc(m.email || '—')} · ${esc(phoneFmt(m.phone))}</p>
      <p class="adu-m__line is-sub">가입 ${esc(ymd(m.joined_at))} · 최근 로그인 ${esc(m.last_sign_in_at ? ymd(m.last_sign_in_at) : '—')} · ${esc(orders)}${m.test_orders ? ` (테스트 ${num(m.test_orders)}건)` : ''}${m.open_orders ? ` · <span class="adu-warn">진행 중 ${num(m.open_orders)}건</span>` : ''}${m.marketing ? ' · 소식 받기 동의' : ''}${m.suspensions ? ` · 지난 1년 이용 정지 ${num(m.suspensions)}회` : ''}</p>
      <button class="btn-line adu-m__toggle" type="button" data-adu-open aria-expanded="${open}">${open ? '닫기' : '관리'}</button>
      ${open ? `<div class="adu-m__panel">
        <h4 class="adu-h">적립금 지급 · 차감</h4>
        <form class="adu-pts" data-adu-pts novalidate>
          <label class="adu-f"><span>구분</span><span class="select"><select name="sign"><option value="1">지급 (+)</option><option value="-1">차감 (−)</option></select><svg class="select__chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg></span></label>
          <label class="adu-f"><span>금액 (원)</span><input name="amount" inputmode="numeric" autocomplete="off" maxlength="9" placeholder="예: 1000"></label>
          <label class="adu-f adu-f--wide"><span>사유 (회원 마이페이지에 그대로 보임)</span><input name="note" maxlength="200" autocomplete="off" placeholder="예: 가입 축하 적립금 · 반품으로 회수"></label>
          <p class="adu-err" data-adu-err hidden></p>
          <button class="btn-line adu-go" type="submit">적립금 조정</button>
        </form>
        <ul class="adu-hist" data-adu-hist><li class="adu-hist__none">내역 불러오는 중…</li></ul>
        <h4 class="adu-h adu-h--danger">이용 제한</h4>
        ${limitHtml(m)}
      </div>` : ''}
    </li>`;
  };
  const renderMembers = () => {
    const el = body.querySelector('[data-adu-members]');
    if (!el) return;
    const q = (body.querySelector('[data-adu-search]').elements.q.value || '').trim();
    el.innerHTML = members.length ? `<ul class="adu-list">${members.map(memberHtml).join('')}</ul>` : `<p class="adu__msg">${q ? '찾는 회원이 없습니다.' : '아직 회원이 없습니다.'}</p>`;
    body.querySelectorAll('[data-adu-ban]').forEach(syncBan);
    if (openId) loadHist(openId);
  };
  const loadHist = async (uid) => {
    const list = body.querySelector(`.adu-m[data-uid="${CSS.escape(uid)}"] [data-adu-hist]`);
    if (!list) return;
    const { data, error } = await db().from('shop_points').select('kind,amount,note,order_id,created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(50);
    if (!list.isConnected) return;
    if (error) { list.innerHTML = `<li class="adu-hist__none">${esc(errText(error))}</li>`; return; }
    const KIND = { earn: '배송 완료 적립', revoke: '적립 회수', adjust: '수동 조정', use: '결제에 사용', refund: '사용 취소로 반환', bonus: '가입 축하 적립금', review: '리뷰 적립금' };   // review = 리뷰 300 · 500P (web52 · 빼기는 회수) · bonus = 회원가입 축하 1,000P (supabase/web46 · web57 — 2027-01-02 전 가입은 5,000P)
    list.innerHTML = data.length ? data.map((r) => `<li><span class="adu-hist__d">${esc(when(r.created_at))}</span><span>${esc(KIND[r.kind] || r.kind)}${r.order_id ? ` · ${esc(r.order_id)}` : ''}${(r.kind === 'adjust' || r.kind === 'review') && r.note ? ` · ${esc(r.note)}` : ''}</span><b class="${r.amount < 0 ? 'is-minus' : ''}">${r.amount > 0 ? '+' : '−'}${num(Math.abs(r.amount))}</b></li>`).join('') : '<li class="adu-hist__none">적립금 내역이 없습니다.</li>';
  };
  const loadMembers = async () => {
    const el = body.querySelector('[data-adu-members]');
    const q = (body.querySelector('[data-adu-search]').elements.q.value || '').trim();
    el.innerHTML = '<p class="adu__msg">불러오는 중…</p>';
    const { data, error } = await db().rpc('admin_members', { p_query: q });
    if (error) { el.innerHTML = `<p class="adu-err">${esc(errText(error))}</p>`; return; }
    members = data || [];
    if (openId && !members.some((m) => m.user_id === openId)) openId = '';
    renderMembers();
  };


  /* ---------- 1:1 문의 (support_inquiries · supabase/web34 · 사장님 지시 2026-12-10) ---------- */
  const INQ_ENDPOINT = 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/wholesale-inquiry';
  const INQ_TOPIC = { order: '주문 · 결제', shipping: '배송', return: '교환 · 반품 · 환불', product: '상품', member: '회원 · 적립금', etc: '기타' };
  const INQ_LANG = { ko: '한국어', en: 'English', ja: '日本語' };
  let inqs = null;
  let inqFilter = 'open';
  let inqQuery = '';
  const INQ_FILTERS = [['open', '답변 대기', (q) => q.status === 'open'], ['answered', '답변 완료', (q) => q.status !== 'open'], ['all', '전체', () => true]];
  const renderInqFilter = () => {
    const el = body.querySelector('[data-adu-inq-filter]');
    const n = body.querySelector('[data-adu-inq-n]');
    if (!el || !inqs) return;
    el.innerHTML = INQ_FILTERS.map(([k, label, f]) => {
      const c = inqs.filter(f).length;
      return `<button class="ado-chip${k === inqFilter ? ' is-active' : ''}${k === 'open' && c ? ' is-alert' : ''}" type="button" data-adu-inq-f="${k}" aria-pressed="${k === inqFilter}">${esc(label)} <b>${num(c)}</b></button>`;
    }).join('');
    const open = inqs.filter((q) => q.status === 'open').length;
    if (n) { n.textContent = open ? String(open) : ''; n.hidden = !open; }
  };
  const inqMatch = (q) => {
    if (!inqQuery) return true;
    const hay = [q.name, q.email, q.phone, q.member_id, q.title, q.message, q.order_id, q.answer].join(' ').toLowerCase();
    return hay.includes(inqQuery.toLowerCase());
  };
  const renderInqs = () => {
    const el = body.querySelector('[data-adu-inqs]');
    if (!el) return;
    if (!inqs) { el.innerHTML = '<p class="adu__msg">1:1 문의를 불러오지 못했습니다. supabase/web34_support.sql 을 실행했는지 확인해 주세요.</p>'; return; }
    const f = (INQ_FILTERS.find((x) => x[0] === inqFilter) || INQ_FILTERS[0])[2];
    const list = inqs.filter((q) => f(q) && inqMatch(q));
    el.innerHTML = list.length ? `<ul class="adm-cards adu-inqs">${list.map((q) => `<li class="adm-card adu-inq" data-id="${esc(q.id)}">
        <p class="adm-card__top"><span>${esc(when(q.created_at))} · ${esc(INQ_TOPIC[q.topic] || q.topic)}${q.lang && q.lang !== 'ko' ? ` · ${esc(INQ_LANG[q.lang] || q.lang)}` : ''}</span><span class="adm-card__tags">
          <span class="adm-status adm-status--${q.status === 'open' ? 'cancelreq' : 'confirmed'}">${q.status === 'open' ? '답변 대기' : '답변 완료'}</span>
          ${q.email_error ? '<span class="adm-card__warn">알림 메일 실패</span>' : ''}
          ${q.answer_mail_error ? '<span class="adm-card__warn">답변 메일 실패</span>' : ''}</span></p>
        <p class="adm-card__title">${esc(q.title)}</p>
        <dl class="adm-card__dl">
          <div><dt>보낸 분</dt><dd>${esc(q.name)} · <a href="mailto:${esc(q.email)}">${esc(q.email)}</a>${q.phone ? ` · <a href="tel:${esc(q.phone)}">${esc(phoneFmt(q.phone))}</a>` : ''}<br>${q.user_id ? `회원${q.member_id ? ` (${esc(q.member_id)})` : ''}` : '비회원 — 답변은 이메일로만 갑니다'}</dd></div>
          ${q.order_id ? `<div><dt>주문번호</dt><dd><a href="#sales" data-adu-inq-order="${esc(q.order_id)}">${esc(q.order_id)}</a></dd></div>` : ''}
          <div><dt>문의 내용</dt><dd class="adm-card__msg">${esc(q.message)}</dd></div>
          ${q.answer ? `<div><dt>답변</dt><dd class="adm-card__msg">${esc(q.answer)}\n<span class="adm-card__sub">${esc(when(q.answered_at))} 저장${q.answer_mailed_at ? ` · ${esc(when(q.answer_mailed_at))} 메일 보냄` : ''}${q.answer_mail_error ? ` · 메일 실패: ${esc(q.answer_mail_error)}` : ''}</span></dd></div>` : ''}
        </dl>
        <form class="adu-inq__form" data-adu-inq-form novalidate>
          <label class="adm-row__field"><span>${q.answer ? '답변 고치기' : '답변'}</span><textarea name="answer" rows="5" maxlength="5000" placeholder="고객에게 보낼 답변">${esc(q.answer || '')}</textarea></label>
          <label class="ado-test"><input type="checkbox" name="send" checked> 고객에게 답변 메일 보내기 (${esc(q.email)})</label>
          <p class="adm-ship__err" data-adu-inq-err hidden></p>
          <div class="adm-ship__btns"><button class="btn-line" type="submit">${q.answer ? '답변 다시 저장' : '답변 저장'}</button></div>
        </form>
      </li>`).join('')}</ul>` : `<p class="adu__msg">${inqs.length ? '조건에 맞는 문의가 없습니다.' : '아직 들어온 1:1 문의가 없습니다.'}</p>`;
  };
  const loadInqs = async () => {
    const c = db();
    if (!c) return;
    const { data, error } = await c.from('support_inquiries').select('*').order('created_at', { ascending: false }).limit(300);
    if (error) console.error(error);
    inqs = error ? null : data || [];
    renderInqFilter();
    renderInqs();
  };
  body.addEventListener('click', (e) => {
    const f = e.target.closest('[data-adu-inq-f]');
    if (f) { inqFilter = f.dataset.aduInqF; renderInqFilter(); renderInqs(); return; }
    const o = e.target.closest('[data-adu-inq-order]');
    if (o) { try { sessionStorage.setItem('pm-ado-q', o.dataset.aduInqOrder); } catch (x) { /* 없음 */ } }   // 주문 관리에서 그 주문을 찾아 둠
  });
  body.addEventListener('submit', async (e) => {
    const s = e.target.closest('[data-adu-inq-search]');
    if (s) { e.preventDefault(); inqQuery = s.elements.q.value.trim(); renderInqs(); return; }
    const f = e.target.closest('[data-adu-inq-form]');
    if (!f) return;
    e.preventDefault();
    const li = f.closest('.adu-inq');
    const errEl = f.querySelector('[data-adu-inq-err]');
    const show = (m) => { errEl.textContent = m; errEl.hidden = !m; };
    const answer = f.elements.answer.value.trim();
    if (!answer) { show('답변을 써 주세요.'); f.elements.answer.focus(); return; }
    show('');
    const btn = f.querySelector('[type="submit"]');
    btn.disabled = true;
    const fd = new FormData();
    fd.set('kind', 'support_answer');
    fd.set('id', li.dataset.id);
    fd.set('answer', answer);
    fd.set('send', f.elements.send.checked ? 'yes' : 'no');
    let r = null;
    try {
      const token = A && A.accessToken ? await A.accessToken() : null;
      const res = await fetch(INQ_ENDPOINT, { method: 'POST', body: fd, headers: token ? { Authorization: `Bearer ${token}` } : {} });
      r = { ok: res.ok, data: await res.json().catch(() => ({})) };
    } catch (x) { r = { ok: false, data: { error: 'network' } }; }
    btn.disabled = false;
    if (!r.ok || !r.data.ok) {
      const d = r.data || {};
      show(d.error === 'forbidden' ? '관리자 계정만 답변할 수 있습니다.' : d.error === 'invalid' ? '답변 내용을 확인해 주세요 (5,000자까지).' : d.error === 'not_found' ? '문의를 찾지 못했습니다 (보관 기간이 지나 지워졌을 수 있습니다).' : `저장하지 못했습니다 (${d.error || '연결 실패'}).`);
      return;
    }
    toast(r.data.mail === 'sent' ? '답변을 저장하고 고객에게 메일을 보냈습니다.' : r.data.mail === 'failed' ? '답변은 저장했지만 메일을 보내지 못했습니다 (카드의 빨간 글씨 확인).' : '답변을 저장했습니다 (메일은 보내지 않음).');
    loadInqs();
  });

  /* ---------- 리뷰 (shop_reviews · supabase/web51 · 사장님 지시 2027-01-01) ----------
     읽기 = 관리자 RLS · 숨기기 / 다시 보이기 = admin_review_hide (사유를 꼭 고름 · 쓴 분에게 그 사유가 보임)
     별점이 낮다는 이유로는 숨기지 않음 — 사유 목록(RV_REASONS)은 i18n rvRuleHideText · rvR_* · 이용약관 제20조의2 · DB 와 같게 */
  const RV_REASONS = { abuse: '욕설 · 비방', ad: '광고', privacy: '개인정보가 보임', unrelated: '제품과 관계없는 내용', rights: '남의 사진 · 글' };
  const RV_PHOTO = 'https://qssrtzvipwvxcfszxomo.supabase.co/storage/v1/object/public/review-photos/';
  let rvs = null;
  let rvFilter = 'all';
  let rvQuery = '';
  let rvOpen = '';   // 숨기기 칸을 연 리뷰
  const RV_FILTERS = [['all', '전체', () => true], ['low', '별점 3점 이하', (r) => r.rating <= 3], ['hidden', '숨김', (r) => !!r.hidden_at]];
  const rvName = (r) => { const S = window.PM_SHOP; const p = S && S.find ? S.find(r.product_id) : null; return p ? `${S.nameOf(p, 'ko')}${p.sub ? ` · ${p.sub}` : ''}` : r.product_id; };
  const renderRvFilter = () => {
    const el = body.querySelector('[data-adu-rv-filter]');
    if (el && rvs) el.innerHTML = RV_FILTERS.map(([k, label, f]) => `<button class="ado-chip${k === rvFilter ? ' is-active' : ''}" type="button" data-adu-rv-f="${k}" aria-pressed="${k === rvFilter}">${esc(label)} <b>${num(rvs.filter(f).length)}</b></button>`).join('');
  };
  const renderRvs = () => {
    const el = body.querySelector('[data-adu-rvs]');
    if (!el) return;
    if (!rvs) { el.innerHTML = '<p class="adu__msg">리뷰를 불러오지 못했습니다. supabase/web51_reviews.sql 을 실행했는지 확인해 주세요.</p>'; return; }
    const f = (RV_FILTERS.find((x) => x[0] === rvFilter) || RV_FILTERS[0])[2];
    const q = rvQuery.toLowerCase();
    const list = rvs.filter((r) => f(r) && (!q || [rvName(r), r.product_id, r.name, r.body, r.order_id].join(' ').toLowerCase().includes(q)));
    el.innerHTML = list.length ? `<ul class="adm-cards adu-inqs">${list.map((r) => `<li class="adm-card adu-rv" data-id="${esc(r.id)}">
        <p class="adm-card__top"><span>${esc(when(r.created_at))}${r.edited_at ? ` · ${esc(when(r.edited_at))} 수정됨` : ''}</span><span class="adm-card__tags">${r.hidden_at ? `<span class="adm-status adm-status--cancelreq">숨김 · ${esc(RV_REASONS[r.hidden_reason] || r.hidden_reason)}</span>` : ''}</span></p>
        <p class="adm-card__title"><a href="/product/?id=${encodeURIComponent(r.product_id)}#reviews" target="_blank" rel="noopener">${esc(rvName(r))}</a></p>
        <dl class="adm-card__dl">
          <div><dt>별점</dt><dd><span class="rv-st" style="--p:${r.rating * 20}%" aria-hidden="true"></span> ${r.rating}점</dd></div>
          <div><dt>쓴 분</dt><dd>${esc(r.name)} · ${r.user_id ? '회원' : '비회원'}${r.order_id ? ` · <a href="#sales" data-adu-inq-order="${esc(r.order_id)}">${esc(r.order_id)}</a>` : ''}</dd></div>
          ${r.points ? `<div><dt>적립금</dt><dd>${num(r.points)}P 지급</dd></div>` : ''}
          <div><dt>내용</dt><dd class="adm-card__msg">${esc(r.body)}</dd></div>
        </dl>
        ${(r.photos || []).length ? `<div class="adu-rv__ph">${r.photos.map((x) => `<a href="${esc(RV_PHOTO + x)}" target="_blank" rel="noopener"><img src="${esc(RV_PHOTO + x)}" alt="" loading="lazy"></a>`).join('')}</div>` : ''}
        ${rvOpen === r.id ? `<form class="adu-inq__form" data-adu-rv-form novalidate>
          <label class="adm-row__field"><span>숨기는 사유 (쓴 분에게 보입니다)</span><span class="select"><select name="reason"><option value="">골라 주세요</option>${Object.entries(RV_REASONS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select><svg class="select__chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg></span></label>
          <p class="adu__msg">별점이 낮거나 불만을 적었다는 이유로는 숨길 수 없습니다. 그런 리뷰는 1:1 문의나 연락으로 풀어 주세요.${r.points ? ` 숨기면 이 리뷰로 드린 적립금 ${num(r.points)}P도 회수되고, 다시 보이게 하면 다시 드립니다.` : ''}</p>
          <p class="adm-ship__err" data-adu-rv-err hidden></p>
          <div class="adm-ship__btns"><button class="btn-line" type="submit">숨기기</button><button class="btn-line" type="button" data-adu-rv-cancel>닫기</button></div>
        </form>` : `<div class="adm-ship__btns">${r.hidden_at ? '<button class="btn-line" type="button" data-adu-rv-show>다시 보이기</button>' : '<button class="btn-line" type="button" data-adu-rv-hide>숨기기</button>'}</div>`}
      </li>`).join('')}</ul>` : `<p class="adu__msg">${rvs.length ? '조건에 맞는 리뷰가 없습니다.' : '아직 올라온 리뷰가 없습니다. 제품을 받으신 분이 리뷰를 남기면 여기에 보입니다.'}</p>`;
  };
  const loadRvs = async () => {
    const c = db();
    if (!c) return;
    const { data, error } = await c.from('shop_reviews').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) console.error(error);
    rvs = error ? null : data || [];
    renderRvFilter();
    renderRvs();
  };
  const setRv = async (id, reason) => {
    const { error } = await db().rpc('admin_review_hide', { p_id: id, p_reason: reason });
    if (error) return error;
    rvOpen = '';
    toast(reason ? '리뷰를 숨겼습니다. 쓴 분에게는 사유가 보입니다.' : '리뷰를 다시 보이게 했습니다.');
    await loadRvs();
    return null;
  };
  body.addEventListener('click', async (e) => {
    const f = e.target.closest('[data-adu-rv-f]');
    if (f) { rvFilter = f.dataset.aduRvF; renderRvFilter(); renderRvs(); return; }
    const li = e.target.closest('.adu-rv');
    if (!li) return;
    if (e.target.closest('[data-adu-rv-hide]')) { rvOpen = li.dataset.id; renderRvs(); const s = body.querySelector('[data-adu-rv-form] select'); if (s) s.focus(); return; }
    if (e.target.closest('[data-adu-rv-cancel]')) { rvOpen = ''; renderRvs(); return; }
    const s = e.target.closest('[data-adu-rv-show]');
    if (s) { s.disabled = true; const er = await setRv(li.dataset.id, null); if (er) { s.disabled = false; toast(errText(er)); } }
  });
  body.addEventListener('submit', async (e) => {
    const s = e.target.closest('[data-adu-rv-search]');
    if (s) { e.preventDefault(); rvQuery = s.elements.q.value.trim(); renderRvs(); return; }
    const f = e.target.closest('[data-adu-rv-form]');
    if (!f) return;
    e.preventDefault();
    const err = f.querySelector('[data-adu-rv-err]');
    const reason = f.elements.reason.value;
    if (!reason) { err.textContent = '숨기는 사유를 골라 주세요.'; err.hidden = false; f.elements.reason.focus(); return; }
    const b = f.querySelector('[type=submit]');
    b.disabled = true;
    const er = await setRv(f.closest('.adu-rv').dataset.id, reason);
    if (er) { b.disabled = false; err.textContent = errText(er); err.hidden = false; }
  });

  /* ---------- 이벤트 ---------- */
  body.addEventListener('click', (e) => {
    const t = e.target.closest('[data-adu-tab]');
    if (t) { slideTab(t.dataset.aduTab); return; }
    const o = e.target.closest('[data-adu-open]');
    if (o) {
      const uid = o.closest('.adu-m').dataset.uid;
      openId = openId === uid ? '' : uid;
      renderMembers();
      return;
    }
    const cp = e.target.closest('[data-adu-copy]');
    if (cp) {
      const m = memberOf(cp);
      const form = cp.closest('[data-adu-ban]');
      const mail = cp.dataset.aduCopy === 'del' ? delMail(m, form ? form.elements.reason.value.trim() : '') : banMail(m);
      const text = `받는 사람: ${m.email || ''}\n제목: ${mail.subject}\n\n${mail.body}`;
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
        .then(() => toast('안내 메일 문구를 복사했습니다'), () => toast('복사하지 못했습니다 — 메일 쓰기를 눌러 주세요'));
      return;
    }
    const ub = e.target.closest('[data-adu-unban]');
    if (ub) {
      const m = memberOf(ub);
      if (!m) return;
      ub.disabled = true;
      db().rpc('admin_unsuspend_member', { p_user: m.user_id }).then(({ error }) => {
        if (error) { ub.disabled = false; toast(errText(error)); return; }
        m.suspended_until = null;
        m.suspended_at = null;
        m.suspend_reason = null;
        toast(`${m.member_id || '회원'} 님의 이용 정지를 풀었습니다`);
        renderMembers();
      });
    }
  });
  body.addEventListener('change', (e) => { const f = e.target.closest('[data-adu-ban]'); if (f) syncBan(f); });
  body.addEventListener('input', (e) => {
    if (e.target.name === 'amount') { const d = e.target.value.replace(/[^\d]/g, ''); if (d !== e.target.value) e.target.value = d; }
    const ban = e.target.closest('[data-adu-ban]');
    if (ban) syncBan(ban);
  });
  body.addEventListener('submit', async (e) => {
    const form = e.target;
    if (form.matches('[data-adu-search]')) { e.preventDefault(); openId = ''; loadMembers(); return; }
    const li = form.closest('.adu-m');
    if (!li) return;
    e.preventDefault();
    const m = members.find((x) => x.user_id === li.dataset.uid);
    if (!m) return;
    if (form.matches('[data-adu-pts]')) {
      const errEl = form.querySelector('[data-adu-err]');
      const show = (t) => { errEl.textContent = t; errEl.hidden = !t; };
      const amount = Number(form.elements.amount.value || 0);
      const sign = Number(form.elements.sign.value);
      const note = form.elements.note.value.trim();
      if (!amount) { show('금액을 적어 주세요.'); form.elements.amount.focus(); return; }
      if (!note) { show('사유를 적어 주세요. 회원 마이페이지 내역에 그대로 보입니다.'); form.elements.note.focus(); return; }
      if (sign < 0 && amount > m.balance) { show(`보유 적립금(${won(m.balance)})보다 많이 차감할 수 없습니다.`); return; }
      show('');
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      const { data, error } = await db().rpc('admin_adjust_points', { p_user: m.user_id, p_amount: sign * amount, p_note: note });
      btn.disabled = false;
      if (error) { show(errText(error)); return; }
      m.balance = Number(data) || 0;
      toast(`${m.member_id || '회원'} 님 적립금을 ${sign > 0 ? '지급' : '차감'}했습니다 · 보유 ${won(m.balance)}`);
      renderMembers();
      return;
    }
    if (form.matches('[data-adu-ban]')) {
      const errEl = form.querySelector('[data-adu-ban-err]');
      const show = (t) => { errEl.textContent = t; errEl.hidden = !t; errEl.dataset.auto = ''; };
      const k = form.elements.kind.value;
      const reason = form.elements.reason.value.trim();
      if (!reason) { show(ERR.reason_required); form.elements.reason.focus(); return; }
      const btn = form.querySelector('[type=submit]');
      if (k !== 'del') {
        btn.disabled = true;
        const { data, error } = await db().rpc('admin_suspend_member', { p_user: m.user_id, p_days: Number(k), p_reason: reason });
        if (error) { btn.disabled = false; show(errText(error)); return; }
        m.suspended_until = data;
        m.suspended_at = new Date().toISOString();
        m.suspend_reason = reason;
        m.suspensions = (m.suspensions || 0) + 1;
        toast(`${m.member_id || '회원'} 님을 ${longWhen(data)}까지 이용 정지했습니다 · 안내 메일을 보내 주세요`);
        renderMembers();
        return;
      }
      const confirmId = form.elements.confirm.value.trim();
      if (confirmId !== (m.member_id || '').trim()) { show(ERR.confirm_mismatch); return; }
      if (!form.elements.notified.checked) { show('회원에게 사유를 알리고 소명할 기회를 드린 뒤 체크해 주세요 (이용약관 제7조 ⑤).'); return; }
      btn.disabled = true;
      const { error } = await db().rpc('admin_delete_member', { p_user: m.user_id, p_reason: reason, p_confirm: confirmId });
      if (error) { btn.disabled = false; show(errText(error)); return; }
      toast(`${m.member_id || '회원'} 님을 탈퇴 처리했습니다`);
      members = members.filter((x) => x.user_id !== m.user_id);
      openId = '';
      renderMembers();
      loadStats();
    }
  });
  /* 막대에 마우스를 올리거나 키보드로 고르면 그날 숫자 */
  const tipAt = (col) => {
    const plot = col.closest('[data-adu-plot]');
    const tip = plot && plot.querySelector('[data-adu-tip]');
    if (!tip) return;
    tip.textContent = col.dataset.tip;
    tip.hidden = false;
    const pr = plot.getBoundingClientRect();
    const cr = col.getBoundingClientRect();
    const x = cr.left - pr.left + cr.width / 2;
    tip.style.left = `${Math.min(Math.max(x, tip.offsetWidth / 2), pr.width - tip.offsetWidth / 2)}px`;
  };
  const tipOff = (e) => { const plot = e.target.closest && e.target.closest('[data-adu-plot]'); if (plot && !plot.contains(e.relatedTarget)) plot.querySelector('[data-adu-tip]').hidden = true; };
  body.addEventListener('mouseover', (e) => { const col = e.target.closest('.adu-col'); if (col) tipAt(col); });
  body.addEventListener('focusin', (e) => { const col = e.target.closest('.adu-col'); if (col) tipAt(col); });
  body.addEventListener('mouseout', tipOff);
  body.addEventListener('focusout', tipOff);

  /* ---------- 시작: 이 칸이 보이고 관리자일 때 한 번 ---------- */
  const maybeStart = () => {
    if (box.hidden) return;
    if (isAdmin === false) { body.innerHTML = '<p class="adu__msg">관리자 계정만 볼 수 있습니다.</p>'; return; }
    if (!isAdmin || started) return;
    started = true;
    shell();
    loadStats();
    loadMembers();
    loadInqs();
    loadRvs();
    if (window.PM_COUPON_ADMIN) window.PM_COUPON_ADMIN(body.querySelector('[data-adu-sec="coupons"]'), { db, esc, errText, toast })();   // 쿠폰 (admin-coupons.js)
  };
  document.addEventListener('pm:admin', (e) => {
    isAdmin = Boolean(e.detail);
    if (!isAdmin) started = false;
    maybeStart();
  });
  new MutationObserver(maybeStart).observe(box, { attributes: true, attributeFilter: ['hidden'] });
  /* account.js 의 알림(pm:admin)보다 먼저 열렸을 때를 위해 직접도 확인 */
  if (A && A.ready && A.isAdmin) A.ready.then((u) => (u ? A.isAdmin() : false)).then((ok) => { if (isAdmin === null) { isAdmin = Boolean(ok); maybeStart(); } }).catch(() => {});
})();
