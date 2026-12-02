// منطق إرسال إشعارات Telegram. مفصول عن Deno ليسهل اختباره.
export interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  TELEGRAM_BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
}
type Fetch = typeof fetch;

export const MAX_ATTEMPTS = 5;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

function redact(s: string, env: Env): string {
  let out = String(s ?? "");
  if (env.TELEGRAM_BOT_TOKEN) out = out.split(env.TELEGRAM_BOT_TOKEN).join("***");
  return out.slice(0, 300);
}

function rest(env: Env, f: Fetch) {
  const base = env.SUPABASE_URL.replace(/\/+$/, "") + "/rest/v1/";
  const headers = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY,
    "Content-Type": "application/json",
  };
  return {
    async get(path: string) {
      const r = await f(base + path, { headers });
      if (!r.ok) throw new Error("db " + r.status);
      return await r.json();
    },
    async patch(path: string, body: unknown) {
      const r = await f(base + path, {
        method: "PATCH",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error("db " + r.status);
      return await r.json();
    },
  };
}

async function isAdmin(env: Env, f: Fetch, jwt: string): Promise<boolean> {
  const r = await f(env.SUPABASE_URL.replace(/\/+$/, "") + "/rest/v1/rpc/is_admin", {
    method: "POST",
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + jwt, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!r.ok) return false;
  return (await r.json()) === true;
}

const money = (n: unknown) => Number(n ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function buildMessage(event: string, o: any, s: Record<string, any>): string {
  const code = "SL-" + o.order_number;
  const title =
    event === "confirmed" ? "✅ تم تأكيد الطلب " + code :
    event === "cancelled" ? "❌ تم إلغاء الطلب " + code :
    "🛍 طلب جديد " + code;
  const total = event === "new" ? o.est_total_lyd : o.final_total_lyd;
  const lines = [
    title,
    "الاسم: " + o.customer_name,
    "الهاتف: " + o.phone,
    "المدينة: " + (o.city || "—"),
    "قيمة السلة: $" + money(o.cart_usd),
    (event === "new" ? "المجموع التقديري: " : "المجموع: ") + money(total) + " د.ل",
  ];
  if (o.delivery_method === "delivery" && o.delivery_fee_lyd === null) lines.push("(رسوم التوصيل تُحدَّد بعد المراجعة)");
  const site = String(s.site_url || "").replace(/\/+$/, "");
  if (site) lines.push("", "رابط الطلب: " + site + "/#/admin/orders/" + o.id);
  return lines.join("\n");
}

async function telegramSend(env: Env, f: Fetch, chatId: string, text: string): Promise<void> {
  let r: Response;
  try {
    r = await f("https://api.telegram.org/bot" + env.TELEGRAM_BOT_TOKEN + "/sendMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    });
  } catch (e) {
    throw new Error("network: " + redact(String((e as Error).message), env));
  }
  let body: any = null;
  try { body = await r.json(); } catch (_) { /* ignore */ }
  if (!r.ok || !body || body.ok !== true) {
    throw new Error("telegram " + r.status + ": " + redact(body?.description ?? "unknown", env));
  }
}

async function loadSettings(db: ReturnType<typeof rest>): Promise<Record<string, any>> {
  const rows = await db.get("settings?select=key,value&key=in.(telegram_chat_id,site_url,project_name)");
  const out: Record<string, any> = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}

export async function processQueue(env: Env, f: Fetch, now: () => Date) {
  const db = rest(env, f);
  const settings = await loadSettings(db);
  const chat = String(settings.telegram_chat_id ?? "").trim();
  const nowIso = now().toISOString();
  const due = await db.get(
    "notifications?select=*&status=in.(pending,failed)&attempts=lt." + MAX_ATTEMPTS +
    "&next_try_at=lte." + encodeURIComponent(nowIso) + "&order=id.asc&limit=20");
  let sent = 0, failed = 0, skipped = 0;
  for (const n of due) {
    // حجز الصف: يمنع معالجته مرتين لو وصل طلبان متزامنان
    const backoffMin = Math.pow(2, n.attempts + 1);
    const next = new Date(now().getTime() + backoffMin * 60000).toISOString();
    const claimed = await db.patch(
      "notifications?id=eq." + n.id + "&attempts=eq." + n.attempts + "&status=in.(pending,failed)",
      { attempts: n.attempts + 1, next_try_at: next });
    if (!claimed.length) { skipped++; continue; }
    try {
      if (!chat) throw new Error("NO_CHAT_ID: ضع Telegram Chat ID من الإعدادات");
      const orders = await db.get("orders?select=*&id=eq." + n.order_id);
      if (!orders.length) throw new Error("order missing");
      await telegramSend(env, f, chat, buildMessage(n.event, orders[0], settings));
      await db.patch("notifications?id=eq." + n.id, { status: "sent", sent_at: now().toISOString(), last_error: null });
      sent++;
    } catch (e) {
      failed++;
      await db.patch("notifications?id=eq." + n.id, { status: "failed", last_error: redact((e as Error).message, env) });
    }
  }
  return { processed: due.length, sent, failed, skipped };
}

export async function handle(req: Request, env: Env, f: Fetch = fetch, now: () => Date = () => new Date()): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.TELEGRAM_BOT_TOKEN) {
    return json({ error: "function not configured" }, 500);
  }

  let body: any = {};
  try { body = await req.json(); } catch (_) { body = {}; }
  const mode = body?.mode === "test" ? "test" : "process";

  const secret = req.headers.get("x-webhook-secret") ?? "";
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  let allowed = !!env.WEBHOOK_SECRET && safeEqual(secret, env.WEBHOOK_SECRET);
  if (!allowed && bearer) allowed = await isAdmin(env, f, bearer);
  if (!allowed) return json({ error: "unauthorized" }, 401);

  try {
    if (mode === "test") {
      const db = rest(env, f);
      const settings = await loadSettings(db);
      const chat = String(settings.telegram_chat_id ?? "").trim();
      if (!chat) return json({ ok: false, error: "لم تضع Telegram Chat ID في الإعدادات" });
      try {
        await telegramSend(env, f, chat, "✅ اختبار إشعارات " + (settings.project_name || "سلة") + " يعمل");
        return json({ ok: true });
      } catch (e) {
        return json({ ok: false, error: redact((e as Error).message, env) });
      }
    }
    return json({ ok: true, ...(await processQueue(env, f, now)) });
  } catch (e) {
    return json({ ok: false, error: redact((e as Error).message, env) }, 500);
  }
}
