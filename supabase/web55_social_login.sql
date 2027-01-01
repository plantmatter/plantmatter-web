-- PLANT MATTER — 네이버 · 카카오 · 구글 로그인 · 회원가입 (사장님 지시 2027-01-02)
-- ▸ 카카오 · 구글 = Supabase 에 들어 있는 제공자 · 네이버 = Supabase 사용자 지정(custom) OIDC 제공자 'custom:naver' (이메일 · 이름은 받지 않음 — email_optional)
-- ▸ 간편 로그인으로 처음 오면 계정만 생기고 shop_customers 줄은 없음 → 사이트 '추가 정보' 화면이 save_shop_customer 로 만듦 (아이디 · 휴대폰 번호 · 동의)
-- ▸ 이 파일이 맞추는 것
--    ① 정식 오픈 전(private.shop_signup_open() = false)에는 간편 가입도 막음 (signup_closed)
--    ② 이메일이 없는 간편 로그인 회원의 휴대폰 번호를 '확인 메일을 안 끝낸 계정'으로 보고 비우지 않게 (shop_phone_release)
--    ③ 가입 축하 적립금: 간편 가입을 마치는 순간 한 번 (휴대폰 번호 하나에 한 번 — 이메일 가입과 같은 private.grant_signup_bonus)
-- ▸ 여러 번 실행해도 됨 · web45 · web50 을 다시 실행하면 이 파일도 다시 (save_shop_customer · shop_phone_release 를 다시 만듦)

-- 간편 로그인으로만 쓰는 계정인지 (앱 · 이메일 · 애플 계정에 연결된 것은 아님)
create or replace function private.is_social_only(uid uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from auth.identities i where i.user_id = uid and i.provider in ('kakao', 'google', 'custom:naver'))
     and not exists (select 1 from auth.identities i where i.user_id = uid and i.provider in ('email', 'apple'))
$$;
revoke all on function private.is_social_only(uuid) from public, anon, authenticated;

-- ② 확인 메일을 끝내지 않은 계정이 잡고 있던 번호만 비움 — 간편 로그인 회원은 그 회사가 본인을 확인했으므로 제외
create or replace function public.shop_phone_release(p_phone text, p_keep uuid)
returns void language sql security definer set search_path to '' as $$
  update public.shop_customers c set phone = '', updated_at = now()
    from auth.users u
   where u.id = c.id and c.phone = p_phone and c.id is distinct from p_keep and u.email_confirmed_at is null
     and not private.is_social_only(c.id);
$$;
revoke all on function public.shop_phone_release(text, uuid) from public, anon, authenticated;

-- ① 회원 정보 저장 (web50 과 같고, 처음 저장할 때 간편 로그인 회원이면 정식 오픈했는지 봄)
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
    -- 정식 오픈 전에는 간편 로그인(네이버 · 카카오 · 구글)으로 새로 가입하는 것도 받지 않음 (web55)
    if private.is_social_only(v_uid) and not private.shop_signup_open() then
      raise exception 'signup_closed' using errcode = 'P0001';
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

-- ③ 간편 가입을 마친 순간(회원 정보 줄이 처음 생길 때) 가입 축하 적립금
--    이메일 가입은 이 줄이 생길 때 아직 간편 로그인 계정이 아니므로 예전처럼 메일 인증 때 받음
create or replace function private.on_social_join()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if private.is_social_only(new.id) then
    begin
      perform private.grant_signup_bonus(new.id);
    exception when others then
      raise warning 'signup bonus % : %', new.id, sqlerrm;   -- 적립금 때문에 가입이 막히지 않게
    end;
  end if;
  return new;
end $$;
revoke all on function private.on_social_join() from public, anon, authenticated;
drop trigger if exists shop_customers_social_bonus on public.shop_customers;
create trigger shop_customers_social_bonus after insert on public.shop_customers
  for each row execute function private.on_social_join();
