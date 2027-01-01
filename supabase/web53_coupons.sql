-- PLANT MATTER — 쿠폰 (사장님 지시 2027-01-01 '쇼핑 정보에 쿠폰 탭을 만들자' · 마이페이지 시안 B 카드형 · 결제 화면 시안 B 카드형 · 관리자 시안 A 목록 먼저형)
-- 규칙: 회원만 · 한 주문에 한 장 · 적립금과 함께 쓸 수 있음 · 주문이 취소(결제 실패)되면 돌려줌(기한이 지났으면 다시 쓸 수 없음)
--       5만원 이상 무료 배송은 쿠폰 할인 전 상품 금액 기준 · 1% 적립은 쿠폰과 적립금을 뺀 상품 금액 기준
-- 표는 아무도 직접 읽고 쓰지 못함 → 아래 함수로만 (손님: my_coupons · coupon_register / 관리자: admin_coupon* / 결제 서버: shop_coupon_quote)
-- 만든 쿠폰의 내용(금액 · 기한 등)은 고치지 않음 → 중단하고 새로 만듦 (받아 둔 분의 조건이 바뀌지 않게)

create table if not exists public.shop_coupons (
  id          bigint generated always as identity primary key,
  name        text not null check (char_length(btrim(name)) between 1 and 40),   -- 손님에게 보이는 이름
  name_en     text check (name_en is null or char_length(name_en) <= 60),        -- 비우면 한국어 이름
  name_ja     text check (name_ja is null or char_length(name_ja) <= 60),
  kind        text not null check (kind in ('amount', 'percent', 'ship')),       -- 금액 · % · 무료 배송
  value       integer not null default 0,
  max_off     integer check (max_off is null or max_off between 1 and 10000000), -- % 쿠폰의 최대 할인 금액 (비우면 없음)
  min_order   integer not null default 0 check (min_order between 0 and 100000000),   -- 최소 주문 금액 (쓸 수 있는 상품의 금액 · 배송비 제외)
  target      text not null default 'all' check (target in ('all', 'plant', 'product')),   -- 모든 상품 · 식물 · 제품(PRODUCT · COLLAB)
  starts_on   date not null,
  ends_on     date,                                                              -- 이 날까지 (한국 시간 · 비우면 기한 없음)
  audience    text not null check (audience in ('code', 'all', 'pick')),         -- 코드 아는 분 · 모든 회원 · 고른 회원
  code        text,
  stopped_at  timestamptz,                                                       -- 관리자가 중단한 때
  created_at  timestamptz not null default now(),
  created_by  uuid references auth.users (id) on delete set null,
  constraint shop_coupons_value_chk check (
    (kind = 'amount' and value between 100 and 10000000) or (kind = 'percent' and value between 1 and 100) or (kind = 'ship' and value = 0)),
  constraint shop_coupons_max_chk check (max_off is null or kind = 'percent'),
  constraint shop_coupons_date_chk check (ends_on is null or ends_on >= starts_on),
  constraint shop_coupons_code_chk check ((audience = 'code') = (code is not null) and (code is null or code ~ '^[0-9A-Z가-힣]{4,20}$'))
);
create unique index if not exists shop_coupons_code_one on public.shop_coupons (code) where code is not null;

-- 회원이 가진 쿠폰 (모든 회원 쿠폰은 결제에 쓸 때 줄이 생김)
create table if not exists public.shop_coupon_members (
  coupon_id   bigint not null references public.shop_coupons (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  given_at    timestamptz not null default now(),
  used_at     timestamptz,
  order_id    text,
  primary key (coupon_id, user_id)
);
create index if not exists shop_coupon_members_user on public.shop_coupon_members (user_id);
create index if not exists shop_coupon_members_order on public.shop_coupon_members (order_id) where order_id is not null;

-- 틀린 코드를 넣은 기록 (마구 넣어 맞히는 것을 막음 · 하루 지나면 지움)
create table if not exists private.coupon_tries (
  user_id uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists coupon_tries_user on private.coupon_tries (user_id, at);

alter table public.shop_coupons enable row level security;
alter table public.shop_coupon_members enable row level security;
alter table private.coupon_tries enable row level security;
revoke all on public.shop_coupons, public.shop_coupon_members from anon, authenticated;
revoke all on private.coupon_tries from public, anon, authenticated;

-- 주문에 남기는 쿠폰 (amount = 상품 + 배송비 − 쿠폰 − 적립금)
alter table public.shop_orders
  add column if not exists coupon_id   bigint references public.shop_coupons (id) on delete set null,
  add column if not exists coupon_name text,
  add column if not exists coupon_kind text,
  add column if not exists coupon_off  integer not null default 0;
alter table public.shop_orders drop constraint if exists shop_orders_coupon_off_check;
alter table public.shop_orders add constraint shop_orders_coupon_off_check check (coupon_off >= 0);
alter table public.shop_orders drop constraint if exists shop_orders_amount_check;
alter table public.shop_orders add constraint shop_orders_amount_check check (amount > 0 or (amount = 0 and (points_used > 0 or coupon_off > 0)));

-- 오늘 (한국)
create or replace function private.kst_today() returns date
language sql stable set search_path to '' as $$ select (now() at time zone 'Asia/Seoul')::date $$;

-- 코드: 띄어쓰기 · 하이픈을 빼고 대문자로 (welcome · WEL-COME → WELCOME)
create or replace function private.coupon_code(p text) returns text
language sql immutable set search_path to '' as $$ select upper(regexp_replace(coalesce(p, ''), '[\s_-]+', '', 'g')) $$;

-- 할인 금액 — 0 이면 이 주문에는 쓸 수 없음 (최소 주문 금액이 안 됨 · 쓸 수 있는 상품이 없음 · 배송비가 없음) · coupons.js offOf 와 같게
create or replace function private.coupon_off(c public.shop_coupons, p_plant integer, p_product integer, p_shipping integer) returns integer
language plpgsql immutable set search_path to '' as $$
declare
  v_base bigint := case c.target when 'plant' then p_plant when 'product' then p_product else p_plant::bigint + p_product end;
begin
  if v_base <= 0 or v_base < c.min_order then return 0; end if;
  return case c.kind
    when 'amount' then least(c.value, v_base)
    when 'percent' then least(floor(v_base * c.value / 100.0), coalesce(c.max_off, v_base))
    else greatest(coalesce(p_shipping, 0), 0) end;
end $$;

-- 결제 서버가 주문을 만들 때: 이 회원이 지금 쓸 수 있는 쿠폰인지 + 할인 금액
create or replace function public.shop_coupon_quote(p_user uuid, p_coupon bigint, p_plant integer, p_product integer, p_shipping integer) returns json
language plpgsql stable security definer set search_path to '' as $$
declare
  c public.shop_coupons;
  m public.shop_coupon_members;
  v_off integer;
begin
  select * into c from public.shop_coupons where id = p_coupon;
  if not found or c.stopped_at is not null or c.starts_on > private.kst_today() or c.ends_on < private.kst_today() then
    return json_build_object('error', 'gone');
  end if;
  select * into m from public.shop_coupon_members where coupon_id = p_coupon and user_id = p_user;
  if (not found and c.audience <> 'all') or m.used_at is not null then
    return json_build_object('error', 'gone');
  end if;
  v_off := private.coupon_off(c, p_plant, p_product, p_shipping);
  if v_off <= 0 then return json_build_object('error', 'condition'); end if;
  return json_build_object('id', c.id, 'name', c.name, 'kind', c.kind, 'target', c.target, 'off', v_off);
end $$;
revoke all on function public.shop_coupon_quote(uuid, bigint, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.shop_coupon_quote(uuid, bigint, integer, integer, integer) to service_role;

-- 손님: 내 쿠폰 (지금 쓸 수 있는 것 + 지난 1년의 사용 · 기한 지남)
create or replace function public.my_coupons() returns json
language plpgsql stable security definer set search_path to '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_today date := private.kst_today();
  v_joined date;
  r json;
begin
  if v_uid is null then return '[]'::json; end if;
  select (coalesce(s.created_at, u.created_at) at time zone 'Asia/Seoul')::date into v_joined
    from auth.users u left join public.shop_customers s on s.id = u.id where u.id = v_uid;
  select coalesce(json_agg(json_build_object(
      'id', z.id, 'name', z.name, 'name_en', z.name_en, 'name_ja', z.name_ja, 'kind', z.kind, 'value', z.value, 'max_off', z.max_off,
      'min_order', z.min_order, 'target', z.target, 'ends_on', z.ends_on, 'state', z.state, 'used_at', z.used_at, 'order_id', z.order_id,
      'left', case when z.ends_on is not null then z.ends_on - v_today end)
    order by (z.state = 'ready') desc, case when z.state = 'ready' then z.ends_on end asc nulls last, coalesce(z.used_at, z.ends_on::timestamptz, z.stopped_at) desc nulls last, z.id desc), '[]'::json)
  into r
  from (
    select c.*, m.used_at, m.order_id,
      case when m.used_at is not null then 'used' when c.ends_on < v_today then 'expired' when c.stopped_at is not null then 'stopped' else 'ready' end as state
    from public.shop_coupons c
    left join public.shop_coupon_members m on m.coupon_id = c.id and m.user_id = v_uid
    where c.starts_on <= v_today
      and (m.user_id is not null or (c.audience = 'all' and (c.ends_on is null or c.ends_on >= v_joined) and (c.stopped_at is null or c.stopped_at::date >= v_joined)))
  ) z
  where z.state = 'ready' or coalesce(z.used_at, least(z.ends_on::timestamptz, z.stopped_at)) > now() - interval '1 year';
  return r;
end $$;
revoke all on function public.my_coupons() from public, anon;
grant execute on function public.my_coupons() to authenticated;

-- 손님: 쿠폰 코드 등록 — 틀린 코드는 한 시간에 10번까지
create or replace function public.coupon_register(p_code text) returns json
language plpgsql security definer set search_path to '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := private.coupon_code(p_code);
  c public.shop_coupons;
begin
  if v_uid is null then return json_build_object('error', 'login'); end if;
  perform pg_advisory_xact_lock(hashtext('coupon_register:' || v_uid::text));
  if (select count(*) from private.coupon_tries t where t.user_id = v_uid and t.at > now() - interval '1 hour') >= 10 then
    return json_build_object('error', 'rate');
  end if;
  select * into c from public.shop_coupons where code = v_code and audience = 'code';
  if not found then
    delete from private.coupon_tries t where t.at < now() - interval '1 day';
    insert into private.coupon_tries (user_id) values (v_uid);
    return json_build_object('error', 'code');
  end if;
  if exists (select 1 from public.shop_coupon_members m where m.coupon_id = c.id and m.user_id = v_uid) then
    return json_build_object('error', 'have');
  end if;
  if c.starts_on > private.kst_today() then return json_build_object('error', 'soon'); end if;
  if c.stopped_at is not null or c.ends_on < private.kst_today() then return json_build_object('error', 'ended'); end if;
  insert into public.shop_coupon_members (coupon_id, user_id) values (c.id, v_uid);
  return json_build_object('ok', true, 'id', c.id);
end $$;
revoke all on function public.coupon_register(text) from public, anon;
grant execute on function public.coupon_register(text) to authenticated;

-- 관리자: 목록
create or replace function public.admin_coupons() returns json
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_app_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return (select coalesce(json_agg(json_build_object(
      'id', c.id, 'name', c.name, 'kind', c.kind, 'value', c.value, 'max_off', c.max_off, 'min_order', c.min_order, 'target', c.target,
      'starts_on', c.starts_on, 'ends_on', c.ends_on, 'audience', c.audience, 'code', c.code, 'created_at', c.created_at,
      'given', (select count(*) from public.shop_coupon_members m where m.coupon_id = c.id),
      'used', (select count(*) from public.shop_coupon_members m where m.coupon_id = c.id and m.used_at is not null),
      'state', case when c.stopped_at is not null then 'stopped' when c.ends_on < private.kst_today() then 'ended' when c.starts_on > private.kst_today() then 'soon' else 'on' end)
    order by (c.stopped_at is null and (c.ends_on is null or c.ends_on >= private.kst_today())) desc, c.created_at desc), '[]'::json)
  from public.shop_coupons c);
end $$;

-- 관리자: 만들기 — p = { name, kind, value, max_off, min_order, target, starts_on, ends_on, audience, code, members[] }
create or replace function public.admin_coupon_create(p jsonb) returns bigint
language plpgsql security definer set search_path to '' as $$
declare
  v_id bigint;
  v_kind text := p ->> 'kind';
  v_aud text := p ->> 'audience';
  v_code text := nullif(private.coupon_code(p ->> 'code'), '');
  v_ends date := nullif(p ->> 'ends_on', '')::date;
  v_starts date := coalesce(nullif(p ->> 'starts_on', '')::date, private.kst_today());
  v_members uuid[];
begin
  if not public.is_app_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  if v_ends < private.kst_today() then raise exception 'coupon_past' using errcode = '22023'; end if;
  if v_aud = 'code' then
    if v_code is null or v_code !~ '^[0-9A-Z가-힣]{4,20}$' then raise exception 'coupon_code' using errcode = '22023'; end if;
    if exists (select 1 from public.shop_coupons c where c.code = v_code) then raise exception 'coupon_code_taken' using errcode = '23505'; end if;
  else
    v_code := null;
  end if;
  if v_aud = 'pick' then
    select array_agg(distinct s.id) into v_members from public.shop_customers s
      where s.id in (select x::uuid from jsonb_array_elements_text(coalesce(p -> 'members', '[]'::jsonb)) x);
    if v_members is null then raise exception 'coupon_members' using errcode = '22023'; end if;
  end if;
  insert into public.shop_coupons (name, kind, value, max_off, min_order, target, starts_on, ends_on, audience, code, created_by)
  values (btrim(p ->> 'name'), v_kind, case when v_kind = 'ship' then 0 else (p ->> 'value')::integer end,
    case when v_kind = 'percent' then nullif((p ->> 'max_off')::integer, 0) end, coalesce((p ->> 'min_order')::integer, 0),
    coalesce(p ->> 'target', 'all'), v_starts, v_ends, v_aud, v_code, (select auth.uid()))
  returning id into v_id;
  if v_aud = 'pick' then
    insert into public.shop_coupon_members (coupon_id, user_id) select v_id, x from unnest(v_members) x;
  end if;
  return v_id;
end $$;

-- 관리자: 중단 · 다시 시작
create or replace function public.admin_coupon_stop(p_id bigint, p_stop boolean) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_app_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  update public.shop_coupons set stopped_at = case when p_stop then now() end where id = p_id;
  if not found then raise exception 'coupon_missing' using errcode = 'P0002'; end if;
end $$;

-- 관리자: 삭제 — 아무도 쓰지 않은 쿠폰만 (잘못 만든 것을 지울 때 · 쓴 쿠폰은 중단으로)
create or replace function public.admin_coupon_delete(p_id bigint) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_app_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  perform 1 from public.shop_coupons where id = p_id for update;
  if not found then raise exception 'coupon_missing' using errcode = 'P0002'; end if;
  if exists (select 1 from public.shop_coupon_members m where m.coupon_id = p_id and m.used_at is not null)
     or exists (select 1 from public.shop_orders o where o.coupon_id = p_id and o.status not in ('pending', 'failed')) then
    raise exception 'coupon_used' using errcode = '22023';
  end if;
  delete from public.shop_coupons where id = p_id;
end $$;

revoke all on function public.admin_coupons(), public.admin_coupon_create(jsonb), public.admin_coupon_stop(bigint, boolean), public.admin_coupon_delete(bigint) from public, anon;
grant execute on function public.admin_coupons(), public.admin_coupon_create(jsonb), public.admin_coupon_stop(bigint, boolean), public.admin_coupon_delete(bigint) to authenticated;

-- 재고 · 쿠폰 · 적립금 잡기 (web30 에 쿠폰을 더함) — 테스트 주문은 확인만
create or replace function public.shop_order_reserve(p_id text) returns text
language plpgsql security definer set search_path to 'public' as $$
declare
  o public.shop_orders;
  it jsonb;
  q integer;
  p public.shop_products;
  v_bal integer;
  c public.shop_coupons;
  m public.shop_coupon_members;
begin
  select * into o from public.shop_orders where id = p_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.status <> 'pending' then return o.status; end if;
  for it in select * from jsonb_array_elements(o.items) loop
    q := (it ->> 'qty')::integer;
    select * into p from public.shop_products where id = it ->> 'id' for update;
    if not found or p.status <> 'available' or p.price is null or (p.stock is not null and p.stock < q)
       or (p.preorder_until is not null and p.preorder_until < (now() at time zone 'Asia/Seoul')::date) then
      raise exception 'soldout:%', it ->> 'id';
    end if;
    if not o.test and p.stock is not null then
      update public.shop_products set stock = stock - q, updated_at = now() where id = p.id;
    end if;
  end loop;
  -- 쿠폰 (web53): 중단 · 이미 씀 · 기한(주문한 날 기준 — 자정을 넘겨 결제를 마쳐도 됨)을 다시 확인하고 쓴 것으로
  if coalesce(o.coupon_off, 0) > 0 then
    if o.user_id is null then raise exception 'coupon_gone'; end if;
    select * into c from public.shop_coupons where id = o.coupon_id for share;
    if not found or c.stopped_at is not null or c.ends_on < (o.created_at at time zone 'Asia/Seoul')::date then raise exception 'coupon_gone'; end if;
    if c.audience = 'all' and not o.test then
      insert into public.shop_coupon_members (coupon_id, user_id) values (c.id, o.user_id) on conflict do nothing;
    end if;
    select * into m from public.shop_coupon_members where coupon_id = c.id and user_id = o.user_id for update;
    if (not found and c.audience <> 'all') or m.used_at is not null then raise exception 'coupon_gone'; end if;
    if not o.test then
      update public.shop_coupon_members set used_at = now(), order_id = o.id where coupon_id = c.id and user_id = o.user_id;
    end if;
  end if;
  if coalesce(o.points_used, 0) > 0 then
    if o.user_id is null then raise exception 'points_member'; end if;
    perform pg_advisory_xact_lock(hashtext('shop_points:' || o.user_id::text));   -- 관리자 조정(web27)과 같은 잠금
    select coalesce(sum(x.amount), 0) into v_bal from public.shop_points x where x.user_id = o.user_id;
    if v_bal < o.points_used then raise exception 'points_short'; end if;
    if not o.test then
      insert into public.shop_points (user_id, order_id, kind, amount, note)
      values (o.user_id, o.id, 'use', -o.points_used, '주문 결제에 사용');
    end if;
  end if;
  update public.shop_orders set status = 'reserved', updated_at = now() where id = p_id;
  return 'reserved';
end $$;

-- 되돌리기 (web30 에 쿠폰을 더함): 결제 실패 · 주문 취소 → 재고 · 적립금 · 쿠폰
create or replace function public.shop_order_release(p_id text, p_status text, p_reason text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare
  o public.shop_orders;
  it jsonb;
  v_used integer;
begin
  if p_status not in ('failed', 'canceled') then raise exception 'bad_status'; end if;
  select * into o from public.shop_orders where id = p_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.status in ('reserved', 'waiting', 'paid') and not o.test then
    for it in select * from jsonb_array_elements(o.items) loop
      update public.shop_products set stock = stock + (it ->> 'qty')::integer, updated_at = now()
        where id = it ->> 'id' and stock is not null;
    end loop;
  end if;
  if o.status in ('pending', 'reserved', 'waiting', 'paid') then
    update public.shop_orders set status = p_status, fail_reason = left(coalesce(p_reason, ''), 300), updated_at = now() where id = p_id;
    update public.shop_coupon_members set used_at = null, order_id = null where order_id = p_id;   -- 쿠폰 돌려줌 (기한이 지났으면 '기한 지남'으로 보임)
    if o.user_id is not null then
      select coalesce(sum(x.amount), 0) into v_used from public.shop_points x where x.order_id = p_id and x.kind in ('use', 'refund');
      if v_used < 0 then
        insert into public.shop_points (user_id, order_id, kind, amount, note)
        values (o.user_id, p_id, 'refund', -v_used, case when p_status = 'canceled' then '주문 취소로 반환' else '결제 실패로 반환' end);
      end if;
    end if;
  end if;
end $$;

-- 배송 완료 적립 (web30 에 쿠폰을 더함): (상품 금액 − 쿠폰 할인 − 적립금 사용) × 1% · 무료 배송 쿠폰은 상품 금액을 깎은 것이 아니라 빼지 않음
create or replace function public.shop_points_on_order() returns trigger
language plpgsql security definer set search_path to '' as $$
declare
  v_net integer;
  v_earn integer;
begin
  if new.user_id is null or coalesce(new.test, false) then
    return new;
  end if;
  select coalesce(sum(p.amount), 0) into v_net from public.shop_points p
    where p.order_id = new.id and p.kind in ('earn', 'revoke');
  if new.status = 'delivered' and old.status is distinct from 'delivered' and v_net = 0 then
    v_earn := floor(greatest(coalesce(new.subtotal, new.amount + coalesce(new.points_used, 0) - coalesce(new.shipping, 0), 0)
      - case when new.coupon_kind = 'ship' then 0 else coalesce(new.coupon_off, 0) end
      - coalesce(new.points_used, 0), 0) * public.shop_points_rate())::integer;
    if v_earn > 0 then
      insert into public.shop_points (user_id, order_id, kind, amount, note)
      values (new.user_id, new.id, 'earn', v_earn, '배송 완료 적립');
    end if;
  elsif old.status = 'delivered' and new.status is distinct from 'delivered' and v_net > 0 then
    insert into public.shop_points (user_id, order_id, kind, amount, note)
    values (new.user_id, new.id, 'revoke', -v_net, '배송 완료 취소로 회수');
  end if;
  return new;
end $$;
