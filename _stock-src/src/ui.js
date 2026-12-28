// Small DOM helpers shared by every screen.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// One message at a time, above the tab bar. An optional link, e.g. «تعديل» for what was just saved.
export function toast(msg, kind = '', action = null) {
  let box = $('#toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  box.textContent = '';
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  const span = document.createElement('span');
  span.textContent = msg;
  t.appendChild(span);
  if (action && action.href) {
    const a = document.createElement('a');
    a.href = action.href; a.textContent = action.label || 'فتح';
    a.addEventListener('click', () => t.remove());
    t.appendChild(a);
  }
  box.appendChild(t);
  const ms = action ? 5000 : 2600;
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 500);
}

// Disable a button while an async action runs, so nothing is sent twice.
export async function busy(btn, fn) {
  if (btn.disabled) return;
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.classList.add('is-busy');
  try {
    return await fn();
  } finally {
    btn.disabled = false;
    btn.classList.remove('is-busy');
    btn.innerHTML = label;
  }
}

// Arabic messages for Firebase Auth error codes.
const AUTH_ERRORS = {
  'auth/invalid-email': 'البريد غير صحيح.',
  'auth/missing-email': 'البريد مطلوب.',
  'auth/missing-password': 'كلمة المرور مطلوبة.',
  'auth/weak-password': 'كلمة المرور قصيرة: 8 أحرف أو أكثر.',
  'auth/email-already-in-use': 'هذا البريد مسجّل من قبل. تسجيل الدخول، أو «نسيت كلمة المرور».',
  'auth/invalid-credential': 'البريد أو كلمة المرور غير صحيحة.',
  'auth/invalid-login-credentials': 'البريد أو كلمة المرور غير صحيحة.',
  'auth/wrong-password': 'البريد أو كلمة المرور غير صحيحة.',
  'auth/user-not-found': 'البريد أو كلمة المرور غير صحيحة.',
  'auth/user-disabled': 'هذا الحساب موقوف.',
  'auth/too-many-requests': 'محاولات كثيرة. المحاولة بعد قليل.',
  'auth/network-request-failed': 'لا يوجد اتصال بالإنترنت.',
  'auth/requires-recent-login': 'يلزم تسجيل الدخول من جديد.',
  'permission-denied': 'لا توجد صلاحية لهذا الإجراء.',
  'unavailable': 'لا يوجد اتصال الآن. إعادة المحاولة بعد قليل.',
};
export function errText(e) {
  const code = e && (e.code || e.message);
  return AUTH_ERRORS[code] || 'حدث خطأ. إعادة المحاولة.' + (code ? ` (${code})` : '');
}

// Numbers are shown with Latin digits, like the workbook.
// A true minus sign, so «−10» reads the right way inside Arabic text.
export const fmtN = (n, d = 0) => {
  const v = Number(n) || 0;
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  return (v < 0 && Number(s.replace(/,/g, '')) !== 0 ? '\u2212' : '') + s;
};
// Money: whole riyals when whole, otherwise 2 decimals; the unit never wraps onto its own line.
export const fmtSAR = (n) => fmtN(n, Math.round((Number(n) || 0) * 100) % 100 ? 2 : 0) + '\u00a0ر.س';
// Numbers inside Arabic sentences keep their own direction.
export const bdi = (s) => `<bdi dir="ltr">${s}</bdi>`;

// Dates: business dates are 'YYYY-MM-DD' in Riyadh time; shown as "28 ديسمبر 2026".
const RIYADH = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayOf = (ms) => RIYADH.format(new Date(ms));
export const today = () => dayOf(Date.now());
// The latest date a record may carry (the server refuses more than 2 days ahead).
export const maxDate = () => dayOf(Date.now() + 2 * 86400e3);
export const isDate = (s) => typeof s === 'string' && /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) && !isNaN(new Date(s + 'T00:00:00Z'));
const DFMT = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const DFMT_SHORT = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const MFMT = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const TFMT = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });
export function fmtDate(s, short = false) {
  if (!s) return '—';
  if (!isDate(s)) return esc(s);
  return (short ? DFMT_SHORT : DFMT).format(new Date(s + 'T00:00:00Z'));
}
export const fmtMonth = (ym) => (isDate(ym + '-01') ? MFMT.format(new Date(ym + '-01T00:00:00Z')) : esc(ym));
export const fmtTime = (ms) => (ms ? TFMT.format(new Date(ms)) : '');
export const fmtWhen = (ms) => {
  if (!ms) return '';
  const z = dayOf(ms);
  return (z === today() ? 'اليوم' : fmtDate(z, true)) + '، ' + fmtTime(ms);
};
// Reads what was typed: Arabic digits, «٫» or a lone comma before 1–2 digits as the decimal point, commas as thousands.
export const num = (v) => {
  let s = String(v ?? '').trim().replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[\s\u00a0]/g, '').replace(/٫/g, '.').replace(/[\u2212\u2013]/g, '-');
  if (!s.includes('.') && /^[-+]?\d+[,٬]\d{1,2}$/.test(s)) s = s.replace(/[,٬]/, '.');
  else s = s.replace(/[,٬]/g, '');
  if (s === '') return NaN;
  return Number(s);
};
export const plural = (n, one, many) => `${fmtN(n)} ${Math.abs(n) === 1 ? one : many}`;
