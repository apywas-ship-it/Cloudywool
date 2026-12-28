// More: profile, Excel export, settings, users, activity log, sign out.
import { signOut, updateProfile } from 'firebase/auth';
import { auth } from './fb.js';
import { S, isPartner, saveConfig, setRole, removeRole } from './data.js';
import * as M from './model.js';
import { $, esc, fmtN, fmtSAR, fmtDate, fmtWhen, today, num, toast, errText, busy } from './ui.js';
import { ALL_COLOURS, KIND_AR, itemAr, typeAr, payerAr, swatch, sortColours } from './const.js';
import { buildXlsx, download } from './xlsx.js';

export function viewMore(main) {
  main.innerHTML = `
  <section class="card">
    <h2>${esc(S.name)}</h2>
    <p class="muted" dir="ltr" style="text-align:right">${esc(S.email)}</p>
    <p>${isPartner() ? 'شريك: كل الصلاحيات' : 'مساعد: المخزون والحركات والجرد والمبيعات'}</p>
    <button class="btn ghost slim" id="rename" type="button">تغيير الاسم</button>
  </section>
  <nav class="menu card">
    <a href="#" id="export">تحميل كل البيانات (Excel)</a>
    ${isPartner() ? `
    <a href="#new/bank">حركة في حساب البنك</a>
    <a href="#more/log">سجل التغييرات (مين سوّى إيش)</a>
    <a href="#more/settings">الإعدادات: الألوان والأسعار والحدود</a>
    <a href="#more/users">المستخدمون والصلاحيات</a>` : ''}
    <a href="https://cloudywool.net/" target="_blank" rel="noopener">موقع Cloudy Wool</a>
  </nav>
  <button class="btn ghost" id="out" type="button">تسجيل الخروج</button>
  <p class="muted small center">نظام مخزون Cloudy Wool</p>`;
  $('#out', main).addEventListener('click', () => signOut(auth));
  $('#export', main).addEventListener('click', (e) => { e.preventDefault(); exportAll(); });
  $('#rename', main).addEventListener('click', async () => {
    const n = prompt('الاسم', S.name);
    if (!n || !n.trim()) return;
    try { await updateProfile(auth.currentUser, { displayName: n.trim() }); S.name = n.trim(); toast('تم', 'ok'); viewMore(main); }
    catch (err) { toast(errText(err), 'bad'); }
  });
}

export function exportAll() {
  const cfg = S.cfg;
  const stock = M.computeStock({ cfg, moves: S.moves, sales: S.sales, counts: S.counts });
  const places = stock.places;
  const live = (a) => (a || []).filter((r) => !r.del).sort((a, b) => (a.date === b.date ? a.atMs - b.atMs : a.date < b.date ? -1 : 1));
  const cm = isPartner() && S.money ? M.costModel(S.money, S.purchases) : null;
  const sheets = [];
  const stockRows = [['النوع', 'الصنف', ...places, 'الكل', ...(cm ? ['تكلفة الوحدة', 'القيمة'] : [])]];
  for (const kind of ['scarf', 'supply', 'pack']) {
    const t = M.totals(stock.on[kind]);
    const keys = kind === 'scarf' ? sortColours([ALL_COLOURS, ...(cfg.colours || [])]) : (cfg.items || []).filter((i) => i.group === kind).map((i) => i.key);
    for (const k of Object.keys(t.byItem)) if (!keys.includes(k)) keys.push(k);
    for (const k of keys) {
      const per = places.map((p) => stock.on[kind][p]?.[k] || 0);
      const total = t.byItem[k] || 0;
      if (!total && per.every((n) => !n)) continue;
      const unit = cm ? (kind === 'scarf' ? cm.scarf : cm.u[k] || 0) : 0;
      stockRows.push([KIND_AR[kind], kind === 'scarf' ? k : itemAr(k), ...per, total, ...(cm ? [M.round2(unit), M.round2(unit * total)] : [])]);
    }
  }
  sheets.push({ name: 'المخزون ' + today(), rows: stockRows });
  sheets.push({ name: 'الحركات', rows: [['التاريخ', 'النوع', 'الصنف', 'العدد', 'من', 'إلى', 'ملاحظة', 'خام', 'المصدر', 'سجّله'],
    ...live(S.moves).map((m) => [m.date, KIND_AR[m.kind], m.kind === 'scarf' ? m.item : itemAr(m.item), m.qty, m.from, m.to, m.note || '', m.raw ? 'نعم' : '', m.src === 'purchase' ? 'شراء' : m.src === 'import' ? 'الإكسل' : '', m.byName || m.by])] });
  sheets.push({ name: 'المبيعات', rows: [['التاريخ', 'رقم الطلب', 'القناة', 'اللون', 'العدد', 'المبلغ المدفوع', 'الدفع', 'الشحن', 'العلبة', 'ورق التغليف', 'ملاحظة', 'سجّله'],
    ...live(S.sales).flatMap((s) => (s.lines || []).map((l, i) => [s.date, s.orderNo || '', s.channel || '', l.colour, l.qty, i ? '' : s.price || 0, i ? '' : s.payment || '', i ? '' : s.shipping || '', i ? '' : s.box ? itemAr(s.box) : '', i ? '' : s.tissue ? itemAr(s.tissue) : '', i ? '' : s.note || '', s.byName || s.by]))] });
  sheets.push({ name: 'الجرد', rows: [['التاريخ', 'النوع', 'المكان', 'الصنف', 'العدد', 'ملاحظة', 'سجّله'],
    ...live(S.counts).flatMap((c) => { const e = Object.entries(c.lines || {}); return (e.length ? e : [['—', 0]]).map(([k, n]) => [c.date, KIND_AR[c.kind], c.place, c.kind === 'scarf' ? k : itemAr(k), n, c.note || '', c.byName || c.by]); })] });
  if (isPartner()) {
    sheets.push({ name: 'المشتريات', rows: [['رقم', 'التاريخ', 'الوصف', 'ملاحظة', 'الصنف', 'الكمية', 'الدفع من', 'النوع', 'المبلغ', 'سجّله'],
      ...live(S.purchases).map((p) => [p.sn || '', p.date, p.text || '', p.remarks || '', p.item ? itemAr(p.item) : '', p.qty || 0, payerAr(p.payer), typeAr(p.type), p.amount || 0, p.byName || p.by])] });
    sheets.push({ name: 'البنك', rows: [['التاريخ', 'الوصف', 'الشريك', 'المبلغ', 'ملاحظة'], ...live(S.bank).map((b) => [b.date || '', b.text || '', payerAr(b.partner), b.amount || 0, b.remarks || ''])] });
    const months = ['all', ...M.months(S.sales, S.purchases, S.moves).reverse()];
    const P = months.map((m) => M.pnl({ cfg, money: S.money, purchases: S.purchases, sales: S.sales, moves: S.moves, stock, ...(m === 'all' ? {} : M.monthRange(m)) }));
    const row = (label, f) => [label, ...P.map((r) => M.round2(f(r)))];
    sheets.push({ name: 'الأرباح', rows: [['البند', ...months.map((m) => (m === 'all' ? 'من البداية' : m))],
      row('الشالات المباعة', (r) => r.pieces), row('الإيراد', (r) => r.revenue), row('تكلفة الشالات', (r) => r.scarfCost), row('التغليف', (r) => r.packUsed),
      row('رسوم البطاقة', (r) => r.fees), row('الشحن', (r) => r.ship), row('مجمل الربح', (r) => r.gross), row('حكومي', (r) => r.running.Government),
      row('المتجر', (r) => r.running.Store), row('التسويق', (r) => r.running.Marketing), row('النقل', (r) => r.running.Logistic), row('أخرى', (r) => r.running.other),
      row('الهدايا والعينات', (r) => r.giftsCost), row('التالف', (r) => r.wasteCost), row('صافي الربح', (r) => r.net), row('النقد الداخل', (r) => r.revenue), row('النقد الخارج', (r) => r.cashOut), row('صافي النقد', (r) => r.cashLeft)] });
    const bal = M.balances(S.money, S.purchases, S.bank);
    sheets.push({ name: 'الشركاء', rows: [['الشريك', 'دفع', 'النسبة', 'المتفق', 'المفروض', 'التسوية'], ...bal.rows.map((b) => [payerAr(b.key), M.round2(b.paid), M.round2(b.pct), b.share, M.round2(b.should), M.round2(b.settle)])] });
    sheets.push({ name: 'سجل التغييرات', rows: [['الوقت', 'الشخص', 'العملية', 'التفاصيل'], ...S.log.map((l) => [new Date(l.atMs).toISOString().replace('T', ' ').slice(0, 16), l.byName || l.by, { add: 'إضافة', edit: 'تعديل', del: 'حذف' }[l.act] || l.act, l.text || ''])] });
  }
  download(buildXlsx(sheets), `Cloudy Wool stock ${today()}.xlsx`);
  toast('تم تجهيز الملف', 'ok');
}

export function viewLog(main) {
  main.innerHTML = `<div class="formhead"><a class="back" href="#more" aria-label="رجوع">→</a><h1>سجل التغييرات</h1></div>
  <ul class="list hist">${S.log.map((l) => `<li class="logrow"><span class="act ${l.act}">${{ add: 'إضافة', edit: 'تعديل', del: 'حذف' }[l.act] || esc(l.act)}</span><div class="row-main"><b>${esc(l.text || '')}</b><small class="who">${esc(l.byName || l.by)} · ${fmtWhen(l.atMs)}</small></div></li>`).join('') || '<li class="empty">لا يوجد</li>'}</ul>`;
}

export function viewUsers(main) {
  const extra = S.roles.filter((r) => !r.del);
  main.innerHTML = `<div class="formhead"><a class="back" href="#more" aria-label="رجوع">→</a><h1>المستخدمون</h1></div>
  <div class="card"><p>الحسابات الأربعة الأساسية (٣ شركاء وحساب مساعد) مثبتة في قواعد الحماية ولا تتغير من هنا.</p>
  <p class="muted small">كل شخص ينشئ حسابه من صفحة الدخول بنفس بريده، ويفعّل البريد.</p></div>
  <section class="card"><h2>حسابات إضافية</h2>
  <ul class="list">${extra.map((r) => `<li class="row"><div class="row-main"><b dir="ltr">${esc(r.id)}</b><small>${r.role === 'partner' ? 'شريك' : 'مساعد'}</small></div><button class="link" data-rm="${esc(r.id)}" type="button">حذف</button></li>`).join('') || '<li class="empty">لا يوجد</li>'}</ul>
  <form id="f" class="form" novalidate>
    <label for="em">البريد</label><input id="em" name="em" type="email" dir="ltr" autocapitalize="off">
    <label for="rl">الصلاحية</label><select id="rl" name="rl"><option value="helper">مساعد</option><option value="partner">شريك</option></select>
    <p class="err" hidden></p>
    <button class="btn" type="submit">إضافة</button>
  </form></section>`;
  const f = $('#f', main);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const em = f.em.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { const p = $('.err', f); p.textContent = 'البريد غير صحيح.'; p.hidden = false; return; }
    setRole(em, f.rl.value).done.then(() => toast('تمت الإضافة', 'ok')).catch((err) => toast(errText(err), 'bad'));
  });
  main.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'تأكيد'; return; }
    removeRole(b.dataset.rm).done.then(() => toast('تم الحذف', 'ok')).catch((err) => toast(errText(err), 'bad'));
  }));
}

export function viewSettings(main) {
  const cfg = JSON.parse(JSON.stringify(S.cfg || {})), money = JSON.parse(JSON.stringify(S.money || {}));
  const snaps = cfg.sewing?.['Snap sewing']?.uses?.['Snaps (size 12)'] ?? money.bomQty?.['Snaps (size 12)'] ?? 5;
  main.innerHTML = `<div class="formhead"><a class="back" href="#more" aria-label="رجوع">→</a><h1>الإعدادات</h1></div>
  <section class="card"><h2>ألوان الشالات</h2>
    <ul class="list">${sortColours(cfg.colours || []).map((c) => `<li class="row">${swatch(c)}<div class="row-main"><b>${esc(c)}</b></div><button class="link" type="button" data-rmc="${esc(c)}">إزالة</button></li>`).join('')}</ul>
    <form id="fc" class="form" novalidate>
      <div class="grid2"><div><label for="c1">لون الشال</label><input id="c1" name="c1" placeholder="مثلاً: عودي"></div><div><label for="c2">لون النقشة</label><input id="c2" name="c2" placeholder="مثلاً: أحمر ناري"></div></div>
      <button class="btn slim" type="submit">إضافة اللون</button>
    </form>
    <p class="muted small">الإزالة تخفي اللون من القوائم فقط، وما تغيّر أي سجل.</p>
  </section>
  <form id="fs" class="card form" novalidate>
    <h2>الحدود والأسعار</h2>
    <label for="lowScarf">تنبيه «قليل» للشال عند</label><input id="lowScarf" name="lowScarf" inputmode="numeric" dir="ltr" value="${cfg.scarfLow ?? 1}">
    ${(cfg.items || []).filter((i) => i.group !== 'cost').map((i) => `<label for="low-${esc(i.key)}">تنبيه «قليل»: ${esc(itemAr(i.key))}</label><input id="low-${esc(i.key)}" data-low="${esc(i.key)}" inputmode="numeric" dir="ltr" value="${i.low ?? 0}">`).join('')}
    <label for="snaps">طقطق لكل شال</label><input id="snaps" name="snaps" inputmode="numeric" dir="ltr" value="${snaps}">
    <label for="be">سعر البيع لحساب نقطة التعادل</label><input id="be" name="be" inputmode="decimal" dir="ltr" value="${money.breakEven ?? 199}">
    <label for="fee">رسوم البطاقة (%)</label><input id="fee" name="fee" inputmode="decimal" dir="ltr" value="${((money.cardFee ?? 0.03) * 100).toFixed(2).replace(/\.00$/, '')}">
    ${(money.partners || []).map((p, i) => `<label for="sh${i}">حصة ${esc(payerAr(p.key))} (%)</label><input id="sh${i}" data-share="${i}" inputmode="decimal" dir="ltr" value="${M.round2((p.share || 0) * 100)}">`).join('')}
    <p class="err" hidden></p>
    <button class="btn" type="submit">حفظ</button>
  </form>`;
  $('#fc', main).addEventListener('submit', (e) => {
    e.preventDefault();
    const a = e.target.c1.value.trim(), b = e.target.c2.value.trim();
    if (!a) return;
    const tag = b ? `${a} / ${b}` : a;
    if ((cfg.colours || []).includes(tag)) { toast('اللون موجود', 'bad'); return; }
    const next = { ...S.cfg, colours: [...(S.cfg.colours || []), tag] };
    saveConfig('main', next, 'إضافة لون: ' + tag).done.then(() => toast('تمت الإضافة', 'ok')).catch((err) => toast(errText(err), 'bad'));
  });
  main.querySelectorAll('[data-rmc]').forEach((b) => b.addEventListener('click', () => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'تأكيد'; return; }
    const tag = b.dataset.rmc;
    const next = { ...S.cfg, colours: S.cfg.colours.filter((c) => c !== tag) };
    saveConfig('main', next, 'إزالة لون من القائمة: ' + tag).done.then(() => toast('تمت الإزالة', 'ok')).catch((err) => toast(errText(err), 'bad'));
  }));
  $('#fs', main).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target, err = $('.err', f);
    const bad = (m) => { err.textContent = m; err.hidden = false; };
    const lowScarf = num(f.lowScarf.value), sn = num(f.snaps.value), be = num(f.be.value), fee = num(f.fee.value);
    if (![lowScarf, sn, be, fee].every(Number.isFinite)) return bad('أرقام غير صحيحة.');
    const c2 = JSON.parse(JSON.stringify(S.cfg));
    c2.scarfLow = lowScarf;
    for (const inp of f.querySelectorAll('[data-low]')) { const it = c2.items.find((i) => i.key === inp.dataset.low); if (it) it.low = num(inp.value) || 0; }
    if (c2.sewing?.['Snap sewing']?.uses) c2.sewing['Snap sewing'].uses['Snaps (size 12)'] = sn;
    const m2 = JSON.parse(JSON.stringify(S.money || {}));
    m2.breakEven = be; m2.cardFee = fee / 100; m2.bomQty = { ...(m2.bomQty || {}), 'Snaps (size 12)': sn };
    const shares = [...f.querySelectorAll('[data-share]')].map((i) => num(i.value) / 100);
    if (shares.length) {
      if (shares.some((x) => !Number.isFinite(x)) || Math.abs(shares.reduce((a, x) => a + x, 0) - 1) > 0.001) return bad('مجموع الحصص لازم يكون 100%.');
      shares.forEach((x, i) => { m2.partners[i].share = x; });
    }
    busy(f.querySelector('button[type=submit]'), async () => {
      try {
        await Promise.all([saveConfig('main', c2, 'تعديل الإعدادات').done, saveConfig('money', m2, 'تعديل الأسعار والحصص').done]);
        toast('تم الحفظ', 'ok');
      } catch (err2) { bad(errText(err2)); }
    });
  });
}
