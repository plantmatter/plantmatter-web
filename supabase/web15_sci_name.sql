-- PLANT MATTER — web15: 유통명 ↔ 학명 따로 쓰기
-- sci      = 유통명 (이름 아래 둘째 줄 · 목록 카드 · 장바구니 · 주문서)   예) ["Staurogyne subglabra", ""]
-- sci_name = 학명 (식물 상세 › 개체 정보의 '학명' 줄 · 명명자는 여기에만) 예) ["Staurogyne subglabra", "C.B.Clarke"]
--            [이탤릭 부분, 나머지(명명자 등)] · 비어 있으면 개체 정보에도 유통명(sci)을 그대로 보임
-- 관리자 페이지 › 제품 편집 › 유통명 · 학명 칸에서 넣고 고칩니다.
-- 여러 번 실행해도 안전합니다.

alter table public.shop_products add column if not exists sci_name jsonb;

-- 스트로징 서브글라브라: 유통명 · 학명 모두 C.B.Clarke
update public.shop_products set
  sci = '["Staurogyne subglabra", "C.B.Clarke"]'::jsonb,
  sci_name = '["Staurogyne subglabra", "C.B.Clarke"]'::jsonb,
  updated_at = now()
where id = 'staurogyne-subglabra';

-- 쿨카시아 로툰디폴리아: 학명에만 Bogner
update public.shop_products set sci_name = '["Culcasia rotundifolia", "Bogner"]'::jsonb, updated_at = now()
where id = 'culcasia-rotundifolia';

-- 확인: select id, sci, sci_name from public.shop_products where sci_name is not null;
