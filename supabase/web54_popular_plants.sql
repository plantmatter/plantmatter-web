-- PLANT MATTER WEB / 54 — PLANT 목록 정렬 '인기순' (사장님 지시 2027-01-01 '높은 금액순 낮은 금액순 인기순 최신순 정렬 … 최신순이 기본값')
-- web28(방문 통계) 다음에 실행. 여러 번 실행해도 안전합니다.
--
-- popular_plants(일수) — 최근 N일(기본 30 · 1~90) 동안 상품 페이지(/product/?id=… · 일본어 /ja/product/?id=…)를 본 방문자가 많은 식물 순서로 id 만 돌려줌
--   · 방문자 = 그날만 쓰는 익명 값(site_visits.visitor) — 같은 날 같은 사람이 여러 번 봐도 한 번 · 방문자 수가 같으면 최근 올린 식물 먼저
--   · 식물(category 있음)만 · 숨긴 상품은 넣지 않음 (숨긴 상품의 id 가 드러나지 않게)
--   · 숫자(방문자 수)는 돌려주지 않음 — 순서만. 누구나 호출 (anon) · 방문 기록 자체는 여전히 읽을 수 없음 (web41 popular_categories 와 같은 방식)
-- 사이트: plant.js — 본 사람이 없는 식물은 이 목록 뒤에 최신순으로

create or replace function public.popular_plants(p_days integer default 30)
returns table (id text)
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
  )
  select p.id
  from v join public.shop_products p on p.id = v.pid
  where coalesce(p.category, '') <> '' and p.status <> 'hidden'
  group by p.id, p.created_at
  order by count(*) desc, p.created_at desc, p.id
  limit 300;
$$;
revoke all on function public.popular_plants(integer) from public;
grant execute on function public.popular_plants(integer) to anon, authenticated;
