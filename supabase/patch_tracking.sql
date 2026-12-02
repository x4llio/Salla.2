-- (الفشل يُرجَع كقيمة وليس كاستثناء حتى لا يُلغى تسجيل المحاولة الخاطئة)
-- تتبع الطلب للزبون: رقم الطلب + رقم الهاتف. آمن لإعادة التشغيل.

create table if not exists public.track_fails (
  id           bigint generated always as identity primary key,
  order_number bigint not null,
  created_at   timestamptz not null default now()
);
create index if not exists track_fails_idx on public.track_fails (order_number, created_at);
alter table public.track_fails enable row level security;

create or replace function public.track_order(p_number bigint, p_phone text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  v_digits text := regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g');
  v_hist jsonb;
begin
  if p_number is null or p_number < 1 or char_length(v_digits) < 8 then return jsonb_build_object('found', false); end if;

  delete from public.track_fails where created_at < now() - interval '1 day';
  if (select count(*) from public.track_fails where order_number = p_number and created_at > now() - interval '15 minutes') >= 8 then
    return jsonb_build_object('found', false, 'locked', true);
  end if;

  select * into o from public.orders
   where order_number = p_number
     and right(regexp_replace(phone, '[^0-9]', '', 'g'), 9) = right(v_digits, 9);
  if not found then
    insert into public.track_fails (order_number) values (p_number);
    return jsonb_build_object('found', false);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('status', to_status, 'at', created_at) order by created_at), '[]'::jsonb)
    into v_hist
    from (select distinct on (to_status) to_status, created_at
            from public.order_status_history where order_id = o.id order by to_status, created_at) h;

  return jsonb_build_object(
    'found', true, 'order_number', o.order_number, 'status', o.status, 'created_at', o.created_at,
    'delivery_method', o.delivery_method, 'city', o.city,
    'cart_usd', o.cart_usd,
    'est_total_lyd', o.est_total_lyd,
    'final_total_lyd', o.final_total_lyd,
    'delivery_fee_lyd', o.delivery_fee_lyd,
    'paid_lyd', o.paid_lyd, 'remaining_lyd', o.remaining_lyd,
    'history', v_hist);
end $$;
revoke all on function public.track_order(bigint, text) from public;
grant execute on function public.track_order(bigint, text) to anon, authenticated;
