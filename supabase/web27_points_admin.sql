-- PLANT MATTER WEB / 27 — 적립금 수동 조정 (관리자 페이지 › POINTS · 사장님 지시 2026-12)
-- web26 (적립금) 다음에 실행. 여러 번 실행해도 안전합니다.
-- ▸ 관리자(app_admins)만: 회원 찾기(아이디 · 이메일 · 휴대폰 번호) + 보유 적립금, 적립금 지급 · 차감 (사유 필수)
-- ▸ 조정 한 번 = shop_points 에 kind 'adjust' 한 줄 (누가 했는지 created_by) · 사유는 회원 마이페이지 내역에도 그대로 보임
-- ▸ 차감은 보유 적립금까지만 (0 미만이 되면 거절)

alter table public.shop_points add column if not exists created_by uuid references auth.users(id) on delete set null;

-- 회원 찾기: 빈칸이면 최근 가입 순 30명 · 아이디 / 이메일 일부 · 휴대폰 번호(숫자 4자리 이상) 일부
create or replace function public.admin_points_members(p_query text default '')
returns table (user_id uuid, member_id text, email text, phone text, balance integer, joined_at timestamptz)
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
  select c.id, c.name, u.email::text, c.phone,
         coalesce((select sum(p.amount) from public.shop_points p where p.user_id = c.id), 0)::integer,
         c.created_at
  from public.shop_customers c
  join auth.users u on u.id = c.id
  where v_q = ''
     or c.name ilike v_like
     or u.email ilike v_like
     or (char_length(v_digits) >= 4 and c.phone like '%' || v_digits || '%')
  order by c.created_at desc
  limit 30;
end $$;
revoke all on function public.admin_points_members(text) from public, anon;
grant execute on function public.admin_points_members(text) to authenticated;

-- 지급(+) · 차감(−): 돌려주는 값 = 조정 뒤 보유 적립금
create or replace function public.admin_adjust_points(p_user uuid, p_amount integer, p_note text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bal integer;
  v_note text := left(btrim(coalesce(p_note, '')), 200);
begin
  if not public.is_app_admin() then
    raise exception 'not admin' using errcode = '42501';
  end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 10000000 then
    raise exception 'amount_invalid' using errcode = '22023';
  end if;
  if v_note = '' then
    raise exception 'note_required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('shop_points:' || p_user::text));   -- 동시에 두 번 눌러도 잔액 확인이 겹치지 않게
  if not exists (select 1 from public.shop_customers c where c.id = p_user) then
    raise exception 'member_missing' using errcode = 'P0002';
  end if;
  select coalesce(sum(p.amount), 0)::integer into v_bal from public.shop_points p where p.user_id = p_user;
  if v_bal + p_amount < 0 then
    raise exception 'insufficient' using errcode = 'P0001';
  end if;
  insert into public.shop_points (user_id, kind, amount, note, created_by)
  values (p_user, 'adjust', p_amount, v_note, (select auth.uid()));
  return v_bal + p_amount;
end $$;
revoke all on function public.admin_adjust_points(uuid, integer, text) from public, anon;
grant execute on function public.admin_adjust_points(uuid, integer, text) to authenticated;
