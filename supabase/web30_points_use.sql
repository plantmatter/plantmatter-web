-- PLANT MATTER WEB / 30 — 적립금을 결제에 쓰기 (사장님 지시 2026-12: "적립금은 바로바로 사용할 수 있게")
-- web26 (적립금) · web27 다음에 실행. 여러 번 실행해도 안전합니다.
-- ▸ 회원이 주문/결제 화면에서 보유 적립금을 1원 단위로 사용 (최소 사용 금액 · 사용 한도 없음 — 결제 금액(상품 + 배송비)까지)
--   남은 결제 금액이 0원이면 결제창 없이 바로 결제 완료 · 1~999원이 남으면 결제창 최소 금액(1,000원) 때문에 사용 금액을 조정해야 함 (shop-payment)
-- ▸ 차감 시점: 재고를 잡을 때(shop_order_reserve) 함께 — 잔액이 모자라면 결제하지 않음
--   주문이 실패 · 취소되면(shop_order_release) 쓴 적립금을 그대로 돌려줌 (kind 'refund')
-- ▸ 테스트 결제(test) 주문은 재고처럼 잔액 확인만 하고 실제로 빼지 않음
-- ▸ 적립(배송 완료 1%)은 적립금으로 낸 부분을 뺀 상품 금액 기준 — (상품 금액 − 사용 적립금) × 1%
-- ▸ 주문 표 shop_orders.amount 는 이제 '실제 결제 금액'(= 상품 + 배송비 − 사용 적립금), points_used 에 사용 적립금

alter table public.shop_orders add column if not exists points_used integer not null default 0;
alter table public.shop_orders drop constraint if exists shop_orders_points_used_check;
alter table public.shop_orders add constraint shop_orders_points_used_check check (points_used >= 0);
-- 적립금으로 전부 내면 실제 결제 금액이 0원 (web10 의 amount > 0 → 0 이상, 적립금을 안 썼으면 여전히 1원 이상)
alter table public.shop_orders drop constraint if exists shop_orders_amount_check;
alter table public.shop_orders add constraint shop_orders_amount_check check (amount > 0 or (amount = 0 and points_used > 0));

-- 적립금 내역 종류: earn 적립 · revoke 적립 회수 · adjust 관리자 조정 · use 결제에 사용(−) · refund 실패 · 취소로 반환(+)
alter table public.shop_points drop constraint if exists shop_points_kind_check;
alter table public.shop_points add constraint shop_points_kind_check check (kind in ('earn', 'revoke', 'adjust', 'use', 'refund'));

-- 결제 서버(shop-payment)가 잔액을 확인할 때
create or replace function public.shop_points_balance(p_user uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(p.amount), 0)::integer from public.shop_points p where p.user_id = p_user;
$$;
revoke all on function public.shop_points_balance(uuid) from public, anon, authenticated;
grant execute on function public.shop_points_balance(uuid) to service_role;

-- 재고 잡기 + 적립금 빼기 (하나라도 안 되면 모두 취소 → 결제하지 않음)
create or replace function public.shop_order_reserve(p_id text) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.shop_orders;
  it jsonb;
  q integer;
  p public.shop_products;
  v_bal integer;
begin
  select * into o from public.shop_orders where id = p_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.status <> 'pending' then return o.status; end if;
  for it in select * from jsonb_array_elements(o.items) loop
    q := (it ->> 'qty')::integer;
    select * into p from public.shop_products where id = it ->> 'id' for update;
    if not found or p.status <> 'available' or p.price is null or (p.stock is not null and p.stock < q) then
      raise exception 'soldout:%', it ->> 'id';
    end if;
    if not o.test and p.stock is not null then
      update public.shop_products set stock = stock - q, updated_at = now() where id = p.id;
    end if;
  end loop;
  if coalesce(o.points_used, 0) > 0 then
    if o.user_id is null then raise exception 'points_member'; end if;
    perform pg_advisory_xact_lock(hashtext('shop_points:' || o.user_id::text));   -- 관리자 조정(web27)과 같은 잠금
    select coalesce(sum(x.amount), 0) into v_bal from public.shop_points x where x.user_id = o.user_id;
    if v_bal < o.points_used then raise exception 'points_short'; end if;
    if not o.test then
      insert into public.shop_points (user_id, order_id, kind, amount, note)
      values (o.user_id, o.id, 'use', -o.points_used, '주문 결제에 사용');
    end if;
  end if;
  update public.shop_orders set status = 'reserved', updated_at = now() where id = p_id;
  return 'reserved';
end $$;

-- 실패 · 취소: 재고 되돌림 + 쓴 적립금 반환 (같은 주문에 두 번 돌려주지 않음)
create or replace function public.shop_order_release(p_id text, p_status text, p_reason text) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.shop_orders;
  it jsonb;
  v_used integer;
begin
  if p_status not in ('failed', 'canceled') then raise exception 'bad_status'; end if;
  select * into o from public.shop_orders where id = p_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.status in ('reserved', 'waiting', 'paid') and not o.test then
    for it in select * from jsonb_array_elements(o.items) loop
      update public.shop_products set stock = stock + (it ->> 'qty')::integer, updated_at = now()
        where id = it ->> 'id' and stock is not null;
    end loop;
  end if;
  if o.status in ('pending', 'reserved', 'waiting', 'paid') then
    update public.shop_orders set status = p_status, fail_reason = left(coalesce(p_reason, ''), 300), updated_at = now() where id = p_id;
    if o.user_id is not null then
      select coalesce(sum(x.amount), 0) into v_used from public.shop_points x where x.order_id = p_id and x.kind in ('use', 'refund');
      if v_used < 0 then
        insert into public.shop_points (user_id, order_id, kind, amount, note)
        values (o.user_id, p_id, 'refund', -v_used, case when p_status = 'canceled' then '주문 취소로 반환' else '결제 실패로 반환' end);
      end if;
    end if;
  end if;
end $$;
revoke all on function public.shop_order_reserve(text) from public, anon, authenticated;
revoke all on function public.shop_order_release(text, text, text) from public, anon, authenticated;
grant execute on function public.shop_order_reserve(text) to service_role;
grant execute on function public.shop_order_release(text, text, text) to service_role;

-- 배송 완료 적립: (상품 금액 − 사용 적립금) × 1% — 나머지는 web26 과 같음
create or replace function public.shop_points_on_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_net integer;
  v_earn integer;
begin
  if new.user_id is null or coalesce(new.test, false) then
    return new;
  end if;
  select coalesce(sum(p.amount), 0) into v_net from public.shop_points p
    where p.order_id = new.id and p.kind in ('earn', 'revoke');
  if new.status = 'delivered' and old.status is distinct from 'delivered' and v_net = 0 then
    v_earn := floor(greatest(coalesce(new.subtotal, new.amount + coalesce(new.points_used, 0) - coalesce(new.shipping, 0), 0) - coalesce(new.points_used, 0), 0) * public.shop_points_rate())::integer;
    if v_earn > 0 then
      insert into public.shop_points (user_id, order_id, kind, amount, note)
      values (new.user_id, new.id, 'earn', v_earn, '배송 완료 적립');
    end if;
  elsif old.status = 'delivered' and new.status is distinct from 'delivered' and v_net > 0 then
    insert into public.shop_points (user_id, order_id, kind, amount, note)
    values (new.user_id, new.id, 'revoke', -v_net, '배송 완료 취소로 회수');
  end if;
  return new;
end $$;
revoke all on function public.shop_points_on_order() from public, anon, authenticated;
