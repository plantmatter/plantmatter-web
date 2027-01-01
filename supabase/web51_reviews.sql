-- PLANT MATTER — 제품 리뷰 (사장님 지시 2027-01-01 '제품 및 콜라보 제품에는 리뷰가 가능하도록 식물은 리뷰 X' · 시안 B '별점 요약 + 목록')
--   ▸ 쓸 수 있는 분 = 그 제품을 받으신 분(배송 완료 · 수령 완료 주문) · 제품마다 한 번 — 쓰기 · 고치기 · 지우기는 Edge Function shop-reviews 만 (사이트에서 표에 바로 못 씀)
--   ▸ 식물(category 있음)은 리뷰 없음 — PRODUCT(line) · COLLAB(collab) 제품만 (private.shop_reviewable = 사이트 reviews.js · 함수 reviewable 과 같게)
--   ▸ 손님 화면은 public.product_reviews 로만 읽음 (이름은 홍*동처럼 가린 것만 저장 · 주문번호 · 회원 번호는 내보내지 않음)
--   ▸ 숨기기 = 관리자만 (admin_review_hide · 사유를 꼭 고름 · 쓴 분에게 그 사유가 보임) — 별점이 낮다는 이유로 숨기지 않음 (이용약관 제20조의2)
--   ▸ 사진 = 공개 보관함 review-photos/<리뷰 id>/… (올리기는 함수만) · 리뷰가 지워지면(탈퇴 · 상품 삭제 포함) 함수에 사진 지우기를 부탁
-- 여러 번 실행해도 안전합니다.

create or replace function private.shop_reviewable(p_product text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shop_products p where p.id = p_product and p.category is null and (p.line is not null or p.collab is not null));
$$;
revoke all on function private.shop_reviewable(text) from public, anon, authenticated;

create table if not exists public.shop_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.shop_products(id) on update cascade on delete cascade,
  order_id text references public.shop_orders(id) on delete set null,
  user_id uuid references auth.users(id) on delete cascade,   -- 회원이면 (탈퇴하면 리뷰도 삭제) · 비회원은 비움
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 2 and 1000),
  photos text[] not null default '{}' check (cardinality(photos) <= 5),
  name text not null check (char_length(name) between 1 and 40),   -- 가린 이름만 (홍*동)
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  hidden_at timestamptz,
  hidden_reason text check (hidden_reason is null or hidden_reason in ('abuse', 'ad', 'privacy', 'unrelated', 'rights')),
  hidden_by uuid,
  check ((hidden_at is null) = (hidden_reason is null))
);
create unique index if not exists shop_reviews_one_member on public.shop_reviews (product_id, user_id) where user_id is not null;
create unique index if not exists shop_reviews_one_guest on public.shop_reviews (product_id, order_id) where user_id is null and order_id is not null;
create index if not exists shop_reviews_product on public.shop_reviews (product_id, created_at desc);
create index if not exists shop_reviews_user on public.shop_reviews (user_id);
create index if not exists shop_reviews_order on public.shop_reviews (order_id);

alter table public.shop_reviews enable row level security;
revoke all on public.shop_reviews from public, anon, authenticated;
grant select on public.shop_reviews to authenticated;
drop policy if exists shop_reviews_admin_read on public.shop_reviews;
create policy shop_reviews_admin_read on public.shop_reviews for select to authenticated using ((select public.is_app_admin()));

/* 상품 화면: 개수 · 평균 · 별점 분포 + 목록 (숨긴 것 제외) — p_sort new(최신순) · top(별점 높은 순) · p_photo 사진 있는 것만 */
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
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', pg.id, 'rating', pg.rating, 'name', pg.name, 'body', pg.body, 'photos', to_jsonb(pg.photos), 'at', pg.created_at, 'edited', pg.edited_at is not null) order by pg.rn) from pg), '[]'::jsonb)
  );
$$;
revoke all on function public.product_reviews(text, text, boolean, int, int) from public;
grant execute on function public.product_reviews(text, text, boolean, int, int) to anon, authenticated;

/* 관리자: 숨기기(사유 필수) · p_reason 이 null 이면 다시 보이기 */
create or replace function public.admin_review_hide(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_app_admin() then raise exception 'not admin'; end if;
  if p_reason is not null and p_reason not in ('abuse', 'ad', 'privacy', 'unrelated', 'rights') then raise exception 'reason_required'; end if;
  update public.shop_reviews
     set hidden_at = case when p_reason is null then null else now() end, hidden_reason = p_reason, hidden_by = case when p_reason is null then null else auth.uid() end
   where id = p_id;
  if not found then raise exception 'review_missing'; end if;
end $$;
revoke all on function public.admin_review_hide(uuid, text) from public, anon;
grant execute on function public.admin_review_hide(uuid, text) to authenticated;

/* 사진 보관함: 누구나 보기(공개) · 올리기 · 지우기는 함수(서비스 키)만 — 정책을 두지 않음 */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-photos', 'review-photos', true, 4194304, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

/* 리뷰가 지워지면(쓴 분이 지움 · 탈퇴 · 상품 삭제) 남은 사진도 지우게 부탁 — 함수는 '없어진 리뷰'의 사진만 지움 */
create or replace function public.shop_review_gone()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if cardinality(old.photos) > 0 then
    perform net.http_post(
      url := 'https://qssrtzvipwvxcfszxomo.supabase.co/functions/v1/shop-reviews',
      body := jsonb_build_object('action', 'sweep', 'id', old.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 20000
    );
  end if;
  return old;
exception when others then
  raise warning 'shop_review_gone %: %', old.id, sqlerrm;   -- 부탁이 실패해도 지우기는 그대로
  return old;
end $$;
revoke all on function public.shop_review_gone() from public, anon, authenticated;
drop trigger if exists shop_review_gone on public.shop_reviews;
create trigger shop_review_gone after delete on public.shop_reviews for each row execute function public.shop_review_gone();
