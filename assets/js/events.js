/* PLANT MATTER — MATTER 행사 소식: 목록 (/matter/) · 상세 (/event/?id=…)
   PLANT MATTER 앱과 같은 표(public.matter_events)와 공개 사진 저장소(matter-media)를 씁니다.
   → 앱에서 올린 행사가 사이트에도, 사이트 관리자 페이지(/admin/ › EVENTS)에서 올린 행사가 앱에도 나옵니다.
   - 예정 · 진행 중 · 종료는 날짜(한국 시간)로 자동 (종료일이 비어 있으면 하루 행사)
   - 분류 탭: ALL · 각 묶음(layout.js 의 MATTERS, 예: THE BOTANICAL) — 주소 /matter/?c=the-botanical
     행사 이름이 묶음의 match 로 시작하면 그 묶음 (예: 'THE BOTANICAL VOL.03'). 목록은 예정 · 진행 중(가까운 순) 다음에 지난 행사(최근 순)
   - 포스터는 자르지 않고 전체가 보이게 (세로 포스터 그대로)
   - 회차 줄 (상세 · 사장님 지시 2026-12): 같은 묶음(THE BOTANICAL 등)의 행사가 둘 이상이면 식물의 '같은 속' 줄처럼 포스터 썸네일 + VOL.02 …
     를 최신 회차부터(왼쪽) 나란히 · 행사 설명은 부제 바로 아래 — 누르면 새로고침 없이 그 회차로 넘어감 (식물과 같은 옆으로 밀리는 효과 · style.css .page-ev)
   - [지도] 버튼 (PC · 모바일은 장소 글자 자체가 링크 — layout.js PM_VENUE_LINK): 관리자가 넣은 지도 링크(사이트 전용 표 matter_event_extras · supabase/web11_event_map.sql)가 있으면 그 주소,
     없으면 장소의 주소 부분('·' 뒤)으로 네이버 지도 검색
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요. */
(() => {
  const PM = window.PM;
  if (!PM) return;
  const { t } = PM;
  const SUPA = 'https://qssrtzvipwvxcfszxomo.supabase.co';
  const KEY = 'sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu';   // 공개 키 (products.js 와 같음)
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  /* ---------- 공통 ---------- */
  const posterUrl = (path) => `${SUPA}/storage/v1/object/public/matter-media/${String(path).split('/').map(encodeURIComponent).join('/')}`;
  const todayKst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const endOf = (e) => e.ends_on || e.starts_on;
  const stateOf = (e, d = todayKst()) => (endOf(e) < d ? 'past' : e.starts_on > d ? 'soon' : 'now');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const parts = (s) => { const [y, m, d] = String(s).split('-').map(Number); return { y, m, d }; };
  const p2 = (n) => String(n).padStart(2, '0');
  const dayLabel = (s, lang) => {
    const a = parts(s);
    if (lang === 'en') return `${MONTHS[a.m - 1]} ${a.d}, ${a.y}`;
    if (lang === 'ja') return `${a.y}年${a.m}月${a.d}日`;
    return `${a.y}.${p2(a.m)}.${p2(a.d)}`;
  };
  /* 기간: 2026.09.12~13 · Sep 12–13, 2026 · 2026年9月12日〜13日 (앱과 같은 표기) */
  const dateRange = (e, lang) => {
    const a = parts(e.starts_on);
    const b = e.ends_on && e.ends_on !== e.starts_on ? parts(e.ends_on) : null;
    if (!b) return dayLabel(e.starts_on, lang);
    const sameMonth = b.y === a.y && b.m === a.m;
    if (lang === 'en') return sameMonth ? `${MONTHS[a.m - 1]} ${a.d}–${b.d}, ${a.y}` : `${MONTHS[a.m - 1]} ${a.d}, ${a.y} – ${MONTHS[b.m - 1]} ${b.d}, ${b.y}`;
    if (lang === 'ja') return sameMonth ? `${a.y}年${a.m}月${a.d}日〜${b.d}日` : `${a.y}年${a.m}月${a.d}日〜${b.y !== a.y ? `${b.y}年` : ''}${b.m}月${b.d}日`;
    /* 한국어 날짜는 공지사항과 같은 2026.12.19 형식 (사장님 지시 2026-12-18 · 예전 2026. 12. 19) */
    return sameMonth ? `${a.y}.${p2(a.m)}.${p2(a.d)}~${p2(b.d)}` : `${a.y}.${p2(a.m)}.${p2(a.d)} ~ ${b.y !== a.y ? `${b.y}.` : ''}${p2(b.m)}.${p2(b.d)}`;
  };
  const STATE_KEY = { now: 'evNow', soon: 'evSoon', past: 'evPast' };
  const stateHtml = (e) => { const s = stateOf(e); return `<span class="ev-state ev-state--${s}">${esc(t(STATE_KEY[s]))}</span>`; };
  const upcoming = (list) => list.filter((e) => stateOf(e) !== 'past').sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const past = (list) => list.filter((e) => stateOf(e) === 'past').sort((a, b) => b.starts_on.localeCompare(a.starts_on));
  const SERIES = window.PM_MATTERS || [];
  const norm = (v) => String(v || '').replace(/\s+/g, ' ').trim().toUpperCase();
  const seriesOf = (e) => SERIES.find((x) => norm(e.title).startsWith(norm(x.match || x.name))) || null;
  const load = () => fetch(`${SUPA}/rest/v1/matter_events?select=*&order=starts_on.desc`, { headers: { apikey: KEY } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))));
  /* 지도 링크: 네이버 지도 장소 주소는 뒤에 붙는 긴 꼬리(?c=…)를 떼고 https://map.naver.com/p/entry/place/<번호> 로 */
  const cleanMap = (url) => {
    const u = String(url || '').trim();
    if (!/^https:\/\/\S+$/i.test(u)) return '';
    const m = u.match(/^https:\/\/map\.naver\.com\/p\/(?:entry|search\/[^/?#]+)\/place\/(\d+)/i)
      || u.match(/^https:\/\/(?:m|pcmap)\.place\.naver\.com\/(?:[a-z]+\/)?(\d+)/i);
    return m ? `https://map.naver.com/p/entry/place/${m[1]}` : u.slice(0, 500);
  };
  const extrasOf = (e) => { const x = e && e.matter_event_extras; return (Array.isArray(x) ? x[0] : x) || {}; };
  const mapUrl = (e) => {
    const own = cleanMap(extrasOf(e).map_url);
    if (own) return own;
    const venue = String((e && e.venue) || '').trim();
    if (!venue) return '';
    const addr = venue.includes('·') ? venue.split('·').pop().trim() : venue;   // '풀집 PULLZIP · 서울 구로구 …' → 주소 부분
    return `https://map.naver.com/p/search/${encodeURIComponent(addr.replace(/,?\s*\d+층.*$/, '') || venue)}`;
  };
  /* 참여 업체 · 스폰서 (사이트 전용 표 matter_event_extras.vendors / sponsors · supabase/web20) — [{ name, ig }]
     관리자 입력: 한 줄에 한 곳 '이름 @인스타그램아이디' (인스타그램 주소를 붙여 넣어도 됨 · 아이디 없이 이름만도 됨) */
  const igHandle = (h) => (/^[A-Za-z0-9._]{1,30}$/.test(String(h || '')) ? String(h) : '');
  const parsePeople = (text) => String(text || '').split(/\n+/).map((line) => {
    let s = line.trim();
    if (!s) return null;
    let ig = '';
    const m = s.match(/(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?\S*/i) || s.match(/@([A-Za-z0-9._]{1,30})/);
    if (m) { ig = m[1]; s = s.replace(m[0], ' '); }
    const name = s.replace(/\s+/g, ' ').replace(/^[\s·|,:\-–—]+|[\s·|,:\-–—()]+$/g, '').trim().slice(0, 60) || ig;
    return name ? { name, ig: igHandle(ig) } : null;
  }).filter(Boolean);
  const label = (x) => (x.ig && x.name === x.ig ? `@${x.ig}` : x.name);   // 이름 없이 아이디만 쓴 곳은 '@아이디'로
  const peopleText = (list) => (Array.isArray(list) ? list : []).map((x) => (x.ig && x.name === x.ig ? `@${x.ig}` : `${x.name}${x.ig ? ` @${x.ig}` : ''}`)).join('\n');
  /* 이름 하나(띄어쓰기 포함)는 한 덩어리 — 줄은 이름과 이름 사이에서만 바뀜 · 사이의 '·' 는 style.css .ev__p::before (줄 맨 앞의 '·' 는 안 보임) */
  const peopleHtml = (list) => {
    const items = (Array.isArray(list) ? list : []).filter((x) => x && x.name).map((x) => {
      const h = igHandle(x.ig);
      return `<li class="ev__p">${h ? `<a class="ev__ig" href="https://www.instagram.com/${h}/" target="_blank" rel="noopener" title="@${h}">${esc(label(x))}</a>` : `<span>${esc(x.name)}</span>`}</li>`;
    });
    return items.length ? `<ul class="ev__plist">${items.join('')}</ul>` : '';
  };
  /* 참여 업체 · 스폰서: 접고 펴는 줄 (사장님 지시 2026-12) — 접힘: 이름들을 한 줄로 미리 보기(넘치면 …) + 화살표 · 펼침: 지금 목록 그대로 (style.css .ev__fold) */
  const foldHtml = (title, list) => {
    const html = peopleHtml(list);
    if (!html) return '';
    const preview = list.filter((x) => x && x.name).map(label).join(' · ');
    return `<details class="ev__fold">
      <summary><span class="ev__fold-k">${esc(title)}</span><span class="ev__fold-v">${esc(preview)}</span><svg class="ev__fold-chev" viewBox="0 0 14 8" aria-hidden="true"><path d="M1 1l6 6 6-6"/></svg></summary>
      <div class="ev__people ev__fold-body">${html}</div>
    </details>`;
  };
  window.PM_EVENTS = { posterUrl, stateOf, dateRange, todayKst, seriesOf, cleanMap, extrasOf, mapUrl, igHandle, parsePeople, peopleText };

  /* ---------- 목록 (/matter/) ---------- */
  const listMain = document.querySelector('[data-events]');
  if (listMain) {
    const TABS = { all: 'ALL' };
    SERIES.forEach((x) => { TABS[x.id] = x.name; });
    const ORDER = Object.keys(TABS);
    const titleEl = listMain.querySelector('[data-title]');
    const headEl = listMain.querySelector('.list__head');
    const countEl = listMain.querySelector('[data-count]');
    const gridEl = listMain.querySelector('[data-grid]');
    const emptyEl = listMain.querySelector('[data-empty]');
    const pillsEl = listMain.querySelector('[data-pills]');
    pillsEl.innerHTML = ORDER.map((c) => `<a class="pill" href="${c === 'all' ? '/matter/' : `/matter/?c=${encodeURIComponent(c)}`}" data-ev-tab="${esc(c)}">${esc(TABS[c])}</a>`).join('');
    const tabs = [...pillsEl.querySelectorAll('[data-ev-tab]')];
    const valid = (c) => (TABS[c] ? c : 'all');
    const fromUrl = () => valid(new URLSearchParams(location.search).get('c'));
    const urlFor = (c) => (c === 'all' ? '/matter/' : `/matter/?c=${c}`);
    let cur = fromUrl();
    let events = null;   // 아직 못 읽음
    let failed = false;
    if (window.PM_TITLE_FOLLOW) window.PM_TITLE_FOLLOW(headEl, listMain.querySelector('.list__bar'));
    /* 썸네일: A 판형(1:√2)에 거의 맞는 포스터는 칸을 꽉 채움 → 몇 px 어긋남으로 위아래에 생기는 회색 줄 없앰.
       판형이 많이 다른 포스터(정사각형 등)만 자르지 않고 전체를 보여 줌 */
    gridEl.addEventListener('load', (e) => {
      const img = e.target;
      if (!img.matches || !img.matches('.ev-card__img img') || !img.naturalWidth) return;
      const r = img.naturalWidth / img.naturalHeight;
      img.classList.toggle('is-fill', Math.abs(r / (420 / 594) - 1) < 0.04);
    }, true);

    const card = (e, lang) => {
      const s = stateOf(e);
      const poster = (e.poster_paths || [])[0];
      return `<li class="card ev-card is-${s}">
        <a class="card__link" href="/event/?id=${encodeURIComponent(e.id)}">
          <span class="card__img ev-card__img is-plain">${poster ? `<img src="${esc(posterUrl(poster))}" alt="${esc(e.title)}" loading="lazy">` : ''}</span>
          <span class="card__body">
            <span class="ev-card__meta">${stateHtml(e)}<span>${esc(dateRange(e, lang))}</span></span>
            <span class="card__name">${esc(e.title)}</span>
            ${e.venue ? `<span class="card__sci">${esc(e.venue)}</span>` : ''}
          </span>
        </a>
      </li>`;
    };
    const renderTabs = () => tabs.forEach((a) => {
      const on = a.dataset.evTab === cur;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const renderContent = () => {
      const lang = PM.getLang();
      titleEl.textContent = window.PM_FIXED_TITLE ? 'MATTER' : TABS[cur];   // 모바일: 제목은 메뉴 이름 그대로 · 고른 분류는 탭으로 (layout.js PM_FIXED_TITLE · 사장님 지시 2026-12-18)
      document.title = `MATTER · ${TABS[cur]} — PLANT MATTER`;
      if (failed) { gridEl.innerHTML = ''; countEl.textContent = ''; emptyEl.textContent = t('evLoadFail'); emptyEl.hidden = false; return; }
      if (!events) { gridEl.innerHTML = ''; countEl.textContent = ''; emptyEl.hidden = true; return; }
      const mine = cur === 'all' ? events : events.filter((e) => { const x = seriesOf(e); return x && x.id === cur; });
      const list = [...upcoming(mine), ...past(mine)];
      countEl.textContent = list.length ? (list.length === 1 ? t('evCountOne') : t('evCount', { n: list.length })) : '';
      gridEl.innerHTML = list.map((e) => card(e, lang)).join('');
      emptyEl.textContent = t(cur === 'all' ? 'evNone' : 'evNoneSeries');
      emptyEl.hidden = list.length > 0;
    };

    /* 탭을 바꿀 때 옆으로 넘기는 애니메이션 (PLANT 목록과 같은 거리 · 시간 · 곡선) */
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let running = [];
    const slideTo = (from) => {
      const dir = Math.sign(ORDER.indexOf(cur) - ORDER.indexOf(from));
      running.forEach((a) => a.cancel());
      running = [];
      if (!dir || reduceMotion.matches || !gridEl.animate) { renderContent(); return; }
      const targets = [window.PM_FIXED_TITLE ? null : headEl, countEl, gridEl, emptyEl].filter(Boolean);   // 제목이 그대로면 제목은 움직이지 않음
      const dist = Math.round(Math.min(72, window.innerWidth * 0.08));
      const outs = targets.map((el) => el.animate(
        [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-dir * dist}px)`, opacity: 0 }],
        { duration: 220, easing: 'cubic-bezier(.55, 0, .75, .3)', fill: 'forwards' }));
      running = outs;
      Promise.all(outs.map((a) => a.finished)).then(() => {
        renderContent();
        outs.forEach((a) => a.cancel());
        running = targets.map((el) => el.animate(
          [{ transform: `translateX(${dir * dist}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
          { duration: 560, delay: el === gridEl || el === emptyEl ? 40 : 0, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' }));
      }, () => {});
    };
    const go = (next, push = true) => {
      const from = cur;
      cur = valid(next);
      if (push) history.pushState(null, '', urlFor(cur));
      renderTabs();
      slideTo(from);
    };
    /* 탭 · 상단 MATTER 메뉴의 묶음 링크(/matter/…)는 이 페이지 안에서 바로 바꿈 */
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="/matter/"]');
      if (!a || a.hasAttribute('data-menu') || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;   // 상단 MATTER 탭 자체는 메뉴 열기 그대로
      e.preventDefault();
      if (PM.closeMenu) PM.closeMenu();
      const next = valid(new URL(a.href, location.href).searchParams.get('c'));
      if (next !== cur) go(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    window.addEventListener('popstate', () => go(fromUrl(), false));
    renderTabs();
    renderContent();
    PM.onLang(renderContent);
    load().then((rows) => { events = Array.isArray(rows) ? rows : []; renderContent(); })
      .catch((err) => { console.error(err); failed = true; renderContent(); });
  }

  /* ---------- 상세 (/event/?id=…) ---------- */
  const detail = document.querySelector('[data-event]');
  if (detail) {
    const id = new URLSearchParams(location.search).get('id') || '';
    const crumb = document.querySelector('[data-ev-crumb]');
    let ev = null;
    let all = [];   // 모든 행사 (회차 줄)
    let state = 'loading';   // loading | ok | none
    /* 포스터 넘겨 보기: 손가락 · 트랙패드로 옆으로 밀기 (scroll-snap) · 점 · 키보드 ← →
       자동 넘김 (사장님 지시 2026-12-12): 6초마다 다음 포스터 · 마지막 다음은 다시 첫 장 (되감지 않고 계속 앞으로 —
       첫 장 복사본을 맨 뒤에 붙여 두고, 거기 도착하면 조용히 진짜 첫 장으로 바꿈)
       손가락으로 누르고 있는 동안 · 다른 탭을 볼 때 · '동작 줄이기' 설정이면 멈춤 · 직접 넘기면 (점 · 키보드 · 밀기) 그때부터 다시 6초 */
    const EV_INTERVAL = 6000;
    let galStop = () => {};
    const setupGal = () => {
      galStop();
      galStop = () => {};
      const track = detail.querySelector('[data-ev-track]');
      const dots = [...detail.querySelectorAll('[data-ev-dot]')];
      if (!track || dots.length < 2) return;
      const n = dots.length;
      const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const clone = track.children[0].cloneNode(true);
      clone.setAttribute('aria-hidden', 'true');
      clone.querySelectorAll('img').forEach((im) => { im.alt = ''; im.removeAttribute('loading'); });
      track.appendChild(clone);
      const w = () => Math.max(1, track.clientWidth);
      const raw = () => Math.round(track.scrollLeft / w());
      const cur = () => raw() % n;
      const go = (k) => {
        const i = Math.max(0, Math.min(n, k));   // n = 첫 장 복사본 (마지막 다음)
        track.scrollTo({ left: i * w(), behavior: calm() ? 'auto' : 'smooth' });
      };
      let raf = 0;
      const mark = () => {
        raf = 0;
        if (raw() >= n && Math.abs(track.scrollLeft - n * w()) < 2) track.scrollTo({ left: 0, behavior: 'instant' });   // 복사본에 도착 → 진짜 첫 장
        const k = cur();
        dots.forEach((d, i) => { d.classList.toggle('is-active', i === k); d.setAttribute('aria-current', String(i === k)); });
      };
      let timer = 0;
      let held = false;
      const arm = () => {
        clearTimeout(timer);
        if (held || calm() || document.hidden || !track.isConnected) return;
        timer = setTimeout(() => { go(cur() + 1); arm(); }, EV_INTERVAL);
      };
      track.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(mark); }, { passive: true });
      dots.forEach((d) => d.addEventListener('click', () => { go(Number(d.dataset.evDot)); arm(); }));
      track.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        go(cur() + (e.key === 'ArrowRight' ? 1 : -1));
        arm();
      });
      const hold = () => { held = true; clearTimeout(timer); };
      const release = () => { held = false; arm(); };
      track.addEventListener('pointerdown', hold);
      track.addEventListener('touchstart', hold, { passive: true });
      ['pointerup', 'pointercancel', 'touchend', 'touchcancel'].forEach((t) => track.addEventListener(t, release, { passive: true }));
      track.addEventListener('wheel', () => arm(), { passive: true });   // 트랙패드로 옆으로 밀면 그때부터 다시 6초
      const onVis = () => (document.hidden ? clearTimeout(timer) : arm());
      document.addEventListener('visibilitychange', onVis);
      galStop = () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVis); };
      mark();
      arm();
    };
    /* 회차 이름: 제목 → 부제 순서로 'VOL.03' 을 찾고, 없으면 묶음 이름을 뺀 나머지 제목, 그래도 없으면 연도 */
    const editionOf = (e) => {
      const m = `${e.title || ''} ${e.subtitle || ''}`.match(/VOL\.?\s*0*(\d{1,3})/i);
      if (m) return `VOL.${m[1].padStart(2, '0')}`;
      const x = seriesOf(e);
      const rest = x ? String(e.title || '').trim().slice(String(x.match || x.name).trim().length).trim() : '';
      return rest || String(e.starts_on || '').slice(0, 4);
    };
    const editionsOf = (e) => {
      const x = e && seriesOf(e);
      if (!x) return [];
      const list = all.filter((y) => { const z = seriesOf(y); return z && z.id === x.id; }).sort((a, b) => b.starts_on.localeCompare(a.starts_on));   // 최신 회차가 왼쪽 (사장님 지시 2026-12)
      return list.length < 2 ? [] : list;
    };
    const editionsHtml = () => {
      const list = editionsOf(ev);
      if (!list.length) return '';
      const x = seriesOf(ev);
      return `<nav class="pd-sib ev-sib" aria-label="${esc(t('evEditions', { name: x.name }))}">
          <p class="pd-sib__label">${esc(x.name)}</p>
          <ul class="pd-sib__list">${list.map((e) => {
            const here = e.id === ev.id;
            const img = (e.poster_paths || [])[0];
            return `<li><a class="pd-sib__item${here ? ' is-here' : ''}${stateOf(e) === 'past' ? ' is-past' : ''}" href="/event/?id=${encodeURIComponent(e.id)}" data-ev-id="${esc(e.id)}"${here ? ' aria-current="true"' : ''} title="${esc(e.title)}">
              <span class="pd-sib__img">${img ? `<img src="${esc(posterUrl(img))}" alt="" loading="lazy">` : ''}</span>
              <span class="pd-sib__name">${esc(editionOf(e))}</span>
            </a></li>`;
          }).join('')}</ul>
        </nav>`;
    };
    const render = () => {
      const lang = PM.getLang();
      if (state === 'loading') { detail.innerHTML = ''; return; }
      if (state === 'none') {
        document.title = 'MATTER — PLANT MATTER';
        detail.innerHTML = `<div class="pd-none"><p>${esc(t('evNotFound'))}</p><a class="btn-line" href="/matter/">${esc(t('evBack'))}</a></div>`;
        if (crumb) crumb.hidden = true;
        return;
      }
      document.title = `${ev.title} — PLANT MATTER`;
      const posters = ev.poster_paths || [];
      const map = ev.venue ? mapUrl(ev) : '';
      /* 장소: PC 는 '장소 [지도 보기]' · 모바일은 장소 글자 자체가 지도 링크 (사장님 지시 2026-12 · layout.js PM_VENUE_LINK) */
      const venueHtml = (venue, url) => {
        if (!url) return esc(venue);
        if (window.PM_VENUE_LINK === true) return `<a class="ev__venue" href="${esc(url)}" target="_blank" rel="noopener" aria-label="${esc(`${venue} — ${t('evMap')}`)}">${esc(venue)}</a>`;
        return `${esc(venue)} <a class="ev__map" href="${esc(url)}" target="_blank" rel="noopener">${esc(t('evMap'))}</a>`;
      };
      const link = /^https?:\/\//i.test(ev.link_url || '') ? ev.link_url : '';
      const n = posters.length;
      const X = extrasOf(ev);
      const vendors = foldHtml(t('evVendors'), X.vendors);
      const sponsors = foldHtml(t('evSponsors'), X.sponsors);
      /* 포스터: 옆으로 넘겨 보기 (모바일 상품 사진처럼 · 점 · 화살표 없음) — PC 는 왼쪽 칸 너비에 꽉 차게 (style.css .ev-gal) */
      detail.innerHTML = `
        <div class="pd__media ev__media${stateOf(ev) === 'past' ? ' is-past' : ''}">
          ${n ? `<div class="ev-gal">
            <div class="ev-gal__track" data-ev-track${n > 1 ? ` tabindex="0" role="group" aria-roledescription="carousel" aria-label="${esc(ev.title)}"` : ''}>
              ${posters.map((p, i) => `<figure class="ev__poster"><img src="${esc(posterUrl(p))}" alt="${esc(i ? `${ev.title} ${i + 1}` : ev.title)}"${i ? ' loading="lazy"' : ''}></figure>`).join('')}
            </div>
          </div>
          ${n > 1 ? `<div class="ev-gal__dots" role="group" aria-label="${esc(t('evPick'))}">${posters.map((_, i) => `<button class="ev-dot${i ? '' : ' is-active'}" type="button" data-ev-dot="${i}" aria-label="${esc(t('evGo', { n: i + 1, total: n }))}" aria-current="${i ? 'false' : 'true'}"></button>`).join('')}</div>` : ''}`
            : '<figure class="ev__poster ev__poster--empty"></figure>'}
        </div>
        <div class="pd__info">
          <div class="pd__inner">
            <p class="ev__meta">${stateHtml(ev)}<span>${esc(dateRange(ev, lang))}</span></p>
            <h1 class="pd__name">${esc(ev.title)}</h1>
            ${ev.subtitle ? `<p class="pd__sci ev__sub">${esc(ev.subtitle)}</p>` : ''}
            ${ev.description ? `<p class="pd__desc ev__desc">${esc(ev.description)}</p>` : ''}
            <dl class="ev__dl">
              <div><dt>${esc(t('evWhen'))}</dt><dd>${esc(dateRange(ev, lang))}</dd></div>
              ${ev.venue ? `<div><dt>${esc(t('evWhere'))}</dt><dd>${venueHtml(ev.venue, map)}</dd></div>` : ''}
            </dl>
            ${vendors}${sponsors}
            ${editionsHtml()}
            ${link
    /* [자세히 보기]가 있으면 [목록]과 양옆에 나란히 (사장님 지시 2026-12-18) · 없으면 [목록]만 공지사항처럼 */
    ? `<div class="ev__actions"><a class="btn-buy" href="${esc(link)}" target="_blank" rel="noopener">${esc(t('evMore'))}</a><a class="btn-line" href="/matter/">${esc(t('ntcList'))}</a></div>`
    : `<p class="ev__foot ntc-doc__foot"><a class="btn-line" href="/matter/">${esc(t('ntcList'))}</a></p>`}
          </div>
        </div>`;
      setupGal();
      if (crumb) {
        crumb.hidden = false;
        const x = seriesOf(ev);
        crumb.innerHTML = `<a href="/">HOME</a><span aria-hidden="true">/</span><a href="/matter/">MATTER</a><span aria-hidden="true">/</span>`
          + (x ? `<a href="/matter/?c=${encodeURIComponent(x.id)}">${esc(x.name)}</a><span aria-hidden="true">/</span>` : '')
          + `<span aria-current="page">${esc(ev.title)}</span>`;
        const meta = window.PM_CRUMB_TOP && detail.querySelector('.ev__meta');   // 모바일: 위치 표시를 행사 이름 위 작은 한 줄로 (layout.js PM_CRUMB_TOP · 사장님 지시 2026-12-18)
        if (meta) { crumb.classList.add('is-top'); meta.before(crumb); }
      }
    };
    /* 회차 줄을 누르면 새로고침 없이 그 회차로 (식물 product.js swapTo 와 같은 방식 · 회차 줄은 화면에서 같은 자리에 머묾) */
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const preload = (src) => new Promise((done) => { if (!src) { done(); return; } const im = new Image(); im.onload = im.onerror = () => done(); im.src = src; setTimeout(done, 700); });
    let swapping = false;
    const swapTo = async (nextId, push) => {
      const next = all.find((e) => e.id === nextId);
      if (!next || !ev || next.id === ev.id || swapping) return;
      swapping = true;
      const order = editionsOf(ev).map((e) => e.id);
      const dir = order.indexOf(next.id) < order.indexOf(ev.id) ? -1 : 1;   // 왼쪽(더 최신) 회차면 -1
      const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const oldRow = detail.querySelector('.ev-sib');
      const rowTop = oldRow ? oldRow.getBoundingClientRect().top : null;
      detail.style.setProperty('--pd-dir', String(dir));
      if (animate) {
        detail.classList.add('is-leaving');
        await Promise.all([wait(230), preload((next.poster_paths || [])[0] && posterUrl(next.poster_paths[0]))]);
      }
      ev = next;
      if (push) history.pushState({ pmEvent: ev.id }, '', `/event/?id=${encodeURIComponent(ev.id)}`);
      detail.classList.remove('is-leaving');
      if (animate) detail.classList.add('is-entering');
      render();
      const newRow = detail.querySelector('.ev-sib');
      if (oldRow && newRow) {   // 썸네일이 다시 그려지며 깜빡이지 않게 원래 줄을 다시 끼우고 테두리만 옮김
        newRow.replaceWith(oldRow);
        oldRow.querySelectorAll('.pd-sib__item').forEach((a) => {
          const here = a.dataset.evId === ev.id;
          a.classList.toggle('is-here', here);
          if (here) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        });
      }
      const row = detail.querySelector('.ev-sib');
      if (row && rowTop != null) window.scrollBy(0, row.getBoundingClientRect().top - rowTop);
      if (animate) {
        void detail.offsetWidth;
        detail.classList.remove('is-entering');
        await wait(420);
      }
      swapping = false;
    };
    detail.addEventListener('click', (e) => {
      const a = e.target.closest('.ev-sib .pd-sib__item');
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (a.classList.contains('is-here')) return;
      swapTo(a.dataset.evId, true);
    });
    window.addEventListener('popstate', () => {
      const nid = new URLSearchParams(location.search).get('id');
      if (ev && nid && nid !== ev.id) swapTo(nid, false);
    });
    PM.onLang(render);
    if (!/^[0-9a-f-]{36}$/i.test(id)) { state = 'none'; render(); }
    else {
      fetch(`${SUPA}/rest/v1/matter_events?select=*,matter_event_extras(*)&order=starts_on.desc`, { headers: { apikey: KEY } })   // 모든 행사 + 옆 표(지도 링크 · 참여 업체 · 스폰서) — 회차 줄에 씀
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((rows) => { all = Array.isArray(rows) ? rows : []; ev = all.find((e) => e.id === id) || null; state = ev ? 'ok' : 'none'; render(); })
        .catch((err) => { console.error(err); state = 'none'; render(); });
    }
  }
})();
