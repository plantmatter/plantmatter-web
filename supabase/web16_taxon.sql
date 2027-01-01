-- PLANT MATTER — web16: 식물 이름 구성 (앱처럼 속명 · 한정어 · 종소명 · 명명자 · 추가 식별명)
-- taxon = { "genus": "Ficus", "qualifier": "sp.", "epithet": "", "author": "", "ident": "Murung Raya" }
--   genus     속명 (필수 · 이탤릭)
--   qualifier 동정 한정어 (선택 · 종소명 앞: sp. aff. cf. — 이탤릭 아님)
--   epithet   종소명 (선택 · 이탤릭 · 한 단어)
--   rank      종하 분류 계급 (선택 · 종소명 뒤: subsp. var. fma. — 이탤릭 아님)
--   infra     종하소명 (선택 · 이탤릭 · 예: Ficus deltoidea var. borneensis)
--   author    명명자 (선택 · 개체 정보의 학명에만)
--   ident     별칭 및 식별명 (선택 · ‘ ’ 안에 · 예: Murung Raya)
--   (예전 방식 qualifier = var. + epithet '종소명 변종명' 도 사이트 · 관리자에서 같은 꼴로 읽음)
-- 관리자 페이지가 저장할 때 이것으로 유통명(sci) · 학명(sci_name) · 영어 이름을 만들고, 사이트는 이것으로 이탤릭을 정확히 그림.
-- 여러 번 실행해도 안전합니다.

alter table public.shop_products add column if not exists taxon jsonb;

-- 지금 있는 식물 (사이트에 보이던 것과 똑같이)
update public.shop_products set taxon = v.t::jsonb, updated_at = now()
from (values
  ('ficus-murung-raya',             '{"genus":"Ficus","qualifier":"sp.","ident":"Murung Raya"}'),
  ('ficus-punctata',                '{"genus":"Ficus","epithet":"punctata"}'),
  ('ficus-trichocarpa',             '{"genus":"Ficus","epithet":"trichocarpa"}'),
  ('specklinia-grobyi-1',           '{"genus":"Specklinia","epithet":"grobyi"}'),
  ('specklinia-grobyi-2',           '{"genus":"Specklinia","epithet":"grobyi"}'),
  ('biophytum-aeschynomenifolia-1', '{"genus":"Biophytum","epithet":"aeschynomenifolia"}'),
  ('biophytum-aeschynomenifolia-2', '{"genus":"Biophytum","epithet":"aeschynomenifolia"}'),
  ('biophytum-aeschynomenifolia-3', '{"genus":"Biophytum","epithet":"aeschynomenifolia"}'),
  ('biophytum-dendroides',          '{"genus":"Biophytum","epithet":"dendroides"}'),
  ('staurogyne-subglabra',          '{"genus":"Staurogyne","epithet":"subglabra","author":"C.B.Clarke"}'),
  ('culcasia-rotundifolia',         '{"genus":"Culcasia","epithet":"rotundifolia","author":"Bogner"}')
) as v(id, t)
where public.shop_products.id = v.id and public.shop_products.taxon is null;

-- 확인: select id, taxon, sci, sci_name from public.shop_products where category is not null order by sort;
