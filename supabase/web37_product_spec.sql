-- PLANT MATTER — web37: 제품 정보 표 (사장님 지시 2026-12-14 · 테라 베이스 사양표)
-- shop_products.spec = { rows: [ { k: {ko,en,ja}, v: {ko,en,ja}, n?: {ko,en,ja} } ], note?: {ko,en,ja} }
--   rows : 상세 페이지 '제품 정보'에 모델명 아래로 한 줄씩 (k 항목 · v 내용 · n 작은 글씨)
--   note : '구매 전 참고 사항' 칸 (제품)
-- 관리자 페이지 › 제품 편집 '제품 정보' 칸에서 고침 (assets/js/admin.js · 한 줄에 '항목 | 내용 | 작은 글씨')
-- 여러 번 실행해도 안전합니다.

alter table public.shop_products add column if not exists spec jsonb;

-- 테라 베이스 (S · M) — 사장님이 보내신 사양표 그대로 · 나열은 '및' (상품 정보 글 표기 규칙)
with base as (
  select jsonb_build_array(
    jsonb_build_object('k', '{"ko":"용도","en":"Use","ja":"用途"}'::jsonb,
                       'v', '{"ko":"식물 식재 및 인테리어 오브제","en":"Planting and interior object","ja":"植物の植え付けおよびインテリアオブジェ"}'::jsonb),
    jsonb_build_object('k', '{"ko":"소재","en":"Material","ja":"素材"}'::jsonb,
                       'v', '{"ko":"스테인리스 스틸 (1.5T)","en":"Stainless steel (1.5 mm)","ja":"ステンレススチール(1.5mm)"}'::jsonb),
    jsonb_build_object('k', '{"ko":"마감 방식","en":"Finish","ja":"仕上げ"}'::jsonb,
                       'v', '{"ko":"매트 텍스처 도장","en":"Matte textured coating","ja":"マットテクスチャー塗装"}'::jsonb,
                       'n', '{"ko":"사용 및 시간 경과에 따라 에이징 발생","en":"Ages naturally with use and time","ja":"使用および時間の経過によりエイジングが生じます"}'::jsonb)
  ) as rows,
  '{"ko":"본 제품은 소재 특성상 사용 중 스크래치, 도장 벗겨짐 및 변색이 발생할 수 있습니다. 이는 불량이나 하자가 아닌 자연스러운 에이징 과정이며, 교환 및 환불 사유에 해당하지 않습니다.","en":"Because of its material, this product may get scratches, chipped coating and discoloration with use. This is a natural aging process, not a fault or defect, and is not grounds for exchange or refund.","ja":"本製品は素材の特性上、使用中に傷、塗装の剥がれおよび変色が生じることがあります。これは不良や欠陥ではなく自然なエイジングの過程であり、交換および返品の対象にはなりません。"}'::jsonb as note
)
update public.shop_products p
set spec = jsonb_build_object(
      'rows', base.rows || jsonb_build_array(jsonb_build_object(
        'k', '{"ko":"사이즈","en":"Size","ja":"サイズ"}'::jsonb,
        'v', jsonb_build_object('ko', s.size, 'en', s.size, 'ja', s.size))),
      'note', base.note),
    updated_at = now()
from base, (values ('terra-base-s', '40 × 40 × 71 mm'), ('terra-base-m', '63 × 63 × 78 mm')) as s(id, size)
where p.id = s.id;
