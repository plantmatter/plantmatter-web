-- PLANT MATTER — web12: 식물 계통 코드 (예: LA0515-05)
-- 일본 수입 · 채집처가 개체마다 붙이는 코드를 그대로 이어 씀. 꺾꽂이로 늘려도 같은 계통이면 같은 코드
--   예) Ficus sp. 'Murung Raya' LA0515-05 — LA = LA熱帯草屋(長谷圭祐) 채집 편 (일본에서 'LA便'), 0515 = 시기, -05 = 그 편의 5번 개체
-- 사이트에서는 식물 상세 › 개체 정보를 펼쳤을 때 '계통 코드' 줄에만 보이고, 검색도 됨
-- 관리자 페이지 › 제품 편집 › 계통 코드 칸에서 넣고 고칩니다 (없으면 비움)
-- 여러 번 실행해도 안전합니다.

alter table public.shop_products add column if not exists code text;
alter table public.shop_products drop constraint if exists shop_products_code_check;
alter table public.shop_products add constraint shop_products_code_check
  check (code is null or code ~ '^[A-Za-z0-9][A-Za-z0-9 ._#+/_-]{0,39}$');   -- 영문 · 숫자 · - _ . # + / (예: LA0515-05, LA0022-05z)

-- 피커스 sp. '무룽 라야' → LA0515-05
update public.shop_products set code = 'LA0515-05', updated_at = now() where id = 'ficus-murung-raya';
-- 쿨카시아 로툰디폴리아 → LA0022-05z
update public.shop_products set code = 'LA0022-05z', updated_at = now() where id = 'culcasia-rotundifolia';

-- 확인: select id, code from public.shop_products where code is not null;
