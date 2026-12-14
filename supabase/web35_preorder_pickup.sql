-- web35: 프리오더 · 방문 수령 (사장님 지시 2026-12-14)
--   상품: preorder_ship (이 날부터 순차 발송 — 있으면 프리오더 상품) · preorder_until (주문 마감일, 한국 날짜 · 없으면 수량이 다 찰 때까지)
--   주문: delivery ('ship' 택배 배송 · 'pickup' 방문 수령) · preorder (프리오더 주문) · ship_from (발송 예정일 · 상품 중 가장 늦은 날)
--   프리오더 상품은 일반 상품과 한 주문에 담을 수 없음 (결제 서버 shop-payment 가 확인)

alter table public.shop_products
  add column if not exists preorder_ship date,
  add column if not exists preorder_until date;
alter table public.shop_products drop constraint if exists shop_products_preorder_chk;
alter table public.shop_products add constraint shop_products_preorder_chk
  check (preorder_until is null or preorder_ship is not null);
comment on column public.shop_products.preorder_ship is '프리오더 발송 예정일 (이 날부터 순차 발송) — 있으면 프리오더 상품';
comment on column public.shop_products.preorder_until is '프리오더 주문 마감일 (한국 날짜, 이 날까지 주문 가능) — 없으면 수량이 다 찰 때까지';

alter table public.shop_orders
  add column if not exists delivery text not null default 'ship',
  add column if not exists preorder boolean not null default false,
  add column if not exists ship_from date;
alter table public.shop_orders drop constraint if exists shop_orders_delivery_chk;
alter table public.shop_orders add constraint shop_orders_delivery_chk check (delivery in ('ship', 'pickup'));
comment on column public.shop_orders.delivery is '수령 방법: ship 택배 배송 · pickup 방문 수령 (배송비 없음)';
comment on column public.shop_orders.preorder is '프리오더 주문 (발송 예정일 ship_from 에 동의하고 결제)';
comment on column public.shop_orders.ship_from is '프리오더 발송 예정일 (주문 상품 중 가장 늦은 날)';

-- 재고 잡기: 마감일이 지난 프리오더 상품은 품절처럼 막음 (그 밖은 web30 과 같음)
create or replace function public.shop_order_reserve(p_id text)
 returns text
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
    if not found or p.status <> 'available' or p.price is null or (p.stock is not null and p.stock < q)
       or (p.preorder_until is not null and p.preorder_until < (now() at time zone 'Asia/Seoul')::date) then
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
end $function$;
