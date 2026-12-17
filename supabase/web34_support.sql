-- PLANT MATTER — web34: 1:1 문의 (사장님 지시 2026-12-10)
-- 하단 고객서비스 '1:1 문의하기' → /inquiry/ (assets/js/inquiry.js) · 받기 · 답변 메일은 Edge Function 'wholesale-inquiry' (kind=support · support_answer)
-- 관리자는 마이페이지 › 관리자 › 이용자 관리 › 1:1 문의 에서 보고 답변 (assets/js/admin-users.js)
-- ▸ 회원: 로그인한 채로 보내면 user_id 가 붙고, /inquiry/ 에서 내 문의와 답변을 봄 (본인 것만 — RLS)
-- ▸ 비회원: 이름 · 이메일로 받고 답변은 이메일로
-- ▸ 넣기는 Edge Function(서버 키)만 — 사이트에서 표에 바로 쓰지 못함 · 답변(고치기)은 관리자만
-- ▸ 보관: 접수일로부터 3년 (소비자의 불만 또는 분쟁처리에 관한 기록 · 전자상거래법) — 새 문의가 들어올 때 지난 것을 지움
-- 여러 번 실행해도 안전합니다.

create table if not exists public.support_inquiries (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  user_id     uuid references auth.users (id) on delete set null,
  member_id   text,                                    -- 보낼 때의 회원 아이디 (shop_customers.name) — 관리자 화면 표시용
  name        text not null check (char_length(name) between 1 and 40),
  email       text not null check (char_length(email) between 3 and 200),
  phone       text check (phone is null or phone ~ '^\d{9,11}$'),
  topic       text not null check (topic in ('order', 'shipping', 'return', 'product', 'member', 'etc')),
  order_id    text check (order_id is null or order_id ~ '^[A-Z0-9]{6,40}$'),
  title       text not null check (char_length(title) between 1 and 100),
  message     text not null check (char_length(message) between 1 and 3000),
  lang        text,
  consent_at  timestamptz,
  ip_hash     text,
  status      text not null default 'open' check (status in ('open', 'answered', 'closed')),
  answer      text check (answer is null or char_length(answer) <= 5000),
  answered_at timestamptz,
  answered_by uuid references auth.users (id) on delete set null,
  answer_mailed_at timestamptz,
  answer_mail_error text,
  emailed_at  timestamptz,
  email_error text
);
create index if not exists support_inquiries_user on public.support_inquiries (user_id, created_at desc);
create index if not exists support_inquiries_list on public.support_inquiries (status, created_at desc);
create index if not exists support_inquiries_ip on public.support_inquiries (ip_hash, created_at desc);

alter table public.support_inquiries enable row level security;
drop policy if exists support_inquiries_read on public.support_inquiries;
create policy support_inquiries_read on public.support_inquiries for select to authenticated
  using ((user_id is not null and user_id = auth.uid()) or public.is_app_admin());
drop policy if exists support_inquiries_admin_update on public.support_inquiries;
create policy support_inquiries_admin_update on public.support_inquiries for update to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
drop policy if exists support_inquiries_admin_delete on public.support_inquiries;
create policy support_inquiries_admin_delete on public.support_inquiries for delete to authenticated using (public.is_app_admin());
revoke all on public.support_inquiries from anon;
grant select, update, delete on public.support_inquiries to authenticated;
