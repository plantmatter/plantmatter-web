// PLANT MATTER — 주문 · 결제 승인 (Supabase Edge Function 'shop-payment') · 결제대행: KG이니시스 INIpay PRO (PC · 모바일 같은 결제창)
// 사이트의 결제 화면(/checkout/) · 결과 화면(/checkout/success/) · 마이페이지 · 관리자가 부릅니다. 표: supabase/web10_orders.sql
// 이니시스 연동 문서: https://manual.inicis.com/pay/pro.html · 취소: https://manual.inicis.com/pay/cancel.html · 입금통보: https://manual.inicis.com/pay/etc-noti.html
//
//   action=create  : 주문 버튼 — 서버가 DB 의 가격·재고로 금액을 다시 계산하고 주문번호 발급 → 'pending' 저장
//                    회원은 적립금(points)을 1원 단위로 사용 (supabase/web30) — 잔액 · 결제 금액까지만 · 남는 결제 금액이 1~999원이면 거절(points_min)
//                    적립금으로 전부 내면(남는 금액 0원) 결제창 없이 바로 재고 · 적립금을 잡고 결제 완료(paid · 결제 수단 '적립금')
//                    → 이니시스 결제창에 넘길 값(P_*)과 위변조 방지 해시(P_CHKFAKE)를 서버가 만들어 돌려줌 (HashKey 는 서버에만)
//   ?hook=next     : 결제창 인증이 끝나면 이니시스가 손님 브라우저로 여기에 POST (P_NEXT_URL)
//                    → 금액 · 주문 확인 → 재고 잡기(shop_order_reserve) → 이니시스 승인 요청(payAppl.ini)
//                    → 성공: paid (가상계좌는 입금 전까지 waiting) → 사이트 /checkout/success/ 로 보냄
//                    → 실패: 재고 되돌림(shop_order_release) → /checkout/fail/ 로 보냄 · 승인 뒤 저장 실패면 망취소
//   ?hook=noti     : 가상계좌 입금통보 (P_NOTI_URL · 이니시스 서버 IP 에서만 받음) → paid · 운영자에게 메일 · "OK" 응답
//   action=status  : 결과 화면이 주문 요약을 다시 읽음 (주문할 때 받은 viewKey 가 맞을 때만)
//   action=lookup  : 비회원 주문 조회 (사이트 /order/) — 주문번호 + 주문할 때 쓴 이메일 또는 휴대폰 번호가 맞으면 주문 내용 (사장님 지시 2026-12)
//   action=cancel  : 회원이 마이페이지에서 주문 취소 (네이버 주문처럼 · supabase/web22_order_cancel.sql)
//                    비회원 주문은 로그인 대신 주문번호 + 주문 이메일 또는 휴대폰 번호로 (주문 조회 /order/)
//                    관리자 결제 확인 전 → 바로 취소 (이니시스 결제 취소 = 환불 → 재고 되돌림 → canceled)
//                    관리자 결제 확인 후 · 입금 끝난 가상계좌(환불 계좌 필요) → '취소 요청'만 저장 → 관리자가 수락해야 취소
//                    배송 중 · 배송 완료 → 취소할 수 없음
//   action=cancel_accept : 관리자가 취소 요청 수락 → 위와 같이 취소 (거부 · 결제 확인은 관리자 화면이 표에 바로 저장)
//   action=admin_cancel  : 관리자가 주문 내역에서 직접 취소 (사장님 지시 2026-12) — 입금 대기 · 결제 완료(발송 전)만
//                          결제 취소(환불) → 재고 · 적립금 되돌림 → canceled → 고객 메일 · 입금된 가상계좌는 환불을 이니시스에서 직접
//   action=ship    : 관리자 '배송 중으로 변경' — 택배사 · 송장번호 저장 → 배송 중(shipped) → 고객에게 발송 안내 메일 (supabase/web23_order_tracking.sql)
//                    송장번호는 비워 두고 나중에 넣어도 됨 (사장님 지시 2026-12-17) — 그때 처음으로 발송 안내 메일
//                    자동 배송 추적(택배사 API)은 하지 않음 — 고객 화면에는 택배사 · 송장번호 · 택배사 배송 조회 링크만 (사장님 지시 2026-12-17)
//                    이미 발송한 주문이면 송장만 고침 (notify 면 고객에게 다시 알림)
//   에스크로 (사장님 지시 2026-12-31 '시안 B' · supabase/web48_escrow.sql · manual.inicis.com/pay/escrow_pro.html) — 계좌이체 · 가상계좌만 · 카드는 안 됨 · 방문 수령도 됨 (2026-12-31)
//     create 에 escrow: true → 결제창 P_RESERVED 에 useescrow=Y · 주문 escrow = true
//     ship 에서 송장번호를 넣으면(직접 배송은 바로) 이니시스에 배송 등록 · 고치면 변경 등록 — 실패해도 배송 중 변경은 그대로 두고 관리자에게 알림 · action=escrow_dlv 로 다시 등록
//     action=escrow_confirm : 손님 [구매 확정] → 이니시스 구매 결정 창 값 · 끝나면 …/shop-payment/escrow-pc · escrow-m 로 돌아옴 (손님 브라우저를 거친 값이라 '손님이 고름'으로만 기록)
//     …/shop-payment/escrow-noti : 이니시스 에스크로 상태 변경 통보 (이 주소를 이니시스 영업 담당자가 등록 · 이니시스 서버 IP 에서만) → 확정된 상태로 저장 · 구매 거절이면 운영자 메일
//   action=restock_sub · restock_state · restock_unsub · restock_send : 재입고 알림 (supabase/web36_restock.sql · 아래 '재입고 알림')
//
// ▸ 고객 메일 (주문자 이메일로, 주문할 때 고른 언어 ko · en · ja): 주문 완료 · 입금 안내(가상계좌) · 입금 확인 · 발송 · 취소
//   결제가 끝난 메일(주문 완료 · 입금 확인)은 구매 영수증 칸을 함께 (receiptBlock · 사장님 지시 2026-12-14) — 판매자 · 결제 일시 · 결제 수단 · 승인 번호 · 품목 · 합계 · 면세/과세 · 카드 매출전표 링크
// ▸ 면세 (2026-12-15 · web38): 식물은 면세 · 제품은 과세 → 주문에 면세 · 과세 · 부가세 금액 저장 · 이니시스로는 INICIS_TAX_SPLIT=1 일 때만 P_TAX · P_TAXFREE
//   보낸 기록은 shop_orders.mail_log (같은 메일을 두 번 보내지 않음 · 실패하면 '<종류>_error' 에 이유)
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
const SHIPPING = { fee: 4500, freeOver: 50000 as number | null };   // shop.js 의 shippingFee · freeShippingOver 와 같게
/* 정식 오픈 전 결제 막기 (사장님 지시 2026-12-31 '정식 오픈 전에는 결제는 불가능하게') — 사이트 assets/js/shop.js 의 config.payOpen 과 같게
   false 면 새 주문을 만들지 않고(create → 503 closed), 이미 띄워 둔 결제창의 승인도 하지 않음(hook=next → 돈이 빠지지 않음) · 결제 테스트 상품(pm-test-…)만 든 주문은 그대로
   가상계좌 입금통보 · 주문 조회 · 취소 · 발송 · 재입고 알림은 막지 않음. 오픈할 때 true 로 바꾸고 다시 배포 */
const PAY_OPEN = false;
/* 에스크로도 정식 오픈 때 결제와 함께 엶 (사장님 지시 2026-12-31 '우선 보이게 해두고 막아만 두자' · 사이트 shop.js config.escrowOpen 과 같게) — 테스트 상품은 시험할 수 있게 열림 */
const ESCROW_OPEN = false;
const payClosed = (ids: string[]) => !PAY_OPEN && ids.some((id) => !/^pm-test/.test(id));
const MAX_LINES = 20;
const MAX_QTY = 99;
const CREATE_PER_HOUR = 30;   // 같은 곳(IP)에서 1시간에 만들 수 있는 주문 수
const PENDING_KEEP_HOURS = 48;   // 결제창까지 가지 않은 주문은 이 시간이 지나면 지움
const VBANK_DAYS = 3;   // 가상계좌 입금 기한 (일)
const MIN_PAY = 1000;   // 결제창으로 낼 수 있는 최소 금액 — 적립금을 쓰고 남은 금액이 1~999원이면 받지 않음 (0원은 적립금 전액 결제)
const FN_URL = 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/shop-payment';   // 이니시스가 부르는 이 함수의 주소
const SITES: Record<string, string> = { pc: 'https://plantmatter.kr', m: 'https://m.plantmatter.kr' };   // 결제가 끝나면 돌아갈 사이트
const IDC = new Set(['fc', 'ks', 'stg']);   // 이니시스 IDC 센터 코드 (승인 주소 https://{P_IDCNAME}paypro.inicis.com)
const NOTI_IPS = new Set(['203.238.37.15', '183.109.71.153']);   // 이니시스 노티 서버 (manual.inicis.com/pay/etc-noti.html)
/* 고객 메일 아래 사업자 정보 · 답장 받을 주소 — 사이트 assets/js/layout.js 의 BIZ 와 같게 */
const BIZ_ZIP = '16865';   // 사업장 우편번호 (에스크로 배송 등록의 보내는 곳)
const BIZ = {
  name: '플랜트매터 (PLANT MATTER)', ceo: '이성범', bizNo: '740-10-03079', mailOrderNo: '제2026-용인수지-3916호',
  addr: '경기도 용인시 수지구 용구대로2771번길 66, 상가동 지하1층 B04호 (죽전동, 용인수지벽산타운2단지)', phone: '010-8746-3917', hours: '평일 10:00 - 18:00',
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
/* 이니시스 에스크로 배송 등록의 택배사 코드 (manual.inicis.com/assets/code.html '택배사코드') — 목록에 없는 택배사 · 직접 배송은 9999 기타택배 */
const ESC_COURIERS: Record<string, string> = { cj: 'korex', epost: 'EPOST', hanjin: 'hanjin', lotte: 'hyundai', logen: 'kgb', kdexp: 'kdexp' };
/* 이니시스 에스크로 상태 변경 통보 cl_status → [저장할 상태, 순서] (늦게 온 앞 단계 통보가 뒤 단계를 덮지 않게) */
const ESC_STATES: Record<string, [string, number]> = {
  2: ['dlv', 1], 4: ['deny', 2], 3: ['confirm', 3], 31: ['auto', 3], 32: ['forced', 3], 10: ['dncf', 4], 8: ['cancel', 5],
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
const MID = (Deno.env.get('INICIS_MID') ?? '').trim() || 'INIpayTest';
const TEST = MID === 'INIpayTest';
const HASHKEY = (Deno.env.get('INICIS_HASHKEY') ?? '').trim() || (TEST ? '3CB8183A4BE283555ACC8363C0360223' : '');   // 테스트 키는 이니시스 결제데모(manual.inicis.com/pay/demo/proDemo.php)의 해시로 확인
const APIKEY = (Deno.env.get('INICIS_API_KEY') ?? '').trim();
/* 면세 (사장님 지시 2026-12-15 · supabase/web38_tax_free.sql) — 식물(미가공 농산물)은 면세 · 화분 등 제품은 과세
   상품 tax_free 가 비어 있으면 식물(category)이면 면세. 배송비 · 적립금은 상품 금액 비율대로 나눔 (SHIP_TAX 로 바꿀 수 있음 · 세무사 확인)
   이니시스에 면세 금액(P_TAXFREE) · 부가세(P_TAX)를 넘기는 것은 '부가세 업체정함' 계약 뒤에만 → Supabase 비밀값 INICIS_TAX_SPLIT=1 */
const TAX_SPLIT = (Deno.env.get('INICIS_TAX_SPLIT') ?? '').trim() === '1';
/* 구매 영수증 메일의 '(부가세 포함 ₩ …)' — 간이과세자라 1/11 금액이 실제 부가세가 아니어서 숨겨 둠 (사장님 지시 2026-12-31)
   다시 보이게 하려면 Supabase 비밀값 RECEIPT_VAT=1 (일반과세자로 바뀌었을 때 등 · 파일은 고치지 않아도 됨) */
const RECEIPT_VAT = (Deno.env.get('RECEIPT_VAT') ?? '').trim() === '1';
const SHIP_TAX: 'follow' | 'taxable' = 'follow';   // follow = 배송비도 상품 비율대로 면세 · 과세 · taxable = 배송비는 모두 과세
const taxFreeOf = (p: Record<string, unknown> | null | undefined) => (p?.tax_free == null ? Boolean(p?.category) : p.tax_free === true);
const taxSplit = (items: { price: number; qty: number; tax_free?: boolean }[], amount: number, shipping = 0) => {
  const tf = items.filter((i) => i.tax_free).reduce((t, i) => t + i.price * i.qty, 0);
  const all = items.reduce((t, i) => t + i.price * i.qty, 0);
  // 결제 금액(상품 + 배송비 − 적립금)을 비율대로 나눔 — follow: 상품 금액 비율 · taxable: 배송비는 과세 쪽에 더해 비율 계산
  const base = all + (SHIP_TAX === 'taxable' ? shipping : 0);
  const taxFree = amount <= 0 || base <= 0 ? 0 : Math.min(amount, Math.round(amount * tf / base));
  const taxable = amount - taxFree;
  const vat = Math.round(taxable / 11);   // 과세 금액(부가세 포함)의 1/11
  return { taxFree, taxable, vat };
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
  if (payClosed([...want.keys()])) return json(req, 503, { error: 'closed' });   // 정식 오픈 전
  // 주문자 · 받는 분
  const buyerIn = (b.buyer ?? {}) as Record<string, unknown>;
  const shipIn = (b.ship ?? {}) as Record<string, unknown>;
  const buyer = { name: text(buyerIn.name, 40), email: text(buyerIn.email, 120), phone: digits(buyerIn.phone).slice(0, 11) };
  // 수령 방법: 택배 배송(ship) · 방문 수령(pickup — 주소 없음 · 배송비 0원 · 사장님 지시 2026-12-14)
  const delivery = b.delivery === 'pickup' ? 'pickup' : 'ship';
  const pickup = delivery === 'pickup';
  const ship = {
    name: text(shipIn.name, 40), phone: digits(shipIn.phone).slice(0, 11), zip: pickup ? '' : digits(shipIn.zip).slice(0, 5),
    addr: pickup ? '' : text(shipIn.addr, 200), addr2: pickup ? '' : text(shipIn.addr2, 100), memo: text(shipIn.memo, 200),
  };
  const bad: string[] = [];
  if (!buyer.name) bad.push('buyerName');
  if (!EMAIL_RE.test(buyer.email)) bad.push('buyerEmail');
  if (!/^01\d{8,9}$/.test(buyer.phone)) bad.push('buyerPhone');
  if (!ship.name) bad.push('recvName');
  if (!/^0\d{8,10}$/.test(ship.phone)) bad.push('recvPhone');
  if (!pickup && !/^\d{5}$/.test(ship.zip)) bad.push('zip');
  if (!pickup && !ship.addr) bad.push('addr');
  if (bad.length) return json(req, 400, { error: 'invalid', fields: bad });

  const pointsIn = b.points == null || b.points === '' ? 0 : Number(b.points);
  if (!Number.isInteger(pointsIn) || pointsIn < 0 || pointsIn > 100_000_000) return json(req, 400, { error: 'invalid', fields: ['points'] });
  const methodIn = String(b.method ?? 'CARD');
  const payType = ['CARD', 'BANK', 'VBANK'].includes(methodIn) ? methodIn : 'CARD';
  const site = b.site === 'm' ? 'm' : 'pc';
  /* 에스크로: 계좌이체 · 가상계좌 + 택배 배송만 — 고른 손님을 말없이 일반 결제로 바꾸지 않고 거절 */
  const escrow = b.escrow === true;
  if (escrow && !ESCROW_OPEN && [...want.keys()].some((id) => !/^pm-test/.test(id))) return json(req, 503, { error: 'escrow_closed' });   // 정식 오픈 전
  if (escrow && payType === 'CARD') return json(req, 400, { error: 'escrow' });
  if (!HASHKEY) return json(req, 503, { error: 'setup' });

  const ipHash = await ipHashOf(req);
  if (ipHash) {
    const since = new Date(Date.now() - 3600e3).toISOString();
    const r = await api(`/rest/v1/shop_orders?select=id&ip_hash=eq.${ipHash}&created_at=gte.${since}&limit=${CREATE_PER_HOUR}`);
    if (r.ok && (await r.json()).length >= CREATE_PER_HOUR) return json(req, 429, { error: 'rate' });
  }

  // DB 의 지금 가격 · 재고로 다시 계산
  const ids = [...want.keys()];
  const pr = await api(`/rest/v1/shop_products?select=id,name,code,price,status,stock,preorder_ship,preorder_until,tax_free,category&id=in.(${ids.map(encodeURIComponent).join(',')})`);
  if (!pr.ok) return json(req, 500, { error: 'server' });
  const prods = new Map<string, Record<string, unknown>>((await pr.json()).map((p: Record<string, unknown>) => [p.id as string, p]));
  const items: { id: string; name: string; price: number; qty: number; tax_free: boolean }[] = [];
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);   // 한국 날짜
  let preCount = 0;
  let shipFrom = '';   // 프리오더 발송 예정일 (상품 중 가장 늦은 날)
  for (const [id, qty] of want) {
    const p = prods.get(id);
    const price = Number(p?.price);
    const pre = p && typeof p.preorder_ship === 'string' ? p.preorder_ship as string : '';
    const closed = !!pre && typeof p?.preorder_until === 'string' && (p.preorder_until as string) < today;   // 프리오더 마감
    if (!p || p.status !== 'available' || !Number.isInteger(price) || price <= 0 || (p.stock != null && Number(p.stock) < qty) || closed) {
      return json(req, 409, { error: 'soldout', id, stock: p && p.stock != null ? Number(p.stock) : null, ...(closed ? { closed: true } : {}) });
    }
    if (pre) { preCount += 1; if (pre > shipFrom) shipFrom = pre; }
    const nm = (p.name ?? {}) as Record<string, string>;
    items.push({ id, name: (codeTag(p) + String(nm.ko || nm.en || id)).slice(0, 80), price, qty, tax_free: taxFreeOf(p) });
  }
  // 프리오더 상품은 일반 상품과 따로 주문 · 발송 예정일에 동의해야 함 (전자상거래법 제15조 ① 공급 시기 약정)
  if (preCount && preCount !== items.length) return json(req, 400, { error: 'preorder_mix' });
  const preorder = preCount > 0;
  if (preorder && b.preorderAgree !== true) return json(req, 400, { error: 'invalid', fields: ['preorderAgree'] });
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const shipping = pickup ? 0 : SHIPPING.fee > 0 && !(SHIPPING.freeOver != null && subtotal >= SHIPPING.freeOver) ? SHIPPING.fee : 0;
  const total = subtotal + shipping;
  // 적립금 (회원만 · 잔액은 재고를 잡을 때 DB 가 한 번 더 확인하고 뺌 — shop_order_reserve)
  const uid = await userIdOf(req);
  let points = 0;
  if (pointsIn > 0) {
    if (!uid) return json(req, 401, { error: 'login' });
    const br = await rpc('shop_points_balance', { p_user: uid });
    const balance = br.ok ? Number(await br.json()) : NaN;
    if (!Number.isFinite(balance)) return json(req, 500, { error: 'server' });
    if (pointsIn > balance || pointsIn > total) return json(req, 409, { error: 'points', balance, max: Math.min(balance, total) });
    points = pointsIn;
  }
  const amount = total - points;   // 실제 결제 금액 (결제창 · 영수증 · 환불 금액)
  const tax = taxSplit(items, amount, shipping);   // 면세 · 과세(부가세 포함) · 부가세 (web38)
  if (amount > 0 && amount < MIN_PAY) return json(req, 400, { error: 'points_min', min: MIN_PAY, total });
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
      id, user_id: uid, status: 'pending', test: TEST, order_name: orderName,
      amount, subtotal, shipping, points_used: points, items, buyer, ship, lang: text(b.lang, 5) || null, ip_hash: ipHash, view_key: viewKey,
      amount_tax_free: tax.taxFree, amount_taxable: tax.taxable, vat: tax.vat,
      delivery, preorder, ship_from: preorder ? shipFrom : null,
      ...(escrow && amount > 0 ? { escrow: true } : {}),   // web48 · 적립금으로 전부 내면(0원) 맡겨 둘 돈이 없음
    }),
  });
  if (!ins.ok) { console.error('insert', ins.status, await ins.text()); return json(req, 500, { error: 'server' }); }

  // 오래된 미결제 주문 정리 (기다리지 않음)
  api(`/rest/v1/shop_orders?status=eq.pending&created_at=lt.${new Date(Date.now() - PENDING_KEEP_HOURS * 3600e3).toISOString()}`, { method: 'DELETE' }).catch(() => {});

  // 입금 기한이 지난 가상계좌 주문 정리 → 재고 되돌림 (기다리지 않음)
  releaseExpired().catch((e) => console.error('expired', e));

  // 적립금으로 전부 냄 → 결제창 없이 바로: 재고 · 적립금 잡기 → 결제 완료
  if (amount === 0) {
    const rr = await rpc('shop_order_reserve', { p_id: id });
    if (!rr.ok) {
      const msg = await rr.text();
      const sold = /soldout:([a-z0-9-]+)/.exec(msg);
      await rpc('shop_order_release', { p_id: id, p_status: 'failed', p_reason: sold ? `soldout ${sold[1]}` : msg.slice(0, 200) });
      if (sold) return json(req, 409, { error: 'soldout', id: sold[1], stock: null });
      if (/points_short/.test(msg)) return json(req, 409, { error: 'points' });
      console.error('reserve (points)', id, msg.slice(0, 300));
      return json(req, 500, { error: 'server' });
    }
    const upd = { status: 'paid', method: '적립금', approved_at: new Date().toISOString(), pay_info: { type: 'POINTS' } };
    const sr = await patchOrder(id, upd);
    if (!sr.ok) {
      console.error('save (points)', id, sr.status, await sr.text());
      await rpc('shop_order_release', { p_id: id, p_status: 'failed', p_reason: 'save failed (points)' });
      return json(req, 500, { error: 'server' });
    }
    const saved = (await getOrder(id)) ?? { id, status: 'paid', test: TEST, order_name: orderName, amount, subtotal, shipping, points_used: points, items, buyer, ship, delivery, preorder, ship_from: preorder ? shipFrom : null, user_id: uid, created_at: new Date().toISOString(), ...upd };
    const [mailErr] = await Promise.all([
      notify(saved, '새 주문이 적립금으로 결제되었습니다.'),
      mailCustomer(saved, 'paid'),   // 고객: 주문 완료
    ]);
    if (mailErr) { console.error(mailErr); await patchOrder(id, { email_error: mailErr }); }
    return json(req, 200, { ok: true, orderId: id, orderName, amount, subtotal, shipping, points, delivery, preorder, shipFrom: preorder ? shipFrom : null, test: TEST, viewKey, paid: true });
  }

  // 이니시스 결제창 값 (INIpay PRO · manual.inicis.com/pay/pro.html) — P_DEVICE_TYPE · P_CLOSE_URL · P_LANG 은 사이트가 붙임
  const ts = String(Date.now());
  const due = new Date(Date.now() + VBANK_DAYS * 86400e3);
  const pay: Record<string, string> = {
    P_MID: MID, P_OID: id, P_AMT: String(amount), P_PAY_TYPE: payType, P_IDCCODE: 'Y',
    P_GOODS: cutBytes(orderName, 80), P_UNAME: cutBytes(buyer.name, 30),
    P_NEXT_URL: `${FN_URL}?hook=next`, P_NOTI_URL: `${FN_URL}?hook=noti`, P_CHARSET: 'UTF-8',
    P_TIMESTAMP: ts, P_CHKFAKE: await sha512b64(`${amount}${id}${ts}${HASHKEY}`),
    P_NOTI: site,   // 결과가 돌아올 사이트 (pc · m)
    ...(TAX_SPLIT ? { P_TAX: String(tax.vat), P_TAXFREE: String(tax.taxFree) } : {}),   // 이니시스 '부가세 업체정함' 계약 뒤에만 (INICIS_TAX_SPLIT=1)
    P_RESERVED: JSON.stringify({ ...(escrow ? { useescrow: 'Y' } : {}), email: buyer.email, phonenum: buyer.phone,
      ...(payType === 'VBANK' ? { vbank_dt: kstStamp(due).slice(0, 8), vbank_tm: '2359' } : {}) }),
  };
  return json(req, 200, { ok: true, orderId: id, orderName, amount, subtotal, shipping, points, delivery, preorder, shipFrom: preorder ? shipFrom : null, test: TEST, viewKey, pay });
};

/* 입금 기한이 지난 가상계좌 주문 → 취소 · 재고 되돌림 (주문을 만들 때마다 한 번씩 확인) */
const releaseExpired = async () => {
  const r = await api(`/rest/v1/shop_orders?select=*&status=eq.waiting&pay_info->virtualAccount->>dueDate=lt.${new Date(Date.now() - 3600e3).toISOString()}&limit=20`);
  if (!r.ok) return;
  for (const row of await r.json()) {
    const o = await getOrder(row.id);   // 그 사이 입금되었으면 건너뜀
    if (!o || o.status !== 'waiting') continue;
    const rr = await rpc('shop_order_release', { p_id: o.id, p_status: 'canceled', p_reason: 'vbank expired' });
    if (!rr.ok) { console.error('expired release', o.id, rr.status); continue; }
    await patchOrder(o.id, { canceled_at: new Date().toISOString() });
    await mailCustomer({ ...o, status: 'canceled' }, 'canceled', { was: o, expired: true });   // 고객: 기한이 지나 자동 취소
  }
};

/* 결과 화면에 보여 줄 주문 요약 (개인정보는 받는 분 정도만) */
const summary = (o: Record<string, any>) => ({
  ok: true, orderId: o.id, status: o.status, test: o.test, orderName: o.order_name, amount: o.amount, pointsUsed: o.points_used ?? 0,
  method: o.method, receiptUrl: o.receipt_url, virtualAccount: o.pay_info?.virtualAccount ?? null,
  ship: o.ship ? { name: o.ship.name, phone: o.ship.phone, zip: o.ship.zip, addr: o.ship.addr, addr2: o.ship.addr2 } : null,
  delivery: o.delivery ?? 'ship', preorder: !!o.preorder, shipFrom: o.ship_from ?? null, escrow: !!o.escrow,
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
    ...(o.escrow ? [['에스크로', `에스크로 결제 — ${o.delivery === 'pickup' ? '매장에서 드린 뒤 [수령 완료로 표시]를 누르면' : '송장번호를 넣으면'} 이니시스에 배송 등록되고, 고객이 구매 확정한 뒤 정산됩니다.`] as [string, string]] : []),
    ['결제 금액', won(o.amount) + (o.shipping ? ` (배송비 ${won(o.shipping)} 포함)` : '')],
    ...(o.points_used ? [['적립금 사용', `${won(o.points_used)} (상품 + 배송비 ${won((o.subtotal ?? 0) + (o.shipping ?? 0))} 중)`] as [string, string]] : []),
    ['상품', (o.items ?? []).map((i: any) => `${i.name} × ${i.qty}  ${won(i.price * i.qty)}`).join('\n')],
    ['주문자', `${o.buyer?.name ?? ''} · ${o.buyer?.phone ?? ''}\n${o.buyer?.email ?? ''}`],
    ...(o.preorder ? [['프리오더', `발송 예정 ${dateText(o.ship_from, 'ko')}부터 순차 발송`] as [string, string]] : []),
    ['수령 방법', o.delivery === 'pickup' ? '방문 수령 (배송비 없음)' : '택배 배송'],
    [o.delivery === 'pickup' ? '수령인' : '받는 분', `${o.ship?.name ?? ''} · ${o.ship?.phone ?? ''}`],
    ...(o.delivery === 'pickup' ? [] : [['주소', `(${o.ship?.zip ?? ''}) ${o.ship?.addr ?? ''} ${o.ship?.addr2 ?? ''}`.trim()] as [string, string]]),
    ...(o.ship?.memo ? [[o.delivery === 'pickup' ? '요청 사항' : '배송 메모', o.ship.memo] as [string, string]] : []),
    ...(va ? [['입금 계좌', `${va.bank} ${va.accountNumber} (기한 ${va.dueDate ? kst(new Date(va.dueDate)) : '-'})`] as [string, string]] : []),
    ...(o.cancel_reason ? [['취소 사유', o.cancel_reason] as [string, string]] : []),
    ['회원', o.user_id ? '회원 주문' : '비회원 주문'],
    ['주문 시각', kst(new Date(o.created_at))],
  ];
  const html = `<div style="font-family:-apple-system,'Apple SD Gothic Neo','Noto Sans KR',sans-serif;color:#171717;font-size:14px;line-height:1.7">
<p style="margin:0 0 16px;font-size:16px">${esc(headline)}</p>
<table style="border-collapse:collapse;width:100%;max-width:640px">${rows.map(([k, v]) =>
    `<tr><th style="text-align:left;vertical-align:top;width:120px;padding:10px 12px 10px 0;border-top:1px solid #e8e8e8;color:#777;font-weight:400">${esc(k)}</th><td style="padding:10px 0;border-top:1px solid #e8e8e8;white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}</table>
<p style="margin:16px 0 0;color:#777;font-size:12px">마이페이지 › 관리자 › 주문 관리(plantmatter.kr/account/#sales)에서도 볼 수 있습니다.${o.test ? ' 테스트 키로 받은 주문이라 실제 결제·재고 변화는 없습니다.' : ''}</p></div>`;
  const kinds = [o.preorder ? '프리오더' : '', o.delivery === 'pickup' ? '방문 수령' : ''].filter(Boolean).join(' · ');
  const subject = `${o.test ? '[테스트] ' : ''}[${tag ?? (o.status === 'waiting' ? '입금 대기' : '주문')}${kinds ? ` · ${kinds}` : ''}] ${o.order_name} · ${won(o.amount)}`;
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
    paid_l_pickup: '{name}님, PLANT MATTER에서 주문해 주셔서 감사합니다. 결제가 완료되었습니다. 방문 수령 준비가 되면 연락드려 방문 일정을 정하겠습니다.',
    deposit_l_pickup: '{name}님, 입금이 확인되어 결제가 완료되었습니다. 방문 수령 준비가 되면 연락드려 방문 일정을 정하겠습니다.',
    pre_note: '프리오더 주문으로, 상품은 {date}부터 순차적으로 준비됩니다.',
    preorder: '프리오더', preShip: '{date}부터 순차 발송', delivery: '수령 방법', viaShip: '택배 배송', viaPickup: '방문 수령', pickupAt: '방문 장소', pickupNote: '방문 일정은 결제 확인 후 연락드려 정합니다.', recvPickup: '수령인', memoPickup: '요청 사항',
    orderId: '주문번호', date: '주문 일시', items: '상품', shipFee: '배송비', free: '무료', total: '결제 금액', method: '결제 수단', points: '적립금 사용', pointsBack: '돌려드린 적립금',
    vaBank: '입금 계좌', vaHolder: '예금주', vaDue: '입금 기한', courier: '택배사', trackNo: '송장번호', recv: '받는 분', addr: '배송지', memo: '배송 메모',
    escrow: '구매안전서비스', escrowOn: '에스크로 (KG이니시스)', escrowNote: '에스크로로 결제하신 주문입니다. 상품을 받으신 뒤 주문 내역에서 구매 확정을 눌러 주세요.',
    reason: '취소 사유', btnTrack: '배송 조회', btnOrders: '주문 내역 보기', btnLookup: '주문 조회', btnReceipt: '영수증 보기',
    contact: '문의', bizNo: '사업자등록번호', ceo: '대표자', mailOrder: '통신판매업신고',
    auto: '이 메일은 주문 안내를 위해 보내 드렸습니다. 답장하시면 PLANT MATTER로 전달됩니다.',
    receipt: '구매 영수증', paidAt: '결제 일시', unit: '단가', qty: '수량', amount: '금액', subtotal: '상품 금액', seller: '판매자', addrLbl: '주소', tel: '연락처',
    lump: '일시불', months: '{n}개월', checkCard: '체크카드', applNo: '승인 번호', cashReceipt: '현금영수증', cashPersonal: '소득공제용 발급', cashBiz: '지출증빙용 발급',
    receiptNote: '이 메일은 구매 영수증으로 보관하실 수 있습니다.', cardSlipNote: '카드사 매출전표는 아래 \'카드 매출전표\'에서 볼 수 있습니다.',
    btnCardSlip: '카드 매출전표', pointsPay: '적립금', taxFreeAmt: '면세 금액', taxableAmt: '과세 금액', vatAmt: '부가세', vatIncl: '부가세 포함',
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
    paid_l_pickup: 'Dear {name}, thank you for ordering from PLANT MATTER. Your payment is complete. We will contact you to arrange a pickup time when your order is ready.',
    deposit_l_pickup: 'Dear {name}, we have received your transfer and your payment is complete. We will contact you to arrange a pickup time when your order is ready.',
    pre_note: 'This is a pre-order; items will be prepared in turn from {date}.',
    preorder: 'Pre-order', preShip: 'Ships in turn from {date}', delivery: 'Delivery', viaShip: 'Courier delivery', viaPickup: 'In-store pickup', pickupAt: 'Pickup at', pickupNote: 'We will contact you to arrange a pickup time after confirming payment.', recvPickup: 'Picked up by', memoPickup: 'Request',
    orderId: 'Order number', date: 'Order date', items: 'Items', shipFee: 'Shipping', free: 'Free', total: 'Total', method: 'Payment method', points: 'Points used', pointsBack: 'Points returned',
    vaBank: 'Bank account', vaHolder: 'Account holder', vaDue: 'Due date', courier: 'Courier', trackNo: 'Tracking number', recv: 'Recipient', addr: 'Address', memo: 'Delivery note',
    escrow: 'Purchase protection', escrowOn: 'Escrow (KG Inicis)', escrowNote: 'You paid through escrow. Once your order arrives, please confirm receipt from your order page.',
    reason: 'Reason', btnTrack: 'Track delivery', btnOrders: 'View my orders', btnLookup: 'Look up your order', btnReceipt: 'View receipt',
    contact: 'Contact', bizNo: 'Business registration no.', ceo: 'CEO', mailOrder: 'Mail-order business no.',
    auto: 'This email was sent about your order. Replies go to PLANT MATTER.',
    receipt: 'Receipt', paidAt: 'Paid on', unit: 'Unit price', qty: 'Qty', amount: 'Amount', subtotal: 'Subtotal', seller: 'Seller', addrLbl: 'Address', tel: 'Phone',
    lump: 'single payment', months: '{n} months', checkCard: 'debit card', applNo: 'Approval no.', cashReceipt: 'Cash receipt', cashPersonal: 'issued (personal)', cashBiz: 'issued (business)',
    receiptNote: 'You can keep this email as your receipt.', cardSlipNote: 'The card company slip is under "Card slip" below.',
    btnCardSlip: 'Card slip', pointsPay: 'Points', taxFreeAmt: 'Tax-free amount', taxableAmt: 'Taxable amount', vatAmt: 'VAT', vatIncl: 'incl. VAT',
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
    paid_l_pickup: '{name}様、PLANT MATTERでご注文いただきありがとうございます。お支払いが完了しました。ご来店受け取りの準備ができましたら、ご連絡のうえ日時を調整いたします。',
    deposit_l_pickup: '{name}様、ご入金を確認し、お支払いが完了しました。ご来店受け取りの準備ができましたら、ご連絡のうえ日時を調整いたします。',
    pre_note: '予約注文のため、商品は{date}から順次ご用意いたします。',
    preorder: '予約注文', preShip: '{date}から順次発送', delivery: '受け取り方法', viaShip: '宅配便', viaPickup: '店頭受け取り', pickupAt: '受け取り場所', pickupNote: 'お支払い確認後、ご連絡のうえ来店日時を調整いたします。', recvPickup: '受取人', memoPickup: 'ご要望',
    orderId: '注文番号', date: '注文日時', items: '商品', shipFee: '送料', free: '無料', total: 'お支払い金額', method: 'お支払い方法', points: 'ポイント利用', pointsBack: '返還したポイント',
    vaBank: '振込口座', vaHolder: '口座名義', vaDue: '振込期限', courier: '配送業者', trackNo: '送り状番号', recv: 'お届け先', addr: '住所', memo: '配送メモ',
    escrow: '購入安全サービス', escrowOn: 'エスクロー (KG INICIS)', escrowNote: 'エスクローでお支払いいただいたご注文です。商品が届きましたら、注文履歴から受取確認をお願いいたします。',
    reason: 'キャンセル理由', btnTrack: '配送状況を確認', btnOrders: '注文履歴を見る', btnLookup: 'ご注文を照会', btnReceipt: '領収書を見る',
    contact: 'お問い合わせ', bizNo: '事業者登録番号', ceo: '代表者', mailOrder: '通信販売業届出番号',
    auto: 'このメールはご注文のご案内としてお送りしています。ご返信はPLANT MATTERに届きます。',
    receipt: '購入領収書', paidAt: 'お支払い日時', unit: '単価', qty: '数量', amount: '金額', subtotal: '商品金額', seller: '販売者', addrLbl: '住所', tel: '電話番号',
    lump: '一括払い', months: '{n}回払い', checkCard: 'デビットカード', applNo: '承認番号', cashReceipt: '現金領収証', cashPersonal: '所得控除用に発行', cashBiz: '支出証憑用に発行',
    receiptNote: 'このメールは購入領収書として保管いただけます。', cardSlipNote: 'カード会社の売上票は、下の「カード売上票」からご覧いただけます。',
    btnCardSlip: 'カード売上票', pointsPay: 'ポイント', taxFreeAmt: '非課税金額', taxableAmt: '課税金額', vatAmt: '付加価値税', vatIncl: '付加価値税込',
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
/* 날짜(YYYY-MM-DD) → 2026년 12월 28일 · December 28, 2026 · 2026年12月28日 */
const dateText = (d: unknown, lang: Lang) => {
  const s = String(d ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return new Date(`${s}T00:00:00Z`).toLocaleDateString({ ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[lang], { timeZone: 'UTC', dateStyle: 'long' });
};
/* 방문 수령 장소 (사이트 shop.js config.pickup 과 같게 · 사업장 주소) */
const PICKUP: Record<Lang, string> = {
  ko: BIZ.addr,
  en: 'B04, B1F, Commercial Bldg., 66 Yonggu-daero 2771beon-gil, Suji-gu, Yongin-si, Gyeonggi-do, Korea',
  ja: 'B04, B1F, Commercial Bldg., 66 Yonggu-daero 2771beon-gil, Suji-gu, Yongin-si, Gyeonggi-do, Korea',
};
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
    const r = await api(`/rest/v1/shop_products?select=id,name,code&id=in.(${ids.map(encodeURIComponent).join(',')})`);
    if (r.ok) for (const p of await r.json()) { const n = p?.name?.[lang]; if (n) out.set(p.id, codeTag(p) + String(n)); }
  } catch { /* 한국어 그대로 */ }
  return out;
};
/* 구매 영수증: 상품 이름(메일 언어) + 모델명(sub) — 못 읽으면 주문에 저장된 한국어 이름 */
const itemLabels = async (o: Record<string, any>, lang: Lang) => {
  const ids = (o.items ?? []).map((i: any) => String(i.id)).filter((id: string) => ID_RE.test(id));
  const out = new Map<string, { name: string; sub: string }>();
  if (!ids.length) return out;
  try {
    const r = await api(`/rest/v1/shop_products?select=id,name,code,sub,taxon,origin&id=in.(${ids.map(encodeURIComponent).join(',')})`);
    if (r.ok) for (const p of await r.json()) out.set(p.id, { name: rsName(p, lang), sub: String(p.sub ?? '') });
  } catch { /* 저장된 이름 그대로 */ }
  return out;
};
const mailMark = async (id: string, key: string, val: string, onlyNew: boolean) => {
  const r = await rpc('shop_order_mail_mark', { p_id: id, p_key: key, p_val: val, p_only_new: onlyNew });
  if (!r.ok) { console.error('mail_mark', r.status, await r.text()); return false; }
  return (await r.json()) === true;
};

/* 구매 영수증 칸 (결제 완료 · 입금 확인 메일) — 판매자 · 주문번호 · 결제 일시 · 결제 수단(카드 · 할부 · 승인 번호) · 품목(단가 × 수량) · 합계
   + 면세 금액 · 과세 금액 (부가세 금액은 RECEIPT_VAT=1 일 때만 · 주문의 amount_tax_free · amount_taxable · vat — web38 · 예전 주문은 없음) */
const receiptBlock = async (o: Record<string, any>, lang: Lang) => {
  const L = M[lang];
  const labels = await itemLabels(o, lang);
  const pi = o.pay_info ?? {};
  const free = Number(o.amount) === 0 || pi.type === 'POINTS';
  const PAY_LABEL: Record<string, Record<Lang, string>> = {
    CARD: { ko: '카드', en: 'Card', ja: 'カード' }, BANK: { ko: '계좌이체', en: 'Bank transfer', ja: '口座振替' }, VBANK: { ko: '가상계좌', en: 'Virtual account', ja: 'バーチャル口座' },
  };
  const pay = free ? L.pointsPay : [
    ...(PAY_LABEL[pi.type] ? [PAY_LABEL[pi.type][lang], pi.card || pi.bank || (pi.type === 'BANK' ? String(o.method ?? '').split(' · ')[1] ?? '' : '')] : [o.method || '']),
    pi.type === 'VBANK' && pi.virtualAccount?.bank ? pi.virtualAccount.bank : '',
    pi.cardLast4 ? `····${pi.cardLast4}` : '',
    pi.type === 'CARD' ? (pi.quota > 1 ? L.months.replace('{n}', String(pi.quota)) : L.lump) : '',
    pi.cardKind === 1 ? L.checkCard : '',
  ].filter(Boolean).join(' · ');
  const meta: [string, string][] = [
    [L.orderId, o.id],
    [L.date, when(o.created_at, lang)],
    ...(o.approved_at ? [[L.paidAt, when(o.approved_at, lang)] as [string, string]] : []),
    [L.method, pay],
    ...(pi.applNo ? [[L.applNo, String(pi.applNo)] as [string, string]] : []),
    ...(pi.cashReceipt ? [[L.cashReceipt, `${pi.cashReceipt.type === 'biz' ? L.cashBiz : L.cashPersonal}${pi.cashReceipt.authNo ? ` · ${pi.cashReceipt.authNo}` : ''}`] as [string, string]] : []),
  ];
  const items = (o.items ?? []).map((i: any) => {
    const lb = labels.get(i.id);
    return { name: lb?.name || i.name, sub: lb?.sub || '', price: Number(i.price), qty: Number(i.qty) };
  });
  const subtotal = o.subtotal != null ? Number(o.subtotal) : items.reduce((t: number, i: any) => t + i.price * i.qty, 0);
  const sums: [string, string][] = [
    [L.subtotal, won(subtotal)],
    ...(o.shipping != null ? [[L.shipFee, Number(o.shipping) ? won(o.shipping) : L.free] as [string, string]] : []),
    ...(o.points_used ? [[L.points, `− ${won(o.points_used)}`] as [string, string]] : []),
  ];
  const addr = lang === 'ko' ? BIZ.addr : PICKUP[lang];
  const sellerLines = [
    `${BIZ.name} · ${L.ceo} ${BIZ.ceo}`,
    `${L.bizNo} ${BIZ.bizNo} · ${L.mailOrder} ${BIZ.mailOrderNo}`,
    `${L.addrLbl} ${addr}`,
    `${L.tel} ${BIZ.phone} · ${BIZ.email}`,
  ];
  const card = pi.type === 'CARD' && o.receipt_url;
  const taxRows: [string, string][] = o.amount_tax_free == null || Number(o.amount) <= 0 ? [] : [
    ...(Number(o.amount_tax_free) > 0 ? [[L.taxFreeAmt, won(o.amount_tax_free)] as [string, string]] : []),
    ...(Number(o.amount_taxable) > 0 ? [[L.taxableAmt, `${won(o.amount_taxable)}${RECEIPT_VAT ? ` (${L.vatIncl} ${won(o.vat ?? 0)})` : ''}`] as [string, string]] : []),
  ];
  const cell = 'padding:5px 0;font-size:13px;vertical-align:top';
  const line = 'border-top:1px solid #e8e8e8';
  const html = `<table role="presentation" style="width:100%;border-collapse:collapse;border:1px solid #171717;margin:0 0 28px">
<tr><td style="padding:18px 20px 4px"><p style="margin:0;font-size:11px;letter-spacing:.2em;color:#777">RECEIPT</p><p style="margin:2px 0 0;font-size:17px;font-weight:700">${esc(L.receipt)}</p></td></tr>
<tr><td style="padding:10px 20px 4px"><table role="presentation" style="width:100%;border-collapse:collapse">${meta.map(([k, v]) =>
    `<tr><td style="${cell};color:#777;width:96px">${esc(k)}</td><td style="${cell};text-align:right">${esc(v)}</td></tr>`).join('')}</table></td></tr>
<tr><td style="padding:10px 20px 0"><table role="presentation" style="width:100%;border-collapse:collapse">${items.map((i: any) =>
    `<tr><td style="padding:10px 12px 10px 0;${line};font-size:13px;vertical-align:top">${esc(i.name)}${i.sub ? `<br><span style="color:#777;font-size:12px">${esc(i.sub)}</span>` : ''}<br><span style="color:#777;font-size:12px">${esc(L.unit)} ${esc(won(i.price))} × ${esc(String(i.qty))}</span></td><td style="padding:10px 0;${line};font-size:13px;text-align:right;vertical-align:top;white-space:nowrap">${esc(won(i.price * i.qty))}</td></tr>`).join('')}
<tr><td colspan="2" style="${line};padding:6px 0 0;font-size:0;line-height:0">&nbsp;</td></tr>
${sums.map(([k, v]) => `<tr><td style="${cell};color:#777">${esc(k)}</td><td style="${cell};text-align:right">${esc(v)}</td></tr>`).join('')}
<tr><td style="padding:12px 0 4px;border-top:1px solid #171717;font-size:14px;font-weight:700">${esc(L.total)}</td><td style="padding:12px 0 4px;border-top:1px solid #171717;font-size:17px;font-weight:700;text-align:right;white-space:nowrap">${esc(won(o.amount))}</td></tr>
${taxRows.map(([k, v]) => `<tr><td style="padding:2px 0;font-size:12px;color:#777">${esc(k)}</td><td style="padding:2px 0;font-size:12px;color:#777;text-align:right;white-space:nowrap">${esc(v)}</td></tr>`).join('')}</table></td></tr>
<tr><td style="padding:14px 20px 16px"><p style="margin:0;padding-top:12px;border-top:1px dashed #cfcfcf;color:#777;font-size:12px;line-height:1.7"><span style="color:#171717">${esc(L.seller)}</span><br>${sellerLines.map(esc).join('<br>')}</p>
<p style="margin:10px 0 0;color:#777;font-size:12px;line-height:1.7">${esc(L.receiptNote)}${card ? ` ${esc(L.cardSlipNote)}` : ''}</p></td></tr></table>`;
  const text = [`[${L.receipt}]`, ...meta.map(([k, v]) => `${k}: ${v}`), '',
    ...items.map((i: any) => `${i.name}${i.sub ? ` (${i.sub})` : ''}  ${won(i.price)} × ${i.qty} = ${won(i.price * i.qty)}`), '',
    ...sums.map(([k, v]) => `${k}: ${v}`), `${L.total}: ${won(o.amount)}`, ...taxRows.map(([k, v]) => `${k}: ${v}`), '',
    `${L.seller}: ${sellerLines.join(' / ')}`, `${L.receiptNote}${card ? ` ${L.cardSlipNote}` : ''}`].join('\n');
  return { html, text };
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
  } else lead = (o.delivery === 'pickup' && L[`${kind}_l_pickup`]) || L[`${kind}_l`];
  lead = fill(lead);
  if (o.escrow && (kind === 'shipped' || (o.delivery === 'pickup' && ['paid', 'deposit'].includes(kind)))) lead += ` ${L.escrowNote}`;   // 에스크로: 받은 뒤 구매 확정 안내 (web48)
  if (o.preorder && o.ship_from && ['paid', 'waiting', 'deposit'].includes(kind)) lead += ` ${L.pre_note.replace('{date}', dateText(o.ship_from, lang))}`;

  const names = await itemNames(o, lang);
  const va = o.pay_info?.virtualAccount;
  const courier = COURIERS[o.courier as string];
  const track = kind === 'shipped' ? trackUrl(o.courier, o.tracking_no ?? '') : '';
  const isReceipt = kind === 'paid' || kind === 'deposit';   // 결제가 끝난 메일 = 구매 영수증 (사장님 지시 2026-12-14)
  const rows: [string, string][] = [
    ...(isReceipt ? [] : [
      [L.orderId, o.id] as [string, string],
      [L.date, when(o.created_at, lang)] as [string, string],
      [L.items, (o.items ?? []).map((i: any) => `${names.get(i.id) ?? i.name} × ${i.qty}   ${won(i.price * i.qty)}`).join('\n')] as [string, string],
      ...(o.shipping != null && o.subtotal != null ? [[L.shipFee, o.shipping ? won(o.shipping) : L.free] as [string, string]] : []),
      ...(o.points_used ? [[L.points, `− ${won(o.points_used)}`] as [string, string]] : []),
      [L.total, won(o.amount)] as [string, string],
    ]),
    ...(kind === 'canceled' && o.points_used && !o.test ? [[L.pointsBack, won(o.points_used)] as [string, string]] : []),
    ...(o.method && kind !== 'waiting' && !isReceipt ? [[L.method, o.method] as [string, string]] : []),
    ...(o.escrow && kind !== 'canceled' ? [[L.escrow, L.escrowOn] as [string, string]] : []),
    ...(kind === 'waiting' && va ? [
      [L.vaBank, `${va.bank} ${va.accountNumber}`] as [string, string],
      ...(va.holder ? [[L.vaHolder, va.holder] as [string, string]] : []),
      [L.vaDue, when(va.dueDate, lang)] as [string, string],
    ] : []),
    ...(kind === 'shipped' && courier ? [[L.courier, courier[lang]] as [string, string]] : []),
    ...(kind === 'shipped' && o.tracking_no ? [[L.trackNo, o.tracking_no] as [string, string]] : []),
    ...(kind === 'canceled' && o.cancel_reason ? [[L.reason, o.cancel_reason] as [string, string]] : []),
    ...(o.preorder && o.ship_from ? [[L.preorder, L.preShip.replace('{date}', dateText(o.ship_from, lang))] as [string, string]] : []),
    [L.delivery, o.delivery === 'pickup' ? L.viaPickup : L.viaShip],
    ...(o.delivery === 'pickup' && kind !== 'canceled' ? [[L.pickupAt, `${PICKUP[lang]}\n${L.pickupNote}`] as [string, string]] : []),
    [o.delivery === 'pickup' ? L.recvPickup : L.recv, `${o.ship?.name ?? ''} · ${telFmt(o.ship?.phone)}`],
    ...(o.delivery === 'pickup' ? [] : [[L.addr, `(${o.ship?.zip ?? ''}) ${o.ship?.addr ?? ''} ${o.ship?.addr2 ?? ''}`.trim()] as [string, string]]),
    ...(o.ship?.memo && kind !== 'canceled' ? [[o.delivery === 'pickup' ? L.memoPickup : L.memo, o.ship.memo] as [string, string]] : []),
  ];
  const rc = isReceipt ? await receiptBlock(o, lang) : null;
  const prefix = lang === 'ja' ? '/ja' : '';
  const buttons: [string, string][] = [
    ...(track ? [[L.btnTrack, track] as [string, string]] : []),
    ...(o.user_id && kind !== 'canceled' ? [[L.btnOrders, `${SITES.pc}${prefix}/account/#orders`] as [string, string]] : []),
    ...(!o.user_id && kind !== 'canceled' ? [[L.btnLookup, `${SITES.pc}${prefix}/order/?id=${encodeURIComponent(o.id)}`] as [string, string]] : []),   // 비회원: 주문번호 + 이메일로 주문 조회
    ...(o.receipt_url && isReceipt ? [[o.pay_info?.type === 'CARD' ? L.btnCardSlip : L.btnReceipt, String(o.receipt_url)] as [string, string]] : []),
  ];
  const font = "-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR','Hiragino Sans',sans-serif";
  const html = `<div style="background:#ffffff;padding:32px 16px;font-family:${font};color:#171717;font-size:14px;line-height:1.7">
<div style="max-width:560px;margin:0 auto">
<p style="margin:0 0 28px;font-size:15px;font-weight:700;letter-spacing:.18em">PLANT MATTER</p>
<p style="margin:0 0 12px;font-size:20px;font-weight:700">${o.test ? esc(L.test) : ''}${esc(title)}</p>
<p style="margin:0 0 24px;color:#444">${esc(lead)}</p>
${rc ? rc.html : ''}
<table role="presentation" style="border-collapse:collapse;width:100%">${rows.map(([k, v]) =>
    `<tr><th style="text-align:left;vertical-align:top;width:110px;padding:10px 12px 10px 0;border-top:1px solid #e8e8e8;color:#777;font-weight:400;font-size:13px">${esc(k)}</th><td style="padding:10px 0;border-top:1px solid #e8e8e8;white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}
<tr><td colspan="2" style="border-top:1px solid #e8e8e8;font-size:0;line-height:0">&nbsp;</td></tr></table>
${buttons.length ? `<p style="margin:24px 0 0">${buttons.map(([label, href]) =>
    `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:11px 20px;border:1px solid #171717;color:#171717;text-decoration:none;font-size:13px">${esc(label)}</a>`).join('')}</p>` : ''}
<p style="margin:32px 0 0;color:#777;font-size:12px">${esc(L.contact)}: <a href="mailto:${esc(BIZ.email)}" style="color:#777">${esc(BIZ.email)}</a> · ${esc(BIZ.phone)} (${esc(lang === 'ko' ? BIZ.hours : 'Mon–Fri 10:00–18:00 KST')})<br>${esc(L.auto)}</p>
<p style="margin:16px 0 0;padding-top:16px;border-top:1px solid #e8e8e8;color:#999;font-size:11px;line-height:1.6">${esc(BIZ.name)} | ${esc(L.ceo)} ${esc(BIZ.ceo)} | ${esc(L.bizNo)} ${esc(BIZ.bizNo)} | ${esc(L.mailOrder)} ${esc(BIZ.mailOrderNo)}<br>${esc(BIZ.addr)}</p>
</div></div>`;
  const textBody = [`${o.test ? L.test : ''}${title}`, '', lead, '', ...(rc ? [rc.text, ''] : []), ...rows.map(([k, v]) => `${k}: ${v}`), '',
    ...buttons.map(([label, href]) => `${label}: ${href}`), '', `${L.contact}: ${BIZ.email} · ${BIZ.phone}`].join('\n');
  const subject = `${o.test ? L.test : ''}[PLANT MATTER] ${title}${isReceipt ? ` · ${L.receipt}` : ''} (${o.id})`;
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
    receipt_url: type === 'CARD' && (a.P_APPL_TID || a.P_TID) ? cardReceiptUrl(a.P_APPL_TID || a.P_TID) : null,
    pay_info: {
      type, ...(vact ? { virtualAccount: vact } : {}), ...(type === 'CARD' && fn ? { card: fn } : {}),
      ...(type === 'BANK' && fn ? { bank: fn } : {}),
      /* 구매 영수증 메일에 쓰는 값 (이니시스 승인 결과 · manual.inicis.com/pay/pro.html) */
      ...(a.P_APPL_NO ? { applNo: String(a.P_APPL_NO).slice(0, 20) } : {}),
      ...(type === 'CARD' && /\d{4}$/.test(a.P_CARD_NUM || '') ? { cardLast4: String(a.P_CARD_NUM).slice(-4) } : {}),   // 카드번호는 끝 4자리만
      ...(type === 'CARD' && /^\d{1,2}$/.test(a.P_CARD_QUOTA || '') ? { quota: Number(a.P_CARD_QUOTA) } : {}),
      ...(type === 'CARD' && /^[012]$/.test(a.P_CARD_CHECKFLAG || '') ? { cardKind: Number(a.P_CARD_CHECKFLAG) } : {}),
      ...(a.P_CSHR_CODE === '0000' ? { cashReceipt: { type: a.P_CSHR_TYPE === '1' ? 'biz' : 'personal', authNo: String(a.P_CSHR_AUTH_NO || '').slice(0, 20) || null } } : {}),
    },
  };
};
/* 카드 매출전표 (이니시스 영수증 화면 · 승인 TID) */
const cardReceiptUrl = (tid: string) => `https://iniweb.inicis.com/DefaultWebApp/mall/cr/cm/mCmReceipt_head.jsp?noTid=${encodeURIComponent(tid)}&noMethod=1`;

const handleNext = async (req: Request) => {
  const p = new URLSearchParams(await req.text());
  const base = SITES[p.get('P_NOTI') ?? ''] ?? SITES.pc;
  const oid = String(p.get('P_OID') ?? '');
  const enc = encodeURIComponent;
  const fail = (code: string, msg = '') => redirect(`${base}/checkout/fail/?code=${enc(code)}&message=${enc(msg)}&orderId=${enc(oid)}`);
  /* 실패 응답에는 P_OID 등이 비어 올 수 있음 (이니시스 문서: '실패 응답 시, 일부 파라미터 응답이 null') — 이니시스 결과코드 · 메시지를 그대로 보여 줌 (2026-12-21) */
  if (!ORDER_RE.test(oid)) {
    console.log('next: no order id', JSON.stringify({ keys: [...p.keys()], status: p.get('P_STATUS'), msg: p.get('P_RMESG') }));
    return fail(String(p.get('P_STATUS') || 'invalid'), String(p.get('P_RMESG') || ''));
  }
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

  if (payClosed((Array.isArray(o.items) ? o.items : []).map((i: { id?: unknown }) => String(i?.id ?? '')))) {   // 정식 오픈 전 — 막기 전에 띄워 둔 결제창
    await rpc('shop_order_release', { p_id: oid, p_status: 'failed', p_reason: 'closed (before opening)' });
    return fail('closed');
  }

  // 재고 잡기 (모자라면 승인하지 않음 → 결제되지 않음)
  const rr = await rpc('shop_order_reserve', { p_id: oid });
  if (!rr.ok) {
    const msg = await rr.text();
    const sold = /soldout:([a-z0-9-]+)/.exec(msg);
    await rpc('shop_order_release', { p_id: oid, p_status: 'failed', p_reason: sold ? `soldout ${sold[1]}` : msg.slice(0, 200) });
    return fail(sold ? 'soldout' : /points_short/.test(msg) ? 'points' : 'server');   // points: 그 사이 적립금을 다른 곳에 씀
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
  const [mailErr] = await Promise.all([
    notify(saved, saved.status === 'waiting' ? '가상계좌 주문이 들어왔습니다. 입금되면 다시 알려 드립니다.' : '새 주문이 결제되었습니다.'),
    mailCustomer(saved, saved.status === 'waiting' ? 'waiting' : 'paid'),   // 고객: 주문 완료 · 입금 안내
  ]);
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
    const r = await patchOrder(oid, { status: 'paid', approved_at: new Date().toISOString() });   // 같은 통보가 두 번 와도 입금 확인 메일은 한 번 (mail_log)
    if (!r.ok) return new Response('FAIL', { status: 500 });   // 이니시스가 다시 보냄
    const paid = { ...o, status: 'paid', approved_at: new Date().toISOString() };
    await Promise.all([
      notify(paid, '가상계좌 입금이 확인되었습니다. 발송을 준비해 주세요.'),
      mailCustomer(paid, 'deposit'),   // 고객: 입금 확인
    ]);
  } else if (o.status === 'canceled' || o.status === 'failed') {
    await notify(o, `취소된 주문에 가상계좌 입금(${won(Number(p.get('P_AMT')))})이 들어왔습니다. 이니시스 가맹점관리자에서 환불해 주세요.`, '확인 필요');
  }
  return new Response('OK');
};

/* ---------- 에스크로 (구매안전서비스 · supabase/web48_escrow.sql) ---------- */
const escInfo = (o: Record<string, any>) => (o.escrow_info ?? {}) as Record<string, any>;
/* 손님 화면에 보여 줄 만큼만 (이니시스 오류 내용은 빼고) */
const escView = (o: Record<string, any>) => { const i = escInfo(o); return { dlv: i.dlv ? { at: i.dlv.at } : null, state: i.state ?? null, state_at: i.state_at ?? null, claim: i.claim ?? null, claim_at: i.claim_at ?? null, site_auto: i.site_auto ?? null }; };
/* 구매 확정 창을 열 수 있는지: 이니시스에 배송 등록이 끝났고 아직 확정 · 거절하지 않음 */
const escReady = (o: Record<string, any>) => {
  const i = escInfo(o);
  return !!o.escrow && !o.test && !!o.payment_key && ['shipped', 'delivered'].includes(o.status) && !!i.dlv && !i.claim && !i.site_auto && (!i.state || i.state === 'dlv');
};
const escMerge = async (id: string, patch: Record<string, unknown>, st?: { state: string; rank: number; at: string; msg?: string }) => {
  const r = await rpc('shop_order_escrow_merge', { p_id: id, p_patch: patch, ...(st ? { p_state: st.state, p_rank: st.rank, p_at: st.at, p_msg: st.msg ?? null } : {}) });
  if (!r.ok) { console.error('escrow_merge', id, r.status, (await r.text()).slice(0, 300)); return null; }
  return await r.json() as { added: boolean; info: Record<string, any> } | null;
};

/* 배송 등록 (INIAPI · type=Dlv) — 처음은 report I · 송장을 고치면 U. 결과는 escrow_info.dlv · dlv_err 에 */
const escRegister = async (o: Record<string, any>) => {
  const had = escInfo(o).dlv;
  const pickup = o.delivery === 'pickup';   // 방문 수령: 관리자가 '수령 완료로 표시'한 뒤 등록 · 택배사 자리는 '방문 수령' · 받는 곳은 매장 주소 (사장님 지시 2026-12-31 '방문 수령도 제공')
  const courier = pickup ? 'pickup' : String(o.courier ?? '');
  const no = pickup ? o.id : String(o.tracking_no ?? '') || (courier === 'direct' ? o.id : '');   // 직접 배송은 송장이 없어 주문번호로 (이니시스: 목록에 없는 택배사는 9999 + 임의의 번호)
  if (!no) return { ok: false, skip: true, code: 'NO_INVOICE', message: '송장번호를 넣으면 이니시스에 배송 등록됩니다.' };
  let code = '', message = '';
  if (o.test) { code = 'TEST'; message = '테스트 주문은 이니시스에 배송 등록하지 않습니다.'; }
  else if (!APIKEY || !o.payment_key) { code = 'SETUP'; message = APIKEY ? '이니시스 승인번호(TID)가 없습니다.' : 'INICIS_API_KEY'; }
  else {
    const timestamp = kstStamp();
    const clientIp = '127.0.0.1';
    const price = String(o.amount);
    const hashData = await sha512hex(`${APIKEY}Dlv${timestamp}${clientIp}${MID}${o.id}${o.payment_key}${price}`);
    const s = o.ship ?? {};
    try {
      const r = await fetch('https://iniapi.inicis.com/api/v1/escrow', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
        body: new URLSearchParams({
          type: 'Dlv', mid: MID, clientIp, timestamp, tid: o.payment_key, oid: o.id, price, report: had ? 'U' : 'I',
          invoice: no, registName: 'PLANT MATTER', exCode: ESC_COURIERS[courier] ?? '9999', exName: pickup ? '방문 수령' : COURIERS[courier]?.ko ?? '기타 택배',
          charge: Number(o.shipping) > 0 ? 'BH' : 'SH',   // 배송비를 낸 쪽: 구매자 BH · 판매자(무료 배송) SH
          invoiceDay: kstParts(new Date(o.shipped_at ?? Date.now())).slice(0, 19).replace('T', ' '),
          sendName: 'PLANT MATTER', sendTel: digits(BIZ.phone), sendPost: BIZ_ZIP, sendAddr1: BIZ.addr,
          recvName: String(s.name ?? ''), recvTel: digits(s.phone), recvPost: pickup ? BIZ_ZIP : digits(s.zip), recvAddr: pickup ? BIZ.addr : `${s.addr ?? ''} ${s.addr2 ?? ''}`.trim(),
          goods: cutBytes(String(o.order_name ?? ''), 80), goodsCnt: String((o.items ?? []).reduce((n: number, i: any) => n + (Number(i.qty) || 0), 0) || 1), hashData,
        }),
      });
      const d = parseReply(await r.text());
      code = d.resultCode ?? String(r.status); message = d.resultMsg ?? '';
    } catch (e) { code = 'NETWORK'; message = String(e).slice(0, 200); }
  }
  const at = new Date().toISOString();
  const ok = code === '00';
  if (!ok) console.error('escrow dlv', o.id, code, message);
  await escMerge(o.id, ok ? { dlv: { at, courier, no }, dlv_err: null } : { dlv_err: { at, code: code.slice(0, 20), msg: message.slice(0, 200) } });
  return { ok, code, message };
};
/* 관리자: 배송 등록 다시 하기 (저장된 택배사 · 송장번호로) */
const handleEscrowDlv = async (req: Request, b: Record<string, unknown>) => {
  const orderId = String(b.orderId ?? '');
  if (!ORDER_RE.test(orderId)) return json(req, 400, { error: 'invalid' });
  const uid = await userIdOf(req);
  if (!uid || !(await isAdmin(uid))) return json(req, 403, { error: 'forbidden' });
  const o = await getOrder(orderId);
  if (!o) return json(req, 404, { error: 'not_found' });
  if (!o.escrow || !(o.delivery === 'pickup' ? ['delivered'] : ['shipped', 'delivered']).includes(o.status)) return json(req, 409, { error: 'state' });
  return json(req, 200, { ok: true, escrow: await escRegister(o) });
};

/* 손님 [구매 확정] → 이니시스 구매 결정 창에 넘길 값 (구매 확인 · 구매 거절을 그 창에서 고름) — 회원은 로그인 · 비회원은 주문번호 + 이메일 또는 휴대폰 번호 */
const handleEscrowConfirm = async (req: Request, b: Record<string, unknown>) => {
  const orderId = normOrderId(b.orderId);
  if (!ORDER_RE.test(orderId)) return json(req, 400, { error: 'invalid' });
  const uid = await userIdOf(req);
  const o = await getOrder(orderId);
  const mine = !!o && (uid ? o.user_id === uid : !o.user_id && contactMatches(o, text(b.contact, 120)));
  if (!o || !mine) return json(req, 404, { error: 'not_found' });
  if (!escReady(o)) return json(req, 409, { error: 'state' });
  return json(req, 200, { ok: true, pay: {
    P_MID: MID, P_ESCROW_TID: o.payment_key, P_PAY_TYPE: 'ESCROWCONFIRM', P_CHARSET: 'UTF-8',
    P_NEXT_URL: `${FN_URL}/escrow-${b.site === 'm' ? 'm' : 'pc'}`,   // 이니시스: 이 주소에는 ?a=b 를 붙일 수 없음
    P_RESERVED: JSON.stringify({ escrow_purchase_opt: 'default' }),
  } });
};
/* 구매 결정 창이 끝나면 손님 브라우저로 돌아오는 곳 — 손님 화면 표시용 (정산 · 확정된 상태는 아래 통보로만) */
const handleEscrowReturn = async (req: Request, site: string) => {
  const p = new URLSearchParams(await req.text());
  const tid = String(p.get('P_ESCROW_TID') ?? '');
  const cl = String(p.get('P_CL_STATUS') ?? '');
  const base = SITES[site];
  const r = /^[A-Za-z0-9_-]{10,60}$/.test(tid) ? await api(`/rest/v1/shop_orders?payment_key=eq.${encodeURIComponent(tid)}&escrow=is.true&select=*&limit=1`) : null;
  const o = r?.ok ? (await r.json())[0] : null;
  const back = (res: string) => redirect(!o ? `${base}/order/` : o.user_id ? `${base}/account/?esc=${res}#orders` : `${base}/order/?id=${encodeURIComponent(o.id)}&esc=${res}`);
  const claim = cl === 'buyComplete' ? 'confirm' : cl === 'denyComplete' ? 'deny' : '';
  if (!o || p.get('P_STATUS') !== '00' || !claim) return back('fail');
  if (escReady(o)) {
    await escMerge(o.id, { claim, claim_at: new Date().toISOString() });
    if (claim === 'deny' && await mailMark(o.id, 'admin_escrow_deny', new Date().toISOString(), true)) {
      await notify(o, '고객이 에스크로 구매 거절을 골랐습니다. 고객에게 연락해 상품을 돌려받은 뒤, 이니시스 가맹점관리자에서 거절 확인(환불)을 해 주세요.', '구매 거절');
    }
  }
  return back(claim);
};
/* euc-kr 로 인코딩된 폼 (구매 거절 사유에 한글이 올 수 있음) */
const eucForm = (raw: string) => {
  const dec = (v: string) => {
    const out: number[] = [];
    for (let i = 0; i < v.length; i++) {
      if (v[i] === '%' && /^[0-9A-Fa-f]{2}$/.test(v.slice(i + 1, i + 3))) { out.push(parseInt(v.slice(i + 1, i + 3), 16)); i += 2; }
      else out.push(v[i] === '+' ? 32 : v.charCodeAt(i) & 255);
    }
    return new TextDecoder('euc-kr').decode(new Uint8Array(out));
  };
  return new Map(raw.split('&').filter(Boolean).map((kv) => { const i = kv.indexOf('='); return [dec(i < 0 ? kv : kv.slice(0, i)), i < 0 ? '' : dec(kv.slice(i + 1))] as [string, string]; }));
};
/* 에스크로 상태 변경 통보 (이니시스 서버 → 여기 · manual.inicis.com/pay/etc-noti.html) — 받았으면 반드시 'cd_rslt=0000' 만 답함 */
const handleEscrowNoti = async (req: Request) => {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('cf-connecting-ip') || '';
  if (!NOTI_IPS.has(ip)) { console.error('escrow noti from unknown ip', ip); return new Response('cd_rslt=9999&msg_rslt=ip', { status: 403 }); }
  const bytes = new Uint8Array(await req.arrayBuffer());
  let raw = '';
  for (const x of bytes) raw += String.fromCharCode(x);
  const p = eucForm(raw);
  const oid = String(p.get('no_oid') ?? ''), tid = String(p.get('no_tid') ?? ''), st = ESC_STATES[String(p.get('cl_status') ?? '').replace(/^0+(?=\d)/, '')];
  console.log('escrow noti', oid, p.get('cl_status'), p.get('dt_req'), p.get('price'));
  const done = new Response('cd_rslt=0000');
  if (p.get('id_merchant') !== MID || !ORDER_RE.test(oid) || !st) return done;
  const o = await getOrder(oid);
  if (!o || !o.escrow || o.payment_key !== tid) { console.error('escrow noti: order mismatch', oid); return done; }
  const m = await escMerge(oid, {}, { state: st[0], rank: st[1], at: text(p.get('dt_req'), 14), msg: text(p.get('msg_deny'), 300) });
  if (!m) return new Response('cd_rslt=9999&msg_rslt=db', { status: 500 });   // 이니시스가 다시 보냄
  if (st[0] === 'deny' && await mailMark(oid, 'admin_escrow_deny', new Date().toISOString(), true)) {
    await notify(o, `고객이 에스크로 구매 거절을 했습니다.${m.info.deny_msg ? ` (사유: ${m.info.deny_msg})` : ''} 고객에게 연락해 상품을 돌려받은 뒤, 이니시스 가맹점관리자에서 거절 확인(환불)을 해 주세요.`, '구매 거절');
  }
  return done;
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

/* ---------- 비회원 주문 조회: 주문번호 + 주문 이메일 ---------- */
const LOOKUP_SHOWN = ['waiting', 'paid', 'shipped', 'delivered', 'canceled'];   // 결제를 시작만 한 주문(pending · reserved · failed)은 없는 것처럼
const normOrderId = (v: unknown) => String(v ?? '').trim().toUpperCase();
/* 주문번호와 함께 넣는 확인 값: 주문할 때 쓴 이메일 또는 주문자 휴대폰 번호 (주소 · 연락처가 보이고 취소도 되므로 번호만으로는 열지 않음) */
const contactMatches = (o: Record<string, any>, v: string) => {
  const s = String(v ?? '').trim();
  if (s.includes('@')) return EMAIL_RE.test(s) && String(o.buyer?.email ?? '').trim().toLowerCase() === s.toLowerCase();
  const d = digits(s);
  return /^01\d{8,9}$/.test(d) && digits(o.buyer?.phone) === d;
};
const lookupView = (o: Record<string, any>) => ({
  id: o.id, status: o.status, test: o.test, created_at: o.created_at, member: !!o.user_id,
  items: (o.items ?? []).map((i: any) => ({ id: i.id, name: i.name, qty: i.qty, price: i.price })),
  amount: o.amount, subtotal: o.subtotal, shipping: o.shipping, points_used: o.points_used ?? 0,
  method: o.method, receipt_url: o.receipt_url, pay_info: o.pay_info ? { type: o.pay_info.type ?? null, virtualAccount: o.status === 'waiting' ? o.pay_info.virtualAccount ?? null : null } : null,
  ship: o.ship ? { name: o.ship.name, phone: o.ship.phone, zip: o.ship.zip, addr: o.ship.addr, addr2: o.ship.addr2, memo: o.ship.memo } : null,
  courier: o.courier, tracking_no: o.tracking_no, confirmed_at: o.confirmed_at,
  delivery: o.delivery ?? 'ship', preorder: !!o.preorder, ship_from: o.ship_from ?? null,
  cancel_requested_at: o.cancel_requested_at, cancel_rejected_at: o.cancel_rejected_at, canceled_at: o.canceled_at,
  vbank_paid: o.status === 'paid' && !!o.pay_info?.virtualAccount,
  escrow: !!o.escrow, escrow_info: o.escrow ? escView(o) : null,
});
const handleLookup = async (req: Request, b: Record<string, unknown>) => {
  const orderId = normOrderId(b.orderId);
  const contact = text(b.contact ?? b.email, 120);
  if (!ORDER_RE.test(orderId) || !contact) return json(req, 400, { error: 'invalid' });
  const o = await getOrder(orderId);
  if (!o || !LOOKUP_SHOWN.includes(o.status) || !contactMatches(o, contact)) return json(req, 404, { error: 'not_found' });   // 번호 · 이메일 중 무엇이 틀렸는지 알려 주지 않음
  return json(req, 200, { ok: true, order: lookupView(o) });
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
  /* 테스트 주문(테스트 상점 INIpayTest · 실제 돈 없음)은 이니시스에 취소를 보내지 않고 사이트에서만 취소
     — 실제 상점 키를 넣은 뒤에는 테스트 주문을 실제 상점으로 취소하려다 실패했음 (2026-12-21 주문 관리 '주문 취소' 안 됨) */
  if (o.test) return { error: null, local: true };
  if (!o.payment_key) return { error: 'pg', code: 'NO_TID', message: '이니시스 승인번호(TID)가 없어 자동 환불을 할 수 없습니다. 가맹점관리자에서 확인해 주세요.' };
  if (!APIKEY) return { error: 'setup', message: 'INICIS_API_KEY' };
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
  if (!manual && Number(o.amount) > 0) {   // 적립금으로만 낸 주문(0원)은 결제창 결제가 없음 → 적립금만 돌려줌 (shop_order_release)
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
  const orderId = normOrderId(b.orderId);
  if (!ORDER_RE.test(orderId)) return json(req, 400, { error: 'invalid' });
  const uid = await userIdOf(req);
  const o = await getOrder(orderId);
  if (uid) {
    if (!o || o.user_id !== uid) return json(req, 404, { error: 'not_found' });   // 남의 주문은 없는 것처럼
  } else {
    // 비회원: 주문번호 + 주문 이메일 또는 휴대폰 번호 (회원 주문은 로그인해서 취소)
    const contact = text(b.contact ?? b.email, 120);
    if (!o || !contactMatches(o, contact)) return json(req, contact ? 404 : 401, { error: contact ? 'not_found' : 'login' });
    if (o.user_id) return json(req, 401, { error: 'login' });
  }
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
      + (vaPaid(cur) ? ' (가상계좌 입금 주문 — 환불 계좌를 받아 이니시스 가맹점관리자에서 환불해 주세요)' : ''), '취소 요청');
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
    notify({ ...cur, status: 'canceled' }, `고객이 주문을 취소했습니다. 결제가 취소(환불)되고 재고가 되돌아갔습니다.${cur.points_used ? ` 사용한 적립금 ${won(cur.points_used)}도 돌려주었습니다.` : ''}`, '주문 취소'),
    mailCustomer({ ...cur, status: 'canceled' }, 'canceled', { was: cur }),
  ]);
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
  await mailCustomer({ ...o, status: 'canceled' }, 'canceled', { was: o });
  return json(req, 200, { ok: true, result: 'canceled', manualRefund: manual });
};

/* 관리자: 주문 내역에서 직접 취소 (발송 전 주문 · 고객 요청이 없어도) */
const ADMIN_CANCEL_REASONS: Record<string, string> = { soldout: '품절 · 재고 부족', customer: '고객 요청 (전화 · 메일 등)', payment: '결제 · 입금 문제', other: '기타' };
const handleAdminCancel = async (req: Request, b: Record<string, unknown>) => {
  const orderId = normOrderId(b.orderId);
  if (!ORDER_RE.test(orderId)) return json(req, 400, { error: 'invalid' });
  const uid = await userIdOf(req);
  if (!uid || !(await isAdmin(uid))) return json(req, 403, { error: 'forbidden' });
  const o = await getOrder(orderId);
  if (!o) return json(req, 404, { error: 'not_found' });
  if (o.status === 'canceled') return json(req, 200, { ok: true, result: 'canceled' });
  if (!['paid', 'waiting'].includes(o.status)) return json(req, 409, { error: o.status === 'shipped' || o.status === 'delivered' ? 'shipped' : 'state' });
  const note = text(b.note, 200);
  const reason = `판매자 취소 · ${ADMIN_CANCEL_REASONS[String(b.reason ?? '')] ?? ADMIN_CANCEL_REASONS.other}${note ? ` — ${note}` : ''}`;
  const now = new Date().toISOString();
  // 그 사이 발송 · 고객 취소가 있었으면 아무것도 바꾸지 않음 (상태가 같을 때만)
  const claim = await api(`/rest/v1/shop_orders?id=eq.${encodeURIComponent(orderId)}&status=eq.${o.status}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ cancel_reason: reason, updated_at: now }),
  });
  const claimed = claim.ok ? await claim.json() : [];
  if (!claimed.length) return json(req, 409, { error: 'state' });
  const cur = { ...claimed[0] };
  const manual = vaPaid(cur);
  const r = await cancelNow(cur, reason, manual);
  if (r.error) { console.error('admin_cancel', orderId, JSON.stringify(r)); return json(req, 502, r); }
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
  if (no && !TRACK_RE.test(no)) bad.push('trackingNo');   // 송장번호는 나중에 넣어도 됨 (사장님 지시 2026-12-17 · 배송 중으로 먼저 바꾸고 송장은 뒤에)
  if (bad.length) return json(req, 400, { error: 'invalid', fields: bad });
  const uid = await userIdOf(req);
  if (!uid || !(await isAdmin(uid))) return json(req, 403, { error: 'forbidden' });
  const o = await getOrder(orderId);
  if (!o) return json(req, 404, { error: 'not_found' });
  const now = new Date().toISOString();
  let cond: string;
  let data: Record<string, unknown>;
  let edit = false;
  if (o.delivery === 'pickup') return json(req, 409, { error: 'pickup' });   // 방문 수령 주문은 발송하지 않음 (관리자 화면 '수령 완료')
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
  const ready = !!no || courier === 'direct';   // 송장번호가 없으면 고객 메일은 송장을 넣을 때 (직접 배송은 송장 없이 알림)
  const firstNo = !o.tracking_no && !!no;      // 송장번호를 처음 넣음 → 송장 변경 안내가 아니라 발송 안내
  const mail = !ready || (edit && b.notify !== true) ? 'none'
    : !sentBefore ? await mailCustomer(cur, 'shipped')
    : firstNo ? await mailCustomer(cur, 'shipped', { force: true })
    : changed ? await mailCustomer(cur, 'shipped', { force: true, edit: true }) : 'none';
  /* 에스크로 주문: 송장번호(직접 배송은 바로)가 정해지면 이니시스에 배송 등록 — 이미 같은 송장으로 등록했으면 건너뜀 */
  const dlv = escInfo(cur).dlv;
  const escrow = cur.escrow && ready && (!dlv || changed || escInfo(cur).dlv_err) ? await escRegister(cur) : null;
  return json(req, 200, { ok: true, status: cur.status, courier: cur.courier, trackingNo: cur.tracking_no, mail, ...(escrow ? { escrow } : {}) });
};


/* ---------- 재입고 알림 (사장님 지시 2026-12-14 · supabase/web36_restock.sql) ----------
   restock_sub   : 품절 상품 화면에서 신청 (이메일 + 개인정보 동의) — 품절일 때만 · 같은 상품 · 같은 이메일은 한 번 · 같은 곳(IP) 1시간 10건
   restock_state : 이 기기(신청 때 받은 token) 또는 로그인한 회원의 신청이 기다리는 중인지
   restock_unsub : 신청 취소 (token 또는 회원)
   restock_send  : 다시 판매 중이면 기다리는 신청에 메일 — DB 트리거(shop_products_restock)가 재고 · 상태가 바뀔 때 부름
                   판매 중인지는 여기서 DB 로 다시 확인하고, 아직 안 보낸 것만 먼저 표시(notified_at)한 뒤 보내므로 누가 몇 번 불러도 한 번만 감 */
const RESTOCK_PER_HOUR = 10;
const RESTOCK_SENT_KEEP_DAYS = 30;     // 알림을 보낸 기록 보관 (개인정보처리방침)
const RESTOCK_WAIT_KEEP_DAYS = 365;    // 보내지 못한 신청 보관 · 반복 신청은 신청일(다시 신청한 날) 또는 마지막 알림일부터 (web44)
const RESTOCK_COOLDOWN_MIN = 60;       // 마지막 알림 뒤 이 시간 안에는 다시 보내지 않음 (잠깐 품절됐다 돌아올 때)
const todayKst = () => kstParts().slice(0, 10);
/* 판매 중 — SQL public.shop_product_on_sale 과 같게 */
const onSaleRow = (p: Record<string, any> | null) => Boolean(p) && p!.status === 'available' && (p!.stock == null || p!.stock > 0)
  && !(p!.preorder_until && String(p!.preorder_until) < todayKst());
const RS: Record<Lang, Record<string, string>> = {
  ko: { title: '재입고 알림', lead: '신청하신 상품이 다시 입고되었습니다. 수량이 적어 먼저 주문하신 분께 판매되니, 원하시면 서둘러 확인해 주세요.',
    pre: '프리오더', priceAsk: '가격 문의', btn: '상품 보러 가기', note: '이 메일은 재입고 알림을 신청하신 분께 한 번만 보내 드립니다. 신청 정보(이메일)는 보낸 날부터 30일 뒤 지웁니다.',
    noteRepeat: '이 메일은 재입고 알림을 신청하신 분께 보내 드립니다. 다시 품절되었다가 입고되면 그때도 알려 드립니다.', off: '재입고 알림 그만 받기',
    price: '가격', product: '상품' },
  en: { title: 'Back in stock', lead: 'The item you asked about is back in stock. Quantities are limited and go to whoever orders first, so take a look soon if you\'d like it.',
    pre: 'Pre-order', priceAsk: 'Price on request', btn: 'View the item', note: 'We send this email only once, to people who signed up for a restock alert. Your email address is deleted 30 days after this message.',
    noteRepeat: "You're receiving this because you signed up for restock alerts. If it sells out and comes back again, we'll let you know again.", off: 'Stop restock alerts',
    price: 'Price', product: 'Item' },
  ja: { title: '再入荷のお知らせ', lead: 'お申し込みいただいた商品が再入荷しました。数量が限られており、先にご注文いただいた方に販売しますので、お早めにご確認ください。',
    pre: '予約注文', priceAsk: '価格はお問い合わせ', btn: '商品を見る', note: 'このメールは再入荷のお知らせにお申し込みいただいた方に一度だけお送りしています。メールアドレスは送信日から30日後に削除します。',
    noteRepeat: 'このメールは再入荷のお知らせにお申し込みいただいた方にお送りしています。再び品切れになって入荷したときも、またお知らせします。', off: '再入荷のお知らせを停止',
    price: '価格', product: '商品' },
};
/* 계통 번호의 앞 영어 → 이름 앞 [LA] (사장님 지시 2026-12-27 · 사이트 shop.js codeTag 와 같게) */
const codeTag = (p: Record<string, any>) => { const m = String(p?.code ?? '').trim().match(/^[A-Za-z]+/); return m ? `[${m[0].toUpperCase()}] ` : ''; };
const rsName = (p: Record<string, any>, lang: Lang) => codeTag(p) + rsBare(p, lang);
const rsBare = (p: Record<string, any>, lang: Lang) => {
  const n = String(p?.name?.[lang] || p?.name?.ko || p?.id || '');
  const t = p?.taxon ?? {};
  const v = (k: string) => String(t[k] ?? '').trim();
  const en = String(p?.origin?.en ?? '').trim();   // sp. 뒤 유통명이 없으면 (from 원산지) — 사이트 shop.js regionName 과 같게
  if (p?.sub || !en || v('qualifier') !== 'sp.' || v('epithet') || v('ident')) return n;
  return n.replace(/\bsp\.(\s*#\S+)?\s*$/, (_m, tag) => `sp. (from ${en})${tag || ''}`);
};
const absImg = (src: unknown) => {
  const s = String(src ?? '').split('#')[0];
  if (!s) return '';
  return /^https:\/\//.test(s) ? s : `${SITES.pc}/${s.replace(/^\/+/, '')}`;
};
const maskEmail = (e: string) => {
  const [u, d] = e.split('@');
  return `${u.slice(0, Math.min(2, Math.max(1, u.length - 1)))}${'*'.repeat(Math.max(2, Math.min(6, u.length - 2)))}@${d}`;
};
const getProduct = async (id: string) => {
  const r = await api(`/rest/v1/shop_products?id=eq.${encodeURIComponent(id)}&select=id,name,code,price,status,stock,image,preorder_ship,preorder_until,taxon,origin,sub`);
  return r.ok ? ((await r.json())[0] ?? null) : null;
};

const mailRestock = async (a: Record<string, any>, p: Record<string, any>) => {
  const resend = Deno.env.get('RESEND_API_KEY') ?? '';
  if (!resend) return 'mail not set up';
  const lang: Lang = a.lang === 'en' || a.lang === 'ja' ? a.lang : 'ko';
  const L = RS[lang];
  const name = rsName(p, lang);
  const site = SITES[a.site === 'm' ? 'm' : 'pc'];
  const link = `${site}${lang === 'ja' ? '/ja' : ''}/product/?id=${encodeURIComponent(p.id)}`;
  // 반복 신청(web44 repeat)은 다음 입고 때도 가니 '그만 받기' 링크 — 상품 화면이 token 으로 신청을 지움 (product.js rs_off)
  const off = a.repeat && /^[a-f0-9]{36}$/.test(String(a.token ?? '')) ? `${link}&rs_off=${a.token}` : '';
  const note = a.repeat ? L.noteRepeat : L.note;
  const img = absImg(p.image);
  const price = p.price == null ? L.priceAsk : won(p.price);
  const font = "-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Noto Sans KR','Hiragino Sans',sans-serif";
  const html = `<div style="background:#ffffff;padding:32px 16px;font-family:${font};color:#171717;font-size:14px;line-height:1.7">
<div style="max-width:560px;margin:0 auto">
<p style="margin:0 0 28px;font-size:15px;font-weight:700;letter-spacing:.18em">PLANT MATTER</p>
<p style="margin:0 0 12px;font-size:20px;font-weight:700">${esc(L.title)}</p>
<p style="margin:0 0 24px;color:#444">${esc(L.lead)}</p>
${img ? `<a href="${esc(link)}" style="display:block;margin:0 0 16px"><img src="${esc(img)}" alt="${esc(name)}" width="240" style="display:block;width:240px;max-width:100%;height:auto;border:0;background:#f5f5f5"></a>` : ''}
<table role="presentation" style="border-collapse:collapse;width:100%">
<tr><th style="text-align:left;vertical-align:top;width:110px;padding:10px 12px 10px 0;border-top:1px solid #e8e8e8;color:#777;font-weight:400;font-size:13px">${esc(L.product)}</th><td style="padding:10px 0;border-top:1px solid #e8e8e8">${esc(name)}${p.preorder_ship ? ` (${esc(L.pre)})` : ''}</td></tr>
<tr><th style="text-align:left;vertical-align:top;width:110px;padding:10px 12px 10px 0;border-top:1px solid #e8e8e8;color:#777;font-weight:400;font-size:13px">${esc(L.price)}</th><td style="padding:10px 0;border-top:1px solid #e8e8e8">${esc(price)}</td></tr>
<tr><td colspan="2" style="border-top:1px solid #e8e8e8;font-size:0;line-height:0">&nbsp;</td></tr></table>
<p style="margin:24px 0 0"><a href="${esc(link)}" style="display:inline-block;padding:11px 20px;border:1px solid #171717;background:#171717;color:#ffffff;text-decoration:none;font-size:13px">${esc(L.btn)}</a></p>
<p style="margin:32px 0 0;color:#777;font-size:12px">${esc(note)}${off ? ` <a href="${esc(off)}" style="color:#777">${esc(L.off)}</a>` : ''}<br>${esc(M[lang].contact)}: <a href="mailto:${esc(BIZ.email)}" style="color:#777">${esc(BIZ.email)}</a> · ${esc(BIZ.phone)}</p>
<p style="margin:16px 0 0;padding-top:16px;border-top:1px solid #e8e8e8;color:#999;font-size:11px;line-height:1.6">${esc(BIZ.name)} | ${esc(M[lang].ceo)} ${esc(BIZ.ceo)} | ${esc(M[lang].bizNo)} ${esc(BIZ.bizNo)} | ${esc(M[lang].mailOrder)} ${esc(BIZ.mailOrderNo)}<br>${esc(BIZ.addr)}</p>
</div></div>`;
  const textBody = [L.title, '', L.lead, '', `${L.product}: ${name}`, `${L.price}: ${price}`, '', `${L.btn}: ${link}`, '', note, ...(off ? [`${L.off}: ${off}`] : [])].join('\n');
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resend}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [a.email], reply_to: BIZ.email, subject: `[PLANT MATTER] ${L.title} — ${name}`.slice(0, 150), html, text: textBody }),
    });
    return r.ok ? '' : `resend ${r.status}: ${(await r.text()).slice(0, 250)}`;
  } catch (e) { return `resend: ${String(e).slice(0, 250)}`; }
};

const sendRestock = async (id: string) => {
  const p = await getProduct(id);
  if (!onSaleRow(p)) return { sent: 0, failed: 0, onSale: false };
  const now = new Date().toISOString();
  const cool = new Date(Date.now() - RESTOCK_COOLDOWN_MIN * 60e3).toISOString();
  // 아직 안 보낸 신청을 먼저 '보냄'으로 표시하며 가져옴 → 동시에 불려도 같은 신청을 두 번 잡지 않음
  // 마지막 알림 뒤 1시간 안이면 건너뜀 (결제 실패 · 취소로 잠깐 품절됐다 돌아올 때 메일이 거듭 가지 않게 — 기다리는 상태로 남아 다음 입고 때 감)
  const coolOr = encodeURIComponent(`(last_notified_at.is.null,last_notified_at.lt."${cool}")`);
  const cr = await api(`/rest/v1/restock_alerts?product_id=eq.${encodeURIComponent(id)}&notified_at=is.null&or=${coolOr}&select=id,email,lang,site,token,repeat`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ notified_at: now, mail_error: null }),
  });
  if (!cr.ok) { console.error('restock claim', cr.status, await cr.text()); return { sent: 0, failed: 0, onSale: true }; }
  const rows = await cr.json() as Record<string, any>[];
  let sent = 0, failed = 0;
  for (const a of rows) {
    const err = await mailRestock(a, p!);
    if (err) {   // 못 보냈으면 다시 기다리는 신청으로 (다음에 재고가 바뀔 때 또 시도)
      failed++;
      console.error('restock mail', a.id, err);
      await api(`/rest/v1/restock_alerts?id=eq.${a.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ notified_at: null, mail_error: err.slice(0, 300) }) });
    } else {
      sent++;
      await api(`/rest/v1/restock_alerts?id=eq.${a.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ last_notified_at: now }) });
    }
  }
  return { sent, failed, onSale: true };
};

const handleRestockSub = async (req: Request, b: Record<string, unknown>) => {
  const id = String(b.id ?? '');
  const email = text(b.email, 200).toLowerCase();
  const bad: string[] = [];
  if (!ID_RE.test(id)) bad.push('id');
  if (!EMAIL_RE.test(email)) bad.push('email');
  if (b.agree !== true) bad.push('agree');
  if (bad.length) return json(req, 400, { error: 'invalid', fields: bad });
  const p = await getProduct(id);
  if (!p || p.status === 'hidden') return json(req, 404, { error: 'notfound' });
  if (onSaleRow(p)) return json(req, 409, { error: 'available' });   // 지금 살 수 있음 — 신청 받지 않음
  const ipHash = await ipHashOf(req);
  if (ipHash) {
    const since = new Date(Date.now() - 3600e3).toISOString();
    const r = await api(`/rest/v1/restock_alerts?select=id&ip_hash=eq.${ipHash}&created_at=gte.${since}&limit=${RESTOCK_PER_HOUR}`);
    if (r.ok && (await r.json()).length >= RESTOCK_PER_HOUR) return json(req, 429, { error: 'rate' });
  }
  // 보관 기간이 지난 신청 · 보낸 기록 지우기 — 예전(한 번) 신청: 보낸 날부터 30일 · 못 보내면 1년 / 반복 신청: 신청일(다시 신청한 날)과 마지막 알림일이 모두 1년 지난 것
  const sentCut = new Date(Date.now() - RESTOCK_SENT_KEEP_DAYS * 864e5).toISOString();
  const waitCut = new Date(Date.now() - RESTOCK_WAIT_KEEP_DAYS * 864e5).toISOString();
  await api(`/rest/v1/restock_alerts?or=(and(repeat.is.false,notified_at.lt."${sentCut}"),and(repeat.is.false,notified_at.is.null,created_at.lt."${waitCut}"),and(repeat.is.true,consent_at.lt."${waitCut}",or(last_notified_at.is.null,last_notified_at.lt."${waitCut}")))`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });

  const userId = await userIdOf(req);
  const lang = b.lang === 'en' || b.lang === 'ja' ? b.lang : 'ko';
  const site = b.site === 'm' ? 'm' : 'pc';
  const nowIso = new Date().toISOString();
  /* 같은 상품에 이미 있는 신청 (같은 이메일 · 회원은 같은 계정) — 새 줄을 만들지 않음 (사장님 지시 2026-12-22 '같은 제품이 중복으로 등록되지 않게') */
  const ors = [`email.eq."${email}"`];   // 이메일의 . @ + 는 따옴표 · 주소 인코딩으로 (PostgREST or= 안)
  if (userId) ors.push(`user_id.eq.${userId}`);
  const ex = await api(`/rest/v1/restock_alerts?product_id=eq.${encodeURIComponent(id)}&or=${encodeURIComponent(`(${ors.join(',')})`)}&select=id,email,user_id,notified_at,repeat&order=created_at.desc`);
  const found = ex.ok ? await ex.json() as Record<string, any>[] : [];
  if (found.length) {
    const keep = found.find((x) => userId && x.user_id === userId) ?? found[0];
    for (const x of found) if (x.id !== keep.id) await api(`/rest/v1/restock_alerts?id=eq.${x.id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });   // 이메일 줄 · 회원 줄이 따로 있었으면 하나로
    const waiting = keep.notified_at === null && keep.repeat === true;
    const patch: Record<string, unknown> = waiting
      ? (userId && !keep.user_id ? { user_id: userId } : {})   // 이미 기다리는 중 — 회원 본인 것이면 회원으로 이어 둠
      : { repeat: true, notified_at: null, mail_error: null, consent_at: nowIso, lang, site, ip_hash: ipHash, ...(userId ? { user_id: userId, email } : {}) };   // 보냈던 신청 · 예전(한 번) 신청 → 새 동의로 다시 기다리는 상태로
    if (Object.keys(patch).length) {
      const up = await api(`/rest/v1/restock_alerts?id=eq.${keep.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(patch) });
      if (!up.ok) { console.error('restock resub', up.status, await up.text()); return json(req, 500, { error: 'server' }); }
    }
    const again0 = await getProduct(id);
    if (!waiting && onSaleRow(again0)) await sendRestock(id);
    return json(req, 200, { ok: true, dup: waiting, email: maskEmail(email) });
  }
  const token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (x) => x.toString(16).padStart(2, '0')).join('');
  const r = await api('/rest/v1/restock_alerts', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ product_id: id, email, user_id: userId, lang, site, token, ip_hash: ipHash, consent_at: nowIso, repeat: true }),
  });
  if (r.status === 409) return json(req, 200, { ok: true, dup: true, email: maskEmail(email) });   // 동시에 두 번 눌렀을 때
  if (!r.ok) { console.error('restock sub', r.status, await r.text()); return json(req, 500, { error: 'server' }); }
  // 신청하는 사이에 다시 판매 중이 됐으면 바로 보냄
  const again = await getProduct(id);
  if (onSaleRow(again)) await sendRestock(id);
  return json(req, 200, { ok: true, token, email: maskEmail(email) });
};

/* token(이 기기) 또는 로그인한 회원으로 이 상품의 기다리는 신청 찾기 */
const restockFilter = async (req: Request, b: Record<string, unknown>, pendingOnly = true) => {
  const id = String(b.id ?? '');
  if (!ID_RE.test(id)) return null;
  const token = String(b.token ?? '');
  const ors: string[] = [];
  if (/^[a-f0-9]{36}$/.test(token)) ors.push(`token.eq.${token}`);
  const userId = await userIdOf(req);
  if (userId) ors.push(`user_id.eq.${userId}`);
  if (!ors.length) return '';
  return `product_id=eq.${encodeURIComponent(id)}${pendingOnly ? '&notified_at=is.null' : ''}&or=(${ors.join(',')})`;
};
const handleRestockState = async (req: Request, b: Record<string, unknown>) => {
  const f = await restockFilter(req, b);
  if (f === null) return json(req, 400, { error: 'invalid' });
  if (!f) return json(req, 200, { ok: true, pending: false });
  const r = await api(`/rest/v1/restock_alerts?${f}&select=email&limit=1`);
  const rows = r.ok ? await r.json() : [];
  return json(req, 200, { ok: true, pending: rows.length > 0, email: rows[0] ? maskEmail(rows[0].email) : '' });
};
const handleRestockUnsub = async (req: Request, b: Record<string, unknown>) => {
  const f = await restockFilter(req, b, false);   // 반복 신청은 보낸 뒤에도 남아 있으니 모두 지움 (메일의 '그만 받기' · 마이페이지 [신청 취소])
  if (f === null) return json(req, 400, { error: 'invalid' });
  if (f) await api(`/rest/v1/restock_alerts?${f}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
  return json(req, 200, { ok: true });
};
const handleRestockSend = async (req: Request, b: Record<string, unknown>) => {
  const id = String(b.id ?? '');
  if (!ID_RE.test(id)) return json(req, 400, { error: 'invalid' });
  return json(req, 200, { ok: true, ...(await sendRestock(id)) });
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
  const esc48 = /\/(escrow-(?:pc|m|noti))\/?$/.exec(url.pathname)?.[1];   // 에스크로 구매 결정이 돌아오는 곳 · 상태 변경 통보
  if (esc48) {
    if (req.method !== 'POST') return new Response('ok');
    try { return esc48 === 'escrow-noti' ? await handleEscrowNoti(req) : await handleEscrowReturn(req, esc48.slice(7)); } catch (e) {
      console.error(esc48, e);
      return esc48 === 'escrow-noti' ? new Response('cd_rslt=9999&msg_rslt=server', { status: 500 }) : redirect(`${SITES[esc48.slice(7)]}/order/`);
    }
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== 'POST') return json(req, 405, { error: 'method' });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json(req, 400, { error: 'invalid' }); }
  try {
    if (b.action === 'create') return await handleCreate(req, b);
    if (b.action === 'status') return await handleStatus(req, b);
    if (b.action === 'lookup') return await handleLookup(req, b);
    if (b.action === 'cancel') return await handleCancel(req, b);
    if (b.action === 'cancel_accept') return await handleCancelAccept(req, b);
    if (b.action === 'admin_cancel') return await handleAdminCancel(req, b);
    if (b.action === 'ship') return await handleShip(req, b);
    if (b.action === 'escrow_dlv') return await handleEscrowDlv(req, b);
    if (b.action === 'escrow_confirm') return await handleEscrowConfirm(req, b);
    if (b.action === 'restock_sub') return await handleRestockSub(req, b);
    if (b.action === 'restock_state') return await handleRestockState(req, b);
    if (b.action === 'restock_unsub') return await handleRestockUnsub(req, b);
    if (b.action === 'restock_send') return await handleRestockSend(req, b);
    return json(req, 400, { error: 'invalid' });
  } catch (e) {
    console.error(e);
    return json(req, 500, { error: 'server' });
  }
});
