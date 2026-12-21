-- PLANT MATTER — web42: 관심 상품 (사장님 지시 2026-12-22)
-- 목록 카드 가격 옆 ♡ · 상품 화면 '관심 상품에 담기' · 마이페이지 › 관심 상품 (assets/js/shop.js PM_WISH · product.js · account.js)
-- ▸ 회원: 이 표에 저장 → PC · 모바일 어디서나 같은 목록 (본인 것만 읽고 쓰기 — RLS)
-- ▸ 비회원: 그 기기에만 (localStorage pm-wish) → 로그인하면 wishlist_merge() 로 이 표에 합침
-- ▸ 상품을 지우면 함께 지워짐 · 탈퇴(계정 삭제)하면 함께 지워짐
-- 여러 번 실행해도 안전합니다.

create table if not exists public.shop_wishlist (
  user_id    uuid not null references auth.users (id) on delete cascade,
  product_id text not null references public.shop_products (id) on delete cascade on update cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
create index if not exists shop_wishlist_user on public.shop_wishlist (user_id, created_at desc);

alter table public.shop_wishlist enable row level security;
drop policy if exists shop_wishlist_own_read on public.shop_wishlist;
create policy shop_wishlist_own_read on public.shop_wishlist for select to authenticated using (user_id = auth.uid());
drop policy if exists shop_wishlist_own_insert on public.shop_wishlist;
create policy shop_wishlist_own_insert on public.shop_wishlist for insert to authenticated with check (user_id = auth.uid());
drop policy if exists shop_wishlist_own_delete on public.shop_wishlist;
create policy shop_wishlist_own_delete on public.shop_wishlist for delete to authenticated using (user_id = auth.uid());
revoke all on public.shop_wishlist from anon;
grant select, insert, delete on public.shop_wishlist to authenticated;

-- 로그인할 때 이 기기에 담아 둔 것(비회원 때)을 계정 목록에 합침 — 있는 상품만 · 한 번에 200개까지 · 이미 있으면 그대로
create or replace function public.wishlist_merge(p_ids text[])
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  n integer;
begin
  if auth.uid() is null then
    return 0;
  end if;
  insert into public.shop_wishlist (user_id, product_id)
  select auth.uid(), sp.id
  from public.shop_products sp
  where sp.id = any (coalesce(p_ids[1:200], '{}'))
  on conflict (user_id, product_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.wishlist_merge(text[]) from public, anon;
grant execute on function public.wishlist_merge(text[]) to authenticated;
