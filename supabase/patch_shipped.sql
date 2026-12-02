-- حالة جديدة «تم الشحن» بعد «تم الشراء». آمن لإعادة التشغيل.

do $$
declare c text;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.orders'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%in_transit%' loop
    execute format('alter table public.orders drop constraint %I', c);
  end loop;
end $$;
alter table public.orders add constraint orders_status_check check (status in
  ('new','reviewing','awaiting_approval','confirmed','purchased','shipped','in_transit','arrived','delivered','cancelled'));

create or replace function public.admin_set_status(p_id uuid, p_status text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.orders; v_old text;
begin
  perform public.admin_require();
  if p_status not in ('new','reviewing','awaiting_approval','confirmed','purchased','shipped','in_transit','arrived','delivered','cancelled') then
    raise exception 'BAD_STATUS';
  end if;
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if o.status = p_status then return to_jsonb(o); end if;
  v_old := o.status;
  update public.orders set status = p_status where id = p_id returning * into o;
  insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
  values (p_id, v_old, p_status,
          nullif(btrim(coalesce(p_note,'')),''), auth.uid());
  return to_jsonb(o);
end $$;

create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r jsonb; v_rate numeric; v_at timestamptz;
begin
  perform public.admin_require();
  select (value #>> '{}')::numeric, updated_at into v_rate, v_at from public.settings where key='exchange_rate';
  select jsonb_build_object(
    'total',          count(*),
    'new',            count(*) filter (where status='new'),
    'reviewing',      count(*) filter (where status='reviewing'),
    'awaiting',       count(*) filter (where status='awaiting_approval'),
    'confirmed',      count(*) filter (where status='confirmed'),
    'purchased',      count(*) filter (where status='purchased'),
    'shipped',        count(*) filter (where status='shipped'),
    'in_transit',     count(*) filter (where status='in_transit'),
    'arrived',        count(*) filter (where status='arrived'),
    'delivered',      count(*) filter (where status='delivered'),
    'cancelled',      count(*) filter (where status='cancelled'),
    'total_value_lyd', coalesce(sum(final_total_lyd) filter (where status <> 'cancelled'), 0),
    'remaining_lyd',   coalesce(sum(remaining_lyd) filter (where status <> 'cancelled'), 0),
    'rate', v_rate, 'rate_updated_at', v_at,
    'failed_notifications', (select count(*) from public.notifications where status='failed' and attempts >= 5)
  ) into r from public.orders;
  return r;
end $$;

