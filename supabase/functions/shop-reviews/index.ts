/* PLANT MATTER — 제품 리뷰 쓰기 · 고치기 · 지우기 (사장님 지시 2027-01-01 · supabase/web51_reviews.sql · 사이트 assets/js/reviews.js)
   배포: verify_jwt = false (비회원도 씀 · 회원은 토큰을 직접 확인)
   쓸 수 있는 분 = 그 제품을 받으신 분 — 배송 완료(수령 완료) 주문에 그 제품이 들어 있어야 함 · 제품마다 한 번
     회원: 로그인 토큰 → 본인 주문에서 찾음 (관리자 계정은 본인 테스트 주문으로도 써 볼 수 있음 · 적립금은 web52 review_test_ok) · 비회원: 주문번호 + 주문할 때 쓴 이메일 또는 휴대폰 번호 (주문 조회와 같은 확인)
   식물은 리뷰 없음 — PRODUCT(line) · COLLAB(collab) 제품만
   action  mine   { productId? } + 토큰 · { orderId, contact } → 내 리뷰 (+ 회원이 productId 를 주면 쓸 수 있는 주문)
           save   multipart: productId · rating · body · keep(JSON, 남길 사진) · photo(JPEG 여러 장) + 토큰 또는 orderId · contact
           remove { id } + 토큰 또는 orderId · contact — 적립금을 받은 리뷰는 409 paid (아래 views)
           sweep  { id } — DB 가 리뷰를 지운 뒤 부탁 · 없어진 리뷰의 사진만 지움 */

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
const BUCKET = 'review-photos';
const MAX_PHOTOS = 5;
const MAX_BYTES = 4 * 1024 * 1024;   // 한 장 (사이트가 긴 쪽 1600px JPEG 로 줄여 보냄 · 보관함 제한과 같게)
const MIN_TEXT = 2, MAX_TEXT = 1000;   // web51 의 body 제한과 같게

const ID_RE = /^[a-z0-9][a-z0-9-]{1,79}$/;
const ORDER_RE = /^[A-Za-z0-9_-]{6,64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '');

type Row = Record<string, any>;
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
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });
const api = (path: string, init: RequestInit = {}) =>
  fetch(`${URL_BASE}${path}`, { ...init, headers: { apikey: SERVER_KEY, Authorization: `Bearer ${SERVER_KEY}`, ...(init.headers ?? {}) } });
const rows = async (path: string): Promise<Row[]> => {
  const r = await api(`/rest/v1/${path}`);
  if (!r.ok) throw new Error(`read ${r.status} ${await r.text()}`);
  return await r.json();
};
const enc = encodeURIComponent;

/* 로그인한 회원이면 회원 번호 (shop-payment 의 userIdOf 와 같음) */
const userIdOf = async (req: Request) => {
  const tok = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!tok || tok.split('.').length !== 3) return null;
  try {
    const r = await fetch(`${URL_BASE}/auth/v1/user`, { headers: { apikey: SERVER_KEY, Authorization: `Bearer ${tok}` } });
    if (!r.ok) return null;
    const u = await r.json();
    return typeof u?.id === 'string' ? u.id as string : null;
  } catch { return null; }
};
/* 비회원 확인 값: 주문할 때 쓴 이메일 또는 주문자 휴대폰 번호 (shop-payment 의 contactMatches 와 같음) */
const contactMatches = (o: Row, v: string) => {
  const s = String(v ?? '').trim();
  if (s.includes('@')) return EMAIL_RE.test(s) && String(o.buyer?.email ?? '').trim().toLowerCase() === s.toLowerCase();
  const d = digits(s);
  return /^01\d{8,9}$/.test(d) && digits(o.buyer?.phone) === d;
};
const ORDER_COLS = 'id,user_id,status,test,items,buyer,created_at';
/* 비회원 주문: 번호 · 확인 값이 맞고 받으신 주문일 때만 (회원 주문은 로그인해서) */
const guestOrder = async (orderId: unknown, contact: unknown) => {
  const id = String(orderId ?? '').trim().toUpperCase();
  const c = String(contact ?? '').slice(0, 120);
  if (!ORDER_RE.test(id) || !c) return null;
  const o = (await rows(`shop_orders?id=eq.${enc(id)}&select=${ORDER_COLS}`))[0];
  return o && !o.user_id && !o.test && o.status === 'delivered' && contactMatches(o, c) ? o : null;
};
const hasItem = (o: Row, productId: string) => (o.items ?? []).some((i: Row) => i.id === productId);
const isAdmin = async (uid: string) => (await rows(`app_admins?user_id=eq.${enc(uid)}&select=user_id`)).length > 0;
/* 회원: 그 제품이 든 받으신 주문 가운데 가장 최근 것 · 없으면 관리자 계정만 본인 테스트 주문 (사장님 지시 2027-01-01 · 적립금은 DB 트리거 — web52 review_test_ok 가 꺼져 있으면 0) */
const memberOrder = async (uid: string, productId: string) =>
  (await findOrder(uid, productId, false)) ?? ((await isAdmin(uid)) ? await findOrder(uid, productId, true) : null);
const findOrder = async (uid: string, productId: string, test: boolean) =>
  (await rows(`shop_orders?user_id=eq.${enc(uid)}&status=eq.delivered&test=eq.${test}&items=cs.${enc(JSON.stringify([{ id: productId }]))}&select=${ORDER_COLS}&order=created_at.desc&limit=1`))[0] ?? null;
const reviewable = (p: Row | undefined) => !!p && !p.category && !!(p.line || p.collab);   // 식물 제외 (web51 private.shop_reviewable 과 같게)

/* 이름 가리기: 홍길동 → 홍*동 · 남궁민수 → 남**수 · 이솔 → 이* · Kim Minsu → K*** */
const maskName = (v: unknown) => {
  const s = String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim();
  const c = [...s.replace(/\s+/g, '')];
  if (!c.length) return '***';
  if (/^[\u0000-\u024f]/.test(c[0])) return `${c[0].toUpperCase()}***`;
  if (c.length <= 2) return `${c[0]}*`;
  return `${c[0]}${'*'.repeat(Math.min(c.length - 2, 3))}${c[c.length - 1]}`;
};
const cleanBody = (v: unknown) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/* JPEG 에서 촬영 정보(위치 · 기기 등 EXIF · XMP · 메모)를 빼고 그림만 남김 · JPEG 가 아니면 null (색 정보 APP2 · APP14 는 남김) */
const cleanJpeg = (b: Uint8Array): Uint8Array | null => {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xda) { parts.push(b.subarray(i)); const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2 || i + 2 + len > b.length) return null;
    const drop = (m >= 0xe1 && m <= 0xef && m !== 0xe2 && m !== 0xee) || m === 0xfe;
    if (!drop) parts.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return null;
};

const upload = async (path: string, data: Uint8Array) => {
  const r = await api(`/storage/v1/object/${BUCKET}/${path}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=31536000' }, body: data });
  if (!r.ok) throw new Error(`upload ${r.status} ${await r.text()}`);
};
const removePhotos = async (paths: string[]) => {
  if (!paths.length) return;
  const r = await api(`/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }) });
  if (!r.ok) console.error('photo delete', r.status, await r.text());
};

const view = (r: Row) => ({ id: r.id, productId: r.product_id, orderId: r.order_id, rating: r.rating, body: r.body, photos: r.photos ?? [], at: r.created_at, edited: !!r.edited_at, hidden: r.hidden_reason ?? null, points: r.points ?? 0 });   // points = 이 리뷰로 받은 적립금 (web52 트리거가 정함)

/* 적립금을 받은 리뷰는 수정만 되고 지울 수 없음 (사장님 지시 2027-01-02) — 관리자가 테스트 주문으로 써 본 리뷰는 정리할 수 있게 제외 · 숨기거나 조건에 맞지 않게 고쳐 회수된(0P) 리뷰는 지울 수 있음 */
const testOrders = async (list: Row[]) => {
  const ids = [...new Set(list.filter((r) => r.points > 0 && r.order_id).map((r) => String(r.order_id)))];
  return new Set(ids.length ? (await rows(`shop_orders?id=in.(${ids.map((x) => enc(`"${x}"`)).join(',')})&test=eq.true&select=id`)).map((o) => o.id) : []);
};
const views = async (list: Row[]) => { const t = await testOrders(list); return list.map((r) => ({ ...view(r), locked: r.points > 0 && !t.has(r.order_id) })); };

/* 누구인지: 토큰이 맞으면 회원 · 아니면 비회원 주문 */
type Who = { uid: string | null; order: Row | null };
const whoIs = async (req: Request, b: Row): Promise<Who> => {
  const uid = await userIdOf(req);
  if (uid) return { uid, order: null };
  return { uid: null, order: b.orderId ? await guestOrder(b.orderId, b.contact) : null };
};
const mineFilter = (w: Who) => (w.uid ? `user_id=eq.${enc(w.uid)}` : `user_id=is.null&order_id=eq.${enc(w.order!.id)}`);

const handleMine = async (req: Request, b: Row) => {
  const w = await whoIs(req, b);
  if (!w.uid && !w.order) return json(req, b.orderId ? 404 : 401, { error: b.orderId ? 'not_found' : 'login' });
  const pid = String(b.productId ?? '');
  if (pid && !ID_RE.test(pid)) return json(req, 400, { error: 'invalid' });
  const reviews = await views(await rows(`shop_reviews?${mineFilter(w)}${pid ? `&product_id=eq.${enc(pid)}` : ''}&select=*&order=created_at.desc&limit=200`));
  const order = pid && w.uid ? await memberOrder(w.uid, pid) : null;
  return json(req, 200, { ok: true, reviews, order: order ? { id: order.id, at: order.created_at } : null });
};

const handleSave = async (req: Request) => {
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > MAX_PHOTOS * MAX_BYTES + 100_000) return json(req, 413, { error: 'photo' });
  const fd = await req.formData();
  const s = (k: string) => { const v = fd.get(k); return typeof v === 'string' ? v : ''; };
  const pid = s('productId');
  const rating = Number(s('rating'));
  const body = cleanBody(s('body'));
  if (!ID_RE.test(pid)) return json(req, 400, { error: 'invalid' });
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json(req, 400, { error: 'rating' });
  if ([...body].length < MIN_TEXT || body.length > MAX_TEXT) return json(req, 400, { error: 'text' });

  const w = await whoIs(req, { orderId: s('orderId'), contact: s('contact') });
  if (!w.uid && !w.order) return json(req, s('orderId') ? 404 : 401, { error: s('orderId') ? 'not_found' : 'login' });
  const product = (await rows(`shop_products?id=eq.${enc(pid)}&select=id,category,line,collab`))[0];
  if (!reviewable(product)) return json(req, 400, { error: 'not_reviewable' });
  const order = w.uid ? await memberOrder(w.uid, pid) : hasItem(w.order!, pid) ? w.order : null;
  if (!order) return json(req, 403, { error: 'not_received' });

  const old = (await rows(`shop_reviews?${mineFilter(w)}&product_id=eq.${enc(pid)}&select=*&limit=1`))[0] ?? null;
  let keep: string[] = [];
  try { const k = JSON.parse(s('keep') || '[]'); keep = Array.isArray(k) ? k.filter((x) => typeof x === 'string' && (old?.photos ?? []).includes(x)) : []; } catch { /* 없음 */ }
  keep = [...new Set(keep)];
  const files = fd.getAll('photo').filter((f): f is File => f instanceof File && f.size > 0);
  if (keep.length + files.length > MAX_PHOTOS) return json(req, 400, { error: 'photo' });
  const jpgs: Uint8Array[] = [];
  for (const f of files) {
    if (f.size > MAX_BYTES) return json(req, 400, { error: 'photo' });
    const j = cleanJpeg(new Uint8Array(await f.arrayBuffer()));
    if (!j) return json(req, 400, { error: 'photo' });
    jpgs.push(j);
  }

  const id = old?.id ?? crypto.randomUUID();
  const added = jpgs.map(() => `${id}/${crypto.randomUUID()}.jpg`);
  const done: string[] = [];
  try { for (let i = 0; i < jpgs.length; i++) { await upload(added[i], jpgs[i]); done.push(added[i]); } } catch (e) {
    console.error(e);
    await removePhotos(done);
    return json(req, 502, { error: 'photo_save' });
  }
  const photos = [...keep, ...added];
  const head = { 'Content-Type': 'application/json', Prefer: 'return=representation' };
  const r = old
    ? await api(`/rest/v1/shop_reviews?id=eq.${old.id}`, { method: 'PATCH', headers: head, body: JSON.stringify({ rating, body, photos, edited_at: new Date().toISOString() }) })   // 숨긴 리뷰는 고쳐도 숨긴 채 (관리자가 다시 보이게)
    : await api('/rest/v1/shop_reviews', { method: 'POST', headers: head, body: JSON.stringify({ id, product_id: pid, order_id: order.id, user_id: w.uid, rating, body, photos, name: maskName(order.buyer?.name) }) });
  const out = r.ok ? (await r.json())[0] : null;
  if (!out) {
    const msg = r.ok ? 'gone' : await r.text();
    console.error('save', r.status, msg);
    await removePhotos(done);
    return json(req, r.status === 409 ? 409 : 500, { error: r.status === 409 ? 'exists' : 'server' });
  }
  if (old) await removePhotos((old.photos ?? []).filter((x: string) => !keep.includes(x)));
  return json(req, 200, { ok: true, review: (await views([out]))[0] });
};

const handleRemove = async (req: Request, b: Row) => {
  const id = String(b.id ?? '');
  if (!UUID_RE.test(id)) return json(req, 400, { error: 'invalid' });
  const w = await whoIs(req, b);
  if (!w.uid && !w.order) return json(req, b.orderId ? 404 : 401, { error: b.orderId ? 'not_found' : 'login' });
  const own = (await views(await rows(`shop_reviews?id=eq.${id}&${mineFilter(w)}&select=*&limit=1`)))[0];
  if (!own) return json(req, 404, { error: 'not_found' });
  if (own.locked) return json(req, 409, { error: 'paid' });
  const r = await api(`/rest/v1/shop_reviews?id=eq.${id}&${mineFilter(w)}&points=eq.${own.points}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });   // 그 사이 적립금이 바뀌었으면 지우지 않음
  const gone = r.ok ? await r.json() : [];
  if (!gone.length) return json(req, 409, { error: 'changed' });
  await removePhotos(gone[0].photos ?? []);
  return json(req, 200, { ok: true });
};

/* 없어진 리뷰의 사진 지우기 (DB 트리거 shop_review_gone) — 리뷰가 남아 있으면 아무것도 하지 않음 */
const handleSweep = async (req: Request, b: Row) => {
  const id = String(b.id ?? '');
  if (!UUID_RE.test(id)) return json(req, 400, { error: 'invalid' });
  if ((await rows(`shop_reviews?id=eq.${id}&select=id`)).length) return json(req, 200, { ok: true, removed: 0 });
  const l = await api(`/storage/v1/object/list/${BUCKET}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: `${id}/`, limit: 50 }) });
  const names = l.ok ? (await l.json()).map((x: Row) => `${id}/${x.name}`) : [];
  await removePhotos(names);
  return json(req, 200, { ok: true, removed: names.length });
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method' });
  try {
    if ((req.headers.get('content-type') ?? '').startsWith('multipart/form-data')) return await handleSave(req);
    const b = await req.json().catch(() => null) as Row | null;
    if (!b || typeof b !== 'object') return json(req, 400, { error: 'invalid' });
    if (b.action === 'mine') return await handleMine(req, b);
    if (b.action === 'remove') return await handleRemove(req, b);
    if (b.action === 'sweep') return await handleSweep(req, b);
    return json(req, 400, { error: 'invalid' });
  } catch (e) {
    console.error(e);
    return json(req, 500, { error: 'server' });
  }
});
