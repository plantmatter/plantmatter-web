-- web57 · 회원가입 축하 적립금 5,000P → 1,000P (사장님 지시 2027-01-02 '가입시 적립금 1000으로 변경')
--   · 새로 가입하는 회원부터 · 이미 받은 회원(4명 · 5,000P)은 그대로 · 한 번만 · 휴대폰 번호 하나에 한 번 등 나머지 규칙은 web46 · web50 그대로
--   · 화면 글자도 같게: i18n ptsHowJoinAmt · account/index.html · help.js · 이용약관 제16조의2 ⑧ · 부칙 ⑤ · 공지
create or replace function public.signup_bonus_amount() returns integer language sql immutable set search_path = '' as $$ select 1000 $$;
