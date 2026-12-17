-- PLANT MATTER — web33: 주문 관리 통계 (마이페이지 › 관리자 › 주문 관리 · assets/js/admin-orders.js · 사장님 지시 2026-12-10)
-- admin_sales_stats(기간 일수, 테스트 결제 포함?) → 한눈에 · 최근 14일 매출 · 제품별 조회 · 주문 · 판매 수량 · 매출 · 구매율
-- ▸ 매출 = 결제 완료 · 배송 중 · 배송 완료 주문의 실제 결제 금액(amount = 상품 + 배송비 − 적립금) · 입금 대기 · 취소는 빼고 셈
-- ▸ 제품 조회 = 방문 기록(site_visits · web28)의 상품 페이지 /product/?id=… (같은 사람이 30분 안에 다시 본 것은 한 번 · 관리자 기기 · 로봇 제외)
--   조회한 사람 = 날마다 바뀌는 방문자 값으로 하루 한 명 (개인을 알아볼 수 없음)
-- ▸ 구매율 = 그 제품이 들어 있는 주문 수 ÷ 그 제품 페이지를 본 사람 수 (같은 기간)
-- ▸ 관리자(is_app_admin)만 · 여러 번 실행해도 안전합니다.

create or replace function public.admin_sales_stats(p_days integer default 30, p_include_test boolean default false)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_from date;
  r json;
begin
  if not public.is_app_admin() then raise exception 'not admin'; end if;
  v_from := v_today - (v_days - 1);
  with o as (
    select id, status, amount, items, confirmed_at, cancel_requested_at, user_id,
           (created_at at time zone 'Asia/Seoul')::date as day
    from public.shop_orders
    where (p_include_test or not test)
  ), sold as (
    select * from o where status in ('paid', 'shipped', 'delivered')
  ), v as (
    select substring(path from '\?id=([A-Za-z0-9_-]+)$') as pid, count(*) as views, count(distinct (day, visitor)) as visitors
    from public.site_visits
    where day >= v_from and path ~ '^/(ja/)?product/\?id=[A-Za-z0-9_-]+$'
    group by 1
  ), s as (
    select it->>'id' as pid, count(distinct so.id) as orders,
           sum(greatest(coalesce((it->>'qty')::integer, 0), 0)) as qty,
           sum(greatest(coalesce((it->>'price')::integer, 0), 0) * greatest(coalesce((it->>'qty')::integer, 0), 0)) as revenue
    from sold so cross join lateral jsonb_array_elements(case when jsonb_typeof(so.items) = 'array' then so.items else '[]'::jsonb end) it
    where so.day >= v_from and coalesce(it->>'id', '') <> ''
    group by 1
  )
  select json_build_object(
    'days', v_days,
    'from', v_from,
    'today', v_today,
    'sum', json_build_object(
      'today_orders',    (select count(*) from sold where day = v_today),
      'today_sales',     (select coalesce(sum(amount), 0) from sold where day = v_today),
      'period_orders',   (select count(*) from sold where day >= v_from),
      'period_sales',    (select coalesce(sum(amount), 0) from sold where day >= v_from),
      'period_members',  (select count(*) from sold where day >= v_from and user_id is not null),
      'period_canceled', (select count(*) from o where status = 'canceled' and day >= v_from),
      'waiting',         (select count(*) from o where status = 'waiting'),
      'to_confirm',      (select count(*) from o where status = 'paid' and confirmed_at is null and cancel_requested_at is null),
      'to_ship',         (select count(*) from o where status = 'paid' and cancel_requested_at is null),
      'cancel_requests', (select count(*) from o where status = 'paid' and cancel_requested_at is not null),
      'product_views',   (select coalesce(sum(views), 0) from v),
      'product_visitors',(select coalesce(sum(visitors), 0) from v)
    ),
    'daily', (
      select json_agg(json_build_object('day', d.day, 'orders', coalesce(x.n, 0), 'sales', coalesce(x.sales, 0)) order by d.day)
      from (select (v_today - g)::date as day from generate_series(0, 13) g) d
      left join (select day, count(*) as n, sum(amount) as sales from sold group by day) x on x.day = d.day
    ),
    'products', coalesce((
      select json_agg(json_build_object('id', z.pid, 'views', z.views, 'visitors', z.visitors, 'orders', z.orders, 'qty', z.qty, 'revenue', z.revenue))
      from (
        select coalesce(v.pid, s.pid) as pid, coalesce(v.views, 0) as views, coalesce(v.visitors, 0) as visitors,
               coalesce(s.orders, 0) as orders, coalesce(s.qty, 0) as qty, coalesce(s.revenue, 0) as revenue
        from v full join s on s.pid = v.pid
      ) z
    ), '[]'::json)
  ) into r;
  return r;
end;
$$;

revoke all on function public.admin_sales_stats(integer, boolean) from public, anon;
grant execute on function public.admin_sales_stats(integer, boolean) to authenticated;
