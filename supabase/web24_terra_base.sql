-- web24 · PRODUCT › BASE Series 에 TERRA BASE S · M 등록 (2026-12)
-- 사진 (v3: 손 색을 티치 사진의 손에 맞추되 마스크 없이 색으로 섞어 손 가장자리 · 손가락 사이가 끊기지 않게): assets/img/products/terra-base-{s,m}.jpg (목록 3:4) · terra-base-{s,m}-1.jpg (상세 1:1)
--       배경은 티치 제품과 같은 #f4f4f2 (plain = 사이트가 아래 그라데이션을 넣지 않음) · 손은 원본 색 그대로
-- 가격 · 재고는 아직 정하지 않음 → '가격 문의'로 보임 (관리자 페이지 › PRODUCTS 에서 넣으면 바로 구매 가능)
-- 여러 번 실행해도 안전합니다 (있으면 사진 · 이름만 고침).
insert into public.shop_products (id, sort, line, name, sub, price, status, stock, exact, plain, image, images)
values
  ('terra-base-s', 150, 'base-series', '{"ko":"테라 베이스","en":"TERRA BASE","ja":"TERRA BASE"}', 'S SIZE', null, 'available', null, false, true,
   '/assets/img/products/terra-base-s.jpg?v=3', '["/assets/img/products/terra-base-s-1.jpg?v=3"]'),
  ('terra-base-m', 160, 'base-series', '{"ko":"테라 베이스","en":"TERRA BASE","ja":"TERRA BASE"}', 'M SIZE', null, 'available', null, false, true,
   '/assets/img/products/terra-base-m.jpg?v=3', '["/assets/img/products/terra-base-m-1.jpg?v=3"]')
on conflict (id) do update set line = excluded.line, name = excluded.name, sub = excluded.sub, plain = excluded.plain,
  image = excluded.image, images = excluded.images, updated_at = now();
