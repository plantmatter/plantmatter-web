-- PLANT MATTER — web38: 면세 상품 · 주문의 과세/면세 금액 (사장님 지시 2026-12-15 · 네이버 스마트스토어의 상품별 '부가세: 면세'처럼)
-- ▸ shop_products.tax_free : true = 면세 (식물 — 국내에서 기르거나 증식한 관상용 식물은 미가공 농산물이라 부가세 면세 · 부가가치세법 제26조)
--                             false = 과세 (화분 · 비바리움 등 제품) · 비어 있으면(null) 식물(category)이면 면세 · 아니면 과세
--   관리자 제품 편집의 '면세 상품' 칸에서 고침 (assets/js/admin.js)
-- ▸ shop_orders.amount_tax_free · amount_taxable · vat : 실제 결제 금액(amount)을 면세 · 과세(부가세 포함)로 나눈 값과 그 안의 부가세
--   결제 서버(shop-payment taxSplit)가 주문을 만들 때 계산 — 배송비 · 적립금은 상품 금액 비율대로 나눔 (세무사 확인 후 바꿀 수 있음)
--   이니시스에는 '부가세 업체정함' 계약이 켜진 뒤(Edge Function 비밀값 INICIS_TAX_SPLIT=1)에만 P_TAX · P_TAXFREE 로 넘김
-- ▸ admin_sales_stats: 기간 매출의 면세 · 과세 · 부가세 합계 (부가세 신고용 · 주문 관리 › 매출)
-- 여러 번 실행해도 안전합니다.

alter table public.shop_products add column if not exists tax_free boolean;
update public.shop_products set tax_free = (category is not null) where tax_free is null;

alter table public.shop_orders add column if not exists amount_tax_free integer check (amount_tax_free is null or amount_tax_free >= 0);
alter table public.shop_orders add column if not exists amount_taxable integer check (amount_taxable is null or amount_taxable >= 0);
alter table public.shop_orders add column if not exists vat integer check (vat is null or vat >= 0);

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
           coalesce(amount_tax_free, 0) as tf, coalesce(amount_taxable, amount - coalesce(amount_tax_free, 0)) as tx, coalesce(vat, 0) as vat,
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
      'period_tax_free', (select coalesce(sum(tf), 0) from sold where day >= v_from),    -- 면세 매출 (web38)
      'period_taxable',  (select coalesce(sum(tx), 0) from sold where day >= v_from),    -- 과세 매출 (부가세 포함)
      'period_vat',      (select coalesce(sum(vat), 0) from sold where day >= v_from),   -- 그 안의 부가세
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
