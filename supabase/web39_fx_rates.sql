-- 참고 금액용 환율 (사장님 지시 2026-12-17)
-- 영어 화면은 달러, 일본어 화면은 엔으로 '대략 얼마'를 원화 옆에 보여 줌 — 결제는 원화(KRW) 그대로
-- 값은 Edge Function fx-rates 가 하루 한 번 공개 환율(유럽중앙은행 기준)에서 받아 저장 (pg_cron → pg_net)
create table if not exists public.fx_rates (
  base text primary key default 'KRW' check (base = 'KRW'),
  rates jsonb not null,            -- 1원 = ? { "USD": 0.00068, "JPY": 0.107 }
  rate_date date,                  -- 출처가 밝힌 기준일
  source text,
  updated_at timestamptz not null default now()
);
alter table public.fx_rates enable row level security;
drop policy if exists fx_rates_read on public.fx_rates;
create policy fx_rates_read on public.fx_rates for select using (true);   -- 누구나 읽기 (공개 환율) · 쓰기는 서버(fx-rates 함수)만
grant select on public.fx_rates to anon, authenticated;

create extension if not exists pg_cron;
select cron.unschedule('fx-rates-daily') where exists (select 1 from cron.job where jobname = 'fx-rates-daily');
-- 매일 16:30 UTC (= 한국 새벽 1:30 · 유럽중앙은행이 그날 환율을 낸 뒤)
select cron.schedule('fx-rates-daily', '30 16 * * *', $$
  select net.http_post(
    url := 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/fx-rates',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 20000
  );
$$);
