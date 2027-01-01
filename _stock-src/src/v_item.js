// One stock item (tapped on the stock page): how its cost came up, and every movement with what the stock
// held after it. Partners see both; the helper sees the movements.
import { S, isPartner } from './data.js';
import * as M from './model.js';
import { esc, fmtN, fmtSAR, fmtDate, bdi } from './ui.js';
import { rememberBack, restoreBack } from './v_history.js';
import { SUPPLIER, GIFTS, WASTE, USED, SEW_SINK, KIND_AR, OVERHEAD_ITEMS, SPREAD_ITEMS, itemAr, placeAr, payerAr, swatch, placesOf } from './const.js';

let filter = 'cost';
const signed = (n) => bdi((n > 0 ? '+' : n < 0 ? '\u2212' : '') + fmtN(Math.abs(n), Number.isInteger(n) ? 0 : 2));
const money = (n) => bdi(fmtN(n, 2));
const books = () => ({ cfg: S.cfg, money: S.money, purchases: S.purchases, moves: S.moves, sales: S.sales, counts: S.counts });
const OUT_AR = { [GIFTS]: 'هدية أو عينة', [WASTE]: 'تالف أو مفقود', [USED]: 'استخدام', [SUPPLIER]: 'مرتجع للمورد', [SEW_SINK]: 'استهلاك خياطة' };

export function viewItem(main, kind, key) {
  const cfg = S.cfg;
  if (!['scarf', 'supply', 'pack'].includes(kind) || !key) { location.hash = '#stock'; return; }
  const partner = isPartner() && !!S.money;
  if (!partner) filter = 'moves';
  const name = kind === 'scarf' ? key : itemAr(key);
  const stock = M.computeStock({ cfg, moves: S.moves, sales: S.sales, counts: S.counts });
  const byPlace = Object.entries(stock.on[kind]).map(([p, it]) => [p, it[key] || 0]).filter(([, n]) => n);
  const total = byPlace.reduce((a, [, n]) => a + n, 0);
  const V = partner ? M.valuation(books()) : null;
  const L = V?.mode === 'map' ? V.L : null;
  const box = M.BOX_ITEMS.includes(key);
  let costLine = '';
  if (V) {
    if (kind === 'scarf') costLine = `متوسط تكلفة الشال: جاهز <b>${fmtSAR(V.unit('fin'))}</b> · خام <b>${fmtSAR(V.unit('raw'))}</b>`;
    else if (box && L?.printLinked) costLine = `متوسط التكلفة مع الطباعة: <b>${fmtSAR(V.unit(key))}</b> للحبة · القيمة <b>${fmtSAR(Math.round(V.itemValue(key)))}</b>`;
    else if (box && L) costLine = `للحبة: العلبة ${fmtSAR(V.unit(key))} + الطباعة ${fmtSAR(V.unit(M.PRINT))} = <b>${fmtSAR(V.unit(key) + V.unit(M.PRINT))}</b>`;
    else costLine = `متوسط التكلفة: <b>${fmtSAR(V.unit(key))}</b> للحبة · القيمة <b>${fmtSAR(Math.round(V.itemValue(key)))}</b>`;
  }
  const body = filter === 'cost' && partner ? (kind === 'scarf' ? scarfCost(V, L) : itemCost(key, V, L, box)) : moves(kind, key, L, partner);
  main.innerHTML = `
  <div class="formhead"><a class="back" href="#stock" aria-label="رجوع">→</a><h1>${kind === 'scarf' ? swatch(key) + ' ' : ''}${esc(name)}</h1></div>
  <section class="card hero item-hero">
    <div class="hero-num"><b>${fmtN(total)}</b><span>${esc(KIND_AR[kind])} · في كل الأماكن</span></div>
    ${byPlace.length ? `<div class="chips">${byPlace.map(([p, n]) => `<span class="chip"><i>${esc(placeAr(p))}</i> ${bdi(fmtN(n))}</span>`).join('')}</div>` : ''}
    ${costLine ? `<div class="hero-val">${costLine}</div>` : ''}
  </section>
  ${partner ? `<div class="seg" role="tablist">${[['cost', 'المصروفات'], ['moves', 'الحركات']].map(([k, l]) => `<button type="button" role="tab" aria-selected="${filter === k}" data-f="${k}">${l}</button>`).join('')}</div>` : ''}
  ${body}`;
  main.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; viewItem(main, kind, key); }));
  main.querySelectorAll('a.hrow').forEach((a) => a.addEventListener('click', () => rememberBack(location.hash)));
  restoreBack(location.hash);
}

// ---- movements: oldest first, with what the stock held after each
function moves(kind, key, L, partner) {
  const stockSet = new Set(placesOf(S.cfg).filter((p) => p.kind === 'stock').map((p) => p.name));
  const rows = M.itemTrail(books(), kind, key).map((x) => {
    const r = x.r;
    let title = '', sub = '', own = null, href = `#rec/${x.col}/${r.id}`;
    if (x.col === 'opening') { title = 'الرصيد الافتتاحي'; sub = `جرد ملف الإكسل · ${fmtDate(r.date)}`; href = ''; }
    else if (x.col === 'moves') {
      own = M.moveLines(r).filter((l) => l.item === key).reduce((a, l) => a + l.qty, 0);
      const fromS = stockSet.has(r.from), toS = stockSet.has(r.to);
      if (r.src === 'purchase' && r.from === SUPPLIER) title = 'شراء';
      else if (fromS && toS) title = 'نقل';
      else if (fromS) title = OUT_AR[r.to] || 'إخراج';
      else title = 'رجوع للمخزون';
      sub = `من ${esc(placeAr(r.from))} إلى ${esc(placeAr(r.to))}${r.note ? ' · ' + esc(r.note) : ''}`;
      if (r.src === 'purchase') { const p = S.purchases?.find((q) => q.id === r.pid); if (p) href = `#rec/purchases/${p.id}`; }
    } else if (x.col === 'sales') {
      own = kind === 'scarf' ? -(r.lines || []).filter((l) => l.colour === key).reduce((a, l) => a + (Number(l.qty) || 0), 0) : -(Number(r.pack?.[key]) || 0);
      title = M.saleQty(r) < 0 || r.ret ? 'مرتجع بيع' : 'بيع';
      sub = `${esc(r.channel || '')}${r.orderNo ? ' #' + esc(r.orderNo) : ''} · ${esc(placeAr(r.place || ''))}`;
    } else {
      title = `جرد ${esc(placeAr(r.place))}`;
      sub = `العدد ${fmtN(Number(r.lines?.[key]) || 0)}${r.note ? ' · ' + esc(r.note) : ''}`;
    }
    if (!x.direct) sub += ' · من «كل الألوان»';
    // what it cost when it left stock (partners)
    let cost = '';
    const c = L?.costs[r.id];
    if (partner && c && x.col !== 'opening') {
      const ls = c.lines.filter((l) => (kind === 'scarf' ? l.k === 'raw' || l.k === 'fin' : l.k === key || (M.BOX_ITEMS.includes(key) && l.k === M.PRINT)));
      const n = kind === 'scarf' ? Math.abs(own || 0) : 0;
      const v = kind === 'scarf' && ls.length ? n * ls[0].u * Math.sign(ls[0].q || 1) : ls.reduce((a, l) => a + l.q * l.u, 0);
      if (ls.length && Math.abs(v) > 0.004) cost = `<small class="muted">التكلفة ${fmtSAR(v)}${S.money?.locks?.[r.id] ? ' · مثبتة' : ''}</small>`;
    }
    const moved = x.col === 'moves' && own && Math.abs(x.change) < 1e-9 ? `↔ ${fmtN(Math.abs(own))}` : signed(x.change);
    const inner = `<div class="row-main"><b>${title}</b><small>${fmtDate(r.date)} · ${sub}</small>${cost}</div><span class="amt">${moved}<small>الرصيد ${fmtN(x.after)}</small></span>`;
    return `<li>${href ? `<a class="hrow" href="${esc(href)}">${inner}</a>` : `<div class="hrow">${inner}</div>`}</li>`;
  });
  return `<ul class="list hist item-moves">${rows.join('') || '<li class="empty">لا توجد حركات</li>'}</ul>
  <p class="muted small">من الأقدم إلى الأحدث. «↔» نقل بين مكانين لا يغيّر المجموع. اضغط على أي سطر لفتح السجل.</p>`;
}

// ---- expenses: what built the cost of a supply or packaging item
function purchaseRows(list) {
  return list.map((p) => `<tr><th>${fmtDate(p.date, true)} · ${esc(p.text || itemAr(p.item))}<small>${esc(payerAr(p.payer))}</small></th><td>${fmtN(p.qty)}</td><td>${money(p.amount || 0)}</td><td>${p.qty ? money((p.amount || 0) / p.qty) : '—'}</td></tr>`).join('');
}
// list: which purchases build it (shown up to the opening); pool: the opening, what came after, and now;
// parts: what the opening unit is made of (a printed box: the box and its printing)
function costBlock(key, title, V, L, { list = (p) => p.item === key, pool = true, showPre = true, parts = null } = {}) {
  const ms = S.money?.mapStart;
  const all = (S.purchases || []).filter((p) => !p.del && list(p)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.t || a.atMs) - (b.t || b.atMs)));
  const pre = L ? all.filter((p) => !M.afterStart(ms, p)) : all;
  const q = pre.reduce((a, p) => a + (Number(p.qty) || 0), 0), amt = pre.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  const hist = L?.hist[key] || [];
  const open = hist.find((h) => h.kind === 'open');
  const later = hist.filter((h) => h.kind === 'buy');
  const pOf = (h) => { if (h.col === 'purchases') return S.purchases.find((p) => p.id === h.id); const m = S.moves.find((x) => x.id === h.id); return m?.pid ? S.purchases.find((p) => p.id === m.pid) : null; };
  return `<section class="card rep">
    <h2>${esc(title)}</h2>
    ${!showPre ? '' : pre.length ? `<h3>${L ? 'المشتريات حتى الافتتاح (31 ديسمبر)' : 'المشتريات'}</h3>
    <table class="tbl wide cost"><tr class="th"><th></th><th>الكمية</th><th>المبلغ</th><th>للحبة</th></tr>${purchaseRows(pre)}
      <tr class="strong"><th>المجموع</th><td>${fmtN(q)}</td><td>${money(amt)}</td><td>${q ? money(amt / q) : '—'}</td></tr></table>` : '<p class="muted">لا توجد مشتريات قبل الافتتاح.</p>'}
    ${pool && open ? `<p class="eq">الافتتاح: ${fmtN(open.q)} في المخزون × ${money(open.u || 0)} = ${money(open.v)}${parts ? `<br><small>للحبة: العلبة ${money(parts.box)} + الطباعة ${money(parts.print)}</small>` : ''}</p>` : ''}
    ${pool && later.length ? `<h3>بعد الافتتاح</h3><table class="tbl wide cost"><tr class="th"><th></th><th>الكمية</th><th>المبلغ</th><th>المتوسط بعدها</th></tr>
      ${later.map((h) => { const p = pOf(h); return `<tr><th>${fmtDate(h.date, true)} · ${esc(p?.text || 'شراء')}<small>${p ? esc((p.item === M.PRINT ? 'طباعة · ' : '') + payerAr(p.payer)) : ''}</small></th><td>${signed(h.dq)}</td><td>${money(h.dv)}</td><td>${h.u === null ? '—' : money(h.u)}</td></tr>`; }).join('')}</table>` : ''}
    ${pool && L ? `<p class="eq strong">الآن: ${fmtN(L.pools[key]?.q || 0)} × ${money(V.unit(key))} = ${money(L.pools[key]?.v || 0)}</p>` : ''}
  </section>`;
}
function itemCost(key, V, L, box) {
  if (box && L?.printLinked) {
    // a box and its own printing: one cost
    return `${costBlock(key, 'العلبة', V, L, { pool: false })}
    ${costBlock(key, 'الطباعة', V, L, { list: (p) => p.item === M.PRINT && M.printBoxOf(p) === key, pool: false })}
    ${costBlock(key, 'العلبة مطبوعة', V, L, { showPre: false, parts: S.money?.mapStart?.boxParts?.[key] })}
    <p class="muted small">طباعة العلبة جزء من تكلفتها: كل طباعة تُسجَّل على علبتها (شال واحد أو شالين). المتوسط المتحرك: كل شراء أو طباعة يغيّر المتوسط، وما يخرج من المخزون يخرج بالمتوسط يومها ولا يغيّره.</p>`;
  }
  return `${costBlock(key, box ? 'العلبة' : 'كيف تكوّن المتوسط', V, L)}
  ${box ? costBlock(M.PRINT, 'طباعة العلب (لكل علبة)', V, L) : ''}
  <p class="muted small">المتوسط المتحرك: كل شراء يغيّر المتوسط، وما يخرج من المخزون (بيع، استخدام، تالف) يخرج بالمتوسط يومها ولا يغيّره.</p>`;
}

// ---- expenses: the scarves (one cost for every colour)
const SCARF_GROUPS = [
  ['شراء الشالات', (p) => p.item === 'Scarf'],
  ['الخياطة', (p) => !!S.cfg?.sewing?.[p.item] || M.PRODUCTION.includes(p.item)],
  ['الإصلاح ومصاريف «تصنيع»', (p) => (OVERHEAD_ITEMS.includes(p.item) && !SPREAD_ITEMS.includes(p.item)) || (!p.item && p.type === 'Manufacturing')],
  ['الإكراميات والحمالي', (p) => SPREAD_ITEMS.includes(p.item)],
];
const HIST_AR = { open: 'الافتتاح', buy: 'شراء شالات', sew: 'خياطة', use: 'مستلزمات الخياطة', over: 'إصلاح أو إكرامية أو «تصنيع»' };
// what a finished and a raw scarf were made of at the opening (finished from finParts, raw from rawParts)
function openingTable(ms, fp) {
  const rp = ms.rawParts;
  const row = (label, f, r) => `<tr><th>${label}</th><td>${f === null ? '—' : money(f)}</td>${rp ? `<td>${r === null ? '—' : money(r)}</td>` : ''}</tr>`;
  const split = typeof fp.tips === 'number';
  return `<table class="tbl${rp ? ' wide cost' : ''}">
    ${rp ? '<tr class="th"><th></th><th>جاهز</th><th>خام</th></tr>' : ''}
    ${row('الشال', fp.scarf, rp ? rp.scarf : null)}
    ${row('الخياطة', fp.sewing, null)}
    ${row('الجلد وNFC والطقطق', fp.supplies, null)}
    ${split ? row('الإصلاح ومصاريف «تصنيع»', fp.overhead, null) + row('الإكراميات والحمالي', fp.tips, rp ? rp.tips || 0 : null)
    : row('الإصلاح والإكراميات ومصاريف «تصنيع»', fp.overhead, null)}
    ${row('أخرى (كروت وتقريب)', fp.other, null)}
    <tr class="strong"><th>المجموع</th><td>${money(ms.u.fin)}</td>${rp ? `<td>${money(ms.u.raw)}</td>` : ''}</tr>
  </table>`;
}
function scarfCost(V, L) {
  const ms = S.money?.mapStart;
  const parts = ms?.finParts;
  const pre = (S.purchases || []).filter((p) => !p.del && (!L || !M.afterStart(ms, p)));
  const groups = SCARF_GROUPS.map(([label, f]) => { const list = pre.filter(f); return [label, list, list.reduce((a, p) => a + (Number(p.amount) || 0), 0)]; }).filter(([, l]) => l.length);
  const later = L ? ['fin', 'raw'].flatMap((k) => (L.hist[k] || []).filter((h) => ['buy', 'sew', 'use', 'over'].includes(h.kind)).map((h) => ({ ...h, k })))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.t - b.t)) : [];
  const pName = (h) => { const id = h.col === 'moves' ? S.moves.find((m) => m.id === h.id)?.pid : h.id; return S.purchases.find((p) => p.id === id)?.text || ''; };
  return `${L ? `<section class="card rep">
    <h2>الآن</h2>
    <table class="tbl">
      <tr><th>شال جاهز (${fmtN(Math.round(L.finished))})</th><td>${money(V.unit('fin'))}</td></tr>
      <tr><th>شال خام (${fmtN(Math.round(L.raw))})</th><td>${money(V.unit('raw'))}</td></tr>
      <tr class="strong"><th>قيمة الشالات</th><td>${money(L.parts.scarf)}</td></tr>
    </table>
    <p class="muted small">التكلفة واحدة لكل الألوان: الجاهز له متوسط، والخام له متوسط.</p>
  </section>
  <section class="card rep">
    <h2>تكلفة الشال عند الافتتاح (31 ديسمبر)</h2>
    ${parts ? openingTable(ms, parts) : `<p class="eq">${money(ms.u.fin)}</p>`}
    <p class="muted small">الجاهز: كل ما صُرف على الشالات حتى الافتتاح، بعد ما خرج منها مع المبيعات والهدايا والتالف بتكلفته يومها، وبعد الخام بسعره (${money(ms.u.raw)}): الباقي على ${fmtN(Math.round(L.hist.fin?.find((h) => h.kind === 'open')?.q || 0))} شالاً جاهزاً.${ms.rawParts ? ' الإكراميات والحمالي بالتساوي على كل الشالات في المخزون، الجاهز والخام.' : ''}</p>
  </section>` : ''}
  <section class="card rep">
    <h2>${L ? 'ما صُرف حتى الافتتاح' : 'المصروفات'}</h2>
    ${groups.map(([label, list, sum]) => `<details class="grp"><summary><b>${esc(label)}</b><span>${money(sum)}</span></summary>
      <table class="tbl wide cost"><tr class="th"><th></th><th>الكمية</th><th>المبلغ</th><th>للحبة</th></tr>${purchaseRows(list)}</table></details>`).join('')}
    <p class="muted small">الجلد وNFC والطقطق في بطاقاتها في «المستلزمات».</p>
  </section>
  ${later.length ? `<section class="card rep">
    <h2>بعد الافتتاح</h2>
    <table class="tbl wide cost"><tr class="th"><th></th><th>العدد</th><th>المبلغ</th><th>المتوسط بعدها</th></tr>
      ${later.map((h) => `<tr><th>${fmtDate(h.date, true)} · ${esc(HIST_AR[h.kind] || h.kind)} · ${h.k === 'fin' ? 'جاهز' : 'خام'}<small>${esc(pName(h))}</small></th><td>${signed(h.dq)}</td><td>${money(h.dv)}</td><td>${h.u === null ? '—' : money(h.u)}</td></tr>`).join('')}
    </table>
    <p class="muted small">الخياطة تنقل الشالات من خام إلى جاهز مع الخياطة والمستلزمات. الإصلاح يُضاف للجاهز، والإكراميات والحمالي على كل الشالات في المخزون (جاهز وخام).</p>
  </section>` : ''}`;
}
