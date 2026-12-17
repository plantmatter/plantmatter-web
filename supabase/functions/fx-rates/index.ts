// 참고 금액용 환율 (사장님 지시 2026-12-17 · supabase/web39_fx_rates.sql)
// 하루 한 번 pg_cron 이 부름 → 공개 환율(유럽중앙은행 기준 Frankfurter · 안 되면 open.er-api)에서 1원 = 몇 달러 · 몇 엔을 받아 fx_rates 에 저장
// 사이트는 fx_rates 를 읽어 영어 화면 '≈ $55' · 일본어 화면 '約 ¥8,720' 을 원화 옆에 보여 줌 — 결제는 원화 그대로
// 받는 값 없음 (누가 불러도 같은 공개 환율로 새로 고칠 뿐) · 6시간 안에 이미 고쳤으면 그대로 둠
const URL_BASE = Deno.env.get('SUPABASE_URL') ?? '';
const SERVER_KEY = (() => {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    const k = keys.default ?? Object.values(keys)[0];
    if (typeof k === 'string' && k) return k;
  } catch { /* 없음 */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
})();
const api = (path: string, init: RequestInit = {}) =>
  fetch(`${URL_BASE}${path}`, { ...init, headers: { apikey: SERVER_KEY, Authorization: `Bearer ${SERVER_KEY}`, ...(init.headers ?? {}) } });
const out = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// 1원 = ? (정상 범위를 벗어나면 잘못 받은 값으로 보고 버림)
const OK = { USD: [0.0002, 0.003], JPY: [0.03, 0.4] } as const;
const sane = (r: Record<string, number>) => (Object.keys(OK) as (keyof typeof OK)[]).every((k) => typeof r[k] === 'number' && r[k] > OK[k][0] && r[k] < OK[k][1]);

const SOURCES: { name: string; url: string; pick: (j: any) => { rates: Record<string, number>; date: string | null } }[] = [
  { name: 'frankfurter (ECB)', url: 'https://api.frankfurter.app/latest?from=KRW&to=USD,JPY', pick: (j) => ({ rates: { USD: j?.rates?.USD, JPY: j?.rates?.JPY }, date: j?.date ?? null }) },
  { name: 'frankfurter (ECB)', url: 'https://api.frankfurter.dev/v1/latest?base=KRW&symbols=USD,JPY', pick: (j) => ({ rates: { USD: j?.rates?.USD, JPY: j?.rates?.JPY }, date: j?.date ?? null }) },
  { name: 'open.er-api', url: 'https://open.er-api.com/v6/latest/KRW', pick: (j) => ({ rates: { USD: j?.rates?.USD, JPY: j?.rates?.JPY }, date: typeof j?.time_last_update_utc === 'string' ? new Date(j.time_last_update_utc).toISOString().slice(0, 10) : null }) },
];

Deno.serve(async (req) => {
  if (req.method !== 'POST' && req.method !== 'GET') return out(405, { ok: false });
  const cur = await api('/rest/v1/fx_rates?select=rates,rate_date,source,updated_at&base=eq.KRW').then((r) => (r.ok ? r.json() : [])).catch(() => []);
  const last = Array.isArray(cur) && cur[0] ? cur[0] : null;
  if (last && Date.now() - Date.parse(last.updated_at) < 6 * 3600e3) return out(200, { ok: true, fresh: false, ...last });
  for (const s of SOURCES) {
    try {
      const r = await fetch(s.url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) continue;
      const { rates, date } = s.pick(await r.json());
      if (!sane(rates)) continue;
      const row = { base: 'KRW', rates, rate_date: date, source: s.name, updated_at: new Date().toISOString() };
      const w = await api('/rest/v1/fx_rates?on_conflict=base', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(row),
      });
      if (!w.ok) return out(500, { ok: false, error: 'save_failed', detail: (await w.text()).slice(0, 200) });
      return out(200, { ok: true, fresh: true, ...row });
    } catch { /* 다음 출처 */ }
  }
  return out(502, { ok: false, error: 'no_source', kept: last });
});
