-- PLANT MATTER — web36: 재입고 알림 (사장님 지시 2026-12-14)
-- 품절 상품 화면의 [재입고 알림 신청] → 이메일 + 개인정보 동의 → Edge Function 'shop-payment' (action=restock_sub)
-- 다시 판매 중이 되면(상태 '판매 중' · 재고 0 아님 · 프리오더 마감 아님) 신청한 사람에게 메일을 한 번 보냄
--   ▸ 관리자가 재고 · 상태를 바꾸든, 주문 취소 · 결제 실패로 재고가 돌아오든 아래 트리거가 결제 서버(action=restock_send)를 부름
--   ▸ 결제 서버가 다시 DB 로 판매 중인지 확인하고, 아직 안 보낸 신청만 골라(notified_at) 메일 — 여러 번 불려도 한 번만 감
-- 보관: 알림을 보낸 날부터 30일 · 보내지 못한 신청은 신청일부터 1년 (새 신청이 들어올 때 지난 것을 지움 · 개인정보처리방침)
-- 넣기 · 지우기는 Edge Function(서버 키)만 — 사이트에서 표에 바로 쓰지 못함 · 관리자는 상품별 신청 수를 봄
-- 여러 번 실행해도 안전합니다.

create extension if not exists pg_net;

create table if not exists public.restock_alerts (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  product_id  text not null references public.shop_products (id) on delete cascade,
  email       text not null check (char_length(email) between 3 and 200),
  user_id     uuid references auth.users (id) on delete cascade,   -- 로그인한 채로 신청하면 (탈퇴하면 함께 지움)
  lang        text not null default 'ko' check (lang in ('ko', 'en', 'ja')),
  site        text not null default 'pc' check (site in ('pc', 'm')),   -- 메일의 상품 링크를 PC · 모바일 중 신청한 쪽으로
  token       text not null,   -- 신청 취소용 (신청한 기기에만 저장)
  consent_at  timestamptz not null default now(),
  ip_hash     text,
  notified_at timestamptz,     -- 알림 메일을 보낸 때 (보내는 중이면 잠깐 먼저 찍힘)
  mail_error  text
);
create unique index if not exists restock_alerts_once on public.restock_alerts (product_id, lower(email)) where notified_at is null;
create index if not exists restock_alerts_wait on public.restock_alerts (product_id) where notified_at is null;
create index if not exists restock_alerts_ip on public.restock_alerts (ip_hash, created_at desc);
create index if not exists restock_alerts_user on public.restock_alerts (user_id) where user_id is not null;

alter table public.restock_alerts enable row level security;
drop policy if exists restock_alerts_read on public.restock_alerts;
create policy restock_alerts_read on public.restock_alerts for select to authenticated
  using ((user_id is not null and user_id = auth.uid()) or public.is_app_admin());
drop policy if exists restock_alerts_admin_delete on public.restock_alerts;
create policy restock_alerts_admin_delete on public.restock_alerts for delete to authenticated using (public.is_app_admin());
revoke all on public.restock_alerts from anon;
revoke insert, update on public.restock_alerts from authenticated;
grant select, delete on public.restock_alerts to authenticated;

/* 판매 중인지 — 결제 서버(shop-payment onSaleRow)와 같게 */
create or replace function public.shop_product_on_sale(p public.shop_products)
returns boolean language sql stable set search_path = public as $$
  select p.status = 'available' and (p.stock is null or p.stock > 0)
     and (p.preorder_until is null or p.preorder_until >= (now() at time zone 'Asia/Seoul')::date);
$$;

/* 다시 판매 중이 됐고 기다리는 신청이 있으면 결제 서버에 알림 보내기를 부탁 (커밋된 뒤 pg_net 이 보냄) */
create or replace function public.restock_kick()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.shop_product_on_sale(new)
     and exists (select 1 from public.restock_alerts a where a.product_id = new.id and a.notified_at is null) then
    perform net.http_post(
      url := 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/shop-payment',
      body := jsonb_build_object('action', 'restock_send', 'id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 20000
    );
  end if;
  return new;
exception when others then
  raise warning 'restock_kick %: %', new.id, sqlerrm;   -- 알림 부탁이 실패해도 상품 저장 · 주문은 그대로
  return new;
end $$;
revoke all on function public.restock_kick() from public, anon, authenticated;

drop trigger if exists shop_products_restock on public.shop_products;
create trigger shop_products_restock
  after update of status, stock, preorder_until on public.shop_products
  for each row execute function public.restock_kick();
