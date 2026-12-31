-- PLANT MATTER — 휴대폰 번호 필수 · 가입 축하 적립금 중복 수령 방지 (사장님 지시 2026-12-31 '가입시 포인트 중복 방지를 위해서 핸드폰 번호를 필수로 넣게 하자')
--   · 가입 화면 칸은 전부터 필수였지만 서버는 번호가 비어 있어도 가입 · 적립금 지급을 받아 주었음 → 서버도 필수로
--   · 휴대폰 번호(010 · 011 · 016~019)만 받음 — 집 전화 · 인터넷 전화 번호로 계정을 더 만들지 못하게
--   · 적립금은 번호 하나에 한 번: 번호가 없으면 주지 않음 (확인 메일을 안 끝낸 계정은 같은 번호로 새로 가입하면 번호가 비워짐 — shop_phone_release · 예전엔 그 계정이 나중에 인증을 마치면 번호 없이 한 번 더 받았음)
--     번호 없이 인증을 마친 쇼핑몰 회원은 회원 정보에 새 번호를 넣는 순간 지급 (그 번호로 받은 적이 없을 때만)
--   · 휴대폰 번호 인증(문자)은 하지 않으므로 남의 번호나 없는 번호를 지어 넣는 것까지는 막지 못함
create or replace function private.is_mobile(p text) returns boolean
language sql immutable set search_path = ''
as $$ select coalesce(p, '') ~ '^01[016789][0-9]{7,8}$' $$;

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
  -- 정식 오픈 전에는 쇼핑몰 가입을 받지 않음 (web49)
  if not private.shop_signup_open() then
    raise exception 'signup_closed' using errcode = 'P0001';
  end if;
  v_phone := left(regexp_replace(coalesce(s ->> 'phone', ''), '[^0-9]', '', 'g'), 15);
  -- 휴대폰 번호 필수 (web50) — 없거나 휴대폰 번호가 아니면 가입 자체를 막음 (계정 · 메일 안 생김)
  if not private.is_mobile(v_phone) then
    raise exception 'phone_required' using errcode = '22023';
  end if;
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
  -- 휴대폰 번호 필수 (web50) — 비우거나 휴대폰 번호가 아닌 값으로 바꿀 수 없음 (본인인증한 번호는 아래에서 고정)
  if v_row.identity_verified_at is null and not private.is_mobile(v_phone) then
    raise exception 'phone_required' using errcode = '22023';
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

CREATE OR REPLACE FUNCTION private.grant_signup_bonus(uid uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ph text;
  h  text;
begin
  if uid is null then return false; end if;
  if exists (select 1 from public.shop_points p where p.user_id = uid and p.kind = 'bonus') then return false; end if;
  select c.phone into ph from public.shop_customers c where c.id = uid;
  if not found then return false; end if;   -- 쇼핑몰 회원이 아닌 계정
  if not private.is_mobile(ph) then return false; end if;   -- 휴대폰 번호가 없으면 주지 않음 (web50) · 번호를 넣는 순간 on_customer_phone 이 다시 부름
  h := private.phone_hash(ph);
  if h is null then return false; end if;
  insert into private.signup_bonus_phones (phone_hash, user_id) values (h, uid) on conflict (phone_hash) do nothing;
  if not found and not exists (select 1 from private.signup_bonus_phones b where b.phone_hash = h and b.user_id = uid) then
    return false;   -- 이 번호로 이미 받음 (다른 계정 · 탈퇴 후 재가입 등)
  end if;
  insert into public.shop_points (user_id, kind, amount) values (uid, 'bonus', public.signup_bonus_amount());
  return true;
end
$function$;

CREATE OR REPLACE FUNCTION private.on_customer_phone()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare h text;
begin
  if new.phone is not distinct from old.phone then return new; end if;
  if exists (select 1 from public.shop_points p where p.user_id = new.id and p.kind = 'bonus') then
    h := private.phone_hash(new.phone);   -- 이미 받은 회원이 번호를 바꾸면 새 번호도 '받은 번호'로
    if h is not null then
      insert into private.signup_bonus_phones (phone_hash, user_id) values (h, new.id) on conflict (phone_hash) do nothing;
    end if;
  elsif exists (select 1 from auth.users u where u.id = new.id and u.email_confirmed_at is not null and jsonb_typeof(u.raw_user_meta_data -> 'shop') = 'object') then
    begin
      perform private.grant_signup_bonus(new.id);   -- 번호 없이 인증을 마친 쇼핑몰 회원이 나중에 번호를 넣은 때 (web50)
    exception when others then
      raise warning 'signup bonus % : %', new.id, sqlerrm;
    end;
  end if;
  return new;
end
$function$;
