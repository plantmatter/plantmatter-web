-- web22 · 주문 취소 (네이버 주문처럼, 2026-12)
-- ▸ 관리자가 '결제 확인'(발주 확인)을 누르기 전: 회원이 마이페이지에서 바로 취소 → 토스 결제 취소(환불) → 재고 되돌림 → canceled
-- ▸ 관리자가 결제를 확인한 뒤 · 입금이 끝난 가상계좌 주문(환불 계좌 필요): 회원은 '취소 요청'만 → 관리자가 수락하면 취소 · 거부하면 그대로 발송
-- ▸ 배송 중(shipped) · 배송 완료(delivered): 취소할 수 없음
-- 취소 · 수락은 Edge Function 'shop-payment' (action=cancel · cancel_accept, 서버 키 · 토스 시크릿 키) 만 합니다.
-- 결제 확인 · 취소 거부는 관리자 화면이 바로 저장 (shop_orders_admin_update 정책 그대로). 회원은 이 칸들을 바꿀 수 없음 (update 는 관리자만)
-- 여러 번 실행해도 안전합니다.
alter table public.shop_orders add column if not exists confirmed_at        timestamptz;   -- 관리자 결제 확인 (발주 확인)
alter table public.shop_orders add column if not exists cancel_requested_at timestamptz;   -- 회원의 취소 요청 (관리자 수락 기다림)
alter table public.shop_orders add column if not exists cancel_reason       text;          -- 취소 사유 (회원이 고른 사유 · 메모)
alter table public.shop_orders add column if not exists cancel_rejected_at  timestamptz;   -- 관리자가 취소 요청을 거부한 때
alter table public.shop_orders add column if not exists canceled_at         timestamptz;   -- 취소(환불)된 때

alter table public.shop_orders drop constraint if exists shop_orders_cancel_reason_len;
alter table public.shop_orders add constraint shop_orders_cancel_reason_len check (cancel_reason is null or length(cancel_reason) <= 300);

-- 확인: select id, status, confirmed_at, cancel_requested_at, cancel_reason, cancel_rejected_at, canceled_at from public.shop_orders order by created_at desc limit 20;
