// Reports for partners: profit and loss, cash, stock value, partner balances, where the scarves went.
import { S, editRec } from './data.js';
import * as M from './model.js';
import { $, esc, fmtN, fmtSAR, fmtMonth, toast, bdi } from './ui.js';
import { itemAr, payerAr, typeAr, OVERHEAD_ITEMS } from './const.js';

let period = 'all';
let armed = null; // upcoming payment waiting for a second tap
const pct = (x) => (x === null || x === undefined ? '—' : bdi((x < 0 ? '\u2212' : '') + Math.abs(x * 100).toFixed(0) + '%'));
const money = (n) => `<span class="${n < 0 ? 'neg' : ''}" dir="ltr">${fmtN(n, 2)}</span>`;
const line = (label, n, cls = '') => `<tr class="${cls}"><th>${label}</th><td>${money(n)}</td></tr>`;

export function viewReports(main) {
  const cfg = S.cfg, mon = S.money || {};
  const stock = M.computeStock({ cfg, moves: S.moves, sales: S.sales, counts: S.counts });
  const months = M.months(S.sales, S.purchases, S.moves);
  if (period !== 'all' && !months.includes(period)) period = 'all';
  const range = period === 'all' ? {} : M.monthRange(period);
  const r = M.pnl({ cfg, money: mon, purchases: S.purchases, sales: S.sales, moves: S.moves, stock, ...range });
  const allTime = period === 'all' ? r : M.pnl({ cfg, money: mon, purchases: S.purchases, sales: S.sales, moves: S.moves, stock });
  const cm = r.cm;
  const sv = M.stockValue(cm, stock);
  const be = M.breakEven(mon, cm, allTime.cashLeft, S.sales);
  const bal = M.balances(mon, S.purchases, S.bank);
  const trail = M.scarfTrail(S.purchases, S.moves, S.sales, stock);
  const best = M.bestColours(S.sales);
  const chans = Object.entries(r.byChannel);
  const upcoming = S.upcoming.filter((u) => !u.del && u.status !== 'paid');

  main.innerHTML = `
  <label class="sr" for="period">الفترة</label>
  <select id="period" class="period">${['all', ...months].map((m) => `<option value="${m}" ${m === period ? 'selected' : ''}>${m === 'all' ? 'من البداية' : fmtMonth(m)}</option>`).join('')}</select>

  <section class="card rep">
    <h2>الأرباح والخسائر <small>ر.س</small></h2>
    <table class="tbl">
      <tr><th>الشالات المباعة (صافي)</th><td>${fmtN(r.pieces)}</td></tr>
      ${chans.map(([c, n]) => line('الإيراد · ' + esc(c), n, 'sub')).join('')}
      ${line('إجمالي الإيراد', r.revenue, 'strong')}
      ${line('تكلفة الشالات المباعة (كاملة)', -r.scarfCost)}
      ${line('التغليف المستخدم', -r.packUsed)}
      ${line('رسوم البطاقة', -r.fees)}
      ${line('الشحن', -r.ship)}
      ${line('مجمل الربح', r.gross, 'strong')}
      <tr class="sub"><th>هامش مجمل الربح</th><td>${pct(r.margin)}</td></tr>
      ${line('التأسيس (حكومي)', -r.running.Government)}
      ${line('المتجر والموقع', -r.running.Store)}
      ${line('التسويق', -r.running.Marketing)}
      ${line('التصوير', -r.running.Photography)}
      ${line('النقل ومصاريف صغيرة', -r.running.Logistic)}
      ${line('عينات وتجارب وأخرى', -r.running.other)}
      ${line(`الهدايا والعينات (${fmtN(r.gifts)} شال)`, -r.giftsCost)}
      ${line(`التالف والمفقود (${fmtN(r.waste)} شال)`, -r.wasteCost)}
      ${line('صافي الربح', r.net, 'strong total')}
      <tr class="sub"><th>هامش صافي الربح</th><td>${pct(r.netMargin)}</td></tr>
    </table>
    <p class="muted small">المشتريات (شالات، خياطة، مستلزمات، تغليف) لا تُحتسب تكلفةً إلا عند البيع أو الإهداء أو التلف، وقبل ذلك تبقى ضمن «المخزون بالتكلفة».</p>
  </section>

  <section class="card rep">
    <h2>الإيراد مقابل المدفوعات</h2>
    <table class="tbl">
      ${line('الإيراد', r.revenue)}
      ${line('كل المدفوعات', -r.cashOut)}
      ${line('الإيراد ناقص المدفوعات', r.cashLeft, 'strong total')}
    </table>
    <p class="muted small">ليس رصيد نقد: لا يشمل مكان المبالغ (البنك أو عند شريك).</p>
  </section>

  <section class="card rep">
    <h2>المخزون الآن</h2>
    <table class="tbl">
      <tr><th>الشالات في كل الأماكن</th><td>${fmtN(sv.scarves)}</td></tr>
      ${line(`الشالات (${fmtN(sv.finished)} جاهزة بالتكلفة الكاملة، والباقي بسعر الشال)`, sv.parts.scarf)}
      ${line('المستلزمات', sv.parts.supply)}
      ${line('التغليف', sv.parts.pack)}
      ${line('المخزون بالتكلفة', sv.value, 'strong')}
    </table>
    <h3>نقطة التعادل: شالات متبقية لاسترداد المصروف</h3>
    <table class="tbl">
      ${be.real !== null ? `<tr class="strong"><th>بمتوسط سعر البيع الفعلي (${fmtSAR(be.real)})</th><td>${be.realPieces === null ? '—' : fmtN(be.realPieces)}</td></tr>` : ''}
      <tr class="${be.real === null ? 'strong' : ''}"><th>بسعر البيع المحدد (${fmtSAR(be.price)})</th><td>${be.pieces === null ? '—' : fmtN(be.pieces)}</td></tr>
      ${line('ربح الشال بالسعر المحدد', be.perPiece, 'sub')}
    </table>
    <p class="muted small">ربح الشال = السعر ناقص رسوم البطاقة (${fmtN(cm.cardFee * 100, 1)}%) وتكلفة الشال الكاملة ${fmtSAR(cm.bom)} (شال ${fmtSAR(cm.scarf)} + خياطة وطقطق وجلد وNFC وكرت العناية${cm.overPerScarf ? ` + تصنيع إضافي ${fmtSAR(cm.overPerScarf)}` : ''}) وعلبة وإضافاتها. السعر المحدد يتغير من الإعدادات.</p>
  </section>

  <section class="card rep">
    <h2>الشركاء</h2>
    <table class="tbl wide">
      <tr class="th"><th></th><th>دفع</th><th>النسبة</th><th>المتفق</th><th>التسوية</th></tr>
      ${bal.rows.map((b) => `<tr><th>${esc(payerAr(b.key))}</th><td>${money(b.paid)}</td><td>${pct(b.pct)}</td><td>${pct(b.share)}</td><td>${money(b.settle)}</td></tr>`).join('')}
      <tr class="strong"><th>المجموع</th><td>${money(bal.total)}</td><td></td><td></td><td></td></tr>
    </table>
    <p class="muted small">«دفع» = المدفوع مباشرة + الإيداع في البنك. التسوية بالموجب = له، بالسالب = عليه.</p>
    <table class="tbl">
      ${Object.entries(bal.byPayer).sort((a, b) => b[1] - a[1]).map(([k, n]) => line('مصروف من ' + esc(payerAr(k)), n, 'sub')).join('')}
      ${line('رصيد حساب البنك', bal.bankBalance, 'strong')}
    </table>
  </section>

  <section class="card rep">
    <h2>مسار الشالات منذ البداية</h2>
    <table class="tbl">
      <tr><th>المشترى</th><td>${fmtN(trail.bought)}</td></tr>
      <tr><th>مرتجع للمورد</th><td>${fmtN(trail.returned)}</td></tr>
      <tr><th>هدايا وعينات</th><td>${fmtN(trail.gifts)}</td></tr>
      <tr><th>تالف ومفقود</th><td>${fmtN(trail.waste)}</td></tr>
      <tr><th>المباع (صافي)</th><td>${fmtN(trail.sold)}</td></tr>
      <tr><th>في المخزون الآن</th><td>${fmtN(trail.inStock)}</td></tr>
      <tr class="strong ${trail.notPlaced ? 'badrow' : ''}"><th>غير معروف مكانه</th><td>${fmtN(trail.notPlaced)}</td></tr>
    </table>
    ${trail.notPlaced ? '<p class="note bad small">يوجد فرق: قد يكون هناك بيع أو نقل غير مسجّل.</p>' : '<p class="muted small">كل الشالات معروف مكانها.</p>'}
  </section>

  <section class="card rep">
    <h2>أكثر الألوان مبيعاً</h2>
    ${best.length ? `<ol class="best">${best.map(([c, n]) => `<li><span>${esc(c)}</span><b>${fmtN(n)}</b></li>`).join('')}</ol>` : '<p class="muted">لا توجد مبيعات بالألوان بعد.</p>'}
  </section>

  <section class="card rep">
    <h2>تكلفة الوحدة</h2>
    <table class="tbl">
      ${Object.entries(cm.u).filter(([k]) => !k.startsWith('__') && !OVERHEAD_ITEMS.includes(k)).map(([k, u]) => `<tr><th>${esc(itemAr(k))}</th><td dir="ltr">${fmtN(u, 2)}</td></tr>`).join('')}
      ${cm.overPerScarf ? `<tr><th>تصنيع إضافي لكل شال <small>(إصلاح وإكراميات وغيرها)</small></th><td dir="ltr">${fmtN(cm.overPerScarf, 2)}</td></tr>` : ''}
    </table>
  </section>
  ${upcoming.length ? `<section class="card rep"><h2>مدفوعات قادمة</h2><table class="tbl up">${upcoming.map((u) => `<tr><th>${esc(u.text)}${u.type ? ' <small>' + esc(typeAr(u.type)) + '</small>' : ''}</th><td>${u.amount ? money(u.amount) : '—'}</td><td class="act-cell"><button type="button" class="link ${armed === u.id ? 'armed' : ''}" data-paid="${esc(u.id)}" ${armed === u.id ? 'data-sure="1"' : ''}>${armed === u.id ? 'تأكيد' : 'تم الدفع'}</button></td></tr>`).join('')}</table>
    <p class="muted small">«تم الدفع» يُخفي الدفعة من القائمة فقط. إذا لم يكن المبلغ مسجّلاً في المشتريات، يُسجَّل من «شراء أو مصروف».</p></section>` : ''}`;
  $('#period', main).addEventListener('change', (e) => { period = e.target.value; viewReports(main); });
  main.querySelectorAll('[data-paid]').forEach((b) => b.addEventListener('click', () => {
    if (armed !== b.dataset.paid) { armed = b.dataset.paid; viewReports(main); return; }
    armed = null;
    const u = S.upcoming.find((x) => x.id === b.dataset.paid);
    if (!u) return;
    editRec('upcoming', u.id, { status: 'paid' }, 'دفعة قادمة تمّ دفعها: ' + (u.text || '')).done
      .then(() => toast('تم', 'ok')).catch(() => {});
  }));
}
