-- web46 · 회원가입 축하 적립금 5,000P (사장님 지시 2026-12-28 '첫 가입 고객 전원 5000 적립금 증정')
--   · 쇼핑몰 회원(shop_customers)이 이메일 인증을 마치는 순간 한 번 5,000P (적립금 종류 'bonus' · 메모 없이 · 화면 이름 = i18n ptsBonus)
--   · 사용 조건 없음 · 유효기간 없음 (다른 적립금과 같음) · 기존 회원(2026-12-28 기준 4명)도 한 번 지급
--   · 탈퇴 뒤 같은 휴대폰 번호로 다시 가입하면 주지 않음 → 휴대폰 번호를 복원할 수 없는 값(HMAC-SHA256 · 비밀 키는 private.app_secret)으로만 보관
--     회원인 동안 + 탈퇴 후 1년 (매일 cron 'signup-bonus-cleanup' 이 지움) · 개인정보처리방침 2027-01-04 시행 — 그 전에 탈퇴하면 바로 지움
--   · private 스키마는 사이트 API 에 열려 있지 않음 (읽기 · 쓰기 모두 아래 함수만)

-- 1) 적립금 종류에 'bonus'
alter table public.shop_points drop constraint if exists shop_points_kind_check;
alter table public.shop_points add constraint shop_points_kind_check check (kind in ('earn', 'revoke', 'adjust', 'use', 'refund', 'bonus'));

-- 2) 비밀 키 · 지급한 번호(해시)
create table if not exists private.app_secret (name text primary key, value bytea not null);
insert into private.app_secret (name, value) values ('signup_bonus_pepper', extensions.gen_random_bytes(32)) on conflict (name) do nothing;
revoke all on private.app_secret from public, anon, authenticated;

create table if not exists private.signup_bonus_phones (
  phone_hash   text primary key,
  user_id      uuid references auth.users (id) on delete set null,
  granted_at   timestamptz not null default now(),
  withdrawn_at timestamptz
);
revoke all on private.signup_bonus_phones from public, anon, authenticated;

create or replace function public.signup_bonus_amount() returns integer language sql immutable set search_path = '' as $$ select 1000 $$;   -- 2027-01-02 부터 1,000P (web57) · 처음엔 5,000P

create or replace function private.phone_hash(p text) returns text
language sql stable security definer set search_path = '' as $$
  select case when length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) >= 9
    then encode(extensions.hmac(convert_to(regexp_replace(p, '\D', '', 'g'), 'UTF8'),
                                (select s.value from private.app_secret s where s.name = 'signup_bonus_pepper'), 'sha256'), 'hex')
  end
$$;
revoke all on function private.phone_hash(text) from public, anon, authenticated;

-- 3) 지급 (한 계정에 한 번 · 같은 번호로 이미 받았으면 안 줌)
create or replace function private.grant_signup_bonus(uid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  ph text;
  h  text;
begin
  if uid is null then return false; end if;
  if exists (select 1 from public.shop_points p where p.user_id = uid and p.kind = 'bonus') then return false; end if;
  select c.phone into ph from public.shop_customers c where c.id = uid;
  if not found then return false; end if;   -- 쇼핑몰 회원이 아닌 계정
  h := private.phone_hash(ph);
  if h is not null then
    insert into private.signup_bonus_phones (phone_hash, user_id) values (h, uid) on conflict (phone_hash) do nothing;
    if not found and not exists (select 1 from private.signup_bonus_phones b where b.phone_hash = h and b.user_id = uid) then
      return false;   -- 이 번호로 이미 받음 (탈퇴 후 재가입 등)
    end if;
  end if;
  insert into public.shop_points (user_id, kind, amount) values (uid, 'bonus', public.signup_bonus_amount());
  return true;
end
$$;
revoke all on function private.grant_signup_bonus(uuid) from public, anon, authenticated;

-- 4) 이메일 인증을 마치는 순간 (가입 트리거 on_plantmatter_shop_signup 다음에 돌도록 이름 zz_)
create or replace function private.on_user_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null and (tg_op = 'INSERT' or old.email_confirmed_at is null) then
    begin
      perform private.grant_signup_bonus(new.id);
    exception when others then
      raise warning 'signup bonus % : %', new.id, sqlerrm;   -- 적립금 때문에 가입 · 인증이 막히지 않게
    end;
  end if;
  return new;
end
$$;
drop trigger if exists zz_shop_signup_bonus_ins on auth.users;
drop trigger if exists zz_shop_signup_bonus_upd on auth.users;
create trigger zz_shop_signup_bonus_ins after insert on auth.users for each row execute function private.on_user_confirmed();
create trigger zz_shop_signup_bonus_upd after update of email_confirmed_at on auth.users for each row execute function private.on_user_confirmed();

-- 5) 받은 회원이 휴대폰 번호를 바꾸면 새 번호도 '받은 번호'로
create or replace function private.on_customer_phone() returns trigger
language plpgsql security definer set search_path = '' as $$
declare h text;
begin
  if new.phone is distinct from old.phone and exists (select 1 from public.shop_points p where p.user_id = new.id and p.kind = 'bonus') then
    h := private.phone_hash(new.phone);
    if h is not null then
      insert into private.signup_bonus_phones (phone_hash, user_id) values (h, new.id) on conflict (phone_hash) do nothing;
    end if;
  end if;
  return new;
end
$$;
drop trigger if exists shop_customers_bonus_phone on public.shop_customers;
create trigger shop_customers_bonus_phone after update of phone on public.shop_customers for each row execute function private.on_customer_phone();

-- 6) 탈퇴 (본인 탈퇴 · 관리자 탈퇴 처리 모두 auth.users 삭제) → 탈퇴 날짜를 적어 두고 1년 뒤 지움 · 개인정보처리방침 시행(2027-01-04) 전 탈퇴는 바로 지움
create or replace function private.on_user_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if now() < timestamptz '2027-01-04 00:00:00+09' then
    delete from private.signup_bonus_phones where user_id = old.id;
  else
    update private.signup_bonus_phones set withdrawn_at = now() where user_id = old.id;
  end if;
  return old;
end
$$;
drop trigger if exists zz_shop_signup_bonus_del on auth.users;
create trigger zz_shop_signup_bonus_del before delete on auth.users for each row execute function private.on_user_deleted();

-- 7) 탈퇴 후 1년 지난 번호(해시) 지우기 — 매일 한국 새벽 2:10
select cron.unschedule('signup-bonus-cleanup') where exists (select 1 from cron.job where jobname = 'signup-bonus-cleanup');
select cron.schedule('signup-bonus-cleanup', '10 17 * * *',
  $$delete from private.signup_bonus_phones where withdrawn_at is not null and withdrawn_at < now() - interval '1 year'$$);

-- 8) 지금 있는 회원 (이메일 인증 마친 쇼핑몰 회원) 한 번 지급
select count(*) filter (where private.grant_signup_bonus(c.id)) as granted
from public.shop_customers c join auth.users u on u.id = c.id
where u.email_confirmed_at is not null;
