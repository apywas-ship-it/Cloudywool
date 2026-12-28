// Forms: sale, move, count, purchase, bank entry. New records and edits.
import { S, isPartner, addRec, editRec, newId } from './data.js';
import * as M from './model.js';
import { $, $$, esc, fmtN, fmtSAR, today, num, toast, errText } from './ui.js';
import { ALL_COLOURS, MAIN, SUPPLIER, GIFTS, SEW_SINK, TO_FIX, itemAr, typeAr, payerAr, placeAr, swatch, sortColours } from './const.js';

const go = (h) => { location.hash = h; };
const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(label ?? v)}</option>`;
const placesOf = (cfg, all = false) => (cfg.places || []).filter((p) => all || !p.system).map((p) => p.name);
const stockNow = (exclude) => M.computeStock({
  cfg: S.cfg,
  moves: exclude ? S.moves.filter(exclude) : S.moves,
  sales: S.sales, counts: S.counts,
});
function done(res, msg, back) {
  const offline = !navigator.onLine;
  toast(offline ? msg + ' · يُرسل عند الاتصال' : msg, 'ok');
  res.done.catch((e) => toast('لم يُحفظ: ' + errText(e), 'bad'));
  go(back || '#history');
}
function head(title, back = '#stock') {
  return `<div class="formhead"><a class="back" href="${back}" aria-label="رجوع">→</a><h1>${esc(title)}</h1></div>`;
}
function seg(name, options, value) {
  return `<div class="seg small" role="radiogroup">${options.map(([v, l]) => `<label><input type="radio" name="${name}" value="${esc(v)}" ${v === value ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;
}
const qtyInput = (name, v, attrs = '') => `<input name="${name}" type="text" inputmode="numeric" dir="ltr" class="qty" value="${v ?? ''}" autocomplete="off" ${attrs}>`;
const intOk = (n) => Number.isFinite(n) && Number.isInteger(n) && n > 0;

// ---------------------------------------------------------------- sale
export function formSale(main, rec) {
  const cfg = S.cfg;
  const st = rec ? {
    date: rec.date, channel: rec.channel || 'سلة', lines: (rec.lines || []).map((l) => ({ colour: l.colour, qty: Math.abs(l.qty) })),
    ret: !!rec.ret || (rec.lines || []).some((l) => l.qty < 0), price: Math.abs(rec.price || 0), payment: rec.payment || '',
    shipping: rec.shipping || '', box: rec.box || '', tissue: rec.tissue || '', pack: { ...(rec.pack || {}) }, packEdited: true,
    orderNo: rec.orderNo || '', note: rec.note || '', place: rec.place || MAIN,
  } : { date: today(), channel: 'سلة', lines: [{ colour: '', qty: 1 }], ret: false, price: '', payment: '', shipping: '', box: 'One-scarf box', tissue: '', pack: {}, packEdited: false, orderNo: '', note: '', place: MAIN, boxAuto: true };
  const colours = sortColours([ALL_COLOURS, ...(cfg.colours || [])]);
  const boxes = (cfg.items || []).filter((i) => i.group === 'pack' && /box/i.test(i.key));
  const tissues = (cfg.items || []).filter((i) => i.group === 'pack' && /Tissue/i.test(i.key));
  const packItems = (cfg.items || []).filter((i) => i.group === 'pack');

  main.innerHTML = `${head(rec ? 'تعديل بيع' : 'بيع', rec ? '#rec/sales/' + rec.id : '#stock')}
  <form class="card form" id="f" novalidate>
    ${seg('channel', (cfg.channels || ['سلة', 'أوفلاين']).map((c) => [c, c]), st.channel)}
    <div id="lines"></div>
    <button type="button" class="btn ghost slim" id="addline">+ لون آخر</button>
    <label class="check"><input type="checkbox" name="ret" ${st.ret ? 'checked' : ''}> مرتجع (يرجع للمخزون)</label>
    <div class="grid2">
      <div><label for="price">المبلغ المدفوع</label><input id="price" name="price" type="text" inputmode="decimal" dir="ltr" value="${st.price}" placeholder="ر.س"></div>
      <div><label for="shipping">الشحن المدفوع <small>(اختياري)</small></label><input id="shipping" name="shipping" type="text" inputmode="decimal" dir="ltr" value="${st.shipping}" placeholder="0"></div>
    </div>
    <label>الدفع</label>
    ${seg('payment', (cfg.payments || ['بطاقة', 'نقد', 'تحويل']).map((p) => [p, p]), st.payment)}
    <div class="grid2">
      <div><label for="box">العلبة</label><select id="box" name="box">${opt('', 'بدون علبة', st.box)}${boxes.map((b) => opt(b.key, itemAr(b.key), st.box)).join('')}</select></div>
      <div><label for="tissue">ورق التغليف</label><select id="tissue" name="tissue">${opt('', 'بدون', st.tissue)}${tissues.map((b) => opt(b.key, itemAr(b.key).replace('ورق تغليف ', ''), st.tissue)).join('')}</select></div>
    </div>
    <details class="pack" id="packbox"><summary>التغليف المخصوم من المخزون <span id="packsum"></span></summary><div id="packlist"></div></details>
    <div class="grid2">
      <div><label for="date">التاريخ</label><input id="date" name="date" type="date" value="${st.date}" max="2099-12-31"></div>
      <div><label for="place">يُخصم من</label><select id="place" name="place">${placesOf(cfg).filter((p) => cfg.places.find((x) => x.name === p).kind === 'stock').map((p) => opt(p, p, st.place)).join('')}</select></div>
    </div>
    <label for="orderNo">رقم الطلب <small>(اختياري)</small></label><input id="orderNo" name="orderNo" dir="ltr" value="${esc(st.orderNo)}">
    <label for="note">ملاحظة</label><input id="note" name="note" value="${esc(st.note)}" maxlength="200">
    <p class="err" role="alert" hidden></p>
    <button class="btn" type="submit">${rec ? 'حفظ التعديل' : 'حفظ البيع'}</button>
  </form>`;
  const f = $('#f', main);
  const stock = stockNow();

  function drawLines() {
    $('#lines', f).innerHTML = st.lines.map((l, i) => {
      const avail = stock.on.scarf[st.place]?.[l.colour];
      return `<div class="line" data-i="${i}">
        <label class="sr" for="c${i}">اللون</label>
        <div class="line-row">
          ${swatch(l.colour)}
          <select id="c${i}" data-k="colour"><option value="">اختيار اللون</option>${colours.map((c) => opt(c, c, l.colour)).join('')}</select>
          <div class="stepper"><button type="button" data-d="-1" aria-label="أقل">−</button>${qtyInput('q' + i, l.qty, 'data-k="qty" aria-label="العدد"')}<button type="button" data-d="1" aria-label="أكثر">+</button></div>
          ${st.lines.length > 1 ? `<button type="button" class="x" data-rm="${i}" aria-label="حذف السطر">×</button>` : ''}
        </div>
        ${l.colour ? `<small class="avail ${avail > 0 ? '' : 'warn'}">المتوفر في ${esc(st.place)}: ${fmtN(avail || 0)}</small>` : ''}
      </div>`;
    }).join('');
  }
  const totalQty = () => st.lines.reduce((a, l) => a + (Number(l.qty) || 0), 0);
  function autoBox() {
    if (!st.boxAuto || st.channel !== 'سلة') return;
    const q = totalQty();
    const want = q === 1 ? 'One-scarf box' : q === 2 ? 'Two-scarf box' : st.box;
    if (want !== st.box && boxes.find((b) => b.key === want)) { st.box = want; f.box.value = want; st.packEdited = false; }
  }
  function drawPack() {
    autoBox();
    if (!st.packEdited) st.pack = st.ret ? {} : M.salePack(cfg, { box: st.box, tissue: st.tissue, qty: totalQty() });
    const keys = packItems.map((i) => i.key).filter((k) => st.pack[k] || (st.packOpen && true));
    $('#packsum', f).textContent = Object.values(st.pack).reduce((a, n) => a + n, 0) ? '· ' + Object.entries(st.pack).filter(([, n]) => n).map(([k, n]) => `${itemAr(k)} ${n}`).join('، ') : '· لا شيء';
    $('#packlist', f).innerHTML = (keys.length ? keys : packItems.map((i) => i.key)).map((k) => `
      <div class="packrow"><span>${esc(itemAr(k))}</span>
        <div class="stepper"><button type="button" data-p="${esc(k)}" data-d="-1" aria-label="أقل">−</button><output>${fmtN(st.pack[k] || 0)}</output><button type="button" data-p="${esc(k)}" data-d="1" aria-label="أكثر">+</button></div></div>`).join('') +
      `<button type="button" class="link" id="packall">${st.packOpen ? '' : 'إضافة صنف آخر'}</button>`;
  }
  drawLines(); drawPack();

  f.addEventListener('input', (e) => {
    const t = e.target, line = t.closest('.line');
    if (line) {
      const i = +line.dataset.i;
      if (t.dataset.k === 'qty') st.lines[i].qty = num(t.value) || '';
      if (t.dataset.k === 'colour') { st.lines[i].colour = t.value; drawLines(); }
      drawPack();
      return;
    }
    if (t.name === 'box' || t.name === 'tissue') { st[t.name] = t.value; st.packEdited = false; if (t.name === 'box') st.boxAuto = false; drawPack(); }
    if (t.name === 'place') { st.place = t.value; drawLines(); }
    if (t.name === 'ret') { st.ret = t.checked; st.packEdited = false; drawPack(); }
  });
  f.addEventListener('change', (e) => {
    if (e.target.name === 'channel') {
      st.channel = e.target.value;
      if (!rec && st.boxAuto && !st.packEdited) {
        if (st.channel !== 'سلة') { st.box = ''; f.box.value = ''; }
        drawPack();
      }
    }
  });
  f.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'addline') { st.lines.push({ colour: '', qty: 1 }); drawLines(); drawPack(); return; }
    if (b.dataset.rm) { st.lines.splice(+b.dataset.rm, 1); drawLines(); drawPack(); return; }
    if (b.id === 'packall') { st.packOpen = true; drawPack(); return; }
    if (b.dataset.p) { st.packEdited = true; st.pack[b.dataset.p] = Math.max(0, (st.pack[b.dataset.p] || 0) + +b.dataset.d); drawPack(); return; }
    if (b.dataset.d) {
      const line = b.closest('.line'); const i = +line.dataset.i;
      st.lines[i].qty = Math.max(1, (Number(st.lines[i].qty) || 0) + +b.dataset.d);
      drawLines(); drawPack();
    }
  });
  // the "+ لون آخر" etc. are inside the form; keep the Enter key from submitting by accident on phones
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('.err', f);
    const lines = st.lines.filter((l) => l.colour || l.qty).map((l) => ({ colour: l.colour, qty: Number(l.qty) }));
    const price = num(f.price.value), ship = f.shipping.value.trim() ? num(f.shipping.value) : 0;
    const payment = (f.querySelector('[name=payment]:checked') || {}).value || '';
    const bad = (m) => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'center' }); };
    if (!lines.length || lines.some((l) => !l.colour)) return bad('اختيار اللون لكل سطر.');
    if (lines.some((l) => !intOk(l.qty))) return bad('العدد لازم يكون رقم صحيح أكبر من صفر.');
    if (!Number.isFinite(price) || price < 0) return bad('المبلغ المدفوع مطلوب (0 أو أكثر).');
    if (!Number.isFinite(ship) || ship < 0) return bad('الشحن رقم غير صحيح.');
    if (price > 0 && !payment) return bad('اختيار طريقة الدفع.');
    if (!f.date.value) return bad('التاريخ مطلوب.');
    const sign = st.ret ? -1 : 1;
    const pack = {};
    for (const [k, n] of Object.entries(st.ret ? {} : st.pack)) if (n) pack[k] = n;
    const data = {
      date: f.date.value, channel: st.channel, orderNo: f.orderNo.value.trim(), lines: lines.map((l) => ({ colour: l.colour, qty: sign * l.qty })),
      price: sign * price, payment, shipping: ship, box: st.ret ? '' : st.box, tissue: st.ret ? '' : st.tissue, pack, place: f.place.value,
      note: f.note.value.trim(), ret: st.ret,
    };
    const q = lines.reduce((a, l) => a + l.qty, 0);
    const text = `${st.ret ? 'مرتجع' : 'بيع'} ${q}: ${lines.map((l) => `${l.colour} ×${l.qty}`).join('، ')} (${st.channel}) — ${fmtSAR(price)}`;
    const res = rec ? editRec('sales', rec.id, data, 'تعديل: ' + text) : addRec('sales', { ...data, src: 'manual' }, text);
    done(res, rec ? 'تم حفظ التعديل' : 'تم حفظ البيع', rec ? '#rec/sales/' + rec.id : '#stock');
  });
}

// ---------------------------------------------------------------- move
const PRESETS = {
  scarf: [['تسليم لسليم', MAIN, 'سليم الخياط'], ['استلام من سليم', 'سليم الخياط', MAIN], ['تسليم لقطب الدين', MAIN, 'قطب الدين الخياط'], ['استلام من قطب الدين', 'قطب الدين الخياط', MAIN],
    ['يحتاج إصلاح', MAIN, TO_FIX], ['تم إصلاحه', TO_FIX, MAIN], ['للتصوير', MAIN, 'التصوير'], ['رجوع من التصوير', 'التصوير', MAIN],
    ['هدية أو عينة', MAIN, GIFTS], ['تالف أو مفقود', MAIN, 'هدر']],
  supply: [['تسليم لقطب الدين', MAIN, 'قطب الدين الخياط'], ['تسليم لسليم', MAIN, 'سليم الخياط'], ['استلام من قطب الدين', 'قطب الدين الخياط', MAIN], ['استلام من سليم', 'سليم الخياط', MAIN], ['تالف', MAIN, 'هدر']],
  pack: [['للمطبعة', MAIN, 'المطبعة'], ['من المطبعة', 'المطبعة', MAIN], ['استخدام آخر', MAIN, 'مستخدم'], ['تالف', MAIN, 'هدر']],
};
export function formMove(main, rec) {
  const cfg = S.cfg;
  const st = rec ? { kind: rec.kind, item: rec.item, qty: rec.qty, from: rec.from, to: rec.to, date: rec.date, note: rec.note || '', raw: !!rec.raw }
    : { kind: 'scarf', item: ALL_COLOURS, qty: '', from: MAIN, to: '', date: today(), note: '', raw: false };
  const places = placesOf(cfg);
  const stock = stockNow(rec ? (m) => m.id !== rec.id : null);
  const kindItems = (k) => k === 'scarf' ? sortColours([ALL_COLOURS, ...(cfg.colours || [])]) : (cfg.items || []).filter((i) => i.group === k).map((i) => i.key);
  const isStock = (p) => (cfg.places || []).find((x) => x.name === p)?.kind === 'stock';

  main.innerHTML = `${head(rec ? 'تعديل حركة' : 'نقل أو إخراج', rec ? '#rec/moves/' + rec.id : '#stock')}
  <form class="card form" id="f" novalidate>
    ${seg('kind', [['scarf', 'الشالات'], ['supply', 'المستلزمات'], ['pack', 'التغليف']], st.kind)}
    <div class="presets" id="presets"></div>
    <label for="item">الصنف</label><div class="with-sw"><span id="sw"></span><select id="item" name="item"></select></div>
    <label for="qty">العدد</label>${qtyInput('qty', st.qty, 'id="qty"')}
    <small class="avail" id="avail"></small>
    <div class="grid2">
      <div><label for="from">من</label><select id="from" name="from">${places.map((p) => opt(p, placeAr(p), st.from)).join('')}</select></div>
      <div><label for="to">إلى</label><select id="to" name="to"><option value="">اختيار</option>${places.map((p) => opt(p, placeAr(p), st.to)).join('')}</select></div>
    </div>
    <label class="check" id="rawbox" hidden><input type="checkbox" name="raw" ${st.raw ? 'checked' : ''}> خام أو بدون جلد (تكلفة الشال فقط)</label>
    <label for="date">التاريخ</label><input id="date" name="date" type="date" value="${st.date}">
    <label for="note">ملاحظة</label><input id="note" name="note" value="${esc(st.note)}" maxlength="200">
    <p class="err" role="alert" hidden></p>
    <button class="btn" type="submit">${rec ? 'حفظ التعديل' : 'حفظ الحركة'}</button>
  </form>`;
  const f = $('#f', main);
  function drawKind() {
    $('#presets', f).innerHTML = (PRESETS[st.kind] || []).filter(([, a, b]) => places.includes(a) && places.includes(b)).map(([l, a, b]) => `<button type="button" class="chip-btn" data-from="${esc(a)}" data-to="${esc(b)}">${esc(l)}</button>`).join('');
    const items = kindItems(st.kind);
    if (!items.includes(st.item)) st.item = st.kind === 'scarf' ? ALL_COLOURS : '';
    f.item.innerHTML = (st.kind === 'scarf' ? '' : opt('', 'اختيار')) + items.map((k) => opt(k, st.kind === 'scarf' ? k : itemAr(k), st.item)).join('');
    drawInfo();
  }
  function drawInfo() {
    $('#sw', f).innerHTML = st.kind === 'scarf' ? swatch(st.item) : '';
    const a = isStock(st.from) ? stock.on[st.kind]?.[st.from]?.[st.item] || 0 : null;
    const q = num(f.qty.value);
    const el = $('#avail', f);
    el.textContent = a === null || !st.item ? '' : `المتوفر في ${placeAr(st.from)}: ${fmtN(a)}` + (q > a ? ' · العدد أكثر من المتوفر' : '');
    el.className = 'avail' + (a !== null && q > a ? ' warn' : '');
    $('#rawbox', f).hidden = !(st.kind === 'scarf' && st.to === GIFTS);
  }
  drawKind();
  f.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'kind') { st.kind = t.value; drawKind(); }
    if (t.name === 'item' || t.name === 'from' || t.name === 'to') { st[t.name] = t.value; drawInfo(); }
  });
  f.addEventListener('input', (e) => { if (e.target.name === 'qty') drawInfo(); });
  f.addEventListener('click', (e) => {
    const b = e.target.closest('[data-from]');
    if (!b) return;
    st.from = b.dataset.from; st.to = b.dataset.to; f.from.value = st.from; f.to.value = st.to;
    $$('.chip-btn', f).forEach((x) => x.classList.toggle('on', x === b));
    drawInfo();
  });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('.err', f);
    const bad = (m) => { err.textContent = m; err.hidden = false; };
    const qty = num(f.qty.value);
    if (!f.item.value) return bad('اختيار الصنف.');
    if (!intOk(qty)) return bad('العدد لازم يكون رقم صحيح أكبر من صفر.');
    if (!f.to.value) return bad('اختيار المكان (إلى).');
    if (f.from.value === f.to.value) return bad('«من» و«إلى» لازم يكونان مختلفين.');
    if (!f.date.value) return bad('التاريخ مطلوب.');
    const data = { kind: st.kind, item: f.item.value, qty, from: f.from.value, to: f.to.value, date: f.date.value, note: f.note.value.trim() };
    if (st.kind === 'scarf' && data.to === GIFTS) data.raw = !!f.raw.checked; else data.raw = false;
    const name = st.kind === 'scarf' ? data.item : itemAr(data.item);
    const text = `نقل ${qty} ${name}: من ${placeAr(data.from)} إلى ${placeAr(data.to)}`;
    const res = rec ? editRec('moves', rec.id, data, 'تعديل: ' + text) : addRec('moves', { ...data, src: 'manual' }, text);
    done(res, rec ? 'تم حفظ التعديل' : 'تم حفظ الحركة', rec ? '#rec/moves/' + rec.id : '#stock');
  });
}

// ---------------------------------------------------------------- count
export function formCount(main, rec) {
  const cfg = S.cfg;
  const st = rec ? { kind: rec.kind, place: rec.place, date: rec.date, note: rec.note || '' } : { kind: 'scarf', place: MAIN, date: today(), note: '' };
  const stockPlaces = M.stockPlaces(cfg);
  main.innerHTML = `${head(rec ? 'تعديل جرد' : 'جرد', rec ? '#rec/counts/' + rec.id : '#stock')}
  <form class="card form" id="f" novalidate>
    ${rec ? '' : seg('kind', [['scarf', 'الشالات'], ['supply', 'المستلزمات'], ['pack', 'التغليف']], st.kind)}
    <div class="grid2">
      <div><label for="place">المكان</label><select id="place" name="place" ${rec ? 'disabled' : ''}>${stockPlaces.map((p) => opt(p, p, st.place)).join('')}</select></div>
      <div><label for="date">تاريخ الجرد</label><input id="date" name="date" type="date" value="${st.date}"></div>
    </div>
    <p class="hint">العدد الفعلي لكل صنف في هذا المكان. الخانة الفارغة = صفر. الحركات المسجلة بعد الجرد تُضاف عليه.</p>
    <div class="countbar"><span id="csum"></span><button type="button" class="link" id="zero">تصفير الكل</button><button type="button" class="link" id="same">مثل النظام</button></div>
    <div id="rows"></div>
    <label for="note">ملاحظة</label><input id="note" name="note" value="${esc(st.note)}" maxlength="300">
    <p class="err" role="alert" hidden></p>
    <button class="btn" type="submit">${rec ? 'حفظ التعديل' : 'حفظ الجرد'}</button>
  </form>`;
  const f = $('#f', main);
  let vals = {};
  let fromRec = !!rec;
  const sys = () => {
    // system quantity just before this count (ignore the count being edited)
    const s = M.computeStock({ cfg, moves: S.moves, sales: S.sales, counts: rec ? S.counts.filter((c) => c.id !== rec.id) : S.counts });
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
  function draw() {
    const s = sys();
    $('#rows', f).innerHTML = keys().map((k) => {
      const now = s[k] || 0, v = vals[k] ?? '';
      const n = v === '' ? 0 : num(v);
      const diff = Number.isFinite(n) ? n - now : 0;
      return `<div class="crow ${diff ? 'changed' : ''}">
        ${st.kind === 'scarf' ? swatch(k) : ''}<span class="cname">${esc(st.kind === 'scarf' ? k : itemAr(k))}</span>
        <small class="csys">النظام ${fmtN(now)}</small>
        ${qtyInput('v', v, `data-k="${esc(k)}" aria-label="${esc(k)}" placeholder="0"`)}
        <small class="cdiff">${diff ? (diff > 0 ? '+' : '') + fmtN(diff) : ''}</small>
      </div>`;
    }).join('');
    sum();
  }
  function sum() {
    const s = sys();
    let total = 0, was = 0;
    for (const k of keys()) { total += num(vals[k] || 0) || 0; was += s[k] || 0; }
    $('#csum', f).textContent = `المجموع ${fmtN(total)} (النظام ${fmtN(was)})`;
  }
  fill(); draw();
  f.addEventListener('change', (e) => {
    if (e.target.name === 'kind') { st.kind = e.target.value; fill(); draw(); }
    if (e.target.name === 'place') { st.place = e.target.value; fill(); draw(); }
  });
  f.addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (k === undefined) return;
    vals[k] = e.target.value;
    const row = e.target.closest('.crow');
    const now = sys()[k] || 0, n = e.target.value === '' ? 0 : num(e.target.value);
    const diff = Number.isFinite(n) ? n - now : 0;
    row.classList.toggle('changed', !!diff);
    row.querySelector('.cdiff').textContent = diff ? (diff > 0 ? '+' : '') + fmtN(diff) : '';
    sum();
  });
  f.addEventListener('click', (e) => {
    if (e.target.id === 'zero') { for (const k of Object.keys(vals)) vals[k] = ''; draw(); }
    if (e.target.id === 'same') { fromRec = false; fill(); draw(); }
  });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('.err', f);
    const lines = {};
    for (const [k, v] of Object.entries(vals)) {
      if (v === '' || v === null) continue;
      const n = num(v);
      if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) { err.textContent = 'رقم غير صحيح عند: ' + (st.kind === 'scarf' ? k : itemAr(k)); err.hidden = false; return; }
      if (n) lines[k] = n;
    }
    if (!f.date.value) { err.textContent = 'التاريخ مطلوب.'; err.hidden = false; return; }
    const s = sys();
    const total = Object.values(lines).reduce((a, n) => a + n, 0), was = Object.values(s).reduce((a, n) => a + n, 0);
    const changes = keys().filter((k) => (lines[k] || 0) !== (s[k] || 0)).length;
    const kindAr = { scarf: 'الشالات', supply: 'المستلزمات', pack: 'التغليف' }[st.kind];
    const text = `جرد ${kindAr} في ${st.place}: ${total} (كان ${was})، ${changes} تغيير`;
    const data = { kind: st.kind, place: st.place, date: f.date.value, lines, note: f.note.value.trim() };
    const res = rec ? editRec('counts', rec.id, { date: data.date, lines, note: data.note }, 'تعديل: ' + text) : addRec('counts', data, text);
    done(res, rec ? 'تم حفظ التعديل' : 'تم حفظ الجرد', '#stock');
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

export function formPurchase(main, rec) {
  const cfg = S.cfg, money = S.money || {};
  const st = rec ? { ...rec } : { date: today(), text: '', item: '', qty: '', amount: '', payer: (money.partners || [])[0]?.key || '', type: '', place: MAIN, remarks: '' };
  const groups = [
    ['مصروف بدون صنف', [['', 'مصروف (بدون صنف)']]],
    ['شالات', [['Scarf', itemAr('Scarf')]]],
    ['مستلزمات', (cfg.items || []).filter((i) => i.group === 'supply').map((i) => [i.key, itemAr(i.key)])],
    ['تغليف', (cfg.items || []).filter((i) => i.group === 'pack').map((i) => [i.key, itemAr(i.key)])],
    ['خدمات (تكلفة فقط)', (cfg.items || []).filter((i) => i.group === 'cost' && i.key !== 'Scarf').map((i) => [i.key, itemAr(i.key)])],
  ];
  const payers = Array.from(new Set([...(money.payers || []), ...(money.partners || []).map((p) => p.key)]));
  const types = Array.from(new Set([...(money.types || []), ...Object.keys({ Goods: 1, Manufacturing: 1, Purchases: 1, Packging: 1, Branding: 1, Sample: 1, Logistic: 1, Marketing: 1, Store: 1, Government: 1 })]));
  main.innerHTML = `${head(rec ? 'تعديل شراء أو مصروف' : 'شراء أو مصروف', rec ? '#rec/purchases/' + rec.id : '#stock')}
  <form class="card form" id="f" novalidate>
    <label for="text">الوصف</label><input id="text" name="text" value="${esc(st.text)}" maxlength="120" placeholder="مثلاً: طقطق كرتون">
    <label for="item">الصنف</label>
    <select id="item" name="item">${groups.map(([g, list]) => `<optgroup label="${esc(g)}">${list.map(([v, l]) => opt(v, l, st.item)).join('')}</optgroup>`).join('')}</select>
    <div class="grid2">
      <div><label for="qty">الكمية</label><input id="qty" name="qty" type="text" inputmode="decimal" dir="ltr" value="${st.qty ?? ''}"></div>
      <div><label for="amount">المبلغ</label><input id="amount" name="amount" type="text" inputmode="decimal" dir="ltr" value="${st.amount ?? ''}" placeholder="ر.س"></div>
    </div>
    <small class="hint" id="qhint"></small>
    <div id="placebox"><label for="place">الاستلام في</label><select id="place" name="place">${M.stockPlaces(cfg).map((p) => opt(p, p, st.place || MAIN)).join('')}</select></div>
    <div id="sewbox" class="note" hidden></div>
    <div class="grid2">
      <div><label for="payer">الدفع من</label><select id="payer" name="payer">${payers.map((p) => opt(p, payerAr(p), st.payer)).join('')}${!payers.includes(st.payer) && st.payer ? opt(st.payer, st.payer, st.payer) : ''}</select></div>
      <div><label for="type">النوع</label><select id="type" name="type">${opt('', 'اختيار', st.type)}${types.map((t) => opt(t, typeAr(t), st.type)).join('')}</select></div>
    </div>
    <label for="date">التاريخ</label><input id="date" name="date" type="date" value="${st.date}">
    <label for="remarks">ملاحظة</label><input id="remarks" name="remarks" value="${esc(st.remarks || '')}" maxlength="200">
    <p class="err" role="alert" hidden></p>
    <button class="btn" type="submit">${rec ? 'حفظ التعديل' : 'حفظ'}</button>
  </form>`;
  const f = $('#f', main);
  const stock = stockNow(rec ? (m) => m.pid !== rec.id : null);
  function draw() {
    const item = f.item.value, it = (cfg.items || []).find((i) => i.key === item);
    const stocky = item === 'Scarf' || (it && (it.group === 'supply' || it.group === 'pack'));
    $('#placebox', f).hidden = !stocky;
    $('#qhint', f).textContent = item === 'Scarf' ? 'تُضاف للمخزون «كل الألوان». مرتجع للمورد = كمية بالسالب.' : cfg.sewing?.[item] ? 'الكمية = عدد الشالات المخيطة.' : !item ? 'مصروف لا يدخل المخزون.' : stocky ? 'تُضاف للمخزون. مرتجع = كمية بالسالب.' : 'تكلفة فقط، لا يدخل المخزون.';
    const sew = $('#sewbox', f);
    const q = num(f.qty.value);
    if (cfg.sewing?.[item] && q > 0) {
      const use = M.sewingUse(cfg, stock, item, q);
      sew.hidden = false;
      sew.textContent = 'يُخصم من المستلزمات: ' + use.map((u) => `${itemAr(u.item)} ${fmtN(u.qty)} من ${u.from}`).join('، ');
    } else sew.hidden = true;
    if (!f.type.value && !rec) {
      const guess = item === 'Scarf' ? 'Goods' : cfg.sewing?.[item] ? 'Manufacturing' : it?.group === 'pack' ? 'Packging' : it?.group === 'supply' ? 'Purchases' : '';
      if (guess) f.type.value = guess;
    }
  }
  draw();
  f.addEventListener('change', draw);
  f.addEventListener('input', (e) => { if (e.target.name === 'qty') draw(); });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('.err', f);
    const bad = (m) => { err.textContent = m; err.hidden = false; };
    const item = f.item.value;
    const qty = f.qty.value.trim() ? num(f.qty.value) : 0, amount = num(f.amount.value);
    if (!f.text.value.trim() && !item) return bad('الوصف مطلوب.');
    if (!Number.isFinite(amount)) return bad('المبلغ مطلوب (0 أو أكثر).');
    if (item && (!Number.isFinite(qty) || qty === 0)) return bad('الكمية مطلوبة لهذا الصنف.');
    if (item && (item === 'Scarf' || (cfg.items || []).find((i) => i.key === item && i.group !== 'cost')) && !Number.isInteger(qty)) return bad('الكمية رقم صحيح.');
    if (!f.date.value) return bad('التاريخ مطلوب.');
    const data = { date: f.date.value, text: f.text.value.trim(), remarks: f.remarks.value.trim(), item, qty: item ? qty : (qty || 0), amount, payer: f.payer.value, type: f.type.value, place: f.place.value };
    const pid = rec ? rec.id : newId('purchases');
    const moves = purchaseMoves(cfg, data, pid, stock).map((m) => ({ ...m, __id: newId('moves') }));
    data.moveIds = moves.map((m) => m.__id);
    const text = `${item ? 'شراء' : 'مصروف'}: ${data.text || itemAr(item)}${item ? ' ×' + qty : ''} — ${fmtSAR(amount)} (${payerAr(data.payer)})`;
    let res;
    if (rec) res = editRec('purchases', rec.id, data, 'تعديل: ' + text, { delMoves: rec.moveIds || [], addMoves: moves });
    else res = addRec('purchases', { ...data, __id: pid, src: 'manual' }, text, moves.map((m) => ['moves', m]));
    done(res, rec ? 'تم حفظ التعديل' : 'تم الحفظ', rec ? '#rec/purchases/' + rec.id : '#history?f=purchases');
  });
}

// ---------------------------------------------------------------- bank (partners)
export function formBank(main, rec) {
  const money = S.money || {};
  const st = rec ? { ...rec, dir: (rec.amount || 0) < 0 ? 'out' : 'in', amount: Math.abs(rec.amount || 0) } : { date: today(), text: '', partner: '', amount: '', dir: 'in', remarks: '' };
  main.innerHTML = `${head(rec ? 'تعديل حركة بنك' : 'حساب البنك', rec ? '#rec/bank/' + rec.id : '#more')}
  <form class="card form" id="f" novalidate>
    ${seg('dir', [['in', 'إيداع'], ['out', 'سحب أو دفع']], st.dir)}
    <label for="amount">المبلغ</label><input id="amount" name="amount" type="text" inputmode="decimal" dir="ltr" value="${st.amount}" placeholder="ر.س">
    <label for="partner">الشريك <small>(للإيداع)</small></label>
    <select id="partner" name="partner">${opt('', 'بدون', st.partner)}${(money.partners || []).map((p) => opt(p.key, payerAr(p.key), st.partner)).join('')}</select>
    <label for="text">الوصف</label><input id="text" name="text" value="${esc(st.text)}" maxlength="120">
    <label for="date">التاريخ</label><input id="date" name="date" type="date" value="${st.date || today()}">
    <label for="remarks">ملاحظة</label><input id="remarks" name="remarks" value="${esc(st.remarks || '')}">
    <p class="err" role="alert" hidden></p>
    <button class="btn" type="submit">حفظ</button>
  </form>`;
  const f = $('#f', main);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const amount = num(f.amount.value);
    const err = $('.err', f);
    if (!Number.isFinite(amount) || amount <= 0) { err.textContent = 'المبلغ مطلوب.'; err.hidden = false; return; }
    const dir = (f.querySelector('[name=dir]:checked') || {}).value || 'in';
    const data = { date: f.date.value, text: f.text.value.trim(), partner: f.partner.value, amount: dir === 'out' ? -amount : amount, remarks: f.remarks.value.trim() };
    const text = `بنك: ${dir === 'out' ? 'سحب' : 'إيداع'} ${fmtSAR(amount)}${data.partner ? ' (' + payerAr(data.partner) + ')' : ''} ${data.text}`;
    const res = rec ? editRec('bank', rec.id, data, 'تعديل: ' + text) : addRec('bank', { ...data, src: 'manual' }, text);
    done(res, 'تم الحفظ', '#history?f=bank');
  });
}
