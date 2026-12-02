-- إشعارات Telegram بالـ SQL فقط (بدون Edge Function ولا CLI). آمن لإعادة التشغيل.
-- التوكن يُخزَّن مشفّرًا في Supabase Vault (أو في private_config كبديل)، ولا يظهر في الواجهة.

alter table public.notifications add column if not exists request_id bigint;
alter table public.notifications add column if not exists request_at timestamptz;

create or replace function public.tg_token()
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare t text;
begin
  begin
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'telegram_bot_token' order by created_at desc limit 1$q$ into t;
  exception when others then t := null;
  end;
  if coalesce(t,'') = '' then
    select value into t from public.private_config where key = 'telegram_bot_token';
  end if;
  return nullif(btrim(coalesce(t,'')), '');
end $$;
revoke all on function public.tg_token() from public, anon, authenticated;

create or replace function public._tg_redact(t text, tok text default null)
returns text language sql immutable as $$
  select left(regexp_replace(
           case when coalesce(tok,'') <> '' then replace(coalesce(t,''), tok, '***') else coalesce(t,'') end,
           '[0-9]{6,}:[A-Za-z0-9_-]{10,}', '***', 'g'), 300)
$$;

create or replace function public._tg_money(n numeric)
returns text language sql immutable as $$ select to_char(coalesce(n,0), 'FM999,999,990.00') $$;

create or replace function public.send_telegram_pending()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r record; resp record; o public.orders;
  v_tok text := public.tg_token();
  v_chat text; v_site text; v_txt text; v_title text; v_id bigint; v_err text; v_nx int;
begin
  -- (أ) تسوية الطلبات المُرسَلة سابقًا: نجاح أو فشل
  for r in select * from public.notifications where status = 'pending' and request_id is not null loop
    select * into resp from net._http_response where id = r.request_id;
    if found then
      if resp.status_code = 200 then
        update public.notifications set status = 'sent', sent_at = now(), last_error = null, request_id = null where id = r.id;
      else
        v_err := public._tg_redact(coalesce(resp.error_msg, 'HTTP ' || coalesce(resp.status_code::text,'?') || ' ' || coalesce(resp.content,'')), v_tok);
        v_nx := r.attempts + 1;
        update public.notifications
           set attempts = v_nx, last_error = v_err, request_id = null, request_at = null,
               next_try_at = now() + (power(2, least(v_nx, 6)) * interval '1 minute'),
               status = case when v_nx >= 5 then 'failed' else 'pending' end
         where id = r.id;
      end if;
    elsif r.request_at < now() - interval '1 hour' then
      update public.notifications set request_id = null, request_at = null where id = r.id;
    end if;
  end loop;

  select value #>> '{}' into v_chat from public.settings where key = 'telegram_chat_id';
  if v_tok is null or coalesce(v_chat,'') = '' then
    update public.notifications set last_error = case when v_tok is null then 'لم يُضبط توكن البوت' else 'لم يُضبط Chat ID' end
     where status = 'pending' and request_id is null;
    return;
  end if;
  select value #>> '{}' into v_site from public.settings where key = 'site_url';
  v_site := regexp_replace(coalesce(v_site,''), '/+$', '');

  -- (ب) إرسال الجديد والمستحق إعادة محاولته
  for r in select * from public.notifications
            where status = 'pending' and request_id is null and attempts < 5 and next_try_at <= now()
            order by id limit 20 for update skip locked loop
    if r.event = 'test' then
      v_txt := '✅ رسالة اختبار من سلة. الإشعارات تعمل.';
    else
      select * into o from public.orders where id = r.order_id;
      if not found then
        update public.notifications set status = 'failed', last_error = 'الطلب غير موجود' where id = r.id;
        continue;
      end if;
      v_title := case r.event
        when 'confirmed' then '✅ تم تأكيد الطلب SL-' || o.order_number
        when 'cancelled' then '❌ تم إلغاء الطلب SL-' || o.order_number
        else '🛍 طلب جديد SL-' || o.order_number end;
      v_txt := v_title || E'\n' ||
        'الاسم: ' || o.customer_name || E'\n' ||
        'الهاتف: ' || o.phone || E'\n' ||
        'المدينة: ' || coalesce(o.city, '—') || E'\n' ||
        'قيمة السلة: $' || public._tg_money(o.cart_usd) || E'\n' ||
        case when r.event = 'new' then 'المجموع التقديري: ' || public._tg_money(o.est_total_lyd)
             else 'المجموع: ' || public._tg_money(o.final_total_lyd) end || ' د.ل';
      if o.delivery_method = 'delivery' and o.delivery_fee_lyd is null then
        v_txt := v_txt || E'\n(رسوم التوصيل تُحدَّد بعد المراجعة)';
      end if;
      if v_site <> '' then v_txt := v_txt || E'\n\nرابط الطلب: ' || v_site || '/#/admin/orders/' || o.id; end if;
    end if;
    begin
      v_id := net.http_post(
        url := 'https://api.telegram.org/bot' || v_tok || '/sendMessage',
        body := jsonb_build_object('chat_id', v_chat, 'text', v_txt, 'disable_web_page_preview', true),
        headers := '{"Content-Type":"application/json"}'::jsonb);
      update public.notifications set request_id = v_id, request_at = now() where id = r.id;
    exception when others then
      v_nx := r.attempts + 1;
      update public.notifications
         set attempts = v_nx, last_error = public._tg_redact(sqlerrm, v_tok),
             next_try_at = now() + (power(2, least(v_nx, 6)) * interval '1 minute'),
             status = case when v_nx >= 5 then 'failed' else 'pending' end
       where id = r.id;
    end;
  end loop;
end $$;
revoke all on function public.send_telegram_pending() from public, anon, authenticated;

-- إن لم تُضبط دالة Edge يُستخدم الإرسال المباشر بالـ SQL
create or replace function public.kick_notifications()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare u text; s text;
begin
  select value into u from public.private_config where key = 'function_url';
  select value into s from public.private_config where key = 'webhook_secret';
  if coalesce(u,'') = '' or coalesce(s,'') = '' then
    begin perform public.send_telegram_pending(); exception when others then null; end;
    return;
  end if;
  begin
    perform net.http_post(url := u, body := '{"mode":"process"}'::jsonb,
      headers := jsonb_build_object('Content-Type','application/json','x-webhook-secret', s));
  exception when others then null;
  end;
end $$;
revoke all on function public.kick_notifications() from public, anon, authenticated;

create or replace function public.admin_send_test_notification()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_chat text;
begin
  perform public.admin_require();
  select value #>> '{}' into v_chat from public.settings where key = 'telegram_chat_id';
  if public.tg_token() is null then return jsonb_build_object('ok', false, 'error', 'NO_TOKEN'); end if;
  if coalesce(v_chat,'') = '' then return jsonb_build_object('ok', false, 'error', 'NO_CHAT'); end if;
  insert into public.notifications (order_id, event, dedupe_key)
  values (null, 'test', 'test:' || extract(epoch from clock_timestamp())::text);
  perform public.send_telegram_pending();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_notifications_sync()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public.admin_require();
  perform public.send_telegram_pending();
end $$;

do $$ declare f text; begin
  foreach f in array array['admin_send_test_notification()','admin_notifications_sync()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('salla-notifications-retry', '* * * * *', 'select public.kick_notifications()');
exception when others then
  raise notice 'pg_cron غير مفعّل: فعّله من Database > Extensions (%)', sqlerrm;
end $$;
