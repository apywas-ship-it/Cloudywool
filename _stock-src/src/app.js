// Signed-in app: role check, live data, tabs and routing.
import { auth, EMU } from './fb.js';
import { S, onChange, startData, stopData, detectRole, ready, isPartner, importSeed, hasPending, dismissFailed, signOutAndClear, writeLocks } from './data.js';
import { ledgerOf } from './model.js';
import { $, esc, errText } from './ui.js';
import { form } from './nav.js';
import { viewStock } from './v_stock.js';
import { viewHistory, viewRecord, canEdit, keepHistoryPlace } from './v_history.js';
import { viewReports } from './v_reports.js';
import { viewMore, viewLog, viewUsers, viewSettings, viewUpcoming } from './v_more.js';
import { viewBom, bomReset } from './v_bom.js';
import { formSale, formMove, formCount, formPurchase, formBank, formUpcoming, formSettle } from './v_forms.js';
import { viewItem } from './v_item.js';

let root = null, off = null, formOpen = '', started = false;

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
    root.innerHTML = brand('نظام المخزون') + `<div class="card"><p>تعذّر الاتصال. ${esc(errText(e))}</p><button class="btn" id="retry" type="button">إعادة المحاولة</button></div>`;
    $('#retry', root).addEventListener('click', () => startApp(rootEl, user));
    return;
  }
  if (!started) return;
  if (!role) {
    root.innerHTML = brand('نظام المخزون') + `<div class="card auth"><h1>الحساب غير مضاف</h1>
      <p>تم تسجيل الدخول بالبريد <b dir="ltr" class="mail">${esc(user.email)}</b>، لكن هذا البريد غير مضاف للنظام.</p>
      <p class="hint">إضافة البريد تكون من أحد الشركاء.</p>
      <button class="btn ghost" id="out" type="button">خروج</button></div>`;
    $('#out', root).addEventListener('click', () => signOutAndClear());
    return;
  }
  root.innerHTML = `
    <header class="top"><img src="mark.png" alt="" width="40" height="24"><b id="title">المخزون</b><span id="net" class="net" hidden></span></header>
    <div id="fails"></div>
    <main id="view" class="view"></main>
    <nav class="tabbar" aria-label="الأقسام">
      <a href="#stock" data-t="stock"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l9-5 9 5v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M8 20v-7h8v7"/></svg><span>المخزون</span></a>
      <a href="#history" data-t="history"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".6"/><circle cx="4" cy="12" r=".6"/><circle cx="4" cy="18" r=".6"/></svg><span>السجل</span></a>
      <button type="button" class="plus" id="plus" aria-label="إضافة"><i>+</i></button>
      ${role === 'partner' ? '<a href="#reports" data-t="reports"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg><span>التقارير</span></a>' : ''}
      <a href="#more" data-t="more"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg><span>المزيد</span></a>
      ${role === 'partner' ? '' : '<span class="tb-gap" aria-hidden="true"></span>'}
    </nav>
    <div class="sheet" id="sheet" hidden>
      <div class="sheet-bg" data-close></div>
      <div class="sheet-card" role="dialog" aria-label="إضافة">
        <a href="#new/sale" data-close><b>بيع</b><small>شال أو أكثر، من أي قناة</small></a>
        <a href="#new/move" data-close><b>نقل أو إخراج</b><small>لخياط، للتصوير، هدية، تالف… عدة ألوان مرة واحدة</small></a>
        <a href="#new/count" data-close><b>جرد</b><small>العدد الفعلي في مكان</small></a>
        ${role === 'partner' ? '<a href="#new/purchase" data-close><b>شراء أو مصروف</b><small>يدخل المخزون والحسابات</small></a>' : ''}
        ${role === 'partner' ? '<a href="#new/upcoming" data-close><b>دفعة قادمة</b><small>تُسجَّل الآن، وعند الدفع تُغلق بضغطة</small></a>' : ''}
        <button type="button" class="btn ghost" data-close>إلغاء</button>
      </div>
    </div>`;
  // height of the top bar, so table headers can stick right under it
  const setTopH = () => { const t = $('.top', root); if (t) document.documentElement.style.setProperty('--topH', t.getBoundingClientRect().height + 'px'); };
  setTopH(); window.addEventListener('resize', setTopH);
  $('#plus', root).addEventListener('click', () => { $('#sheet', root).hidden = false; });
  $('#sheet', root).addEventListener('click', (e) => { if (e.target.closest('[data-close]')) $('#sheet', root).hidden = true; });
  // typing in a form marks it as unsaved
  const mark = (e) => { if (formOpen && e.target.closest('form')) form.dirty = true; };
  $('#view', root).addEventListener('input', mark);
  $('#view', root).addEventListener('change', mark);
  startData(user, role);
  off = onChange(onData);
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', guardUnload);
  route();
  drawFails();
  // loading the workbook into the empty local test copy (emulator only)
  if (EMU) {
    window.cwImport = (seed, force) => {
      if (!force && (S.cfg || S.moves.length || S.purchases.length)) return Promise.reject(new Error('already has data'));
      return importSeed(seed);
    };
  }
}

function guardUnload(e) {
  if (formOpen && form.dirty) { e.preventDefault(); e.returnValue = ''; }
}

export function stopApp() {
  started = false;
  clearTimeout(lockTimer);
  if (off) { off(); off = null; }
  window.removeEventListener('hashchange', route);
  window.removeEventListener('beforeunload', guardUnload);
  stopData();
  formOpen = '';
  form.dirty = false;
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
  // leaving a form with unsaved typing: ask first, and stay if asked to
  const here = a + '/' + b + '/' + (c || '');
  if (formOpen && formOpen !== here && form.dirty) {
    if (!confirm('تجاهل البيانات المُدخلة؟')) { history.pushState(null, '', '#' + formOpen.replace(/\/$/, '')); return; }
  }
  form.dirty = false;
  keepHistoryPlace(a);
  const tab = ['stock', 'history', 'reports', 'more'].includes(a) ? a : a === 'rec' ? 'history' : a === 'upcoming' ? 'more' : a === 'item' ? 'stock' : '';
  root.querySelectorAll('.tabbar [data-t]').forEach((el) => el.classList.toggle('on', el.dataset.t === tab));
  $('#title', root).textContent = TITLES[tab] || '';
  formOpen = '';
  root.classList.remove('in-form');
  delete main.dataset.wait;
  if (!ready()) { main.dataset.wait = '1'; main.innerHTML = '<p class="loading">جاري تحميل البيانات…</p>'; return; }
  if (!S.cfg) {
    main.dataset.wait = '1';
    main.innerHTML = `<div class="card"><h2>البيانات غير جاهزة بعد</h2><p class="hint">${isPartner() ? 'بيانات ملف الإكسل لم تُستورد بعد.' : 'النظام قيد التجهيز، ويظهر المخزون هنا عند الجاهزية.'}</p></div>`;
    return;
  }
  if ((a === 'reports' || a === 'upcoming') && !isPartner()) { location.hash = '#stock'; return; }
  window.scrollTo(0, 0);
  try {
    if (a === 'new' || a === 'edit') {
      const rec = a === 'edit' ? (S[b] || []).find((x) => x.id === c) : null;
      if (a === 'edit' && (!rec || !canEdit(b, rec))) { location.hash = '#history'; return; }
      let kind = a === 'new' ? b : { sales: 'sale', moves: 'move', counts: 'count', purchases: 'purchase', bank: 'bank', upcoming: 'upcoming' }[b];
      if (kind === 'bank' && rec?.type === 'settle') kind = 'settle'; // a settlement is changed in its own form
      const fn = ({ sale: formSale, move: formMove, count: formCount, purchase: formPurchase, bank: formBank, upcoming: formUpcoming, settle: formSettle })[kind];
      if (!fn) { location.hash = '#stock'; return; }
      if ((kind === 'purchase' || kind === 'bank' || kind === 'upcoming' || kind === 'settle') && !isPartner()) { location.hash = '#stock'; return; }
      formOpen = here;
      root.classList.add('in-form');
      $('#title', root).textContent = '';
      fn(main, rec, params);
      return;
    }
    if (a === 'more' && b === 'bom') bomReset(); // a fresh visit: the saved numbers
    renderPassive(main, a, b, c, params);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card"><p>حدث خطأ في العرض.</p><p class="muted small" dir="ltr">${esc(e.message)}</p></div>`;
  }
}

function renderPassive(main, a, b, c, params) {
  if (a === 'history') return viewHistory(main, params);
  if (a === 'rec') return viewRecord(main, b, c);
  if (a === 'reports') return viewReports(main, params);
  if (a === 'item') return viewItem(main, b, params.get('k') || '');
  if (a === 'upcoming') return viewUpcoming(main);
  if (a === 'more' && b === 'log' && isPartner()) return viewLog(main);
  if (a === 'more' && b === 'users' && isPartner()) return viewUsers(main);
  if (a === 'more' && b === 'settings' && isPartner()) return viewSettings(main);
  if (a === 'more' && b === 'bom' && isPartner()) return viewBom(main);
  if (a === 'more') return viewMore(main);
  return viewStock(main);
}

// Saves the server refused, and data that couldn't be loaded: shown until dismissed.
const LOAD_AR = { cfg: 'الإعدادات', money: 'الأسعار', moves: 'الحركات', sales: 'المبيعات', counts: 'الجرد', purchases: 'المشتريات', bank: 'البنك', upcoming: 'المدفوعات القادمة', roles: 'الصلاحيات' };
function drawFails() {
  const box = $('#fails', root);
  if (!box) return;
  const loadErr = Object.keys(S.errors || {});
  const failed = S.failed || [];
  if (!loadErr.length && !failed.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="note bad fails">
    ${loadErr.length ? `<p>تعذّر تحميل: ${loadErr.map((k) => esc(LOAD_AR[k] || k)).join('، ')}. الأرقام قد تكون ناقصة.</p>` : ''}
    ${failed.map((f) => `<p>لم يُحفظ: ${esc(f.text)} <small>(${esc(errText({ code: f.err }))})</small></p>`).join('')}
    ${failed.length ? '<button type="button" class="link" id="fails-ok">إخفاء</button>' : ''}
  </div>`;
  $('#fails-ok', box)?.addEventListener('click', () => dismissFailed());
}

// Partners' app locks the cost of anything that left stock and has no locked cost yet (a sale the helper
// recorded, for example), a moment after the data settles.
let lockTimer = 0;
const tried = new Map();
function scheduleLocks() {
  clearTimeout(lockTimer);
  lockTimer = setTimeout(lockCosts, 1500);
}
function lockCosts() {
  if (!started || !isPartner() || !ready() || !S.money?.mapStart || !S.cfg) return;
  if (hasPending()) { scheduleLocks(); return; }
  const L = ledgerOf({ cfg: S.cfg, money: S.money, purchases: S.purchases, moves: S.moves, sales: S.sales, counts: S.counts });
  const now = Date.now();
  const list = (L?.toLock || []).filter((x) => !(tried.get(x.id) > now - 60e3)).slice(0, 200);
  if (!list.length) return;
  for (const x of list) tried.set(x.id, now);
  writeLocks(list).done.catch((e) => console.error('locks', e));
}

function onData(what) {
  const net = $('#net', root);
  if (net) {
    const offline = !S.online, pend = hasPending();
    net.hidden = !offline && !pend;
    net.textContent = offline ? 'بدون اتصال' : 'جارٍ الحفظ…';
    net.className = 'net ' + (offline ? 'off' : 'sync');
  }
  drawFails();
  if (what === 'net' || what === 'pending' || what === 'failed') return;
  scheduleLocks();
  if (formOpen) return; // keep what is being typed
  if (!ready()) return;
  const main = $('#view', root);
  if (!main) return;
  // still showing "loading": draw the screen now that the data is here (forms too)
  if (main.dataset.wait || !main.children.length) { route(); return; }
  const { parts, params } = parse();
  const [a, b, c] = parts;
  if (a === 'new' || a === 'edit') return;
  const y = window.scrollY;
  // settings forms: don't redraw under the cursor
  if (((a === 'more' && ['settings', 'users', 'bom'].includes(b)) || (a === 'reports' && params.get('t') === 'proj')) && main.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  if (a === 'more' && b === 'log') return; // read once when opened
  try { renderPassive(main, a, b, c, params); } catch (e) { console.error(e); }
  window.scrollTo(0, y);
}
