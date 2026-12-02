-- صورة السلة (سكرين شوت) إلزامية مع كل طلب.
-- آمن لإعادة التشغيل. شغّله في SQL Editor.

alter table public.orders add column if not exists screenshot_path text;

-- مخزن خاص: الزبون يرفع فقط (بدون قراءة)، والمدير وحده يقرأ.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cart-shots', 'cart-shots', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists cart_shots_upload on storage.objects;
create policy cart_shots_upload on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'cart-shots'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$');

drop policy if exists cart_shots_admin_read on storage.objects;
create policy cart_shots_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'cart-shots' and public.is_admin());

create or replace function public.place_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_key   text := btrim(coalesce(p->>'key',''));
  v_name  text := btrim(coalesce(p->>'name',''));
  v_phone text := regexp_replace(coalesce(p->>'phone',''), '[\s\-()]', '', 'g');
  v_city  text := btrim(coalesce(p->>'city',''));
  v_area  text := btrim(coalesce(p->>'area',''));
  v_addr  text := btrim(coalesce(p->>'address',''));
  v_url   text := btrim(coalesce(p->>'shein_url',''));
  v_method text := coalesce(p->>'delivery_method','');
  v_notes text := nullif(btrim(coalesce(p->>'notes','')),'');
  v_shot  text := btrim(coalesce(p->>'screenshot',''));
  v_usd   numeric;
  v_host  text;
  v_rate  numeric; v_rate_at timestamptz;
  v_pct   numeric; v_fixed numeric;
  v_fees  jsonb;  v_fee numeric;
  v_prod  numeric; v_comm numeric; v_total numeric;
  o public.orders;
begin
  if coalesce((select (value #>> '{}')::boolean from public.settings where key='orders_enabled'), true) is not true then
    raise exception 'ORDERS_CLOSED';
  end if;
  if char_length(v_key) not between 8 and 64 then raise exception 'BAD_KEY'; end if;
  if char_length(v_name) not between 2 and 80 then raise exception 'BAD_NAME'; end if;
  if v_phone !~ '^\+?[0-9]{8,15}$' then raise exception 'BAD_PHONE'; end if;
  if v_method not in ('delivery','pickup') then raise exception 'BAD_METHOD'; end if;
  if char_length(v_city) > 60 or char_length(v_area) > 80 or char_length(v_addr) > 300 then raise exception 'BAD_ADDRESS'; end if;
  if v_method = 'delivery' and (char_length(v_city) < 2 or char_length(v_area) < 2 or char_length(v_addr) < 3) then
    raise exception 'BAD_ADDRESS';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then raise exception 'BAD_NOTES'; end if;

  if char_length(v_url) > 1000 or v_url ~ '\s' or v_url !~* '^https://' then raise exception 'BAD_URL'; end if;
  v_host := lower(substring(v_url from '^https://([^/?#:@]+)'));
  if v_host is null or v_host !~ '(^|\.)(shein\.com|shein\.top|shein\.page\.link|shein\.co\.[a-z]{2}|shein\.com\.[a-z]{2}|shein\.[a-z]{2,3})$' then
    raise exception 'BAD_URL';
  end if;

  begin v_usd := (p->>'cart_usd')::numeric; exception when others then raise exception 'BAD_AMOUNT'; end;
  if v_usd is null or v_usd <= 0 or v_usd > 5000 then raise exception 'BAD_AMOUNT'; end if;
  v_usd := round(v_usd, 2);

  if v_shot !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$'
     or not exists (select 1 from storage.objects where bucket_id = 'cart-shots' and name = v_shot) then
    raise exception 'NO_SCREENSHOT';
  end if;

  -- نفس الطلب أُرسل مرتين (نفس المفتاح)
  select * into o from public.orders where idem_key = v_key;
  if found then
    return public.order_receipt(o, true);
  end if;
  -- حد الإغراق
  if (select count(*) from public.orders where phone = v_phone and created_at > now() - interval '1 hour') >= 50 then
    raise exception 'RATE_LIMIT';
  end if;

  select (value #>> '{}')::numeric, updated_at into v_rate, v_rate_at from public.settings where key = 'exchange_rate';
  if v_rate is null or v_rate <= 0 then raise exception 'NO_RATE'; end if;
  v_pct   := coalesce((select (value #>> '{}')::numeric from public.settings where key='commission_pct'), 0);
  v_fixed := coalesce((select (value #>> '{}')::numeric from public.settings where key='commission_fixed_lyd'), 0);
  v_fees  := coalesce((select value from public.settings where key='delivery_fees'), '{}'::jsonb);

  if v_method = 'pickup' then
    v_fee := 0;
  elsif jsonb_typeof(v_fees -> v_city) = 'number' then
    v_fee := (v_fees ->> v_city)::numeric;
  else
    v_fee := null;
  end if;

  v_prod  := round(v_usd * v_rate, 2);
  v_comm  := round(v_prod * v_pct / 100 + v_fixed, 2);
  v_total := v_prod + v_comm + coalesce(v_fee, 0);

  insert into public.orders (idem_key, customer_name, phone, city, area, address, shein_url, delivery_method, notes, screenshot_path,
      cart_usd, rate_used, rate_set_at, commission_pct, commission_fixed,
      products_usd, commission_lyd, delivery_fee_lyd, est_total_lyd, final_total_lyd)
  values (v_key, v_name, v_phone, nullif(v_city,''), nullif(v_area,''), nullif(v_addr,''), v_url, v_method, v_notes, v_shot,
      v_usd, v_rate, v_rate_at, v_pct, v_fixed,
      v_usd, v_comm, v_fee, v_total, v_total)
  returning * into o;

  insert into public.order_status_history (order_id, from_status, to_status, note) values (o.id, null, 'new', 'تم إنشاء الطلب');
  return public.order_receipt(o, false);
end $$;

revoke all on function public.place_order(jsonb) from public;
grant execute on function public.place_order(jsonb) to anon, authenticated;
