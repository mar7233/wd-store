// WhatsApp message text for order status updates. Shared by the notify-whatsapp edge function
// and the storefront admin (which shows a preview and a click-to-chat fallback).

const STATUS = {
  ar: {
    confirmed: 'تم تأكيده ✅ وسنبدأ في تجهيزه',
    preparing: 'قيد التجهيز الآن 🧵',
    shipped: 'سُلّم إلى شركة الشحن 📦',
    out_for_delivery: 'مع مندوب التوصيل وفي الطريق إليكِ 🛵',
    delivered: 'تم تسليمه، ونتمنى أن تنال القطع إعجابك 🤍',
    cancelled: 'أُلغي',
    returned: 'أُعيد وتم استلامه',
    pending_payment: 'بانتظار الدفع',
    awaiting_confirmation: 'وصلنا، وسنتواصل معكِ قريبًا لتأكيده 🤍',
  },
  en: {
    confirmed: 'is confirmed ✅ and we are getting it ready',
    preparing: 'is being prepared 🧵',
    shipped: 'is with the courier 📦',
    out_for_delivery: 'is out for delivery 🛵',
    delivered: 'was delivered. We hope you love it 🤍',
    cancelled: 'was cancelled',
    returned: 'was returned and received',
    pending_payment: 'is waiting for payment',
    awaiting_confirmation: 'was received; we will contact you soon to confirm it 🤍',
  },
};

// Statuses that trigger a message to the customer.
export const NOTIFY_STATUSES = ['awaiting_confirmation', 'confirmed', 'preparing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned'];

export const statusText = (status, locale = 'ar') => (STATUS[locale] || STATUS.ar)[status] || status;

// Egyptian numbers to international digits for WhatsApp: 01012345678 -> 201012345678
export function waPhone(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0') && d.length === 11) d = '2' + d;
  if (d.length === 10 && d.startsWith('1')) d = '20' + d;
  return d.length >= 11 ? d : '';
}

export const trackUrl = (site, number) => `${String(site || '').replace(/\/$/, '')}/?order=${encodeURIComponent(number)}#track`;

// order: {full_name, number, status, carrier, tracking_number, locale}
export function orderMessage(order, site) {
  const ar = order.locale !== 'en';
  const first = String(order.full_name || '').trim().split(/\s+/)[0] || '';
  const ship = order.status === 'shipped' || order.status === 'out_for_delivery';
  const courier = ship && (order.carrier || order.tracking_number)
    ? ar
      ? `\nشركة الشحن: ${order.carrier || '-'}${order.tracking_number ? ` · رقم الشحنة: ${order.tracking_number}` : ''}`
      : `\nCourier: ${order.carrier || '-'}${order.tracking_number ? ` · Tracking: ${order.tracking_number}` : ''}`
    : '';
  const link = site ? (ar ? `\nتتبّعي طلبك: ${trackUrl(site, order.number)}` : `\nTrack it: ${trackUrl(site, order.number)}`) : '';
  return ar
    ? `أهلًا ${first} 🤍\nطلبك ${order.number} من WD ${statusText(order.status, 'ar')}.${courier}${link}\n— فريق ود · WD`
    : `Hi ${first} 🤍\nYour WD order ${order.number} ${statusText(order.status, 'en')}.${courier}${link}\n— the WD team`;
}

// Body parameters for an approved WhatsApp template:
// {{1}} first name, {{2}} order number, {{3}} status text, {{4}} tracking link
export function templateParams(order, site) {
  const first = String(order.full_name || '').trim().split(/\s+/)[0] || '-';
  let status = statusText(order.status, order.locale === 'en' ? 'en' : 'ar');
  if ((order.status === 'shipped' || order.status === 'out_for_delivery') && order.tracking_number) {
    status += order.locale === 'en' ? ` (${order.carrier || ''} ${order.tracking_number})` : ` (${order.carrier || ''} ${order.tracking_number})`;
  }
  return [first, order.number, status, trackUrl(site, order.number)];
}
