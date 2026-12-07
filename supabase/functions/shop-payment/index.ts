// PLANT MATTER — 주문 · 결제 승인 (Supabase Edge Function 'shop-payment') · 결제대행: KG이니시스 INIpay PRO (PC · 모바일 같은 결제창)
// 사이트의 결제 화면(/checkout/) · 결과 화면(/checkout/success/) · 마이페이지 · 관리자가 부릅니다. 표: supabase/web10_orders.sql
// 이니시스 연동 문서: https://manual.inicis.com/pay/pro.html · 취소: https://manual.inicis.com/pay/cancel.html · 입금통보: https://manual.inicis.com/pay/etc-noti.html
//
//   action=create  : 주문 버튼 — 서버가 DB 의 가격·재고로 금액을 다시 계산하고 주문번호 발급 → 'pending' 저장
//                    → 이니시스 결제창에 넘길 값(P_*)과 위변조 방지 해시(P_CHKFAKE)를 서버가 만들어 돌려줌 (HashKey 는 서버에만)
//   ?hook=next     : 결제창 인증이 끝나면 이니시스가 손님 브라우저로 여기에 POST (P_NEXT_URL)
//                    → 금액 · 주문 확인 → 재고 잡기(shop_order_reserve) → 이니시스 승인 요청(payAppl.ini)
//                    → 성공: paid (가상계좌는 입금 전까지 waiting) → 사이트 /checkout/success/ 로 보냄
//                    → 실패: 재고 되돌림(shop_order_release) → /checkout/fail/ 로 보냄 · 승인 뒤 저장 실패면 망취소
//   ?hook=noti     : 가상계좌 입금통보 (P_NOTI_URL · 이니시스 서버 IP 에서만 받음) → paid · 운영자에게 메일 · "OK" 응답
//   action=status  : 결과 화면이 주문 요약을 다시 읽음 (주문할 때 받은 viewKey 가 맞을 때만)
//   action=cancel  : 회원이 마이페이지에서 주문 취소 (네이버 주문처럼 · supabase/web22_order_cancel.sql)
//                    관리자 결제 확인 전 → 바로 취소 (이니시스 결제 취소 = 환불 → 재고 되돌림 → canceled)
//                    관리자 결제 확인 후 · 입금 끝난 가상계좌(환불 계좌 필요) → '취소 요청'만 저장 → 관리자가 수락해야 취소
//                    배송 중 · 배송 완료 → 취소할 수 없음
//   action=cancel_accept : 관리자가 취소 요청 수락 → 위와 같이 취소 (거부 · 결제 확인은 관리자 화면이 표에 바로 저장)
//
// ▸ 비밀값은 코드에 넣지 않습니다. Supabase 대시보드 > Edge Functions > Secrets
//     INICIS_MID      : 상점아이디 (없으면 이니시스 공용 테스트 상점 INIpayTest)
//     INICIS_HASHKEY  : 가맹점관리자 ▶ 상점정보 ▶ 계약정보 ▶ KEY 정보 ▶ '모바일 금액위변조 Hash Key'
//                       (INIpayTest 는 이니시스 결제데모 페이지에 공개된 테스트 키를 씀)
//     INICIS_API_KEY  : 가맹점관리자 ▶ 상점정보 ▶ 계약정보 ▶ KEY 정보 ▶ 'INIAPI Key' — 결제 취소(환불)에 필요
//     ORDER_TO        : (선택) 주문 알림을 받을 이메일. 없으면 WHOLESALE_TO
//     RESEND_API_KEY  : 메일 발송 (문의 메일과 같은 키)
// ▸ 테스트 상점(INIpayTest)으로 받은 주문은 test = true 로 저장하고 재고는 확인만 (줄이지 않음). 메일 제목에 [테스트]
// ▸ 배송비는 사이트 assets/js/shop.js 의 config 와 아래 SHIPPING 을 같게 맞춰 주세요
// ▸ 배포: verify_jwt = false (비회원 주문 · 이니시스가 부르는 주소). 로그인한 회원이면 사이트가 보내는 토큰으로 회원 주문으로 저장

const ORIGINS = ['https://plantmatter.kr', 'https://www.plantmatter.kr', 'https://m.plantmatter.kr'];
const FROM = 'PLANT MATTER <noreply@plantmatter.kr>';
const SHIPPING = { fee: 0, freeOver: null as number | null };   // shop.js 의 shippingFee · freeShippingOver 와 같게
const MAX_LINES = 20;
const MAX_QTY = 99;
const CREATE_PER_HOUR = 30;   // 같은 곳(IP)에서 1시간에 만들 수 있는 주문 수
const PENDING_KEEP_HOURS = 48;   // 결제창까지 가지 않은 주문은 이 시간이 지나면 지움
const VBANK_DAYS = 3;   // 가상계좌 입금 기한 (일)
const FN_URL = 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/shop-payment';   // 이니시스가 부르는 이 함수의 주소
const SITES: Record<string, string> = { pc: 'https://plantmatter.kr', m: 'https://m.plantmatter.kr' };   // 결제가 끝나면 돌아갈 사이트
const IDC = new Set(['fc', 'ks', 'stg']);   // 이니시스 IDC 센터 코드 (승인 주소 https://{P_IDCNAME}paypro.inicis.com)
const NOTI_IPS = new Set(['203.238.37.15', '183.109.71.153']);   // 이니시스 노티 서버 (manual.inicis.com/pay/etc-noti.html)

const URL_BASE = Deno.env.get('SUPABASE_URL') ?? '';
const SERVER_KEY = (() => {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    const k = keys.default ?? Object.values(keys)[0];
    if (typeof k === 'string' && k) return k;
  } catch { /* 없음 */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
})();
const MID = (Deno.env.get('INICIS_MID') ?? '').trim() || 'INIpayTest';
const TEST = MID === 'INIpayTest';
const HASHKEY = (Deno.env.get('INICIS_HASHKEY') ?? '').trim() || (TEST ? '3CB8183A4BE283555ACC8363C0360223' : '');   // 테스트 키는 이니시스 결제데모(manual.inicis.com/pay/demo/proDemo.php)의 해시로 확인
const APIKEY = (Deno.env.get('INICIS_API_KEY') ?? '').trim();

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
  fetch(`${URL_BASE}${path}`, {
    ...init,
    headers: { apikey: SERVER_KEY, Authorization: `Bearer ${SERVER_KEY}`, ...(init.headers ?? {}) },
  });
const rpc = (fn: string, args: Record<string, unknown>) =>
  api(`/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
const patchOrder = (id: string, data: Record<string, unknown>) =>
  api(`/rest/v1/shop_orders?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ ...data, updated_at: new Date().toISOString() }),
  });
const getOrder = async (id: string) => {
  const r = await api(`/rest/v1/shop_orders?id=eq.${encodeURIComponent(id)}&select=*`);
  const rows = r.ok ? await r.json() : [];
  return rows[0] ?? null;
};
/* 이니시스 해시 · 시각 */
const digest = async (alg: string, s: string) => new Uint8Array(await crypto.subtle.digest(alg, new TextEncoder().encode(s)));
const sha512b64 = async (s: string) => btoa(String.fromCharCode(...await digest('SHA-512', s)));
const sha512hex = async (s: string) => Array.from(await digest('SHA-512', s), (b) => b.toString(16).padStart(2, '0')).join('');
const kstParts = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString();   // 'YYYY-MM-DDThh:mm:ss.sssZ' 를 한국 시각으로 읽음
const kstStamp = (d = new Date()) => kstParts(d).slice(0, 19).replace(/\D/g, '');   // YYYYMMDDhhmmss
/* 바이트 수 제한 (이니시스 필드 길이는 byte 기준 · 한글 3byte) */
const cutBytes = (v: string, max: number) => { let out = ''; for (const ch of v) { if (new TextEncoder().encode(out + ch).length > max) break; out += ch; } return out; };

const sha = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, '0')).join('');
const ipHashOf = async (req: Request) => {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || '';
  return ip ? (await sha(`${ip}|${SERVER_KEY.slice(-12)}`)).slice(0, 32) : null;
};
/* 로그인한 회원이면 회원 번호 (토큰이 없거나 맞지 않으면 비회원) */
const userIdOf = async (req: Request) => {
  const tok = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!tok || tok.split('.').length !== 3) return null;
  try {
    const r = await fetch(`${URL_BASE}/auth/v1/user`, { headers: { apikey: SERVER_KEY, Authorization: `Bearer ${tok}` } });
    if (!r.ok) return null;
    const u = await r.json();
    return typeof u?.id === 'string' ? u.id : null;
  } catch { return null; }
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ID_RE = /^[a-z0-9][a-z0-9-]{1,79}$/;
const ORDER_RE = /^[A-Za-z0-9_-]{6,64}$/;
const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '');
const text = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const won = (n: number) => `₩ ${Number(n).toLocaleString('ko-KR')}`;
const kst = (d: Date) => d.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const STATUS_KO: Record<string, string> = { paid: '결제 완료', waiting: '입금 대기 (가상계좌)', shipped: '배송 중', delivered: '배송 완료', failed: '실패', canceled: '취소' };
const CANCEL_REASONS: Record<string, string> = { change: '단순 변심', mistake: '주문 실수 (상품 · 수량을 잘못 고름)', reorder: '다른 상품으로 다시 주문', delay: '배송 지연', other: '기타' };

/* ---------- 주문 만들기 ---------- */
const handleCreate = async (req: Request, b: Record<string, unknown>) => {
  // 상품 · 수량 (같은 상품은 합침)
  const want = new Map<string, number>();
  const rawItems = Array.isArray(b.items) ? b.items : [];
  if (!rawItems.length || rawItems.length > MAX_LINES) return json(req, 400, { error: 'invalid', fields: ['items'] });
  for (const it of rawItems) {
    const id = String((it as Record<string, unknown>)?.id ?? '');
    const qty = Number((it as Record<string, unknown>)?.qty);
    if (!ID_RE.test(id) || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return json(req, 400, { error: 'invalid', fields: ['items'] });
    want.set(id, (want.get(id) ?? 0) + qty);
  }
  // 주문자 · 받는 분
  const buyerIn = (b.buyer ?? {}) as Record<string, unknown>;
  const shipIn = (b.ship ?? {}) as Record<string, unknown>;
  const buyer = { name: text(buyerIn.name, 40), email: text(buyerIn.email, 120), phone: digits(buyerIn.phone).slice(0, 11) };
  const ship = {
    name: text(shipIn.name, 40), phone: digits(shipIn.phone).slice(0, 11), zip: digits(shipIn.zip).slice(0, 5),
    addr: text(shipIn.addr, 200), addr2: text(shipIn.addr2, 100), memo: text(shipIn.memo, 200),
  };
  const bad: string[] = [];
  if (!buyer.name) bad.push('buyerName');
  if (!EMAIL_RE.test(buyer.email)) bad.push('buyerEmail');
  if (!/^01\d{8,9}$/.test(buyer.phone)) bad.push('buyerPhone');
  if (!ship.name) bad.push('recvName');
  if (!/^0\d{8,10}$/.test(ship.phone)) bad.push('recvPhone');
  if (!/^\d{5}$/.test(ship.zip)) bad.push('zip');
  if (!ship.addr) bad.push('addr');
  if (bad.length) return json(req, 400, { error: 'invalid', fields: bad });

  const methodIn = String(b.method ?? 'CARD');
  const payType = ['CARD', 'BANK', 'VBANK'].includes(methodIn) ? methodIn : 'CARD';
  const site = b.site === 'm' ? 'm' : 'pc';
  if (!HASHKEY) return json(req, 503, { error: 'setup' });

  const ipHash = await ipHashOf(req);
  if (ipHash) {
    const since = new Date(Date.now() - 3600e3).toISOString();
    const r = await api(`/rest/v1/shop_orders?select=id&ip_hash=eq.${ipHash}&created_at=gte.${since}&limit=${CREATE_PER_HOUR}`);
    if (r.ok && (await r.json()).length >= CREATE_PER_HOUR) return json(req, 429, { error: 'rate' });
  }

  // DB 의 지금 가격 · 재고로 다시 계산
  const ids = [...want.keys()];
  const pr = await api(`/rest/v1/shop_products?select=id,name,price,status,stock&id=in.(${ids.map(encodeURIComponent).join(',')})`);
  if (!pr.ok) return json(req, 500, { error: 'server' });
  const prods = new Map<string, Record<string, unknown>>((await pr.json()).map((p: Record<string, unknown>) => [p.id as string, p]));
  const items: { id: string; name: string; price: number; qty: number }[] = [];
  for (const [id, qty] of want) {
    const p = prods.get(id);
    const price = Number(p?.price);
    if (!p || p.status !== 'available' || !Number.isInteger(price) || price <= 0 || (p.stock != null && Number(p.stock) < qty)) {
      return json(req, 409, { error: 'soldout', id, stock: p && p.stock != null ? Number(p.stock) : null });
    }
    const nm = (p.name ?? {}) as Record<string, string>;
    items.push({ id, name: String(nm.ko || nm.en || id).slice(0, 80), price, qty });
  }
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const shipping = SHIPPING.fee > 0 && !(SHIPPING.freeOver != null && subtotal >= SHIPPING.freeOver) ? SHIPPING.fee : 0;
  const amount = subtotal + shipping;
  const orderName = (items.length > 1 ? `${items[0].name} 외 ${items.length - 1}건` : items[0].name).slice(0, 100);

  // 주문번호: PM + 날짜(한국) + 무작위 10자
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32]).join('');
  const id = `PM${day}${rand}`;

  const viewKey = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('');   // 결과 화면에서 이 주문을 다시 읽는 열쇠
  const ins = await api('/rest/v1/shop_orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({
      id, user_id: await userIdOf(req), status: 'pending', test: TEST, order_name: orderName,
      amount, subtotal, shipping, items, buyer, ship, lang: text(b.lang, 5) || null, ip_hash: ipHash, view_key: viewKey,
    }),
  });
  if (!ins.ok) { console.error('insert', ins.status, await ins.text()); return json(req, 500, { error: 'server' }); }

  // 오래된 미결제 주문 정리 (기다리지 않음)
  api(`/rest/v1/shop_orders?status=eq.pending&created_at=lt.${new Date(Date.now() - PENDING_KEEP_HOURS * 3600e3).toISOString()}`, { method: 'DELETE' }).catch(() => {});

  // 입금 기한이 지난 가상계좌 주문 정리 → 재고 되돌림 (기다리지 않음)
  releaseExpired().catch((e) => console.error('expired', e));

  // 이니시스 결제창 값 (INIpay PRO · manual.inicis.com/pay/pro.html) — P_DEVICE_TYPE · P_CLOSE_URL · P_LANG 은 사이트가 붙임
  const ts = String(Date.now());
  const due = new Date(Date.now() + VBANK_DAYS * 86400e3);
  const pay: Record<string, string> = {
    P_MID: MID, P_OID: id, P_AMT: String(amount), P_PAY_TYPE: payType, P_IDCCODE: 'Y',
    P_GOODS: cutBytes(orderName, 80), P_UNAME: cutBytes(buyer.name, 30),
    P_NEXT_URL: `${FN_URL}?hook=next`, P_NOTI_URL: `${FN_URL}?hook=noti`, P_CHARSET: 'UTF-8',
    P_TIMESTAMP: ts, P_CHKFAKE: await sha512b64(`${amount}${id}${ts}${HASHKEY}`),
    P_NOTI: site,   // 결과가 돌아올 사이트 (pc · m)
    P_RESERVED: JSON.stringify({ email: buyer.email, phonenum: buyer.phone,
      ...(payType === 'VBANK' ? { vbank_dt: kstStamp(due).slice(0, 8), vbank_tm: '2359' } : {}) }),
  };
  return json(req, 200, { ok: true, orderId: id, orderName, amount, subtotal, shipping, test: TEST, viewKey, pay });
};

/* 입금 기한이 지난 가상계좌 주문 → 취소 · 재고 되돌림 (주문을 만들 때마다 한 번씩 확인) */
const releaseExpired = async () => {
  const r = await api(`/rest/v1/shop_orders?select=id&status=eq.waiting&pay_info->virtualAccount->>dueDate=lt.${new Date(Date.now() - 3600e3).toISOString()}&limit=20`);
  if (!r.ok) return;
  for (const o of await r.json()) {
    await rpc('shop_order_release', { p_id: o.id, p_status: 'canceled', p_reason: 'vbank expired' });
    await patchOrder(o.id, { canceled_at: new Date().toISOString() });
  }
};

/* 결과 화면에 보여 줄 주문 요약 (개인정보는 받는 분 정도만) */
const summary = (o: Record<string, any>) => ({
  ok: true, orderId: o.id, status: o.status, test: o.test, orderName: o.order_name, amount: o.amount,
  method: o.method, receiptUrl: o.receipt_url, virtualAccount: o.pay_info?.virtualAccount ?? null,
  ship: o.ship ? { name: o.ship.name, phone: o.ship.phone, zip: o.ship.zip, addr: o.ship.addr, addr2: o.ship.addr2 } : null,
});

/* 운영자에게 주문 알림 메일 */
const notify = async (o: Record<string, any>, headline: string, tag?: string) => {
  const resend = Deno.env.get('RESEND_API_KEY') ?? '';
  const to = (Deno.env.get('ORDER_TO') || Deno.env.get('WHOLESALE_TO') || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!resend || !to.length) return 'mail not set up';
  const va = o.pay_info?.virtualAccount;
  const rows: [string, string][] = [
    ['주문번호', o.id],
    ['상태', STATUS_KO[o.status] ?? o.status],
    ['결제 수단', o.method ?? ''],
    ['결제 금액', won(o.amount) + (o.shipping ? ` (배송비 ${won(o.shipping)} 포함)` : '')],
    ['상품', (o.items ?? []).map((i: any) => `${i.name} × ${i.qty}  ${won(i.price * i.qty)}`).join('\n')],
    ['주문자', `${o.buyer?.name ?? ''} · ${o.buyer?.phone ?? ''}\n${o.buyer?.email ?? ''}`],
    ['받는 분', `${o.ship?.name ?? ''} · ${o.ship?.phone ?? ''}`],
    ['주소', `(${o.ship?.zip ?? ''}) ${o.ship?.addr ?? ''} ${o.ship?.addr2 ?? ''}`.trim()],
    ...(o.ship?.memo ? [['배송 메모', o.ship.memo] as [string, string]] : []),
    ...(va ? [['입금 계좌', `${va.bank} ${va.accountNumber} (기한 ${va.dueDate ? kst(new Date(va.dueDate)) : '-'})`] as [string, string]] : []),
    ...(o.cancel_reason ? [['취소 사유', o.cancel_reason] as [string, string]] : []),
    ['회원', o.user_id ? '회원 주문' : '비회원 주문'],
    ['주문 시각', kst(new Date(o.created_at))],
  ];
  const html = `<div style="font-family:-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;color:#171717;font-size:14px;line-height:1.7">
<p style="margin:0 0 16px;font-size:16px">${esc(headline)}</p>
<table style="border-collapse:collapse;width:100%;max-width:640px">${rows.map(([k, v]) =>
    `<tr><th style="text-align:left;vertical-align:top;width:120px;padding:10px 12px 10px 0;border-top:1px solid #e8e8e8;color:#777;font-weight:400">${esc(k)}</th><td style="padding:10px 0;border-top:1px solid #e8e8e8;white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}</table>
<p style="margin:16px 0 0;color:#777;font-size:12px">관리자 페이지(plantmatter.kr/admin/) › 주문 에서도 볼 수 있습니다.${o.test ? ' 테스트 키로 받은 주문이라 실제 결제·재고 변화는 없습니다.' : ''}</p></div>`;
  const subject = `${o.test ? '[테스트] ' : ''}[${tag ?? (o.status === 'waiting' ? '입금 대기' : '주문')}] ${o.order_name} · ${won(o.amount)}`;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to, reply_to: o.buyer?.email || undefined, subject: subject.slice(0, 150), html,
        text: rows.map(([k, v]) => `${k}: ${v}`).join('\n') }),
    });
    return r.ok ? '' : `resend ${r.status}: ${(await r.text()).slice(0, 300)}`;
  } catch (e) { return `resend: ${String(e).slice(0, 300)}`; }
};

/* ---------- 이니시스 인증 결과 (P_NEXT_URL) → 승인 ---------- */
const redirect = (url: string) => new Response(null, { status: 303, headers: { Location: url } });
const parseReply = (t: string): Record<string, string> => { try { return JSON.parse(t); } catch { return Object.fromEntries(new URLSearchParams(t)); } };
/* 망취소: 승인은 됐는데 저장하지 못했을 때 (승인 후 1분 안 · manual.inicis.com/pay/pro.html) */
const netCancel = async (idc: string, authTid: string, o: Record<string, any>) => {
  try {
    const ts = String(Date.now());
    const r = await fetch(`https://${idc}paypro.inicis.com/payment/v1/rest/payNetCancel.ini`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ P_MID: MID, P_AUTH_TID: authTid, P_AMT: String(o.amount), P_OID: o.id, P_CANCEL_MSG: 'DB error',
        P_TIMESTAMP: ts, P_CHKFAKE: await sha512b64(`${o.amount}${o.id}${ts}${HASHKEY}`), P_CHARSET: 'UTF-8' }),
    });
    console.error('net cancel', o.id, (await r.text()).slice(0, 300));
  } catch (e) { console.error('net cancel failed', o.id, e); }
};
/* 승인 결과 → 주문에 저장할 값 */
const fromInicis = (a: Record<string, string>) => {
  const type = String(a.P_TYPE || '').toUpperCase();
  const fn = String(a.P_FN_NM || '').trim();
  const vact = type === 'VBANK' && a.P_VACT_NUM
    ? { bank: fn, accountNumber: a.P_VACT_NUM, holder: a.P_VACT_NAME || null,
        dueDate: /^\d{8}$/.test(a.P_VACT_DATE || '')
          ? new Date(`${a.P_VACT_DATE.slice(0, 4)}-${a.P_VACT_DATE.slice(4, 6)}-${a.P_VACT_DATE.slice(6, 8)}T${(a.P_VACT_TIME || '235959').replace(/^(\d\d)(\d\d)(\d\d).*$/, '$1:$2:$3')}+09:00`).toISOString()
          : null }
    : null;
  const label = { CARD: '카드', BANK: '계좌이체', VBANK: '가상계좌' }[type] ?? type;
  const dt = /^\d{8}$/.test(a.P_APPL_DT || '') ? new Date(`${a.P_APPL_DT.slice(0, 4)}-${a.P_APPL_DT.slice(4, 6)}-${a.P_APPL_DT.slice(6, 8)}T${(a.P_APPL_TM || '000000').replace(/^(\d\d)(\d\d)(\d\d).*$/, '$1:$2:$3')}+09:00`).toISOString() : new Date().toISOString();
  return {
    status: type === 'VBANK' ? 'waiting' : 'paid',
    payment_key: a.P_APPL_TID || a.P_TID || a.P_AUTH_TID,   // 승인 TID (취소할 때 씀)
    method: [label, type === 'VBANK' ? '' : fn].filter(Boolean).join(' · ') || null,
    approved_at: type === 'VBANK' ? null : dt,
    receipt_url: null,
    pay_info: { type, ...(vact ? { virtualAccount: vact } : {}), ...(type === 'CARD' && fn ? { card: fn } : {}) },
  };
};

const handleNext = async (req: Request) => {
  const p = new URLSearchParams(await req.text());
  const base = SITES[p.get('P_NOTI') ?? ''] ?? SITES.pc;
  const oid = String(p.get('P_OID') ?? '');
  const enc = encodeURIComponent;
  const fail = (code: string, msg = '') => redirect(`${base}/checkout/fail/?code=${enc(code)}&message=${enc(msg)}&orderId=${enc(oid)}`);
  if (!ORDER_RE.test(oid)) return fail('invalid');
  const o = await getOrder(oid);
  if (!o) return fail('not_found');
  if (['paid', 'waiting', 'shipped', 'delivered'].includes(o.status)) return redirect(`${base}/checkout/success/?orderId=${enc(oid)}`);   // 새로고침 등: 다시 승인하지 않음
  if (o.status !== 'pending') return fail('state');
  const status = String(p.get('P_STATUS') ?? '');
  if (status !== '00') {   // 결제창에서 그만둠 · 인증 실패
    await rpc('shop_order_release', { p_id: oid, p_status: 'failed', p_reason: `inicis auth ${status} ${p.get('P_RMESG') ?? ''}`.trim().slice(0, 200) });
    return fail(status || 'auth', String(p.get('P_RMESG') ?? ''));
  }
  const idc = String(p.get('P_IDCNAME') ?? '');
  const authTid = String(p.get('P_AUTH_TID') ?? '');
  if (p.get('P_MID') !== MID || !IDC.has(idc) || !authTid || Number(p.get('P_AMT')) !== o.amount) {
    await rpc('shop_order_release', { p_id: oid, p_status: 'failed', p_reason: `inicis mismatch ${p.get('P_MID')} ${idc} ${p.get('P_AMT')}` });
    return fail('amount');
  }

  // 재고 잡기 (모자라면 승인하지 않음 → 결제되지 않음)
  const rr = await rpc('shop_order_reserve', { p_id: oid });
  if (!rr.ok) {
    const msg = await rr.text();
    const sold = /soldout:([a-z0-9-]+)/.exec(msg);
    await rpc('shop_order_release', { p_id: oid, p_status: 'failed', p_reason: sold ? `soldout ${sold[1]}` : msg.slice(0, 200) });
    return fail(sold ? 'soldout' : 'server');
  }

  // 이니시스 승인 요청 (https://{P_IDCNAME}paypro.inicis.com/payment/v1/rest/payAppl.ini)
  let a: Record<string, string> = {};
  try {
    const ar = await fetch(`https://${idc}paypro.inicis.com/payment/v1/rest/payAppl.ini`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ P_MID: MID, P_AUTH_TID: authTid, P_AMT: String(o.amount), P_CHARSET: 'UTF-8' }),
    });
    a = parseReply(await ar.text());
  } catch (e) {
    a = { P_STATUS: 'NETWORK', P_RMESG: String(e).slice(0, 200) };
  }
  if (a.P_STATUS !== '00') {
    await rpc('shop_order_release', { p_id: oid, p_status: 'failed', p_reason: `inicis ${a.P_STATUS ?? ''} ${a.P_RMESG ?? ''}`.trim().slice(0, 200) });
    return fail(String(a.P_STATUS || 'appl'), String(a.P_RMESG || ''));
  }
  if ((a.P_OID && a.P_OID !== oid) || (a.P_AMT && Number(a.P_AMT) !== o.amount)) {   // 다른 주문 · 다른 금액으로 승인됨
    await netCancel(idc, authTid, o);
    await rpc('shop_order_release', { p_id: oid, p_status: 'failed', p_reason: `inicis appl mismatch ${a.P_OID} ${a.P_AMT}` });
    return fail('amount');
  }
  const upd = fromInicis(a);
  const pr = await patchOrder(oid, upd);
  if (!pr.ok) {   // 승인은 됐는데 저장 실패 → 망취소
    console.error('save', oid, pr.status, await pr.text());
    await netCancel(idc, authTid, o);
    await rpc('shop_order_release', { p_id: oid, p_status: 'failed', p_reason: 'save failed after approval' });
    return fail('server');
  }
  const saved = { ...o, ...upd };
  const mailErr = await notify(saved, saved.status === 'waiting' ? '가상계좌 주문이 들어왔습니다. 입금되면 다시 알려 드립니다.' : '새 주문이 결제되었습니다.');
  if (mailErr) { console.error(mailErr); await patchOrder(oid, { email_error: mailErr }); }
  return redirect(`${base}/checkout/success/?orderId=${enc(oid)}`);
};

/* ---------- 가상계좌 입금통보 (P_NOTI_URL · 이니시스 노티 서버에서만) ---------- */
const handleNoti = async (req: Request) => {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || '';
  if (!NOTI_IPS.has(ip)) { console.error('noti from unknown ip', ip); return new Response('FAIL', { status: 403 }); }
  const raw = new TextDecoder('euc-kr').decode(new Uint8Array(await req.arrayBuffer()));   // charset=euc-kr (쓰는 값은 모두 영문 · 숫자)
  const p = new URLSearchParams(raw);
  const st = p.get('P_STATUS'), type = (p.get('P_TYPE') ?? '').toUpperCase(), oid = String(p.get('P_OID') ?? '');
  console.log('noti', st, type, oid, p.get('P_AMT'));
  if (st !== '02' || type !== 'VBANK' || !ORDER_RE.test(oid)) return new Response('OK');   // 입금통보만 처리 (채번 알림 '00' 은 승인 단계에서 이미 저장)
  if (p.get('P_MID') && p.get('P_MID') !== MID) return new Response('OK');
  const o = await getOrder(oid);
  if (!o) return new Response('OK');
  if (o.status === 'waiting' && Number(p.get('P_AMT')) === o.amount) {
    const r = await patchOrder(oid, { status: 'paid', approved_at: new Date().toISOString() });
    if (!r.ok) return new Response('FAIL', { status: 500 });   // 이니시스가 다시 보냄
    await notify({ ...o, status: 'paid' }, '가상계좌 입금이 확인되었습니다. 발송을 준비해 주세요.');
  } else if (o.status === 'canceled' || o.status === 'failed') {
    await notify(o, `취소된 주문에 가상계좌 입금(${won(Number(p.get('P_AMT')))})이 들어왔습니다. 이니시스 가맹점관리자에서 환불해 주세요.`, '확인 필요');
  }
  return new Response('OK');
};

/* ---------- 결과 화면: 주문 요약 다시 읽기 (viewKey 가 맞을 때만) ---------- */
const handleStatus = async (req: Request, b: Record<string, unknown>) => {
  const orderId = String(b.orderId ?? '');
  const key = String(b.key ?? '');
  if (!ORDER_RE.test(orderId) || !/^[0-9a-f]{32}$/.test(key)) return json(req, 400, { error: 'invalid' });
  const o = await getOrder(orderId);
  if (!o || o.view_key !== key) return json(req, 404, { error: 'not_found' });
  return json(req, 200, summary(o));
};

/* ---------- 주문 취소 ---------- */
const isAdmin = async (uid: string) => {
  const r = await api(`/rest/v1/app_admins?select=user_id&user_id=eq.${encodeURIComponent(uid)}&limit=1`);
  return r.ok && (await r.json()).length > 0;
};
/* 입금이 끝난 가상계좌 주문: 돌려줄 환불 계좌가 필요해 자동으로 환불하지 않음 (관리자가 이니시스 가맹점관리자에서 환불) */
const vaPaid = (o: Record<string, any>) => o.status === 'paid' && !!o.pay_info?.virtualAccount;
/* 바로 취소할 수 있는지: 입금 대기 · (관리자 결제 확인 전 + 카드 · 간편결제) */
const instant = (o: Record<string, any>) => o.status === 'waiting' || (o.status === 'paid' && !o.confirmed_at && !vaPaid(o));

/* 이니시스 전체취소 (INIAPI v1 · https://iniapi.inicis.com/api/v1/refund · manual.inicis.com/pay/cancel.html)
   지불수단: 카드 Card · 계좌이체 Acct · 입금 전 가상계좌 GVacct(채번취소) */
const inicisRefund = async (o: Record<string, any>, reason: string) => {
  if (!o.payment_key) return { error: 'state' };
  if (!APIKEY) return o.test ? { error: null, local: true } : { error: 'setup', message: 'INICIS_API_KEY' };   // 테스트 주문은 키 없이 사이트에서만 취소
  const type = String(o.pay_info?.type ?? 'CARD');
  const paymethod = type === 'BANK' ? 'Acct' : type === 'VBANK' ? 'GVacct' : 'Card';
  const timestamp = kstStamp();
  const clientIp = '127.0.0.1';
  const hashData = await sha512hex(`${APIKEY}Refund${paymethod}${timestamp}${clientIp}${MID}${o.payment_key}`);
  try {
    const r = await fetch('https://iniapi.inicis.com/api/v1/refund', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
      body: new URLSearchParams({ type: 'Refund', paymethod, timestamp, clientIp, mid: MID, tid: o.payment_key, msg: cutBytes(reason || '고객 요청', 80), hashData }),
    });
    const d = parseReply(await r.text());
    if (d.resultCode === '00') return { error: null };
    return { error: 'pg', code: d.resultCode ?? String(r.status), message: d.resultMsg ?? null };
  } catch (e) {
    return { error: 'pg', code: 'NETWORK', message: String(e).slice(0, 200) };
  }
};

/* 결제 취소(환불) → 재고 되돌림 → canceled. manual: 환불은 관리자가 이니시스에서 직접 (입금 끝난 가상계좌) */
const cancelNow = async (o: Record<string, any>, reason: string, manual = false) => {
  if (!manual) {
    const r = await inicisRefund(o, reason);
    if (r.error) return r;
  }
  const rr = await rpc('shop_order_release', { p_id: o.id, p_status: 'canceled', p_reason: `cancel ${reason}`.slice(0, 300) });
  if (!rr.ok) { console.error('release', rr.status, await rr.text()); }
  await patchOrder(o.id, { canceled_at: new Date().toISOString() });
  return { error: null };
};

/* 회원: 마이페이지 '주문 취소' / '취소 요청' */
const handleCancel = async (req: Request, b: Record<string, unknown>) => {
  const orderId = String(b.orderId ?? '');
  if (!ORDER_RE.test(orderId)) return json(req, 400, { error: 'invalid' });
  const uid = await userIdOf(req);
  if (!uid) return json(req, 401, { error: 'login' });
  const o = await getOrder(orderId);
  if (!o || o.user_id !== uid) return json(req, 404, { error: 'not_found' });   // 남의 주문은 없는 것처럼
  if (o.status === 'canceled') return json(req, 200, { ok: true, result: 'canceled' });
  if (['shipped', 'delivered'].includes(o.status)) return json(req, 409, { error: 'shipped' });
  if (!['paid', 'waiting'].includes(o.status)) return json(req, 409, { error: 'state' });
  if (o.cancel_requested_at) return json(req, 200, { ok: true, result: 'requested' });
  const code = String(b.reason ?? '');
  const note = text(b.note, 200);
  const reason = `${CANCEL_REASONS[code] ?? CANCEL_REASONS.other}${note ? ` — ${note}` : ''}`;
  const now = new Date().toISOString();

  // 먼저 표에 '취소 요청'을 걸어 둠 (조건부: 그 사이 관리자가 결제 확인 · 발송했으면 아무것도 바뀌지 않음)
  //  → 관리자 화면은 취소 요청이 걸린 주문을 발송 처리하지 않음 (admin.js)
  const mode = instant(o) ? 'instant' : 'request';
  const cond = `id=eq.${encodeURIComponent(orderId)}&status=eq.${o.status}&cancel_requested_at=is.null${mode === 'instant' && o.status === 'paid' ? '&confirmed_at=is.null' : ''}`;
  const claim = await api(`/rest/v1/shop_orders?${cond}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ cancel_requested_at: now, cancel_reason: reason, cancel_rejected_at: null, updated_at: now }),
  });
  const claimed = claim.ok ? await claim.json() : [];
  if (!claimed.length) return json(req, 409, { error: 'state' });   // 상태가 바뀜 → 화면을 새로 읽게
  const cur = { ...claimed[0] };

  if (mode === 'request') {
    const mailErr = await notify(cur, '고객이 주문 취소를 요청했습니다. 관리자 페이지 › 주문에서 수락하거나 거부해 주세요.'
      + (vaPaid(cur) ? ' (가상계좌 입금 주문 — 환불 계좌를 받아 토스페이먼츠 상점관리자에서 환불해 주세요)' : ''), '취소 요청');
    if (mailErr) console.error(mailErr);
    return json(req, 200, { ok: true, result: 'requested' });
  }
  const r = await cancelNow(cur, reason);
  if (r.error) {
    await patchOrder(orderId, { cancel_requested_at: null, cancel_reason: null });   // 되돌림 (결제는 그대로)
    console.error('cancel', orderId, JSON.stringify(r));
    return json(req, 502, r);
  }
  const mailErr = await notify({ ...cur, status: 'canceled' }, '고객이 주문을 취소했습니다. 결제가 취소(환불)되고 재고가 되돌아갔습니다.', '주문 취소');
  if (mailErr) console.error(mailErr);
  return json(req, 200, { ok: true, result: 'canceled' });
};

/* 관리자: 취소 요청 수락 */
const handleCancelAccept = async (req: Request, b: Record<string, unknown>) => {
  const orderId = String(b.orderId ?? '');
  if (!ORDER_RE.test(orderId)) return json(req, 400, { error: 'invalid' });
  const uid = await userIdOf(req);
  if (!uid || !(await isAdmin(uid))) return json(req, 403, { error: 'forbidden' });
  const o = await getOrder(orderId);
  if (!o) return json(req, 404, { error: 'not_found' });
  if (o.status === 'canceled') return json(req, 200, { ok: true, result: 'canceled' });
  if (!['paid', 'waiting'].includes(o.status)) return json(req, 409, { error: o.status === 'shipped' || o.status === 'delivered' ? 'shipped' : 'state' });
  if (!o.cancel_requested_at) return json(req, 409, { error: 'no_request' });
  const manual = vaPaid(o);
  const r = await cancelNow(o, o.cancel_reason || '고객 요청', manual);
  if (r.error) { console.error('cancel_accept', orderId, JSON.stringify(r)); return json(req, 502, r); }
  return json(req, 200, { ok: true, result: 'canceled', manualRefund: manual });
};


Deno.serve(async (req) => {
  const url = new URL(req.url);
  const hook = url.searchParams.get('hook');
  if (hook === 'next' || hook === 'noti') {   // 이니시스가 부르는 주소 (form POST)
    if (req.method !== 'POST') return new Response('ok');
    try { return hook === 'next' ? await handleNext(req) : await handleNoti(req); } catch (e) {
      console.error(hook, e);
      return hook === 'next' ? redirect(`${SITES.pc}/checkout/fail/?code=server`) : new Response('FAIL', { status: 500 });
    }
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method' });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json(req, 400, { error: 'invalid' }); }
  try {
    if (b.action === 'create') return await handleCreate(req, b);
    if (b.action === 'status') return await handleStatus(req, b);
    if (b.action === 'cancel') return await handleCancel(req, b);
    if (b.action === 'cancel_accept') return await handleCancelAccept(req, b);
    return json(req, 400, { error: 'invalid' });
  } catch (e) {
    console.error(e);
    return json(req, 500, { error: 'server' });
  }
});
