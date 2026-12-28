// Entry: decides which screen to show from the sign-in state.
import { onAuthStateChanged, signOut, reload } from 'firebase/auth';
import { auth, EMU } from './fb.js';
import { $, esc } from './ui.js';
import { viewSignIn, viewSignUp, viewForgot, viewVerify } from './auth.js';
import { startApp, stopApp } from './app.js';

const root = $('#app');
let current = null;

function route() {
  const user = auth.currentUser;
  if (!user) {
    stopApp();
    const h = location.hash;
    const view = h === '#signup' ? 'signup' : h === '#forgot' ? 'forgot' : 'signin';
    if (current === view) return;
    current = view;
    ({ signup: viewSignUp, forgot: viewForgot, signin: viewSignIn })[view](root);
    $('input', root)?.focus({ preventScroll: true });
    return;
  }
  if (!user.emailVerified) {
    stopApp();
    current = 'verify';
    viewVerify(root, user);
    return;
  }
  if (current !== 'app:' + user.uid) {
    current = 'app:' + user.uid;
    if (location.hash === '#signup' || location.hash === '#forgot' || location.hash === '#signin') {
      history.replaceState(null, '', location.pathname + location.search);
    }
    startApp(root, user);
  }
}

onAuthStateChanged(auth, async (user) => {
  // Someone may have verified in another tab or on the email page: refresh once.
  if (user && !user.emailVerified) {
    try { await reload(user); if (auth.currentUser?.emailVerified) await auth.currentUser.getIdToken(true); } catch (e) { /* offline */ }
  }
  current = null;
  route();
});
window.addEventListener('hashchange', () => { if (!auth.currentUser) route(); });
document.addEventListener('cw-auth-refresh', () => { current = null; route(); });

// Exposed for the sign-out buttons inside the app.
export const logout = () => signOut(auth);
export { esc };

// Keeps the app's own files on the phone, so it opens with no signal (the data has its own copy).
if ('serviceWorker' in navigator && !EMU) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.error('sw', e)));
}
