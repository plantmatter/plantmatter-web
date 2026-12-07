-- web23 · 송장번호 · 고객 주문 메일 (2026-12)
-- ▸ 관리자 주문 탭 '발송 처리': 택배사 · 송장번호를 넣으면 Edge Function 'shop-payment' (action=ship) 가
--   주문을 배송 중(shipped)으로 바꾸고 고객에게 발송 안내 메일 (배송 조회 링크)
-- ▸ 마이페이지 주문 내역에 택배사 · 송장번호 · [배송 조회]
-- ▸ 고객 메일(주문 완료 · 입금 안내 · 입금 확인 · 발송 · 취소)을 보낸 기록 mail_log — 같은 메일을 두 번 보내지 않게
--   예: {"paid": "2026-12-07T10:00:00Z", "shipped": "…", "shipped_error": "resend 422: …"}
-- 택배사 코드와 배송 조회 주소: assets/js/shop.js 의 COURIERS (서버는 supabase/functions/shop-payment/index.ts 의 COURIERS — 같게)
-- 여러 번 실행해도 안전합니다.
alter table public.shop_orders add column if not exists courier     text;          -- 택배사 코드 (cj · epost · hanjin · lotte · logen · kdexp · direct · etc)
alter table public.shop_orders add column if not exists tracking_no text;          -- 송장번호 (숫자 · 영문 · '-')
alter table public.shop_orders add column if not exists shipped_at  timestamptz;   -- 발송 처리한 때
alter table public.shop_orders add column if not exists mail_log    jsonb;         -- 고객 메일 기록

alter table public.shop_orders drop constraint if exists shop_orders_courier_len;
alter table public.shop_orders add constraint shop_orders_courier_len check (courier is null or courier ~ '^[a-z]{2,20}$');
alter table public.shop_orders drop constraint if exists shop_orders_tracking_no_fmt;
alter table public.shop_orders add constraint shop_orders_tracking_no_fmt check (tracking_no is null or tracking_no ~ '^[A-Za-z0-9-]{4,40}$');

-- ---------- 고객 메일 기록: p_only_new 이면 그 칸이 비어 있을 때만 적고 true (이미 있으면 false → 보내지 않음) ----------
create or replace function public.shop_order_mail_mark(p_id text, p_key text, p_val text, p_only_new boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  if p_key !~ '^[a-z_]{2,40}$' then raise exception 'bad_key'; end if;
  update public.shop_orders
     set mail_log = coalesce(mail_log, '{}'::jsonb) || jsonb_build_object(p_key, left(coalesce(p_val, ''), 300))
   where id = p_id and (not p_only_new or not (coalesce(mail_log, '{}'::jsonb) ? p_key));
  get diagnostics n = row_count;
  return n > 0;
end $$;

revoke all on function public.shop_order_mail_mark(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.shop_order_mail_mark(text, text, text, boolean) to service_role;

-- 확인: select id, status, courier, tracking_no, shipped_at, mail_log from public.shop_orders order by created_at desc limit 20;
