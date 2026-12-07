-- web23 · 결제대행을 KG이니시스(INIpay PRO)로 (2026-12)
-- ▸ payment_key 칸에는 이니시스 승인 TID 를 저장 (취소할 때 씀) · pay_info.type = CARD | BANK | VBANK
-- ▸ view_key: 결과 화면(/checkout/success/)이 주문 요약을 다시 읽을 때 쓰는 열쇠 (주문할 때 그 브라우저에만 줌 · Edge Function 'shop-payment' action=status)
--   회원은 자기 주문을 읽을 수 있으므로(RLS) 이 칸이 보여도 남의 주문을 읽을 수는 없음
-- 여러 번 실행해도 안전합니다.
alter table public.shop_orders add column if not exists view_key text;
