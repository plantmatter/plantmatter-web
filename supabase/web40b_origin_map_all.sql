-- 원산지 지도 — 모든 식물 (사장님 지시 2026-12-17 "점 · 지명은 필요 없어, 다른 식물도 다 넣어봐")
-- origin_map = { "shape": … } 만 (위치 점 · 지명 없음) · 모양 = 사이트 assets/maps/<shape>.json
update public.shop_products p set origin_map = jsonb_build_object('shape', m.shape)
from (values
  ('ficus-murung-raya', 'borneo'),
  ('bucephalandra-kishii', 'borneo'),
  ('staurogyne-subglabra', 'malay-peninsula'),
  ('sonerila-hirsuta', 'malay-peninsula'),
  ('piper-sp-malaysia', 'malaysia'),
  ('sonerila-dongnathamensis', 'thailand'),
  ('philodendron-mini-santiago', 'ecuador'),
  ('philodendron-aff-pteropus-mini', 'ecuador'),
  ('diastema-cf-luteolum', 'ecuador'),
  ('biophytum-aeschynomenifolia-1', 'madagascar'),
  ('biophytum-aeschynomenifolia-2', 'madagascar'),
  ('biophytum-aeschynomenifolia-3', 'madagascar'),
  ('culcasia-rotundifolia', 'gabon-eq-guinea'),
  ('ficus-trichocarpa', 'se-asia'),
  ('ficus-punctata', 'se-asia-taiwan'),
  ('dipteris-conjugata', 'se-asia-pacific'),
  ('sonerila-erecta', 's-se-asia'),
  ('specklinia-grobyi-1', 'latin-america'),
  ('specklinia-grobyi-2', 'latin-america'),
  ('biophytum-dendroides', 'latin-america')
) as m(id, shape)
where p.id = m.id;
select json_agg(json_build_object('id', id, 'shape', origin_map->>'shape') order by id) from shop_products where category is not null;
