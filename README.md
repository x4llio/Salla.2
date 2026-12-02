# سلة — نظام طلبات SHEIN داخل ليبيا

موقع يملأ فيه الزبون بياناته ورابط سلة SHEIN، ويرى تقديرًا فوريًا بالدينار، ثم تتابع أنت الطلبات من لوحة تحكم.
**الواجهة:** React + Tailwind + Vite على GitHub Pages — **الخلفية:** Supabase (Postgres + RLS + Realtime + Edge Functions).

## قواعد الأمان (مهم)
- لا يوجد أي مفتاح سري في الواجهة أو المستودع. المفتاح الوحيد في الواجهة هو `anon/publishable` وهو عام بطبيعته ومحمي بقواعد RLS.
- **Telegram Bot Token** يُخزَّن في Supabase Secrets فقط. لا تكتبه في أي ملف ولا ترسله في محادثة.
- لا تضع `service_role` في أي مكان. تستخدمه الـ Edge Function تلقائيًا من بيئة Supabase.
- كلمة مرور المدير تنشئها أنت في Supabase ولا تُرسل لأحد.
- إن كشفت توكن بوت سابقًا: افتح BotFather ← `/revoke` ثم أنشئ توكنًا جديدًا.

## الإعداد خطوة بخطوة

### 1) مشروع Supabase
1. أنشئ مشروعًا في supabase.com.
2. **SQL Editor** ← الصق محتوى `supabase/migrations/20260101000000_salla_schema.sql` ← Run، ثم الصق `supabase/migrations/20260102000000_screenshots.sql` ← Run (مخزن سكرين شوت السلة، وهو إلزامي مع كل طلب).
   (إن ظهر خطأ في `pg_net` أو `pg_cron`: فعّلهما من Database ← Extensions ثم أعد التشغيل.)

### 2) حساب المدير
1. Authentication ← Users ← **Add user**: بريدك + كلمة مرور قوية تختارها أنت (فعّل Auto Confirm).
2. افتح `supabase/make_admin.sql`، بدّل `YOUR_EMAIL_HERE` ببريدك، والصقه في SQL Editor وشغّله.
3. Authentication ← Providers ← Email: عطّل **Allow new users to sign up** (لا حاجة لتسجيل زبائن).

### 3) إشعارات Telegram
1. من BotFather أنشئ بوتًا جديدًا (أو `/revoke` للقديم) وأرسل للبوت رسالة `/start` من حسابك.
2. خذ الـ Chat ID (مثلًا من `@userinfobot`).
3. ثبّت Supabase CLI ثم:
   ```bash
   supabase login
   supabase link --project-ref YOUR-PROJECT-REF
   supabase secrets set TELEGRAM_BOT_TOKEN=... WEBHOOK_SECRET=اختر-نصًا-عشوائيًا-طويلًا
   supabase functions deploy send-notifications
   ```
4. في SQL Editor اربط قاعدة البيانات بالدالة (بدّل القيم):
   ```sql
   insert into private_config(key,value) values
    ('function_url','https://YOUR-PROJECT-REF.supabase.co/functions/v1/send-notifications'),
    ('webhook_secret','نفس قيمة WEBHOOK_SECRET')
   on conflict (key) do update set value=excluded.value;
   ```
5. من لوحة التحكم ← الإعدادات ← ضع Chat ID ← **حفظ وإرسال رسالة اختبار**.

آلية الإشعارات: كل طلب جديد (وتأكيد/إلغاء إن فعّلتهما) يدخل جدول `notifications`، فتُرسله الدالة. الفشل يُعاد 5 مرات بفاصل متزايد (وpg_cron يعيد المحاولة كل 5 دقائق)، ولا يتكرر الإرسال لنفس الحدث.

### 4) النشر على GitHub Pages
1. ارفع المشروع إلى مستودع GitHub (الفرع `main`).
2. Settings ← Secrets and variables ← Actions ← تبويب **Variables** ← أضف:

| الاسم | القيمة |
|---|---|
| `VITE_SUPABASE_URL` | Project Settings ← API ← Project URL |
| `VITE_SUPABASE_ANON_KEY` | نفس الصفحة ← publishable / anon key |

3. Settings ← Pages ← Source: **GitHub Actions**.
4. أي push إلى `main` ينشر الموقع تلقائيًا.

### 5) أول استخدام
1. ادخل `…/#/admin/login`.
2. **سعر الصرف**: حدّد سعر الدولار. حتى يُحدَّد لا يستطيع الزبائن إرسال طلبات.
3. **الإعدادات**: رقم واتساب، نسبة العمولة، رسوم المدن، Chat ID، ورابط الموقع.

## سكرين شوت السلة
- إلزامي: لا يُقبل الطلب بدونه، والتحقق في الواجهة وفي قاعدة البيانات معًا.
- يُضغط في متصفح الزبون (حد أقصى 1800px، JPEG) ثم يُرفع إلى مخزن خاص `cart-shots` (حد 5MB، صور فقط).
- الزبون يستطيع الرفع فقط ولا يستطيع القراءة. المدير وحده يرى الصورة في صفحة الطلب (برابط مؤقت).
- ملفات يرفعها زبون ثم لا يكمل الطلب تبقى في المخزن؛ يمكن حذفها من Storage ← cart-shots عند الحاجة.

## سعر الصرف
- يُحدَّث يدويًا فقط من صفحة «سعر الصرف» (للمدير فقط). لا توجد أسعار تلقائية ولا API.
- كل تحديث يُسجَّل (القديم، الجديد، الوقت، ملاحظة). تحديث يتجاوز 15% يطلب تأكيدًا.
- كل طلب جديد يأخذ آخر سعر ويحتفظ به، فتغيير السعر لاحقًا لا يمس الطلبات القديمة.
- يظهر تنبيه في اللوحة إن مرّت 24 ساعة دون تحديث.

## المعادلة (نفسها في الخادم والواجهة)
```
قيمة المنتجات = round(دولار × السعر, 2)
العمولة       = round(قيمة المنتجات × النسبة% + الثابت, 2)
الإجمالي      = قيمة المنتجات + العمولة + الشحن
```
التقدير الأولي يُثبَّت عند الطلب. يعدّل المدير الأسعار النهائية لاحقًا، والمتبقي = السعر النهائي − المدفوع.

## الحماية من التكرار والإساءة
- مفتاح idempotency لكل إرسال (النقر المزدوج لا ينشئ طلبين).
- يمكن للزبون إرسال أي عدد من الطلبات (حد السبام 50 طلب/ساعة لكل رقم).
- الروابط المقبولة: نطاقات SHEIN فقط.
- لا قراءة ولا كتابة مباشرة على الجداول من الزبائن؛ كل شيء عبر دوال `SECURITY DEFINER` تتحقق من الصلاحية.

## التشغيل محليًا
```bash
cp .env.example .env   # املأ القيمتين
npm install
npm run dev
```

## هيكل المشروع
```
supabase/migrations/   مخطط قاعدة البيانات + الدوال + RLS
supabase/functions/    send-notifications (Telegram)
supabase/make_admin.sql
src/pages/             الصفحات العامة + admin/
src/lib/               supabase, format, settings, auth
.github/workflows/     النشر
```

## ما اختُبر وما لم يُختبر
اختُبر: مخطط القاعدة والدوال وRLS على Postgres حقيقي (PGlite)، منطق الدالة، وتدفق المتصفح الكامل (طلب زبون، دخول المدير، سعر الصرف، تعديل الطلب، الإعدادات، الجوال) على خلفية محاكاة.
لم يُختبر على مشروعك الفعلي: Supabase الحقيقي، Realtime، نشر Deno، وإرسال Telegram فعليًا. اختبرها بعد الإعداد بزر «رسالة اختبار» وبطلب تجريبي.
