/**
 * نوع طرف حساب برای تفکیک فهرست اشخاص: مشتری، تأمین‌کننده، پرسنل، شریک، سایر.
 *
 * نقش (پرسنل، شریک؛ shared/partyRole.js) بر نوع مقدم است و «شخص»ِ بی‌نقش «سایر» است. همان
 * دادهٔ ذخیره‌شده است، نه حدس: بکاپ پارسیان و ثبت‌ها نوع را پر می‌کنند و کاربر عوضش می‌کند.
 * جدا از کامپوننت تا آزمون‌پذیر باشد.
 */
export const PARTY_TYPES = Object.freeze([
  ['customer', 'مشتری'], ['vendor', 'تأمین‌کننده'], ['employee', 'پرسنل'], ['partner', 'شریک'], ['other', 'سایر'],
]);

export const partyType = (contact = {}) => (['employee', 'partner'].includes(contact.role) ? contact.role
  : ['customer', 'vendor'].includes(contact.kind) ? contact.kind : 'other');

/** نوع انتخاب‌شده → آنچه سرور نگه می‌دارد (نوع و نقش). */
export const partyTypePayload = (type) => (['employee', 'partner'].includes(type) ? { kind: 'person', role: type }
  : ['customer', 'vendor'].includes(type) ? { kind: type, role: '' } : { kind: 'person', role: '' });
