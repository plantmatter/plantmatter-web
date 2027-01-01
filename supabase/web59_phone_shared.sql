-- web59 · 휴대폰 번호 하나 = 계정 하나 규칙의 예외 번호 (사장님 지시 2027-01-02 '이 번호만 유일하게 중복 가능하게')
--   ▸ private.phone_shared 에 적힌 번호만 여러 계정에 쓸 수 있음 · 다른 번호는 지금처럼 번호 하나에 계정 하나
--   ▸ 번호는 여기(공개 저장소)에 적지 않음 — DB 표에만 넣음: insert into private.phone_shared (phone, note) values ('010…', '…');
--     표에 넣거나 뺀 뒤에는 그 번호를 쓰는 줄을 다시 맞출 것: update public.shop_customers set phone = phone where phone = '010…';
--     (뺄 때 그 번호를 쓰는 계정이 둘 이상이면 고유 색인이 막음 → 먼저 번호를 바꿀 것)
--   ▸ 가입 축하 적립금은 예외 번호도 번호 하나에 한 번 그대로 (grant_signup_bonus 는 손대지 않음)
--   ▸ 여러 번 실행해도 됨 · web45 · web49 · web50 · web55 를 다시 실행하면 이 파일도 다시 (두 함수를 다시 만들기 때문)

create table if not exists private.phone_shared (
  phone text primary key check (private.is_mobile(phone)),
  note text not null default '',
  created_at timestamptz not null default now()
);
revoke all on table private.phone_shared from public, anon, authenticated, service_role;

create or replace function private.phone_is_shared(p text)
returns boolean language sql stable security definer set search_path to ''
as $$ select exists (select 1 from private.phone_shared s where s.phone = p) $$;
revoke all on function private.phone_is_shared(text) from public, anon, authenticated, service_role;

-- 계정 줄마다 예외 번호인지 (늘 트리거가 정함 · 화면에서 바꿀 수 없음) → 고유 색인에서 그 줄만 빠짐
alter table public.shop_customers add column if not exists phone_shared boolean not null default false;

create or replace function private.on_customer_phone_shared()
returns trigger language plpgsql security definer set search_path to ''
as $$ begin new.phone_shared := private.phone_is_shared(new.phone); return new; end $$;
revoke all on function private.on_customer_phone_shared() from public, anon, authenticated, service_role;
drop trigger if exists shop_customers_phone_shared on public.shop_customers;
create trigger shop_customers_phone_shared before insert or update on public.shop_customers
  for each row execute function private.on_customer_phone_shared();

drop index if exists public.shop_customers_phone_one;
create unique index shop_customers_phone_one on public.shop_customers (phone) where phone <> '' and not phone_shared;

-- 가입(create_shop_customer) · 회원 정보 저장(save_shop_customer): '이미 쓰는 번호' 확인을 예외 번호만 건너뜀 — 지금 DB 의 함수에서 그 조건 한 줄만 바꿈
do $do$
declare
  f regprocedure;
  d text;
  a constant text := 'if v_phone <> '''' then';
begin
  foreach f in array array[
    'public.create_shop_customer()'::regprocedure,
    'public.save_shop_customer(text,text,text,text,text,boolean,boolean,boolean,boolean)'::regprocedure
  ] loop
    d := pg_get_functiondef(f);
    continue when position('private.phone_is_shared(v_phone)' in d) > 0;
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then
      raise exception 'web59: % 에서 바꿀 줄을 찾지 못함', f;
    end if;
    execute replace(d, a, 'if v_phone <> '''' and not private.phone_is_shared(v_phone) then   -- 예외 번호 (web59)' );
  end loop;
end $do$;
