import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../lib/settings'

const steps = [
  ['١', 'انسخ رابط سلتك', 'ضع منتجاتك في سلة SHEIN وانسخ رابط المشاركة.'],
  ['٢', 'أدخل بياناتك وقيمة السلة', 'اكتب قيمة السلة بالدولار وبيانات التوصيل، ويظهر لك مجموع تقديري فورًا.'],
  ['٣', 'نراجع سلتك ونؤكد لك السعر', 'نراجع الرابط ونتواصل معك لتأكيد السعر النهائي والشحن.'],
  ['٤', 'نشتري ونوصّل', 'بعد موافقتك نشتري طلبك ونسلّمه لك أو تستلمه بنفسك.'],
]
const features = [
  ['🧮', 'حسبة واضحة', 'ترى قيمة المنتجات بالدينار والعمولة والتوصيل قبل إرسال الطلب.'],
  ['🔎', 'مراجعة قبل الشراء', 'السعر المعروض تقديري، ولا نشتري قبل أن تؤكد أنت.'],
  ['📍', 'توصيل أو استلام', 'اختر التوصيل إلى عنوانك أو الاستلام بنفسك.'],
  ['💬', 'تواصل مباشر', 'نتابع معك عبر الهاتف أو واتساب حتى يصل طلبك.'],
]
const faqs = [
  ['هل السعر الظاهر نهائي؟', 'لا، هو تقدير مبني على قيمة سلتك وسعر الصرف المعتمد اليوم. السعر النهائي وتكلفة الشحن نؤكدهما معك بعد مراجعة السلة.'],
  ['كيف أعرف قيمة سلتي بالدولار؟', 'تجدها في أسفل سلة SHEIN عند «المجموع». اكتبها يدويًا في نموذج الطلب.'],
  ['هل يتغير سعر الصرف بعد إرسال الطلب؟', 'سعر الصرف المعتمد لحظة إرسال طلبك يُسجَّل مع الطلب ولا يتغير بتحديثات الأسعار اليومية. السعر النهائي نؤكده معك بعد مراجعة السلة.'],
  ['ما الفرق بين التوصيل والاستلام؟', 'التوصيل يصلك إلى عنوانك وتُضاف رسومه حسب مدينتك. الاستلام بدون رسوم توصيل.'],
  ['متى وكيف أدفع؟', 'نتفق معك على طريقة الدفع وموعده عند تأكيد السعر، وقبل الشراء.'],
]

export default function Home() {
  const { s } = useSettings()
  const [open, setOpen] = useState(0)
  const wa = s.whatsapp
  return (
    <div>
      <section className="relative overflow-hidden bg-gradient-to-b from-blush-50 via-cream to-cream">
        <div className="mx-auto max-w-5xl px-4 pb-16 pt-14 text-center sm:pt-20">
          <p className="mx-auto mb-5 inline-block animate-rise rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-blush-600 shadow-soft">تسوّق من SHEIN إلى باب بيتك في ليبيا</p>
          <h1 className="animate-rise text-4xl font-extrabold leading-tight sm:text-6xl">
            اطلب من <span className="text-blush-600">SHEIN</span>
            <br />ونحن نتكفّل بالباقي
          </h1>
          <p className="mx-auto mt-5 max-w-xl animate-rise text-lg text-ink/70">
            أرسل لنا رابط سلتك، نراجعها ونؤكد لك السعر، ثم نشتري ونوصّل لك طلبك.
          </p>
          <div className="mt-8 flex animate-rise flex-wrap items-center justify-center gap-3">
            <Link to="/order" className="btn btn-dark px-8 py-4 text-lg">اطلب من SHEIN</Link>
            {wa && <a className="btn btn-light px-8 py-4 text-lg" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">تواصل عبر واتساب</a>}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-14" aria-labelledby="steps">
        <h2 id="steps" className="mb-8 text-center text-2xl font-extrabold">كيف تطلب؟</h2>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(([n, t, d]) => (
            <li key={n} className="card">
              <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-blush-100 font-extrabold text-blush-600">{n}</span>
              <h3 className="mb-1 font-bold">{t}</h3>
              <p className="text-sm text-ink/70">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-beige-50 py-14" aria-labelledby="feat">
        <div className="mx-auto max-w-5xl px-4">
          <h2 id="feat" className="mb-8 text-center text-2xl font-extrabold">لماذا سلة؟</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {features.map(([i, t, d]) => (
              <div key={t} className="flex gap-4 rounded-3xl bg-white p-5 shadow-soft">
                <span className="text-3xl" aria-hidden>{i}</span>
                <div><h3 className="font-bold">{t}</h3><p className="text-sm text-ink/70">{d}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-14" aria-labelledby="faq">
        <h2 id="faq" className="mb-8 text-center text-2xl font-extrabold">أسئلة شائعة</h2>
        <div className="space-y-3">
          {faqs.map(([q, a], i) => (
            <div key={q} className="rounded-2xl border border-beige-100 bg-white">
              <button className="flex w-full items-center justify-between gap-3 px-5 py-4 text-start font-bold" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
                {q}<span aria-hidden className="text-xl">{open === i ? '−' : '+'}</span>
              </button>
              {open === i && <p className="px-5 pb-4 text-sm leading-7 text-ink/70">{a}</p>}
            </div>
          ))}
        </div>
      </section>

      <section className="px-4 pb-16">
        <div className="mx-auto max-w-3xl rounded-3xl bg-ink p-8 text-center text-cream">
          <h2 className="text-2xl font-extrabold">جاهزة سلتك؟</h2>
          <p className="mt-2 text-cream/70">أرسل طلبك الآن ونتواصل معك لتأكيد السعر.</p>
          <Link to="/order" className="btn btn-blush mt-6 px-8 py-4 text-lg">اطلب من SHEIN</Link>
        </div>
      </section>
    </div>
  )
}
