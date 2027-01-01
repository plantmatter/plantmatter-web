-- PLANT MATTER — 쇼핑몰 회원가입 열기 (사장님 지시 2027-01-02 '아니 지금부터 우선은 다 열어두자')
-- 이메일 가입(web49 · web50)과 간편 가입(web55)이 모두 이 값을 봄 · 다시 막으려면 select false 로 바꿔 실행 + 두 저장소 shop.js joinOpen: false
create or replace function private.shop_signup_open() returns boolean
language sql stable set search_path = ''
as $$ select true $$;
revoke all on function private.shop_signup_open() from public, anon, authenticated;
