-- PLANT MATTER — web43: 재고 0 ⇔ 품절 자동 맞춤 (사장님 지시 2026-12-22 '재고가 0이 되면 자동으로 품절 처리, 품절 처리 시 재고가 바로 0으로')
-- 관리자 화면(admin.js)도 칸을 바로 맞추지만, 주문 · 결제로 재고가 0이 될 때(shop_order_reserve)와 취소 · 실패로 돌아올 때(shop_order_release)도
-- 같게 하려고 DB 에서 맞춤 — 저장되는 모든 길에서 늘 아래 규칙
--   ▸ 상태를 '품절'로 바꾸면 → 재고 0
--   ▸ 재고가 0이 되면 (판매 중이던 상품) → 상태 '품절'
--   ▸ 품절 상품의 재고를 1 이상으로 넣으면 (상태는 그대로 둔 채) → 상태 '판매 중' (= 재입고 · 재입고 알림 메일이 나감 — web36 트리거)
--   ▸ 재고 0 인 채로 '판매 중'으로 바꾸면 → 그대로 '품절' (관리자 화면은 이때 재고 칸을 1 로 채워 줌)
--   ▸ '숨김'은 건드리지 않음 · 재고 칸을 비우면(관리 안 함) 판매 중은 그대로, 품절은 재고 0
-- 여러 번 실행해도 안전합니다.

create or replace function public.shop_products_stock_status()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    -- 상태를 직접 바꿈
    if new.status = 'soldout' then
      new.stock := 0;
    elsif new.status = 'available' and new.stock = 0 then
      new.status := 'soldout';
    end if;
  elsif tg_op = 'UPDATE' and new.stock is distinct from old.stock then
    -- 재고만 바뀜 (관리자 · 주문 · 취소)
    if new.status = 'available' and new.stock = 0 then
      new.status := 'soldout';
    elsif new.status = 'soldout' and new.stock > 0 then
      new.status := 'available';
    elsif new.status = 'soldout' and new.stock is null then
      new.stock := 0;
    end if;
  elsif tg_op = 'INSERT' then
    if new.status = 'soldout' then
      new.stock := 0;
    elsif new.status = 'available' and new.stock = 0 then
      new.status := 'soldout';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.shop_products_stock_status() from public, anon, authenticated;

drop trigger if exists shop_products_stock_status on public.shop_products;
create trigger shop_products_stock_status
  before insert or update of status, stock on public.shop_products
  for each row execute function public.shop_products_stock_status();

-- 지금 어긋난 상품 맞추기 (품절인데 재고 칸이 비어 있던 것 → 0 · 판매 중인데 재고 0 → 품절)
update public.shop_products set stock = 0 where status = 'soldout' and (stock is null or stock > 0);
update public.shop_products set status = 'soldout' where status = 'available' and stock = 0;
