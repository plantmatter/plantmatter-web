-- PLANT MATTER — web17: 자생지 기후 (상세 정보 › 개체 정보의 자생 해발 · 자생지 온도 · 자생지 습도)
-- climate = { "elevation": [1400], "day": [22, 25], "night": [15, 18], "humidity": [75, 95] }
--   elevation 자생 해발 (m)       [값] → '약 1,400m' · [최소, 최대] → '1,200–1,600m'
--   day       주간 기온 (°C)      [최소, 최대]
--   night     야간 기온 (°C)      [최소, 최대]
--   humidity  상대 습도 (%)       [최소, 최대]
-- 숫자만 넣으면 사이트가 한국어 · English · 日本語로 알아서 표기 (번역 필요 없음). 없는 값은 줄이 안 보임.
-- 자생 환경은 기존 habitat { ko, en, ja } (예: 산지 운무림 / Montane cloud forest / 山地雲霧林)
-- 여러 번 실행해도 안전합니다.

alter table public.shop_products add column if not exists climate jsonb;

-- 피커스 sp. ‘무룽 라야’ (LA0515-05) — 무룽라야 해발 약 1,400m 산지 운무림
-- 그 높이의 기상 관측소는 없어서 추정값:
--   · 저지대 푸룩차후 연평균 약 25.8°C (climate-data.org) − 기온 감률 0.55–0.65°C/100m × 약 1,300m
--   · 보르네오 같은 높이대 실측 (키나발루 공원 본부 1,560m: 월평균 약 20°C, 하루 기온차 7–9°C · Kitayama 외 1999)
--   · 산지 운무림 습도: 새벽 86–100% · 이른 오후 68–98% (보르네오·말레이 산지 관측) · BMKG 무룽 지역 예보 86–90%
update public.shop_products set
  habitat = '{"ko": "산지 운무림", "en": "Montane cloud forest", "ja": "山地雲霧林"}'::jsonb,
  climate = '{"elevation": [1400], "day": [22, 25], "night": [15, 18], "humidity": [75, 95]}'::jsonb,
  updated_at = now()
where id = 'ficus-murung-raya';

-- 확인: select id, habitat, climate from public.shop_products where climate is not null;
