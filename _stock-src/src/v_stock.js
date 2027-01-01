// Stock screen: scarves by colour and place, supplies, packaging.
import { S, isPartner } from './data.js';
import * as M from './model.js';
import { esc, fmtN, fmtDate, fmtSAR, bdi } from './ui.js';
import { ALL_COLOURS, MAIN, WASTE, FACTORY, itemAr, placeAr, swatch, sortColours, baseOf, placesOf } from './const.js';

let tab = 'scarf';
let showEmpty = false;

export function viewStock(main) {
  const cfg = S.cfg;
  const stock = M.computeStock({ cfg, moves: S.moves, sales: S.sales, counts: S.counts });
  // partners: what the stock cost (moving average once it has started)
  const cm = isPartner() && S.money ? M.valuation({ cfg, money: S.money, purchases: S.purchases, moves: S.moves, sales: S.sales, counts: S.counts }) : null;
  const value = cm;
  const al = M.alerts(cfg, stock);
  const neg = al.filter((a) => a.level === 'bad');
  const low = al.filter((a) => a.level === 'low');
  const ts = M.totals(stock.on.scarf);

  const seg = ['scarf', 'supply', 'pack'].map((k) => `<button type="button" role="tab" aria-selected="${tab === k}" data-tab="${k}">${{ scarf: 'الشالات', supply: 'المستلزمات', pack: 'التغليف' }[k]}</button>`).join('');
  let body = '';
  if (tab === 'scarf') body = scarves(cfg, stock, ts, cm);
  else body = items(cfg, stock, tab, cm);

  const lastDates = Object.values(stock.last).filter((c) => c.kind === tab && !c.opening);
  const lastCount = lastDates.sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const opening = Object.values(stock.last).find((c) => c.kind === tab && c.opening);

  // ready to sell = what the main store holds; everything else is away, raw or waiting for a fix
  const ready = ts.byPlace[MAIN] || 0;
  const others = Object.entries(ts.byPlace).filter(([p, n]) => n && p !== MAIN);
  main.innerHTML = `
  <section class="hero card">
    <div class="hero-num"><b>${fmtN(ready)}</b><span>جاهز في المخزن</span></div>
    <div class="chips"><span class="chip"><i>المجموع</i> ${bdi(fmtN(ts.all))}</span>${others.map(([p, n]) => `<span class="chip"><i>${esc(placeAr(p))}</i> ${bdi(fmtN(n))}</span>`).join('')}</div>
    ${value ? `<div class="hero-val">تكلفة المخزون: <b>${fmtSAR(Math.round(value.value))}</b></div>
    <div class="hero-val tabval">تكلفة ${{ scarf: 'الشالات', supply: 'المستلزمات', pack: 'التغليف' }[tab]}: <b>${fmtSAR(Math.round(value.parts[tab] || 0))}</b></div>` : ''}
  </section>
  ${neg.length ? `<div class="note bad">رصيد سالب: ${neg.slice(0, 4).map((a) => `${esc(a.kind === 'scarf' ? a.item : itemAr(a.item))} في ${esc(placeAr(a.place))} (${bdi(fmtN(a.n))})`).join('، ')}${neg.length > 4 ? '…' : ''}. يلزم تصحيح الحركة أو جرد المكان.</div>` : ''}
  ${low.length ? `<div class="note warn">قارب على النفاد: ${low.map((a) => `${esc(itemAr(a.item))} (${bdi(fmtN(a.n))})`).join('، ')}</div>` : ''}
  <div class="seg" role="tablist">${seg}</div>
  ${body}
  <p class="foot muted">${lastCount ? `آخر جرد: ${fmtDate(lastCount.date)} (${esc(placeAr(lastCount.place))})` : opening ? `الرصيد الافتتاحي من ملف الإكسل: ${fmtDate(opening.date)}` : ''}</p>`;

  main.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; viewStock(main); }));
  // a row opens the item's card: its expenses and movements
  main.querySelector('table.stk tbody')?.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-go]'); if (tr) location.hash = tr.dataset.go; });
  main.querySelector('#show-empty')?.addEventListener('change', (e) => { showEmpty = e.target.checked; viewStock(main); });
}

function scarves(cfg, stock, ts, cm) {
  const tags = [ALL_COLOURS, ...(cfg.colours || [])];
  const extra = Object.keys(ts.byItem).filter((t) => !tags.includes(t)); // colours no longer in the list
  const cols = columnsFor(stock, 'scarf');
  let prev = null;
  const rows = sortColours([...tags, ...extra]).map((tag) => {
    const total = ts.byItem[tag] || 0;
    const per = cols.map((p) => stock.on.scarf[p]?.[tag] || 0);
    if (!total && per.every((n) => !n) && !damaged(stock, 'scarf', tag) && !showEmpty) return '';
    const bad = stock.places.some((p) => (stock.on.scarf[p]?.[tag] || 0) < 0);
    const lowFlag = tag !== ALL_COLOURS && !bad && total > 0 && total <= Number(cfg.scarfLow ?? 1);
    const grp = prev !== null && baseOf(tag) !== prev;
    prev = baseOf(tag);
    return `<tr class="${[bad ? 'is-bad' : '', grp ? 'grp' : ''].filter(Boolean).join(' ')}" data-go="#item/scarf?k=${esc(encodeURIComponent(tag))}">
      <th class="name"><div>${swatch(tag)}<span class="nm">${esc(tag)}</span></div>${bad ? '<em class="tag bad">جرد</em>' : lowFlag ? '<em class="tag warn">قليل</em>' : ''}</th>
      ${per.map((n) => `<td class="${n ? '' : 'z'}">${n ? fmtN(n) : '·'}</td>`).join('')}
      <td class="tot">${fmtN(total)}</td>
      ${dmgCell(stock, 'scarf', tag)}
    </tr>`;
  }).join('');
  const unsplit = stock.on.scarf[MAIN]?.[ALL_COLOURS] || 0;
  return `
  ${unsplit > 0 ? `<div class="note">${fmtN(unsplit)} شال في ${esc(MAIN)} بدون تفصيل ألوان. الجرد القادم يوزعها على الألوان.</div>` : ''}
  <div class="tablewrap"><table class="stk">
    <thead><tr><th class="name">اللون</th>${cols.map((p) => `<th>${esc(short(p))}</th>`).join('')}<th class="tot">المجموع</th><th class="dmg">تالف</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="${cols.length + 3}" class="empty">لا يوجد شالات</td></tr>`}</tbody>
    <tfoot><tr><th class="name">المجموع</th>${cols.map((p) => `<td>${fmtN(ts.byPlace[p] || 0)}</td>`).join('')}<td class="tot">${fmtN(ts.all)}</td><td class="dmg">${fmtN(damagedTotal(stock, 'scarf'))}</td></tr></tfoot>
  </table></div>
  <p class="muted small">المجموع = الموجود في كل الأماكن. «تالف» خارج المجموع: التالف والمفقود من البداية. اضغط على أي لون لترى ${isPartner() ? 'مصروفاته و' : ''}حركاته.</p>
  <label class="check"><input type="checkbox" id="show-empty" ${showEmpty ? 'checked' : ''}> إظهار الألوان الفارغة</label>
  ${cm ? `<p class="muted small">${cm.mode === 'map' ? `متوسط تكلفة الشال: جاهز ${fmtSAR(cm.unit('fin'))} (${fmtN(Math.round(cm.finished))}) · خام ${fmtSAR(cm.unit('raw'))} (${fmtN(Math.round(cm.raw))})` : `سعر الشال بالتكلفة: ${fmtSAR(cm.unit('raw'))} · التكلفة الكاملة للشال: ${fmtSAR(cm.unit('fin'))}`}</p>` : ''}`;
}

function items(cfg, stock, kind, cm) {
  const list = (cfg.items || []).filter((i) => i.group === kind);
  const t = M.totals(stock.on[kind]);
  const extra = Object.keys(t.byItem).filter((k) => !list.find((i) => i.key === k)).map((k) => ({ key: k, low: 0 }));
  const cols = columnsFor(stock, kind);
  const rows = [...list, ...extra].map((it) => {
    const total = t.byItem[it.key] || 0;
    const per = cols.map((p) => stock.on[kind][p]?.[it.key] || 0);
    const bad = stock.places.some((p) => (stock.on[kind][p]?.[it.key] || 0) < 0);
    const lowFlag = !bad && total <= (Number(it.low) || 0);
    let unit = cm ? cm.unit(it.key) || 0 : 0;
    let worth = cm ? (cm.mode === 'map' ? cm.itemValue(it.key) : total * unit) : 0;
    if (cm?.mode === 'map' && M.BOX_ITEMS.includes(it.key) && !cm.L.printLinked) {
      // a printed box, before printing was part of each box's cost: the printing's value shared over the boxes held
      const boxes = M.BOX_ITEMS.reduce((a, k) => a + Math.max(0, cm.L.pools[k]?.q || 0), 0);
      unit += cm.unit(M.PRINT) || 0;
      worth += boxes > 0 ? (cm.L.pools[M.PRINT]?.v || 0) * Math.max(0, total) / boxes : 0;
    }
    return `<tr class="${bad ? 'is-bad' : ''}" data-go="#item/${kind}?k=${esc(encodeURIComponent(it.key))}">
      <th class="name"><div><span class="nm">${esc(itemAr(it.key))}</span></div>${bad ? '<em class="tag bad">جرد</em>' : lowFlag ? '<em class="tag warn">قليل</em>' : ''}
        ${cm && unit ? `<small class="muted">${fmtSAR(unit)} للحبة · القيمة ${fmtSAR(Math.round(worth))}</small>` : ''}</th>
      ${per.map((n) => `<td class="${n ? '' : 'z'}">${n ? fmtN(n) : '·'}</td>`).join('')}
      <td class="tot">${fmtN(total)}</td>
      ${dmgCell(stock, kind, it.key)}
    </tr>`;
  }).join('');
  return `<div class="tablewrap"><table class="stk">
    <thead><tr><th class="name">الصنف</th>${cols.map((p) => `<th>${esc(short(p))}</th>`).join('')}<th class="tot">المجموع</th><th class="dmg">تالف</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="${cols.length + 3}" class="empty">لا يوجد</td></tr>`}</tbody>
  </table></div>
  <p class="muted small">اضغط على أي صنف لترى ${isPartner() ? 'كيف تكوّنت تكلفته و' : ''}حركاته.</p>`;
}

// The store (and for scarves and supplies the factory) are always columns; any other place shows only while it
// holds something, so the table stays narrow on a phone (an empty «التصوير» or «يحتاج إصلاح» says nothing).
const FIXED = { scarf: [MAIN, FACTORY], supply: [MAIN, FACTORY], pack: [MAIN] };
function columnsFor(stock, kind) {
  const retired = new Set(placesOf(S.cfg).filter((p) => p.retired).map((p) => p.name));
  return stock.places.filter((p) => ((FIXED[kind] || [MAIN]).includes(p) && !retired.has(p)) || Object.values(stock.on[kind][p] || {}).some((n) => n));
}

const damaged = (stock, kind, item) => stock.flows[kind]?.[WASTE]?.[item] || 0;
const damagedTotal = (stock, kind) => Object.values(stock.flows[kind]?.[WASTE] || {}).reduce((a, n) => a + n, 0);
const dmgCell = (stock, kind, item) => { const n = damaged(stock, kind, item); return `<td class="dmg ${n ? '' : 'z'}">${n ? fmtN(n) : '·'}</td>`; };

const SHORT = { 'قطب الدين الخياط': 'قطب الدين', 'سليم الخياط': 'سليم' };
export const short = (p) => SHORT[p] || placeAr(p);
