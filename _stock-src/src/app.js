// Signed-in app: role check, live data, tabs and routing.
import { signOut } from 'firebase/auth';
import { auth } from './fb.js';
import { S, onChange, startData, stopData, detectRole, ready, isPartner, importSeed, saveConfig } from './data.js';
import { TO_FIX } from './const.js';
import { $, esc, toast, errText } from './ui.js';
import { viewStock } from './v_stock.js';
import { viewHistory, viewRecord, canEdit } from './v_history.js';
import { viewReports } from './v_reports.js';
import { viewMore, viewLog, viewUsers, viewSettings } from './v_more.js';
import { formSale, formMove, formCount, formPurchase, formBank } from './v_forms.js';

let root = null, off = null, formOpen = '', started = false, migrated = false;

// Small one-time updates to the settings when the app gains a feature (done by the first partner who opens it).
function migrate() {
  if (migrated || !isPartner() || !S.cfg || !ready()) return;
  migrated = true;
  const places = S.cfg.places || [];
  if (!places.some((p) => p.name === TO_FIX)) {
    const i = places.findIndex((p) => p.name === 'التصوير');
    const next = [...places];
    next.splice(i >= 0 ? i + 1 : next.length, 0, { name: TO_FIX, kind: 'stock', note: 'Needs fixing' });
    saveConfig('main', { ...S.cfg, places: next }, 'إضافة مكان جديد: يحتاج إصلاح').done.catch((e) => console.error(e));
  }
}

const brand = (sub) => `<header class="brand"><img src="mark.png" width="96" height="56" alt=""><div><b>Cloudy Wool</b><span>${sub}</span></div></header>`;

export async function startApp(rootEl, user) {
  root = rootEl;
  started = true;
  root.innerHTML = brand('نظام المخزون') + '<p class="loading">جاري التحميل…</p>';
  try {
    const t = await user.getIdTokenResult();
    if (!t.claims.email_verified) await user.getIdToken(true);
  } catch (e) { /* offline: keep going with the cached session */ }
  let role;
  try { role = await detectRole(user); }
  catch (e) {
    if (!started) return;
    root.innerHTML = brand('نظام المخزون') + `<div class="card"><p>تعذّر الاتصال. ${esc(errText(e))}</p><button class="btn" id="retry" type="button">المحاولة مرة ثانية</button></div>`;
    $('#retry', root).addEventListener('click', () => startApp(rootEl, user));
    return;
  }
  if (!started) return;
  if (!role) {
    root.innerHTML = brand('نظام المخزون') + `<div class="card auth"><h1>الحساب غير مضاف</h1>
      <p>تم تسجيل الدخول بالبريد <b dir="ltr" class="mail">${esc(user.email)}</b>، لكن هذا البريد غير مضاف للنظام.</p>
      <p class="hint">إضافة البريد تكون من أحد الشركاء.</p>
      <button class="btn ghost" id="out" type="button">خروج</button></div>`;
    $('#out', root).addEventListener('click', () => signOut(auth));
    return;
  }
  root.innerHTML = `
    <header class="top"><img src="mark.png" alt="" width="40" height="24"><b id="title">المخزون</b><span id="net" class="net" hidden></span></header>
    <main id="view" class="view"></main>
    <nav class="tabbar" aria-label="الأقسام">
      <a href="#stock" data-t="stock"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l9-5 9 5v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M8 20v-7h8v7"/></svg><span>المخزون</span></a>
      <a href="#history" data-t="history"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".6"/><circle cx="4" cy="12" r=".6"/><circle cx="4" cy="18" r=".6"/></svg><span>السجل</span></a>
      <button type="button" class="plus" id="plus" aria-label="إضافة"><i>+</i></button>
      ${role === 'partner' ? '<a href="#reports" data-t="reports"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg><span>التقارير</span></a>' : ''}
      <a href="#more" data-t="more"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg><span>المزيد</span></a>
    </nav>
    <div class="sheet" id="sheet" hidden>
      <div class="sheet-bg" data-close></div>
      <div class="sheet-card" role="dialog" aria-label="إضافة">
        <a href="#new/sale" data-close><b>بيع</b><small>شال أو أكثر، سلة أو أوفلاين</small></a>
        <a href="#new/move" data-close><b>نقل أو إخراج</b><small>لخياط، للتصوير، هدية، تالف…</small></a>
        <a href="#new/count" data-close><b>جرد</b><small>العدد الفعلي في مكان</small></a>
        ${role === 'partner' ? '<a href="#new/purchase" data-close><b>شراء أو مصروف</b><small>يدخل المخزون والحسابات</small></a>' : ''}
        <button type="button" class="btn ghost" data-close>إلغاء</button>
      </div>
    </div>`;
  // height of the top bar, so table headers can stick right under it
  const setTopH = () => { const t = $('.top', root); if (t) document.documentElement.style.setProperty('--topH', t.getBoundingClientRect().height + 'px'); };
  setTopH(); window.addEventListener('resize', setTopH);
  $('#plus', root).addEventListener('click', () => { $('#sheet', root).hidden = false; });
  $('#sheet', root).addEventListener('click', (e) => { if (e.target.closest('[data-close]')) $('#sheet', root).hidden = true; });
  startData(user, role);
  off = onChange(onData);
  window.addEventListener('hashchange', route);
  route();
  // for the one-time import from the workbook (run from the browser console by a partner)
  window.cwImport = (seed, force) => {
    if (!force && (S.cfg || S.moves.length || S.purchases.length)) return Promise.reject(new Error('already has data'));
    return importSeed(seed);
  };
}

export function stopApp() {
  started = false;
  migrated = false;
  if (off) { off(); off = null; }
  window.removeEventListener('hashchange', route);
  stopData();
  formOpen = '';
}

function parse() {
  const h = location.hash.replace(/^#/, '') || 'stock';
  const [path, qs] = h.split('?');
  return { parts: path.split('/'), params: new URLSearchParams(qs || '') };
}

const TITLES = { stock: 'المخزون', history: 'السجل', reports: 'التقارير', more: 'المزيد' };

function route() {
  if (!root || !$('#view', root)) return;
  const main = $('#view', root);
  const { parts, params } = parse();
  const [a, b, c] = parts;
  const tab = ['stock', 'history', 'reports', 'more'].includes(a) ? a : a === 'rec' ? 'history' : a === 'more' ? 'more' : '';
  root.querySelectorAll('.tabbar [data-t]').forEach((el) => el.classList.toggle('on', el.dataset.t === tab));
  $('#title', root).textContent = TITLES[tab] || '';
  formOpen = '';
  delete main.dataset.wait;
  if (!ready()) { main.dataset.wait = '1'; main.innerHTML = '<p class="loading">جاري تحميل البيانات…</p>'; return; }
  if (!S.cfg) {
    main.dataset.wait = '1';
    main.innerHTML = `<div class="card"><h2>البيانات غير جاهزة بعد</h2><p class="hint">${isPartner() ? 'بيانات ملف الإكسل لم تُستورد بعد.' : 'النظام قيد التجهيز، ويظهر المخزون هنا عند الجاهزية.'}</p></div>`;
    return;
  }
  if (a === 'reports' && !isPartner()) { location.hash = '#stock'; return; }
  window.scrollTo(0, 0);
  try {
    if (a === 'new' || a === 'edit') {
      const rec = a === 'edit' ? (S[b] || []).find((x) => x.id === c) : null;
      if (a === 'edit' && (!rec || !canEdit(b, rec))) { location.hash = '#history'; return; }
      const kind = a === 'new' ? b : { sales: 'sale', moves: 'move', counts: 'count', purchases: 'purchase', bank: 'bank' }[b];
      if ((kind === 'purchase' || kind === 'bank') && !isPartner()) { location.hash = '#stock'; return; }
      formOpen = a + '/' + b + '/' + (c || '');
      $('#title', root).textContent = '';
      ({ sale: formSale, move: formMove, count: formCount, purchase: formPurchase, bank: formBank })[kind](main, rec);
      return;
    }
    renderPassive(main, a, b, c, params);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card"><p>حصل خطأ في العرض.</p><p class="muted small" dir="ltr">${esc(e.message)}</p></div>`;
  }
}

function renderPassive(main, a, b, c, params) {
  if (a === 'history') return viewHistory(main, params);
  if (a === 'rec') return viewRecord(main, b, c);
  if (a === 'reports') return viewReports(main);
  if (a === 'more' && b === 'log' && isPartner()) return viewLog(main);
  if (a === 'more' && b === 'users' && isPartner()) return viewUsers(main);
  if (a === 'more' && b === 'settings' && isPartner()) return viewSettings(main);
  if (a === 'more') return viewMore(main);
  return viewStock(main);
}

function onData(what) {
  const net = $('#net', root);
  if (net) {
    const off = !S.online, pend = S.pending > 0 || S.pendingWrites;
    net.hidden = !off && !pend;
    net.textContent = off ? 'بدون اتصال' : 'يحفظ…';
    net.className = 'net ' + (off ? 'off' : 'sync');
  }
  if (what === 'net' || what === 'pending') return;
  migrate();
  if (formOpen) return; // keep what is being typed
  if (!ready()) return;
  const main = $('#view', root);
  if (!main) return;
  const { parts, params } = parse();
  const [a, b, c] = parts;
  if (a === 'new' || a === 'edit') return;
  if (main.dataset.wait || !main.children.length) { route(); return; }
  const y = window.scrollY;
  // settings forms: don't redraw under the cursor
  if (a === 'more' && (b === 'settings' || b === 'users') && main.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  try { renderPassive(main, a, b, c, params); } catch (e) { console.error(e); }
  window.scrollTo(0, y);
}
