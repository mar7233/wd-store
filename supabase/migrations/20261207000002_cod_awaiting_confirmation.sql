-- Cash-on-delivery orders start as 'awaiting_confirmation' (value added in the previous migration).
-- Cash-on-delivery orders now wait for the store to confirm them (usually by a phone call) before they count
-- as confirmed. Card orders are unchanged: pending_payment -> confirmed when Paymob reports the payment.
-- The customer (or the WD assistant, after her approval) can still cancel until preparation starts.


-- place_order still inserts COD orders as 'confirmed'; this trigger turns them into 'awaiting_confirmation'
-- before the row is written, so the first order event and every notification use the new status.
create or replace function trg_cod_awaiting_confirmation() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.payment_method = 'cod' and new.status::text = 'confirmed' then
    new.status := 'awaiting_confirmation';
  end if;
  return new;
end $$;
revoke execute on function trg_cod_awaiting_confirmation() from public, anon, authenticated;

drop trigger if exists orders_cod_awaiting_confirmation on orders;
create trigger orders_cod_awaiting_confirmation before insert on orders
  for each row execute function trg_cod_awaiting_confirmation();

-- The customer can cancel through the assistant while the order is awaiting payment, awaiting confirmation or confirmed.
create or replace function approve_agent_action(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a agent_actions; o orders; v_delivered timestamptz; v_req uuid; v_res jsonb;
begin
  select * into a from agent_actions where id = p_id for update;
  if not found or a.user_id is distinct from auth.uid() then raise exception 'NOT_FOUND'; end if;
  if a.status <> 'pending' then raise exception 'ACTION_CLOSED'; end if;
  if a.expires_at < now() then
    update agent_actions set status = 'expired', decided_at = now() where id = p_id;
    raise exception 'ACTION_EXPIRED';
  end if;

  select * into o from orders where id = (a.params ->> 'order_id')::uuid and user_id = auth.uid() for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if a.kind = 'cancel_order' then
    if o.status::text not in ('pending_payment', 'awaiting_confirmation', 'confirmed') then
      update agent_actions set status = 'failed', decided_at = now(), result = jsonb_build_object('error', 'TOO_LATE') where id = p_id;
      return jsonb_build_object('ok', false, 'error', 'TOO_LATE', 'number', o.number);
    end if;
    update orders set status = 'cancelled' where id = o.id;
    perform restock_order(o.id);
    insert into order_events (order_id, status, note, created_by)
      values (o.id, 'cancelled', 'Cancelled by the customer through the WD assistant', auth.uid());
    v_res := jsonb_build_object('ok', true, 'number', o.number, 'status', 'cancelled');

  elsif a.kind = 'request_return' then
    if o.status <> 'delivered' then
      update agent_actions set status = 'failed', decided_at = now(), result = jsonb_build_object('error', 'NOT_DELIVERED') where id = p_id;
      return jsonb_build_object('ok', false, 'error', 'NOT_DELIVERED', 'number', o.number);
    end if;
    select max(created_at) into v_delivered from order_events where order_id = o.id and status = 'delivered';
    if v_delivered is null or v_delivered < now() - interval '14 days' then
      update agent_actions set status = 'failed', decided_at = now(), result = jsonb_build_object('error', 'WINDOW_PASSED') where id = p_id;
      return jsonb_build_object('ok', false, 'error', 'WINDOW_PASSED', 'number', o.number);
    end if;
    insert into return_requests (order_id, user_id, kind, reason, items)
    values (o.id, auth.uid(), coalesce(a.params ->> 'kind', 'return'), coalesce(a.params ->> 'reason', 'Not specified'),
            coalesce(a.params -> 'items', '[]'::jsonb))
    returning id into v_req;
    v_res := jsonb_build_object('ok', true, 'number', o.number, 'request_id', v_req, 'status', 'pending_review');
  else
    raise exception 'UNKNOWN_ACTION';
  end if;

  update agent_actions set status = 'executed', decided_at = now(), result = v_res where id = p_id;
  return v_res;
exception when unique_violation then
  update agent_actions set status = 'failed', decided_at = now(), result = jsonb_build_object('error', 'ALREADY_REQUESTED') where id = p_id;
  return jsonb_build_object('ok', false, 'error', 'ALREADY_REQUESTED');
end $$;

-- Knowledge base: the cancellation and payment policies mention the new step.
update kb_docs set
  body_ar = replace(body_ar, 'أي وحالته «بانتظار الدفع» أو «مؤكَّد».', 'أي وحالته «بانتظار الدفع» أو «بانتظار التأكيد» أو «مؤكَّد».'),
  body_en = replace(body_en, 'meaning its status is "pending payment" or "confirmed".', 'meaning its status is "pending payment", "awaiting confirmation" or "confirmed".'),
  updated_at = now()
where id = 'cancellation';

update kb_docs set
  body_ar = replace(body_ar, 'الدفع نقدًا عند الاستلام متاح في جميع المناطق.', 'الدفع نقدًا عند الاستلام متاح في جميع المناطق. بعد إرسال الطلب يكون «بانتظار التأكيد»، ويتواصل معكِ فريق ود لتأكيده ثم يبدأ تجهيزه.'),
  body_en = replace(body_en, 'Cash on delivery is available in every zone.', 'Cash on delivery is available in every zone. After you place it, the order is "awaiting confirmation" until the WD team contacts you to confirm it; then preparation starts.'),
  updated_at = now()
where id = 'payment';

-- Re-embed the changed policy chunks (the agent's /reindex accepts the internal token).
do $do$ begin
  if exists (select 1 from pg_namespace where nspname = 'net') then
    execute $q$
      select net.http_post(
        url := (select value #>> '{}' from settings where key = 'functions_url') || '/assistant/reindex',
        body := jsonb_build_object('token', (select value #>> '{}' from settings where key = 'eval_token')),
        headers := '{"Content-Type":"application/json"}'::jsonb,
        timeout_milliseconds := 120000)
    $q$;
  end if;
end $do$;
