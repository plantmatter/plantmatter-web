-- PLANT MATTER — web14: 식물 개체 정보 (스마트스토어 'PLANT MATTER SPECIMEN INFO.' 와 같은 내용)
-- 식물 상세 › 개체 정보 안에 원산지 · 자생지 다음 줄로 보임. 관리자 페이지 › 제품 편집에서 넣고 고칩니다.
--   specimen = {
--     "place":  { "ko": "대한민국 / 책방의 게코", "en": "…", "ja": "…" },   -- 증식지 (영어 · 일본어 비면 한국어)
--     "method": "division_cutting",   -- 증식 방식: division 분주 · cutting 삽목 · division_cutting 분주 및 삽목 · seed 실생 · tissue 조직 배양
--     "form":   "pot",                -- 판매 형태: pot 포트 식재주 · bareroot 베어루트 · cutting 삽수
--     "rooted": "rooted",             -- 발근 여부: rooted 발근 완료 · rooting 발근 중 · unrooted 미발근
--     "size":   { "min": 5, "max": 8 },     -- 판매 크기 cm (줄기 길이 기준)
--     "pot":    { "w": 4.8, "h": 6.4 }      -- 발송 화분 cm (슬릿분) → '약 4.8 × 6.4cm 크기의 슬릿분에 식재해 충분히 순화한 뒤 발송합니다.'
--   }
-- 각 칸은 없어도 됨 (없는 줄은 안 보임). 언어별 문구는 assets/js/i18n.js (sp…)
-- 여러 번 실행해도 안전합니다.

alter table public.shop_products add column if not exists specimen jsonb;

-- 피커스 sp. '무룽 라야' (스마트스토어 내용 그대로)
update public.shop_products set specimen = '{
  "place": { "ko": "대한민국 / 책방의 게코", "en": "South Korea / Gecko in the Library", "ja": "韓国 / Gecko in the Library" },
  "method": "division_cutting",
  "form": "pot",
  "rooted": "rooted",
  "size": { "min": 5, "max": 8 },
  "pot": { "w": 4.8, "h": 6.4 }
}'::jsonb, updated_at = now()
where id = 'ficus-murung-raya';

-- 확인: select id, specimen from public.shop_products where specimen is not null;
