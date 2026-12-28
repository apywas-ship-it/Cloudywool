// Stock screen: scarves by colour and place, supplies, packaging.
import { S, isPartner } from './data.js';
import * as M from './model.js';
import { esc, fmtN, fmtDate, fmtSAR } from './ui.js';
import { ALL_COLOURS, MAIN, itemAr, swatch } from './const.js';

let tab = 'scarf';
let showEmpty = false;

export function viewStock(main) {
  const cfg = S.cfg;
  const stock = M.computeStock({ cfg, moves: S.moves, sales: S.sales, counts: S.counts });
  const cm = isPartner() && S.money ? M.costModel(S.money, S.purchases) : null;
  const value = cm ? M.stockValue(cm, stock) : null;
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

  main.innerHTML = `
  <section class="hero card">
    <div class="hero-num"><b>${fmtN(ts.all)}</b><span>شال في كل الأماكن</span></div>
    <div class="chips">${Object.entries(ts.byPlace).filter(([, n]) => n).map(([p, n]) => `<span class="chip"><i>${esc(p)}</i> ${fmtN(n)}</span>`).join('') || '<span class="muted">لا يوجد</span>'}</div>
    ${value ? `<div class="hero-val">قيمة المخزون بالتكلفة: <b>${fmtSAR(Math.round(value.value))}</b></div>` : ''}
  </section>
  ${neg.length ? `<div class="note bad">إعادة جرد: ${neg.slice(0, 4).map((a) => `${esc(a.kind === 'scarf' ? a.item : itemAr(a.item))} في ${esc(a.place)} (${fmtN(a.n)})`).join('، ')}${neg.length > 4 ? '…' : ''}</div>` : ''}
  ${low.length ? `<div class="note warn">قارب على النفاد: ${low.map((a) => `${esc(itemAr(a.item))} (${fmtN(a.n)})`).join('، ')}</div>` : ''}
  <div class="seg" role="tablist">${seg}</div>
  ${body}
  <p class="foot muted">${lastCount ? `آخر جرد: ${fmtDate(lastCount.date)} (${esc(lastCount.place)})` : opening ? `الرصيد الافتتاحي من ملف الإكسل: ${fmtDate(opening.date)}` : ''}</p>`;

  main.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; viewStock(main); }));
  main.querySelector('#show-empty')?.addEventListener('change', (e) => { showEmpty = e.target.checked; viewStock(main); });
}

function scarves(cfg, stock, ts, cm) {
  const places = stock.places.filter((p) => ts.byPlace[p]);
  const others = places.filter((p) => p !== MAIN);
  const tags = [ALL_COLOURS, ...(cfg.colours || [])];
  const extra = Object.keys(ts.byItem).filter((t) => !tags.includes(t)); // colours no longer in the list
  const rows = [...tags, ...extra].map((tag) => {
    const total = ts.byItem[tag] || 0;
    const per = stock.places.map((p) => [p, stock.on.scarf[p]?.[tag] || 0]).filter(([, n]) => n);
    if (!total && !per.length && !showEmpty) return '';
    const atMain = stock.on.scarf[MAIN]?.[tag] || 0;
    const rest = per.filter(([p]) => p !== MAIN).map(([p, n]) => `${esc(short(p))} ${fmtN(n)}`).join(' · ');
    const bad = per.some(([, n]) => n < 0);
    const lowFlag = tag !== ALL_COLOURS && !bad && total > 0 && total <= Number(cfg.scarfLow ?? 1);
    return `<li class="row ${bad ? 'is-bad' : ''}">
      ${swatch(tag)}
      <div class="row-main"><b><span class="nm">${esc(tag)}</span>${bad ? '<em class="tag bad">جرد</em>' : lowFlag ? '<em class="tag warn">قليل</em>' : ''}</b>${rest ? `<small>${rest}</small>` : ''}</div>
      <div class="row-num"><span class="n">${fmtN(atMain)}</span><small>${esc(MAIN)}</small></div>
      <div class="row-num tot"><span class="n">${fmtN(total)}</span><small>الكل</small></div>
    </li>`;
  }).join('');
  const unsplit = stock.on.scarf[MAIN]?.[ALL_COLOURS] || 0;
  return `
  ${unsplit > 0 ? `<div class="note">${fmtN(unsplit)} شال في ${esc(MAIN)} بدون تفصيل ألوان. الجرد القادم يوزعها على الألوان.</div>` : ''}
  <ul class="list">${rows || '<li class="empty">لا يوجد شالات</li>'}</ul>
  <label class="check"><input type="checkbox" id="show-empty" ${showEmpty ? 'checked' : ''}> إظهار الألوان الفارغة</label>
  ${cm ? `<p class="muted small">سعر الشال بالتكلفة: ${fmtSAR(cm.scarf)} · التكلفة الكاملة للشال: ${fmtSAR(cm.bom)}</p>` : ''}`;
}

function items(cfg, stock, kind, cm) {
  const list = (cfg.items || []).filter((i) => i.group === kind);
  const t = M.totals(stock.on[kind]);
  const extra = Object.keys(t.byItem).filter((k) => !list.find((i) => i.key === k)).map((k) => ({ key: k, low: 0 }));
  const rows = [...list, ...extra].map((it) => {
    const total = t.byItem[it.key] || 0;
    const per = stock.places.map((p) => [p, stock.on[kind][p]?.[it.key] || 0]).filter(([, n]) => n);
    const bad = per.some(([, n]) => n < 0);
    const lowFlag = !bad && total <= (Number(it.low) || 0);
    const unit = cm ? cm.u[it.key] || 0 : 0;
    return `<li class="row ${bad ? 'is-bad' : ''}">
      <div class="row-main"><b><span class="nm">${esc(itemAr(it.key))}</span>${bad ? '<em class="tag bad">جرد</em>' : lowFlag ? '<em class="tag warn">قليل</em>' : ''}</b><small>${per.map(([p, n]) => `${esc(short(p))} ${fmtN(n)}`).join(' · ') || '—'}</small>
      ${cm && unit ? `<small class="muted">${fmtSAR(unit)} للحبة · ${fmtSAR(Math.round(total * unit))}</small>` : ''}</div>
      <div class="row-num tot"><span class="n">${fmtN(total)}</span><small>الكل</small></div>
    </li>`;
  }).join('');
  return `<ul class="list">${rows || '<li class="empty">لا يوجد</li>'}</ul>`;
}

const SHORT = { 'قطب الدين الخياط': 'قطب الدين', 'سليم الخياط': 'سليم' };
export const short = (p) => SHORT[p] || p;
