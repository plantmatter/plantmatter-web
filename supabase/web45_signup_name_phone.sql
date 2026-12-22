-- PLANT MATTER — web45: 회원가입 이름 · 휴대폰 번호 하나당 한 계정 (사장님 지시 2026-12-22 '가입시 이름도 넣도록' · '한 번호당 한번만 가입할 수 있게')
--   ▸ 이름 = shop_customers.real_name (web04 에 이미 있던 칸 · 40자) — 가입할 때 받아 트리거가 복사 · 마이페이지 › 회원 정보에서 고침(set_my_real_name · 본인인증한 계정은 고정)
--   ▸ 휴대폰 번호는 한 계정만 (shop_customers_phone_one 고유 색인) — 가입 트리거(create_shop_customer)가 가입 자체를 막고
--     (Supabase 가입 응답 = 500 · 'phone_taken' → 가입 화면 휴대폰 칸에 '이미 가입된 휴대폰 번호' · 예전처럼 'Database error saving new user' 로 와도 같게 · auth.users 트리거는 이것 하나뿐),
--     마이페이지 › 회원 정보에서 바꿀 때는 save_shop_customer 가 막음 ('phone_taken')
--     번호를 미리 묻는 공개 함수는 두지 않음 (누구나 아무 번호나 가입 여부를 알아볼 수 있게 되므로 · 가입 요청은 Supabase 가 횟수를 제한함)
--   ▸ 확인 메일(코드)을 끝내지 않은 계정은 번호를 차지하지 않음 — 같은 번호로 새로 가입하면 그 계정의 번호를 비움 (shop_phone_release)
-- 여러 번 실행해도 안전합니다.

create unique index if not exists shop_customers_phone_one on public.shop_customers (phone) where phone <> '';

/* 확인 메일을 끝내지 않은 다른 계정이 이 번호를 갖고 있으면 비움 (그 계정은 확인을 끝낸 뒤 회원 정보에서 다시 넣음) */
create or replace function public.shop_phone_release(p_phone text, p_keep uuid)
returns void language sql security definer set search_path = '' as $$
  update public.shop_customers c set phone = '', updated_at = now()
    from auth.users u
   where u.id = c.id and c.phone = p_phone and c.id is distinct from p_keep and u.email_confirmed_at is null;
$$;
revoke all on function public.shop_phone_release(text, uuid) from public, anon, authenticated;

/* 마이페이지 › 회원 정보: 이름 고치기 (본인인증한 계정은 인증된 이름으로 고정) */
create or replace function public.set_my_real_name(p_real_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare v text := left(btrim(coalesce(p_real_name, '')), 40);
begin
  if (select auth.uid()) is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if v = '' then raise exception 'name_required' using errcode = '22023'; end if;
  update public.shop_customers set real_name = v, updated_at = now()
   where id = (select auth.uid()) and identity_verified_at is null;
end $$;
revoke all on function public.set_my_real_name(text) from public, anon;
grant execute on function public.set_my_real_name(text) to authenticated;

CREATE OR REPLACE FUNCTION public.create_shop_customer()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s jsonb := new.raw_user_meta_data -> 'shop';
  v_id text;
  v_phone text;
begin
  if s is null or jsonb_typeof(s) <> 'object' then
    return new;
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

CREATE OR REPLACE FUNCTION public.save_shop_customer(p_name text, p_phone text, p_zip text, p_addr text, p_addr2 text, p_marketing boolean DEFAULT false, p_accept_terms boolean DEFAULT false, p_accept_privacy boolean DEFAULT false, p_confirm_age boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_row public.shop_customers%rowtype;
  v_exists boolean;
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := left(regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g'), 15);
  v_changed boolean := false;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select * into v_row from public.shop_customers c where c.id = v_uid;
  v_exists := found;
  if not v_exists then
    if not (coalesce(p_accept_terms, false) and coalesce(p_accept_privacy, false) and coalesce(p_confirm_age, false)) then
      raise exception 'consent required' using errcode = '22023';
    end if;
  end if;
  -- 아이디: 새로 정하거나 바꿀 때만 형식 확인 (예전부터 쓰던 값을 그대로 두는 것은 허용)
  if not (v_exists and v_name = v_row.name and v_name <> '') then
    if v_name !~ '^[가-힣A-Za-z0-9._-]{2,20}$' then
      raise exception 'id_invalid' using errcode = '22023';
    end if;
  end if;
  if exists (select 1 from public.shop_customers c where lower(btrim(c.name)) = lower(v_name) and c.id <> v_uid) then
    raise exception 'id_taken' using errcode = '23505';
  end if;
  -- 휴대폰 번호 하나당 한 계정 (web45) — 확인 메일을 끝내지 않은 계정이 쓰던 번호는 비워 주고 받음
  if v_phone <> '' then
    perform public.shop_phone_release(v_phone, v_uid);
    if exists (select 1 from public.shop_customers c where c.phone = v_phone and c.id <> v_uid) then
      raise exception 'phone_taken' using errcode = '23505';
    end if;
  end if;
  if v_exists then
    v_changed := v_row.name <> '' and v_name is distinct from v_row.name;
    if v_changed and v_row.name_change_count >= 2 and v_row.name_changed_at > now() - interval '60 days' then
      raise exception 'name_locked:%',
        to_char((v_row.name_changed_at + interval '60 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
        using errcode = 'P0001';
    end if;
    if v_row.identity_verified_at is not null then
      v_phone := v_row.phone;   -- 본인인증한 번호로 고정
    end if;
  end if;
  insert into public.shop_customers as c (id, name, phone, zip, addr, addr2, marketing_consent,
    terms_accepted_at, privacy_accepted_at, age_confirmed_at, marketing_consented_at, updated_at)
  values (
    v_uid, v_name, v_phone,
    left(regexp_replace(coalesce(p_zip, ''), '[^0-9]', '', 'g'), 5),
    left(btrim(coalesce(p_addr, '')), 120),
    left(btrim(coalesce(p_addr2, '')), 80),
    coalesce(p_marketing, false),
    now(), now(), now(),
    case when coalesce(p_marketing, false) then now() end,
    now())
  on conflict (id) do update set
    name = excluded.name, phone = excluded.phone, zip = excluded.zip, addr = excluded.addr, addr2 = excluded.addr2,
    marketing_consent = excluded.marketing_consent,
    marketing_consented_at = case when c.marketing_consent is distinct from excluded.marketing_consent
      then now() else c.marketing_consented_at end,
    terms_accepted_at = coalesce(c.terms_accepted_at, excluded.terms_accepted_at),
    privacy_accepted_at = coalesce(c.privacy_accepted_at, excluded.privacy_accepted_at),
    age_confirmed_at = coalesce(c.age_confirmed_at, excluded.age_confirmed_at),
    name_change_count = c.name_change_count + case when v_changed then 1 else 0 end,
    name_changed_at = case when v_changed then now() else c.name_changed_at end,
    updated_at = now();
end $function$;
