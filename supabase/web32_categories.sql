-- PLANT MATTER — web32: 하위 카테고리 (사장님 지시 2026-12-10)
-- 상단 메뉴 PLANT · PRODUCT · COLLAB · MATTER 아래 항목 (예: PLANT › Tropical Plant · Orchid …)
-- 관리자 페이지(/admin/)의 각 탭에서 추가 · 이름 고치기 · 메뉴 사진 · 순서 · 삭제
-- ▸ kind: plant(식물 분류 = shop_products.category) · product(PRODUCT = line) · collab(협업 작가 = collab) · matter(행사 묶음 = matter)
-- ▸ id: 주소에 쓰는 이름 (/plant/?c=orchid) — 만든 뒤에는 바꾸지 않음 (상품이 이 값으로 연결됨)
-- ▸ match (MATTER 만): 행사 이름이 이 글자로 시작하면 그 묶음 (비우면 이름)
-- ▸ 사이트는 layout.js 의 기본 목록으로 먼저 그리고, products.js 가 이 표를 읽어 바뀐 것이 있으면 메뉴를 다시 그림 (다음부터는 저장해 둔 목록으로 바로)
-- ▸ 누구나 읽기, 관리자(is_app_admin)만 쓰기
-- 여러 번 실행해도 안전합니다.

create table if not exists public.site_categories (
  kind       text not null check (kind in ('plant', 'product', 'collab', 'matter')),
  id         text not null check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 60),
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  img        text not null default '' check (img = '' or (img ~ '^(https://|/)\S+$' and char_length(img) <= 500)),
  match      text not null default '' check (char_length(match) <= 60),
  sort       integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (kind, id)
);

alter table public.site_categories enable row level security;
drop policy if exists site_categories_read on public.site_categories;
create policy site_categories_read on public.site_categories for select to anon, authenticated using (true);
drop policy if exists site_categories_admin_insert on public.site_categories;
create policy site_categories_admin_insert on public.site_categories for insert to authenticated with check (public.is_app_admin());
drop policy if exists site_categories_admin_update on public.site_categories;
create policy site_categories_admin_update on public.site_categories for update to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
drop policy if exists site_categories_admin_delete on public.site_categories;
create policy site_categories_admin_delete on public.site_categories for delete to authenticated using (public.is_app_admin());
grant select on public.site_categories to anon, authenticated;
grant insert, update, delete on public.site_categories to authenticated;

-- 지금 사이트의 목록 (layout.js 기본값과 같게)
insert into public.site_categories (kind, id, name, img, match, sort) values
  ('plant',   'tropical',             'Tropical Plant',       '/assets/img/menu/tropical-plant.jpg?v=2', '', 10),
  ('plant',   'orchid',               'Orchid',               '/assets/img/menu/orchid.jpg', '', 20),
  ('plant',   'fern',                 'Fern',                 '', '', 30),
  ('plant',   'caudex',               'Caudex',               '', '', 40),
  ('product', 'base-series',          'BASE Series',          '/assets/img/products/terra-base-m.jpg?v=4', '', 10),
  ('product', 'origin',               'ORIGIN',               '', '', 20),
  ('collab',  'gecko-in-the-library', 'GECKO IN THE LIBRARY', '', '', 10),
  ('collab',  'thichi-yuiitsumuni',   'THICHI YUIITSUMUNI',   '/assets/img/products/thichi-bucotsu-bowl-long-4.jpg?v=6', '', 20),
  ('matter',  'the-botanical',        'THE BOTANICAL',        '/assets/img/menu/the-botanical.jpg', 'THE BOTANICAL', 10)
on conflict (kind, id) do nothing;
