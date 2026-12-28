// Sign in, first-time sign-up, forgotten password and email verification screens.
import {
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, updateProfile, signOut, reload,
} from 'firebase/auth';
import { auth, APP_URL } from './fb.js';
import { $, esc, busy, errText, toast } from './ui.js';

const actionSettings = () => ({ url: APP_URL });
const cleanEmail = (v) => String(v || '').trim().toLowerCase();

function shell(inner) {
  return `
  <header class="brand">
    <img src="mark.png" width="96" height="56" alt="">
    <div><b>Cloudy Wool</b><span>نظام المخزون</span></div>
  </header>
  ${inner}`;
}

function showErr(form, msg) {
  const p = $('.err', form);
  p.textContent = msg;
  p.hidden = !msg;
  if (msg) p.focus?.();
}

export function viewSignIn(root) {
  root.innerHTML = shell(`
  <form class="card auth" id="f-in" novalidate>
    <h1>تسجيل الدخول</h1>
    <label for="in-email">البريد</label>
    <input id="in-email" name="email" type="email" dir="ltr" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false">
    <label for="in-pw">كلمة المرور</label>
    <input id="in-pw" name="pw" type="password" dir="ltr" autocomplete="current-password">
    <p class="err" role="alert" tabindex="-1" hidden></p>
    <button class="btn" type="submit">دخول</button>
    <div class="links">
      <a href="#signup">أول مرة؟ إنشاء حساب</a>
      <a href="#forgot">نسيت كلمة المرور</a>
    </div>
  </form>`);
  const f = $('#f-in', root);
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const email = cleanEmail(f.email.value), pw = f.pw.value;
    if (!email || !pw) return showErr(f, 'البريد وكلمة المرور مطلوبان.');
    showErr(f, '');
    busy($('button[type=submit]', f), async () => {
      try { await signInWithEmailAndPassword(auth, email, pw); }
      catch (e) { showErr(f, errText(e)); }
    });
  });
}

export function viewSignUp(root) {
  root.innerHTML = shell(`
  <form class="card auth" id="f-up" novalidate>
    <h1>إنشاء حساب</h1>
    <p class="hint">للشركاء والفريق فقط، بنفس البريد الذي وصلت عليه الدعوة.</p>
    <label for="up-name">الاسم</label>
    <input id="up-name" name="name" autocomplete="name" maxlength="40">
    <label for="up-email">البريد</label>
    <input id="up-email" name="email" type="email" dir="ltr" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false">
    <label for="up-pw">كلمة المرور <small>(٨ أحرف أو أكثر)</small></label>
    <input id="up-pw" name="pw" type="password" dir="ltr" autocomplete="new-password">
    <label for="up-pw2">تأكيد كلمة المرور</label>
    <input id="up-pw2" name="pw2" type="password" dir="ltr" autocomplete="new-password">
    <p class="err" role="alert" tabindex="-1" hidden></p>
    <button class="btn" type="submit">إنشاء الحساب</button>
    <div class="links"><a href="#signin">الحساب موجود؟ تسجيل الدخول</a></div>
  </form>`);
  const f = $('#f-up', root);
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = f.name.value.trim(), email = cleanEmail(f.email.value);
    const pw = f.pw.value, pw2 = f.pw2.value;
    if (!name) return showErr(f, 'الاسم مطلوب.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showErr(f, 'البريد غير صحيح.');
    if (pw.length < 8) return showErr(f, 'كلمة المرور قصيرة: ٨ أحرف أو أكثر.');
    if (pw !== pw2) return showErr(f, 'كلمتا المرور غير متطابقتين.');
    showErr(f, '');
    busy($('button[type=submit]', f), async () => {
      try {
        const { user } = await createUserWithEmailAndPassword(auth, email, pw);
        // The name and the verification email are best effort: the account exists either way.
        try { await updateProfile(user, { displayName: name }); } catch (e) { console.warn(e); }
        try { await sendEmailVerification(user, actionSettings()); } catch (e) { console.warn(e); }
        sessionStorage.setItem('cw-sent', '1');
        // onAuthStateChanged fired before the name was saved: draw the verify screen again.
        document.dispatchEvent(new CustomEvent('cw-auth-refresh'));
      } catch (e) { showErr(f, errText(e)); }
    });
  });
}

export function viewForgot(root) {
  root.innerHTML = shell(`
  <form class="card auth" id="f-fp" novalidate>
    <h1>نسيت كلمة المرور</h1>
    <p class="hint">يصل على البريد رابط لاختيار كلمة مرور جديدة.</p>
    <label for="fp-email">البريد</label>
    <input id="fp-email" name="email" type="email" dir="ltr" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false">
    <p class="err" role="alert" tabindex="-1" hidden></p>
    <p class="ok" role="status" hidden></p>
    <button class="btn" type="submit">إرسال الرابط</button>
    <div class="links"><a href="#signin">رجوع لتسجيل الدخول</a></div>
  </form>`);
  const f = $('#f-fp', root);
  f.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const email = cleanEmail(f.email.value);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showErr(f, 'البريد غير صحيح.');
    showErr(f, '');
    busy($('button[type=submit]', f), async () => {
      try {
        await sendPasswordResetEmail(auth, email, actionSettings());
        const ok = $('.ok', f);
        ok.textContent = 'تم الإرسال إذا كان البريد مسجّلاً. الرسالة قد تكون في Spam.';
        ok.hidden = false;
      } catch (e) { showErr(f, errText(e)); }
    });
  });
}

export function viewVerify(root, user) {
  const sent = sessionStorage.getItem('cw-sent');
  root.innerHTML = shell(`
  <div class="card auth">
    <h1>تفعيل البريد</h1>
    <p>${sent ? 'تم إرسال رابط التفعيل إلى' : 'الحساب يحتاج تفعيل البريد. رابط التفعيل يصل إلى'}
      <b dir="ltr" class="mail">${esc(user.email)}</b></p>
    <p class="hint">بعد الضغط على الرابط في الرسالة، الرجوع هنا والضغط على «تم التفعيل». إذا لم تظهر الرسالة: مجلد Spam.</p>
    <p class="err" role="alert" tabindex="-1" hidden></p>
    <button class="btn" id="v-done" type="button">تم التفعيل</button>
    <button class="btn ghost" id="v-send" type="button">${sent ? 'إعادة إرسال الرابط' : 'إرسال رابط التفعيل'}</button>
    <div class="links"><button class="link" id="v-out" type="button">خروج</button></div>
  </div>`);
  const card = $('.card', root);
  $('#v-done', root).addEventListener('click', (ev) => busy(ev.currentTarget, async () => {
    try {
      await reload(user);
      if (auth.currentUser?.emailVerified) {
        await auth.currentUser.getIdToken(true); // fresh token carries email_verified
        document.dispatchEvent(new CustomEvent('cw-auth-refresh'));
      } else {
        showErr(card, 'البريد لم يُفعّل بعد. الضغط على الرابط في الرسالة أولاً.');
      }
    } catch (e) { showErr(card, errText(e)); }
  }));
  $('#v-send', root).addEventListener('click', (ev) => busy(ev.currentTarget, async () => {
    try {
      await sendEmailVerification(user, actionSettings());
      sessionStorage.setItem('cw-sent', '1');
      toast('تم إرسال الرابط', 'ok');
      showErr(card, '');
    } catch (e) { showErr(card, errText(e)); }
  }));
  $('#v-out', root).addEventListener('click', () => signOut(auth));
}
