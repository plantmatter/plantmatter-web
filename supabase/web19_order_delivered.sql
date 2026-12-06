-- web19 · 주문 상태에 '배송 완료'(delivered) 추가 (2026-12)
-- 마이페이지 배송 현황: 입금 대기(waiting) › 결제 완료(paid) › 배송 중(shipped) › 배송 완료(delivered)
-- 관리자 주문 탭에서 '발송 완료로 표시' → '배송 완료로 표시' 순서로 바꿈 (assets/js/admin.js · shop_orders_admin_update 정책 그대로)
alter table public.shop_orders drop constraint if exists shop_orders_status_check;
alter table public.shop_orders add constraint shop_orders_status_check
  check (status in ('pending', 'reserved', 'paid', 'waiting', 'shipped', 'delivered', 'failed', 'canceled'));
