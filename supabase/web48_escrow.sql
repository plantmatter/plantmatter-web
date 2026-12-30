-- web48: 에스크로 (구매안전서비스 · 사장님 지시 2026-12-31 '시안 B 체크형')
--   계좌이체 · 무통장입금(가상계좌) 주문에서 손님이 '에스크로로 결제하기'를 고르면 escrow = true
--   KG이니시스가 결제 금액을 맡아 두었다가 배송 등록 → 손님 구매 확정(또는 자동 확정) 뒤에 가게로 정산
--   escrow_info (jsonb)
--     dlv      : 이니시스에 배송 등록이 된 마지막 송장 { at, courier, no }
--     dlv_err  : 마지막 배송 등록 실패 { at, code, msg } (성공하면 null)
--     claim    : 손님이 구매 확정 창에서 고른 것 ('confirm' · 'deny') — 손님 브라우저를 거쳐 온 값이라 참고만 · claim_at
--     state    : 이니시스 상태 변경 통보(확정된 값) dlv · confirm · auto · forced · deny · dncf · cancel  · rank · state_at · deny_msg
--     log      : 통보 기록 [{ st, at }] (이니시스가 같은 통보를 여러 번 보낼 수 있어 같은 것은 한 번만 · 최근 30개)

alter table public.shop_orders
  add column if not exists escrow boolean not null default false,
  add column if not exists escrow_info jsonb;
comment on column public.shop_orders.escrow is '에스크로(구매안전서비스) 결제 — 계좌이체 · 가상계좌만';
comment on column public.shop_orders.escrow_info is '에스크로 배송 등록 · 구매 확정/거절 상태 (web48)';

-- 여러 곳(배송 등록 · 손님 화면 · 이니시스 통보)이 같은 때 고쳐도 서로 덮어쓰지 않게 한 문장으로 합침
--   p_patch : 그대로 합칠 값 · p_state : 이니시스 통보 상태 (p_rank 가 지금보다 낮으면 상태는 그대로 두고 기록만)
--   돌려주는 값: { added: 새 통보인지, info: 합친 결과 } · 에스크로 주문이 아니면 null
create or replace function public.shop_order_escrow_merge(
  p_id text, p_patch jsonb default '{}'::jsonb, p_state text default null, p_rank integer default 0, p_at text default null, p_msg text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v jsonb;
  v_log jsonb;
  v_one jsonb;
  v_added boolean := false;
begin
  select coalesce(escrow_info, '{}'::jsonb) into v from public.shop_orders where id = p_id and escrow for update;
  if not found then return null; end if;
  v := v || coalesce(p_patch, '{}'::jsonb);
  if p_state is not null then
    v_log := coalesce(v->'log', '[]'::jsonb);
    v_one := jsonb_build_object('st', left(p_state, 20), 'at', left(coalesce(p_at, ''), 20));
    if not v_log @> jsonb_build_array(v_one) then
      v_added := true;
      v_log := v_log || jsonb_build_array(v_one);
      if jsonb_array_length(v_log) > 30 then v_log := v_log - 0; end if;
      v := v || jsonb_build_object('log', v_log);
      if p_rank >= coalesce((v->>'rank')::integer, 0) then
        v := v || jsonb_build_object('state', left(p_state, 20), 'rank', p_rank, 'state_at', left(coalesce(p_at, ''), 20));
      end if;
      if p_msg is not null and p_msg <> '' then v := v || jsonb_build_object('deny_msg', left(p_msg, 300)); end if;
    end if;
  end if;
  update public.shop_orders set escrow_info = v, updated_at = now() where id = p_id;
  return jsonb_build_object('added', v_added, 'info', v);
end $$;
revoke all on function public.shop_order_escrow_merge(text, jsonb, text, integer, text, text) from public, anon, authenticated;
grant execute on function public.shop_order_escrow_merge(text, jsonb, text, integer, text, text) to service_role;

-- 확인: select id, status, method, escrow, escrow_info from public.shop_orders where escrow order by created_at desc limit 20;
