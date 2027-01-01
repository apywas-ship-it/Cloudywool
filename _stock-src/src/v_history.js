// History of everything recorded, and the detail page of one record (edit / delete).
import { S, isPartner, delRec } from './data.js';
import * as M from './model.js';
import { $, esc, fmtN, fmtSAR, fmtDate, fmtWhen, toast } from './ui.js';
import { go } from './nav.js';
import { linkedMoves } from './v_forms.js';
import { KIND_AR, itemAr, typeAr, payerAr, partyAr, placeAr, swatch, nameOf, nameOfEmail } from './const.js';

const FILTERS = [['all', 'الكل'], ['moves', 'الحركات'], ['sales', 'المبيعات'], ['counts', 'الجرد'], ['purchases', 'المشتريات', true], ['bank', 'البنك', true], ['settle', 'التسويات', true]];
let shown = 120;
// Where the list was when a record was opened (its filter and scroll), so going back returns to the same spot.
// Kept while moving between that record and its edit form; any other screen forgets it.
let back = null;
export const historyBack = () => back?.hash || '#history';
export function keepHistoryPlace(screen) { if (!['history', 'rec', 'edit', 'item'].includes(screen)) back = null; }
// Another list (an item's card) opening a record: going back returns there, at the same spot.
export function rememberBack(hash) { back = { hash, y: window.scrollY }; }
export function restoreBack(hash) {
  if (back && back.hash === hash) { const y = back.y; window.scrollTo(0, y); requestAnimationFrame(() => window.scrollTo(0, y)); }
  back = null;
}

// The data the cost model reads, and a locked cost shown with its mark.
const books = () => ({ cfg: S.cfg, money: S.money, purchases: S.purchases, moves: S.moves, sales: S.sales, counts: S.counts });
const costText = (v, id) => fmtSAR(v) + (S.money?.locks?.[id] ? ' · مثبتة' : '');

function summary(col, r) {
  if (col === 'moves') {
    const lines = M.moveLines(r);
    const name = (k) => (r.kind === 'scarf' ? k : itemAr(k));
    const q = lines.reduce((a, l) => a + l.qty, 0);
    const what = r.src === 'purchase' ? 'من الشراء' : r.to === 'استهلاك الخياطة' ? 'استهلاك خياطة' : 'نقل';
    const one = lines.length === 1;
    return {
      icon: r.kind === 'scarf' && one ? swatch(lines[0].item) : '<span class="ic">⇄</span>',
      title: `${what} ${fmtN(q)} · ${one ? esc(name(lines[0]?.item || '')) : `${fmtN(lines.length)} ${r.kind === 'scarf' ? 'ألوان' : 'أصناف'}`}`,
      sub: `من ${esc(placeAr(r.from))} إلى ${esc(placeAr(r.to))}${r.raw ? ' · خام' : ''}${one ? '' : '<br>' + lines.map((l) => `${esc(name(l.item))} ×${fmtN(l.qty)}`).join('، ')}`,
    };
  }
  if (col === 'sales') {
    const q = M.saleQty(r);
    return { icon: '<span class="ic">↗</span>', title: `${r.ret || q < 0 ? 'مرتجع' : 'بيع'} ${fmtN(Math.abs(q))} · ${esc(r.channel || '')}`, sub: (r.lines || []).map((l) => `${esc(l.colour)} ×${fmtN(Math.abs(l.qty))}`).join('، '), right: fmtSAR(r.price || 0) };
  }
  if (col === 'counts') {
    const total = Object.values(r.lines || {}).reduce((a, n) => a + n, 0);
    return { icon: '<span class="ic">#</span>', title: `${r.opening ? 'رصيد افتتاحي' : 'جرد'} ${KIND_AR[r.kind] || ''} · ${esc(r.place)}`, sub: `المجموع ${fmtN(total)}` };
  }
  if (col === 'purchases') {
    return { icon: '<span class="ic">＋</span>', title: `${r.item ? 'شراء' : 'مصروف'} · ${esc(r.text || itemAr(r.item))}`, sub: `${r.item ? esc(itemAr(r.item)) + ' ×' + fmtN(r.qty) + ' · ' : ''}${esc(payerAr(r.payer))} · ${esc(typeAr(r.type))}`, right: fmtSAR(r.amount || 0) };
  }
  if (col === 'bank') {
    // a settlement: from one side to the other (a pair between two partners shows once)
    if (M.isSettle(r)) {
      const p = M.settleParts(r);
      const what = [r.text && r.text !== 'تسوية' ? r.text : '', r.remarks || ''].filter(Boolean).join(' · ');
      return { icon: '<span class="ic">⇄</span>', title: `تسوية: من ${esc(partyAr(p.from))} إلى ${esc(partyAr(p.to))}`, sub: [r.pair ? 'بين شريكين · لا تغيّر رصيد البنك' : '', esc(what)].filter(Boolean).join(' · '), right: fmtSAR(p.amount) };
    }
    const a = Number(r.amount) || 0;
    const title = r.partner ? (a < 0 ? `البنك · إلى ${esc(payerAr(r.partner))}` : `البنك · إيداع من ${esc(payerAr(r.partner))}`) : `البنك · ${a < 0 ? 'دفع' : 'إيداع'}`;
    return { icon: '<span class="ic">⌂</span>', title, sub: esc(r.text || ''), right: fmtSAR(a) };
  }
  return { title: col };
}

export function viewHistory(main, params) {
  const f = params.get('f') || 'all';
  const cols = (f === 'all' ? ['moves', 'sales', 'counts', 'purchases', 'bank'] : f === 'settle' ? ['bank'] : [f]).filter((c) => isPartner() || !['purchases', 'bank'].includes(c));
  let rows = [];
  for (const c of cols) for (const r of S[c] || []) {
    if (r.del) continue;
    if (c === 'moves' && r.src === 'purchase' && isPartner()) continue; // partners see these under the purchase
    if (c === 'bank' && r.pair && Number(r.amount) < 0) continue; // a settlement between partners: one line
    if (f === 'settle' && !M.isSettle(r)) continue;
    rows.push([c, r]);
  }
  rows.sort((a, b) => (a[1].date === b[1].date ? b[1].atMs - a[1].atMs : a[1].date < b[1].date ? 1 : -1));
  const total = rows.length;
  rows = rows.slice(0, shown);
  let lastDate = '';
  const items = rows.map(([c, r]) => {
    const s = summary(c, r);
    const hdr = r.date !== lastDate ? `<li class="dhead">${fmtDate(r.date)}</li>` : '';
    lastDate = r.date;
    return `${hdr}<li><a class="hrow" href="#rec/${esc(c)}/${esc(r.id)}">${s.icon || ''}<div class="row-main"><b>${s.title}</b><small>${s.sub || ''}</small><small class="who">${esc(nameOf(r))}${r.src === 'import' ? '' : ' · ' + fmtWhen(r.atMs)}${r.edBy ? ' · معدّل' : ''}${r.pending ? ' · <em class="tag warn">لم يُرسل بعد</em>' : ''}</small></div>${s.right ? `<span class="amt">${s.right}</span>` : ''}</a></li>`;
  }).join('');
  main.innerHTML = `
  <div class="filters">${FILTERS.filter(([, , p]) => !p || isPartner()).map(([k, l]) => `<a href="#history?f=${k}" class="chip-btn ${k === f ? 'on' : ''}">${l}</a>`).join('')}</div>
  <ul class="list hist">${items || '<li class="empty">لا يوجد شيء بعد</li>'}</ul>
  ${total > shown ? `<button class="btn ghost" id="more">عرض المزيد (${fmtN(total - shown)})</button>` : ''}`;
  $('#more', main)?.addEventListener('click', () => { shown += 200; viewHistory(main, params); });
  // the chosen filter in view (the row scrolls sideways on a phone); the page itself doesn't move
  const row = $('.filters', main), on = row?.querySelector('.on');
  if (on) { const a = on.getBoundingClientRect(), b = row.getBoundingClientRect(); if (a.left < b.left || a.right > b.right) row.scrollLeft += (a.left + a.width / 2) - (b.left + b.width / 2); }
  $('.hist', main)?.addEventListener('click', (e) => {
    if (e.target.closest('a.hrow')) back = { hash: location.hash || '#history', y: window.scrollY };
  });
  // back from a record: the same spot in the same list
  if (back && back.hash === (location.hash || '#history')) {
    const y = back.y;
    window.scrollTo(0, y);
    requestAnimationFrame(() => window.scrollTo(0, y));
  }
  back = null;
}

export function canEdit(col, r) {
  if (!r || r.del) return false;
  if (col === 'moves' && r.src === 'purchase') return false; // changed from the purchase
  if (isPartner()) return true;
  if (!['moves', 'sales', 'counts'].includes(col)) return false;
  return r.by === S.email && Date.now() - r.atMs < 24 * 3600e3 && (col !== 'moves' || r.src === 'manual');
}

export function viewRecord(main, col, id) {
  const r = (S[col] || []).find((x) => x.id === id);
  if (!r) { main.innerHTML = `<div class="card"><p>السجل غير موجود.</p><a href="${esc(historyBack())}">رجوع</a></div>`; return; }
  const s = summary(col, r);
  const kv = [];
  const add = (k, v) => { if (v !== undefined && v !== null && v !== '') kv.push([k, v]); };
  add('التاريخ', fmtDate(r.date));
  if (col === 'moves') {
    const lines = M.moveLines(r);
    add('النوع', KIND_AR[r.kind]);
    add(r.kind === 'scarf' ? 'الألوان' : 'الأصناف', lines.map((l) => `${r.kind === 'scarf' ? l.item : itemAr(l.item)} ×${fmtN(l.qty)}`).join('<br>'));
    add('العدد', fmtN(lines.reduce((a, l) => a + l.qty, 0))); add('من', placeAr(r.from)); add('إلى', placeAr(r.to));
    const k = isPartner() && S.money ? M.recordCost(books(), r.id) : null;
    if (k) add('التكلفة', costText(k.value, r.id) + (r.raw ? ' (خام)' : ''));
    else if (r.raw) add('التكلفة', 'خام: سعر الشال فقط');
  }
  if (col === 'sales') {
    add('القناة', r.channel); add('رقم الطلب', r.orderNo);
    add('الألوان', (r.lines || []).map((l) => `${l.colour} ×${fmtN(l.qty)}`).join('، '));
    add('المبلغ المدفوع', fmtSAR(r.price || 0)); add('الدفع', r.payment || '—'); add('الشحن', r.shipping ? fmtSAR(r.shipping) : '');
    add('العلبة', r.box ? itemAr(r.box) : 'بدون'); add('ورق التغليف', r.tissue ? itemAr(r.tissue) : 'بدون');
    add('التغليف المخصوم', Object.entries(r.pack || {}).filter(([, n]) => n).map(([k, n]) => `${itemAr(k)} ${n}`).join('، ') || 'لا شيء');
    add('خُصم من', r.place);
    if (isPartner() && S.money) {
      const k = M.recordCost(books(), r.id);
      const c = k ? { scarfCost: 0, packCost: 0, fee: k.fee || 0 } : M.saleCosts(M.costModel(S.money, S.purchases), r);
      if (k) for (const l of k.lines) { if (l.k === 'raw' || l.k === 'fin') c.scarfCost += l.q * l.u; else c.packCost += l.q * l.u; }
      const profit = (Number(r.price) || 0) - (Number(r.shipping) || 0) - c.fee - c.scarfCost - c.packCost;
      add('تكلفة الشالات', k ? costText(c.scarfCost, r.id) : fmtSAR(c.scarfCost)); add('تكلفة التغليف', fmtSAR(c.packCost)); if (c.fee) add('رسوم البطاقة', fmtSAR(c.fee));
      add('الربح', fmtSAR(profit));
    }
  }
  if (col === 'counts') {
    add('النوع', KIND_AR[r.kind]); add('المكان', r.place);
    const lines = Object.entries(r.lines || {}).filter(([, n]) => n);
    add('العدد', lines.length ? lines.map(([k, n]) => `${r.kind === 'scarf' ? k : itemAr(k)}: ${fmtN(n)}`).join('<br>') : 'صفر');
    const k = isPartner() && S.money ? M.recordCost(books(), r.id) : null;
    if (k && Math.abs(k.value) > 0.005) add('فرق الجرد بالتكلفة', costText(-k.value, r.id));
  }
  if (col === 'purchases') {
    add('الوصف', r.text); add('الصنف', r.item ? itemAr(r.item) : 'مصروف بدون صنف'); if (r.item) add('الكمية', fmtN(r.qty));
    if (r.item === M.PRINT) add('للعلبة', M.printBoxOf(r) ? itemAr(M.printBoxOf(r)) : 'غير محددة');
    add('المبلغ', fmtSAR(r.amount || 0)); add('الدفع من', payerAr(r.payer)); add('النوع', typeAr(r.type)); add('ملاحظة', r.remarks); if (r.sn) add('رقم في الإكسل', r.sn);
    const linked = S.moves.filter((m) => m.pid === r.id && !m.del);
    if (linked.length) add('أثره على المخزون', linked.flatMap((m) => M.moveLines(m).map((l) => `${m.kind === 'scarf' ? l.item : itemAr(l.item)} ${fmtN(l.qty)}: ${placeAr(m.from)} ← ${placeAr(m.to)}`)).join('<br>'));
  }
  let pairOf = null;
  if (col === 'bank' && M.isSettle(r)) {
    const p = M.settleParts(r);
    pairOf = r.pair ? S.bank.find((x) => x.pair === r.pair && x.id !== r.id && !x.del) : null;
    add('من', partyAr(p.from)); add('إلى', partyAr(p.to)); add('المبلغ', fmtSAR(p.amount));
    add('أثرها', r.pair ? `يزيد ما وضعه ${payerAr(p.from)} وينقص ما وضعه ${payerAr(p.to)} بالمبلغ نفسه، ولا يتغير رصيد البنك.`
      : p.from === 'Bank' ? `ينقص رصيد البنك وينقص ما وضعه ${payerAr(p.to)} بالمبلغ نفسه.` : `يزيد رصيد البنك ويزيد ما وضعه ${payerAr(p.from)} بالمبلغ نفسه.`);
    add('الوصف', r.text && r.text !== 'تسوية' ? r.text : ''); add('ملاحظة', r.remarks);
  } else if (col === 'bank') { add('المبلغ', fmtSAR(r.amount || 0)); add('الشريك', r.partner ? payerAr(r.partner) : ''); add('الوصف', r.text); add('ملاحظة', r.remarks); }
  add('ملاحظة', col !== 'purchases' && col !== 'bank' ? r.note : '');
  add('بواسطة', `${nameOf(r)}${r.src === 'import' ? '' : ' · ' + fmtWhen(r.atMs)}`);
  if (r.edBy) add('آخر تعديل', `${nameOfEmail(r.edBy)} · ${fmtWhen(r.edAtMs)}`);
  if (r.pending) add('الحالة', 'لم يُرسل بعد: يُرسل عند الاتصال');

  const editable = canEdit(col, r);
  main.innerHTML = `
  <div class="formhead"><a class="back" href="${esc(historyBack())}" aria-label="رجوع">→</a><h1>${s.title}</h1></div>
  <div class="card"><dl class="kv">${kv.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${typeof v === 'string' && v.includes('<br>') ? v.split('<br>').map(esc).join('<br>') : esc(v)}</dd>`).join('')}</dl></div>
  ${editable ? `<a class="btn" href="#edit/${esc(col)}/${esc(r.id)}">تعديل</a><button class="btn ghost danger" id="del" type="button">حذف</button>`
    : col === 'moves' && r.src === 'purchase' ? '<p class="muted small">هذه الحركة جزء من عملية شراء، وتُعدَّل من المشتريات.</p>'
      : !isPartner() ? '<p class="muted small">التعديل والحذف للشركاء، أو لمن أضاف السجل خلال 24 ساعة.</p>' : ''}`;
  $('#del', main)?.addEventListener('click', (e) => {
    const b = e.currentTarget;
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'تأكيد الحذف'; b.classList.add('armed'); return; }
    const title = s.title.replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, ' ');
    delRec(col, r.id, 'حذف: ' + title, { delMoves: col === 'purchases' ? linkedMoves(r.id) : [], also: pairOf ? [['bank', pairOf.id]] : [] });
    toast('تم الحذف', 'ok');
    go(historyBack());
  });
}
