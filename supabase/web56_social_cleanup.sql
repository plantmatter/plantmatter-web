-- PLANT MATTER — 간편 로그인만 하고 가입을 끝내지 않은 계정 정리 (개인정보처리방침 2027-01-15 '처음 로그인한 날부터 30일')
-- ▸ 대상: 네이버 · 카카오 · 구글로만 쓰는 계정(private.is_social_only · web55) 중 쇼핑몰 회원 정보(shop_customers)가 없고 만든 지 30일이 지난 것
-- ▸ 앱에서 쓰는 계정(프로필 · 식물 · 발견 기록)과 관리자는 지우지 않음
-- ▸ 그 계정으로 신청해 둔 재입고 알림은 지우지 않고 비회원 신청으로 남김 (따로 동의하고 신청한 것)
-- ▸ 여러 번 실행해도 됨
create or replace function private.cleanup_unfinished_social()
returns integer language plpgsql security definer set search_path to '' as $$
declare
  ids uuid[];
  n integer;
begin
  select coalesce(array_agg(u.id), '{}') into ids
    from auth.users u
   where u.created_at < now() - interval '30 days'
     and private.is_social_only(u.id)
     and not exists (select 1 from public.shop_customers c where c.id = u.id)
     and not exists (select 1 from public.profiles p where p.id = u.id)
     and not exists (select 1 from public.plants p where p.owner_id = u.id)
     and not exists (select 1 from public.finds f where f.owner_id = u.id)
     and not exists (select 1 from public.app_admins a where a.user_id = u.id);
  update public.restock_alerts r set user_id = null where r.user_id = any (ids);
  delete from auth.users u where u.id = any (ids);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.cleanup_unfinished_social() from public, anon, authenticated;

select cron.unschedule('social-unfinished-cleanup') where exists (select 1 from cron.job where jobname = 'social-unfinished-cleanup');
select cron.schedule('social-unfinished-cleanup', '20 17 * * *', 'select private.cleanup_unfinished_social()');
