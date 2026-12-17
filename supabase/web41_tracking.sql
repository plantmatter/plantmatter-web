-- PLANT MATTER — 배송 추적 (사장님 지시 2026-12-17 · 네이버 주문처럼 사이트 안에서 배송 단계)
-- 송장번호를 넣으면 결제 서버(shop-payment)가 딜리버리트래커(tracker.delivery)에서 배송 단계를 읽어 여기에 저장
-- 고객: 마이페이지 주문 내역(본인 주문 읽기 RLS 그대로) · 비회원 주문 조회(결제 서버 action=lookup · track) · 관리자: 주문 관리
-- 비밀값 TRACKER_CLIENT_ID · TRACKER_CLIENT_SECRET 이 없으면 이 칸은 비어 있고 화면은 택배사 조회 링크만

-- { state: 'IN_TRANSIT', events: [{ time, code, status, desc, where }], checkedAt, error? }
alter table public.shop_orders add column if not exists tracking jsonb;
comment on column public.shop_orders.tracking is '배송 추적 (딜리버리트래커 · 결제 서버가 저장) — state · events · checkedAt · error(not_found | auth | …)';

-- 매일: 배송 중 주문의 상태 변화 알림(웹훅)을 48시간으로 다시 늘리고 오래 안 읽은 것은 다시 읽음 (배달 완료면 배송 완료로)
-- 매일 01:10 UTC = 한국 오전 10:10
create extension if not exists pg_cron;
select cron.unschedule('track-daily') where exists (select 1 from cron.job where jobname = 'track-daily');
select cron.schedule('track-daily', '10 1 * * *', $$
  select net.http_post(
    url := 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/shop-payment',
    body := '{"action":"track_cron"}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);

-- 확인: select id, status, courier, tracking_no, tracking from public.shop_orders where status in ('shipped','delivered') order by shipped_at desc limit 10;
--       select jobname, schedule from cron.job;
