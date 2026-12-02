-- ============================================================
-- سلة: المخطط الكامل (جداول + RLS + دوال + إشعارات). آمن لإعادة التشغيل.
-- شغّله مرة واحدة في Supabase > SQL Editor.
-- ============================================================

create extension if not exists pg_net;

-- ---------- المديرون ----------
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid())
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

create or replace function public.admin_require() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
end $$;
revoke all on function public.admin_require() from public, anon, authenticated;

-- ---------- الإعدادات ----------
create table if not exists public.settings (
  key        text primary key,
  value      jsonb not null default 'null'::jsonb,
  is_public  boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

insert into public.settings (key, value, is_public) values
  ('project_name',         '"سلة"',   true),
  ('logo_url',             '"logo.jpg"', true),
  ('whatsapp',             '""',      true),
  ('exchange_rate',        'null',    true),
  ('commission_pct',       '0',       true),
  ('commission_fixed_lyd', '0',       true),
  ('orders_enabled',       'true',    true),
  ('delivery_fees', '{"طرابلس":null,"بنغازي":null,"مصراتة":null,"الزاوية":null,"زليتن":null,"الخمس":null,"صبراتة":null,"غريان":null,"ترهونة":null,"البيضاء":null,"أجدابيا":null,"سرت":null,"طبرق":null,"درنة":null,"سبها":null}', true),
  ('site_url',             '""',      false),
  ('telegram_chat_id',     '""',      false),
  ('notify_new',           'true',    false),
  ('notify_confirmed',     'false',   false),
  ('notify_cancelled',     'false',   false)
on conflict (key) do nothing;

-- ---------- سجل سعر الصرف ----------
create table if not exists public.exchange_rate_history (
  id          bigint generated always as identity primary key,
  old_rate    numeric(12,4),
  new_rate    numeric(12,4) not null,
  note        text,
  changed_by  uuid,
  created_at  timestamptz not null default now()
);

-- ---------- الطلبات ----------
create sequence if not exists public.order_number_seq start 1001;

create table if not exists public.orders (
  id              uuid primary key default gen_random_uuid(),
  order_number    int  not null unique default nextval('public.order_number_seq'),
  idem_key        text not null unique,
  customer_name   text not null,
  phone           text not null,
  city            text,
  area            text,
  address         text,
  shein_url       text not null,
  delivery_method text not null check (delivery_method in ('delivery','pickup')),
  notes           text,
  status          text not null default 'new' check (status in
                    ('new','reviewing','awaiting_approval','confirmed','purchased','in_transit','arrived','delivered','cancelled')),
  cart_usd        numeric(10,2) not null check (cart_usd > 0),
  -- لقطة وقت الإنشاء (لا تتغير بتحديث سعر الصرف اليومي)
  rate_used       numeric(12,4) not null check (rate_used > 0),
  rate_set_at     timestamptz,
  commission_pct  numeric(6,3)  not null default 0,
  commission_fixed numeric(10,2) not null default 0,
  -- قيم قابلة للتعديل من المدير
  products_usd    numeric(10,2) not null check (products_usd >= 0),
  commission_lyd  numeric(12,2) not null default 0 check (commission_lyd >= 0),
  delivery_fee_lyd numeric(12,2) check (delivery_fee_lyd is null or delivery_fee_lyd >= 0),
  est_total_lyd   numeric(12,2) not null,
  final_total_lyd numeric(12,2) not null,
  paid_lyd        numeric(12,2) not null default 0 check (paid_lyd >= 0),
  remaining_lyd   numeric(12,2) generated always as (final_total_lyd - paid_lyd) stored,
  admin_notes     text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_status_idx  on public.orders (status, created_at desc);
create index if not exists orders_phone_idx   on public.orders (phone, created_at desc);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists trg_orders_touch on public.orders;
create trigger trg_orders_touch before update on public.orders for each row execute function public.touch_updated_at();

create table if not exists public.order_status_history (
  id          bigint generated always as identity primary key,
  order_id    uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status   text not null,
  note        text,
  changed_by  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists osh_order_idx on public.order_status_history (order_id, created_at);

-- ---------- الإشعارات (صندوق صادر + منع التكرار + إعادة المحاولة) ----------
create table if not exists public.notifications (
  id          bigint generated always as identity primary key,
  order_id    uuid references public.orders(id) on delete cascade,
  event       text not null check (event in ('new','confirmed','cancelled','test')),
  dedupe_key  text not null unique,
  status      text not null default 'pending' check (status in ('pending','sent','failed')),
  attempts    int  not null default 0,
  last_error  text,
  next_try_at timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
create index if not exists notif_pending_idx on public.notifications (status, next_try_at);

-- أسرار داخلية لقاعدة البيانات فقط (رابط الدالة + مفتاح الربط)
create table if not exists public.private_config (
  key   text primary key,
  value text not null
);

-- ---------- RLS ----------
alter table public.admin_users            enable row level security;
alter table public.settings               enable row level security;
alter table public.exchange_rate_history  enable row level security;
alter table public.orders                 enable row level security;
alter table public.order_status_history   enable row level security;
alter table public.notifications          enable row level security;
alter table public.private_config         enable row level security;

revoke all on public.admin_users, public.settings, public.exchange_rate_history, public.orders,
  public.order_status_history, public.notifications, public.private_config from public, anon, authenticated;

grant select on public.settings to anon, authenticated;
grant select on public.exchange_rate_history, public.orders, public.order_status_history,
  public.notifications, public.admin_users to authenticated;

drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select
  using (is_public or public.is_admin());

drop policy if exists admin_read_rates on public.exchange_rate_history;
create policy admin_read_rates on public.exchange_rate_history for select using (public.is_admin());
drop policy if exists admin_read_orders on public.orders;
create policy admin_read_orders on public.orders for select using (public.is_admin());
drop policy if exists admin_read_hist on public.order_status_history;
create policy admin_read_hist on public.order_status_history for select using (public.is_admin());
drop policy if exists admin_read_notif on public.notifications;
create policy admin_read_notif on public.notifications for select using (public.is_admin());
drop policy if exists admin_read_admins on public.admin_users;
create policy admin_read_admins on public.admin_users for select using (public.is_admin());
-- لا توجد سياسات كتابة: كل التعديلات تتم عبر الدوال أدناه فقط.

-- ---------- إنشاء طلب (للزبائن) ----------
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

  -- نفس الطلب أُرسل مرتين (نفس المفتاح)
  select * into o from public.orders where idem_key = v_key;
  if found then
    return public.order_receipt(o, true);
  end if;
  -- نفس الهاتف والرابط خلال 10 دقائق
  select * into o from public.orders
   where phone = v_phone and shein_url = v_url and created_at > now() - interval '10 minutes'
   order by created_at desc limit 1;
  if found then
    return public.order_receipt(o, true);
  end if;
  -- حد الإغراق
  if (select count(*) from public.orders where phone = v_phone and created_at > now() - interval '1 hour') >= 5 then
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

  insert into public.orders (idem_key, customer_name, phone, city, area, address, shein_url, delivery_method, notes,
      cart_usd, rate_used, rate_set_at, commission_pct, commission_fixed,
      products_usd, commission_lyd, delivery_fee_lyd, est_total_lyd, final_total_lyd)
  values (v_key, v_name, v_phone, nullif(v_city,''), nullif(v_area,''), nullif(v_addr,''), v_url, v_method, v_notes,
      v_usd, v_rate, v_rate_at, v_pct, v_fixed,
      v_usd, v_comm, v_fee, v_total, v_total)
  returning * into o;

  insert into public.order_status_history (order_id, from_status, to_status, note) values (o.id, null, 'new', 'تم إنشاء الطلب');
  return public.order_receipt(o, false);
end $$;

create or replace function public.order_receipt(o public.orders, dup boolean)
returns jsonb language sql immutable set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'ok', true, 'duplicate', dup,
    'order_number', o.order_number,
    'cart_usd', o.cart_usd, 'rate', o.rate_used,
    'products_lyd', round(o.products_usd * o.rate_used, 2),
    'commission_lyd', o.commission_lyd,
    'delivery_fee_lyd', o.delivery_fee_lyd,
    'delivery_pending', (o.delivery_method = 'delivery' and o.delivery_fee_lyd is null),
    'est_total_lyd', o.est_total_lyd)
$$;
revoke all on function public.order_receipt(public.orders, boolean) from public, anon, authenticated;

revoke all on function public.place_order(jsonb) from public;
grant execute on function public.place_order(jsonb) to anon, authenticated;

-- ---------- دوال المدير ----------
create or replace function public.admin_set_exchange_rate(p_rate numeric, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_old numeric; r public.settings;
begin
  perform public.admin_require();
  if p_rate is null or p_rate <= 0 or p_rate > 1000 then raise exception 'BAD_RATE'; end if;
  select (value #>> '{}')::numeric into v_old from public.settings where key = 'exchange_rate' for update;
  update public.settings set value = to_jsonb(round(p_rate, 4)), updated_at = now(), updated_by = auth.uid()
   where key = 'exchange_rate' returning * into r;
  insert into public.exchange_rate_history (old_rate, new_rate, note, changed_by)
  values (v_old, round(p_rate, 4), nullif(btrim(coalesce(p_note,'')),''), auth.uid());
  return jsonb_build_object('rate', r.value, 'updated_at', r.updated_at, 'old_rate', v_old);
end $$;

create or replace function public.admin_set_status(p_id uuid, p_status text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare o public.orders; v_old text;
begin
  perform public.admin_require();
  if p_status not in ('new','reviewing','awaiting_approval','confirmed','purchased','in_transit','arrived','delivered','cancelled') then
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

create or replace function public.admin_update_order(p_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orders;
  v_usd numeric; v_rate numeric; v_comm numeric; v_fee numeric; v_paid numeric;
  v_prod_lyd numeric; v_total numeric;
begin
  perform public.admin_require();
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  begin
    v_usd  := case when p ? 'products_usd' then (p->>'products_usd')::numeric else o.products_usd end;
    v_rate := case when p ? 'rate_used'    then (p->>'rate_used')::numeric    else o.rate_used end;
    v_fee  := case when p ? 'delivery_fee_lyd' then nullif(btrim(coalesce(p->>'delivery_fee_lyd','')),'')::numeric else o.delivery_fee_lyd end;
    v_paid := case when p ? 'paid_lyd' then coalesce(nullif(btrim(coalesce(p->>'paid_lyd','')),'')::numeric, 0) else o.paid_lyd end;
    v_comm := case when p ? 'commission_lyd' then (p->>'commission_lyd')::numeric else null end;
  exception when others then raise exception 'BAD_AMOUNT'; end;

  if v_usd is null or v_usd < 0 or v_usd > 100000 then raise exception 'BAD_AMOUNT'; end if;
  if v_rate is null or v_rate <= 0 or v_rate > 1000 then raise exception 'BAD_RATE'; end if;
  if v_fee is not null and (v_fee < 0 or v_fee > 100000) then raise exception 'BAD_AMOUNT'; end if;
  if v_paid < 0 or v_paid > 10000000 then raise exception 'BAD_AMOUNT'; end if;
  if v_comm is not null and (v_comm < 0 or v_comm > 1000000) then raise exception 'BAD_AMOUNT'; end if;

  v_prod_lyd := round(v_usd * v_rate, 2);
  if v_comm is null then
    if (p ? 'products_usd') or (p ? 'rate_used') then
      v_comm := round(v_prod_lyd * o.commission_pct / 100 + o.commission_fixed, 2);
    else
      v_comm := o.commission_lyd;
    end if;
  end if;
  v_total := v_prod_lyd + v_comm + coalesce(v_fee, 0);

  update public.orders set
    customer_name = case when p ? 'customer_name' then btrim(p->>'customer_name') else customer_name end,
    phone         = case when p ? 'phone' then regexp_replace(p->>'phone','[\s\-()]','','g') else phone end,
    city          = case when p ? 'city' then nullif(btrim(p->>'city'),'') else city end,
    area          = case when p ? 'area' then nullif(btrim(p->>'area'),'') else area end,
    address       = case when p ? 'address' then nullif(btrim(p->>'address'),'') else address end,
    shein_url     = case when p ? 'shein_url' then btrim(p->>'shein_url') else shein_url end,
    notes         = case when p ? 'notes' then nullif(btrim(p->>'notes'),'') else notes end,
    admin_notes   = case when p ? 'admin_notes' then nullif(btrim(p->>'admin_notes'),'') else admin_notes end,
    products_usd = v_usd, rate_used = v_rate, commission_lyd = v_comm, delivery_fee_lyd = v_fee,
    paid_lyd = v_paid, final_total_lyd = v_total
  where id = p_id returning * into o;

  if char_length(o.customer_name) not between 2 and 80 or o.phone !~ '^\+?[0-9]{8,15}$' or o.shein_url !~* '^https://' then
    raise exception 'BAD_FIELD';
  end if;
  return to_jsonb(o);
end $$;

create or replace function public.admin_save_settings(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare k text; v jsonb; c text; n numeric; fee jsonb;
begin
  perform public.admin_require();
  if jsonb_typeof(p) <> 'object' then raise exception 'BAD_SETTINGS'; end if;
  for k, v in select * from jsonb_each(p) loop
    if k not in ('project_name','logo_url','whatsapp','commission_pct','commission_fixed_lyd','orders_enabled','delivery_fees',
                 'site_url','telegram_chat_id','notify_new','notify_confirmed','notify_cancelled') then
      raise exception 'BAD_SETTING_KEY: %', k;
    end if;
    if k in ('project_name','logo_url','whatsapp','site_url','telegram_chat_id') then
      if jsonb_typeof(v) <> 'string' then raise exception 'BAD_SETTING: %', k; end if;
      c := btrim(v #>> '{}');
      if k = 'project_name' and char_length(c) not between 1 and 60 then raise exception 'BAD_SETTING: %', k; end if;
      if k = 'logo_url' and c <> '' and c !~ '^(https://[^\s]+|[A-Za-z0-9_./-]+)$' then raise exception 'BAD_SETTING: %', k; end if;
      if k = 'whatsapp' and c <> '' and c !~ '^[0-9]{8,15}$' then raise exception 'BAD_SETTING: %', k; end if;
      if k = 'site_url' and c <> '' and c !~ '^https://[^\s]+$' then raise exception 'BAD_SETTING: %', k; end if;
      if k = 'telegram_chat_id' and c <> '' and c !~ '^-?[0-9]{5,20}$' then raise exception 'BAD_SETTING: %', k; end if;
      v := to_jsonb(c);
    elsif k in ('commission_pct','commission_fixed_lyd') then
      begin n := (v #>> '{}')::numeric; exception when others then raise exception 'BAD_SETTING: %', k; end;
      if n is null or n < 0 or (k = 'commission_pct' and n > 100) or n > 100000 then raise exception 'BAD_SETTING: %', k; end if;
      v := to_jsonb(n);
    elsif k in ('orders_enabled','notify_new','notify_confirmed','notify_cancelled') then
      if jsonb_typeof(v) <> 'boolean' then raise exception 'BAD_SETTING: %', k; end if;
    elsif k = 'delivery_fees' then
      if jsonb_typeof(v) <> 'object' then raise exception 'BAD_SETTING: %', k; end if;
      for c, fee in select * from jsonb_each(v) loop
        if char_length(btrim(c)) not between 2 and 60 then raise exception 'BAD_SETTING: delivery_fees'; end if;
        if jsonb_typeof(fee) not in ('number','null') or (jsonb_typeof(fee) = 'number' and ((fee #>> '{}')::numeric < 0 or (fee #>> '{}')::numeric > 100000)) then
          raise exception 'BAD_SETTING: delivery_fees';
        end if;
      end loop;
    end if;
    insert into public.settings (key, value, is_public, updated_by)
    values (k, v, k in ('project_name','logo_url','whatsapp','commission_pct','commission_fixed_lyd','orders_enabled','delivery_fees'), auth.uid())
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
  end loop;
  return jsonb_build_object('ok', true);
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

create or replace function public.admin_retry_notification(p_id bigint)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.admin_require();
  update public.notifications set status='pending', attempts=0, next_try_at=now(), last_error=null where id=p_id and status <> 'sent';
  perform public.kick_notifications();
end $$;

-- ---------- طابور الإشعارات ----------
create or replace function public.kick_notifications()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare u text; s text;
begin
  select value into u from public.private_config where key = 'function_url';
  select value into s from public.private_config where key = 'webhook_secret';
  if coalesce(u,'') = '' or coalesce(s,'') = '' then return; end if;
  begin
    perform net.http_post(url := u, body := '{"mode":"process"}'::jsonb,
      headers := jsonb_build_object('Content-Type','application/json','x-webhook-secret', s));
  exception when others then null;
  end;
end $$;
revoke all on function public.kick_notifications() from public, anon, authenticated;

create or replace function public.enqueue_order_notification()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare ev text; enabled boolean;
begin
  begin
    if tg_op = 'INSERT' then
      ev := 'new';
    elsif new.status is distinct from old.status and new.status in ('confirmed','cancelled') then
      ev := new.status;
    else
      return null;
    end if;
    select coalesce((value #>> '{}')::boolean, false) into enabled from public.settings where key = 'notify_' || ev;
    if coalesce(enabled, false) then
      insert into public.notifications (order_id, event, dedupe_key)
      values (new.id, ev, ev || ':' || new.id::text)
      on conflict (dedupe_key) do nothing;
      perform public.kick_notifications();
    end if;
  exception when others then
    null;
  end;
  return null;
end $$;
revoke all on function public.enqueue_order_notification() from public, anon, authenticated;

drop trigger if exists trg_orders_notify_ins on public.orders;
create trigger trg_orders_notify_ins after insert on public.orders for each row execute function public.enqueue_order_notification();
drop trigger if exists trg_orders_notify_upd on public.orders;
create trigger trg_orders_notify_upd after update of status on public.orders for each row execute function public.enqueue_order_notification();

-- ---------- صلاحيات الدوال ----------
do $$
declare f text;
begin
  foreach f in array array[
    'admin_set_exchange_rate(numeric,text)','admin_set_status(uuid,text,text)','admin_update_order(uuid,jsonb)',
    'admin_save_settings(jsonb)','admin_stats()','admin_retry_notification(bigint)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- Realtime (لتحديث اللوحة فورًا) ----------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.orders; exception when duplicate_object then null; end;
  end if;
end $$;

-- ---------- إعادة محاولة الإشعارات كل 5 دقائق (إن كان pg_cron مفعّلًا) ----------
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('salla-notifications-retry', '*/5 * * * *', 'select public.kick_notifications()');
exception when others then
  raise notice 'pg_cron غير مفعّل: فعّله من Database > Extensions لإعادة المحاولة التلقائية (%)', sqlerrm;
end $$;
