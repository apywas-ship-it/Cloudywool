// Forms: sale, move, count, purchase, bank entry, upcoming payment. New records and edits.
import { S, isPartner, addRec, editRec, delRec, newId, removeField } from './data.js';
import * as M from './model.js';
import { $, $$, esc, fmtN, fmtSAR, today, maxDate, isDate, num, toast, bdi } from './ui.js';
import { go } from './nav.js';
import {
  ALL_COLOURS, MAIN, SUPPLIER, GIFTS, SEW_SINK, TO_FIX, RAW, WASTE, FACTORY, OVERHEAD_ITEMS, itemAr, typeAr, payerAr, partyAr, placeAr, swatch, sortColours, placesOf,
} from './const.js';

const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(label ?? v)}</option>`;
// Places offered in the forms: not the system ones; the helper doesn't take stock from the supplier.
// Places a move can use. Retired places only as a source, and only while they still hold something.
const formPlaces = (cfg, stock, leftovers) => placesOf(cfg).filter((p) => !p.system && (isPartner() || p.name !== SUPPLIER)
  && (!p.retired || (leftovers && M.holdsStock(stock, p.name)))).map((p) => p.name);
const isStockPlace = (cfg, p) => placesOf(cfg).find((x) => x.name === p)?.kind === 'stock';
const stockWithout = ({ moveId, saleId, countId, pid } = {}) => M.computeStock({
  cfg: S.cfg,
  moves: S.moves.filter((m) => m.id !== moveId && (!pid || m.pid !== pid)),
  sales: saleId ? S.sales.filter((s) => s.id !== saleId) : S.sales,
  counts: countId ? S.counts.filter((c) => c.id !== countId) : S.counts,
});
// After a save: a short message with a link to change what was just saved, then the next screen.
function done(res, msg, back, editHref) {
  const offline = !navigator.onLine;
  toast(offline ? msg + ' · يُرسل عند الاتصال' : msg, 'ok', editHref ? { label: 'تعديل', href: editHref } : null);
  go(back || '#history');
}
function head(title, back = '#stock') {
  return `<div class="formhead"><a class="back" href="${esc(back)}" aria-label="رجوع">→</a><h1>${esc(title)}</h1></div>`;
}
function seg(name, options, value) {
  return `<div class="seg small" role="radiogroup">${options.map(([v, l]) => `<label><input type="radio" name="${esc(name)}" value="${esc(v)}" ${v === value ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;
}
const qtyInput = (name, v, attrs = '') => `<input name="${esc(name)}" type="text" inputmode="numeric" dir="ltr" class="qty" value="${esc(v ?? '')}" autocomplete="off" ${attrs}>`;
const dateInput = (v) => `<input id="date" name="date" type="date" value="${esc(v)}" max="${maxDate()}">`;
const intOk = (n) => Number.isFinite(n) && Number.isInteger(n) && n > 0;
const dateOk = (v) => isDate(v) && v <= maxDate();
const nameOf = (kind, k) => (kind === 'scarf' ? k : itemAr(k));
function showErr(f, msg) {
  const err = $('.err', f);
  err.textContent = msg; err.hidden = false;
  err.scrollIntoView({ block: 'center' });
}

// ---------------------------------------------------------------- colour / item picker
// What a place holds, as tappable marks with counts; a tap adds one. The chosen lines sit above,
// each with the full name, a stepper and what is available.
function itemsFor(cfg, kind, stock, place) {
  if (kind === 'scarf') {
    const extra = Object.keys(stock.on.scarf[place] || {});
    return sortColours([ALL_COLOURS, ...(cfg.colours || []), ...extra]);
  }
  const keys = (cfg.items || []).filter((i) => i.group === kind).map((i) => i.key);
  for (const k of Object.keys(stock.on[kind]?.[place] || {})) if (!keys.includes(k)) keys.push(k);
  return keys;
}
function pickerHtml({ cfg, kind, stock, place, lines, showAll, anyColour }) {
  const at = stock.on[kind]?.[place];
  const own = (k) => (at ? Math.max(0, at[k] || 0) : null);
  const unsplit = kind === 'scarf' && at ? Math.max(0, at[ALL_COLOURS] || 0) : 0;
  const all = itemsFor(cfg, kind, stock, place);
  const chosen = new Set(lines.map((l) => l.item));
  // a place that isn't counted (supplier, gifts…) or a return: every item can be picked
  const open = !at || anyColour;
  const inStock = all.filter((k) => (k === ALL_COLOURS ? unsplit > 0 : own(k) > 0) || chosen.has(k));
  const list = open || showAll ? all.filter((k) => k !== ALL_COLOURS || unsplit > 0 || chosen.has(k) || open) : inStock;
  const hidden = all.length - list.length;
  const lineHtml = lines.map((l, i) => {
    const have = M.available(stock, kind, place, l.item);
    return `<div class="pline" data-li="${i}">
      <div class="pl-top">${kind === 'scarf' ? swatch(l.item) : ''}<b>${esc(nameOf(kind, l.item))}</b><button type="button" class="x" data-rm="${i}" aria-label="حذف السطر">×</button></div>
      <div class="pl-bot"><div class="stepper"><button type="button" data-d="-1" aria-label="أقل">−</button>${qtyInput('q' + i, l.qty, `data-k="qty" aria-label="العدد"`)}<button type="button" data-d="1" aria-label="أكثر">+</button></div>
      ${have === null || anyColour ? '' : `<small class="avail ${Number(l.qty) > have ? 'warn' : ''}">المتوفر ${bdi(fmtN(have))}</small>`}</div>
    </div>`;
  }).join('');
  const chips = list.map((k) => {
    const n = k === ALL_COLOURS ? unsplit : own(k);
    const q = lines.find((l) => l.item === k)?.qty;
    return `<button type="button" class="pk ${q ? 'on' : ''} ${n === 0 && !open ? 'zero' : ''}" data-add="${esc(k)}">
      ${kind === 'scarf' ? swatch(k) : ''}<span class="pk-n">${esc(nameOf(kind, k))}</span>${n !== null && !open ? `<span class="pk-c">${fmtN(n)}</span>` : ''}${q ? `<span class="pk-q">×${fmtN(Number(q) || 0)}</span>` : ''}</button>`;
  }).join('');
  const total = lines.reduce((a, l) => a + (Number(l.qty) || 0), 0);
  return `
    ${lines.length ? `<div class="plines">${lineHtml}</div><p class="ptotal">المجموع ${bdi(fmtN(total))}</p>` : `<p class="hint pick-hint">الضغط على ${kind === 'scarf' ? 'اللون' : 'الصنف'} يضيف واحداً، والضغط مرة ثانية يزيد.</p>`}
    ${unsplit && !open ? `<p class="hint">${bdi(fmtN(unsplit))} بدون تفصيل ألوان في ${esc(placeAr(place))}: أي لون يُخصم منها.</p>` : ''}
    <div class="pk-grid">${chips || `<p class="muted small">لا يوجد شيء في ${esc(placeAr(place))}.</p>`}</div>
    ${!open && (hidden > 0 || showAll) ? `<button type="button" class="link" data-allt>${showAll ? 'إظهار المتوفر فقط' : `${kind === 'scarf' ? 'ألوان' : 'أصناف'} أخرى (${fmtN(hidden)})`}</button>` : ''}`;
}
// Shared clicks and typing for the picker; draw() redraws the form part that shows it.
function pickerEvents(f, st, draw) {
  f.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !f.contains(b)) return;
    if (b.dataset.add !== undefined) {
      const k = b.dataset.add, l = st.lines.find((x) => x.item === k);
      if (l) l.qty = (Number(l.qty) || 0) + 1; else st.lines.push({ item: k, qty: 1 });
      draw(); return;
    }
    if (b.dataset.rm !== undefined) { st.lines.splice(+b.dataset.rm, 1); draw(); return; }
    if (b.dataset.allt !== undefined) { st.showAll = !st.showAll; draw(); return; }
    if (b.dataset.d && b.closest('.pline')) {
      const i = +b.closest('.pline').dataset.li;
      const q = (Number(st.lines[i].qty) || 0) + +b.dataset.d;
      if (q <= 0) st.lines.splice(i, 1); else st.lines[i].qty = q;
      draw();
    }
  });
  f.addEventListener('input', (e) => {
    const line = e.target.closest('.pline');
    if (!line || e.target.dataset.k !== 'qty') return;
    st.lines[+line.dataset.li].qty = num(e.target.value) || '';
  });
  f.addEventListener('change', (e) => { if (e.target.closest('.pline') && e.target.dataset.k === 'qty') draw(); });
}
// Lines that ask for more than the place holds. Partners may still save; the helper can't.
function shortText(kind, place, short) {
  return `العدد أكبر من المتوفر في ${placeAr(place)}: ` + short.map((s) => `${nameOf(kind, s.item)} (المتوفر ${fmtN(s.have)})`).join('، ') + '.';
}
function overrideBox(f, msg, onGo) {
  showErr(f, msg);
  if (!isPartner()) return;
  let b = $('#force', f);
  if (!b) {
    b = document.createElement('button');
    b.type = 'button'; b.id = 'force'; b.className = 'btn ghost danger'; b.textContent = 'حفظ رغم الفرق';
    $('.err', f).after(b);
  }
  b.onclick = () => { b.remove(); onGo(); };
}
const cleanLines = (lines) => lines.map((l) => ({ item: l.item, qty: Number(l.qty) })).filter((l) => l.item);

// ---------------------------------------------------------------- sale
export function formSale(main, rec) {
  const cfg = S.cfg;
  const last = (() => { try { return JSON.parse(localStorage.getItem('cw-last-sale') || '{}'); } catch (e) { return {}; } })();
  const channels = cfg.channels || ['سلة', 'أوفلاين'];
  const st = rec ? {
    date: rec.date, channel: rec.channel || 'سلة', lines: (rec.lines || []).map((l) => ({ item: l.colour, qty: Math.abs(l.qty) })),
    ret: !!rec.ret || (rec.lines || []).some((l) => l.qty < 0), price: Math.abs(rec.price || 0), payment: rec.payment || '',
    shipping: rec.shipping || '', box: rec.box || '', tissue: rec.tissue || '', pack: { ...(rec.pack || {}) }, packEdited: true,
    orderNo: rec.orderNo || '', note: rec.note || '', place: rec.place || MAIN,
  } : {
    date: today(), channel: channels.includes(last.channel) ? last.channel : channels[0], lines: [], ret: false, price: '', payment: last.payment || '',
    shipping: '', box: 'One-scarf box', tissue: '', pack: {}, packEdited: false, orderNo: '', note: '', place: MAIN, boxAuto: true,
  };
  const boxes = (cfg.items || []).filter((i) => i.group === 'pack' && /box/i.test(i.key));
  const tissues = (cfg.items || []).filter((i) => i.group === 'pack' && /Tissue/i.test(i.key));
  const packItems = (cfg.items || []).filter((i) => i.group === 'pack');
  const stock = stockWithout({ saleId: rec?.id });

  main.innerHTML = `${head(rec ? 'تعديل بيع' : 'بيع', rec ? '#rec/sales/' + rec.id : '#stock')}
  <form class="card form" id="f" novalidate>
    ${seg('channel', channels.map((c) => [c, c]), st.channel)}
    <label class="check"><input type="checkbox" name="ret" ${st.ret ? 'checked' : ''}> مرتجع (يرجع للمخزون)</label>
    <p class="note bad small" id="retnote" ${st.ret ? '' : 'hidden'}>هذا مرتجع: الشالات ترجع للمخزون والمبلغ يُسجَّل بالسالب.</p>
    <label>الألوان</label>
    <div id="pick"></div>
    <div class="grid2">
      <div><label for="price">المبلغ المدفوع</label><input id="price" name="price" type="text" inputmode="decimal" dir="ltr" value="${esc(st.price)}" placeholder="ر.س"></div>
      <div><label for="shipping">الشحن المدفوع <small>(اختياري)</small></label><input id="shipping" name="shipping" type="text" inputmode="decimal" dir="ltr" value="${esc(st.shipping)}" placeholder="0"></div>
    </div>
    <label>الدفع</label>
    ${seg('payment', (cfg.payments || ['بطاقة', 'نقد', 'تحويل']).map((p) => [p, p]), st.payment)}
    <div class="grid2">
      <div><label for="box">العلبة</label><select id="box" name="box">${opt('', 'بدون علبة', st.box)}${boxes.map((b) => opt(b.key, itemAr(b.key), st.box)).join('')}</select></div>
      <div><label for="tissue">ورق التغليف</label><select id="tissue" name="tissue">${opt('', 'بدون', st.tissue)}${tissues.map((b) => opt(b.key, itemAr(b.key).replace('ورق تغليف ', ''), st.tissue)).join('')}</select></div>
    </div>
    <details class="pack" id="packbox"><summary>التغليف المخصوم من المخزون <span id="packsum"></span></summary><div id="packlist"></div></details>
    <div class="grid2">
      <div><label for="date">التاريخ</label>${dateInput(st.date)}</div>
      <div><label for="place">يُخصم من</label><select id="place" name="place">${M.formStockPlaces(cfg, stock, [st.place]).map((p) => opt(p, placeAr(p), st.place)).join('')}</select></div>
    </div>
    <label for="orderNo">رقم الطلب <small id="ordhint">${st.channel === 'سلة' ? '(مطلوب لطلبات سلة)' : '(اختياري)'}</small></label><input id="orderNo" name="orderNo" dir="ltr" value="${esc(st.orderNo)}" maxlength="40">
    <label for="note">ملاحظة</label><input id="note" name="note" value="${esc(st.note)}" maxlength="200">
    <p class="err" role="alert" hidden></p>
    <button class="btn" type="submit">${rec ? 'حفظ التعديل' : 'حفظ البيع'}</button>
  </form>`;
  const f = $('#f', main);

  const totalQty = () => st.lines.reduce((a, l) => a + (Number(l.qty) || 0), 0);
  function drawPick() {
    $('#pick', f).innerHTML = pickerHtml({ cfg, kind: 'scarf', stock, place: st.place, lines: st.lines, showAll: st.showAll, anyColour: st.ret });
    drawPack();
  }
  function autoBox() {
    if (!st.boxAuto || st.channel !== 'سلة') return;
    const q = totalQty();
    const want = q === 1 ? 'One-scarf box' : q === 2 ? 'Two-scarf box' : st.box;
    if (want !== st.box && boxes.find((b) => b.key === want)) { st.box = want; f.box.value = want; st.packEdited = false; }
  }
  function drawPack() {
    autoBox();
    if (!st.packEdited) st.pack = st.ret ? {} : M.salePack(cfg, { box: st.box, tissue: st.tissue, qty: totalQty() });
    const keys = packItems.map((i) => i.key).filter((k) => st.pack[k] || st.packOpen);
    $('#packsum', f).textContent = Object.values(st.pack).reduce((a, n) => a + n, 0) ? '· ' + Object.entries(st.pack).filter(([, n]) => n).map(([k, n]) => `${itemAr(k)} ${n}`).join('، ') : '· لا شيء';
    $('#packlist', f).innerHTML = (keys.length ? keys : packItems.map((i) => i.key)).map((k) => `
      <div class="packrow"><span>${esc(itemAr(k))}</span>
        <div class="stepper"><button type="button" data-p="${esc(k)}" data-d="-1" aria-label="أقل">−</button><output>${fmtN(st.pack[k] || 0)}</output><button type="button" data-p="${esc(k)}" data-d="1" aria-label="أكثر">+</button></div></div>`).join('') +
      (st.packOpen ? '' : '<button type="button" class="link" id="packall">إضافة صنف آخر</button>');
  }
  drawPick();
  pickerEvents(f, st, drawPick);

  f.addEventListener('input', (e) => {
    const t = e.target;
    if (t.closest('.pline')) { drawPack(); return; }
    if (t.name === 'box' || t.name === 'tissue') { st[t.name] = t.value; st.packEdited = false; if (t.name === 'box') st.boxAuto = false; drawPack(); }
  });
  f.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'channel') {
      st.channel = t.value;
      $('#ordhint', f).textContent = st.channel === 'سلة' ? '(مطلوب لطلبات سلة)' : '(اختياري)';
      if (!rec && st.boxAuto && !st.packEdited) {
        if (st.channel !== 'سلة') { st.box = ''; f.box.value = ''; }
        drawPack();
      }
    }
    if (t.name === 'place') { st.place = t.value; drawPick(); }
    if (t.name === 'ret') { st.ret = t.checked; st.packEdited = false; $('#retnote', f).hidden = !st.ret; drawPick(); }
  });
  f.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'packall') { st.packOpen = true; drawPack(); return; }
    if (b.dataset.p) { st.packEdited = true; st.pack[b.dataset.p] = Math.max(0, (st.pack[b.dataset.p] || 0) + +b.dataset.d); drawPack(); }
  });

  let force = false;
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    $('.err', f).hidden = true;
    if (!force) $('#force', f)?.remove();
    const lines = cleanLines(st.lines);
    const price = num(f.price.value), ship = f.shipping.value.trim() ? num(f.shipping.value) : 0;
    const payment = (f.querySelector('[name=payment]:checked') || {}).value || '';
    const orderNo = f.orderNo.value.trim();
    const bad = (m) => showErr(f, m);
    if (!lines.length) return bad('اختيار لون واحد على الأقل.');
    if (lines.some((l) => !intOk(l.qty))) return bad('العدد: رقم صحيح أكبر من صفر.');
    if (!Number.isFinite(price) || price < 0) return bad('المبلغ المدفوع مطلوب (0 أو أكثر).');
    if (!Number.isFinite(ship) || ship < 0) return bad('الشحن رقم غير صحيح.');
    if (price > 0 && !payment) return bad('اختيار طريقة الدفع.');
    if (!dateOk(f.date.value)) return bad('التاريخ غير صحيح (لا يتجاوز بعد غد).');
    if (st.channel === 'سلة' && !st.ret && !orderNo) return bad('رقم طلب سلة مطلوب.');
    if (orderNo && S.sales.some((s) => !s.del && s.id !== rec?.id && s.orderNo === orderNo && !!s.ret === st.ret)) return bad(`رقم الطلب ${orderNo} مسجّل من قبل.`);
    if (!st.ret && !force) {
      const short = M.shortfalls(stock, 'scarf', f.place.value, lines);
      if (short.length) return overrideBox(f, shortText('scarf', f.place.value, short), () => { force = true; f.requestSubmit(); });
    }
    force = false;
    const sign = st.ret ? -1 : 1;
    const pack = {};
    for (const [k, n] of Object.entries(st.ret ? {} : st.pack)) if (n) pack[k] = n;
    const data = {
      date: f.date.value, channel: st.channel, orderNo, lines: lines.map((l) => ({ colour: l.item, qty: sign * l.qty })),
      price: sign * price, payment, shipping: ship, box: st.ret ? '' : st.box, tissue: st.ret ? '' : st.tissue, pack, place: f.place.value,
      note: f.note.value.trim(), ret: st.ret,
    };
    try { localStorage.setItem('cw-last-sale', JSON.stringify({ channel: st.channel, payment })); } catch (err) { /* private mode */ }
    const q = lines.reduce((a, l) => a + l.qty, 0);
    const text = `${st.ret ? 'مرتجع' : 'بيع'} ${q}: ${lines.map((l) => `${l.item} ×${l.qty}`).join('، ')} (${st.channel}) — ${fmtSAR(price)}`;
    const res = rec ? editRec('sales', rec.id, data, 'تعديل: ' + text) : addRec('sales', { ...data, src: 'manual' }, text);
    done(res, rec ? 'تم حفظ التعديل' : st.ret ? 'تم حفظ المرتجع' : 'تم حفظ البيع', rec ? '#rec/sales/' + rec.id : '#stock', rec ? null : '#edit/sales/' + res.id);
  });
}

// ---------------------------------------------------------------- move
// Quick buttons, shown only when both places are on offer (the old tailors' ones: only to take back what they still hold).
const SALEEM = 'سليم الخياط', QUTB = 'قطب الدين الخياط';
const PRESETS = {
  scarf: [['تسليم لمصنع كيان', MAIN, FACTORY], ['استلام من مصنع كيان', FACTORY, MAIN],
    ['تسليم لسليم', MAIN, SALEEM], ['استلام من سليم', SALEEM, MAIN], ['تسليم لقطب الدين', MAIN, QUTB], ['استلام من قطب الدين', QUTB, MAIN],
    ['يحتاج إصلاح', MAIN, TO_FIX], ['تم إصلاحه', TO_FIX, MAIN], ['للإصلاح عند مصنع كيان', TO_FIX, FACTORY], ['للإصلاح عند سليم', TO_FIX, SALEEM], ['للإصلاح عند قطب الدين', TO_FIX, QUTB],
    ['خام', MAIN, RAW], ['خام لمصنع كيان', RAW, FACTORY], ['خام لسليم', RAW, SALEEM], ['خام لقطب الدين', RAW, QUTB],
    ['للتصوير', MAIN, 'التصوير'], ['رجوع من التصوير', 'التصوير', MAIN], ['هدية أو عينة', MAIN, GIFTS], ['تالف أو مفقود', MAIN, WASTE]],
  supply: [['تسليم لمصنع كيان', MAIN, FACTORY], ['استلام من مصنع كيان', FACTORY, MAIN], ['تسليم لقطب الدين', MAIN, QUTB], ['تسليم لسليم', MAIN, SALEEM], ['استلام من قطب الدين', QUTB, MAIN], ['استلام من سليم', SALEEM, MAIN], ['تالف', MAIN, WASTE]],
  pack: [['للمطبعة', MAIN, 'المطبعة'], ['من المطبعة', 'المطبعة', MAIN], ['استخدام آخر', MAIN, 'مستخدم'], ['تالف', MAIN, WASTE]],
};
export function formMove(main, rec) {
  const cfg = S.cfg;
  const st = rec ? { kind: rec.kind, lines: M.moveLines(rec).map((l) => ({ ...l })), from: rec.from, to: rec.to, date: rec.date, note: rec.note || '', raw: !!rec.raw }
    : { kind: 'scarf', lines: [], from: MAIN, to: '', date: today(), note: '', raw: false };
  const stock = stockWithout({ moveId: rec?.id });
  const fromPlaces = formPlaces(cfg, stock, true), toPlaces = formPlaces(cfg, stock, false);
  if (rec && !fromPlaces.includes(rec.from)) fromPlaces.push(rec.from);
  if (rec && rec.to && !toPlaces.includes(rec.to)) toPlaces.push(rec.to);

  main.innerHTML = `${head(rec ? 'تعديل حركة' : 'نقل أو إخراج', rec ? '#rec/moves/' + rec.id : '#stock')}
  <form class="card form" id="f" novalidate>
    ${rec ? '' : seg('kind', [['scarf', 'الشالات'], ['supply', 'المستلزمات'], ['pack', 'التغليف']], st.kind)}
    <div class="presets" id="presets"></div>
    <div class="grid2">
      <div><label for="from">من</label><select id="from" name="from">${fromPlaces.map((p) => opt(p, placeAr(p), st.from)).join('')}</select></div>
      <div><label for="to">إلى</label><select id="to" name="to"><option value="">اختيار</option>${toPlaces.map((p) => opt(p, placeAr(p), st.to)).join('')}</select></div>
    </div>
    <div class="pickhead"><label id="picklabel"></label><button type="button" class="chip-btn" id="takeall" hidden></button></div>
    <div id="pick"></div>
    <label class="check" id="rawbox" hidden><input type="checkbox" name="raw" ${st.raw ? 'checked' : ''}> خام أو بدون جلد (تكلفة الشال فقط)</label>
    <label for="date">التاريخ</label>${dateInput(st.date)}
    <label for="note">ملاحظة</label><input id="note" name="note" value="${esc(st.note)}" maxlength="200">
    <p class="err" role="alert" hidden></p>
    <button class="btn" type="submit">${rec ? 'حفظ التعديل' : 'حفظ الحركة'}</button>
  </form>`;
  const f = $('#f', main);
  function drawPresets() {
    $('#presets', f).innerHTML = (PRESETS[st.kind] || []).filter(([, a, b]) => fromPlaces.includes(a) && toPlaces.includes(b))
      .map(([l, a, b]) => `<button type="button" class="chip-btn ${st.from === a && st.to === b ? 'on' : ''}" data-from="${esc(a)}" data-to="${esc(b)}">${esc(l)}</button>`).join('');
  }
  function drawPick() {
    $('#picklabel', f).textContent = st.kind === 'scarf' ? 'الألوان' : 'الأصناف';
    $('#pick', f).innerHTML = pickerHtml({ cfg, kind: st.kind, stock, place: st.from, lines: st.lines, showAll: st.showAll });
    const at = stock.on[st.kind]?.[st.from];
    const has = at && Object.values(at).some((n) => n > 0);
    const ta = $('#takeall', f);
    ta.hidden = !has;
    ta.textContent = `الكل من ${placeAr(st.from)}`;
    $('#rawbox', f).hidden = !(st.kind === 'scarf' && st.to === GIFTS);
  }
  drawPresets(); drawPick();
  pickerEvents(f, st, drawPick);
  f.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'kind') { st.kind = t.value; st.lines = []; st.showAll = false; drawPresets(); drawPick(); }
    if (t.name === 'from' || t.name === 'to') { st[t.name] = t.value; drawPresets(); drawPick(); }
  });
  f.addEventListener('click', (e) => {
    const p = e.target.closest('[data-from]');
    if (p) { st.from = p.dataset.from; st.to = p.dataset.to; f.from.value = st.from; f.to.value = st.to; drawPresets(); drawPick(); return; }
    if (e.target.closest('#takeall')) {
      const at = stock.on[st.kind]?.[st.from] || {};
      st.lines = itemsFor(cfg, st.kind, stock, st.from).filter((k) => at[k] > 0).map((k) => ({ item: k, qty: at[k] }));
      drawPick();
    }
  });
  let force = false;
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    $('.err', f).hidden = true;
    if (!force) $('#force', f)?.remove();
    const bad = (m) => showErr(f, m);
    const lines = cleanLines(st.lines);
    if (!lines.length) return bad(st.kind === 'scarf' ? 'اختيار لون واحد على الأقل.' : 'اختيار صنف واحد على الأقل.');
    if (lines.some((l) => !intOk(l.qty))) return bad('العدد: رقم صحيح أكبر من صفر.');
    if (!f.to.value) return bad('اختيار المكان (إلى).');
    if (f.from.value === f.to.value) return bad('«من» و«إلى» يجب أن يختلفا.');
    if (!dateOk(f.date.value)) return bad('التاريخ غير صحيح (لا يتجاوز بعد غد).');
    if (!force) {
      const short = M.shortfalls(stock, st.kind, f.from.value, lines);
      if (short.length) return overrideBox(f, shortText(st.kind, f.from.value, short), () => { force = true; f.requestSubmit(); });
    }
    force = false;
    const q = lines.reduce((a, l) => a + l.qty, 0);
    // qty = the total of the lines (kept for the server's checks; the lines are what counts)
    const data = { kind: st.kind, lines, qty: q, from: f.from.value, to: f.to.value, date: f.date.value, note: f.note.value.trim() };
    data.raw = st.kind === 'scarf' && data.to === GIFTS ? !!f.raw.checked : false;
    const text = `نقل ${q}: ${lines.map((l) => `${nameOf(st.kind, l.item)} ×${l.qty}`).join('، ')} — من ${placeAr(data.from)} إلى ${placeAr(data.to)}`;
    let res;
    if (rec) {
      const patch = { ...data };
      if ('item' in rec) patch.item = removeField();
      res = editRec('moves', rec.id, patch, 'تعديل: ' + text);
    } else res = addRec('moves', { ...data, src: 'manual' }, text);
    done(res, rec ? 'تم حفظ التعديل' : 'تم حفظ الحركة', rec ? '#rec/moves/' + rec.id : '#stock', rec ? null : '#edit/moves/' + res.id);
  });
}

// ---------------------------------------------------------------- count
export function formCount(main, rec) {
  const cfg = S.cfg;
  const st = rec ? { kind: rec.kind, place: rec.place, date: rec.date, note: rec.note || '' } : { kind: 'scarf', place: MAIN, date: today(), note: '' };
  const places = M.formStockPlaces(cfg, stockWithout({ countId: rec?.id }), [st.place]);
  main.innerHTML = `${head(rec ? 'تعديل جرد' : 'جرد', rec ? '#rec/counts/' + rec.id : '#stock')}
  <form class="card form" id="f" novalidate>
    ${rec ? '' : seg('kind', [['scarf', 'الشالات'], ['supply', 'المستلزمات'], ['pack', 'التغليف']], st.kind)}
    <div class="grid2">
      <div><label for="place">المكان</label><select id="place" name="place" ${rec ? 'disabled' : ''}>${places.map((p) => opt(p, placeAr(p), st.place)).join('')}</select></div>
      <div><label for="date">تاريخ الجرد</label>${dateInput(st.date)}</div>
    </div>
    <p class="hint">العدد الفعلي لكل صنف في هذا المكان. الخانة الفارغة = صفر. الحركات المسجلة بعد الجرد تُضاف عليه.</p>
    <div class="countlinks"><button type="button" class="link" id="same">مطابق للنظام</button><button type="button" class="link" id="zero">تصفير الكل</button></div>
    <div id="rows"></div>
    <label for="note">ملاحظة</label><input id="note" name="note" value="${esc(st.note)}" maxlength="300">
    <p class="err" role="alert" hidden></p>
    <div class="countbar"><span id="csum"></span><button class="btn" type="submit">${rec ? 'حفظ التعديل' : 'حفظ الجرد'}</button></div>
  </form>`;
  const f = $('#f', main);
  let vals = {};
  let fromRec = !!rec;
  let zerosOpen = false;
  const sys = () => {
    // system quantity just before this count (ignore the count being edited)
    const s = stockWithout({ countId: rec?.id });
    return s.on[st.kind]?.[st.place] || {};
  };
  function keys() {
    const base = st.kind === 'scarf' ? [ALL_COLOURS, ...(cfg.colours || [])] : (cfg.items || []).filter((i) => i.group === st.kind).map((i) => i.key);
    const s = sys();
    for (const k of Object.keys(s)) if (!base.includes(k)) base.push(k);
    return st.kind === 'scarf' ? sortColours(base) : base;
  }
  function fill() {
    const s = sys();
    vals = {};
    for (const k of keys()) {
      const v = fromRec ? (rec.lines || {})[k] : s[k];
      vals[k] = v ? String(v) : '';
    }
  }
  const row = (k, s) => {
    const now = s[k] || 0, v = vals[k] ?? '';
    const n = v === '' ? 0 : num(v);
    const diff = Number.isFinite(n) ? n - now : 0;
    return `<div class="crow ${diff ? 'changed' : ''}">
      ${st.kind === 'scarf' ? swatch(k) : ''}<span class="cname">${esc(nameOf(st.kind, k))}</span>
      <small class="csys">النظام ${bdi(fmtN(now))}</small>
      ${qtyInput('v', v, `data-k="${esc(k)}" aria-label="${esc(nameOf(st.kind, k))}" placeholder="0"`)}
      <small class="cdiff">${diff ? bdi((diff > 0 ? '+' : '') + fmtN(diff)) : ''}</small>
    </div>`;
  };
  function draw() {
    const s = sys();
    // what the place holds (or what was typed) first; the empty ones folded away
    const ks = keys();
    const main1 = ks.filter((k) => (s[k] || 0) !== 0 || (vals[k] ?? '') !== '');
    const zeros = ks.filter((k) => !main1.includes(k));
    $('#rows', f).innerHTML = main1.map((k) => row(k, s)).join('') +
      (zeros.length ? `<details class="zeros" ${zerosOpen ? 'open' : ''}><summary>${st.kind === 'scarf' ? 'ألوان' : 'أصناف'} رصيدها صفر (${fmtN(zeros.length)})</summary>${zeros.map((k) => row(k, s)).join('')}</details>` : '');
    sum();
  }
  function sum() {
    const s = sys();
    let total = 0, was = 0;
    for (const k of keys()) { total += num(vals[k] || 0) || 0; was += s[k] || 0; }
    $('#csum', f).innerHTML = `المعدود ${bdi(fmtN(total))} · النظام ${bdi(fmtN(was))}${total !== was ? ` · الفرق ${bdi((total > was ? '+' : '') + fmtN(total - was))}` : ''}`;
  }
  fill(); draw();
  f.addEventListener('toggle', (e) => { if (e.target.classList?.contains('zeros')) zerosOpen = e.target.open; }, true);
  f.addEventListener('change', (e) => {
    if (e.target.name === 'kind') { st.kind = e.target.value; fill(); draw(); }
    if (e.target.name === 'place') { st.place = e.target.value; fill(); draw(); }
  });
  f.addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (k === undefined) return;
    vals[k] = e.target.value;
    const r = e.target.closest('.crow');
    const now = sys()[k] || 0, n = e.target.value === '' ? 0 : num(e.target.value);
    const diff = Number.isFinite(n) ? n - now : 0;
    r.classList.toggle('changed', !!diff);
    r.querySelector('.cdiff').innerHTML = diff ? bdi((diff > 0 ? '+' : '') + fmtN(diff)) : '';
    sum();
  });
  f.addEventListener('click', (e) => {
    if (e.target.id === 'zero') { if (!confirm('مسح كل الأرقام المُدخلة؟')) return; for (const k of Object.keys(vals)) vals[k] = ''; draw(); }
    if (e.target.id === 'same') { fromRec = false; fill(); draw(); }
  });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const lines = {};
    for (const [k, v] of Object.entries(vals)) {
      if (v === '' || v === null) continue;
      const n = num(v);
      if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return showErr(f, 'رقم غير صحيح عند: ' + nameOf(st.kind, k));
      if (n) lines[k] = n;
    }
    if (!dateOk(f.date.value)) return showErr(f, 'التاريخ غير صحيح (لا يتجاوز بعد غد).');
    const s = sys();
    const total = Object.values(lines).reduce((a, n) => a + n, 0), was = Object.values(s).reduce((a, n) => a + n, 0);
    const changes = keys().filter((k) => (lines[k] || 0) !== (s[k] || 0)).length;
    const kindAr = { scarf: 'الشالات', supply: 'المستلزمات', pack: 'التغليف' }[st.kind];
    const text = `جرد ${kindAr} في ${placeAr(st.place)}: ${total} (كان ${was})، ${changes} تغيير`;
    const data = { kind: st.kind, place: st.place, date: f.date.value, lines, note: f.note.value.trim() };
    const res = rec ? editRec('counts', rec.id, { date: data.date, lines, note: data.note }, 'تعديل: ' + text) : addRec('counts', { ...data, src: 'manual' }, text);
    done(res, rec ? 'تم حفظ التعديل' : 'تم حفظ الجرد', '#stock', rec ? null : '#edit/counts/' + res.id);
  });
}

// ---------------------------------------------------------------- purchase (partners)
export function purchaseMoves(cfg, p, pid, stock) {
  const it = (cfg.items || []).find((i) => i.key === p.item);
  const base = { src: 'purchase', pid, date: p.date, note: p.text || itemAr(p.item) };
  const q = Number(p.qty) || 0;
  if (!p.item || !q) return [];
  if (p.item === 'Scarf') {
    return [q > 0 ? { ...base, kind: 'scarf', item: ALL_COLOURS, qty: q, from: SUPPLIER, to: p.place || MAIN }
      : { ...base, kind: 'scarf', item: ALL_COLOURS, qty: -q, from: p.place || MAIN, to: SUPPLIER }];
  }
  if (it && (it.group === 'supply' || it.group === 'pack')) {
    return [q > 0 ? { ...base, kind: it.group, item: p.item, qty: q, from: SUPPLIER, to: p.place || MAIN }
      : { ...base, kind: it.group, item: p.item, qty: -q, from: p.place || MAIN, to: SUPPLIER }];
  }
  if (cfg.sewing?.[p.item] && q > 0) {
    return M.sewingUse(cfg, stock, p.item, q).map((u) => ({ ...base, kind: 'supply', item: u.item, qty: u.qty, from: u.from, to: SEW_SINK }));
  }
  return [];
}
// The stock moves a purchase made, as they are now (not as they were when its form opened).
export const linkedMoves = (pid) => S.moves.filter((m) => m.pid === pid && !m.del).map((m) => m.id);

// Items an expense (or a payment still to make) can be for; retired ones only when the record already uses them.
function itemGroups(cfg, current) {
  const offered = (group) => (cfg.items || []).filter((i) => i.group === group && i.key !== 'Scarf' && (!i.retired || i.key === current)).map((i) => [i.key, itemAr(i.key)]);
  return [
    ['مصروف بدون صنف', [['', 'مصروف (بدون صنف)']]],
    ['شالات', [['Scarf', itemAr('Scarf')]]],
    ['مستلزمات', offered('supply')],
    ['تغليف', offered('pack')],
    ['خدمات (تكلفة فقط)', offered('cost')],
  ];
}
const itemSelect = (groups, sel) => `<select id="item" name="item">${groups.map(([g, list]) => `<optgroup label="${esc(g)}">${list.map(([v, l]) => opt(v, l, sel)).join('')}</optgroup>`).join('')}</select>`;
const payersOf = (money) => Array.from(new Set([...(money.payers || []), ...(money.partners || []).map((p) => p.key)]));
const typesOf = (money) => Array.from(new Set([...(money.types || []), ...Object.keys({ Goods: 1, Manufacturing: 1, Purchases: 1, Packging: 1, Branding: 1, Sample: 1, Logistic: 1, Marketing: 1, Photography: 1, Store: 1, Government: 1 })]));

// params.up: paying an upcoming payment. The form starts from it, and saving closes it.
export function formPurchase(main, rec, params) {
  const cfg = S.cfg, money = S.money || {};
  const upId = params?.get?.('up');
  const up = !rec && upId ? (S.upcoming || []).find((u) => u.id === upId && !u.del && u.status !== 'paid') : null;
  const st = rec ? { ...rec } : { date: today(), text: up?.text || '', item: up?.item || '', qty: up?.qty || '', amount: up?.amount || '', payer: up?.payer || (money.partners || [])[0]?.key || '', type: up?.type || '', place: MAIN, remarks: up?.remarks || '' };
  const groups = itemGroups(cfg, st.item);
  const payers = payersOf(money), types = typesOf(money);
  main.innerHTML = `${head(rec ? 'تعديل شراء أو مصروف' : up ? 'دفع دفعة قادمة' : 'شراء أو مصروف', rec ? '#rec/purchases/' + rec.id : up ? '#upcoming' : '#stock')}
  ${up ? `<p class="note">عند الحفظ يُسجَّل المصروف وتُغلق الدفعة القادمة «${esc(up.text)}». عدّل المبلغ أو التاريخ أو اختر الصنف إذا لزم.</p>` : ''}
  <form class="card form" id="f" novalidate>
    <label for="text">الوصف</label><input id="text" name="text" value="${esc(st.text)}" maxlength="120" placeholder="مثلاً: طقطق كرتون">
    <label for="item">الصنف</label>
    ${itemSelect(groups, st.item)}
    <div id="boxbox" hidden><label for="box">للعلبة</label><select id="box" name="box">${opt('', 'اختيار', st.box || M.printBoxOf(st) || '')}${M.BOX_ITEMS.map((k) => opt(k, itemAr(k), st.box || M.printBoxOf(st) || '')).join('')}</select></div>
    <div class="grid2">
      <div><label for="qty">الكمية</label><input id="qty" name="qty" type="text" inputmode="decimal" dir="ltr" value="${esc(st.qty ?? '')}"></div>
      <div><label for="amount">المبلغ</label><input id="amount" name="amount" type="text" inputmode="decimal" dir="ltr" value="${esc(st.amount ?? '')}" placeholder="ر.س"></div>
    </div>
    <small class="hint" id="qhint"></small>
    <div id="placebox"><label for="place">الاستلام في</label><select id="place" name="place">${M.formStockPlaces(cfg, null, [st.place || MAIN], false).map((p) => opt(p, placeAr(p), st.place || MAIN)).join('')}</select></div>
    <div id="sewbox" class="note" hidden></div>
    <div class="grid2">
      <div><label for="payer">الدفع من</label><select id="payer" name="payer">${payers.map((p) => opt(p, payerAr(p), st.payer)).join('')}${!payers.includes(st.payer) && st.payer ? opt(st.payer, st.payer, st.payer) : ''}</select></div>
      <div><label for="type">النوع</label><select id="type" name="type">${opt('', 'اختيار', st.type)}${types.map((t) => opt(t, typeAr(t), st.type)).join('')}</select></div>
    </div>
    <label for="date">التاريخ</label>${dateInput(st.date)}
    <label for="remarks">ملاحظة</label><input id="remarks" name="remarks" value="${esc(st.remarks || '')}" maxlength="200">
    <p class="err" role="alert" hidden></p>
    <button class="btn" type="submit">${rec ? 'حفظ التعديل' : 'حفظ'}</button>
  </form>`;
  const f = $('#f', main);
  const stock = stockWithout({ pid: rec?.id });
  function draw() {
    const item = f.item.value, it = (cfg.items || []).find((i) => i.key === item);
    const stocky = item === 'Scarf' || (it && (it.group === 'supply' || it.group === 'pack'));
    $('#placebox', f).hidden = !stocky;
    $('#boxbox', f).hidden = item !== M.PRINT;
    $('#qhint', f).textContent = item === 'Scarf' ? 'تُضاف للمخزون «كل الألوان». مرتجع للمورد = كمية بالسالب.' : cfg.sewing?.[item] ? 'الكمية = عدد الشالات المخيطة.' : item === M.PRINT ? 'الكمية = عدد العلب المطبوعة. تُضاف لتكلفة العلبة المختارة.' : !item ? 'مصروف لا يدخل المخزون.' : stocky ? 'تُضاف للمخزون. مرتجع = كمية بالسالب.' : 'تكلفة فقط، لا يدخل المخزون.';
    const sew = $('#sewbox', f);
    const q = num(f.qty.value);
    if (cfg.sewing?.[item] && q > 0) {
      const use = M.sewingUse(cfg, stock, item, q);
      sew.hidden = false;
      sew.textContent = 'يُخصم من المستلزمات: ' + use.map((u) => `${itemAr(u.item)} ${fmtN(u.qty)} من ${u.from}`).join('، ');
    } else sew.hidden = true;
    if (!f.type.value && !rec) {
      const guess = item === 'Scarf' ? 'Goods' : (cfg.sewing?.[item] || OVERHEAD_ITEMS.includes(item)) ? 'Manufacturing' : it?.group === 'pack' ? 'Packging' : it?.group === 'supply' ? 'Purchases' : '';
      if (guess) f.type.value = guess;
    }
  }
  draw();
  f.addEventListener('change', draw);
  f.addEventListener('input', (e) => { if (e.target.name === 'qty') draw(); });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const bad = (m) => showErr(f, m);
    const item = f.item.value;
    let qty = f.qty.value.trim() ? num(f.qty.value) : 0;
    if (OVERHEAD_ITEMS.includes(item) && !qty) qty = 1; // a repair or a tip: the count is optional
    const amount = num(f.amount.value);
    if (!f.text.value.trim() && !item) return bad('الوصف مطلوب.');
    if (!Number.isFinite(amount)) return bad('المبلغ مطلوب (0 أو أكثر).');
    if (item && (!Number.isFinite(qty) || qty === 0)) return bad('الكمية مطلوبة لهذا الصنف.');
    if (item && (item === 'Scarf' || (cfg.items || []).find((i) => i.key === item && i.group !== 'cost')) && !Number.isInteger(qty)) return bad('الكمية رقم صحيح.');
    if (!dateOk(f.date.value)) return bad('التاريخ غير صحيح (لا يتجاوز بعد غد).');
    if (item === M.PRINT && !M.BOX_ITEMS.includes(f.box.value)) return bad('اختر العلبة التي طُبعت.');
    const data = { date: f.date.value, text: f.text.value.trim(), remarks: f.remarks.value.trim(), item, qty: item ? qty : (qty || 0), amount, payer: f.payer.value, type: f.type.value, place: f.place.value };
    if (item === M.PRINT) data.box = f.box.value; // the printing is part of that box's cost
    else if (rec?.box) data.box = '';
    const pid = rec ? rec.id : newId('purchases');
    const moves = purchaseMoves(cfg, data, pid, stock).map((m) => ({ ...m, __id: newId('moves') }));
    data.moveIds = moves.map((m) => m.__id);
    const text = `${item ? 'شراء' : 'مصروف'}: ${data.text || itemAr(item)}${item ? ' ×' + qty : ''} — ${fmtSAR(amount)} (${payerAr(data.payer)})`;
    let res;
    if (rec) res = editRec('purchases', rec.id, data, 'تعديل: ' + text, { delMoves: linkedMoves(rec.id), addMoves: moves });
    else res = addRec('purchases', { ...data, __id: pid, src: 'manual' }, text, moves.map((m) => ['moves', m]),
      up ? [['upcoming', up.id, { status: 'paid', pid, paidOn: data.date }]] : []);
    done(res, rec ? 'تم حفظ التعديل' : up ? 'تم الدفع وسُجّل المصروف' : 'تم الحفظ', rec ? '#rec/purchases/' + rec.id : up ? '#upcoming' : '#history?f=purchases', rec ? null : '#edit/purchases/' + res.id);
  });
}

// ---------------------------------------------------------------- settlement (partners)
// Money from one side to another: a partner or the bank. It raises what the payer put in and lowers what the
// other side put in (or the bank) by the same amount, so the two offset. Between two partners it is saved as
// two linked bank records that leave the bank as it was.
export function formSettle(main, rec, params) {
  const money = S.money || {};
  const parties = [...(money.partners || []).map((p) => p.key), 'Bank'];
  const other = rec?.pair ? S.bank.find((b) => b.pair === rec.pair && b.id !== rec.id && !b.del) : null;
  const st = rec ? { ...M.settleParts(rec), date: rec.date, remarks: rec.remarks || '' }
    : { from: params?.get?.('from') || '', to: params?.get?.('to') || '', amount: params?.get?.('amount') || '', date: today(), remarks: '' };
  const back = rec ? '#rec/bank/' + rec.id : '#reports?t=partners';
  main.innerHTML = `${head(rec ? 'تعديل تسوية' : 'تسوية', back)}
  <form class="card form" id="f" novalidate>
    <p class="note small">التسوية تنقل مبلغاً من طرف لآخر: تزيد ما وضعه الدافع وتنقص ما وضعه المستلم بالمبلغ نفسه، فيتقابلان. وتظهر في السجل وسجل التغييرات.</p>
    <div class="grid2">
      <div><label for="from">من</label><select id="from" name="from" ${rec ? 'disabled' : ''}>${opt('', 'اختيار', st.from)}${parties.map((k) => opt(k, partyAr(k), st.from)).join('')}</select></div>
      <div><label for="to">إلى</label><select id="to" name="to" ${rec ? 'disabled' : ''}>${opt('', 'اختيار', st.to)}${parties.map((k) => opt(k, partyAr(k), st.to)).join('')}</select></div>
    </div>
    <label for="amount">المبلغ</label><input id="amount" name="amount" type="text" inputmode="decimal" dir="ltr" value="${esc(st.amount)}" placeholder="ر.س">
    <label for="date">التاريخ</label>${dateInput(st.date || today())}
    <label for="remarks">ملاحظة</label><input id="remarks" name="remarks" value="${esc(st.remarks || '')}" maxlength="200">
    <div id="effect" class="note" hidden></div>
    <p class="err" role="alert" hidden></p>
    <button class="btn" type="submit">${rec ? 'حفظ التعديل' : 'حفظ التسوية'}</button>
  </form>`;
  const f = $('#f', main);
  const read = () => ({ from: rec ? st.from : f.from.value, to: rec ? st.to : f.to.value, amount: num(f.amount.value) });
  // what each side's settlement becomes after this one
  function effect() {
    const x = read(), box = $('#effect', f);
    if (!x.from || !x.to || x.from === x.to || !(x.amount > 0)) { box.hidden = true; return; }
    const bank = S.bank.filter((b) => !b.del && b.id !== rec?.id && b.id !== other?.id);
    const sign = (k) => (k === x.from ? x.amount : -x.amount);
    if (x.from !== 'Bank' && x.to !== 'Bank') bank.push({ partner: x.from, amount: x.amount, pair: 'new', other: x.to }, { partner: x.to, amount: -x.amount, pair: 'new', other: x.from });
    else { const k = x.from === 'Bank' ? x.to : x.from; bank.push({ partner: k, amount: sign(k) }); }
    const b = M.partnerBooks(money, S.purchases, bank);
    box.hidden = false;
    box.innerHTML = 'بعدها: ' + b.rows.map((r) => `${esc(payerAr(r.key))} ${bdi((r.settle < 0 ? '\u2212' : '') + fmtN(Math.abs(r.settle), 2))}`).join(' · ') + ` · البنك ${bdi(fmtN(b.bankBalance, 2))}`;
  }
  effect();
  f.addEventListener('input', effect);
  f.addEventListener('change', effect);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const x = read();
    if (!x.from || !x.to) return showErr(f, 'اختر الطرفين.');
    if (x.from === x.to) return showErr(f, 'الطرفان متطابقان.');
    if (!Number.isFinite(x.amount) || x.amount <= 0) return showErr(f, 'المبلغ مطلوب.');
    if (!dateOk(f.date.value)) return showErr(f, 'التاريخ غير صحيح (لا يتجاوز بعد غد).');
    const base = { date: f.date.value, remarks: f.remarks.value.trim() };
    const text = `تسوية: من ${partyAr(x.from)} إلى ${partyAr(x.to)} ${fmtSAR(x.amount)}`;
    let res;
    if (rec) {
      const patch = (r) => ({ ...base, amount: Number(r.amount) < 0 ? -x.amount : x.amount });
      res = editRec('bank', rec.id, patch(rec), 'تعديل: ' + text, { also: other ? [['bank', other.id, patch(other)]] : [] });
    } else if (x.from !== 'Bank' && x.to !== 'Bank') {
      const id = newId('bank');
      const one = { ...base, __id: id, type: 'settle', text: 'تسوية', partner: x.from, other: x.to, amount: x.amount, pair: id, src: 'manual' };
      const two = { ...base, type: 'settle', text: 'تسوية', partner: x.to, other: x.from, amount: -x.amount, pair: id, src: 'manual' };
      res = addRec('bank', one, text, [['bank', two]]);
    } else {
      const k = x.from === 'Bank' ? x.to : x.from;
      res = addRec('bank', { ...base, type: 'settle', text: 'تسوية', partner: k, amount: x.from === 'Bank' ? -x.amount : x.amount, src: 'manual' }, text);
    }
    done(res, rec ? 'تم حفظ التعديل' : 'تم حفظ التسوية', rec ? '#rec/bank/' + rec.id : '#reports?t=partners', rec ? null : '#edit/bank/' + res.id);
  });
}

// ---------------------------------------------------------------- bank (partners)
export function formBank(main, rec) {
  const money = S.money || {};
  const st = rec ? { ...rec, dir: (rec.amount || 0) < 0 ? 'out' : 'in', amount: Math.abs(rec.amount || 0) } : { date: today(), text: '', partner: '', amount: '', dir: 'in', remarks: '' };
  main.innerHTML = `${head(rec ? 'تعديل حركة بنك' : 'حساب البنك', rec ? '#rec/bank/' + rec.id : '#more')}
  <form class="card form" id="f" novalidate>
    ${seg('dir', [['in', 'إيداع'], ['out', 'سحب أو دفع']], st.dir)}
    <label for="amount">المبلغ</label><input id="amount" name="amount" type="text" inputmode="decimal" dir="ltr" value="${esc(st.amount)}" placeholder="ر.س">
    <label for="partner">الشريك <small>(للإيداع)</small></label>
    <select id="partner" name="partner">${opt('', 'بدون', st.partner)}${(money.partners || []).map((p) => opt(p.key, payerAr(p.key), st.partner)).join('')}</select>
    <label for="text">الوصف</label><input id="text" name="text" value="${esc(st.text)}" maxlength="120">
    <label for="date">التاريخ</label>${dateInput(st.date || today())}
    <label for="remarks">ملاحظة</label><input id="remarks" name="remarks" value="${esc(st.remarks || '')}" maxlength="200">
    <p class="err" role="alert" hidden></p>
    <button class="btn" type="submit">حفظ</button>
  </form>`;
  const f = $('#f', main);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const amount = num(f.amount.value);
    if (!Number.isFinite(amount) || amount <= 0) return showErr(f, 'المبلغ مطلوب.');
    if (!dateOk(f.date.value)) return showErr(f, 'التاريخ غير صحيح (لا يتجاوز بعد غد).');
    const dir = (f.querySelector('[name=dir]:checked') || {}).value || 'in';
    const data = { date: f.date.value, text: f.text.value.trim(), partner: f.partner.value, amount: dir === 'out' ? -amount : amount, remarks: f.remarks.value.trim() };
    const text = `بنك: ${dir === 'out' ? 'سحب' : 'إيداع'} ${fmtSAR(amount)}${data.partner ? ' (' + payerAr(data.partner) + ')' : ''} ${data.text}`;
    const res = rec ? editRec('bank', rec.id, data, 'تعديل: ' + text) : addRec('bank', { ...data, src: 'manual' }, text);
    done(res, 'تم الحفظ', '#history?f=bank', rec ? null : '#edit/bank/' + res.id);
  });
}

// ---------------------------------------------------------------- upcoming payments (partners)
// A payment still to make. «تم الدفع» opens the expense form filled from it; saving it closes the payment.
export function formUpcoming(main, rec) {
  const money = S.money || {};
  const st = rec ? { ...rec } : { text: '', item: '', qty: '', amount: '', date: '', type: '', payer: '', remarks: '' };
  const paid = rec && rec.status === 'paid';
  main.innerHTML = `${head(rec ? 'تعديل دفعة قادمة' : 'دفعة قادمة', '#upcoming')}
  <form class="card form" id="f" novalidate>
    <label for="text">الوصف</label><input id="text" name="text" value="${esc(st.text || '')}" maxlength="120" placeholder="مثلاً: طباعة العلب">
    <label for="item">الصنف <small>(اختياري: يدخل المصروف عند الدفع)</small></label>${itemSelect(itemGroups(S.cfg || {}, st.item), st.item || '')}
    <div class="grid2">
      <div><label for="qty">الكمية</label><input id="qty" name="qty" type="text" inputmode="decimal" dir="ltr" value="${esc(st.qty || '')}"></div>
      <div><label for="amount">المبلغ</label><input id="amount" name="amount" type="text" inputmode="decimal" dir="ltr" value="${esc(st.amount || '')}" placeholder="ر.س"></div>
    </div>
    <label for="due">موعد الدفع <small>(اختياري)</small></label><input id="due" name="due" type="date" value="${esc(st.date || '')}">
    <div class="grid2">
      <div><label for="payer">الدفع من <small>(اختياري)</small></label><select id="payer" name="payer">${opt('', 'لم يُحدد', st.payer || '')}${payersOf(money).map((p) => opt(p, payerAr(p), st.payer || '')).join('')}</select></div>
      <div><label for="type">النوع</label><select id="type" name="type">${opt('', 'اختيار', st.type || '')}${typesOf(money).map((t) => opt(t, typeAr(t), st.type || '')).join('')}</select></div>
    </div>
    <label for="remarks">ملاحظة</label><input id="remarks" name="remarks" value="${esc(st.remarks || '')}" maxlength="200">
    ${paid ? `<p class="note">مدفوعة${st.paidOn ? ' في ' + esc(st.paidOn) : ''}.${st.pid ? ` <a href="#rec/purchases/${esc(st.pid)}">فتح المصروف</a>` : ''}</p>` : ''}
    <p class="err" role="alert" hidden></p>
    <button class="btn" type="submit">${rec ? 'حفظ التعديل' : 'حفظ'}</button>
    ${rec ? '<button class="btn ghost danger" id="del" type="button">حذف</button>' : ''}
  </form>`;
  const f = $('#f', main);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const amount = f.amount.value.trim() ? num(f.amount.value) : 0;
    if (!f.text.value.trim()) return showErr(f, 'الوصف مطلوب.');
    if (!Number.isFinite(amount) || amount < 0) return showErr(f, 'المبلغ غير صحيح.');
    const qty = f.qty.value.trim() ? num(f.qty.value) : 0;
    if (!Number.isFinite(qty) || qty < 0) return showErr(f, 'الكمية غير صحيحة.');
    if (f.due.value && !isDate(f.due.value)) return showErr(f, 'التاريخ غير صحيح.');
    const data = { text: f.text.value.trim(), item: f.item.value, qty: f.item.value ? qty : 0, amount, date: f.due.value || null, payer: f.payer.value, type: f.type.value, remarks: f.remarks.value.trim() };
    const text = `دفعة قادمة: ${data.text}${amount ? ' — ' + fmtSAR(amount) : ''}`;
    const res = rec ? editRec('upcoming', rec.id, data, 'تعديل: ' + text) : addRec('upcoming', { ...data, status: '', src: 'manual' }, text);
    done(res, 'تم الحفظ', '#upcoming');
  });
  $('#del', main)?.addEventListener('click', (e) => {
    const b = e.currentTarget;
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'تأكيد الحذف'; b.classList.add('armed'); return; }
    delRec('upcoming', rec.id, 'حذف: دفعة قادمة: ' + (rec.text || ''));
    toast('تم الحذف', 'ok');
    go('#upcoming');
  });
}
