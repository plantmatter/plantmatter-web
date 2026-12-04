-- PLANT MATTER — web13: 식물 원산지 · 자생지
-- 식물 상세 › 개체 정보 안에 '원산지' · '자생지' 줄로 보임 (학명 · 계통 코드 다음)
-- 값은 언어별 { "ko": "…", "en": "…", "ja": "…" } — 영어 · 일본어가 비어 있으면 한국어로 보임
-- 관리자 페이지 › 제품 편집 › 원산지 · 자생지 칸에서 넣고 고칩니다 (없으면 줄이 안 보임)
-- 여러 번 실행해도 안전합니다.

alter table public.shop_products add column if not exists origin jsonb;
alter table public.shop_products add column if not exists habitat jsonb;

-- 피커스 sp. '무룽 라야'
update public.shop_products set
  origin = jsonb_build_object(
    'ko', '인도네시아 보르네오섬, 중부칼리만탄주 무룽 라야',
    'en', 'Murung Raya, Central Kalimantan, Borneo, Indonesia',
    'ja', 'インドネシア・ボルネオ島、中部カリマンタン州ムルン・ラヤ'),
  habitat = jsonb_build_object(
    'ko', '해발 1,400m 내외의 고산 지대 운무림',
    'en', 'Montane cloud forest at around 1,400 m above sea level',
    'ja', '標高1,400m前後の高地の雲霧林'),
  updated_at = now()
where id = 'ficus-murung-raya';

-- 확인: select id, origin, habitat from public.shop_products where origin is not null or habitat is not null;
