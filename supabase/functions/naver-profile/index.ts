/* PLANT MATTER — 네이버로 처음 로그인한 분의 이름 · 휴대폰 번호 읽기 (사장님 지시 2027-01-02 '이렇게 받자' · 사이트 assets/js/auth.js naverProfile)
   배포: verify_jwt = false (로그인 토큰은 아래에서 직접 확인)
   네이버는 로그인 확인서(id_token)에 이름 · 번호를 넣어 주지 않고, 로그인할 때 받은 접근 토큰으로 프로필 조회를 따로 해야 줌 (브라우저에서는 부를 수 없어 서버를 거침)
   POST { token: 네이버 접근 토큰 } + 로그인 토큰 → { name, phone } — 가입 화면 '추가 정보' 칸을 미리 채우는 데만 씀
   여기서는 아무것도 저장하지 않고, 토큰 · 이름 · 번호를 기록(로그)에 남기지 않음 · 네이버가 다른 정보를 더 보내도 돌려주지 않음 */

const ORIGINS = ['https://plantmatter.kr', 'https://www.plantmatter.kr', 'https://m.plantmatter.kr'];
const URL_BASE = Deno.env.get('SUPABASE_URL') ?? '';
const SERVER_KEY = (() => {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    const k = keys.default ?? Object.values(keys)[0];
    if (typeof k === 'string' && k) return k;
  } catch { /* 없음 */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
})();
const PROVIDER = 'custom:naver';   // assets/js/auth.js SOCIAL.naver 와 같게

const cors = (req: Request) => {
  const o = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
    'Vary': 'Origin',
  };
};
const json = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

/* 네이버로 로그인한 회원인지 */
const isNaverUser = async (req: Request) => {
  const tok = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (tok.split('.').length !== 3) return false;
  const r = await fetch(`${URL_BASE}/auth/v1/user`, { headers: { apikey: SERVER_KEY, Authorization: `Bearer ${tok}` } });
  if (!r.ok) return false;
  const u = await r.json();
  const list = Array.isArray(u?.identities) ? u.identities : [];
  return list.some((i: { provider?: string }) => i?.provider === PROVIDER);
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method' });
  try {
    const b = await req.json().catch(() => null);
    const token = typeof b?.token === 'string' ? b.token.trim() : '';
    if (!/^[\x21-\x7e]{10,2000}$/.test(token)) return json(req, 400, { error: 'token' });
    if (!await isNaverUser(req)) return json(req, 401, { error: 'login' });
    const r = await fetch('https://openapi.naver.com/v1/nid/me', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) });
    const d = await r.json().catch(() => null);
    if (!r.ok || d?.resultcode !== '00') {
      console.warn('naver profile', r.status, String(d?.resultcode ?? '').slice(0, 10));   // 024 = 접근 토큰이 맞지 않음 · 403 = 네이버 앱의 API 설정
      return json(req, 502, { error: 'naver' });
    }
    const p = d.response ?? {};
    return json(req, 200, { name: String(p.name ?? '').trim().slice(0, 40), phone: String(p.mobile ?? '').replace(/\D/g, '').slice(0, 15) });   // 동의하지 않은 항목은 빈 값
  } catch (e) {
    console.error('naver profile', (e as Error)?.name ?? 'error');
    return json(req, 500, { error: 'server' });
  }
});
