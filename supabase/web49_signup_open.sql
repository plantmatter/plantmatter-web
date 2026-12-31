-- PLANT MATTER — 정식 오픈 전 쇼핑몰 회원가입 막기 (사장님 지시 2026-12-31 '당장은 가입이랑 결제를 막아둘 수 있어?' → 시안 B 버튼 잠금형)
-- 사이트 화면은 assets/js/shop.js 의 config.joinOpen 이 막고, 이 파일은 화면을 거치지 않은 가입까지 막습니다.
-- 가입 정보에 shop 이 들어 있는 가입(= 쇼핑몰 회원가입)만 막음 → 계정 · 확인 메일이 생기지 않음 · 앱 가입 · 기존 회원 로그인 · 비밀번호 찾기는 그대로
-- 오픈할 때: 아래 private.shop_signup_open() 만 select true 로 바꿔 실행 + 두 저장소 shop.js 의 joinOpen: true
--   ※ 이 파일 전체를 다시 실행하지 말 것 — create_shop_customer 는 web50(휴대폰 번호 필수)이 다시 고침
create or replace function private.shop_signup_open() returns boolean
language sql stable set search_path = ''
as $$ select false $$;
revoke all on function private.shop_signup_open() from public, anon, authenticated;

create or replace function public.create_shop_customer() returns trigger
language plpgsql security definer set search_path = ''
as $function$
declare
  s jsonb := new.raw_user_meta_data -> 'shop';
  v_id text;
  v_phone text;
begin
  if s is null or jsonb_typeof(s) <> 'object' then
    return new;
  end if;
  -- 정식 오픈 전에는 쇼핑몰 가입을 받지 않음 (web49)
  if not private.shop_signup_open() then
    raise exception 'signup_closed' using errcode = 'P0001';
  end if;
  v_phone := left(regexp_replace(coalesce(s ->> 'phone', ''), '[^0-9]', '', 'g'), 15);
  -- 휴대폰 번호 하나당 한 계정 (web45): 확인 메일을 끝낸 계정이 이미 쓰는 번호면 가입 자체를 막음
  if v_phone <> '' then
    perform public.shop_phone_release(v_phone, new.id);
    if exists (select 1 from public.shop_customers c where c.phone = v_phone) then
      raise exception 'phone_taken' using errcode = '23505';
    end if;
  end if;
  v_id := btrim(coalesce(s ->> 'name', ''));
  if v_id !~ '^[가-힣A-Za-z0-9._-]{2,20}$'
     or exists (select 1 from public.shop_customers c where lower(btrim(c.name)) = lower(v_id)) then
    v_id := '';
  end if;
  begin
    insert into public.shop_customers (id, name, real_name, phone, zip, addr, addr2, marketing_consent,
      terms_accepted_at, privacy_accepted_at, age_confirmed_at, marketing_consented_at)
    values (
      new.id,
      v_id,
      left(btrim(coalesce(s ->> 'real_name', '')), 40),   -- 이름 (사장님 지시 2026-12-22 '가입시 이름도')
      v_phone,
      left(regexp_replace(coalesce(s ->> 'zip', ''), '[^0-9]', '', 'g'), 5),
      left(btrim(coalesce(s ->> 'addr', '')), 120),
      left(btrim(coalesce(s ->> 'addr2', '')), 80),
      coalesce((s ->> 'marketing')::boolean, false),
      case when coalesce((s ->> 'terms')::boolean, false) then now() end,
      case when coalesce((s ->> 'privacy')::boolean, false) then now() end,
      case when coalesce((s ->> 'age14')::boolean, false) then now() end,
      case when coalesce((s ->> 'marketing')::boolean, false) then now() end)
    on conflict (id) do nothing;
  exception when others then
    raise warning 'shop_customers insert skipped for %: %', new.id, sqlerrm;
  end;
  return new;
end $function$;
