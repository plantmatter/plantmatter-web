-- web18 · Ficus punctata 상세 정보 (사장님 자료 'PLANT PROFILE' · 'SPECIMEN INFO', 2026-12)
-- 설명 · 원산지 · 자생 환경 · 자생지 기후 · 개체 정보(판매 규격 5–8 cm) · 영어/일본어 번역 포함
-- 해발 [0, 1700] = '1,700m 이하' 로 표시 (product.js climateRows · i18n elevMax)
update shop_products set
  description = jsonb_build_object(
    'ko', E'‘피커스 푼타타’는 동남아시아의 전역에 자생하는 덩굴성 무화과나무입니다.\n어릴 때는 작고 비대칭적인 잎을 내며, 기근을 이용해 나무 표면을 타고 자랍니다.\n성장에 따라 잎의 크기와 형태가 달라지는 독특한 모습을 보여줍니다.',
    'en', E'Ficus punctata is a climbing fig native throughout Southeast Asia.\nWhen young, it produces small, asymmetrical leaves and climbs tree trunks by means of its aerial roots.\nAs it grows, its leaves change in size and shape, giving it a distinctive character.',
    'ja', E'フィカス・プンクタタは、東南アジア全域に自生するつる性のイチジク属植物です。\n幼いうちは小さく左右非対称の葉をつけ、気根を使って樹木の表面をよじ登りながら育ちます。\n成長とともに葉の大きさや形が変わっていく、独特の姿を見せてくれます。'),
  origin = jsonb_build_object('ko', '동남아시아 및 대만 남부', 'en', 'Southeast Asia and southern Taiwan', 'ja', '東南アジアおよび台湾南部'),
  habitat = jsonb_build_object('ko', '열대 저지대 및 산지 우림', 'en', 'Tropical lowland and montane rainforest', 'ja', '熱帯低地雨林および山地雨林'),
  climate = '{"elevation": [0, 1700], "day": [22, 28], "night": [18, 24], "humidity": [60, 80]}'::jsonb,
  specimen = jsonb_build_object(
    'place', jsonb_build_object('ko', '대한민국 / 책방의 게코', 'en', 'South Korea / Gecko in the Library', 'ja', '韓国 / 書房のヤモリ'),
    'method', 'division_cutting', 'form', 'pot', 'rooted', 'rooted',
    'size', jsonb_build_object('min', 5, 'max', 8))
where id = 'ficus-punctata';
