-- PLANT MATTER WEB / 28 — 관리자 › 이용자 관리 (사장님 지시 2026-12)
-- 마이페이지 왼쪽 메뉴 '관리자' › 이용자 관리 (assets/js/admin-users.js) 에서 씀. web26 · web27 다음에 실행. 여러 번 실행해도 안전합니다.
--  ① 가입자 확인     admin_members(검색어)      — 아이디 · 이메일 · 휴대폰 · 가입일 · 최근 로그인 · 주문 · 적립금
--  ② 강제 탈퇴       admin_delete_member(...)   — 계정 전체 삭제(회원 본인 탈퇴와 같음: 앱 기록 · 주소록 · 적립금 함께 삭제, 주문 기록은 연결만 끊김)
--                    관리자 계정 · 본인은 불가 · 진행 중인 실제 주문(입금 대기 · 결제 완료 · 배송 중)이 있으면 불가 · 사유 필수 · 아이디를 한 번 더 입력해야 함
--                    처리 기록(admin_actions: 아이디 · 사유 · 처리한 관리자 · 시각)은 1년 보관
--  ③ 적립금 관리     web27 의 admin_adjust_points 를 그대로 씀
--  ④ 방문 통계       log_visit(사이트, 페이지, 유입) — 누구나 호출(페이지를 열 때 layout.js) · admin_visit_stats(일수)
--     쿠키 · 브라우저 저장소에 아무것도 남기지 않음. 접속 IP 는 저장하지 않고 (IP + 브라우저 정보 + 그날의 임의 값) 을 되돌릴 수 없게 바꾼 값으로만
--     같은 날 방문자 수를 셈 — 그날의 임의 값은 이틀 뒤 지워져 다시 계산할 수 없음 · 방문 기록은 1년 뒤 삭제 (개인정보처리방침 2 · 9)

-- ---------- 방문 통계 ----------
create table if not exists public.site_visits (
  id bigint generated always as identity primary key,
  day date not null,                                   -- 한국 시간 날짜
  visitor text not null,                               -- 그날만 쓰는 익명 값 (md5)
  site text not null check (site in ('pc', 'm')),
  path text not null check (char_length(path) between 1 and 200),
  ref text not null default '' check (char_length(ref) <= 100),   -- 다른 사이트에서 왔으면 그 주소(도메인)만
  created_at timestamptz not null default now()
);
create index if not exists site_visits_day_idx on public.site_visits (day);
create index if not exists site_visits_visitor_idx on public.site_visits (visitor, path, created_at desc);
alter table public.site_visits enable row level security;   -- 정책 없음: 아래 함수로만 쓰고 읽음
revoke all on public.site_visits from anon, authenticated;

create table if not exists public.site_visit_salts (day date primary key, salt text not null);
alter table public.site_visit_salts enable row level security;
revoke all on public.site_visit_salts from anon, authenticated;

create or replace function public.log_visit(p_site text, p_path text, p_ref text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Asia/Seoul')::date;
  v_h json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  v_ua text := left(coalesce(v_h ->> 'user-agent', ''), 300);
  v_ip text := btrim(split_part(coalesce(v_h ->> 'cf-connecting-ip', v_h ->> 'x-real-ip', v_h ->> 'x-forwarded-for', ''), ',', 1));
  v_raw text := split_part(coalesce(p_path, ''), '#', 1);
  v_path text := left(split_part(v_raw, '?', 1), 200);   -- 주소의 ? 뒤는 버림 (상품 · 행사 페이지의 ?id= 만 남김)
  v_ref text := left(lower(regexp_replace(coalesce(p_ref, ''), '[^A-Za-z0-9.:-]', '', 'g')), 100);
  v_salt text;
  v_visitor text;
begin
  if p_site not in ('pc', 'm') or v_path !~ '^/' then return; end if;
  if v_path ~ '^/(ja/)?(product|event)/$' and v_raw ~ '\?id=[A-Za-z0-9_-]{1,80}$' then
    v_path := v_path || substring(v_raw from '\?id=[A-Za-z0-9_-]{1,80}$');
  end if;
  if v_ua ~* '(bot|crawl|spider|slurp|preview|scrap|headless|lighthouse|facebookexternalhit|kakaotalk-scrap|yeti|daum)' then return; end if;
  select s.salt into v_salt from public.site_visit_salts s where s.day = v_day;
  if v_salt is null then
    insert into public.site_visit_salts (day, salt) values (v_day, md5(random()::text || clock_timestamp()::text))
      on conflict (day) do nothing;
    select s.salt into v_salt from public.site_visit_salts s where s.day = v_day;
    delete from public.site_visit_salts s where s.day < v_day - 1;   -- 지난 값은 지워서 다시 계산할 수 없게
  end if;
  v_visitor := md5(v_salt || '|' || v_ip || '|' || v_ua);
  -- 같은 사람이 같은 페이지를 30분 안에 다시 열면 한 번으로 · 한 사람 하루 300번까지 (장난 방지)
  if exists (select 1 from public.site_visits v where v.visitor = v_visitor and v.path = v_path and v.created_at > now() - interval '30 minutes') then return; end if;
  if (select count(*) from public.site_visits v where v.day = v_day and v.visitor = v_visitor) >= 300 then return; end if;
  insert into public.site_visits (day, visitor, site, path, ref) values (v_day, v_visitor, p_site, v_path, v_ref);
end $$;
revoke all on function public.log_visit(text, text, text) from public;
grant execute on function public.log_visit(text, text, text) to anon, authenticated;

-- 관리자: 최근 p_days 일 방문 통계 (날짜별 페이지뷰 · 방문자, 오늘 · 7일 · 30일 합계, 많이 본 페이지 · 유입 경로 · PC/모바일)
create or replace function public.admin_visit_stats(p_days integer default 14)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_days integer := least(greatest(coalesce(p_days, 14), 1), 90);
begin
  if not public.is_app_admin() then
    raise exception 'not admin' using errcode = '42501';
  end if;
  delete from public.site_visits v where v.day < v_today - 365;          -- 1년 지난 방문 기록 삭제
  delete from public.admin_actions a where a.created_at < now() - interval '1 year';
  return json_build_object(
    'today', v_today,
    'daily', (select coalesce(json_agg(x order by x.day), '[]'::json) from (
        select d::date as day,
               (select count(*) from public.site_visits v where v.day = d::date) as views,
               (select count(distinct v.visitor) from public.site_visits v where v.day = d::date) as visitors,
               (select count(distinct v.visitor) from public.site_visits v where v.day = d::date and v.site = 'm') as mobile
        from generate_series(v_today - (v_days - 1), v_today, interval '1 day') d) x),
    'sum', json_build_object(
        'today_visitors', (select count(distinct v.visitor) from public.site_visits v where v.day = v_today),
        'today_views', (select count(*) from public.site_visits v where v.day = v_today),
        'week_visitors', (select count(*) from (select distinct v.day, v.visitor from public.site_visits v where v.day > v_today - 7) t),
        'month_visitors', (select count(*) from (select distinct v.day, v.visitor from public.site_visits v where v.day > v_today - 30) t),
        'month_views', (select count(*) from public.site_visits v where v.day > v_today - 30)),
    'pages', (select coalesce(json_agg(x), '[]'::json) from (
        select v.path, count(*) as views from public.site_visits v where v.day > v_today - 30
        group by v.path order by count(*) desc limit 10) x),
    'refs', (select coalesce(json_agg(x), '[]'::json) from (
        select v.ref, count(*) as views from public.site_visits v where v.day > v_today - 30 and v.ref <> ''
        group by v.ref order by count(*) desc limit 8) x),
    'members', json_build_object(
        'total', (select count(*) from public.shop_customers),
        'today', (select count(*) from public.shop_customers c where (c.created_at at time zone 'Asia/Seoul')::date = v_today),
        'week', (select count(*) from public.shop_customers c where (c.created_at at time zone 'Asia/Seoul')::date > v_today - 7))
  );
end $$;
revoke all on function public.admin_visit_stats(integer) from public, anon;
grant execute on function public.admin_visit_stats(integer) to authenticated;

-- ---------- 관리자 처리 기록 ----------
create table if not exists public.admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users(id) on delete set null,
  action text not null,                       -- delete_member
  target_label text not null default '',      -- 아이디
  reason text not null default '' check (char_length(reason) <= 300),
  created_at timestamptz not null default now()
);
alter table public.admin_actions enable row level security;
drop policy if exists "Admins read actions" on public.admin_actions;
create policy "Admins read actions" on public.admin_actions for select to authenticated using ((select public.is_app_admin()));
revoke all on public.admin_actions from anon, authenticated;
grant select on public.admin_actions to authenticated;

-- ---------- 가입자 ----------
create or replace function public.admin_members(p_query text default '')
returns table (user_id uuid, member_id text, email text, phone text, joined_at timestamptz, last_sign_in_at timestamptz,
               marketing boolean, orders integer, orders_amount integer, test_orders integer, open_orders integer, balance integer, is_admin boolean)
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
         exists (select 1 from public.app_admins a where a.user_id = c.id)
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

-- ---------- 강제 탈퇴 ----------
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
  insert into public.admin_actions (admin_id, action, target_label, reason) values ((select auth.uid()), 'delete_member', coalesce(v_name, ''), v_reason);
  delete from auth.users u where u.id = p_user;   -- 앱 · 웹 같은 계정 전체 (연결된 표는 함께 삭제되거나 연결만 끊김)
end $$;
revoke all on function public.admin_delete_member(uuid, text, text) from public, anon;
grant execute on function public.admin_delete_member(uuid, text, text) to authenticated;
