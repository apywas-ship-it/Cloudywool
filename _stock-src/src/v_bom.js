// BOM (قائمة المواد): what a finished scarf and each kind of order use, at today's costs. Partners change the
// quantities here, in one place: what the factory's sewing uses per scarf, the packaging of a boxed order, the care
// card with each scarf, and the sewing price per scarf (also used by the projections). Sewing, sales and the
// projections read the same numbers.
import { S, isPartner, saveConfig } from './data.js';
import * as M from './model.js';
import * as P from './proj.js';
import { $, esc, fmtN, num, toast, errText, busy, bdi } from './ui.js';
import { itemAr } from './const.js';

const money2 = (n) => bdi(fmtN(n, 2));
// «1 ر.س + 1٪» for a card method, from the payment settings
export function feeText(mon, method) {
  const r = M.feeRule(mon, method);
  if (!r) return '';
  const pct = Math.round(r.rate * 10000) / 100;
  return `${method} ${r.fixed ? `${fmtN(r.fixed, r.fixed % 1 ? 2 : 0)} ر.س + ` : ''}${fmtN(pct, pct % 1 ? 2 : 0)}٪`;
}
let draft = null; // what is being edited on this device, until saved (kept while the screen redraws)
export const bomReset = () => { draft = null; };

export function viewBom(main) {
  const cfg = S.cfg, mon = S.money || {};
  const data = { cfg, money: mon, purchases: S.purchases, moves: S.moves, sales: S.sales, counts: S.counts };
  const V = M.valuation(data);
  const L = V.mode === 'map' ? V : null;
  const unit = L ? P.unitCosts(L) : (k) => (k === P.TISSUE ? 0 : V.unit(k) || 0);
  const ps = P.projSettings(mon, S.purchases);
  const rules = cfg.packRules || {};
  if (!draft) draft = { uses: P.scarfKit(cfg), perScarf: { ...(rules.perScarf || {}) }, perBox: { ...(rules.perBoxOrder || {}) }, tissue: Number(rules.tissuePerBox ?? 1), sew: ps.sewPrice, ship: { ...ps.ship } };
  const can = isPartner();
  const inp = (attr, v) => (can ? `<input ${attr} inputmode="decimal" dir="ltr" value="${esc(v)}">` : bdi(fmtN(v, Number.isInteger(Number(v)) ? 0 : 2)));
  const row = (label, qtyCell, u, key) => `<tr data-row="${esc(key)}"><th>${label}</th><td>${qtyCell}</td><td data-u>${money2(u)}</td><td data-c></td></tr>`;
  const raw = V.unit('raw'), fin = V.unit('fin');

  main.innerHTML = `<div id="bomwrap"><div class="formhead"><a class="back" href="#more" aria-label="رجوع">→</a><h1>قائمة المواد (BOM)</h1></div>
  <section class="card rep" id="bom">
    <h2>الشال الجاهز <small>شال جديد من الخام</small></h2>
    <table class="tbl wide bom"><tr class="th"><th></th><th>الكمية</th><th>للحبة</th><th>التكلفة</th></tr>
      ${row('شال خام <small class="u">متوسط المخزون</small>', bdi('1'), raw, 'raw')}
      <tr data-row="sew"><th>الخياطة كاملة <small class="u">مصنع كيان</small></th><td>${bdi('1')}</td><td>${inp('data-sew', draft.sew)}</td><td data-c></td></tr>
      ${Object.keys(draft.uses).map((k) => row(esc(itemAr(k)), inp(`data-use="${esc(k)}"`, draft.uses[k]), unit(k), 'use:' + k)).join('')}
      <tr class="strong"><th>تكلفة شال جديد</th><td></td><td></td><td id="newScarf"></td></tr>
    </table>
    <p class="muted small">متوسط الشال الجاهز في المخزون الآن ${money2(fin)}: فيه إصلاح الدفعة الأولى والإكراميات. الخياطة تخصم هذه الكميات من المستلزمات لكل شال.</p>
  </section>
  <section class="card rep">
    <h2>مع كل شال يُباع</h2>
    <table class="tbl wide bom"><tr class="th"><th></th><th>الكمية</th><th>للحبة</th><th>التكلفة</th></tr>
      ${Object.keys(draft.perScarf).map((k) => row(esc(itemAr(k)), inp(`data-ps="${esc(k)}"`, draft.perScarf[k]), unit(k), 'ps:' + k)).join('')}
    </table>
  </section>
  <section class="card rep">
    <h2>مع كل طلب بعلبة</h2>
    <table class="tbl wide bom"><tr class="th"><th></th><th>الكمية</th><th>للحبة</th><th>التكلفة</th></tr>
      ${row('العلبة <small class="u">شال واحد أو شالين، مع طباعتها</small>', bdi('1'), null, 'box')}
      ${row('ورق تغليف <small class="u">أي لون</small>', inp('data-tissue', draft.tissue), unit(P.TISSUE), 'tissue')}
      ${Object.keys(draft.perBox).map((k) => row(esc(itemAr(k)), inp(`data-pb="${esc(k)}"`, draft.perBox[k]), unit(k), 'pb:' + k)).join('')}
    </table>
  </section>
  <section class="card rep">
    <h2>الشحن لكل طلب <small>علينا، بعد ما يدفعه العميل</small></h2>
    <table class="tbl wide bom"><tr class="th"><th></th><th></th><th>ر.س</th><th></th></tr>
      <tr><th>طلب شال واحد</th><td></td><td>${inp('data-ship="single"', draft.ship.single)}</td><td></td></tr>
      <tr><th>عرض شالين</th><td></td><td>${inp('data-ship="offer"', draft.ship.offer)}</td><td></td></tr>
    </table>
    <p class="muted small">أوفلاين بدون شحن.</p>
  </section>
  <section class="card rep">
    <h2>تكلفة كل طلب اليوم</h2>
    <table class="tbl wide kit" id="kits"></table>
    <p class="muted small">الشال بمتوسطه الآن ${money2(fin)}. الأسعار وطريقة الدفع من «التوقعات»: ${fmtN(ps.cardShare)}٪ من الطلبات أونلاين بالبطاقة، منها مدى ${fmtN(ps.madaShare)}٪ (${esc(feeText(mon, 'مدى'))})، والباقي ${esc(feeText(mon, 'فيزا'))}.</p>
  </section>
  ${can ? '<p class="err" hidden></p><button class="btn" id="save" type="button">حفظ الكميات</button><p class="muted small center">التعديل هنا يغيّر ما تخصمه الخياطة والمبيعات من الآن، ولا يغيّر أي سجل سابق.</p>' : ''}</div>`;

  const box1 = unit(M.BOX_ITEMS[0]), box2 = unit(M.BOX_ITEMS[1]);
  function draw() {
    const set = (key, q, u) => { const tr = main.querySelector(`tr[data-row="${CSS.escape(key)}"]`); if (tr) tr.querySelector('[data-c]').innerHTML = money2(q * u); return q * u; };
    let total = set('raw', 1, raw) + set('sew', 1, draft.sew);
    for (const [k, q] of Object.entries(draft.uses)) total += set('use:' + k, q, unit(k));
    $('#newScarf', main).innerHTML = money2(total);
    for (const [k, q] of Object.entries(draft.perScarf)) set('ps:' + k, q, unit(k));
    const boxTr = main.querySelector('tr[data-row="box"]');
    boxTr.querySelector('[data-u]').innerHTML = `${money2(box1)} / ${money2(box2)}`;
    boxTr.querySelector('[data-c]').innerHTML = '';
    set('tissue', draft.tissue, unit(P.TISSUE));
    for (const [k, q] of Object.entries(draft.perBox)) set('pb:' + k, q, unit(k));
    // each kind of order, from the quantities above
    const kits = P.orderKits({ ...cfg, packRules: { ...rules, perScarf: draft.perScarf, perBoxOrder: draft.perBox, tissuePerBox: draft.tissue } });
    const ec = P.orderEconomics({ kits, unit, scarfCost: fin, prices: ps.prices, feeAt: P.feeAtFor(mon, ps), ship: draft.ship });
    const row2 = (label, f, cls = '') => `<tr class="${cls}"><th>${label}</th>${P.KINDS.map((k) => `<td>${money2(f(ec[k]))}</td>`).join('')}</tr>`;
    $('#kits', main).innerHTML = `<tr class="th"><th></th><th>شال واحد<small>علبة D19</small></th><th>عرض شالين<small>علبة T222</small></th><th>أوفلاين<small>بدون علبة</small></th></tr>
      ${row2('السعر', (x) => x.price)}${row2('الشالات', (x) => -x.scarves)}${row2('التغليف', (x) => -x.pack)}${row2('الشحن', (x) => -x.ship)}${row2('رسوم الدفع', (x) => -x.fee)}
      ${row2('الربح', (x) => x.profit, 'strong')}${row2('للشال', (x) => x.perScarf)}`;
  }
  draw();
  $('#bomwrap', main).addEventListener('input', (e) => {
    const t = e.target, v = num(t.value);
    if (!Number.isFinite(v) || v < 0) return;
    if (t.dataset.sew !== undefined) draft.sew = v;
    else if (t.dataset.use) draft.uses[t.dataset.use] = v;
    else if (t.dataset.ps) draft.perScarf[t.dataset.ps] = v;
    else if (t.dataset.pb) draft.perBox[t.dataset.pb] = v;
    else if (t.dataset.tissue !== undefined) draft.tissue = v;
    else if (t.dataset.ship) draft.ship[t.dataset.ship] = v;
    else return;
    draw();
  });
  $('#save', main)?.addEventListener('click', (e) => {
    const err = $('.err', main);
    const bad = (m) => { err.textContent = m; err.hidden = false; };
    const all = [draft.sew, draft.tissue, ...Object.values(draft.ship), ...Object.values(draft.uses), ...Object.values(draft.perScarf), ...Object.values(draft.perBox)];
    if (all.some((x) => !Number.isFinite(Number(x)) || Number(x) < 0)) return bad('أرقام غير صحيحة.');
    const c2 = JSON.parse(JSON.stringify(S.cfg));
    c2.sewing = c2.sewing || {};
    c2.sewing[P.SEWING] = { ...(c2.sewing[P.SEWING] || {}), uses: { ...draft.uses } };
    c2.packRules = { ...(c2.packRules || {}), perScarf: { ...draft.perScarf }, perBoxOrder: { ...draft.perBox }, tissuePerBox: draft.tissue };
    const m2 = JSON.parse(JSON.stringify(S.money || {}));
    m2.bomQty = { Scarf: 1, [P.SEWING]: 1, ...draft.uses, ...draft.perScarf };
    m2.proj = { ...(m2.proj || {}), sewPrice: draft.sew, ship: { ...draft.ship } };
    delete m2.proj.shipping; // shipping per order type now (single, offer)
    busy(e.currentTarget, async () => {
      try {
        await Promise.all([
          saveConfig('main', { sewing: c2.sewing, packRules: c2.packRules }, 'تعديل قائمة المواد (BOM)').done,
          saveConfig('money', { bomQty: m2.bomQty, proj: m2.proj }, 'تعديل قائمة المواد: الكميات والخياطة والشحن').done,
        ]);
        draft = null;
        toast('تم الحفظ', 'ok');
      } catch (err2) { bad(errText(err2)); }
    });
  });
}
