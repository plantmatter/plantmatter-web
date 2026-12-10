-- PLANT MATTER — web31: 공지사항 (사장님 지시 2026-12-10)
-- 사이트 /notice/ (목록 · ?id= 상세) · 하단 '법적 고지' 맨 위 '공지사항' · 관리자 페이지 › NOTICES 에서 쓰기 · 고치기 · 숨기기 · 삭제
-- ▸ 한국어 제목 · 본문은 꼭, 영어 · 일본어는 비워 두면 한국어로 보임
-- ▸ 누구나 '공개' 공지만 읽기 · 관리자(is_app_admin)는 숨긴 공지까지 읽고 쓰기
-- ▸ 목록 순서: 게시일(posted_on) 최근 순 → 같은 날이면 나중에 쓴 것 먼저
-- ▸ 약관 · 개인정보처리방침을 바꾸면 여기에 공지 (이용약관 제3조 ③: 적용일 7일 전부터, 이용자에게 불리하면 30일 전부터)
-- 여러 번 실행해도 안전합니다.

create table if not exists public.site_notices (
  id         uuid primary key default gen_random_uuid(),
  title      text not null check (char_length(btrim(title)) between 1 and 120),
  body       text not null default '' check (char_length(body) <= 10000),
  title_en   text not null default '' check (char_length(title_en) <= 160),
  body_en    text not null default '' check (char_length(body_en) <= 12000),
  title_ja   text not null default '' check (char_length(title_ja) <= 160),
  body_ja    text not null default '' check (char_length(body_ja) <= 12000),
  posted_on  date not null default ((now() at time zone 'Asia/Seoul')::date),
  visible    boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null default auth.uid()
);
create index if not exists site_notices_list on public.site_notices (posted_on desc, created_at desc);

alter table public.site_notices enable row level security;
drop policy if exists site_notices_read on public.site_notices;
create policy site_notices_read on public.site_notices for select to anon, authenticated using (visible or public.is_app_admin());
drop policy if exists site_notices_admin_insert on public.site_notices;
create policy site_notices_admin_insert on public.site_notices for insert to authenticated with check (public.is_app_admin());
drop policy if exists site_notices_admin_update on public.site_notices;
create policy site_notices_admin_update on public.site_notices for update to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
drop policy if exists site_notices_admin_delete on public.site_notices;
create policy site_notices_admin_delete on public.site_notices for delete to authenticated using (public.is_app_admin());
grant select on public.site_notices to anon, authenticated;
grant insert, update, delete on public.site_notices to authenticated;

-- 첫 공지 2개 (2026-12-10 · 약관 · 개인정보처리방침 개정 안내) — 관리자 페이지에서 고치거나 숨길 수 있음
insert into public.site_notices (id, posted_on, created_at, title, body, title_en, body_en, title_ja, body_ja) values
('6a1f3c2e-0b7d-4c1e-9a52-2d6f0c9e1a01', '2026-12-10', '2026-12-10 15:00:00+09',
'개인정보처리방침 개정 안내 (2026.12.09~)',
$ko$안녕하세요, PLANT MATTER입니다.
개인정보처리방침이 아래와 같이 개정되어 안내드립니다.

■ 개정 내용
1. 방문 통계 항목 추가
방문한 페이지 · 날짜 · 다른 사이트에서 왔을 때 그 사이트 주소 · PC/모바일 구분을 방문자 수 등 이용 통계에 사용합니다. 접속 IP는 저장하지 않으며, 1년이 지나면 자동으로 삭제합니다.

2. 부정 이용 처리 기록 보관 항목 추가
부정 이용으로 이용을 정지하거나 회원 자격을 상실시킨 기록(아이디 · 처리 내용 · 사유 · 정지 기간)을 부정 이용 재발 방지를 위해 처리일로부터 1년간 보관합니다.

■ 시행일
2026년 12월 9일

개정된 개인정보처리방침 전문은 개인정보처리방침 페이지(https://plantmatter.kr/privacy/)에서 확인하실 수 있습니다.
감사합니다.$ko$,
'Revised Privacy Policy (effective Dec 9, 2026)',
$en$Hello, this is PLANT MATTER.
We have revised our Privacy Policy as follows.

■ What's changing
1. Visit statistics added
We use the pages visited, the date, the address of the referring site (when you arrive from another site) and whether you are on PC or mobile to produce usage statistics such as visitor counts. We do not store IP addresses, and this data is deleted automatically after one year.

2. Retention of records of misuse handling added
Records of suspensions or terminations of membership due to misuse (user ID, action taken, reason and suspension period) are kept for one year from the date of handling to prevent repeat misuse.

■ Effective date
December 9, 2026

You can read the full revised Privacy Policy at https://plantmatter.kr/privacy/.
Thank you.$en$,
'個人情報処理方針改定のお知らせ（2026.12.09〜）',
$ja$こんにちは、PLANT MATTERです。
個人情報処理方針を以下のとおり改定いたしましたので、お知らせいたします。

■ 改定内容
1. 訪問統計の項目を追加
閲覧したページ・日付・他のサイトから訪れた場合はそのサイトのアドレス・PC／モバイルの区分を、訪問者数などの利用統計に使用します。接続IPアドレスは保存せず、1年を過ぎると自動的に削除します。

2. 不正利用の処理記録の保管項目を追加
不正利用により利用を停止した、または会員資格を喪失させた記録（ID・処理内容・事由・停止期間）を、不正利用の再発防止のため処理日から1年間保管します。

■ 施行日
2026年12月9日

改定後の個人情報処理方針の全文は、個人情報処理方針ページ（https://plantmatter.kr/privacy/）でご確認いただけます。
今後ともPLANT MATTERをよろしくお願いいたします。$ja$),
('6a1f3c2e-0b7d-4c1e-9a52-2d6f0c9e1a02', '2026-12-10', '2026-12-10 15:00:01+09',
'이용약관 개정 안내 (2026.12.16~)',
$ko$안녕하세요, PLANT MATTER입니다.
PLANT MATTER 이용약관 일부가 아래와 같이 개정되어 안내드립니다.

■ 개정 내용
1. 발송 기간 (제13조 ①) — 2026년 12월 10일 시행
결제(무통장입금은 입금 확인) 후 영업일 기준 1~3일 이내에 발송합니다. 살아 있는 식물은 주말 동안 택배 상자 안에 머물지 않도록 월요일부터 목요일까지만 발송하며, 금요일부터 일요일 사이에 결제된 식물은 다음 주 월요일부터 순서대로 발송합니다.

2. 적립금 사용 (제16조의2 ③ ~ ⑦) — 2026년 12월 9일 시행
보유 적립금을 주문 · 결제 화면에서 1원 단위로 바로 사용할 수 있습니다. 사용 한도는 결제할 금액(상품 금액과 배송비의 합계)까지이며, 적립금을 사용한 주문이 결제되지 않거나 취소되면 적립금은 즉시 반환됩니다.

3. 이용 정지 기간과 절차 (제7조 ③ ~ ⑤) — ③ · ④는 2026년 12월 16일 시행
회원자격을 정지하는 경우 정지 기간은 사유의 정도에 따라 3일 또는 7일로 하며, 그 사유와 기간을 회원에게 알립니다. 정지 기간에는 웹사이트와 앱에 로그인할 수 없으나 이미 접수된 주문은 그대로 처리하며, 기간이 끝나면 자동으로 해제됩니다. 회원자격을 상실시키는 경우에는 미리 알리고 소명할 기회를 드립니다.

■ 개정 사유
발송 일정 · 적립금 사용 · 이용 제한 기준을 더 구체적으로 안내하기 위함입니다.

개정된 이용약관 전문은 이용약관 페이지(https://plantmatter.kr/terms/)에서 확인하실 수 있습니다. 궁금하신 점은 plantmatter.biz@gmail.com 으로 문의해 주세요.
감사합니다.$ko$,
'Revised Terms of Use (effective Dec 16, 2026)',
$en$Hello, this is PLANT MATTER.
We have revised parts of the PLANT MATTER Terms of Use as follows.

■ What's changing
1. Shipping time (Article 13 ①) — effective December 10, 2026
Orders ship within 1–3 business days after payment is confirmed (for bank transfers, after the deposit is confirmed). So that live plants don't spend the weekend in a shipping box, we ship them only Monday through Thursday; plants paid for between Friday and Sunday ship in order from the following Monday.

2. Using points (Article 16-2 ③–⑦) — effective December 9, 2026
Members can use their points right away at checkout, in units of 1 won, up to the amount to be paid (products plus shipping). If an order using points is not paid or is canceled, the points are returned immediately.

3. Membership suspension period and procedure (Article 7 ③–⑤) — ③ and ④ effective December 16, 2026
If we suspend a membership, the suspension lasts 3 or 7 days depending on the severity, and we will notify the member of the reason and period. During a suspension you cannot log in to the website or app, but orders already placed are processed as usual, and the suspension lifts automatically when the period ends. Before terminating a membership, we will notify the member and give them an opportunity to respond.

■ Reason for the revision
To set out our shipping schedule, point usage and account restriction rules more specifically.

You can read the full revised Terms of Use at https://plantmatter.kr/terms/. If you have any questions, please contact us at plantmatter.biz@gmail.com.
Thank you.$en$,
'利用規約改定のお知らせ（2026.12.16〜）',
$ja$こんにちは、PLANT MATTERです。
PLANT MATTER利用規約の一部を以下のとおり改定いたしましたので、お知らせいたします。

■ 改定内容
1. 発送時期（第13条①）— 2026年12月10日施行
お支払い（銀行振込の場合はご入金）の確認後、営業日基準で1〜3日以内に発送いたします。生きた植物は週末に配送箱の中で過ごすことがないよう月曜日から木曜日のみ発送し、金曜日から日曜日にお支払いいただいた植物は翌週月曜日から順次発送いたします。

2. ポイントのご利用（第16条の2 ③〜⑦）— 2026年12月9日施行
保有ポイントはご注文・お支払い画面で1ウォン単位ですぐにご利用いただけます。ご利用上限はお支払い金額（商品金額と送料の合計）までで、ポイントを使ったご注文が決済されなかった場合やキャンセルされた場合、ポイントは直ちに返還されます。

3. 利用停止の期間と手続き（第7条③〜⑤）— ③・④は2026年12月16日施行
会員資格を停止する場合、停止期間は事由の程度に応じて3日または7日とし、その事由と期間を会員にお知らせします。停止期間中はウェブサイトとアプリにログインできませんが、すでに受け付けたご注文はそのまま処理し、期間が終わると自動的に解除されます。会員資格を喪失させる場合は、事前にお知らせし、弁明の機会を設けます。

■ 改定理由
発送スケジュール・ポイントのご利用・利用制限の基準をより具体的にご案内するためです。

改定後の利用規約の全文は、利用規約ページ（https://plantmatter.kr/terms/）でご確認いただけます。ご不明な点は plantmatter.biz@gmail.com までお問い合わせください。
今後ともPLANT MATTERをよろしくお願いいたします。$ja$)
on conflict (id) do nothing;
