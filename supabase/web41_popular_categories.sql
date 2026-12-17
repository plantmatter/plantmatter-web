-- PLANT MATTER WEB / 41 — 모바일 검색 화면 '추천 카테고리' (사장님 지시 2026-12-18 "방문자 많은 카테고리 순으로")
-- web28(방문 통계) 다음에 실행. 여러 번 실행해도 안전합니다.
--
-- popular_categories(일수) — 최근 N일(기본 30 · 1~90) 동안 상품 페이지(/product/?id=… · 일본어 /ja/product/?id=…)를 본 방문자 수를
--   그 상품의 카테고리별로 더해 많은 순서로 (kind, id) 만 돌려줌
--   · 방문자 = 그날만 쓰는 익명 값(site_visits.visitor) — 같은 날 같은 사람이 한 카테고리의 상품을 여러 개 봐도 한 번
--   · 카테고리 = 식물은 category (kind 'plant') · 협업 제품은 collab ('collab') · 제품은 line ('product') — shop.js groupOf 와 같은 순서
--   · 목록 페이지(/plant/?c=…)는 방문 기록에 ?c= 가 남지 않아(log_visit 이 버림) 상품 페이지 방문만 셈
--   · 숫자(방문자 수)는 돌려주지 않음 — 순서만. 누구나 호출 (anon) · 방문 기록 자체는 여전히 읽을 수 없음 (site_visits 는 그대로 잠김)
-- 사이트: 모바일 main.js renderBrowse 가 검색 창을 열 때 읽어 위에서 5개 (방문 기록이 없는 카테고리는 판매 중인 상품이 많은 순으로 채움)

create or replace function public.popular_categories(p_days integer default 30)
returns table (kind text, id text)
language sql
stable
security definer
set search_path = ''
as $$
  with v as (
    select distinct sv.day, sv.visitor, substring(sv.path from '\?id=([A-Za-z0-9_-]{1,80})$') as pid
    from public.site_visits sv
    where sv.day > (now() at time zone 'Asia/Seoul')::date - least(greatest(coalesce(p_days, 30), 1), 90)
      and sv.path ~ '^/(ja/)?product/\?id='
  ), c as (
    select case when coalesce(p.category, '') <> '' then 'plant'
                when coalesce(p.collab, '') <> '' then 'collab'
                when coalesce(p.line, '') <> '' then 'product' end as kind,
           coalesce(nullif(p.category, ''), nullif(p.collab, ''), nullif(p.line, '')) as id,
           v.day, v.visitor
    from v join public.shop_products p on p.id = v.pid
  )
  select c.kind, c.id
  from c
  where c.kind is not null
  group by c.kind, c.id
  order by count(distinct (c.day, c.visitor)) desc, c.kind, c.id
  limit 20;
$$;
revoke all on function public.popular_categories(integer) from public;
grant execute on function public.popular_categories(integer) to anon, authenticated;
