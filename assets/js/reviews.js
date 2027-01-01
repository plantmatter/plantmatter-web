/* PLANT MATTER — 제품 리뷰 (사장님 지시 2027-01-01 '제품 및 콜라보 제품에는 리뷰가 가능하도록 식물은 리뷰 X' · 시안 B '별점 요약 + 목록')
   ▸ 상품 화면(product.js): 사진 아래 넓은 칸 — 왼쪽 평균 별점 · 분포 · [리뷰 쓰기] · 운영 기준 / 오른쪽 목록(최신순 · 별점 높은 순 · 사진 리뷰만 · 더 보기)
     가격 아래 '★★★★★ 4.8 리뷰 12' (누르면 리뷰로) · 리뷰가 0개여도 같은 칸이 그대로 보임 (사장님 지시 2027-01-01 '리뷰 보이게 해놔') · PRODUCT · COLLAB 제품만 (식물에는 아무것도 나오지 않음)
   ▸ 쓰기 창: 상품 화면 · 마이페이지 주문 및 배송(account.js) · 비회원 주문 조회(order-lookup.js)에서 같은 창 — 이미 썼으면 고치기 · 지우기
   ▸ 읽기 = Supabase 함수 product_reviews (supabase/web51) · 쓰기 = Edge Function shop-reviews (그 제품을 받으신 분만 · 서버가 확인)
   ▸ 운영 기준(쓸 수 있는 분 · 보이는 기간 · 별점 · 숨기는 기준 · 이의 제기)은 전자상거래법에 따라 리뷰가 보이는 화면에 함께 둠 — 기준을 바꾸면 i18n rvRule* · 이용약관 제20조의2 · 서버 · 관리자(admin-users.js RV_REASONS)를 같게
   ▸ 리뷰 적립금 (사장님 지시 2027-01-01 '일반 리뷰 300원 · 포토 리뷰 500원' · 시안 C '안내 칸형' · supabase/web52): 회원만 · 별점과 상관없이 · 제품마다 한 번 · 글 20자 이상
     적립 · 회수는 DB 가 함 (지우기 · 숨기기 · 반품이면 회수) · 받은 리뷰에는 '적립금 지급' 표시(대가를 받은 후기 표시) — 지우지 말 것
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요. */
(() => {
  const PM = window.PM;
  const S = window.PM_SHOP;
  if (!PM || !S) return;
  const { t } = PM;
  const { esc } = S;
  const BASE = 'https://qssrtzvipwvxcfszxomo.supabase.co';
  const KEY = 'sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu';   // 공개 키 (products.js 와 같음)
  const FN = `${BASE}/functions/v1/shop-reviews`;
  const PC = window.PM_GALLERY === 'stack';   // PC 사이트 (layout.js)
  const FIRST = PC ? 4 : 3;      // 처음 보이는 개수
  const STEP = 10;               // [더 보기] 한 번에
  const THUMBS = PC ? 3 : 4;     // 목록에서 보이는 사진 수 (넘으면 마지막 칸에 +N)
  const MAX_PHOTOS = 5;          // 서버 MAX_PHOTOS 와 같게
  const MAX_TEXT = 1000;
  const RV_PTS = { text: 300, photo: 500, min: 20 };   // 리뷰 적립금 (P) · 글 최소 글자 수 — supabase/web52 private.review_points 와 같게 (i18n ptsRule2 · help.js · 이용약관 제16조의2 ⑨ 도)
  const LONG_SIDE = 1600;        // 올릴 때 긴 쪽 (촬영 정보는 이때 빠지고 서버가 한 번 더 뺌)

  const reviewable = (p) => !!p && !p.category && !!(p.line || p.collab);   // 식물 제외 (supabase/web51 shop_reviewable 과 같게)
  const photoUrl = (path) => `${BASE}/storage/v1/object/public/review-photos/${path}`;
  const ymd = (iso) => { const d = new Date(new Date(iso).getTime() + 9 * 3600e3); return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10).replace(/-/g, '.'); };   // 한국 날짜
  const stars = (v, cls = '') => `<span class="rv-st ${cls}" style="--p:${Math.round(v * 2) * 10}%" role="img" aria-label="${esc(t('rvStar', { n: v }))}"></span>`;   // 반 칸 단위
  const langOf = (s) => (/[\u3040-\u30ff]/.test(s) ? 'ja' : /[\uac00-\ud7a3]/.test(s) ? 'ko' : 'en');   // 줄바꿈 규칙용 (쓴 말 그대로 보임)
  const P = (n) => `${Number(n).toLocaleString('ko-KR')}P`;
  const textLen = (v) => [...String(v || '').trim().replace(/\s+/g, ' ')].length;   // 띄어쓰기 여러 칸은 한 칸으로 (web52 와 같게)
  const ptsFor = (len, n) => (len < RV_PTS.min ? 0 : n ? RV_PTS.photo : RV_PTS.text);
  const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 서버 ---------- */
  const token = async () => { const A = await S.loadAuth(); return A && A.accessToken ? A.accessToken() : null; };
  const send = async (body, tok) => {
    const form = body instanceof FormData;
    try {
      const r = await fetch(FN, { method: 'POST', body: form ? body : JSON.stringify(body), headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), ...(tok ? { Authorization: `Bearer ${tok}` } : {}) } });
      const data = await r.json().catch(() => ({}));
      return { ok: r.ok && data.ok === true, data };
    } catch (e) { return { ok: false, data: { error: 'network' } }; }
  };
  const read = async (q) => {
    const r = await fetch(`${BASE}/rest/v1/rpc/product_reviews`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify(q) });
    if (!r.ok) throw new Error(`reviews ${r.status}`);
    return r.json();
  };

  /* ---------- 상품 화면 ---------- */
  let p = null;          // 지금 보는 제품
  let sec = null;
  let data = null;       // 마지막으로 읽은 것 (count · avg · dist · photos · total · items)
  let sort = 'new';
  let only = false;      // 사진 리뷰만
  let ticket = 0;

  /* 처음엔 접혀 있음 · 화살표는 위 '제품 정보' 줄과 같은 모양 (사장님 지시 2027-01-01 '접혀 있는 것이 기본값, + 대신 화살표 모양으로') */
  const ruleHtml = () => `<details class="rv-rule"><summary>${esc(t('rvRuleTitle'))}<svg viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg></summary>
      <dl>${['Who', 'Term', 'Star', 'Pts', 'Hide', 'Claim'].map((k) => `<div><dt>${esc(t(`rvRule${k}`))}</dt><dd>${esc(t(`rvRule${k}Text`, { a: RV_PTS.text, b: RV_PTS.photo, n: RV_PTS.min }))}</dd></div>`).join('')}</dl></details>`;
  const ptsHtml = () => `<div class="rv-pts"><p class="rv-pts__t">${esc(t('rvPtsTitle'))}</p>
      <p><span>${esc(t('rvPtsText'))}</span><b>${P(RV_PTS.text)}</b></p><p><span>${esc(t('rvPtsPhoto'))}</span><b>${P(RV_PTS.photo)}</b></p>
      <small>${esc(t('rvPtsNote'))}</small></div>`;
  const itemHtml = (r) => {
    const n = r.photos.length;
    const long = r.body.length > 320 || r.body.split('\n').length > 8;
    return `<li class="rv-i"><div class="rv-i__t">
        <p class="rv-meta">${stars(r.rating)}<span>${esc(r.name)}</span><time datetime="${esc(r.at)}">${esc(ymd(r.at))}</time>${r.edited ? `<span>${esc(t('rvEdited'))}</span>` : ''}${r.paid ? `<span>${esc(t('rvPaid'))}</span>` : ''}</p>
        <p class="rv-x${long ? ' is-cut' : ''}" lang="${langOf(r.body)}">${esc(r.body)}</p>${long ? `<button class="rv-link" type="button" data-rv-full>${esc(t('rvReadMore'))}</button>` : ''}
      </div>${n ? `<div class="rv-ph">${r.photos.slice(0, THUMBS).map((x, i) => `<button type="button" data-rv-view="${esc(r.id)}" data-i="${i}" aria-label="${esc(t('rvPhotoOf', { name: r.name, n: i + 1 }))}"><img src="${esc(photoUrl(x))}" alt="" loading="lazy">${i === THUMBS - 1 && n > THUMBS ? `<b>+${n - THUMBS}</b>` : ''}</button>`).join('')}</div>` : ''}</li>`;
  };
  const listHtml = () => `${data.items.length ? `<ul class="rv-list">${data.items.map(itemHtml).join('')}</ul>` : `<p class="rv-nop${data.count ? '' : ' is-none'}">${esc(t(data.count ? 'rvNoPhoto' : 'rvNone'))}</p>`}
      ${data.total > data.items.length ? `<p class="rv-more"><button class="rv-link" type="button" data-rv-more>${esc(t('rvMore', { n: data.total - data.items.length }))}</button></p>` : ''}`;
  const draw = () => {
    const top = document.querySelector('[data-rv-top]');
    if (top) {
      top.hidden = !data;
      top.innerHTML = data ? `<a href="#reviews" data-rv-go>${stars(data.avg || 0)}${data.count ? `<span>${esc(Number(data.avg).toFixed(1))}</span>` : ''}<u>${esc(t('rvCount', { n: data.count }))}</u></a>` : '';
    }
    if (!sec) return;
    sec.hidden = !data;
    if (!data) { sec.innerHTML = ''; return; }
    sec.setAttribute('aria-label', t('rvTitle'));
    const btn = `<button class="btn-line rv-btn" type="button" data-rv-write>${esc(t('rvWrite'))}</button>`;
    const d = data.dist;
    sec.innerHTML = `<div class="rv-sum">
        <h2 class="rv-h">${esc(t('rvTitle'))}<small>${data.count}</small></h2>
        <p class="rv-avg"><b>${esc(Number(data.avg || 0).toFixed(1))}</b>${stars(data.avg || 0, 'rv-st--l')}</p>
        <ul class="rv-dist">${[5, 4, 3, 2, 1].map((n) => `<li aria-label="${esc(t('rvDist', { n, c: d[n - 1] }))}"><span>${n}</span><i style="--w:${data.count ? (d[n - 1] / data.count) * 100 : 0}%"></i><em>${d[n - 1]}</em></li>`).join('')}</ul>
        ${ptsHtml()}${btn}<p class="rv-who">${esc(t('rvWho'))}</p>${ruleHtml()}
      </div>
      <div class="rv-main">
        <div class="rv-bar"><div role="group" aria-label="${esc(t('rvSort'))}">${[['new', 'rvSortNew'], ['top', 'rvSortTop']].map(([k, l]) => `<button type="button" data-rv-sort="${k}" aria-pressed="${sort === k}">${esc(t(l))}</button>`).join('')}</div>
          ${data.photos || !data.count ? `<label class="check list__sale"><input type="checkbox" data-rv-only${only ? ' checked' : ''}><span class="check__box" aria-hidden="true"></span><span>${esc(t('rvPhotoOnly'))}</span></label>` : ''}</div>
        <div data-rv-list>${listHtml()}</div>
      </div>`;
  };
  /* 읽기: more 면 이어 붙임 · 아니면 처음부터 (정렬 · 사진만 바꿀 때는 목록만 바꿔 그림) */
  const load = async ({ more = false, keep = 0 } = {}) => {
    const my = ++ticket;
    const have = more && data ? data.items.length : 0;
    try {
      const d = await read({ p_product: p.id, p_sort: sort, p_photo: only, p_limit: more ? STEP : Math.max(FIRST, keep), p_offset: have });
      if (my !== ticket) return;
      const was = data;
      if (more && was) { const ids = new Set(was.items.map((x) => x.id)); d.items = [...was.items, ...d.items.filter((x) => !ids.has(x.id))]; }
      data = d;
      const list = sec && was ? sec.querySelector('[data-rv-list]') : null;
      if (list && was.count === d.count && was.avg === d.avg) { list.innerHTML = listHtml(); if (!more && list.animate && !calm()) list.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'ease' }); } else draw();
    } catch (e) { console.warn(e); if (my === ticket && !data) draw(); }   // 못 읽으면 리뷰 칸을 보이지 않음
  };
  const goTo = (smooth) => { if (sec && !sec.hidden) sec.scrollIntoView({ behavior: smooth && !calm() ? 'smooth' : 'auto', block: 'start' }); };

  /* product.js 가 상품을 그릴 때마다 부름 (언어를 바꿀 때도) */
  const mount = (prod, main) => {
    if (!reviewable(prod)) { p = null; data = null; if (sec) { sec.remove(); sec = null; } return; }
    const same = p && p.id === prod.id;
    p = prod;
    if (!sec) {
      sec = document.createElement('section');
      sec.className = 'rv';
      sec.id = 'reviews';
      sec.hidden = true;
      main.after(sec);
      bind();
    }
    if (same && data) { draw(); return; }
    data = null; sort = 'new'; only = false;
    draw();
    load().then(() => { if (location.hash === '#reviews') goTo(false); });
  };
  document.addEventListener('click', (e) => { if (e.target.closest('[data-rv-go]')) { e.preventDefault(); goTo(true); } });
  const bind = () => {
    sec.addEventListener('click', (e) => {
      const s = e.target.closest('[data-rv-sort]');
      if (s) { if (s.dataset.rvSort !== sort) { sort = s.dataset.rvSort; sec.querySelectorAll('[data-rv-sort]').forEach((b) => b.setAttribute('aria-pressed', String(b === s))); load(); } return; }
      const m = e.target.closest('[data-rv-more]');
      if (m) { m.disabled = true; load({ more: true }); return; }
      const f = e.target.closest('[data-rv-full]');
      if (f) { f.previousElementSibling.classList.remove('is-cut'); f.remove(); return; }
      const v = e.target.closest('[data-rv-view]');
      if (v) { const r = data.items.find((x) => x.id === v.dataset.rvView); if (r) openView(r.photos.map(photoUrl), Number(v.dataset.i) || 0); return; }
      const w = e.target.closest('[data-rv-write]');
      if (w) start(w);
    });
    sec.addEventListener('change', (e) => { if (e.target.matches('[data-rv-only]')) { only = e.target.checked; load(); } });
  };

  /* 상품 화면 [리뷰 쓰기]: 회원이면 받은 주문이 있는지 물어보고 창을 엶 · 로그인 전이면 로그인 / 비회원 주문 조회로 */
  const start = async (btn) => {
    const prod = p;
    btn.disabled = true;
    const tok = await token();
    const r = tok ? await send({ action: 'mine', productId: prod.id }, tok) : null;
    btn.disabled = false;
    if (!r || (!r.ok && r.data.error === 'login')) { openGate(); return; }
    if (!r.ok) { PM.toast(t('rvErrSend')); return; }
    const mine = r.data.reviews[0] || null;
    if (!mine && !r.data.order) { PM.toast(t('rvNotYet')); return; }
    write({ productId: prod.id, review: mine, orderedAt: r.data.order && r.data.order.at });
  };

  /* ---------- 창 (주문 취소 창 .ocx 와 같은 모양) ---------- */
  const dialog = (cls, html) => {
    const d = document.createElement('dialog');
    d.className = cls;
    d.innerHTML = html;
    document.body.appendChild(d);
    d.addEventListener('close', () => d.remove());
    d.showModal();
    return d;
  };
  const openGate = () => {
    const next = encodeURIComponent(`${location.pathname}${location.search}#reviews`);
    const d = dialog('ocx rvg', `<div class="ocx__box"><p class="ocx__title" id="rvg-t">${esc(t('rvWrite'))}</p><p class="ocx__info">${esc(t('rvGate'))}</p>
      <div class="rvg__btns"><a class="btn-buy" href="/account/?next=${next}">${esc(t('login'))}</a><a class="btn-line" href="/order/">${esc(t('olkGuestLink'))}</a></div>
      <button class="rv-link" type="button" data-rv-close>${esc(t('close'))}</button></div>`);
    d.setAttribute('aria-labelledby', 'rvg-t');
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-rv-close]')) d.close(); });
  };

  /* 사진 크게 보기: ‹ › · 화살표 키 · 바깥을 누르면 닫힘 */
  const openView = (urls, i) => {
    const AR = (x) => `<svg viewBox="0 0 10 18" aria-hidden="true"><path d="${x}"/></svg>`;
    const d = dialog('rv-view', `<img alt=""><button type="button" class="rv-view__x" data-rv-close aria-label="${esc(t('close'))}"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M2 2l14 14M16 2L2 16"/></svg></button>
      ${urls.length > 1 ? `<button type="button" class="rv-view__p" data-d="-1" aria-label="${esc(t('rvPrev'))}">${AR('M9 1L1 9l8 8')}</button><button type="button" class="rv-view__n" data-d="1" aria-label="${esc(t('rvNext'))}">${AR('M1 1l8 8-8 8')}</button><p aria-live="polite"></p>` : ''}`);
    const show = (k) => { i = (k + urls.length) % urls.length; d.querySelector('img').src = urls[i]; const c = d.querySelector('p'); if (c) c.textContent = `${i + 1} / ${urls.length}`; };
    show(i);
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-d]'); if (b) show(i + Number(b.dataset.d)); else if (!e.target.closest('img')) d.close(); });
    d.addEventListener('keydown', (e) => { if (urls.length > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) show(i + (e.key === 'ArrowLeft' ? -1 : 1)); });
  };

  /* 사진: 긴 쪽 1600px 까지만 줄인 JPEG (작은 사진은 늘리지 않음) */
  const shrink = async (file) => {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const k = Math.min(1, LONG_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((ok, no) => { c.toBlob((b) => (b ? ok(b) : no(new Error('image'))), 'image/jpeg', 0.86); });
    } finally { URL.revokeObjectURL(url); }
  };

  /* 쓰기 · 고치기 창 — { productId, review(있으면 고치기), orderedAt, guest: { orderId, contact }, done(review | null) } */
  const write = ({ productId, review, orderedAt, guest, done }) => {
    const prod = S.find(productId);
    if (!reviewable(prod)) return;
    const lang = PM.getLang();
    let photos = ((review && review.photos) || []).map((path) => ({ path, url: photoUrl(path) }));
    let rating = review ? review.rating : 0;
    const sub = [prod.sub, orderedAt ? t('rvOrdered', { date: ymd(orderedAt) }) : ''].filter(Boolean).join(' · ');
    const d = dialog('ocx rvw', `<form class="ocx__box" novalidate>
        <p class="ocx__title" id="rvw-t">${esc(t(review ? 'rvMine' : 'rvWrite'))}</p>
        <div class="rvw__p"><span>${prod.image ? `<img src="${esc(prod.image)}" alt="">` : ''}</span><p>${esc(S.nameOf(prod, lang))}${sub ? `<small>${esc(sub)}</small>` : ''}</p></div>
        ${review && review.hidden ? `<p class="rvw__hid">${esc(t('rvHidden', { reason: t(`rvR_${review.hidden}`) }))} <a href="/contact/?topic=etc">${esc(t('rvHiddenAsk'))}</a></p>` : ''}
        <fieldset class="rvw__st"><legend class="sr-only">${esc(t('rvRating'))}</legend>${[1, 2, 3, 4, 5].map((n) => `<label><input class="sr-only" type="radio" name="rating" value="${n}"${rating === n ? ' checked' : ''} aria-label="${esc(t('rvStar', { n }))}"><i></i></label>`).join('')}<span data-rv-pt></span></fieldset>
        <div class="field"><label class="sr-only" for="rvw-b">${esc(t('rvText'))}</label><textarea id="rvw-b" name="body" rows="4" maxlength="${MAX_TEXT}" placeholder="${esc(t('rvPh'))}">${esc(review ? review.body : '')}</textarea></div>
        <div class="rvw__ph" data-rv-ph></div>
        ${guest || (review && review.hidden) ? '' : '<div class="rv-pts rv-pts--w" data-rv-pts></div>'}
        <p class="rvw__note">${esc(t('rvPublic'))}${guest ? ` ${esc(t('rvPtsGuest'))}` : ''}</p>
        <p class="field__err ocx__err" aria-live="polite"></p>
        <div class="ocx__btns"><button class="btn-line" type="button" data-rv-close>${esc(t('cancel'))}</button><button class="btn-buy" type="submit">${esc(t(review ? 'rvSave' : 'rvSubmit'))}</button></div>
        ${review ? `<p class="rvw__del"><button class="rv-link" type="button" data-rv-del>${esc(t('rvDel'))}</button></p>` : ''}
      </form>`);
    d.setAttribute('aria-labelledby', 'rvw-t');
    const form = d.querySelector('form');
    const err = d.querySelector('.ocx__err');
    const box = d.querySelector('[data-rv-ph]');
    const go = d.querySelector('[type=submit]');
    const ptsBox = d.querySelector('[data-rv-pts]');   // 회원이 쓸 때만 (비회원 · 숨긴 리뷰에는 없음)
    const had = (review && review.points) || 0;        // 이 리뷰로 이미 받은 적립금
    let busy = false;
    const paint = (v = rating) => { d.querySelectorAll('.rvw__st label').forEach((l, i) => l.classList.toggle('is-on', i < v)); d.querySelector('[data-rv-pt]').textContent = rating ? t('rvStar', { n: rating }) : t('rvPick'); };
    /* 받을 적립금: 글 20자 이상 · 사진 1장 이상을 채우면 체크 */
    const paintPts = () => {
      if (!ptsBox) return;
      const len = textLen(form.elements.body.value);
      const sum = ptsFor(len, photos.length);
      const row = (on, label, v) => `<p class="${on ? 'is-on' : ''}"><span><i aria-hidden="true">✓</i>${esc(label)}</span><b>${v}</b></p>`;
      ptsBox.innerHTML = `${row(len >= RV_PTS.min, `${t('rvPtsLen', { n: RV_PTS.min })}${len && len < RV_PTS.min ? ` (${len})` : ''}`, P(RV_PTS.text))}${row(!!photos.length, t('rvPtsPic'), `+${P(RV_PTS.photo - RV_PTS.text)}`)}
        <p class="rv-pts__s"><span>${esc(t(review ? 'rvPtsMine' : 'rvPtsSum'))}</span><b>${P(sum)}</b></p>${sum < had ? `<small>${esc(t('rvPtsBack', { n: had - sum }))}</small>` : ''}`;
    };
    const paintPh = () => {
      box.innerHTML = `${photos.map((x, i) => `<span><img src="${esc(x.url)}" alt=""><button type="button" data-rv-x="${i}" aria-label="${esc(t('rvPhotoDel', { n: i + 1 }))}"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7"/></svg></button></span>`).join('')}
        ${photos.length < MAX_PHOTOS ? `<label class="rvw__add"><input class="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple data-rv-file><b>+ ${esc(t('rvPhoto'))}</b><small>${photos.length} / ${MAX_PHOTOS}</small></label>` : ''}`;
      paintPts();
    };
    paint(); paintPh();
    form.elements.body.addEventListener('input', paintPts);
    const dirty = () => rating !== (review ? review.rating : 0) || form.elements.body.value.trim() !== (review ? review.body : '') || photos.some((x) => x.blob) || photos.length !== ((review && review.photos) || []).length;
    /* 쓰던 것이 있으면 바깥을 눌러도 닫지 않음 ([취소]로만) */
    d.addEventListener('click', (e) => { if (busy) return; if (e.target.closest('[data-rv-close]') || (e.target === d && !dirty())) d.close(); });
    d.addEventListener('cancel', (e) => { if (busy) e.preventDefault(); });
    d.addEventListener('close', () => photos.forEach((x) => { if (x.blob) URL.revokeObjectURL(x.url); }));
    const row = d.querySelector('.rvw__st');
    row.addEventListener('mouseover', (e) => { const l = e.target.closest('label'); if (l && window.matchMedia('(hover: hover)').matches) paint(Number(l.querySelector('input').value)); });
    row.addEventListener('mouseleave', () => paint());
    form.addEventListener('change', async (e) => {
      if (e.target.name === 'rating') { rating = Number(e.target.value); err.textContent = ''; paint(); return; }
      if (!e.target.matches('[data-rv-file]')) return;
      const files = [...e.target.files];
      const room = MAX_PHOTOS - photos.length;
      err.textContent = files.length > room ? t('rvErrMany', { n: MAX_PHOTOS }) : '';
      for (const f of files.slice(0, room)) {
        try { const blob = await shrink(f); photos.push({ blob, url: URL.createObjectURL(blob) }); } catch (x) { console.warn(x); err.textContent = t('rvErrPhoto'); }
      }
      paintPh();
    });
    const fail = (r) => {
      const c = r.data && r.data.error;
      err.textContent = t(c === 'rating' ? 'rvErrStar' : c === 'text' ? 'rvErrText' : c === 'photo' || c === 'photo_save' ? 'rvErrPhoto' : c === 'not_received' || c === 'not_found' ? 'rvNotYet' : c === 'login' ? 'rvErrLogin' : c === 'exists' ? 'rvErrExists' : 'rvErrSend');
    };
    const finish = (r, msg) => { d.close(); const diff = ((r && r.points) || 0) - had; PM.toast(`${t(msg)}${diff ? ` · ${t(diff > 0 ? 'rvPtsGot' : 'rvPtsLost', { n: Math.abs(diff) })}` : ''}`); if (p && p.id === productId) load({ keep: data ? data.items.length : 0 }); if (done) done(r); };
    form.addEventListener('click', async (e) => {
      const x = e.target.closest('[data-rv-x]');
      if (x) { const [gone] = photos.splice(Number(x.dataset.rvX), 1); if (gone && gone.blob) URL.revokeObjectURL(gone.url); err.textContent = ''; paintPh(); return; }
      const del = e.target.closest('[data-rv-del]');
      if (!del || busy) return;
      if (!del.dataset.sure) { del.dataset.sure = '1'; del.textContent = had ? t('rvDelSurePts', { n: had }) : t('rvDelSure'); return; }   // 두 번 눌러야 지움
      busy = true; go.disabled = true; del.disabled = true;
      const r = await send({ action: 'remove', id: review.id, ...(guest || {}) }, guest ? null : await token());
      busy = false; go.disabled = false; del.disabled = false;
      if (r.ok) finish(null, 'rvDeleted'); else fail(r);
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const body = form.elements.body.value.trim();
      if (!rating) { err.textContent = t('rvErrStar'); form.querySelector('[name=rating]').focus(); return; }
      if (body.length < 2) { err.textContent = t('rvErrText'); form.elements.body.focus(); return; }
      err.textContent = '';
      busy = true; go.disabled = true; go.textContent = t('rvSending');
      const fd = new FormData();
      fd.set('productId', productId);
      fd.set('rating', String(rating));
      fd.set('body', body);
      fd.set('keep', JSON.stringify(photos.filter((x) => x.path).map((x) => x.path)));
      if (guest) { fd.set('orderId', guest.orderId); fd.set('contact', guest.contact); }
      photos.filter((x) => x.blob).forEach((x, i) => fd.append('photo', x.blob, `${i + 1}.jpg`));
      const r = await send(fd, guest ? null : await token());
      busy = false; go.disabled = false; go.textContent = t(review ? 'rvSave' : 'rvSubmit');
      if (r.ok) finish(r.data.review, review ? 'rvSaved' : 'rvDone'); else fail(r);
    });
  };

  /* ---------- 마이페이지 주문 및 배송 · 비회원 주문 조회 ---------- */
  /* 내 리뷰 { 제품 id: 리뷰 } — guest 가 있으면 그 주문으로 쓴 것 · 못 읽으면 null */
  const mine = async (guest) => {
    const tok = guest ? null : await token();
    if (!guest && !tok) return null;
    const r = await send({ action: 'mine', ...(guest || {}) }, tok);
    return r.ok ? Object.fromEntries(r.data.reviews.map((x) => [x.productId, x])) : null;
  };
  /* 받은 제품 옆 [리뷰 쓰기] · 이미 썼으면 [내 리뷰] (숨긴 리뷰면 사유도) — map 이 없으면(아직 못 읽음) 아무것도 없음 */
  const btnHtml = (productId, map) => {
    if (!map || !reviewable(S.find(productId))) return '';
    const r = map[productId];
    return `<button class="rv-link" type="button" data-rv-item="${esc(productId)}">${esc(t(r ? 'rvMine' : 'rvWrite'))}</button>${r && r.hidden ? `<small class="rv-hid">${esc(t('rvHiddenTag'))}</small>` : ''}`;
  };

  window.PM_REVIEWS = { reviewable, mount, write, mine, btnHtml };
})();
