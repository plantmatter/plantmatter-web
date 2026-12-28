-- 교배종 모본 · 부본 (사장님 지시 2026-12-28 · 시안 A '교배식 칸형')
-- hybrid = { "seed": { "genus", "epithet" }  -- 모본 (씨를 맺은 쪽 · 교배식 앞)
--            "pollen": { "genus", "epithet" } } -- 부본 (꽃가루를 준 쪽 · 교배식 뒤)
-- 모본 · 부본은 관리자 등록 화면에만 · 손님 화면은 '모본 × 부본' 교배식으로만 (shop.js hybridHtml)
-- sci 칸에도 교배식을 함께 저장 (검색 · 공유 미리보기 · 예전 화면)
alter table public.shop_products add column if not exists hybrid jsonb;
alter table public.shop_products drop constraint if exists shop_products_hybrid_shape;
alter table public.shop_products add constraint shop_products_hybrid_shape check (
  hybrid is null or (
    jsonb_typeof(hybrid) = 'object'
    and jsonb_typeof(hybrid->'seed') = 'object' and jsonb_typeof(hybrid->'pollen') = 'object'
    and coalesce(hybrid->'seed'->>'genus', '') <> '' and coalesce(hybrid->'pollen'->>'genus', '') <> ''
  )
);
comment on column public.shop_products.hybrid is '교배종 { seed: 모본 { genus, epithet }, pollen: 부본 { genus, epithet } } — 등록 화면에만 모본 · 부본, 손님 화면은 모본 × 부본';
-- 루도킬루스 교배종 (사장님이 주신 교배식 순서 = 모본 × 부본)
update public.shop_products
   set hybrid = '{"seed": {"genus": "Ludochilus", "epithet": "Dominyi"}, "pollen": {"genus": "Anoectochilus", "epithet": "roxburghii"}}'::jsonb
 where id = 'ludochilus-dominyi-x-anoectochilus-roxburghii';
select id, hybrid, sci from public.shop_products where hybrid is not null;
