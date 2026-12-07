// PLANT MATTER — 주문 · 결제 승인 (Supabase Edge Function 'shop-payment') · 결제대행: KG이니시스
// 사이트의 결제 화면(/checkout/)과 결과 화면(/checkout/success/)이 부릅니다. 표: supabase/web10_orders.sql
//
//   action=create  : 주문 버튼을 누르면 — 서버가 DB 의 가격·재고로 금액을 다시 계산하고 주문번호를 발급해 'pending' 으로 저장
//                    + 이니시스 결제창을 여는 데 필요한 값(서명 포함)을 돌려줌. 금액 · 주문번호 · 서명은 서버만 만듦
//                    PC: 표준결제(INIStdPay) · 휴대폰 · 태블릿: 모바일 결제(INIpay Mobile) — 사이트가 기기에 따라 고름
//   ?pg=inicis&r=std : PC 결제창이 끝나면 이니시스가 브라우저로 여기에 인증 결과를 보냄(POST)
//   ?pg=inicis&r=mob : 모바일 결제창이 끝나면 같은 식으로 여기로
//                    → 재고 잡기(shop_order_reserve) → 이니시스에 승인 요청 → 금액 · 주문번호 확인
//                    → 성공: paid (가상계좌는 입금 전까지 waiting) · 실패: 재고 되돌림(shop_order_release)
//                    → 사이트의 /checkout/success/ (또는 /fail/) 로 보냄 (주문번호 + 서명 k — 남이 주문 요약을 못 보게)
//   action=summary : 결과 화면이 주문 요약을 읽음 (orderId + k)
//   action=config  : 결제 화면이 열릴 때 — 테스트 상점인지 · 결제 준비가 됐는지 · PC 결제창 스크립트 주소
//   ?pg=inicis&r=noti : 가상계좌 입금 통보 (이니시스 → 서버). 내용은 믿지 않고 이니시스 거래조회 API 로 다시 확인한 뒤 paid
//                    PC 는 이니시스 상점관리자에 이 주소를 등록해야 함 · 모바일은 결제 때 P_NOTI_URL 로 알려 줌
//   action=cancel  : 회원이 마이페이지에서 주문 취소 (네이버 주문처럼 · supabase/web22_order_cancel.sql)
//                    관리자 결제 확인 전 → 바로 취소 (이니시스 결제 취소 = 환불 → 재고 되돌림 → canceled)
//                    관리자 결제 확인 후 · 입금 끝난 가상계좌(환불 계좌 필요) → '취소 요청'만 저장 → 관리자가 수락해야 취소
//                    배송 중 · 배송 완료 → 취소할 수 없음
//   action=cancel_accept : 관리자가 취소 요청 수락 (direct: 요청 없이 관리자가 바로 취소) → 위와 같이 취소
//                    ▸ 이니시스 상점관리자에서 직접 취소하면 사이트에 알려 주는 통보가 없음 → 취소는 관리자 페이지에서
//   action=ship    : 관리자 '발송 처리' — 택배사 · 송장번호 저장 → 배송 중(shipped) → 고객에게 발송 안내 메일 (supabase/web23_order_tracking.sql)
//                    이미 발송한 주문이면 송장만 고침 (notify 면 고객에게 다시 알림)
//
// ▸ 고객 메일 (주문자 이메일로, 주문할 때 고른 언어 ko · en · ja): 주문 완료 · 입금 안내(가상계좌) · 입금 확인 · 발송 · 취소
//   보낸 기록은 shop_orders.mail_log (같은 메일을 두 번 보내지 않음 · 실패하면 '<종류>_error' 에 이유)
//
// ▸ 비밀값은 코드에 넣지 않습니다. Supabase 대시보드 > Edge Functions > Secrets
//     INICIS_MID      : 이니시스 상점아이디 (MID). 없으면 이니시스 공용 테스트 상점 INIpayTest
//     INICIS_SIGNKEY  : 웹결제 signkey (상점관리자 > 상점정보 > 계약정보 > 부가정보) — PC 결제창 서명
//     INICIS_API_KEY  : INIAPI key (상점관리자 > 상점정보 > 계약정보 > KEY 정보) — 취소(환불) · 거래조회
//     INICIS_HASHKEY  : (선택) 모바일 금액위변조 HashKey — 넣으면 모바일 결제창에 P_CHKFAKE 를 붙임
//     ORDER_TO        : (선택) 주문 알림을 받을 이메일. 없으면 WHOLESALE_TO
//     RESEND_API_KEY  : 메일 발송 (문의 메일과 같은 키)
// ▸ 테스트 상점(INIpayTest)으로 받은 주문은 test = true 로 저장하고 재고는 확인만 (줄이지 않음). 메일 제목에 [테스트]
// ▸ 배송비는 사이트 assets/js/shop.js 의 config 와 아래 SHIPPING 을 같게 맞춰 주세요
// ▸ 배포: verify_jwt = false (비회원 주문 · 이니시스가 부르는 주소). 로그인한 회원이면 사이트가 보내는 토큰으로 회원 주문으로 저장

const ORIGINS = ['https://plantmatter.kr', 'https://www.plantmatter.kr', 'https://m.plantmatter.kr'];
const FROM = 'PLANT MATTER <noreply@plantmatter.kr>';
const SHIPPING = { fee: 4500, freeOver: 50000 as number | null };   // shop.js 의 shippingFee · freeShippingOver 와 같게
const MAX_LINES = 20;
const MAX_QTY = 99;
const CREATE_PER_HOUR = 30;   // 같은 곳(IP)에서 1시간에 만들 수 있는 주문 수
const PENDING_KEEP_HOURS = 48;   // 결제창까지 가지 않은 주문은 이 시간이 지나면 지움
const SITE = 'https://plantmatter.kr';
const VBANK_DAYS = 3;   // 가상계좌 입금 기한: 주문일 + 3일 (그날 끝까지)
/* 고객 메일 아래 사업자 정보 · 답장 받을 주소 — 사이트 assets/js/layout.js 의 BIZ 와 같게 */
const BIZ = {
  name: '플랜트매터 (PLANT MATTER)', ceo: '이성범', bizNo: '740-10-03079', mailOrderNo: '제2026-성남분당B-1177호',
  addr: '경기도 성남시 분당구 수내로 181, 305동 1702호 (분당동, 샛별마을)', phone: '010-8746-3917', hours: '평일 10:00 - 18:00',
  email: 'plantmatter.biz@gmail.com',
};
/* 택배사 — 사이트 assets/js/shop.js 의 COURIERS 와 같게. url 의 {no} 자리에 송장번호 (url 이 없으면 배송 조회 링크 없음) */
const COURIERS: Record<string, { ko: string; en: string; ja: string; url: string }> = {
  cj: { ko: 'CJ대한통운', en: 'CJ Logistics', ja: 'CJ大韓通運', url: 'https://trace.cjlogistics.com/next/tracking.html?wblNo={no}' },
  epost: { ko: '우체국택배', en: 'Korea Post', ja: '韓国郵便', url: 'https://service.epost.go.kr/trace.RetrieveDomRigiTraceList.comm?sid1={no}' },
  hanjin: { ko: '한진택배', en: 'Hanjin Express', ja: '韓進宅配', url: 'https://www.hanjin.com/kor/CMS/DeliveryMgr/WaybillResult.do?mCode=MN038&schLang=KR&wblnumText2={no}' },
  lotte: { ko: '롯데택배', en: 'Lotte Global Logistics', ja: 'ロッテ宅配', url: 'https://www.lotteglogis.com/home/reservation/tracking/linkView?InvNo={no}' },
  logen: { ko: '로젠택배', en: 'Logen', ja: 'ロジェン宅配', url: 'https://www.ilogen.com/web/personal/trace/{no}' },
  kdexp: { ko: '경동택배', en: 'Kyungdong Express', ja: '慶東宅配', url: 'https://kdexp.com/service/delivery/etc/delivery.do?barcode={no}' },
  direct: { ko: '직접 배송', en: 'Direct delivery', ja: '直接配送', url: '' },
  etc: { ko: '기타 택배', en: 'Other courier', ja: 'その他の宅配', url: '' },
};
const TRACK_RE = /^[A-Za-z0-9-]{4,40}$/;
const trackUrl = (courier: string, no: string) => {
  const c = COURIERS[courier];
  return c && c.url && no ? c.url.replace('{no}', encodeURIComponent(no)) : '';
};

const URL_BASE = Deno.env.get('SUPABASE_URL') ?? '';
const SERVER_KEY = (() => {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    const k = keys.default ?? Object.values(keys)[0];
    if (typeof k === 'string' && k) return k;
  } catch { /* 없음 */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
})();
/* ---------- KG이니시스 ----------
   테스트 상점 INIpayTest 와 그 signkey 는 이니시스가 연동 예제에 공개한 값 (실제 상점은 Secrets 에 넣음) */
const PG_MID = (Deno.env.get('INICIS_MID') ?? '').trim() || 'INIpayTest';
const TEST = PG_MID === 'INIpayTest';
const SIGN_KEY = (Deno.env.get('INICIS_SIGNKEY') ?? '').trim() || (TEST ? 'SU5JTElURV9UUklQTEVERVNfS0VZU1RS' : '');
const API_KEY = (Deno.env.get('INICIS_API_KEY') ?? '').trim() || (TEST ? 'ItEQKi3rY7uvDS8l' : '');
const HASH_KEY = (Deno.env.get('INICIS_HASHKEY') ?? '').trim();
const CLIENT_IP = (Deno.env.get('INICIS_CLIENT_IP') ?? '').trim() || '127.0.0.1';   // INIAPI 의 '가맹점 서버 IP' 칸 (Edge Function 은 고정 IP 가 없음)
const READY = !!SIGN_KEY;
const FN_URL = `${(Deno.env.get('PAY_PUBLIC_URL') ?? '').trim() || `${URL_BASE}/functions/v1/shop-payment`}`;   // 이니시스가 돌아올 이 함수의 공개 주소
const INI = {
  stdJs: TEST ? 'https://stgstdpay.inicis.com/stdjs/INIStdPay.js' : 'https://stdpay.inicis.com/stdjs/INIStdPay.js',
  mobile: 'https://mobile.inicis.com/smart/payment/',
  api: 'https://iniapi.inicis.com',
};
const PAY_METHODS: Record<string, { std: string; mob: string }> = {
  card: { std: 'Card', mob: 'CARD' },          // 신용 · 체크카드 (간편결제는 계약에 따라 카드 결제창 안에)
  bank: { std: 'DirectBank', mob: 'BANK' },    // 실시간 계좌이체
  vbank: { std: 'VBank', mob: 'VBANK' },       // 무통장입금 (가상계좌)
};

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
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const enc = (s: string) => new TextEncoder().encode(s);
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc(s)));
const sha512 = async (s: string) => hex(await crypto.subtle.digest('SHA-512', enc(s)));
const sha512b64 = async (s: string) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-512', enc(s)))));
/* 결과 화면 주소의 k: 주문번호에 서버 키로 서명 (주문번호만 알아서는 남의 주문 요약을 볼 수 없게) */
const viewKey = async (orderId: string) => {
  const key = await crypto.subtle.importKey('raw', enc(`view|${SERVER_KEY}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc(orderId))).slice(0, 32);
};
/* 한국 시각 YYYYMMDDhhmmss */
const kstStamp = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().replace(/\D/g, '').slice(0, 14);
/* 'YYYYMMDD' + 'hhmmss' (한국 시각) → ISO */
const kstIso = (ymd: unknown, hms: unknown) => {
  const d = String(ymd ?? '').replace(/\D/g, '');
  if (d.length !== 8) return null;
  const t = (String(hms ?? '').replace(/\D/g, '') + '000000').slice(0, 6);
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}+09:00`;
};
/* 이니시스 응답: JSON 또는 'A=1&B=2' (모바일) */
const parseNvp = (raw: string) => {
  const out: Record<string, string> = {};
  for (const part of raw.split('&')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const k = part.slice(0, i).trim();
    let v = part.slice(i + 1);
    try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch { /* 그대로 */ }
    out[k] = v;
  }
  return out;
};
const parseAny = (raw: string): Record<string, any> => {
  const t = raw.trim();
  if (t.startsWith('{')) { try { return JSON.parse(t); } catch { /* 아래로 */ } }
  return parseNvp(t);
};
/* 이니시스가 브라우저로 보낸 폼 (UTF-8 이 아니어도 영문 · 숫자 칸은 그대로 읽힘) */
const readForm = async (req: Request) => {
  const buf = new Uint8Array(await req.arrayBuffer());
  const ct = (req.headers.get('content-type') ?? '').toLowerCase();
  let raw: string;
  try { raw = new TextDecoder(/euc-kr|ks_c_5601/.test(ct) ? 'euc-kr' : 'utf-8', { fatal: true }).decode(buf); } catch { raw = new TextDecoder('euc-kr').decode(buf); }
  return parseNvp(raw);
};

/* INIAPI v2 (취소 · 거래조회): hashData = SHA512(INIAPIKey + mid + type + timestamp + data JSON) */
const iniapi = async (path: string, type: string, data: Record<string, string>) => {
  const timestamp = kstStamp();
  const dataJson = JSON.stringify(data);
  const hashData = await sha512(API_KEY + PG_MID + type + timestamp + dataJson);
  try {
    const r = await fetch(`${INI.api}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json;charset=utf-8' },
      body: `{"mid":${JSON.stringify(PG_MID)},"type":${JSON.stringify(type)},"timestamp":"${timestamp}","clientIp":${JSON.stringify(CLIENT_IP)},"hashData":"${hashData}","data":${dataJson}}`,
    });
    const body = parseAny(await r.text());
    return { http: r.status, ...body } as Record<string, any>;
  } catch (e) {
    return { http: 0, resultCode: 'NETWORK', resultMsg: String(e).slice(0, 200) } as Record<string, any>;
  }
};
const inquiry = (tid: string) => iniapi('/v2/pg/inquiry', 'inquiry', { tid });
/* 취소 사유: 이니시스 서명에 들어가므로 글자 · 숫자 · 기본 기호만 */
const refundMsg = (s: string) => (s.replace(/[^\p{L}\p{N} .,()·-]/gu, ' ').replace(/\s+/g, ' ').trim() || '고객 요청').slice(0, 40);
/* 전체 취소(환불). 이미 취소된 거래면 성공으로 봄 */
const refund = async (tid: string, reason: string) => {
  const r = await iniapi('/v2/pg/refund', 'refund', { tid, msg: refundMsg(reason) });
  if (r.resultCode === '00') return { ok: true, code: '00', message: r.resultMsg ?? '' };
  const q = await inquiry(tid);
  const st = String(q.transactionStatus ?? q.vacctInfo?.depositStatus ?? '');
  if (q.resultCode === 'SUCCESS' && ['CANCEL', 'DEPOSIT_CANCELED'].includes(st)) return { ok: true, code: 'ALREADY', message: st };
  return { ok: false, code: String(r.resultCode ?? ''), message: String(r.resultMsg ?? '').slice(0, 200), status: st };
};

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

/* 은행 코드 (금융결제원 표준 · 이니시스가 은행 이름을 함께 주지 않을 때만 씀) */
const BANKS: Record<string, string> = {
  '02': 'KDB산업은행', '03': 'IBK기업은행', '04': 'KB국민은행', '06': 'KB국민은행', '07': 'Sh수협은행', '11': 'NH농협은행', '12': '단위농협',
  '20': '우리은행', '23': 'SC제일은행', '27': '씨티은행', '31': 'iM뱅크(대구)', '32': '부산은행', '34': '광주은행',
  '35': '제주은행', '37': '전북은행', '39': '경남은행', '45': '새마을금고', '48': '신협', '50': '저축은행', '54': 'HSBC',
  '64': '산림조합', '71': '우체국', '81': '하나은행', '88': '신한은행', '89': '케이뱅크', '90': '카카오뱅크', '92': '토스뱅크',
};
const STATUS_KO: Record<string, string> = { paid: '결제 완료', waiting: '입금 대기 (가상계좌)', shipped: '배송 중', delivered: '배송 완료', failed: '실패', canceled: '취소' };
const CANCEL_REASONS: Record<string, string> = { change: '단순 변심', mistake: '주문 실수 (상품 · 수량을 잘못 고름)', reorder: '다른 상품으로 다시 주문', delay: '배송 지연', other: '기타' };

/* ---------- 주문 만들기 ---------- */
const handleCreate = async (req: Request, b: Record<string, unknown>) => {
  if (!READY) return json(req, 503, { error: 'setup' });
  const method = String(b.method ?? 'card');
  if (!PAY_METHODS[method]) return json(req, 400, { error: 'invalid', fields: ['method'] });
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

  const ins = await api('/rest/v1/shop_orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({
      id, user_id: await userIdOf(req), status: 'pending', test: TEST, order_name: orderName,
      amount, subtotal, shipping, items, buyer, ship, lang: text(b.lang, 5) || null, ip_hash: ipHash,
    }),
  });
  if (!ins.ok) { console.error('insert', ins.status, await ins.text()); return json(req, 500, { error: 'server' }); }

  // 오래된 미결제 주문 정리 · 입금 기한이 지난 가상계좌 확인 (기다리지 않음)
  api(`/rest/v1/shop_orders?status=eq.pending&created_at=lt.${new Date(Date.now() - PENDING_KEEP_HOURS * 3600e3).toISOString()}`, { method: 'DELETE' }).catch(() => {});
  later(sweepWaiting());

  const origin = req.headers.get('origin') ?? '';
  const site = Math.max(0, ORIGINS.indexOf(origin));
  return json(req, 200, {
    ok: true, orderId: id, orderName, amount, subtotal, shipping, test: TEST,
    pay: await payParams({ id, amount, orderName, method, buyer, site }),
  });
};

/* 이니시스 결제창을 여는 값 — PC 표준결제(std) · 모바일(mobile) 둘 다 만들어 주고 사이트가 기기에 맞는 것을 씀 */
const payParams = async (o: { id: string; amount: number; orderName: string; method: string; buyer: { name: string; email: string; phone: string }; site: number }) => {
  const ts = String(Date.now());
  const m = PAY_METHODS[o.method];
  const due = kstStamp(new Date(Date.now() + VBANK_DAYS * 86400e3)).slice(0, 8);   // 가상계좌 입금 기한 (YYYYMMDD 끝까지)
  const back = (r: string) => `${FN_URL}?pg=inicis&r=${r}&o=${o.site}&oid=${encodeURIComponent(o.id)}`;
  const std: Record<string, string> = {
    version: '1.0', gopaymethod: m.std, mid: PG_MID, oid: o.id, price: String(o.amount), timestamp: ts, use_chkfake: 'Y',
    signature: await sha(`oid=${o.id}&price=${o.amount}&timestamp=${ts}`),
    verification: await sha(`oid=${o.id}&price=${o.amount}&signKey=${SIGN_KEY}&timestamp=${ts}`),
    mKey: await sha(SIGN_KEY), currency: 'WON',
    goodname: o.orderName.slice(0, 40), buyername: o.buyer.name.slice(0, 30), buyertel: o.buyer.phone, buyeremail: o.buyer.email,
    returnUrl: back('std'), closeUrl: `${ORIGINS[o.site]}/checkout/close/${TEST ? '?test=1' : ''}`,
    acceptmethod: ['centerCd(Y)', 'HPP(2)', ...(o.method === 'vbank' ? [`vbank(${due})`, 'va_receipt'] : [])].join(':'),
    merchantData: o.id,
  };
  const mobile: Record<string, string> = {
    P_INI_PAYMENT: m.mob, P_MID: PG_MID, P_OID: o.id, P_AMT: String(o.amount), P_GOODS: o.orderName.slice(0, 40),
    P_UNAME: o.buyer.name.slice(0, 30), P_MOBILE: o.buyer.phone, P_EMAIL: o.buyer.email,
    P_NEXT_URL: back('mob'), P_NOTI_URL: `${FN_URL}?pg=inicis&r=noti`, P_NOTI: o.id, P_CHARSET: 'utf8', P_HPP_METHOD: '2',
    P_RESERVED: ['centerCd=Y', 'below1000=Y', ...(o.method === 'vbank' ? ['vbank_receipt=Y'] : [])].join('&'),
    ...(o.method === 'vbank' ? { P_VBANK_DT: due, P_VBANK_TM: '2359' } : {}),
  };
  if (HASH_KEY) {
    mobile.P_TIMESTAMP = ts;
    mobile.P_CHKFAKE = await sha512b64(`${o.amount}${o.id}${ts}${HASH_KEY}`);
  }
  return { std, stdJs: INI.stdJs, mobile, mobileUrl: INI.mobile };
};

/* 응답을 보낸 뒤에도 끝까지 하도록 (Supabase Edge Runtime) */
const later = (p: Promise<unknown>) => {
  const rt = (globalThis as any).EdgeRuntime;
  p.catch((e) => console.error('later', e));
  try { rt?.waitUntil?.(p); } catch { /* 그냥 실행 */ }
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

/* ---------- 고객 메일 ----------
   kind: paid 주문 완료 · waiting 입금 안내 · deposit 입금 확인 · shipped 발송 · canceled 취소
   언어는 주문할 때의 사이트 언어 (o.lang). 같은 종류는 한 번만 (mail_log · force 면 다시 보냄) */
type MailKind = 'paid' | 'waiting' | 'deposit' | 'shipped' | 'canceled';
type Lang = 'ko' | 'en' | 'ja';
const M: Record<Lang, Record<string, string>> = {
  ko: {
    test: '[테스트] ',
    paid_t: '주문이 완료되었습니다', paid_l: '{name}님, PLANT MATTER에서 주문해 주셔서 감사합니다. 결제가 완료되었습니다. 상품을 보내면 송장번호와 함께 다시 알려 드리겠습니다.',
    waiting_t: '입금을 기다리고 있습니다', waiting_l: '{name}님, 주문해 주셔서 감사합니다. 아래 계좌로 기한 안에 입금해 주시면 주문이 완료됩니다. 기한이 지나면 주문은 자동으로 취소됩니다.',
    deposit_t: '입금이 확인되었습니다', deposit_l: '{name}님, 입금이 확인되어 결제가 완료되었습니다. 상품을 보내면 송장번호와 함께 다시 알려 드리겠습니다.',
    shipped_t: '상품을 보냈습니다', shipped_l: '{name}님, 주문하신 상품을 보냈습니다. 아래 송장번호로 배송 상황을 확인하실 수 있습니다.',
    shipped_l_direct: '{name}님, 주문하신 상품을 보냈습니다.',
    shipped_t_edit: '송장번호가 바뀌었습니다', shipped_l_edit: '{name}님, 보내 드린 상품의 송장번호가 바뀌었습니다. 아래 송장번호로 배송 상황을 확인해 주세요.',
    canceled_t: '주문이 취소되었습니다',
    canceled_l: '{name}님, 주문이 취소되어 결제도 취소(환불)되었습니다. 카드사 · 결제사에 따라 환불이 반영되기까지 며칠 걸릴 수 있습니다.',
    canceled_l_unpaid: '{name}님, 주문이 취소되었습니다. 입금 전이라 결제된 금액은 없습니다.',
    canceled_l_expired: '{name}님, 입금 기한이 지나 주문이 자동으로 취소되었습니다. 다시 주문하시려면 사이트에서 새로 주문해 주세요.',
    canceled_l_manual: '{name}님, 주문이 취소되었습니다. 입금하신 금액은 확인 후 따로 연락드려 환불해 드리겠습니다.',
    orderId: '주문번호', date: '주문 일시', items: '상품', shipFee: '배송비', free: '무료', total: '결제 금액', method: '결제 수단',
    vaBank: '입금 계좌', vaHolder: '예금주', vaDue: '입금 기한', courier: '택배사', trackNo: '송장번호', recv: '받는 분', addr: '배송지', memo: '배송 메모',
    reason: '취소 사유', btnTrack: '배송 조회', btnOrders: '주문 내역 보기', btnReceipt: '영수증 보기',
    contact: '문의', bizNo: '사업자등록번호', ceo: '대표자', mailOrder: '통신판매업신고',
    auto: '이 메일은 주문 안내를 위해 보내 드렸습니다. 답장하시면 PLANT MATTER로 전달됩니다.',
  },
  en: {
    test: '[TEST] ',
    paid_t: 'Thank you for your order', paid_l: 'Dear {name}, thank you for ordering from PLANT MATTER. Your payment is complete. We will email you again with the tracking number when your order ships.',
    waiting_t: 'Awaiting your bank transfer', waiting_l: 'Dear {name}, thank you for your order. Please transfer the amount to the account below before the due date to complete your order. Unpaid orders are canceled automatically after the due date.',
    deposit_t: 'Payment received', deposit_l: 'Dear {name}, we have received your transfer and your payment is complete. We will email you again with the tracking number when your order ships.',
    shipped_t: 'Your order has shipped', shipped_l: 'Dear {name}, your order is on its way. You can follow the delivery with the tracking number below.',
    shipped_l_direct: 'Dear {name}, your order is on its way.',
    shipped_t_edit: 'Tracking number updated', shipped_l_edit: 'Dear {name}, the tracking number for your shipment has changed. Please use the number below.',
    canceled_t: 'Your order has been canceled',
    canceled_l: 'Dear {name}, your order has been canceled and your payment refunded. It may take a few days for the refund to appear, depending on your card or payment provider.',
    canceled_l_unpaid: 'Dear {name}, your order has been canceled. No payment was made, as the transfer had not been received.',
    canceled_l_expired: 'Dear {name}, your order was canceled automatically because the transfer due date passed. Please place a new order on our site if you would still like it.',
    canceled_l_manual: 'Dear {name}, your order has been canceled. We will contact you to refund your transfer.',
    orderId: 'Order number', date: 'Order date', items: 'Items', shipFee: 'Shipping', free: 'Free', total: 'Total', method: 'Payment method',
    vaBank: 'Bank account', vaHolder: 'Account holder', vaDue: 'Due date', courier: 'Courier', trackNo: 'Tracking number', recv: 'Recipient', addr: 'Address', memo: 'Delivery note',
    reason: 'Reason', btnTrack: 'Track delivery', btnOrders: 'View my orders', btnReceipt: 'View receipt',
    contact: 'Contact', bizNo: 'Business registration no.', ceo: 'CEO', mailOrder: 'Mail-order business no.',
    auto: 'This email was sent about your order. Replies go to PLANT MATTER.',
  },
  ja: {
    test: '[テスト] ',
    paid_t: 'ご注文ありがとうございます', paid_l: '{name}様、PLANT MATTERでご注文いただきありがとうございます。お支払いが完了しました。発送しましたら、送り状番号とあわせて改めてお知らせします。',
    waiting_t: 'ご入金をお待ちしております', waiting_l: '{name}様、ご注文ありがとうございます。下記の口座に期限までにお振り込みいただくと、ご注文が確定します。期限を過ぎるとご注文は自動的にキャンセルされます。',
    deposit_t: 'ご入金を確認しました', deposit_l: '{name}様、ご入金を確認し、お支払いが完了しました。発送しましたら、送り状番号とあわせて改めてお知らせします。',
    shipped_t: '商品を発送しました', shipped_l: '{name}様、ご注文の商品を発送しました。下記の送り状番号で配送状況をご確認いただけます。',
    shipped_l_direct: '{name}様、ご注文の商品を発送しました。',
    shipped_t_edit: '送り状番号が変更されました', shipped_l_edit: '{name}様、発送した商品の送り状番号が変更されました。下記の番号でご確認ください。',
    canceled_t: 'ご注文がキャンセルされました',
    canceled_l: '{name}様、ご注文がキャンセルされ、お支払いも取り消し(返金)されました。カード会社・決済会社によって、反映まで数日かかる場合があります。',
    canceled_l_unpaid: '{name}様、ご注文がキャンセルされました。ご入金前のため、お支払いは発生していません。',
    canceled_l_expired: '{name}様、お振り込み期限を過ぎたため、ご注文は自動的にキャンセルされました。改めてサイトからご注文ください。',
    canceled_l_manual: '{name}様、ご注文がキャンセルされました。お振り込みいただいた金額は、確認のうえ別途ご連絡して返金いたします。',
    orderId: '注文番号', date: '注文日時', items: '商品', shipFee: '送料', free: '無料', total: 'お支払い金額', method: 'お支払い方法',
    vaBank: '振込口座', vaHolder: '口座名義', vaDue: '振込期限', courier: '配送業者', trackNo: '送り状番号', recv: 'お届け先', addr: '住所', memo: '配送メモ',
    reason: 'キャンセル理由', btnTrack: '配送状況を確認', btnOrders: '注文履歴を見る', btnReceipt: '領収書を見る',
    contact: 'お問い合わせ', bizNo: '事業者登録番号', ceo: '代表者', mailOrder: '通信販売業届出番号',
    auto: 'このメールはご注文のご案内としてお送りしています。ご返信はPLANT MATTERに届きます。',
  },
};
const telFmt = (v: unknown) => {
  const d = digits(v);
  if (d.length === 11) return d.replace(/(\d{3})(\d{4})(\d{4})/, '$1-$2-$3');
  if (d.length === 10) return d.startsWith('02') ? d.replace(/(\d{2})(\d{4})(\d{4})/, '$1-$2-$3') : d.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3');
  if (d.length === 9 && d.startsWith('02')) return d.replace(/(\d{2})(\d{3})(\d{4})/, '$1-$2-$3');
  return d;
};
const langOf = (o: Record<string, any>): Lang => (o.lang === 'en' || o.lang === 'ja' ? o.lang : 'ko');
const when = (iso: string | null | undefined, lang: Lang) => {
  if (!iso) return '';
  const d = new Date(iso);
  const loc = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[lang];
  return d.toLocaleString(loc, { timeZone: 'Asia/Seoul', dateStyle: 'long', timeStyle: 'short' }) + (lang === 'ko' ? '' : ' (KST)');
};
/* 상품 이름을 메일 언어로 (주문에는 한국어 이름만 있음 · 못 읽으면 한국어 그대로) */
const itemNames = async (o: Record<string, any>, lang: Lang) => {
  const ids = (o.items ?? []).map((i: any) => String(i.id)).filter((id: string) => ID_RE.test(id));
  const out = new Map<string, string>();
  if (lang === 'ko' || !ids.length) return out;
  try {
    const r = await api(`/rest/v1/shop_products?select=id,name&id=in.(${ids.map(encodeURIComponent).join(',')})`);
    if (r.ok) for (const p of await r.json()) { const n = p?.name?.[lang]; if (n) out.set(p.id, String(n)); }
  } catch { /* 한국어 그대로 */ }
  return out;
};
const mailMark = async (id: string, key: string, val: string, onlyNew: boolean) => {
  const r = await rpc('shop_order_mail_mark', { p_id: id, p_key: key, p_val: val, p_only_new: onlyNew });
  if (!r.ok) { console.error('mail_mark', r.status, await r.text()); return false; }
  return (await r.json()) === true;
};

/* opts.was: 취소 직전 주문 (입금 전 · 기한 지남 · 입금된 가상계좌 환불 안내를 고르려고) · opts.expired · opts.edit (송장만 고침) */
const mailCustomer = async (o: Record<string, any>, kind: MailKind,
  opts: { force?: boolean; was?: Record<string, any>; expired?: boolean; edit?: boolean } = {}) => {
  const resend = Deno.env.get('RESEND_API_KEY') ?? '';
  const to = String(o.buyer?.email ?? '').trim();
  if (!resend || !EMAIL_RE.test(to)) return 'none';
  if (!(await mailMark(o.id, kind, new Date().toISOString(), !opts.force))) return 'skipped';   // 이미 보냄 (또는 기록 실패)
  const lang = langOf(o);
  const L = M[lang];
  const name = String(o.buyer?.name ?? '').trim() || (lang === 'ko' ? '고객' : lang === 'ja' ? 'お客' : 'customer');
  const fill = (s: string) => s.replace('{name}', name);
  const was = opts.was ?? o;
  let lead: string;
  let title = L[`${kind}_t`];
  if (kind === 'shipped') {
    lead = opts.edit ? L.shipped_l_edit : (o.tracking_no ? L.shipped_l : L.shipped_l_direct);
    if (opts.edit) title = L.shipped_t_edit;
  } else if (kind === 'canceled') {
    lead = opts.expired ? L.canceled_l_expired : was.status === 'waiting' ? L.canceled_l_unpaid : vaPaid(was) ? L.canceled_l_manual : L.canceled_l;
  } else lead = L[`${kind}_l`];
  lead = fill(lead);

  const names = await itemNames(o, lang);
  const va = o.pay_info?.virtualAccount;
  const courier = COURIERS[o.courier as string];
  const track = kind === 'shipped' ? trackUrl(o.courier, o.tracking_no ?? '') : '';
  const rows: [string, string][] = [
    [L.orderId, o.id],
    [L.date, when(o.created_at, lang)],
    [L.items, (o.items ?? []).map((i: any) => `${names.get(i.id) ?? i.name} × ${i.qty}   ${won(i.price * i.qty)}`).join('\n')],
    ...(o.shipping != null && o.subtotal != null ? [[L.shipFee, o.shipping ? won(o.shipping) : L.free] as [string, string]] : []),
    [L.total, won(o.amount)],
    ...(o.method && kind !== 'waiting' ? [[L.method, o.method] as [string, string]] : []),
    ...(kind === 'waiting' && va ? [
      [L.vaBank, `${va.bank} ${va.accountNumber}`] as [string, string],
      ...(va.holder ? [[L.vaHolder, va.holder] as [string, string]] : []),
      [L.vaDue, when(va.dueDate, lang)] as [string, string],
    ] : []),
    ...(kind === 'shipped' && courier ? [[L.courier, courier[lang]] as [string, string]] : []),
    ...(kind === 'shipped' && o.tracking_no ? [[L.trackNo, o.tracking_no] as [string, string]] : []),
    ...(kind === 'canceled' && o.cancel_reason ? [[L.reason, o.cancel_reason] as [string, string]] : []),
    [L.recv, `${o.ship?.name ?? ''} · ${telFmt(o.ship?.phone)}`],
    [L.addr, `(${o.ship?.zip ?? ''}) ${o.ship?.addr ?? ''} ${o.ship?.addr2 ?? ''}`.trim()],
    ...(o.ship?.memo && kind !== 'canceled' ? [[L.memo, o.ship.memo] as [string, string]] : []),
  ];
  const prefix = lang === 'ja' ? '/ja' : '';
  const buttons: [string, string][] = [
    ...(track ? [[L.btnTrack, track] as [string, string]] : []),
    ...(o.user_id && kind !== 'canceled' ? [[L.btnOrders, `${SITE}${prefix}/account/#orders`] as [string, string]] : []),
    ...(o.receipt_url && ['paid', 'deposit'].includes(kind) ? [[L.btnReceipt, String(o.receipt_url)] as [string, string]] : []),
  ];
  const font = "-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR','Hiragino Sans',sans-serif";
  const html = `<div style="background:#ffffff;padding:32px 16px;font-family:${font};color:#171717;font-size:14px;line-height:1.7">
<div style="max-width:560px;margin:0 auto">
<p style="margin:0 0 28px;font-size:15px;font-weight:700;letter-spacing:.18em">PLANT MATTER</p>
<p style="margin:0 0 12px;font-size:20px;font-weight:700">${o.test ? esc(L.test) : ''}${esc(title)}</p>
<p style="margin:0 0 24px;color:#444">${esc(lead)}</p>
<table role="presentation" style="border-collapse:collapse;width:100%">${rows.map(([k, v]) =>
    `<tr><th style="text-align:left;vertical-align:top;width:110px;padding:10px 12px 10px 0;border-top:1px solid #e8e8e8;color:#777;font-weight:400;font-size:13px">${esc(k)}</th><td style="padding:10px 0;border-top:1px solid #e8e8e8;white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}
<tr><td colspan="2" style="border-top:1px solid #e8e8e8;font-size:0;line-height:0">&nbsp;</td></tr></table>
${buttons.length ? `<p style="margin:24px 0 0">${buttons.map(([label, href]) =>
    `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:11px 20px;border:1px solid #171717;color:#171717;text-decoration:none;font-size:13px">${esc(label)}</a>`).join('')}</p>` : ''}
<p style="margin:32px 0 0;color:#777;font-size:12px">${esc(L.contact)}: <a href="mailto:${esc(BIZ.email)}" style="color:#777">${esc(BIZ.email)}</a> · ${esc(BIZ.phone)} (${esc(lang === 'ko' ? BIZ.hours : 'Mon–Fri 10:00–18:00 KST')})<br>${esc(L.auto)}</p>
<p style="margin:16px 0 0;padding-top:16px;border-top:1px solid #e8e8e8;color:#999;font-size:11px;line-height:1.6">${esc(BIZ.name)} | ${esc(L.ceo)} ${esc(BIZ.ceo)} | ${esc(L.bizNo)} ${esc(BIZ.bizNo)} | ${esc(L.mailOrder)} ${esc(BIZ.mailOrderNo)}<br>${esc(BIZ.addr)}</p>
</div></div>`;
  const textBody = [`${o.test ? L.test : ''}${title}`, '', lead, '', ...rows.map(([k, v]) => `${k}: ${v}`), '',
    ...buttons.map(([label, href]) => `${label}: ${href}`), '', `${L.contact}: ${BIZ.email} · ${BIZ.phone}`].join('\n');
  const subject = `${o.test ? L.test : ''}[PLANT MATTER] ${title} (${o.id})`;
  let err = '';
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [to], reply_to: BIZ.email, subject: subject.slice(0, 150), html, text: textBody }),
    });
    if (!r.ok) err = `resend ${r.status}: ${(await r.text()).slice(0, 250)}`;
  } catch (e) { err = `resend: ${String(e).slice(0, 250)}`; }
  if (err) { console.error('customer mail', o.id, kind, err); await mailMark(o.id, `${kind}_error`, err, false); return 'failed'; }
  return 'sent';
};

/* ---------- 이니시스 승인 결과 → 같은 모양으로 ---------- */
const KIND_KO: Record<string, string> = { card: '카드', bank: '계좌이체', vbank: '가상계좌', phone: '휴대폰' };
type Appr = { ok: boolean; code: string; message: string; tid: string; oid: string; mid: string; amount: number; upd: Record<string, unknown> };
const receiptOf = (tid: string) => (tid ? `https://iniweb.inicis.com/receipt/iniReceipt.jsp?noTid=${encodeURIComponent(tid)}` : null);
const vaOf = (num: unknown, code: unknown, name: unknown, date: unknown, time: unknown, holder: unknown) => num
  ? { bank: String(name || BANKS[String(code ?? '')] || code || ''), accountNumber: String(num), dueDate: kstIso(date, time || '235959'), holder: holder ? String(holder) : null }
  : null;
const apprUpd = (kind: string, tid: string, approved: string | null, va: Record<string, unknown> | null, extra = '') => ({
  status: kind === 'vbank' ? 'waiting' : 'paid',
  payment_key: tid,
  method: [KIND_KO[kind] ?? kind, extra].filter(Boolean).join(' · ') || null,
  approved_at: kind === 'vbank' ? null : (approved ?? new Date().toISOString()),
  receipt_url: receiptOf(tid),
  pay_info: va ? { virtualAccount: va, pg: 'inicis' } : { pg: 'inicis' },
});
/* PC 표준결제 승인 응답 (JSON) */
const fromStd = (t: Record<string, any>): Appr => {
  const pm = String(t.payMethod ?? '');
  const kind = /^v?card$/i.test(pm) ? 'card' : pm === 'DirectBank' ? 'bank' : pm === 'VBank' ? 'vbank' : pm === 'HPP' ? 'phone' : pm.toLowerCase();
  const va = kind === 'vbank' ? vaOf(t.VACT_Num, t.VACT_BankCode, t.vactBankName, t.VACT_Date, t.VACT_Time, t.VACT_Name) : null;
  return {
    ok: String(t.resultCode) === '0000', code: String(t.resultCode ?? ''), message: String(t.resultMsg ?? ''),
    tid: String(t.tid ?? ''), oid: String(t.MOID ?? ''), mid: String(t.mid ?? PG_MID), amount: Number(t.TotPrice),
    upd: apprUpd(kind, String(t.tid ?? ''), kstIso(t.applDate, t.applTime), va),
  };
};
/* 모바일 승인 응답 (A=1&B=2) */
const fromMob = (t: Record<string, any>): Appr => {
  const pt = String(t.P_TYPE ?? '').toUpperCase();
  const kind = pt === 'CARD' || pt === 'ISP' ? 'card' : pt === 'BANK' ? 'bank' : pt === 'VBANK' ? 'vbank' : pt === 'MOBILE' ? 'phone' : pt.toLowerCase();
  const dt = String(t.P_AUTH_DT ?? '');
  const va = kind === 'vbank' ? vaOf(t.P_VACT_NUM, t.P_VACT_BANK_CODE, t.P_FN_NM, t.P_VACT_DATE, t.P_VACT_TIME, t.P_VACT_NAME) : null;
  return {
    ok: String(t.P_STATUS) === '00', code: String(t.P_STATUS ?? ''), message: String(t.P_RMESG1 ?? t.P_RMESG ?? ''),
    tid: String(t.P_TID ?? ''), oid: String(t.P_OID ?? ''), mid: String(t.P_MID ?? PG_MID), amount: Number(t.P_AMT),
    upd: apprUpd(kind, String(t.P_TID ?? ''), kstIso(dt.slice(0, 8), dt.slice(8, 14)), va, kind === 'card' && t.P_FN_NM ? String(t.P_FN_NM) : ''),
  };
};

const STD_AUTH_RE = /^https:\/\/(fc|ks|stg)stdpay\.inicis\.com\/api\/payAuth$/;
const STD_NETCANCEL_RE = /^https:\/\/(fc|ks|stg)stdpay\.inicis\.com\/api\/netCancel$/;
const MOB_REQ_RE = /^https:\/\/[a-z0-9.-]+\.inicis\.com(:443)?\/[^\s]*$/i;
const postForm = async (url: string, data: Record<string, string>) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' }, body: new URLSearchParams(data).toString() });
  const buf = new Uint8Array(await r.arrayBuffer());
  let raw: string;
  try { raw = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { raw = new TextDecoder('euc-kr').decode(buf); }
  return { http: r.status, body: parseAny(raw) };
};
/* PC 승인 요청 · 망취소 (같은 값) */
const stdAuthBody = async (authToken: string) => {
  const ts = String(Date.now());
  return {
    mid: PG_MID, authToken, timestamp: ts, charset: 'UTF-8', format: 'JSON',
    signature: await sha(`authToken=${authToken}&timestamp=${ts}`),
    verification: await sha(`authToken=${authToken}&signKey=${SIGN_KEY}&timestamp=${ts}`),
  };
};

/* 결과 화면 주소 (사이트 · 언어) */
const siteOf = (v: unknown) => { const i = Number(v); return ORIGINS[Number.isInteger(i) && i >= 0 && i < ORIGINS.length ? i : 0]; };
const pagePrefix = (o: Record<string, any> | null) => (o?.lang === 'ja' ? '/ja' : '');
const go = (url: string) => new Response(null, { status: 303, headers: { Location: url, 'Cache-Control': 'no-store' } });
const goDone = async (site: string, o: Record<string, any>) =>
  go(`${site}${pagePrefix(o)}/checkout/success/?orderId=${encodeURIComponent(o.id)}&k=${await viewKey(o.id)}`);
const goFail = (site: string, o: Record<string, any> | null, oid: string, code: string, message = '') =>
  go(`${site}${pagePrefix(o)}/checkout/fail/?${new URLSearchParams({ ...(oid ? { orderId: oid } : {}), code, ...(message ? { message: message.slice(0, 120) } : {}) })}`);
const DONE = ['paid', 'waiting', 'shipped', 'delivered', 'canceled'];

/* ---------- 결제창이 끝나고 돌아옴 (PC std · 모바일 mob) ----------
   인증 성공 → 재고 잡기 → 이니시스 승인 → 주문번호 · 금액 · 상점 확인 → 저장 · 메일 → 결과 화면으로 (303) */
const handleReturn = async (req: Request, url: URL, kind: 'std' | 'mob') => {
  const site = siteOf(url.searchParams.get('o'));
  const f = req.method === 'POST' ? await readForm(req) : Object.fromEntries(url.searchParams);
  const oid = String(url.searchParams.get('oid') ?? (kind === 'std' ? f.orderNumber ?? f.merchantData : f.P_NOTI ?? f.P_OID) ?? '');
  if (!ORDER_RE.test(oid)) return goFail(site, null, '', 'invalid');
  const formOid = kind === 'std' ? (f.orderNumber || f.merchantData) : (f.P_NOTI || f.P_OID);
  const o = await getOrder(oid);
  if (!o) return goFail(site, null, oid, 'not_found');
  if (formOid && formOid !== oid) return goFail(site, o, oid, 'invalid');

  // 인증 실패 · 고객이 취소 (승인 전이라 결제되지 않음 → 주문은 pending 그대로, 나중에 정리)
  const authOk = kind === 'std' ? String(f.resultCode) === '0000' : String(f.P_STATUS) === '00';
  if (!authOk) {
    if (DONE.includes(o.status)) return goDone(site, o);   // 뒤로 가기 등
    const code = kind === 'std' ? String(f.resultCode ?? '') : String(f.P_STATUS ?? '');
    const msg = kind === 'std' ? String(f.resultMsg ?? '') : String(f.P_RMESG1 ?? '');
    return goFail(site, o, oid, kind === 'mob' && code === '01' ? 'cancel' : 'pg', `${msg}${code ? ` (${code})` : ''}`);
  }
  if (DONE.includes(o.status)) return goDone(site, o);   // 새로고침 · 두 번 보냄: 다시 승인하지 않음
  if (o.status !== 'pending' && o.status !== 'reserved') return goFail(site, o, oid, 'state');

  // 승인은 한 번만 (같은 결과가 두 번 와도 한 쪽만 진행 · 다른 쪽은 결과 화면에서 기다림)
  if (!(await mailMark(oid, 'approve', `${kind} ${new Date().toISOString()}`, true))) return goDone(site, o);

  const authToken = String(f.authToken ?? '');
  const authUrl = String(f.authUrl ?? '');
  const netCancelUrl = String(f.netCancelUrl ?? '');
  const reqUrl = String(f.P_REQ_URL ?? '');
  const authTid = String(f.P_TID ?? '');
  const badUrl = kind === 'std' ? !authToken || !STD_AUTH_RE.test(authUrl) : !authTid || !MOB_REQ_RE.test(reqUrl);
  if (badUrl || (kind === 'std' && f.mid && f.mid !== PG_MID)) {
    await rpc('shop_order_release', { p_id: oid, p_status: 'failed', p_reason: 'invalid return' });
    return goFail(site, o, oid, 'invalid');
  }

  // 재고 잡기 (모자라면 승인하지 않음 → 결제되지 않음)
  const rr = await rpc('shop_order_reserve', { p_id: oid });
  if (!rr.ok) {
    const msg = await rr.text();
    const sold = /soldout:([a-z0-9-]+)/.exec(msg);
    await rpc('shop_order_release', { p_id: oid, p_status: 'failed', p_reason: sold ? `soldout ${sold[1]}` : msg.slice(0, 200) });
    return goFail(site, o, oid, sold ? 'soldout' : 'server');
  }

  // 이니시스 승인
  let a: Appr | null = null;
  let netErr = '';
  try {
    if (kind === 'std') a = fromStd((await postForm(authUrl, await stdAuthBody(authToken))).body);
    else a = fromMob((await postForm(reqUrl, { P_MID: PG_MID, P_TID: authTid })).body);
  } catch (e) { netErr = String(e).slice(0, 200); }

  const mismatch = a?.ok && (a.oid && a.oid !== oid || a.amount !== o.amount || (a.mid && a.mid !== PG_MID) || !a.tid);
  if (!a?.ok || mismatch) {
    // 승인됐는데 맞지 않음 · 응답을 못 받음 → 결제를 되돌림 (망취소 → 안 되면 취소 API)
    if (mismatch || netErr) {
      let undone = false;
      if (kind === 'std' && STD_NETCANCEL_RE.test(netCancelUrl)) {
        try { const n = await postForm(netCancelUrl, await stdAuthBody(authToken)); undone = String(n.body.resultCode) === '0000'; } catch { /* 아래로 */ }
      }
      const tid = a?.tid || (kind === 'mob' ? authTid : '');
      if (!undone && tid) undone = (await refund(tid, '주문 확인 실패')).ok;
      if (!undone) await notify({ ...o, status: 'failed' }, `결제 승인 확인에 실패했습니다 (${mismatch ? '금액 · 주문번호 불일치' : '응답 없음'}). 이니시스 상점관리자에서 이 주문번호의 결제가 남아 있는지 확인하고, 있으면 취소해 주세요.`, '확인 필요');
    }
    const reason = mismatch ? `mismatch oid=${a!.oid} amount=${a!.amount}` : netErr ? `network ${netErr}` : `${a!.code} ${a!.message}`.trim();
    await rpc('shop_order_release', { p_id: oid, p_status: 'failed', p_reason: reason.slice(0, 280) || 'inicis' });
    return goFail(site, o, oid, mismatch ? 'amount' : 'pg', a && !mismatch ? `${a.message}${a.code ? ` (${a.code})` : ''}` : '');
  }

  await patchOrder(oid, a.upd);
  const saved = { ...o, ...a.upd };
  const [mailErr] = await Promise.all([
    notify(saved, saved.status === 'waiting' ? '가상계좌 주문이 들어왔습니다. 입금되면 다시 알려 드립니다.' : '새 주문이 결제되었습니다.'),
    mailCustomer(saved, saved.status === 'waiting' ? 'waiting' : 'paid'),   // 고객: 주문 완료 · 입금 안내
  ]);
  if (mailErr) { console.error(mailErr); await patchOrder(oid, { email_error: mailErr }); }
  return goDone(site, saved);
};

/* ---------- 결과 화면: 주문 요약 (주문번호 + 서명 k) ---------- */
const handleSummary = async (req: Request, b: Record<string, unknown>) => {
  const orderId = String(b.orderId ?? '');
  const k = String(b.k ?? '');
  if (!ORDER_RE.test(orderId) || !/^[0-9a-f]{32}$/.test(k)) return json(req, 400, { error: 'invalid' });
  if (k !== await viewKey(orderId)) return json(req, 404, { error: 'not_found' });
  const o = await getOrder(orderId);
  if (!o) return json(req, 404, { error: 'not_found' });
  return json(req, 200, summary(o));
};

/* ---------- 가상계좌 입금 확인 (통보 · 정리에서 같이 씀) ----------
   이니시스 거래조회로 다시 확인 → waiting → paid (조건부라 한 번만) → 운영자 · 고객 메일 */
const depositOf = (q: Record<string, any>) => String(q.vacctInfo?.depositStatus ?? q.transactionStatus ?? '');
const markDeposit = async (o: Record<string, any>, q: Record<string, any>) => {
  const v = q.vacctInfo ?? {};
  const at = kstIso(v.depositDate, v.depositTime) ?? new Date().toISOString();
  const r = await api(`/rest/v1/shop_orders?id=eq.${encodeURIComponent(o.id)}&status=eq.waiting`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ status: 'paid', approved_at: at, updated_at: new Date().toISOString() }),
  });
  const rows = r.ok ? await r.json() : [];
  if (!rows.length) return false;   // 이미 처리됨
  const paid = rows[0];
  await Promise.all([
    notify(paid, '가상계좌 입금이 확인되었습니다. 발송을 준비해 주세요.'),
    mailCustomer(paid, 'deposit'),   // 고객: 입금 확인
  ]);
  return true;
};
/* 취소된 주문에 입금이 들어옴 (기한 지나 취소한 뒤 등) → 운영자에게 한 번 알림 (환불은 상점관리자에서) */
const lateDeposit = async (o: Record<string, any>) => {
  if (await mailMark(o.id, 'late_deposit', new Date().toISOString(), true)) {
    await notify(o, '이미 취소된 가상계좌 주문에 입금이 확인되었습니다. 고객에게 환불 계좌를 받아 이니시스 상점관리자에서 환불하거나, 주문을 다시 진행해 주세요.', '확인 필요');
  }
};

/* ---------- 이니시스 가상계좌 입금 통보 (r=noti) ----------
   PC: no_oid · no_tid(입금 거래번호) · 모바일: P_STATUS 02 + P_OID · P_TID. 보낸 내용은 믿지 않고 거래조회로 확인.
   'OK' 를 돌려주면 끝, 그 밖에는 이니시스가 다시 보냄 (확인이 안 될 때 일부러 OK 를 안 보냄) */
const handleNoti = async (req: Request) => {
  const OK = () => new Response('OK', { headers: { 'Content-Type': 'text/plain' } });
  const RETRY = () => new Response('FAIL', { status: 500, headers: { 'Content-Type': 'text/plain' } });
  const f = await readForm(req);
  const mobile = 'P_STATUS' in f;
  if (mobile && f.P_STATUS !== '02') return OK();   // 채번 · 승인 알림: 이미 결제창에서 처리
  const oid = String(mobile ? f.P_OID : f.no_oid ?? '');
  const mid = String(mobile ? f.P_MID : f.id_merchant ?? '');
  if (!ORDER_RE.test(oid) || (mid && mid !== PG_MID)) return OK();
  const o = await getOrder(oid);
  if (!o || !o.payment_key || !['waiting', 'canceled'].includes(o.status)) return OK();
  const q = await inquiry(o.payment_key);
  if (q.resultCode !== 'SUCCESS') { console.error('noti inquiry', oid, q.resultCode, q.resultMsg); return RETRY(); }
  if (q.oid && q.oid !== oid) return OK();
  if (depositOf(q) !== 'DEPOSIT_COMPLETED') return RETRY();   // 아직 조회에 안 나옴 → 이니시스가 다시 보낼 때 확인
  if (Number(q.vacctInfo?.depositAmount ?? q.price) < o.amount) {
    await notify(o, `가상계좌 입금액이 주문 금액보다 적습니다 (${q.vacctInfo?.depositAmount ?? q.price}). 확인해 주세요.`, '확인 필요');
    return OK();
  }
  if (o.status === 'waiting') await markDeposit(o, q);
  else await lateDeposit(o);
  return OK();
};

/* 입금 기한이 지난 가상계좌 주문 정리 (주문이 들어올 때마다 조금씩 · 기다리지 않음)
   입금됐으면 paid (통보를 놓친 경우) · 미입금이면 canceled + 고객에게 '기한 지나 취소' 메일 */
const sweepWaiting = async () => {
  const before = new Date(Date.now() - 86400e3).toISOString();
  const r = await api(`/rest/v1/shop_orders?status=eq.waiting&created_at=lt.${before}&select=*&order=created_at.asc&limit=10`);
  if (!r.ok) return;
  for (const o of await r.json()) {
    const due = Date.parse(o.pay_info?.virtualAccount?.dueDate ?? '');
    if (!o.payment_key || !Number.isFinite(due) || due + 10 * 60e3 > Date.now()) continue;
    const q = await inquiry(o.payment_key);
    if (q.resultCode !== 'SUCCESS') continue;
    const st = depositOf(q);
    if (st === 'DEPOSIT_COMPLETED') { await markDeposit(o, q); continue; }
    if (!['NON_DEPOSIT', 'DEPOSIT_CANCELED', 'CANCEL'].includes(st)) continue;
    await rpc('shop_order_release', { p_id: o.id, p_status: 'canceled', p_reason: 'vbank expired' });
    await patchOrder(o.id, { canceled_at: new Date().toISOString() });
    await mailCustomer({ ...o, status: 'canceled' }, 'canceled', { was: o, expired: true });
  }
};

/* ---------- 주문 취소 ---------- */
const isAdmin = async (uid: string) => {
  const r = await api(`/rest/v1/app_admins?select=user_id&user_id=eq.${encodeURIComponent(uid)}&limit=1`);
  return r.ok && (await r.json()).length > 0;
};
/* 입금이 끝난 가상계좌 주문: 돌려줄 환불 계좌가 필요해 자동으로 환불하지 않음 (관리자가 이니시스 상점관리자에서 환불) */
const vaPaid = (o: Record<string, any>) => o.status === 'paid' && !!o.pay_info?.virtualAccount;
/* 바로 취소할 수 있는지: 입금 대기 · (관리자 결제 확인 전 + 카드 · 간편결제) */
const instant = (o: Record<string, any>) => o.status === 'waiting' || (o.status === 'paid' && !o.confirmed_at && !vaPaid(o));

/* 이니시스 결제 취소 (전액 · 입금 전 가상계좌는 계좌 발급 취소) → 재고 되돌림 → canceled
   manual: 환불은 관리자가 이니시스 상점관리자에서 직접 (입금 끝난 가상계좌) */
const cancelNow = async (o: Record<string, any>, reason: string, manual = false) => {
  if (!manual) {
    if (!o.payment_key) return { error: 'state' };
    const r = await refund(o.payment_key, reason);
    // 입금 전 가상계좌: 발급 취소가 안 돼도 아직 입금이 없으면 주문만 취소 (나중에 입금되면 운영자에게 알림 · handleNoti)
    const unpaidVa = o.status === 'waiting' && r.status === 'NON_DEPOSIT';
    if (!r.ok && !unpaidVa) return { error: 'pg', code: r.code || null, message: r.message || null };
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
  if (!READY) return json(req, 503, { error: 'setup' });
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
      + (vaPaid(cur) ? ' (가상계좌 입금 주문 — 환불 계좌를 받아 이니시스 상점관리자에서 환불해 주세요)' : ''), '취소 요청');
    if (mailErr) console.error(mailErr);
    return json(req, 200, { ok: true, result: 'requested' });
  }
  const r = await cancelNow(cur, reason);
  if (r.error) {
    await patchOrder(orderId, { cancel_requested_at: null, cancel_reason: null });   // 되돌림 (결제는 그대로)
    console.error('cancel', orderId, JSON.stringify(r));
    return json(req, 502, r);
  }
  const [mailErr] = await Promise.all([
    notify({ ...cur, status: 'canceled' }, '고객이 주문을 취소했습니다. 결제가 취소(환불)되고 재고가 되돌아갔습니다.', '주문 취소'),
    mailCustomer({ ...cur, status: 'canceled' }, 'canceled', { was: cur }),
  ]);
  if (mailErr) console.error(mailErr);
  return json(req, 200, { ok: true, result: 'canceled' });
};

/* 관리자: 취소 요청 수락 · direct: 요청 없이 바로 취소 (품절 · 고객이 전화로 요청 등 · reason 필수) */
const handleCancelAccept = async (req: Request, b: Record<string, unknown>) => {
  const orderId = String(b.orderId ?? '');
  if (!ORDER_RE.test(orderId)) return json(req, 400, { error: 'invalid' });
  if (!READY) return json(req, 503, { error: 'setup' });
  const uid = await userIdOf(req);
  if (!uid || !(await isAdmin(uid))) return json(req, 403, { error: 'forbidden' });
  const o = await getOrder(orderId);
  if (!o) return json(req, 404, { error: 'not_found' });
  if (o.status === 'canceled') return json(req, 200, { ok: true, result: 'canceled' });
  if (!['paid', 'waiting'].includes(o.status)) return json(req, 409, { error: o.status === 'shipped' || o.status === 'delivered' ? 'shipped' : 'state' });
  const direct = b.direct === true && !o.cancel_requested_at;
  let cur = o;
  if (direct) {
    const reason = text(b.reason, 200);
    if (!reason) return json(req, 400, { error: 'invalid', fields: ['reason'] });
    const now = new Date().toISOString();
    const claim = await api(`/rest/v1/shop_orders?id=eq.${encodeURIComponent(orderId)}&status=eq.${o.status}&cancel_requested_at=is.null`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify({ cancel_requested_at: now, cancel_reason: reason, cancel_rejected_at: null, updated_at: now }),
    });
    const claimed = claim.ok ? await claim.json() : [];
    if (!claimed.length) return json(req, 409, { error: 'state' });
    cur = claimed[0];
  } else if (!o.cancel_requested_at) return json(req, 409, { error: 'no_request' });
  const manual = vaPaid(cur);
  const r = await cancelNow(cur, cur.cancel_reason || '고객 요청', manual);
  if (r.error) {
    if (direct) await patchOrder(orderId, { cancel_requested_at: null, cancel_reason: null });   // 되돌림 (결제는 그대로)
    console.error('cancel_accept', orderId, JSON.stringify(r));
    return json(req, 502, r);
  }
  await mailCustomer({ ...cur, status: 'canceled' }, 'canceled', { was: cur });
  return json(req, 200, { ok: true, result: 'canceled', manualRefund: manual });
};

/* ---------- 관리자: 발송 처리 · 송장 고치기 ----------
   결제 완료(paid) → 택배사 · 송장번호 저장 + 배송 중(shipped) + 고객에게 발송 안내 메일
   배송 중 · 배송 완료 → 택배사 · 송장번호만 고침 (notify 면 고객에게 바뀐 송장으로 다시 알림)
   취소 요청이 걸린 주문은 발송하지 않음 (먼저 수락하거나 거부) */
const handleShip = async (req: Request, b: Record<string, unknown>) => {
  const orderId = String(b.orderId ?? '');
  const courier = String(b.courier ?? '');
  const no = String(b.trackingNo ?? '').replace(/\s+/g, '');
  if (!ORDER_RE.test(orderId)) return json(req, 400, { error: 'invalid' });
  const bad: string[] = [];
  if (!COURIERS[courier]) bad.push('courier');
  if (no ? !TRACK_RE.test(no) : courier !== 'direct') bad.push('trackingNo');   // 직접 배송만 송장 없이
  if (bad.length) return json(req, 400, { error: 'invalid', fields: bad });
  const uid = await userIdOf(req);
  if (!uid || !(await isAdmin(uid))) return json(req, 403, { error: 'forbidden' });
  const o = await getOrder(orderId);
  if (!o) return json(req, 404, { error: 'not_found' });
  const now = new Date().toISOString();
  let cond: string;
  let data: Record<string, unknown>;
  let edit = false;
  if (o.status === 'paid') {
    if (o.cancel_requested_at) return json(req, 409, { error: 'cancel_requested' });
    cond = `status=eq.paid&cancel_requested_at=is.null`;
    data = { status: 'shipped', courier, tracking_no: no || null, shipped_at: now, confirmed_at: o.confirmed_at ?? now };
  } else if (o.status === 'shipped' || o.status === 'delivered') {
    edit = true;
    cond = `status=in.(shipped,delivered)`;
    data = { courier, tracking_no: no || null, shipped_at: o.shipped_at ?? now };
  } else {
    return json(req, 409, { error: 'state', status: o.status });
  }
  const r = await api(`/rest/v1/shop_orders?id=eq.${encodeURIComponent(orderId)}&${cond}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ ...data, updated_at: now }),
  });
  const rows = r.ok ? await r.json() : [];
  if (!r.ok) console.error('ship', r.status, JSON.stringify(rows).slice(0, 300));
  if (!rows.length) return json(req, 409, { error: 'state' });   // 그 사이 상태가 바뀜 → 다시 읽게
  const cur = rows[0];
  const changed = o.courier !== courier || (o.tracking_no ?? '') !== no;
  const sentBefore = !!o.mail_log?.shipped;   // '발송 전으로 되돌리기' 뒤 다시 발송: 송장이 바뀌었을 때만 다시 알림
  const mail = !edit && !sentBefore ? await mailCustomer(cur, 'shipped')
    : changed && (b.notify === true || !edit) ? await mailCustomer(cur, 'shipped', { force: true, edit: true }) : 'none';
  return json(req, 200, { ok: true, status: cur.status, courier: cur.courier, trackingNo: cur.tracking_no, mail });
};

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (url.searchParams.get('pg') === 'inicis') {
    const r = url.searchParams.get('r');
    if (r === 'noti') {
      if (req.method !== 'POST') return new Response('method', { status: 405 });
      try { return await handleNoti(req); } catch (e) { console.error('noti', e); return new Response('FAIL', { status: 500 }); }
    }
    if (r === 'std' || r === 'mob') {
      const site = siteOf(url.searchParams.get('o'));
      if (req.method !== 'POST' && r === 'std') return go(`${site}/checkout/`);
      try { return await handleReturn(req, url, r); } catch (e) {
        console.error('return', r, e);
        return goFail(site, null, String(url.searchParams.get('oid') ?? '').slice(0, 64), 'server');
      }
    }
    return new Response('not found', { status: 404 });
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method' });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json(req, 400, { error: 'invalid' }); }
  try {
    if (b.action === 'config') return json(req, READY ? 200 : 503, READY ? { ok: true, test: TEST, stdJs: INI.stdJs } : { error: 'setup' });   // 결제 화면을 열 때
    if (b.action === 'create') return await handleCreate(req, b);
    if (b.action === 'summary') return await handleSummary(req, b);
    if (b.action === 'cancel') return await handleCancel(req, b);
    if (b.action === 'cancel_accept') return await handleCancelAccept(req, b);
    if (b.action === 'ship') return await handleShip(req, b);
    return json(req, 400, { error: 'invalid' });
  } catch (e) {
    console.error(e);
    return json(req, 500, { error: 'server' });
  }
});
