// Reports for partners: profit and loss, cash, stock value, partner balances, where the scarves went.
// Any period: all time, a month, or dates picked. The balances (stock and its cost, partners, bank, where the
// scarves went) are as they stood at the end of that period.
import { S } from './data.js';
import * as M from './model.js';
import { $, esc, fmtN, fmtSAR, fmtMonth, fmtDate, bdi, today, isDate } from './ui.js';
import { itemAr, payerAr, typeAr, placeAr, OVERHEAD_ITEMS } from './const.js';

let period = 'all';
let custom = null; // { from, to } (both days included)
const pct = (x) => (x === null || x === undefined ? '—' : bdi((x < 0 ? '\u2212' : '') + Math.abs(x * 100).toFixed(0) + '%'));
const money = (n) => `<span class="${n < 0 ? 'neg' : ''}" dir="ltr">${fmtN(n, 2)}</span>`;
const line = (label, n, cls = '') => `<tr class="${cls}"><th>${label}</th><td>${money(n)}</td></tr>`;
const dayAfter = (d) => new Date(Date.parse(d + 'T00:00:00Z') + 86400e3).toISOString().slice(0, 10);
const dayBefore = (d) => new Date(Date.parse(d + 'T00:00:00Z') - 86400e3).toISOString().slice(0, 10);

// The units shown in «تكلفة الوحدة»: scarves first, then supplies and packaging.
const UNIT_ROWS = (cfg) => [['fin', 'شال جاهز (متوسط متحرك)'], ['raw', 'شال خام'],
  ...(cfg.items || []).filter((i) => i.group === 'supply' || i.group === 'pack').map((i) => [i.key, itemAr(i.key)]), [M.PRINT, itemAr(M.PRINT)]];

export function viewReports(main) {
  const cfg = S.cfg, mon = S.money || {};
  const data = { cfg, money: mon, purchases: S.purchases, moves: S.moves, sales: S.sales, counts: S.counts };
  const months = M.months(S.sales, S.purchases, S.moves);
  if (period !== 'all' && period !== 'custom' && !months.includes(period)) period = 'all';
  const first = [S.sales, S.purchases, S.moves, S.counts, S.bank].flat().filter((r) => !r.del && isDate(r.date)).map((r) => r.date).sort()[0] || today();
  if (period === 'custom' && !custom) custom = { from: first, to: today() };

  // the period: P&L over [from, to); balances at its last day (asOf), or now
  let range = {}, asOf = null, label = 'من البداية';
  if (period === 'custom') {
    range = { from: custom.from, to: dayAfter(custom.to) };
    asOf = custom.to < today() ? custom.to : null;
    label = `${fmtDate(custom.from)} – ${fmtDate(custom.to)}`;
  } else if (period !== 'all') {
    range = M.monthRange(period);
    const last = dayBefore(range.to);
    asOf = last < today() ? last : null;
    label = fmtMonth(period);
  }
  const at = asOf ? (d) => M.upTo(d, asOf) : (d) => d || [];
  const r = M.pnl({ ...data, stock: M.computeStock({ cfg, moves: S.moves, sales: S.sales, counts: S.counts }), ...range });
  const stock = M.computeStock({ cfg, moves: at(S.moves), sales: at(S.sales), counts: at(S.counts) });
  // before the opening count (28 Dec 2026) the app holds no stock figures
  const firstCount = (S.counts || []).filter((c) => !c.del && isDate(c.date)).map((c) => c.date).sort()[0];
  const noStock = asOf && firstCount && asOf < firstCount;
  const V = noStock ? null : M.valuation(data, asOf);
  const bal = M.balances(mon, at(S.purchases), at(S.bank));
  const trail = M.scarfTrail(at(S.purchases), at(S.moves), at(S.sales), stock);
  const best = M.bestColours(M.upTo(S.sales, range.to ? dayBefore(range.to) : null).filter((s) => !range.from || s.date >= range.from));
  const chans = Object.entries(r.byChannel);
  const now = !asOf;
  const allTime = period === 'all' ? r : M.pnl({ ...data, stock });
  const cmx = V && now ? M.perScarfCosts(V, mon) : null;
  const be = cmx ? M.breakEven(mon, cmx, allTime.cashLeft, S.sales) : null;
  const upcoming = now ? S.upcoming.filter((u) => !u.del && u.status !== 'paid').sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')) : [];
  const whenTxt = now ? 'الآن' : `في ${fmtDate(asOf)}`;
  const byPlace = Object.entries(M.totals(stock.on.scarf).byPlace).filter(([, n]) => n);
  const unitRows = !V ? [] : V.mode === 'map' ? UNIT_ROWS(cfg).map(([k, l]) => [l, V.unit(k)]).filter(([, u]) => u)
    : [...Object.entries(V.cm.u).filter(([k]) => !k.startsWith('__') && !OVERHEAD_ITEMS.includes(k)).map(([k, u]) => [itemAr(k), u]),
      ...(V.cm.overPerScarf ? [['تصنيع إضافي لكل شال (إصلاح وإكراميات وغيرها)', V.cm.overPerScarf]] : [])];

  main.innerHTML = `
  <label class="sr" for="period">الفترة</label>
  <select id="period" class="period">${['all', ...months, 'custom'].map((m) => `<option value="${m}" ${m === period ? 'selected' : ''}>${m === 'all' ? 'من البداية' : m === 'custom' ? 'فترة محددة…' : fmtMonth(m)}</option>`).join('')}</select>
  ${period === 'custom' ? `<form class="card form range" id="range" novalidate><div class="grid2">
    <div><label for="from">من</label><input id="from" name="from" type="date" dir="ltr" value="${esc(custom.from)}" max="${esc(today())}"></div>
    <div><label for="to">إلى</label><input id="to" name="to" type="date" dir="ltr" value="${esc(custom.to)}" max="${esc(today())}"></div>
  </div></form>` : ''}

  <section class="card rep">
    <h2>الأرباح والخسائر <small>${esc(label)} · ر.س</small></h2>
    <table class="tbl">
      <tr><th>الشالات المباعة (صافي)</th><td>${fmtN(r.pieces)}</td></tr>
      ${chans.map(([c, n]) => line('الإيراد · ' + esc(c), n, 'sub')).join('')}
      ${line('إجمالي الإيراد', r.revenue, 'strong')}
      ${line('تكلفة الشالات المباعة', -r.scarfCost)}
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
      ${r.countDiff ? line('فروقات الجرد', -r.countDiff) : ''}
      ${line('صافي الربح', r.net, 'strong total')}
      <tr class="sub"><th>هامش صافي الربح</th><td>${pct(r.netMargin)}</td></tr>
    </table>
    <p class="muted small">التكلفة بالمتوسط المتحرك: كل شال أو صنف يخرج بمتوسط تكلفته يوم خروجه، وتُثبَّت ولا تتغير بعدها. المشتريات (شالات، خياطة، إصلاح، مستلزمات، تغليف) تبقى ضمن «المخزون بالتكلفة» حتى البيع أو الإهداء أو التلف.</p>
  </section>

  <section class="card rep">
    <h2>الإيراد مقابل المدفوعات <small>${esc(label)}</small></h2>
    <table class="tbl">
      ${line('الإيراد', r.revenue)}
      ${line('كل المدفوعات', -r.cashOut)}
      ${line('الإيراد ناقص المدفوعات', r.cashLeft, 'strong total')}
    </table>
    <p class="muted small">ليس رصيد نقد: لا يشمل مكان المبالغ (البنك أو عند شريك).</p>
  </section>

  <section class="card rep">
    <h2>المخزون ${esc(whenTxt)}</h2>
    ${V ? `<table class="tbl">
      <tr><th>الشالات في كل الأماكن</th><td>${fmtN(V.scarves)}</td></tr>
      ${byPlace.map(([p, n]) => `<tr class="sub"><th>${esc(placeAr(p))}</th><td>${fmtN(n)}</td></tr>`).join('')}
      ${V.mode === 'map' ? line(`الشالات (${fmtN(Math.round(V.finished))} جاهزة، ${fmtN(Math.round(V.raw))} خام)`, V.parts.scarf) : line(`الشالات (${fmtN(V.finished)} جاهزة بالتكلفة الكاملة، والباقي بسعر الشال)`, V.parts.scarf)}
      ${line('المستلزمات', V.parts.supply)}
      ${line(V.mode === 'map' ? 'التغليف (مع طباعة العلب)' : 'التغليف', V.parts.pack)}
      ${line('المخزون بالتكلفة', V.value, 'strong')}
    </table>
    ${V.mode === 'map' ? '' : '<p class="muted small">قبل بدء المتوسط المتحرك (31 ديسمبر 2026): بمتوسط المشتريات حتى ذلك اليوم.</p>'}` : `<p class="muted">لا توجد أرقام مخزون قبل الجرد الافتتاحي (${esc(fmtDate(firstCount))}).</p>`}
    ${be ? `<h3>نقطة التعادل: شالات متبقية لاسترداد المصروف</h3>
    <table class="tbl">
      ${be.real !== null ? `<tr class="strong"><th>بمتوسط سعر البيع الفعلي (${fmtSAR(be.real)})</th><td>${be.realPieces === null ? '—' : fmtN(be.realPieces)}</td></tr>` : ''}
      <tr class="${be.real === null ? 'strong' : ''}"><th>بسعر البيع المحدد (${fmtSAR(be.price)})</th><td>${be.pieces === null ? '—' : fmtN(be.pieces)}</td></tr>
      ${line('ربح الشال بالسعر المحدد', be.perPiece, 'sub')}
    </table>
    <p class="muted small">${V.mode === 'map'
    ? `ربح الشال = السعر ناقص رسوم البطاقة (${fmtN(cmx.cardFee * 100, 1)}%) ومتوسط تكلفة الشال الجاهز ${fmtSAR(V.unit('fin'))} (الشال والجلد وNFC والطقطق والخياطة والإصلاح والإكراميات) وكرت العناية وعلبة وإضافاتها.`
    : `ربح الشال = السعر ناقص رسوم البطاقة (${fmtN(cmx.cardFee * 100, 1)}%) وتكلفة الشال الكاملة ${fmtSAR(cmx.bom)} (شال ${fmtSAR(cmx.scarf)} + خياطة وطقطق وجلد وNFC وكرت العناية${cmx.overPerScarf ? ` + تصنيع إضافي ${fmtSAR(cmx.overPerScarf)}` : ''}) وعلبة وإضافاتها.`} السعر المحدد يتغير من الإعدادات.</p>` : ''}
  </section>

  <section class="card rep">
    <h2>الشركاء ${esc(whenTxt)}</h2>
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
    <h2>مسار الشالات ${now ? 'منذ البداية' : 'حتى ' + esc(fmtDate(asOf))}</h2>
    ${noStock ? `<p class="muted">يبدأ بعد الجرد الافتتاحي (${esc(fmtDate(firstCount))}).</p>` : `<table class="tbl">
      <tr><th>المشترى</th><td>${fmtN(trail.bought)}</td></tr>
      <tr><th>مرتجع للمورد</th><td>${fmtN(trail.returned)}</td></tr>
      <tr><th>هدايا وعينات</th><td>${fmtN(trail.gifts)}</td></tr>
      <tr><th>تالف ومفقود</th><td>${fmtN(trail.waste)}</td></tr>
      <tr><th>المباع (صافي)</th><td>${fmtN(trail.sold)}</td></tr>
      <tr><th>${now ? 'في المخزون الآن' : 'في المخزون'}</th><td>${fmtN(trail.inStock)}</td></tr>
      <tr class="strong ${trail.notPlaced ? 'badrow' : ''}"><th>غير معروف مكانه</th><td>${fmtN(trail.notPlaced)}</td></tr>
    </table>
    ${trail.notPlaced ? '<p class="note bad small">يوجد فرق: قد يكون هناك بيع أو نقل غير مسجّل.</p>' : '<p class="muted small">كل الشالات معروف مكانها.</p>'}`}
  </section>

  <section class="card rep">
    <h2>أكثر الألوان مبيعاً <small>${esc(label)}</small></h2>
    ${best.length ? `<ol class="best">${best.map(([c, n]) => `<li><span>${esc(c)}</span><b>${fmtN(n)}</b></li>`).join('')}</ol>` : '<p class="muted">لا توجد مبيعات بالألوان في هذه الفترة.</p>'}
  </section>

  ${unitRows.length ? `<section class="card rep">
    <h2>تكلفة الوحدة ${esc(whenTxt)}</h2>
    <table class="tbl">
      ${unitRows.map(([l, u]) => `<tr><th>${esc(l)}</th><td dir="ltr">${fmtN(u, 2)}</td></tr>`).join('')}
    </table>
    ${V.mode === 'map' ? '<p class="muted small">متوسط متحرك: يتغير مع كل شراء أو خياطة أو إصلاح، ولا يغيّر تكلفة ما خرج قبله.</p>' : ''}
  </section>` : ''}
  ${upcoming.length ? `<section class="card rep"><h2>مدفوعات قادمة</h2><table class="tbl up">${upcoming.map((u) => `<tr><th>${esc(u.text)}${u.type ? ' <small>' + esc(typeAr(u.type)) + '</small>' : ''}</th><td>${u.amount ? money(u.amount) : '—'}</td><td class="act-cell"><a class="link" href="#new/purchase?up=${esc(u.id)}">تم الدفع</a></td></tr>`).join('')}</table>
    <p class="muted small">«تم الدفع» يفتح المصروف جاهزاً من الدفعة، وعند حفظه تُغلق الدفعة. <a href="#upcoming">كل المدفوعات القادمة</a></p></section>` : ''}`;
  $('#period', main).addEventListener('change', (e) => { period = e.target.value; viewReports(main); });
  $('#range', main)?.addEventListener('change', (e) => {
    const f = e.currentTarget, from = f.from.value, to = f.to.value;
    if (!isDate(from) || !isDate(to)) return;
    custom = from <= to ? { from, to } : { from: to, to: from };
    viewReports(main);
  });
}
