export const STATUSES = [
  { key: 'new', label: 'طلب جديد', cls: 'bg-blush-100 text-blush-600' },
  { key: 'reviewing', label: 'قيد المراجعة', cls: 'bg-amber-100 text-amber-800' },
  { key: 'awaiting_approval', label: 'بانتظار موافقة العميل', cls: 'bg-orange-100 text-orange-800' },
  { key: 'confirmed', label: 'تم التأكيد', cls: 'bg-sky-100 text-sky-800' },
  { key: 'purchased', label: 'تم الشراء', cls: 'bg-indigo-100 text-indigo-800' },
  { key: 'shipped', label: 'تم الشحن', cls: 'bg-purple-100 text-purple-800' },
  { key: 'in_transit', label: 'في الطريق', cls: 'bg-violet-100 text-violet-800' },
  { key: 'arrived', label: 'وصلت الطلبية', cls: 'bg-teal-100 text-teal-800' },
  { key: 'delivered', label: 'تم التسليم', cls: 'bg-emerald-100 text-emerald-800' },
  { key: 'cancelled', label: 'ملغي', cls: 'bg-neutral-200 text-neutral-700' },
]
export const statusInfo = (k) => STATUSES.find((s) => s.key === k) || { key: k, label: k, cls: 'bg-neutral-100' }

export const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v))
export const fmt = (v, d = 2) =>
  num(v) === null ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
export const lyd = (v) => (num(v) === null ? '—' : fmt(v) + ' د.ل')
export const usd = (v) => (num(v) === null ? '—' : '$' + fmt(v))
export const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100
export const orderCode = (n) => 'SL-' + n

export function fmtDate(d) {
  if (!d) return '—'
  try {
    return new Intl.DateTimeFormat('ar-LY', {
      numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).format(new Date(d))
  } catch {
    return new Date(d).toLocaleString('en-GB')
  }
}

export function ago(d, now = Date.now()) {
  if (!d) return '—'
  const m = Math.max(0, Math.floor((now - new Date(d).getTime()) / 60000))
  if (m < 1) return 'الآن'
  if (m < 60) return `قبل ${m} دقيقة`
  const h = Math.floor(m / 60)
  if (h < 24) return `قبل ${h} ساعة`
  return `قبل ${Math.floor(h / 24)} يوم`
}

export const hoursSince = (d, now = Date.now()) => (d ? (now - new Date(d).getTime()) / 3600000 : Infinity)

// 09xxxxxxxx -> 2189xxxxxxxx لروابط واتساب
export function waNumber(phone) {
  let p = String(phone || '').replace(/[^\d+]/g, '')
  if (p.startsWith('+')) p = p.slice(1)
  else if (p.startsWith('00')) p = p.slice(2)
  else if (p.startsWith('0')) p = '218' + p.slice(1)
  return p
}

// نفس معادلة الخادم تمامًا (place_order)
export function estimate({ cartUsd, rate, pct, fixed, fees, city, method }) {
  const u = Number(cartUsd)
  if (!rate || !(u > 0)) return null
  const products = round2(u * rate)
  const commission = round2((products * (pct || 0)) / 100 + (fixed || 0))
  let fee = null
  if (method === 'pickup') fee = 0
  else if (fees && typeof fees[city] === 'number') fee = fees[city]
  return { products, commission, fee, total: round2(products + commission + (fee ?? 0)), pending: method === 'delivery' && fee === null }
}

export const ERRORS = {
  ORDERS_CLOSED: 'استقبال الطلبات متوقف مؤقتًا. تواصل معنا عبر واتساب.',
  NO_RATE: 'الخدمة غير متاحة حاليًا لأن سعر الصرف لم يُحدَّد بعد. حاول لاحقًا.',
  BAD_NAME: 'تحقق من الاسم (حرفان على الأقل).',
  BAD_PHONE: 'رقم الهاتف غير صحيح.',
  BAD_METHOD: 'اختر طريقة الاستلام.',
  BAD_ADDRESS: 'أكمل المدينة والمنطقة والعنوان.',
  BAD_URL: 'الرابط يجب أن يكون رابط سلة من SHEIN يبدأ بـ https.',
  BAD_AMOUNT: 'قيمة السلة غير صحيحة.',
  NO_SCREENSHOT: 'أرفق سكرين شوت لسلتك ثم أعد الإرسال.',
  BAD_NOTES: 'الملاحظات طويلة جدًا.',
  BAD_KEY: 'حدث خطأ، أعد تحميل الصفحة وحاول ثانية.',
  RATE_LIMIT: 'أرسلت طلبات كثيرة خلال وقت قصير. حاول بعد قليل.',
  FORBIDDEN: 'ليست لديك صلاحية لهذا الإجراء.',
  BAD_RATE: 'سعر الصرف غير صحيح.',
  NOT_FOUND: 'الطلب غير موجود.',
  BAD_FIELD: 'تحقق من الاسم والهاتف والرابط.',
}
export function errText(e) {
  const m = String(e?.message || e || '')
  const k = Object.keys(ERRORS).find((x) => m.includes(x))
  if (k) return ERRORS[k]
  if (m.includes('BAD_SETTING')) return 'قيمة غير صالحة في الإعدادات: ' + m.split(':').slice(1).join(':').trim()
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'تعذّر الاتصال بالإنترنت أو بالخادم. حاول مرة ثانية.'
  if (/JWT expired|Invalid JWT|PGRST30/i.test(m)) return 'انتهت جلستك، سجّل الدخول من جديد.'
  return 'حدث خطأ غير متوقع. حاول مرة ثانية.'
}
