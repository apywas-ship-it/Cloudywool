// Small DOM helpers shared by every screen.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export function toast(msg, kind = '') {
  let box = $('#toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3100);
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
  'auth/weak-password': 'كلمة المرور قصيرة: ٨ أحرف أو أكثر.',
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
  'unavailable': 'لا يوجد اتصال الآن. المحاولة مرة ثانية.',
};
export function errText(e) {
  const code = e && (e.code || e.message);
  return AUTH_ERRORS[code] || 'حصل خطأ. المحاولة مرة ثانية.' + (code ? ` (${code})` : '');
}

// Numbers are shown with Latin digits, like the workbook.
export const fmtN = (n, d = 0) =>
  (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtSAR = (n) => fmtN(n, Math.abs(n) < 100 && n % 1 ? 2 : 0) + ' ر.س';

// Dates: business dates are 'YYYY-MM-DD' in Riyadh time; shown as "28 ديسمبر 2026".
export function today() {
  const d = new Date();
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}
const DFMT = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const DFMT_SHORT = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const MFMT = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const TFMT = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });
export function fmtDate(s, short = false) {
  if (!s) return '—';
  const d = new Date(s + 'T00:00:00Z');
  if (isNaN(d)) return s;
  return (short ? DFMT_SHORT : DFMT).format(d);
}
export const fmtMonth = (ym) => MFMT.format(new Date(ym + '-01T00:00:00Z'));
export const fmtTime = (ms) => (ms ? TFMT.format(new Date(ms)) : '');
export const fmtWhen = (ms) => {
  if (!ms) return '';
  const d = new Date(ms);
  const z = new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 10); // Riyadh date
  return (z === today() ? 'اليوم' : fmtDate(z, true)) + '، ' + fmtTime(ms);
};
export const num = (v) => {
  const s = String(v ?? '').trim().replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[٬,\s]/g, '').replace(/٫/g, '.');
  if (s === '') return NaN;
  return Number(s);
};
export const plural = (n, one, many) => `${fmtN(n)} ${Math.abs(n) === 1 ? one : many}`;
