-- 원산지 지도 (사장님 지시 2026-12-17 · 테스트): 상품 화면 이름 · 학명 · 가격 줄 오른쪽에 녹색 섬 모양 + 자생지 점
-- origin_map = { "shape": "borneo", "lat": 위도, "lon": 경도, "label": { ko, en, ja } } · 모양은 사이트 assets/maps/<shape>.json
alter table public.shop_products add column if not exists origin_map jsonb;

-- 첫 테스트: 피커스 sp. '무룽 라야' — 인도네시아 중부칼리만탄주 무룽 라야 군 (군 가운데쯤)
update public.shop_products
set origin_map = '{"shape":"borneo","lat":-0.15,"lon":114.3,"label":{"ko":"무룽 라야","en":"Murung Raya","ja":"ムルン・ラヤ"}}'
where id = 'ficus-murung-raya'
returning id, origin_map;
