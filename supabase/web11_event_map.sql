-- PLANT MATTER — web11: MATTER 행사 지도 링크
-- 행사 상세의 [지도] 버튼이 열 주소 (예: 네이버 지도 장소 https://map.naver.com/p/entry/place/1564017134)
-- ▸ 앱과 같이 쓰는 표(public.matter_events)는 건드리지 않고, 사이트 전용 옆 표에 둡니다 (앱 화면에는 영향 없음)
-- ▸ 행사가 지워지면(사이트 · 앱 어디서든) 지도 링크도 같이 지워집니다
-- ▸ 누구나 읽기, 관리자(is_app_admin)만 쓰기. 링크가 없으면 사이트가 장소 글자로 네이버 지도 검색
-- 여러 번 실행해도 안전합니다.

create table if not exists public.matter_event_extras (
  event_id   uuid primary key references public.matter_events (id) on delete cascade,
  map_url    text check (map_url is null or (map_url ~ '^https://\S+$' and length(map_url) <= 500)),
  updated_at timestamptz not null default now()
);

alter table public.matter_event_extras enable row level security;
drop policy if exists matter_event_extras_read on public.matter_event_extras;
create policy matter_event_extras_read on public.matter_event_extras for select to anon, authenticated using (true);
drop policy if exists matter_event_extras_admin_insert on public.matter_event_extras;
create policy matter_event_extras_admin_insert on public.matter_event_extras for insert to authenticated with check (public.is_app_admin());
drop policy if exists matter_event_extras_admin_update on public.matter_event_extras;
create policy matter_event_extras_admin_update on public.matter_event_extras for update to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());
drop policy if exists matter_event_extras_admin_delete on public.matter_event_extras;
create policy matter_event_extras_admin_delete on public.matter_event_extras for delete to authenticated using (public.is_app_admin());
grant select on public.matter_event_extras to anon, authenticated;
grant insert, update, delete on public.matter_event_extras to authenticated;

-- THE BOTANICAL VOL.02 → 필인유어블랭크 (네이버 지도)
insert into public.matter_event_extras (event_id, map_url)
select id, 'https://map.naver.com/p/entry/place/1564017134' from public.matter_events where id = '949c4b2a-18cd-4f7d-b8e2-dc8cb48ca8a4'
on conflict (event_id) do update set map_url = excluded.map_url, updated_at = now();

-- 확인: select e.title, x.map_url from public.matter_events e left join public.matter_event_extras x on x.event_id = e.id order by e.starts_on desc;
