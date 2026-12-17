-- PLANT MATTER WEB / 29 — 이용 정지 (3일 · 7일) · 정지 풀기 (사장님 지시 2026-12)
-- 마이페이지 › 관리자 › 이용자 관리 › 가입자 › [관리] › 이용 제한 (assets/js/admin-users.js) 에서 씀. web28 다음에 실행. 여러 번 실행해도 안전합니다.
--  ① 이용 정지   admin_suspend_member(회원, 3 또는 7, 사유) — 그 기간 동안 로그인할 수 없음 (Supabase 로그인의 banned_until)
--                 · 열려 있던 로그인도 끊음 (auth.sessions 삭제 → 길어야 1시간 안에 로그아웃) · 기간이 지나면 저절로 풀림
--                 · 웹 · 앱 같은 계정이라 앱 로그인도 함께 막힘 · 이미 접수된 주문 · 적립금은 그대로
--                 · 관리자 계정 · 본인은 불가 · 사유 필수 · 정지 중에 다시 하면 지금부터 새 기간으로 바뀜
--  ② 정지 풀기   admin_unsuspend_member(회원)
--  ③ 가입자 목록 admin_members 에 정지 끝나는 때(suspended_until) · 정지한 때(suspended_at) · 정지 사유(suspend_reason) · 지난 1년 정지 횟수(suspensions) 추가
--  처리 기록 admin_actions (web28) 에 회원 번호(target_id) · 정지 끝(until_at) 칸 추가 — 1년 보관 (개인정보처리방침 2)
--  이용약관 제7조 ③ (정지 기간 · 알림) · ④ (반복 시 자격 상실) · ⑤ (상실 전 소명 기회)

alter table public.admin_actions add column if not exists target_id uuid;          -- 탈퇴 뒤에도 남도록 연결(fk) 없이
alter table public.admin_actions add column if not exists until_at timestamptz;    -- 이용 정지가 끝나는 때
create index if not exists admin_actions_target_idx on public.admin_actions (target_id, created_at desc);

-- ---------- 이용 정지 ----------
create or replace function public.admin_suspend_member(p_user uuid, p_days integer, p_reason text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_reason text := left(btrim(coalesce(p_reason, '')), 300);
  v_until timestamptz;
begin
  if not public.is_app_admin() then
    raise exception 'not admin' using errcode = '42501';
  end if;
  if p_days is null or p_days not in (3, 7) then
    raise exception 'days_invalid' using errcode = '22023';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'self' using errcode = '22023';
  end if;
  if exists (select 1 from public.app_admins a where a.user_id = p_user) then
    raise exception 'target_admin' using errcode = '22023';
  end if;
  select c.name into v_name from public.shop_customers c where c.id = p_user;
  if not found then
    raise exception 'member_missing' using errcode = 'P0002';
  end if;
  if v_reason = '' then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  v_until := now() + make_interval(days => p_days);
  update auth.users u set banned_until = v_until, updated_at = now() where u.id = p_user;
  delete from auth.sessions s where s.user_id = p_user;                 -- 열려 있던 로그인 끊기 (새로 고칠 때 거절됨)
  delete from auth.refresh_tokens r where r.user_id = p_user::text;
  insert into public.admin_actions (admin_id, action, target_id, target_label, reason, until_at)
  values ((select auth.uid()), 'suspend_member', p_user, coalesce(v_name, ''), v_reason, v_until);
  return v_until;
end $$;
revoke all on function public.admin_suspend_member(uuid, integer, text) from public, anon;
grant execute on function public.admin_suspend_member(uuid, integer, text) to authenticated;

-- ---------- 정지 풀기 ----------
create or replace function public.admin_unsuspend_member(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if not public.is_app_admin() then
    raise exception 'not admin' using errcode = '42501';
  end if;
  select c.name into v_name from public.shop_customers c where c.id = p_user;
  if not found then
    raise exception 'member_missing' using errcode = 'P0002';
  end if;
  update auth.users u set banned_until = null, updated_at = now() where u.id = p_user and u.banned_until is not null;
  if found then
    insert into public.admin_actions (admin_id, action, target_id, target_label, reason)
    values ((select auth.uid()), 'unsuspend_member', p_user, coalesce(v_name, ''), '');
  end if;
end $$;
revoke all on function public.admin_unsuspend_member(uuid) from public, anon;
grant execute on function public.admin_unsuspend_member(uuid) to authenticated;

-- ---------- 가입자 (web28 과 같고 끝에 두 칸 추가) ----------
drop function if exists public.admin_members(text);
create function public.admin_members(p_query text default '')
returns table (user_id uuid, member_id text, email text, phone text, joined_at timestamptz, last_sign_in_at timestamptz,
               marketing boolean, orders integer, orders_amount integer, test_orders integer, open_orders integer, balance integer, is_admin boolean,
               suspended_until timestamptz, suspended_at timestamptz, suspend_reason text, suspensions integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := btrim(coalesce(p_query, ''));
  v_digits text := regexp_replace(v_q, '[^0-9]', '', 'g');
  v_like text := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if not public.is_app_admin() then
    raise exception 'not admin' using errcode = '42501';
  end if;
  return query
  select c.id, c.name, u.email::text, c.phone, c.created_at, u.last_sign_in_at, coalesce(c.marketing_consent, false),
         (select count(*) from public.shop_orders o where o.user_id = c.id and not o.test and o.status in ('paid', 'shipped', 'delivered'))::integer,
         (select coalesce(sum(o.amount), 0) from public.shop_orders o where o.user_id = c.id and not o.test and o.status in ('paid', 'shipped', 'delivered'))::integer,
         (select count(*) from public.shop_orders o where o.user_id = c.id and o.test and o.status in ('waiting', 'paid', 'shipped', 'delivered'))::integer,
         (select count(*) from public.shop_orders o where o.user_id = c.id and not o.test and o.status in ('waiting', 'paid', 'shipped'))::integer,
         coalesce((select sum(p.amount) from public.shop_points p where p.user_id = c.id), 0)::integer,
         exists (select 1 from public.app_admins a where a.user_id = c.id),
         case when u.banned_until > now() then u.banned_until end,
         case when u.banned_until > now() then (select x.created_at from public.admin_actions x where x.target_id = c.id and x.action = 'suspend_member' order by x.created_at desc limit 1) end,
         case when u.banned_until > now() then (select x.reason from public.admin_actions x where x.target_id = c.id and x.action = 'suspend_member' order by x.created_at desc limit 1) end,
         (select count(*) from public.admin_actions x where x.target_id = c.id and x.action = 'suspend_member' and x.created_at > now() - interval '1 year')::integer
  from public.shop_customers c
  join auth.users u on u.id = c.id
  where v_q = ''
     or c.name ilike v_like
     or u.email ilike v_like
     or (char_length(v_digits) >= 4 and c.phone like '%' || v_digits || '%')
  order by c.created_at desc
  limit 50;
end $$;
revoke all on function public.admin_members(text) from public, anon;
grant execute on function public.admin_members(text) to authenticated;

-- ---------- 강제 탈퇴 (web28 과 같고 기록에 회원 번호를 남김) ----------
create or replace function public.admin_delete_member(p_user uuid, p_reason text, p_confirm text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_reason text := left(btrim(coalesce(p_reason, '')), 300);
begin
  if not public.is_app_admin() then
    raise exception 'not admin' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'self' using errcode = '22023';
  end if;
  if exists (select 1 from public.app_admins a where a.user_id = p_user) then
    raise exception 'target_admin' using errcode = '22023';
  end if;
  select c.name into v_name from public.shop_customers c where c.id = p_user;
  if not found then
    raise exception 'member_missing' using errcode = 'P0002';
  end if;
  if v_reason = '' then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  if btrim(coalesce(p_confirm, '')) is distinct from btrim(coalesce(v_name, '')) then
    raise exception 'confirm_mismatch' using errcode = '22023';
  end if;
  if exists (select 1 from public.shop_orders o where o.user_id = p_user and not o.test and o.status in ('waiting', 'paid', 'shipped')) then
    raise exception 'open_orders' using errcode = 'P0001';
  end if;
  insert into public.admin_actions (admin_id, action, target_id, target_label, reason) values ((select auth.uid()), 'delete_member', p_user, coalesce(v_name, ''), v_reason);
  delete from auth.users u where u.id = p_user;   -- 앱 · 웹 같은 계정 전체 (연결된 표는 함께 삭제되거나 연결만 끊김)
end $$;
revoke all on function public.admin_delete_member(uuid, text, text) from public, anon;
grant execute on function public.admin_delete_member(uuid, text, text) to authenticated;
