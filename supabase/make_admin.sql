-- بعد إنشاء حساب المدير من Authentication > Users، ضع بريدك هنا وشغّل مرة واحدة.
insert into public.admin_users (user_id)
select id from auth.users where lower(email) = lower('YOUR_EMAIL_HERE')
on conflict do nothing;
