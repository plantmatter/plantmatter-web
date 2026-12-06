-- web20 · MATTER 행사: 참여 업체 · 스폰서 (2026-12)
-- 사이트 전용 옆 표 matter_event_extras 에 둡니다 (앱과 같이 쓰는 matter_events 는 그대로 · 앱 화면 영향 없음)
-- 값: [{ "name": "필인유어블랭크", "ig": "fillinyourblank" }, …] — 이름을 누르면 instagram.com/<ig> (assets/js/events.js)
-- 관리자 입력: 행사 편집의 '참여 업체' · '스폰서' 칸에 한 줄에 한 곳 '이름 @인스타그램아이디' (assets/js/admin.js)
-- 읽기 · 쓰기 권한은 web11 그대로 (누구나 읽기 · 관리자만 쓰기). 여러 번 실행해도 안전합니다.
alter table public.matter_event_extras add column if not exists vendors jsonb not null default '[]'::jsonb;
alter table public.matter_event_extras add column if not exists sponsors jsonb not null default '[]'::jsonb;
alter table public.matter_event_extras drop constraint if exists matter_event_extras_vendors_check;
alter table public.matter_event_extras add constraint matter_event_extras_vendors_check
  check (jsonb_typeof(vendors) = 'array' and jsonb_array_length(vendors) <= 80 and length(vendors::text) <= 12000);
alter table public.matter_event_extras drop constraint if exists matter_event_extras_sponsors_check;
alter table public.matter_event_extras add constraint matter_event_extras_sponsors_check
  check (jsonb_typeof(sponsors) = 'array' and jsonb_array_length(sponsors) <= 40 and length(sponsors::text) <= 6000);

-- 확인: select e.title, x.map_url, x.vendors, x.sponsors from public.matter_events e left join public.matter_event_extras x on x.event_id = e.id order by e.starts_on desc;
