// Privacy policy and terms (Egypt PDPL 151/2020, written to also meet KVKK / GDPR principles).
// Replace the bracketed contact details before launch.
import { getLang } from '../i18n.js';

const CONTACT = { email: 'privacy@wd.example', updated: '2026-11-27' };

const TEXT = {
  ar: {
    title: 'الخصوصية والشروط',
    intro: `آخر تحديث: ${CONTACT.updated}. توضّح هذه الصفحة البيانات التي يجمعها متجر "ود · WD"، وسبب جمعها، ومن يطّلع عليها، وكيف يمكنكِ التحكم فيها.`,
    sections: [
      ['البيانات التي نجمعها', ['الاسم ورقم الهاتف والعنوان والمحافظة: لتوصيل الطلب.', 'البريد الإلكتروني (اختياري): لتأكيد الحساب وإشعارك بتوفّر المقاس.', 'بيانات المقاس (اختيارية): الطول والوزن والمقاسات، وذلك فقط إذا اخترتِ حفظها.', 'تفاصيل الطلب: القطع والمقاسات والإجمالي وطريقة الدفع.']],
      ['البيانات التي لا نجمعها', ['بيانات البطاقة: يتم الدفع بالبطاقة بالكامل على صفحة Paymob المعتمدة (PCI DSS)، ولا نطّلع على رقم البطاقة أو رمز CVV ولا نخزّنهما.', 'لا إعلانات ولا أدوات تتبّع ولا ملفات تعريف ارتباط تسويقية. نستخدم تخزين المتصفح فقط للحقيبة واللغة وتسجيل الدخول.']],
      ['كيف نستخدمها', ['تجهيز الطلب وشحنه وتتبّعه.', 'إرسال تحديثات الطلب عبر واتساب إذا أبقيتِ هذا الخيار مفعّلًا.', 'تحسين مساعد المقاس بناءً على آراء العميلات (دون أسماء).']],
      ['من يطّلع عليها', ['فريق ود المسؤول عن الطلبات.', 'شركة الشحن: الاسم ورقم الهاتف والعنوان فقط.', 'Paymob: بيانات الفاتورة للدفع بالبطاقة.', 'Supabase: استضافة قاعدة البيانات بشكل مشفّر.', 'لا نبيع بياناتك لأي جهة.']],
      ['مدة الاحتفاظ بها', ['تُزال البيانات الشخصية من الطلبات المكتملة بعد ٣ سنوات (وتبقى المبالغ لأغراض المحاسبة).', 'تُحذف طلبات "أبلغيني عند توفّرها" وسجل رسائل واتساب بعد ١٢ شهرًا.']],
      ['حقوقك', ['الاطلاع على بياناتك وتعديلها من صفحة "حسابي".', 'حذف حسابك بالكامل من حسابي ← الأمان، وتبقى الطلبات السابقة دون اسمك أو رقمك.', `لأي طلب آخر (نسخة من بياناتك أو اعتراض): ${CONTACT.email}`]],
      ['الأمان', ['الاتصال مشفّر (HTTPS)، وكلمات المرور مخزّنة بشكل مشفّر (bcrypt)، وحسابات الإدارة محمية بالتحقق بخطوتين، ويُسجَّل كل تعديل إداري.']],
      ['شروط الطلب', ['الأسعار بالجنيه المصري وتشمل الضريبة، ويُحسب الشحن حسب المحافظة.', 'يمكن الاستبدال خلال ١٤ يومًا إذا كانت القطعة بحالتها الأصلية.', 'لا يُجمع رمز الخصم مع رمز آخر، وقد يكون صالحًا لمرة واحدة لكل رقم.', 'يحق لنا إلغاء الطلب إذا نفد المخزون أو كانت البيانات غير صحيحة، ويُردّ المبلغ كاملًا إن كان مدفوعًا.']],
    ],
  },
  en: {
    title: 'Privacy & terms',
    intro: `Last updated: ${CONTACT.updated}. This page explains what WD (ود) collects, why, who sees it and how you control it.`,
    sections: [
      ['What we collect', ['Name, mobile number, address and governorate: to deliver your order.', 'Email (optional): to confirm your account and for back-in-stock alerts.', 'Size details (optional): height, weight and measurements, only if you choose to save them.', 'Order details: pieces, sizes, total and payment method.']],
      ['What we do not collect', ['Card details: card payments happen entirely on Paymob’s certified page (PCI DSS); we never see or store your card number or CVV.', 'No ads, trackers or marketing cookies. Browser storage is used only for your bag, language and sign-in.']],
      ['How we use it', ['To prepare, ship and track your order.', 'WhatsApp order updates, if you leave that option on.', 'To improve the size advisor from anonymous fit feedback.']],
      ['Who sees it', ['The WD team handling orders.', 'The courier: name, mobile and address only.', 'Paymob: billing details for card payments.', 'Supabase: encrypted database hosting.', 'We never sell your data.']],
      ['How long we keep it', ['Closed orders are stripped of personal details after 3 years (amounts are kept for accounting).', 'Back-in-stock requests and the WhatsApp log are deleted after 12 months.']],
      ['Your rights', ['See and edit your details in "Account".', 'Delete your account in Account → Security. Past orders stay without your name or number.', `For anything else (a copy of your data, objections): ${CONTACT.email}`]],
      ['Security', ['Encrypted connections (HTTPS), hashed passwords (bcrypt), two-step sign-in for staff accounts, and every admin change is logged.']],
      ['Order terms', ['Prices are in EGP including tax. Shipping depends on the governorate.', 'Exchanges within 14 days in original condition.', 'Discount codes cannot be combined and may be limited to one use per number.', 'We may cancel an order if stock runs out or details are invalid; paid orders are refunded in full.']],
    ],
  },
};

export function renderPrivacy(app) {
  const d = TEXT[getLang()] || TEXT.ar;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  app.innerHTML = `<div class="wrap" style="max-width:820px;padding-bottom:40px">
    <div class="page-head"><div><h1>${esc(d.title)}</h1><p>${esc(d.intro)}</p></div></div>
    ${d.sections.map(([h, items]) => `<section style="margin:0 0 26px"><h2 style="font-size:22px;margin-bottom:8px">${esc(h)}</h2><ul style="margin:0;padding-inline-start:20px;display:grid;gap:6px;color:var(--ink2)">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join('')}
  </div>`;
}
