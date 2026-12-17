/* PLANT MATTER — 공지사항 (/notice/) · 사장님 지시 2026-12-10
   목록 (탬버린즈처럼 제목 한 줄씩 · 오른쪽에 게시일) · 주소 끝 ?id=<공지 id> 면 그 공지 본문 + [목록]
   공지는 Supabase 표 site_notices (supabase/web31_notices.sql) — '공개' 공지만 · 관리자 페이지 › NOTICES 에서 쓰기 · 고치기 · 숨기기
   영어 · 일본어 제목 · 본문이 비어 있으면 한국어로 보임
   본문: 빈 줄로 문단 나눔 · '■' 로 시작하는 줄은 소제목 · https:// 주소와 이메일은 링크로
   PC(plantmatter-web)와 모바일(plantmatter-mobile) 저장소에 같은 파일이 있으니 둘 다 고쳐 주세요. */
(() => {
  const PM = window.PM;
  const box = document.querySelector('[data-ntc]');
  if (!PM || !box) return;
  const { t } = PM;
  const SUPA = 'https://qssrtzvipwvxcfszxomo.supabase.co';
  const KEY = 'sb_publishable_qJhjHRcc95Ew7bYRs3Qt4A_N0nQw9hu';   // 공개 키 (products.js 와 같음)
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const id = (new URLSearchParams(location.search).get('id') || '').trim();
  const get = (q) => fetch(`${SUPA}/rest/v1/site_notices?${q}`, { headers: { apikey: KEY } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))));

  const pick = (n, field) => { const l = PM.getLang(); return (l !== 'ko' && n[`${field}_${l}`]) || n[field] || ''; };
  const day = (s) => String(s || '').replace(/-/g, '.');   // 2026.12.10
  /* 본문 글 → HTML (주소 · 이메일 링크) */
  const linkify = (s) => esc(s).replace(/(https?:\/\/[^\s<>"'()（）]+)|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g, (m, url, mail) => {
    if (mail) return `<a href="mailto:${mail}">${mail}</a>`;
    const tail = (url.match(/[.,。、]+$/) || [''])[0];
    const u = tail ? url.slice(0, -tail.length) : url;
    return `<a href="${u}" target="_blank" rel="noopener">${u}</a>${tail}`;
  });
  const bodyHtml = (text) => String(text || '').replace(/\r\n?/g, '\n').trim().split(/\n{2,}/).map((block) => {
    const lines = block.split('\n');
    let head = '';
    if (/^■/.test(lines[0])) head = `<h3>${linkify(lines.shift().replace(/^■\s*/, ''))}</h3>`;
    return head + (lines.length ? `<p>${lines.map(linkify).join('<br>')}</p>` : '');
  }).join('');

  let rows = null;   // 목록 또는 [공지 하나]
  let failed = false;
  const msg = (key) => `<p class="ntc__msg">${esc(t(key))}</p>`;
  const render = () => {
    if (failed) { box.innerHTML = msg('ntcFail'); return; }
    if (!rows) { box.innerHTML = msg('loading'); return; }
    if (id) {
      const n = rows[0];
      if (!n) { box.innerHTML = `${msg('ntcNotFound')}<p class="ntc-doc__foot"><a class="btn-line" href="/notice/">${esc(t('ntcList'))}</a></p>`; return; }
      document.title = `${pick(n, 'title')} — PLANT MATTER`;
      box.innerHTML = `<article class="ntc-doc">
        <header class="ntc-doc__head"><h2 class="ntc-doc__title">${esc(pick(n, 'title'))}</h2><p class="ntc-doc__date">${esc(day(n.posted_on))}</p></header>
        <div class="ntc-doc__body">${bodyHtml(pick(n, 'body'))}</div>
        <p class="ntc-doc__foot"><a class="btn-line" href="/notice/">${esc(t('ntcList'))}</a></p>
      </article>`;
      return;
    }
    box.innerHTML = rows.length ? `<ul class="ntc-list">${rows.map((n) => `<li>
        <a class="ntc-row" href="/notice/?id=${encodeURIComponent(n.id)}"><span class="ntc-row__title">${esc(pick(n, 'title'))}</span><span class="ntc-row__date">${esc(day(n.posted_on))}</span></a>
      </li>`).join('')}</ul>` : msg('ntcEmpty');
  };

  render();
  PM.onLang(render);
  const q = id
    ? (UUID.test(id) ? get(`select=*&id=eq.${encodeURIComponent(id)}&visible=eq.true`) : Promise.resolve([]))
    : get('select=id,title,title_en,title_ja,posted_on&visible=eq.true&order=posted_on.desc,created_at.desc&limit=200');
  q.then((data) => { rows = Array.isArray(data) ? data : []; render(); })
    .catch(() => { failed = true; render(); });
})();
