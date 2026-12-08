-- PLANT MATTER WEB / 26 — 적립금 (사장님 지시 2026-12)
-- ▸ 회원이 산 주문이 '배송 완료'가 되면 상품 금액(배송비 제외)의 1% 를 적립 (원 단위 버림)
-- ▸ '배송 완료'에서 다른 상태로 되돌리면(관리자 '배송 중으로 되돌리기' 등) 그 주문 적립분을 자동 회수
-- ▸ 테스트 결제(test = true) 주문은 적립하지 않음 · 비회원 주문(user_id 없음)도 적립하지 않음
-- ▸ 유효기간 없음 · 지금은 적립만 (결제할 때 쓰는 기능은 나중에) · 회원 탈퇴 시 함께 삭제 (on delete cascade)
-- 적립률을 바꾸려면 아래 shop_points_rate() 의 값을 고치고, assets/js/account.js · checkout.js 의 POINT_RATE 도 같게 맞춰 주세요.
-- 여러 번 실행해도 안전합니다.

-- 적립금 내역 (한 줄 = 적립 · 회수 · 관리자 조정 한 번)
create table if not exists public.shop_points (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id text references public.shop_orders(id) on delete set null,
  kind text not null check (kind in ('earn', 'revoke', 'adjust')),   -- earn: 배송 완료 적립 · revoke: 되돌림 회수 · adjust: 관리자 조정
  amount integer not null check (amount <> 0),                        -- 적립 +, 회수 −
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists shop_points_user_idx on public.shop_points (user_id, created_at desc);
create index if not exists shop_points_order_idx on public.shop_points (order_id);

alter table public.shop_points enable row level security;
drop policy if exists "Own points read" on public.shop_points;
create policy "Own points read" on public.shop_points for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_app_admin()));
revoke all on public.shop_points from anon, authenticated;
grant select on public.shop_points to authenticated;   -- 쓰기는 아래 함수(트리거)만

create or replace function public.shop_points_rate()
returns numeric language sql immutable set search_path = '' as $$ select 0.01::numeric $$;   -- 1%

-- 주문 상태가 바뀔 때: 배송 완료가 되면 적립 · 배송 완료에서 벗어나면 회수 (같은 주문 줄을 잠근 채 실행되어 두 번 적립되지 않음)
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
    v_earn := floor(greatest(coalesce(new.subtotal, new.amount - coalesce(new.shipping, 0), 0), 0) * public.shop_points_rate())::integer;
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

drop trigger if exists shop_points_on_order on public.shop_orders;
create trigger shop_points_on_order
  after update of status on public.shop_orders
  for each row when (old.status is distinct from new.status)
  execute function public.shop_points_on_order();

-- 보유 적립금 (본인)
create or replace function public.my_points()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(p.amount), 0)::integer from public.shop_points p where p.user_id = (select auth.uid());
$$;
revoke all on function public.my_points() from public, anon;
grant execute on function public.my_points() to authenticated;
