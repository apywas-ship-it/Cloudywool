// Reports for partners, in three tabs: profit (P&L, cash, break-even, best colours), stock (its cost, cost per
// unit, where the scarves went) and partners (what each put in, the bank, settlements, payments to come).
// One period for all: all time, a month, or dates picked. Balances are as they stood at the end of the period.
import { S } from './data.js';
import * as M from './model.js';
import { $, esc, fmtN, fmtSAR, fmtMonth, fmtDate, bdi, today, isDate } from './ui.js';
import { itemAr, payerAr, partyAr, typeAr, placeAr, OVERHEAD_ITEMS } from './const.js';

let period = 'all';
let custom = null; // { from, to } (both days included)
let tab = 'profit';
const TABS = [['profit', 'الأرباح'], ['stock', 'المخزون'], ['partners', 'الشركاء']];
const pct = (x) => (x === null || x === undefined ? '—' : bdi((x < 0 ? '\u2212' : '') + Math.abs(x * 100).toFixed(0) + '%'));
const money = (n) => `<span class="${n < -0.004 ? 'neg' : ''}" dir="ltr">${fmtN(Math.abs(n) < 0.005 ? 0 : n, 2)}</span>`;
const line = (label, n, cls = '') => `<tr class="${cls}"><th>${label}</th><td>${money(n)}</td></tr>`;
const dayAfter = (d) => new Date(Date.parse(d + 'T00:00:00Z') + 86400e3).toISOString().slice(0, 10);
const dayBefore = (d) => new Date(Date.parse(d + 'T00:00:00Z') - 86400e3).toISOString().slice(0, 10);

// The units shown in «تكلفة الوحدة»: scarves first, then supplies and packaging (each opens its card).
const UNIT_ROWS = (cfg) => [['scarf', 'fin', 'شال جاهز (متوسط متحرك)'], ['scarf', 'raw', 'شال خام'],
  ...(cfg.items || []).filter((i) => i.group === 'supply' || i.group === 'pack').map((i) => [i.group, i.key, itemAr(i.key)]), ['pack', M.PRINT, itemAr(M.PRINT)]];

export function viewReports(main, params) {
  const t = params?.get?.('t');
  if (t && TABS.some(([k]) => k === t)) tab = t;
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
  const ctx = { cfg, mon, data, range, asOf, label, now: !asOf, when: asOf ? `في ${fmtDate(asOf)}` : 'الآن', at: asOf ? (d) => M.upTo(d, asOf) : (d) => d || [] };
  const body = tab === 'stock' ? stockTab(ctx) : tab === 'partners' ? partnersTab(ctx) : profitTab(ctx);

  main.innerHTML = `
  <label class="sr" for="period">الفترة</label>
  <select id="period" class="period">${['all', ...months, 'custom'].map((m) => `<option value="${m}" ${m === period ? 'selected' : ''}>${m === 'all' ? 'من البداية' : m === 'custom' ? 'فترة محددة…' : fmtMonth(m)}</option>`).join('')}</select>
  ${period === 'custom' ? `<form class="card form range" id="range" novalidate><div class="grid2">
    <div><label for="from">من</label><input id="from" name="from" type="date" dir="ltr" value="${esc(custom.from)}" max="${esc(today())}"></div>
    <div><label for="to">إلى</label><input id="to" name="to" type="date" dir="ltr" value="${esc(custom.to)}" max="${esc(today())}"></div>
  </div></form>` : ''}
  <div class="seg rep-tabs" role="tablist">${TABS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${tab === k}" data-t="${k}">${l}</button>`).join('')}</div>
  ${body}`;
  $('#period', main).addEventListener('change', (e) => { period = e.target.value; viewReports(main); });
  $('#range', main)?.addEventListener('change', (e) => {
    const f = e.currentTarget, from = f.from.value, to = f.to.value;
    if (!isDate(from) || !isDate(to)) return;
    custom = from <= to ? { from, to } : { from: to, to: from };
    viewReports(main);
  });
  main.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.t;
    history.replaceState(null, '', '#reports?t=' + tab);
    viewReports(main);
  }));
}

// ---------------------------------------------------------------- profit
function profitTab({ cfg, mon, data, range, label, now }) {
  const stockNow = M.computeStock({ cfg, moves: S.moves, sales: S.sales, counts: S.counts });
  const r = M.pnl({ ...data, stock: stockNow, ...range });
  const allTime = range.from || range.to ? M.pnl({ ...data, stock: stockNow }) : r;
  const chans = Object.entries(r.byChannel);
  const V = now ? M.valuation(data) : null;
  const cmx = V ? M.perScarfCosts(V, mon) : null;
  const be = cmx ? M.breakEven(mon, cmx, allTime.cashLeft, S.sales) : null;
  const best = M.bestColours(S.sales.filter((s) => (!range.from || s.date >= range.from) && (!range.to || s.date < range.to)));
  return `
  <section class="card rep">
    <h2>الأرباح والخسائر <small>${esc(label)} · ر.س</small></h2>
    <table class="tbl">
      <tr><th>الشالات المباعة (صافي)</th><td>${fmtN(r.pieces)}</td></tr>
      ${chans.map(([c, n]) => line('الإيراد · ' + esc(c), n, 'sub')).join('')}
      ${line('إجمالي الإيراد', r.revenue, 'strong')}
      ${line(`تكلفة الشالات المباعة${r.pieces ? ` <small>(${fmtN(r.pieces)} × ${fmtN(r.scarfCost / r.pieces, 2)})</small>` : ''}`, -r.scarfCost)}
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
    <p class="muted small">كل شال أو صنف يخرج من المخزون بمتوسط تكلفته يوم خروجه، وتُثبَّت ولا تتغير بعدها. المشتريات (شالات، خياطة، إصلاح، مستلزمات، تغليف) تبقى في «المخزون» حتى البيع أو الإهداء أو التلف.</p>
  </section>

  <section class="card rep">
    <h2>الإيراد مقابل المدفوعات <small>${esc(label)}</small></h2>
    <table class="tbl">
      ${line('الإيراد', r.revenue)}
      ${line('كل المدفوعات', -r.cashOut)}
      ${line('الإيراد ناقص المدفوعات', r.cashLeft, 'strong total')}
    </table>
    <p class="muted small">ليس رصيد نقد: لا يشمل مكان المبالغ (البنك أو عند شريك). المدفوعات تشمل ما زال في المخزون.</p>
  </section>

  ${be ? `<section class="card rep">
    <h2>نقطة التعادل <small>شالات متبقية لاسترداد المصروف</small></h2>
    <table class="tbl">
      ${be.real !== null ? `<tr class="strong"><th>بمتوسط سعر البيع الفعلي (${fmtSAR(be.real)})</th><td>${be.realPieces === null ? '—' : fmtN(be.realPieces)}</td></tr>` : ''}
      <tr class="${be.real === null ? 'strong' : ''}"><th>بسعر البيع المحدد (${fmtSAR(be.price)})</th><td>${be.pieces === null ? '—' : fmtN(be.pieces)}</td></tr>
      ${line('ربح الشال بالسعر المحدد', be.perPiece, 'sub')}
    </table>
    <p class="muted small">${V.mode === 'map'
    ? `ربح الشال = السعر ناقص رسوم البطاقة (${fmtN(cmx.cardFee * 100, 1)}%) ومتوسط تكلفة الشال الجاهز ${fmtSAR(V.unit('fin'))} وكرت العناية وعلبة وإضافاتها.`
    : `ربح الشال = السعر ناقص رسوم البطاقة (${fmtN(cmx.cardFee * 100, 1)}%) وتكلفة الشال الكاملة ${fmtSAR(cmx.bom)} (شال ${fmtSAR(cmx.scarf)} + خياطة وطقطق وجلد وNFC وكرت العناية${cmx.overPerScarf ? ` + تصنيع إضافي ${fmtSAR(cmx.overPerScarf)}` : ''}) وعلبة وإضافاتها.`} السعر المحدد يتغير من الإعدادات.</p>
  </section>` : ''}

  <section class="card rep">
    <h2>أكثر الألوان مبيعاً <small>${esc(label)}</small></h2>
    ${best.length ? `<ol class="best">${best.map(([c, n]) => `<li><span>${esc(c)}</span><b>${fmtN(n)}</b></li>`).join('')}</ol>` : '<p class="muted">لا توجد مبيعات بالألوان في هذه الفترة.</p>'}
  </section>`;
}

// ---------------------------------------------------------------- stock
function stockTab({ cfg, data, asOf, now, when, at }) {
  const stock = M.computeStock({ cfg, moves: at(S.moves), sales: at(S.sales), counts: at(S.counts) });
  // before the opening count (28 Dec 2026) the app holds no stock figures
  const firstCount = (S.counts || []).filter((c) => !c.del && isDate(c.date)).map((c) => c.date).sort()[0];
  const noStock = asOf && firstCount && asOf < firstCount;
  const V = noStock ? null : M.valuation(data, asOf);
  const trail = M.scarfTrail(at(S.purchases), at(S.moves), at(S.sales), stock);
  // scarves a count found missing (or extra) since the opening point: a known difference, not an unknown place
  const counted = V?.mode === 'map' ? Object.values(V.L.costs).filter((c) => c.cat === 'count').reduce((a, c) => a + c.lines.filter((l) => l.k === 'raw' || l.k === 'fin').reduce((x, l) => x + l.q, 0), 0) : 0;
  trail.notPlaced -= counted;
  const byPlace = Object.entries(M.totals(stock.on.scarf).byPlace).filter(([, n]) => n);
  const unitRows = !V ? [] : V.mode === 'map' ? UNIT_ROWS(cfg).map(([g, k, l]) => [g, k, l, V.unit(k)]).filter(([, , , u]) => u)
    : [...Object.entries(V.cm.u).filter(([k]) => !k.startsWith('__') && !OVERHEAD_ITEMS.includes(k)).map(([k, u]) => ['', k, itemAr(k), u]),
      ...(V.cm.overPerScarf ? [['', '', 'تصنيع إضافي لكل شال (إصلاح وإكراميات وغيرها)', V.cm.overPerScarf]] : [])];
  // each unit opens its item's card (the scarves: one card for all colours)
  const link = (g, k) => (g && V?.mode === 'map' && now ? `#item/${g}?k=${encodeURIComponent(g === 'scarf' ? 'كل الألوان' : k === M.PRINT ? 'One-scarf box' : k)}` : '');
  return `
  <section class="card rep">
    <h2>المخزون ${esc(when)}</h2>
    ${V ? `<table class="tbl">
      <tr><th>الشالات في كل الأماكن</th><td>${fmtN(V.scarves)}</td></tr>
      ${byPlace.map(([p, n]) => `<tr class="sub"><th>${esc(placeAr(p))}</th><td>${fmtN(n)}</td></tr>`).join('')}
      ${V.mode === 'map' ? line(`الشالات (${fmtN(Math.round(V.finished))} جاهزة × ${fmtN(V.unit('fin'), 2)}، ${fmtN(Math.round(V.raw))} خام × ${fmtN(V.unit('raw'), 2)})`, V.parts.scarf) : line(`الشالات (${fmtN(V.finished)} جاهزة بالتكلفة الكاملة، والباقي بسعر الشال)`, V.parts.scarf)}
      ${line('المستلزمات', V.parts.supply)}
      ${line(V.mode === 'map' ? 'التغليف (مع طباعة العلب)' : 'التغليف', V.parts.pack)}
      ${line('المخزون بالتكلفة', V.value, 'strong')}
    </table>
    ${V.mode === 'map' ? '' : '<p class="muted small">قبل بدء المتوسط المتحرك (31 ديسمبر 2026): بمتوسط المشتريات حتى ذلك اليوم.</p>'}` : `<p class="muted">لا توجد أرقام مخزون قبل الجرد الافتتاحي (${esc(fmtDate(firstCount))}).</p>`}
  </section>

  ${unitRows.length ? `<section class="card rep">
    <h2>تكلفة الوحدة ${esc(when)}</h2>
    <table class="tbl units">
      ${unitRows.map(([g, k, l, u]) => { const h = link(g, k); return `<tr><th>${h ? `<a href="${esc(h)}">${esc(l)}</a>` : esc(l)}</th><td dir="ltr">${fmtN(u, 2)}</td></tr>`; }).join('')}
    </table>
    ${V.mode === 'map' ? `<p class="muted small">متوسط متحرك: يتغير مع كل شراء أو خياطة أو إصلاح، ولا يغيّر تكلفة ما خرج قبله.${now ? ' اضغط على أي صنف لترى كيف تكوّنت تكلفته.' : ''}</p>` : ''}
  </section>` : ''}

  <section class="card rep">
    <h2>مسار الشالات ${now ? 'منذ البداية' : 'حتى ' + esc(fmtDate(asOf))}</h2>
    ${noStock ? `<p class="muted">يبدأ بعد الجرد الافتتاحي (${esc(fmtDate(firstCount))}).</p>` : `<table class="tbl">
      <tr><th>المشترى</th><td>${fmtN(trail.bought)}</td></tr>
      <tr><th>مرتجع للمورد</th><td>${fmtN(trail.returned)}</td></tr>
      <tr><th>هدايا وعينات</th><td>${fmtN(trail.gifts)}</td></tr>
      <tr><th>تالف ومفقود</th><td>${fmtN(trail.waste)}</td></tr>
      <tr><th>المباع (صافي)</th><td>${fmtN(trail.sold)}</td></tr>
      ${counted ? `<tr><th>${counted > 0 ? 'نقص في الجرد' : 'زيادة في الجرد'}</th><td>${fmtN(Math.abs(counted))}</td></tr>` : ''}
      <tr><th>${now ? 'في المخزون الآن' : 'في المخزون'}</th><td>${fmtN(trail.inStock)}</td></tr>
      <tr class="strong ${trail.notPlaced ? 'badrow' : ''}"><th>غير معروف مكانه</th><td>${fmtN(trail.notPlaced)}</td></tr>
    </table>
    ${trail.notPlaced ? '<p class="note bad small">يوجد فرق: قد يكون هناك بيع أو نقل غير مسجّل.</p>' : '<p class="muted small">كل الشالات معروف مكانها.</p>'}`}
  </section>`;
}

// ---------------------------------------------------------------- partners
function partnersTab({ mon, range, now, when, at, label }) {
  const b = M.partnerBooks(mon, at(S.purchases), at(S.bank));
  const split = (r) => [
    r.spent ? `صرف ${fmtN(r.spent, 2)}` : '', r.deposited ? `أودع في البنك ${fmtN(r.deposited, 2)}` : '',
    r.fromBank ? `استلم من البنك ${fmtN(r.fromBank, 2)}` : '', r.paidPartner ? `دفع لشريك ${fmtN(r.paidPartner, 2)}` : '',
    r.fromPartner ? `استلم من شريك ${fmtN(r.fromPartner, 2)}` : '',
  ].filter(Boolean).join(' · ') || 'لا شيء بعد';
  const sugg = now ? M.settleSuggestions(b.rows) : [];
  const deposits = b.rows.filter((r) => r.deposited), outs = b.rows.filter((r) => r.fromBank);
  const inPeriod = b.settlements.filter((x) => (!range.from || x.date >= range.from) && (!range.to || x.date < range.to))
    .sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : (y.t || y.atMs) - (x.t || x.atMs)));
  const upcoming = now ? S.upcoming.filter((u) => !u.del && u.status !== 'paid').sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999')) : [];
  return `
  <section class="card rep">
    <h2>ما وضعه كل شريك ${esc(when)}</h2>
    <table class="tbl wide partners">
      <tr class="th"><th></th><th>ما وضعه</th><th>النسبة</th><th>المتفق</th><th>التسوية</th></tr>
      ${b.rows.map((r) => `<tr><th>${esc(payerAr(r.key))}<small>${esc(split(r))}</small></th><td>${money(r.put)}</td><td>${pct(r.pct)}</td><td>${pct(r.share)}</td><td>${money(r.settle)}</td></tr>`).join('')}
      <tr class="strong"><th>المجموع</th><td>${money(b.total)}</td><td></td><td></td><td></td></tr>
    </table>
    <p class="eq">المجموع ${bdi(fmtN(b.total, 2))} = صُرف ${bdi(fmtN(b.spent, 2))} + في البنك ${bdi(fmtN(b.bankBalance, 2))}${Math.abs(b.gap) > 0.005 ? ` ${b.gap > 0 ? '+' : '\u2212'} فرق ${bdi(fmtN(Math.abs(b.gap), 2))}` : ''}</p>
    ${Math.abs(b.gap) > 0.005 ? `<p class="note bad small">${[
    b.otherPaid ? `مصروفات بلا «الدفع من» معروف: ${fmtN(b.otherPaid, 2)}.` : '',
    b.bankPaid > b.bankOut - b.bankIn ? `مصروفات «من حساب البنك» ${fmtN(b.bankPaid, 2)} أكثر من مدفوعات البنك المسجلة ${fmtN(b.bankOut - b.bankIn, 2)}: سجّل الفرق في «حساب البنك» أو غيّر «الدفع من».` : '',
    b.bankPaid < b.bankOut - b.bankIn ? `مدفوعات من البنك بلا شريك ${fmtN(b.bankOut - b.bankIn, 2)} أكثر من المصروفات المسجلة «من حساب البنك» ${fmtN(b.bankPaid, 2)}.` : '',
  ].filter(Boolean).join(' ')}</p>` : ''}
    <p class="muted small">«ما وضعه» = ما صرفه بنفسه + ما أودعه في البنك − ما استلمه من البنك ± التسويات بين الشركاء. التسوية بالموجب = له، بالسالب = عليه.</p>
  </section>

  ${sugg.length ? `<section class="card rep">
    <h2>تسوية مقترحة</h2>
    <ul class="list sugg">${sugg.map((x) => `<li class="row"><div class="row-main"><b>من ${esc(partyAr(x.from))} إلى ${esc(partyAr(x.to))}</b><small>${bdi(fmtN(x.amount, 2))} ر.س</small></div><a class="btn slim" href="${esc(`#new/settle?from=${encodeURIComponent(x.from)}&to=${encodeURIComponent(x.to)}&amount=${x.amount}`)}">تسجيل</a></li>`).join('')}</ul>
    <p class="muted small">بعدها تصبح التسوية صفراً للجميع، ويبقى المجموع كما هو. يمكن الدفع عن طريق البنك أيضاً من «تسجيل تسوية».</p>
  </section>` : ''}

  <section class="card rep">
    <h2>حساب البنك ${esc(when)}</h2>
    <table class="tbl">
      ${deposits.map((r) => line('إيداع ' + esc(payerAr(r.key)), r.deposited, 'sub')).join('')}
      ${outs.map((r) => line('إلى ' + esc(payerAr(r.key)) + ' <small>(تسوية أو سحب)</small>', -r.fromBank, 'sub')).join('')}
      ${b.bankOut ? line('مصروفات دفعها البنك', -b.bankOut, 'sub') : ''}
      ${b.bankIn ? line('دخل آخر', b.bankIn, 'sub') : ''}
      ${line('الرصيد', b.bankBalance, 'strong')}
    </table>
    <p class="muted small">التسوية بين شريكين لا تمر بالبنك ولا تغيّر رصيده. <a href="#new/bank">حركة في حساب البنك</a></p>
  </section>

  <section class="card rep">
    <h2>التسويات المسجلة <small>${esc(label)}</small></h2>
    ${inPeriod.length ? `<ul class="list">${inPeriod.map((x) => { const p = M.settleParts(x); return `<li><a class="hrow" href="#rec/bank/${esc(x.id)}"><span class="ic">⇄</span><div class="row-main"><b>من ${esc(partyAr(p.from))} إلى ${esc(partyAr(p.to))}</b><small>${fmtDate(x.date)}${[x.text && x.text !== 'تسوية' ? x.text : '', x.remarks || ''].filter(Boolean).map((t) => ' · ' + esc(t)).join('')}</small></div><span class="amt">${fmtSAR(p.amount)}</span></a></li>`; }).join('')}</ul>` : '<p class="muted">لا توجد تسويات في هذه الفترة.</p>'}
    <a class="btn slim ghost" href="#new/settle">تسجيل تسوية</a>
  </section>

  ${upcoming.length ? `<section class="card rep"><h2>مدفوعات قادمة</h2><table class="tbl up">${upcoming.map((u) => `<tr><th>${esc(u.text)}${u.type ? ' <small>' + esc(typeAr(u.type)) + '</small>' : ''}</th><td>${u.amount ? money(u.amount) : '—'}</td><td class="act-cell"><a class="link" href="#new/purchase?up=${esc(u.id)}">تم الدفع</a></td></tr>`).join('')}</table>
    <p class="muted small">«تم الدفع» يفتح المصروف جاهزاً من الدفعة، وعند حفظه تُغلق الدفعة. <a href="#upcoming">كل المدفوعات القادمة</a></p></section>` : ''}`;
}
