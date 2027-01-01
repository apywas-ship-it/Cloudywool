// More: profile, backup, Excel export, settings, users, change log, sign out.
import { S, isPartner, saveConfig, setRole, removeRole, fetchLog, fetchAllLog, backupData, signOutAndClear } from './data.js';
import * as M from './model.js';
import { $, esc, fmtN, fmtSAR, fmtDate, fmtWhen, dayOf, today, num, toast, errText, busy } from './ui.js';
import { ALL_COLOURS, KIND_AR, itemAr, typeAr, payerAr, placeAr, swatch, sortColours, nameOf, nameOfEmail } from './const.js';
import { buildXlsx, download } from './xlsx.js';

const backupKey = () => 'cw-backup-' + (S.user ? S.user.uid : '');
const lastBackup = () => Number(localStorage.getItem(backupKey()) || 0);

export function viewMore(main) {
  const lb = lastBackup();
  const stale = isPartner() && (!lb || Date.now() - lb > 7 * 86400e3);
  main.innerHTML = `
  <section class="card">
    <h2>${esc(nameOfEmail(S.email) || S.name)}</h2>
    <p class="muted" dir="ltr" style="text-align:right">${esc(S.email)}</p>
    <p>${isPartner() ? 'الصلاحية: كاملة' : 'الصلاحية: المخزون والمبيعات والجرد'}</p>
  </section>
  ${stale ? `<div class="note warn">${lb ? `آخر نسخة احتياطية من هذا الجهاز: ${fmtDate(dayOf(lb))}.` : 'لا توجد نسخة احتياطية من هذا الجهاز بعد.'} يُفضَّل حفظ نسخة كل أسبوع.</div>` : ''}
  <nav class="menu card">
    ${isPartner() ? '<a href="#" id="backup">نسخة احتياطية كاملة (ملف JSON)</a>' : ''}
    <a href="#" id="export">تحميل كل البيانات (Excel)</a>
    ${isPartner() ? `
    <a href="#new/bank">حركة في حساب البنك</a>
    <a href="#new/settle">تسوية بين الشركاء</a>
    <a href="#upcoming">مدفوعات قادمة${(() => { const n = (S.upcoming || []).filter((u) => !u.del && u.status !== 'paid').length; return n ? ' · ' + n : ''; })()}</a>
    <a href="#more/log">سجل التغييرات</a>
    <a href="#more/bom">قائمة المواد (BOM) وتكلفة كل طلب</a>
    <a href="#more/settings">الإعدادات: الألوان والقنوات والأسعار</a>
    <a href="#more/users">المستخدمون والصلاحيات</a>` : ''}
    <a href="https://cloudywool.net/" target="_blank" rel="noopener">موقع Cloudy Wool</a>
  </nav>
  <button class="btn ghost" id="out" type="button">تسجيل الخروج</button>
  <p class="muted small center">تسجيل الخروج يحذف نسخة البيانات من هذا الجهاز.</p>`;
  $('#out', main).addEventListener('click', () => signOutAndClear());
  $('#export', main).addEventListener('click', (e) => { e.preventDefault(); exportAll(); });
  $('#backup', main)?.addEventListener('click', async (e) => {
    e.preventDefault();
    try {
      toast('جارٍ تجهيز النسخة…');
      const data = await backupData();
      const bytes = new TextEncoder().encode(JSON.stringify(data, null, 1));
      download(bytes, `Cloudy Wool backup ${today()}.json`, 'application/json');
      localStorage.setItem(backupKey(), String(Date.now()));
      toast(`تم: ${fmtN(data.moves.length + data.sales.length + data.counts.length + data.purchases.length)} سجل و${fmtN(data.log.length)} تغيير`, 'ok');
      viewMore(main);
    } catch (err) { toast(errText(err), 'bad'); }
  });
}

const tsText = (ms) => (ms ? dayOf(ms) + ' ' + new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit' }).format(new Date(ms)) : '');

export async function exportAll() {
  const cfg = S.cfg;
  const stock = M.computeStock({ cfg, moves: S.moves, sales: S.sales, counts: S.counts });
  const places = stock.places;
  const live = (a) => (a || []).filter((r) => !r.del).sort((a, b) => (a.date === b.date ? a.atMs - b.atMs : a.date < b.date ? -1 : 1));
  const cm = isPartner() && S.money ? M.valuation({ cfg, money: S.money, purchases: S.purchases, moves: S.moves, sales: S.sales, counts: S.counts }) : null;
  const scarfUnit = cm ? (cm.mode === 'map' ? (cm.scarves ? cm.parts.scarf / cm.scarves : 0) : cm.unit('raw')) : 0;
  const sheets = [];
  const stockRows = [['النوع', 'الصنف', ...places.map(placeAr), 'الكل', ...(cm ? ['تكلفة الوحدة', 'القيمة'] : [])]];
  for (const kind of ['scarf', 'supply', 'pack']) {
    const t = M.totals(stock.on[kind]);
    const keys = kind === 'scarf' ? sortColours([ALL_COLOURS, ...(cfg.colours || [])]) : (cfg.items || []).filter((i) => i.group === kind).map((i) => i.key);
    for (const k of Object.keys(t.byItem)) if (!keys.includes(k)) keys.push(k);
    for (const k of keys) {
      const per = places.map((p) => stock.on[kind][p]?.[k] || 0);
      const total = t.byItem[k] || 0;
      if (!total && per.every((n) => !n)) continue;
      const unit = cm ? (kind === 'scarf' ? scarfUnit : cm.unit(k) || 0) : 0;
      stockRows.push([KIND_AR[kind], kind === 'scarf' ? k : itemAr(k), ...per, total, ...(cm ? [M.round2(unit), M.round2(unit * total)] : [])]);
    }
  }
  sheets.push({ name: 'المخزون ' + today(), rows: stockRows });
  sheets.push({ name: 'الحركات', rows: [['التاريخ', 'النوع', 'الصنف', 'العدد', 'من', 'إلى', 'ملاحظة', 'خام', 'المصدر', 'بواسطة', 'وقت التسجيل', 'رقم السجل'],
    ...live(S.moves).flatMap((m) => M.moveLines(m).map((l) => [m.date, KIND_AR[m.kind], m.kind === 'scarf' ? l.item : itemAr(l.item), l.qty, placeAr(m.from), placeAr(m.to), m.note || '', m.raw ? 'نعم' : '', m.src === 'purchase' ? 'شراء' : m.src === 'import' ? 'الإكسل' : '', nameOf(m), tsText(m.atMs), m.id]))] });
  sheets.push({ name: 'المبيعات', rows: [['التاريخ', 'رقم الطلب', 'القناة', 'اللون', 'العدد', 'المبلغ المدفوع', 'الدفع', 'الشحن', 'العلبة', 'ورق التغليف', 'التغليف المخصوم', 'خُصم من', 'ملاحظة', 'بواسطة', 'رقم السجل'],
    ...live(S.sales).flatMap((s) => (s.lines || []).map((l, i) => [s.date, s.orderNo || '', s.channel || '', l.colour, l.qty, i ? '' : s.price || 0, i ? '' : s.payment || '', i ? '' : s.shipping || '', i ? '' : s.box ? itemAr(s.box) : '', i ? '' : s.tissue ? itemAr(s.tissue) : '',
      i ? '' : Object.entries(s.pack || {}).filter(([, n]) => n).map(([k, n]) => `${itemAr(k)} ${n}`).join('، '), i ? '' : placeAr(s.place || ''), i ? '' : s.note || '', nameOf(s), s.id]))] });
  sheets.push({ name: 'الجرد', rows: [['التاريخ', 'النوع', 'المكان', 'الصنف', 'العدد', 'ملاحظة', 'بواسطة'],
    ...live(S.counts).flatMap((c) => { const e = Object.entries(c.lines || {}); return (e.length ? e : [['—', 0]]).map(([k, n]) => [c.date, KIND_AR[c.kind], placeAr(c.place), c.kind === 'scarf' ? k : itemAr(k), n, c.note || '', nameOf(c)]); })] });
  if (isPartner()) {
    sheets.push({ name: 'المشتريات', rows: [['رقم', 'التاريخ', 'الوصف', 'ملاحظة', 'الصنف', 'الكمية', 'الاستلام في', 'الدفع من', 'النوع', 'المبلغ', 'بواسطة', 'رقم السجل'],
      ...live(S.purchases).map((p) => [p.sn || '', p.date, p.text || '', p.remarks || '', p.item ? itemAr(p.item) : '', p.qty || 0, p.place ? placeAr(p.place) : '', payerAr(p.payer), typeAr(p.type), p.amount || 0, nameOf(p), p.id])] });
    sheets.push({ name: 'البنك', rows: [['التاريخ', 'الوصف', 'الشريك', 'المبلغ', 'ملاحظة'], ...live(S.bank).map((b) => [b.date || '', b.text || '', payerAr(b.partner), b.amount || 0, b.remarks || ''])] });
    const months = ['all', ...M.months(S.sales, S.purchases, S.moves).reverse()];
    const P = months.map((m) => M.pnl({ cfg, money: S.money, purchases: S.purchases, sales: S.sales, moves: S.moves, stock, ...(m === 'all' ? {} : M.monthRange(m)) }));
    const row = (label, f) => [label, ...P.map((r) => M.round2(f(r)))];
    sheets.push({ name: 'الأرباح', rows: [['البند', ...months.map((m) => (m === 'all' ? 'من البداية' : m))],
      row('الشالات المباعة', (r) => r.pieces), row('الإيراد', (r) => r.revenue), row('تكلفة الشالات', (r) => r.scarfCost), row('التغليف', (r) => r.packUsed),
      row('رسوم البطاقة', (r) => r.fees), row('الشحن', (r) => r.ship), row('مجمل الربح', (r) => r.gross), row('حكومي', (r) => r.running.Government),
      row('المتجر', (r) => r.running.Store), row('التسويق', (r) => r.running.Marketing), row('التصوير', (r) => r.running.Photography), row('النقل', (r) => r.running.Logistic), row('أخرى', (r) => r.running.other),
      row('الهدايا والعينات', (r) => r.giftsCost), row('التالف', (r) => r.wasteCost), row('فروقات الجرد', (r) => r.countDiff || 0), row('صافي الربح', (r) => r.net), row('الإيراد', (r) => r.revenue), row('كل المدفوعات', (r) => r.cashOut), row('الإيراد ناقص المدفوعات', (r) => r.cashLeft)] });
    const pb = M.partnerBooks(S.money, S.purchases, S.bank);
    sheets.push({ name: 'الشركاء', rows: [['الشريك', 'صرف بنفسه', 'أودع في البنك', 'استلم من البنك', 'دفع لشريك', 'استلم من شريك', 'ما وضعه', 'النسبة', 'المتفق', 'المفروض', 'التسوية'],
      ...pb.rows.map((b) => [payerAr(b.key), M.round2(b.spent), M.round2(b.deposited), M.round2(b.fromBank), M.round2(b.paidPartner), M.round2(b.fromPartner), M.round2(b.put), M.round2(b.pct), b.share, M.round2(b.should), M.round2(b.settle)]),
      ['المجموع', '', '', '', '', '', M.round2(pb.total)], ['صُرف', '', '', '', '', '', M.round2(pb.spent)], ['في البنك', '', '', '', '', '', M.round2(pb.bankBalance)]] });
    sheets.push({ name: 'مدفوعات قادمة', rows: [['الوصف', 'الصنف', 'الكمية', 'النوع', 'المبلغ', 'موعد الدفع', 'الدفع من', 'الحالة', 'تاريخ الدفع'], ...(S.upcoming || []).filter((u) => !u.del).map((u) => [u.text || '', u.item ? itemAr(u.item) : '', u.qty || '', typeAr(u.type), u.amount || 0, u.date || '', u.payer ? payerAr(u.payer) : '', u.status === 'paid' ? 'مدفوعة' : 'قادمة', u.paidOn || ''])] });
    let log = [];
    try { log = await fetchAllLog(); } catch (e) { toast('تعذّر تحميل سجل التغييرات: ' + errText(e), 'bad'); }
    sheets.push({ name: 'سجل التغييرات', rows: [['الوقت (الرياض)', 'الشخص', 'العملية', 'التفاصيل'], ...log.map((l) => [tsText(l.atMs), nameOfEmail(l.by), ACT_AR[l.act] || l.act, l.text || ''])] });
  }
  download(buildXlsx(sheets), `Cloudy Wool stock ${today()}.xlsx`);
  toast('تم تجهيز الملف', 'ok');
}

const ACT_AR = { add: 'إضافة', edit: 'تعديل', del: 'حذف' };
const FIELD_AR = {
  date: 'التاريخ', price: 'المبلغ', amount: 'المبلغ', qty: 'العدد', item: 'الصنف', lines: 'الأسطر', from: 'من', to: 'إلى', payer: 'الدفع من', payment: 'الدفع',
  channel: 'القناة', note: 'ملاحظة', text: 'الوصف', place: 'المكان', status: 'الحالة', type: 'النوع', colours: 'الألوان', partners: 'الحصص', breakEven: 'سعر التعادل',
  cardFee: 'رسوم البطاقة', fees: 'رسوم الدفع', proj: 'افتراضات التوقعات', channels: 'القنوات', items: 'الأصناف', scarfLow: 'حد الشال', del: 'محذوف', shipping: 'الشحن', orderNo: 'رقم الطلب', pack: 'التغليف', box: 'العلبة',
};
const showVal = (v) => {
  const s = v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.length > 70 ? s.slice(0, 70) + '…' : s;
};
let logRows = [], logLast = null, logMore = false;
export async function viewLog(main) {
  main.innerHTML = `<div class="formhead"><a class="back" href="#more" aria-label="رجوع">→</a><h1>سجل التغييرات</h1></div><p class="loading">جاري التحميل…</p>`;
  try { const p = await fetchLog(100); logRows = p.rows; logLast = p.last; logMore = p.more; }
  catch (e) { main.innerHTML = `<div class="card"><p>${esc(errText(e))}</p></div>`; return; }
  drawLog(main);
}
function drawLog(main) {
  main.innerHTML = `<div class="formhead"><a class="back" href="#more" aria-label="رجوع">→</a><h1>سجل التغييرات</h1></div>
  <ul class="list hist">${logRows.map((l) => `<li class="logrow"><span class="act ${esc(l.act)}">${esc(ACT_AR[l.act] || l.act)}</span><div class="row-main"><b>${esc(l.text || '')}</b>
    ${l.before && Object.keys(l.before).length ? `<small class="was">قبل التغيير: ${Object.entries(l.before).map(([k, v]) => `${esc(FIELD_AR[k] || k)}: ${esc(showVal(v))}`).join(' · ')}</small>` : ''}
    <small class="who">${esc(nameOfEmail(l.by))} · ${fmtWhen(l.atMs)}</small></div></li>`).join('') || '<li class="empty">لا يوجد</li>'}</ul>
  ${logMore ? '<button class="btn ghost" id="logmore" type="button">عرض المزيد</button>' : ''}`;
  $('#logmore', main)?.addEventListener('click', async (e) => {
    await busy(e.currentTarget, async () => {
      const p = await fetchLog(100, logLast);
      logRows = logRows.concat(p.rows); logLast = p.last; logMore = p.more;
    });
    drawLog(main);
  });
}

export function viewUsers(main) {
  const extra = S.roles.filter((r) => !r.del);
  main.innerHTML = `<div class="formhead"><a class="back" href="#more" aria-label="رجوع">→</a><h1>المستخدمون</h1></div>
  <div class="card"><p>الحسابات الأربعة الأساسية (3 شركاء وحساب مساعد) مثبتة في قواعد الحماية ولا تتغير من هنا.</p>
  <p class="muted small">إنشاء الحساب من صفحة الدخول بنفس البريد، ثم تفعيله من الرابط المرسل.</p></div>
  <section class="card"><h2>حسابات إضافية</h2>
  <ul class="list">${extra.map((r) => `<li class="row"><div class="row-main"><b dir="ltr">${esc(r.id)}</b><small>${r.role === 'partner' ? 'صلاحية كاملة' : 'صلاحية المخزون'}</small></div><button class="link" data-rm="${esc(r.id)}" type="button">حذف</button></li>`).join('') || '<li class="empty">لا يوجد</li>'}</ul>
  <form id="f" class="form" novalidate>
    <label for="em">البريد</label><input id="em" name="em" type="email" dir="ltr" autocapitalize="off">
    <label for="rl">الصلاحية</label><select id="rl" name="rl"><option value="helper">صلاحية المخزون</option><option value="partner">صلاحية كاملة</option></select>
    <p class="err" hidden></p>
    <button class="btn" type="submit">إضافة</button>
  </form></section>`;
  const f = $('#f', main);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const em = f.em.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { const p = $('.err', f); p.textContent = 'البريد غير صحيح.'; p.hidden = false; return; }
    setRole(em, f.rl.value).done.then(() => toast('تمت الإضافة', 'ok')).catch(() => {});
  });
  main.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'تأكيد'; return; }
    removeRole(b.dataset.rm).done.then(() => toast('تم الحذف', 'ok')).catch(() => {});
  }));
}

export function viewSettings(main) {
  const cfg = JSON.parse(JSON.stringify(S.cfg || {})), money = JSON.parse(JSON.stringify(S.money || {}));
  const channels = cfg.channels || ['سلة', 'أوفلاين'];
  main.innerHTML = `<div class="formhead"><a class="back" href="#more" aria-label="رجوع">→</a><h1>الإعدادات</h1></div>
  <section class="card"><h2>ألوان الشالات</h2>
    <ul class="list">${sortColours(cfg.colours || []).map((c) => `<li class="row">${swatch(c)}<div class="row-main"><b>${esc(c)}</b></div><button class="link" type="button" data-rmc="${esc(c)}">إزالة</button></li>`).join('')}</ul>
    <form id="fc" class="form" novalidate>
      <div class="grid2"><div><label for="c1">لون الشال</label><input id="c1" name="c1" placeholder="مثلاً: عودي" maxlength="25"></div><div><label for="c2">لون النقشة</label><input id="c2" name="c2" placeholder="مثلاً: أحمر ناري" maxlength="25"></div></div>
      <button class="btn slim" type="submit">إضافة اللون</button>
    </form>
    <p class="muted small">الإزالة تُخفي اللون من القوائم فقط، ولا تغيّر أي سجل.</p>
  </section>
  <section class="card"><h2>قنوات البيع</h2>
    <ul class="list">${channels.map((c) => `<li class="row"><div class="row-main"><b>${esc(c)}</b></div>${channels.length > 1 ? `<button class="link" type="button" data-rmch="${esc(c)}">إزالة</button>` : ''}</li>`).join('')}</ul>
    <form id="fch" class="form" novalidate>
      <label for="ch">قناة جديدة</label><input id="ch" name="ch" placeholder="مثلاً: انستقرام" maxlength="25">
      <button class="btn slim" type="submit">إضافة القناة</button>
    </form>
  </section>
  <form id="fs" class="card form" novalidate>
    <h2>الحدود والأسعار</h2>
    <label for="lowScarf">تنبيه «قليل» للشال عند</label><input id="lowScarf" name="lowScarf" inputmode="numeric" dir="ltr" value="${esc(cfg.scarfLow ?? 1)}">
    ${(cfg.items || []).filter((i) => i.group !== 'cost').map((i) => `<label for="low-${esc(i.key)}">تنبيه «قليل»: ${esc(itemAr(i.key))}</label><input id="low-${esc(i.key)}" data-low="${esc(i.key)}" inputmode="numeric" dir="ltr" value="${esc(i.low ?? 0)}">`).join('')}
    <p class="muted small">الطقطق والجلد وNFC لكل شال، وتغليف الطلب: في <a href="#more/bom">قائمة المواد (BOM)</a>.</p>
    <label for="be">سعر البيع لحساب نقطة التعادل</label><input id="be" name="be" inputmode="decimal" dir="ltr" value="${esc(money.breakEven ?? 199)}">
    <h3>رسوم الدفع لكل طلب</h3>
    ${CARDS.map((m) => { const r = M.feeRule(money, m) || { fixed: 0, rate: 0 }; return `<div class="grid2"><div><label for="fx-${m}">${m}: ثابت (ر.س)</label><input id="fx-${m}" data-fx="${m}" inputmode="decimal" dir="ltr" value="${esc(M.round2(r.fixed))}"></div><div><label for="fr-${m}">${m}: نسبة (%)</label><input id="fr-${m}" data-fr="${m}" inputmode="decimal" dir="ltr" value="${esc(M.round2(r.rate * 100))}"></div></div>`; }).join('')}
    ${(money.partners || []).map((p, i) => `<label for="sh${i}">حصة ${esc(payerAr(p.key))} (%)</label><input id="sh${i}" data-share="${i}" inputmode="decimal" dir="ltr" value="${esc(M.round2((p.share || 0) * 100))}">`).join('')}
    <p class="err" hidden></p>
    <button class="btn" type="submit">حفظ</button>
  </form>`;
  $('#fc', main).addEventListener('submit', (e) => {
    e.preventDefault();
    const a = e.target.c1.value.trim(), b = e.target.c2.value.trim();
    if (!a) return;
    const tag = b ? `${a} / ${b}` : a;
    if ((S.cfg.colours || []).includes(tag)) { toast('اللون موجود', 'bad'); return; }
    saveConfig('main', { colours: [...(S.cfg.colours || []), tag] }, 'إضافة لون: ' + tag).done.then(() => { toast('تمت الإضافة', 'ok'); viewSettings(main); }).catch(() => {});
  });
  main.querySelectorAll('[data-rmc]').forEach((b) => b.addEventListener('click', () => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'تأكيد'; return; }
    const tag = b.dataset.rmc;
    saveConfig('main', { colours: (S.cfg.colours || []).filter((c) => c !== tag) }, 'إزالة لون من القائمة: ' + tag).done.then(() => { toast('تمت الإزالة', 'ok'); viewSettings(main); }).catch(() => {});
  }));
  $('#fch', main).addEventListener('submit', (e) => {
    e.preventDefault();
    const c = e.target.ch.value.trim();
    if (!c) return;
    if (channels.includes(c)) { toast('القناة موجودة', 'bad'); return; }
    saveConfig('main', { channels: [...channels, c] }, 'إضافة قناة بيع: ' + c).done.then(() => { toast('تمت الإضافة', 'ok'); viewSettings(main); }).catch(() => {});
  });
  main.querySelectorAll('[data-rmch]').forEach((b) => b.addEventListener('click', () => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'تأكيد'; return; }
    const c = b.dataset.rmch;
    saveConfig('main', { channels: channels.filter((x) => x !== c) }, 'إزالة قناة بيع: ' + c).done.then(() => { toast('تمت الإزالة', 'ok'); viewSettings(main); }).catch(() => {});
  }));
  $('#fs', main).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target, err = $('.err', f);
    const bad = (m) => { err.textContent = m; err.hidden = false; };
    const lowScarf = num(f.lowScarf.value), be = num(f.be.value);
    const fees = Object.fromEntries(CARDS.map((m) => [m, { fixed: num($(`[data-fx="${m}"]`, f).value), rate: num($(`[data-fr="${m}"]`, f).value) / 100 }]));
    if (![lowScarf, be].every(Number.isFinite) || Object.values(fees).some((x) => !Number.isFinite(x.fixed) || !Number.isFinite(x.rate) || x.fixed < 0 || x.rate < 0 || x.rate >= 1)) return bad('أرقام غير صحيحة.');
    if (fee < 0 || fee > 20) return bad('رسوم البطاقة بين 0 و20%.');
    const c2 = JSON.parse(JSON.stringify(S.cfg));
    c2.scarfLow = lowScarf;
    for (const inp of f.querySelectorAll('[data-low]')) { const it = c2.items.find((i) => i.key === inp.dataset.low); if (it) it.low = num(inp.value) || 0; }
    const m2 = JSON.parse(JSON.stringify(S.money || {}));
    m2.breakEven = be; m2.fees = fees;
    const shares = [...f.querySelectorAll('[data-share]')].map((i) => num(i.value) / 100);
    if (shares.length) {
      if (shares.some((x) => !Number.isFinite(x)) || Math.abs(shares.reduce((a, x) => a + x, 0) - 1) > 0.001) return bad('مجموع الحصص يجب أن يساوي 100%.');
      shares.forEach((x, i) => { m2.partners[i].share = x; });
    }
    busy(f.querySelector('button[type=submit]'), async () => {
      try {
        await Promise.all([
          saveConfig('main', { scarfLow: c2.scarfLow, items: c2.items }, 'تعديل الإعدادات').done,
          saveConfig('money', { breakEven: m2.breakEven, fees: m2.fees, partners: m2.partners }, 'تعديل الأسعار والرسوم والحصص').done,
        ]);
        toast('تم الحفظ', 'ok');
      } catch (err2) { bad(errText(err2)); }
    });
  });
}

// card methods with a fee per order (fixed + rate); cash and transfers have none
const CARDS = ['مدى', 'فيزا'];

// ---------------------------------------------------------------- upcoming payments (partners)
export function viewUpcoming(main) {
  const all = (S.upcoming || []).filter((u) => !u.del);
  const open = all.filter((u) => u.status !== 'paid').sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.sn || 0) - (b.sn || 0));
  const paid = all.filter((u) => u.status === 'paid').sort((a, b) => String(b.paidOn || '').localeCompare(String(a.paidOn || '')));
  const total = open.reduce((a, u) => a + (Number(u.amount) || 0), 0);
  const t = today();
  const row = (u) => {
    const late = u.date && u.date < t;
    const meta = [u.item ? itemAr(u.item) + (u.qty ? ' ×' + fmtN(u.qty) : '') : '', u.type ? typeAr(u.type) : '', u.payer ? 'من ' + payerAr(u.payer) : '', u.date ? (late ? 'متأخرة · ' : 'موعدها ') + fmtDate(u.date) : ''].filter(Boolean).join(' · ');
    return `<li class="row up${late ? ' late' : ''}"><a class="row-main" href="#edit/upcoming/${esc(u.id)}"><b>${esc(u.text || '—')}</b>${meta ? `<small>${esc(meta)}</small>` : ''}</a>`
      + `<span class="amt">${u.amount ? fmtSAR(u.amount) : '—'}</span><a class="btn slim" href="#new/purchase?up=${esc(u.id)}">تم الدفع</a></li>`;
  };
  main.innerHTML = `<div class="formhead"><a class="back" href="#more" aria-label="رجوع">→</a><h1>مدفوعات قادمة</h1></div>
  <section class="card">
    <p class="up-total">المتبقي: <b>${fmtSAR(total)}</b> · ${fmtN(open.length)} ${open.length === 1 ? 'دفعة' : 'دفعات'}</p>
    <a class="btn slim" href="#new/upcoming">إضافة دفعة قادمة</a>
    ${open.length ? `<ul class="list up-list">${open.map(row).join('')}</ul>` : '<p class="muted">لا توجد مدفوعات قادمة.</p>'}
    <p class="muted small">«تم الدفع» يفتح المصروف جاهزاً من الدفعة، وعند حفظه تُغلق الدفعة.</p>
  </section>
  ${paid.length ? `<section class="card"><h2>المدفوعة</h2><ul class="list">${paid.map((u) => `<li class="row"><a class="row-main" href="${u.pid ? '#rec/purchases/' + esc(u.pid) : '#edit/upcoming/' + esc(u.id)}"><b>${esc(u.text || '—')}</b><small>${u.paidOn ? 'دُفعت ' + esc(fmtDate(u.paidOn)) : 'مدفوعة'}</small></a><span class="amt">${u.amount ? fmtSAR(u.amount) : '—'}</span></li>`).join('')}</ul></section>` : ''}`;
}
