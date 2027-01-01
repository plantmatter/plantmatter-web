-- PLANT MATTER — 리뷰 적립금 (사장님 지시 2027-01-01 '일반 리뷰 300원 · 포토 리뷰 500원' · 시안 C '안내 칸형')
--   ▸ 회원이 쓴 리뷰만 · 별점과 상관없이 · 제품마다 한 번 — 글 20자 이상이면 300P · 사진까지 있으면 모두 500P (300P 에 더하는 것이 아니라 총액)
--   ▸ 쓰기 · 고치기 · 지우기 · 숨기기 · 다시 보이기 · 배송 완료 되돌리기(반품)마다 '받아야 할 금액'을 다시 계산해 차액만 적립 · 회수 → 두 번 쌓이지 않음
--   ▸ shop_reviews.points = 지금 그 리뷰로 받은 적립금 (0 보다 크면 상품 화면에 '적립금 지급' — 대가를 받은 후기 표시)
--   ▸ 탈퇴(적립금도 함께 삭제) · 상품이 몰에서 삭제된 경우(쓴 분 잘못이 아님)는 회수하지 않음
--   금액 · 글자 수를 바꾸면 같게: 이 파일 private.review_points · reviews.js RV_PTS · i18n ptsRule2 · help.js 적립금 답 · 이용약관 제16조의2 ⑨
-- web51 다음에 실행 · 여러 번 실행해도 안전합니다. (web51 을 다시 실행했다면 이 파일도 다시 — product_reviews 를 이 파일이 덮어씁니다)

alter table public.shop_points drop constraint if exists shop_points_kind_check;
alter table public.shop_points add constraint shop_points_kind_check check (kind in ('earn', 'revoke', 'adjust', 'use', 'refund', 'bonus', 'review'));
alter table public.shop_points add column if not exists review_id uuid;      -- 어느 리뷰로 받은 것인지 (리뷰가 지워져도 내역은 남으므로 연결은 걸지 않음)
alter table public.shop_points add column if not exists product_id text;     -- 내역에 제품 이름을 보이려고
create index if not exists shop_points_review on public.shop_points (review_id) where review_id is not null;
alter table public.shop_reviews add column if not exists points integer not null default 0;

/* 금액: 글 20자(띄어쓰기 여러 칸은 한 칸으로) 이상 300 · 사진까지 500 */
create or replace function private.review_points(p_body text, p_photos text[])
returns integer language sql immutable set search_path = '' as $$
  select case
    when char_length(btrim(regexp_replace(coalesce(p_body, ''), '[\s\u00a0\u3000]+', ' ', 'g'))) < 20 then 0
    when cardinality(coalesce(p_photos, '{}')) > 0 then 500
    else 300 end;
$$;
revoke all on function private.review_points(text, text[]) from public, anon, authenticated;

/* 테스트 결제 주문으로 쓴 리뷰에도 적립할지 — 관리자 계정만 (사장님 지시 2027-01-01 '테스트에서도 우선은 들어오게 해놔봐')
   끌 때(정식 오픈 전): 아래를 'select false' 로 바꾸고 → update public.shop_reviews set points = points;  (테스트 리뷰로 쌓인 것만 회수됨) */
create or replace function private.review_test_ok(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_admins a where a.user_id = p_user);
$$;
revoke all on function private.review_test_ok(uuid) from public, anon, authenticated;

/* 지금 받아야 할 금액을 줄에 적음 */
create or replace function private.shop_review_points_set()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.points := case
    when new.user_id is null or new.hidden_at is not null then 0   -- 비회원 · 숨긴 리뷰
    when new.order_id is not null
     and exists (select 1 from public.shop_orders o where o.id = new.order_id and (o.status <> 'delivered' or (coalesce(o.test, false) and not private.review_test_ok(new.user_id))))
     and not exists (select 1 from public.shop_orders o where o.user_id = new.user_id and o.status = 'delivered' and (not coalesce(o.test, false) or private.review_test_ok(new.user_id))
                       and o.items @> jsonb_build_array(jsonb_build_object('id', new.product_id))) then 0   -- 배송 완료를 되돌림(반품) · 같은 제품을 받은 다른 주문도 없음
    else private.review_points(new.body, new.photos) end;
  return new;
end $$;
revoke all on function private.shop_review_points_set() from public, anon, authenticated;
drop trigger if exists shop_review_points_set on public.shop_reviews;
create trigger shop_review_points_set before insert or update on public.shop_reviews for each row execute function private.shop_review_points_set();

/* 이미 준 것과의 차액만 적립(+) · 회수(−) */
create or replace function private.shop_review_points_apply()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r public.shop_reviews := case when tg_op = 'DELETE' then old else new end;
  v_want integer := case when tg_op = 'DELETE' then 0 else new.points end;
  v_have integer;
  v_name text;
begin
  if r.user_id is null then return null; end if;
  if tg_op = 'DELETE' then
    if not exists (select 1 from auth.users u where u.id = r.user_id) then return null; end if;   -- 탈퇴: 적립금도 함께 지워짐
    if not exists (select 1 from public.shop_products p where p.id = r.product_id) then return null; end if;   -- 상품이 삭제되어 리뷰가 없어진 것은 회수하지 않음
  end if;
  perform pg_advisory_xact_lock(hashtext('shop_points:' || r.user_id::text));   -- 결제 · 관리자 조정과 같은 잠금
  select coalesce(sum(p.amount), 0)::integer into v_have from public.shop_points p where p.review_id = r.id and p.kind = 'review';
  if v_want <> v_have then
    select left(concat_ws(' ', p.name ->> 'ko', p.sub), 200) into v_name from public.shop_products p where p.id = r.product_id;
    insert into public.shop_points (user_id, kind, amount, note, review_id, product_id)
    values (r.user_id, 'review', v_want - v_have, coalesce(v_name, ''), r.id, r.product_id);
  end if;
  return null;
end $$;
revoke all on function private.shop_review_points_apply() from public, anon, authenticated;
drop trigger if exists shop_review_points_apply on public.shop_reviews;
create trigger shop_review_points_apply after insert or update or delete on public.shop_reviews for each row execute function private.shop_review_points_apply();

/* 배송 완료를 되돌리거나(반품) 다시 배송 완료가 되면 그 주문 제품의 리뷰를 다시 계산 */
create or replace function private.shop_review_points_on_order()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.shop_reviews v set points = v.points   -- 값은 shop_review_points_set 이 다시 정함
   where v.user_id = new.user_id and v.product_id in (select i ->> 'id' from jsonb_array_elements(new.items) i);
  return null;
end $$;
revoke all on function private.shop_review_points_on_order() from public, anon, authenticated;
drop trigger if exists shop_review_points_on_order on public.shop_orders;
create trigger shop_review_points_on_order after update of status on public.shop_orders for each row
  when (new.user_id is not null and (old.status = 'delivered') is distinct from (new.status = 'delivered'))
  execute function private.shop_review_points_on_order();

/* 상품 화면 목록에 '적립금 지급' 표시값(paid)만 더함 — 나머지는 web51 과 같음 */
create or replace function public.product_reviews(p_product text, p_sort text default 'new', p_photo boolean default false, p_limit int default 4, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  with r as (
    select * from public.shop_reviews v
     where v.product_id = p_product and v.hidden_at is null and private.shop_reviewable(p_product)
  ), f as (
    select * from r where not coalesce(p_photo, false) or cardinality(r.photos) > 0
  ), pg as (
    select f.*, row_number() over (order by case when p_sort = 'top' then f.rating end desc nulls last, f.created_at desc, f.id) as rn
      from f
     order by rn
     limit least(greatest(coalesce(p_limit, 4), 1), 50) offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'count', (select count(*) from r),
    'avg', (select round(avg(r.rating), 1) from r),
    'dist', (select jsonb_build_array(count(*) filter (where r.rating = 1), count(*) filter (where r.rating = 2), count(*) filter (where r.rating = 3), count(*) filter (where r.rating = 4), count(*) filter (where r.rating = 5)) from r),
    'photos', (select count(*) from r where cardinality(r.photos) > 0),
    'total', (select count(*) from f),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', pg.id, 'rating', pg.rating, 'name', pg.name, 'body', pg.body, 'photos', to_jsonb(pg.photos), 'at', pg.created_at, 'edited', pg.edited_at is not null, 'paid', pg.points > 0) order by pg.rn) from pg), '[]'::jsonb)
  );
$$;
revoke all on function public.product_reviews(text, text, boolean, int, int) from public;
grant execute on function public.product_reviews(text, text, boolean, int, int) to anon, authenticated;
