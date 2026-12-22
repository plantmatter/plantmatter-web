-- PLANT MATTER — web44: 재입고 알림 = 상품마다 한 번만 등록 · 다시 품절되면 다음 입고 때도 자동으로 (사장님 지시 2026-12-22)
-- '재입고 상품은 같은 제품이 중복으로 등록되지 않게, 단 재입고 후 다시 품절이 되면 자동으로 다음 재입고시에도 알람이 갈 수 있도록'
--   ▸ 같은 상품 · 같은 이메일(회원은 같은 계정)은 한 줄만 — 다시 신청하면 그 줄을 다시 기다리는 상태로 (새 줄을 만들지 않음 · shop-payment handleRestockSub)
--   ▸ repeat = true (2026-12-22 이후 '입고될 때마다' 동의로 신청한 것): 알림을 보낸 뒤 상품이 다시 품절되면 notified_at 을 비워 다음 입고 때 또 보냄
--     예전 신청(repeat = false · '한 번' 동의)은 그대로 한 번만 — 다시 신청하면 새 동의로 repeat 로 바뀜
--   ▸ 알림 요청(restock_kick)은 '품절 → 판매 중'으로 바뀔 때만 — 판매 중인 채 가격 등을 고칠 때는 보내지 않음
--   ▸ 결제 실패 · 취소로 잠깐 품절됐다 돌아올 때 메일이 거듭 가지 않게 서버는 마지막 알림 뒤 1시간 안에는 다시 보내지 않음 (last_notified_at)
--   ▸ 보관: 신청을 취소하면 바로 삭제 · repeat 는 신청일(다시 신청한 날) 또는 마지막 알림일부터 1년 · 예전 신청은 그대로(보낸 날부터 30일 · 못 보내면 1년)
-- 여러 번 실행해도 안전합니다.

alter table public.restock_alerts add column if not exists repeat boolean not null default false;
alter table public.restock_alerts add column if not exists last_notified_at timestamptz;   -- 마지막으로 알림 메일을 보낸 때 (다시 기다리는 중이어도 남음)
update public.restock_alerts set last_notified_at = notified_at where last_notified_at is null and notified_at is not null;

-- 중복 정리: 같은 상품 · 같은 이메일 / 같은 상품 · 같은 회원 → 기다리는 것 먼저, 그다음 최근 것 하나만
delete from public.restock_alerts a using (
  select id, row_number() over (partition by product_id, lower(email) order by (notified_at is null) desc, created_at desc) as rn
  from public.restock_alerts
) d where a.id = d.id and d.rn > 1;
delete from public.restock_alerts a using (
  select id, row_number() over (partition by product_id, user_id order by (notified_at is null) desc, created_at desc) as rn
  from public.restock_alerts where user_id is not null
) d where a.id = d.id and d.rn > 1;

drop index if exists public.restock_alerts_once;
create unique index if not exists restock_alerts_one on public.restock_alerts (product_id, lower(email));
create unique index if not exists restock_alerts_one_user on public.restock_alerts (product_id, user_id) where user_id is not null;

/* 상품이 바뀔 때 (web36 트리거 shop_products_restock · AFTER UPDATE OF status, stock, preorder_until)
   ▸ 판매 중 → 품절: repeat 신청을 다시 기다리는 상태로 (다음 입고 때 또 보냄)
   ▸ 품절 → 판매 중: 기다리는 신청이 있으면 결제 서버에 알림 보내기를 부탁 (커밋된 뒤 pg_net 이 보냄) */
create or replace function public.restock_kick()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  was_on boolean := public.shop_product_on_sale(old);
  now_on boolean := public.shop_product_on_sale(new);
begin
  if was_on and not now_on then
    update public.restock_alerts set notified_at = null, mail_error = null
     where product_id = new.id and repeat and notified_at is not null;
  end if;
  if now_on and not was_on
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
