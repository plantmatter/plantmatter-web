-- PLANT MATTER WEB / 25 — 기본 배송지에도 배송지 이름 · 받는 분 · 연락처 (마이페이지 › 주소록에서 수정 · 사장님 지시 2026-12)
-- 기본 배송지는 shop_customers 에 있음 (web01). 회원 정보의 아이디 · 휴대폰 번호는 그대로 두고, 배송지용 칸을 따로 둡니다.
--   ship_label: 배송지 이름 (예: 집) · ship_name: 받는 분 · ship_phone: 배송지 연락처 (비우면 회원 휴대폰 번호를 씀)
-- 결제 화면에서 기본 배송지를 고르면 받는 분 · 연락처도 함께 채워집니다 (assets/js/checkout.js).
-- 여러 번 실행해도 안전합니다.

alter table public.shop_customers
  add column if not exists ship_label text not null default '' check (char_length(ship_label) <= 20),
  add column if not exists ship_name text not null default '' check (char_length(ship_name) <= 40),
  add column if not exists ship_phone text not null default '' check (ship_phone = '' or ship_phone ~ '^[0-9]{8,15}$');

-- 본인 기본 배송지만 고침 (회원 정보가 먼저 저장돼 있어야 함 — 아이디 · 동의는 save_shop_customer 에서)
create or replace function public.save_default_address(p_label text, p_name text, p_phone text, p_zip text, p_addr text, p_addr2 text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_phone text := left(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 15);
  v_zip text := left(regexp_replace(coalesce(p_zip, ''), '[^0-9]', '', 'g'), 5);
  v_addr text := left(btrim(coalesce(p_addr, '')), 120);
  v_name text := left(btrim(coalesce(p_name, '')), 40);
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if v_zip !~ '^[0-9]{5}$' or v_addr = '' or v_name = '' then
    raise exception 'address_invalid' using errcode = '22023';
  end if;
  if v_phone !~ '^[0-9]{8,15}$' then
    raise exception 'phone_invalid' using errcode = '22023';
  end if;
  update public.shop_customers c set
    ship_label = left(btrim(coalesce(p_label, '')), 20),
    ship_name = v_name,
    ship_phone = v_phone,
    zip = v_zip,
    addr = v_addr,
    addr2 = left(btrim(coalesce(p_addr2, '')), 80),
    updated_at = now()
  where c.id = v_uid;
  if not found then
    raise exception 'customer_missing' using errcode = 'P0002';
  end if;
end $$;
revoke all on function public.save_default_address(text, text, text, text, text, text) from public, anon;
grant execute on function public.save_default_address(text, text, text, text, text, text) to authenticated;
