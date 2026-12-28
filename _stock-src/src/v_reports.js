// Reports for partners: profit and loss, cash, stock value, partner balances, where the scarves went.
import { S, editRec } from './data.js';
import * as M from './model.js';
import { $, esc, fmtN, fmtSAR, fmtMonth, toast, errText } from './ui.js';
import { itemAr, payerAr, typeAr } from './const.js';

let period = 'all';
let armed = null; // upcoming payment waiting for a second tap
const pct = (x) => (x === null || x === undefined ? '—' : (x * 100).toFixed(0) + '%');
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
  const be = M.breakEven(mon, cm, allTime.cashLeft);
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
      ${line('النقل ومصاريف صغيرة', -r.running.Logistic)}
      ${line('عينات وتجارب وأخرى', -r.running.other)}
      ${line(`الهدايا والعينات (${fmtN(r.gifts)} شال)`, -r.giftsCost)}
      ${line(`التالف والمفقود (${fmtN(r.waste)} شال)`, -r.wasteCost)}
      ${line('صافي الربح', r.net, 'strong total')}
      <tr class="sub"><th>هامش صافي الربح</th><td>${pct(r.netMargin)}</td></tr>
    </table>
    <p class="muted small">المشتريات (شالات، خياطة، مستلزمات، تغليف) ما تصير تكلفة إلا لما تنباع أو تُهدى أو تتلف. قبلها تبقى في «المخزون بالتكلفة».</p>
  </section>

  <section class="card rep">
    <h2>النقد</h2>
    <table class="tbl">
      ${line('الداخل (الإيراد)', r.revenue)}
      ${line('الخارج (كل المدفوعات)', -r.cashOut)}
      ${line('الصافي', r.cashLeft, 'strong total')}
    </table>
  </section>

  <section class="card rep">
    <h2>المخزون الآن</h2>
    <table class="tbl">
      <tr><th>الشالات في كل الأماكن</th><td>${fmtN(sv.scarves)}</td></tr>
      ${line('الشالات بسعر الشراء', sv.parts.scarf)}
      ${line('المستلزمات', sv.parts.supply)}
      ${line('التغليف', sv.parts.pack)}
      ${line('المخزون بالتكلفة', sv.value, 'strong')}
    </table>
    <h3>نقطة التعادل</h3>
    <table class="tbl">
      <tr><th>سعر البيع المفترض</th><td>${money(be.price)}</td></tr>
      ${line('الربح من الشال بعد تكلفته وعلبته', be.perPiece)}
      <tr class="strong"><th>شالات باقي تُباع لاسترجاع كل المصروف</th><td>${be.pieces === null ? '—' : fmtN(be.pieces)}</td></tr>
    </table>
    <p class="muted small">تكلفة الشال الكاملة: ${fmtSAR(cm.bom)} (شال ${fmtSAR(cm.scarf)} + خياطة وطقطق وجلد وNFC وكرت العناية).</p>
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
    <h2>وين راحت الشالات (من البداية)</h2>
    <table class="tbl">
      <tr><th>المشترى</th><td>${fmtN(trail.bought)}</td></tr>
      <tr><th>مرتجع للمورد</th><td>${fmtN(trail.returned)}</td></tr>
      <tr><th>هدايا وعينات</th><td>${fmtN(trail.gifts)}</td></tr>
      <tr><th>تالف ومفقود</th><td>${fmtN(trail.waste)}</td></tr>
      <tr><th>المباع (صافي)</th><td>${fmtN(trail.sold)}</td></tr>
      <tr><th>في المخزون الآن</th><td>${fmtN(trail.inStock)}</td></tr>
      <tr class="strong ${trail.notPlaced ? 'badrow' : ''}"><th>غير معروف مكانه</th><td>${fmtN(trail.notPlaced)}</td></tr>
    </table>
    ${trail.notPlaced ? '<p class="note bad small">فيه فرق: ممكن بيع أو نقل ما تسجّل.</p>' : '<p class="muted small">كل الشالات معروف مكانها.</p>'}
  </section>

  <section class="card rep">
    <h2>أكثر الألوان مبيعاً</h2>
    ${best.length ? `<ol class="best">${best.map(([c, n]) => `<li><span>${esc(c)}</span><b>${fmtN(n)}</b></li>`).join('')}</ol>` : '<p class="muted">ما فيه مبيعات بالألوان بعد.</p>'}
  </section>

  <section class="card rep">
    <h2>تكلفة الوحدة</h2>
    <table class="tbl">
      ${Object.entries(cm.u).filter(([k]) => !k.startsWith('__')).map(([k, u]) => `<tr><th>${esc(itemAr(k))}</th><td dir="ltr">${u.toFixed(u < 10 ? 3 : 2)}</td></tr>`).join('')}
    </table>
  </section>
  ${upcoming.length ? `<section class="card rep"><h2>مدفوعات قادمة</h2><table class="tbl up">${upcoming.map((u) => `<tr><th>${esc(u.text)}${u.type ? ' <small>' + esc(typeAr(u.type)) + '</small>' : ''}</th><td>${u.amount ? money(u.amount) : '—'}</td><td class="act-cell"><button type="button" class="link ${armed === u.id ? 'armed' : ''}" data-paid="${esc(u.id)}" ${armed === u.id ? 'data-sure="1"' : ''}>${armed === u.id ? 'تأكيد' : 'تم الدفع'}</button></td></tr>`).join('')}</table>
    <p class="muted small">«تم الدفع» يشيلها من القائمة فقط. المبلغ نفسه يُسجّل في «شراء أو مصروف».</p></section>` : ''}`;
  $('#period', main).addEventListener('change', (e) => { period = e.target.value; viewReports(main); });
  main.querySelectorAll('[data-paid]').forEach((b) => b.addEventListener('click', () => {
    if (armed !== b.dataset.paid) { armed = b.dataset.paid; viewReports(main); return; }
    armed = null;
    const u = S.upcoming.find((x) => x.id === b.dataset.paid);
    if (!u) return;
    editRec('upcoming', u.id, { status: 'paid' }, 'دفعة قادمة تمّ دفعها: ' + (u.text || '')).done
      .then(() => toast('تم', 'ok')).catch((e) => toast(errText(e), 'bad'));
  }));
}
