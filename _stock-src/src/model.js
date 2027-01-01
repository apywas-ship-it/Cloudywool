// Pure calculations: stock by place, costs, profit and loss, partner balances.
//  - stock = last count of a place + moves, sales and purchases recorded after that count
//  - costs: moving average from the opening point (money.mapStart, 31 Dec 2026), see ledger() below.
//    Before it, the workbook's rules: unit cost = everything paid for an item / quantity bought, and a
//    scarf in sales and gifts = full cost of one scarf (BOM). Every cost that left stock is locked (money.locks).
import { ALL_COLOURS, MAIN, SUPPLIER, GIFTS, WASTE, USED, TO_FIX, RAW, SEW_SINK, REPLACES, OVERHEAD_ITEMS, SPREAD_ITEMS, placesOf } from './const.js';

const live = (arr) => (arr || []).filter((r) => r && !r.del);
const DATE_RE = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const goodDate = (d) => typeof d === 'string' && DATE_RE.test(d);
// Order of records on the same date: the time the record was made on the phone (t), else the server time.
const ord = (r) => [String(r.date || ''), Number(r.t || r.atMs || 0)];
// A move holds one item (older records) or several lines of item and quantity.
export const moveLines = (m) => (Array.isArray(m.lines) ? m.lines : [{ item: m.item, qty: m.qty }])
  .map((l) => ({ item: l.item, qty: Number(l.qty) || 0 })).filter((l) => l.item && l.qty);
export const moveQty = (m) => moveLines(m).reduce((a, l) => a + l.qty, 0);
const after = (r, c) => {
  if (!c) return true;
  const [d1, t1] = ord(r), [d2, t2] = ord(c);
  return d1 > d2 || (d1 === d2 && t1 > t2);
};
const add = (obj, k1, k2, n) => {
  if (!n) return;
  const o = (obj[k1] ||= {});
  o[k2] = (o[k2] || 0) + n;
  if (Math.abs(o[k2]) < 1e-9) o[k2] = 0;
};
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function stockPlaces(cfg) {
  return placesOf(cfg).filter((p) => p.kind === 'stock').map((p) => p.name);
}
// Whether a place holds anything (scarves, supplies or packaging).
export function holdsStock(stock, place) {
  return ['scarf', 'supply', 'pack'].some((k) => Object.values(stock?.on?.[k]?.[place] || {}).some((n) => n));
}
// Stock places a form offers: the active ones; retired ones only while they still hold something (so it can be
// moved out or counted) when leftovers is on; and any place the record being edited already uses.
export function formStockPlaces(cfg, stock, keep = [], leftovers = true) {
  const out = placesOf(cfg).filter((p) => p.kind === 'stock' && (!p.retired || (leftovers && holdsStock(stock, p.name)))).map((p) => p.name);
  for (const k of keep) if (k && !out.includes(k)) out.push(k);
  return out;
}
export function outPlaces(cfg) {
  return placesOf(cfg).filter((p) => p.kind !== 'stock').map((p) => p.name);
}
export function kindOf(cfg, item) {
  if (item === ALL_COLOURS || (cfg?.colours || []).includes(item)) return 'scarf';
  const it = (cfg?.items || []).find((i) => i.key === item);
  return it ? it.group : null;
}

// Packaging a sale takes from stock, from the box/tissue picked and the per-order rules.
export function salePack(cfg, { box, tissue, qty }) {
  const pack = {};
  const q = Math.max(0, Number(qty) || 0);
  if (box) pack[box] = (pack[box] || 0) + 1;
  if (tissue) pack[tissue] = (pack[tissue] || 0) + Number(cfg?.packRules?.tissuePerBox ?? 1);
  const rules = cfg?.packRules || {};
  if (box) for (const [k, n] of Object.entries(rules.perBoxOrder || {})) pack[k] = (pack[k] || 0) + n;
  for (const [k, n] of Object.entries(rules.perScarf || {})) if (q) pack[k] = (pack[k] || 0) + n * q;
  return pack;
}
export const saleQty = (s) => (s.lines || []).reduce((a, l) => a + (Number(l.qty) || 0), 0);

// Latest count per kind|place.
export function latestCounts(counts) {
  const last = {};
  for (const c of live(counts)) {
    if (!goodDate(c.date)) continue; // a broken date must not freeze a place
    const k = c.kind + '|' + c.place;
    if (!last[k] || after(c, last[k])) last[k] = c;
  }
  return last;
}

export function computeStock({ cfg, moves, sales, counts }) {
  const places = stockPlaces(cfg);
  const isStock = new Set(places);
  const last = latestCounts(counts);
  const on = { scarf: {}, supply: {}, pack: {} }; // on[kind][place][item]
  for (const kind of Object.keys(on)) {
    for (const p of places) {
      on[kind][p] = {};
      const c = last[kind + '|' + p];
      if (c) for (const [item, n] of Object.entries(c.lines || {})) if (Number.isFinite(Number(n)) && Number(n)) on[kind][p][item] = Number(n);
    }
  }
  const flows = { scarf: {}, supply: {}, pack: {} }; // all time, to places that are not stock
  const counted = (kind, place, r) => isStock.has(place) && after(r, last[kind + '|' + place]);

  for (const m of live(moves)) {
    const kind = m.kind;
    if (!on[kind]) continue;
    const inTo = counted(kind, m.to, m), inFrom = counted(kind, m.from, m);
    for (const { item, qty: q } of moveLines(m)) {
      if (inTo) add(on[kind], m.to, item, q);
      if (inFrom) add(on[kind], m.from, item, -q);
      if (!isStock.has(m.to)) add(flows[kind], m.to, item, q);
      if (!isStock.has(m.from)) add(flows[kind], m.from, item, -q);
    }
  }
  for (const s of live(sales)) {
    const place = s.place || MAIN;
    for (const l of s.lines || []) {
      const q = Number(l.qty) || 0;
      if (counted('scarf', place, s)) add(on.scarf, place, l.colour, -q);
      add(flows.scarf, 'مباع', l.colour, q);
    }
    for (const [item, n] of Object.entries(s.pack || {})) {
      if (counted('pack', place, s)) add(on.pack, place, item, -Number(n));
      add(flows.pack, 'مباع', item, Number(n));
    }
  }
  // Scarves still counted as «كل الألوان» at a place cover colours taken out of it one by one.
  for (const p of places) {
    const at = on.scarf[p];
    for (const [item, n] of Object.entries(at)) {
      if (item === ALL_COLOURS || n >= 0 || !(at[ALL_COLOURS] > 0)) continue;
      const t = Math.min(-n, at[ALL_COLOURS]);
      at[item] = n + t; at[ALL_COLOURS] -= t;
    }
    for (const k of Object.keys(at)) if (at[k] === 0) delete at[k];
  }
  return { on, flows, last, places };
}

// How many of an item a place can give: its own count, plus unsplit scarves for a colour.
export function available(stock, kind, place, item) {
  const at = stock.on[kind]?.[place];
  if (!at) return null; // not a stock place: no limit
  const own = Math.max(0, at[item] || 0);
  return kind === 'scarf' && item !== ALL_COLOURS ? own + Math.max(0, at[ALL_COLOURS] || 0) : own;
}
// Lines that ask for more than a place holds (colours share the place's unsplit scarves).
export function shortfalls(stock, kind, place, lines) {
  const at = stock.on[kind]?.[place];
  if (!at) return [];
  const want = {};
  for (const l of lines) want[l.item] = (want[l.item] || 0) + (Number(l.qty) || 0);
  let pool = kind === 'scarf' ? Math.max(0, at[ALL_COLOURS] || 0) - (want[ALL_COLOURS] || 0) : 0;
  const out = [];
  if (kind === 'scarf' && pool < 0) { out.push({ item: ALL_COLOURS, want: want[ALL_COLOURS], have: Math.max(0, at[ALL_COLOURS] || 0) }); pool = 0; }
  for (const [item, q] of Object.entries(want)) {
    if (kind === 'scarf' && item === ALL_COLOURS) continue;
    const own = Math.max(0, at[item] || 0);
    let short = q - own;
    if (short > 0 && kind === 'scarf') { const t = Math.min(short, pool); pool -= t; short -= t; }
    if (short > 0) out.push({ item, want: q, have: q - short });
  }
  return out;
}

// Totals per item across stock places, and per place.
export function totals(onKind) {
  const byItem = {}, byPlace = {};
  let all = 0;
  for (const [p, items] of Object.entries(onKind || {})) {
    for (const [item, n] of Object.entries(items)) {
      byItem[item] = (byItem[item] || 0) + n;
      byPlace[p] = (byPlace[p] || 0) + n;
      all += n;
    }
  }
  return { byItem, byPlace, all };
}

// Warnings: negative stock (needs a recount) and low stock.
export function alerts(cfg, stock) {
  const out = [];
  for (const kind of ['scarf', 'supply', 'pack']) {
    for (const [p, items] of Object.entries(stock.on[kind])) {
      for (const [item, n] of Object.entries(items)) if (n < 0) out.push({ level: 'bad', kind, place: p, item, n });
    }
  }
  const lowOf = (item) => {
    const it = (cfg?.items || []).find((i) => i.key === item);
    return it ? Number(it.low) || 0 : Number(cfg?.scarfLow ?? 1);
  };
  for (const kind of ['supply', 'pack']) {
    const t = totals(stock.on[kind]).byItem;
    for (const it of (cfg?.items || []).filter((i) => i.group === kind)) {
      const n = t[it.key] || 0;
      if (n >= 0 && n <= lowOf(it.key)) out.push({ level: 'low', kind, item: it.key, n });
    }
  }
  return out;
}

// ---------- money (partners only) ----------
export function unitCosts(purchases) {
  const amt = {}, qty = {};
  for (const p of live(purchases)) {
    if (!p.item) continue;
    amt[p.item] = (amt[p.item] || 0) + (Number(p.amount) || 0);
    qty[p.item] = (qty[p.item] || 0) + (Number(p.qty) || 0);
  }
  const u = {};
  for (const k of Object.keys(amt)) u[k] = qty[k] ? amt[k] / qty[k] : 0;
  // all tissue colours together, as in the workbook's BOM
  let ta = 0, tq = 0;
  for (const k of Object.keys(amt)) if (k.startsWith('Tissue paper')) { ta += amt[k]; tq += qty[k]; }
  u.__tissueAvg = tq ? ta / tq : 0;
  return u;
}

export function costModel(money, purchases) {
  const u = unitCosts(purchases);
  const bomQty = money?.bomQty || {};
  const unit = (k) => u[k] || (REPLACES[k] || []).reduce((a, r) => a + (u[r] || 0), 0);
  // other manufacturing costs (repairs, tips, «تصنيع» expenses with no item), spread over every scarf bought
  let overhead = 0, scarves = 0;
  for (const p of live(purchases)) {
    if (p.item === 'Scarf') scarves += Number(p.qty) || 0;
    if (OVERHEAD_ITEMS.includes(p.item) || (!p.item && p.type === 'Manufacturing')) overhead += Number(p.amount) || 0;
  }
  const overPerScarf = scarves > 0 ? overhead / scarves : 0;
  const bom = Object.entries(bomQty).reduce((a, [k, n]) => a + unit(k) * Number(n || 0), 0) + overPerScarf;
  const scarf = u['Scarf'] || 0;
  const boxPrint = u['Box printing (per box)'] || 0;
  const extrasPerBox = boxPrint + u.__tissueAvg + (u['Sticker - inside'] || 0) + (u['Sticker - outside'] || 0) + (u['Story card'] || 0);
  const card = dearestCard(money, Number(money?.breakEven) || 199);
  return { u, bom, scarf, boxPrint, extrasPerBox, bomQty, overhead, overPerScarf, cardFee: card.rate, cardFixed: card.fixed, fees: money?.fees, legacyFee: Number(money?.cardFee ?? 0.03) };
}

const BOXES = ['One-scarf box', 'Two-scarf box'];
export function saleCosts(cm, s) {
  const q = saleQty(s);
  const price = Number(s.price) || 0;
  const scarfCost = q * cm.bom;
  let packCost = 0, boxes = 0;
  for (const [item, n] of Object.entries(s.pack || {})) {
    if (cm.bomQty[item]) continue; // e.g. care card: already in the scarf cost
    packCost += Number(n) * (cm.u[item] || 0);
    if (BOXES.includes(item)) boxes += Number(n);
  }
  packCost += boxes * cm.boxPrint;
  const fee = feeOf(feeRule({ fees: cm.fees, cardFee: cm.legacyFee ?? cm.cardFee }, s.payment), price);
  const ship = Number(s.shipping) || 0;
  return { q, price, scarfCost, packCost, fee, ship, profit: price - ship - fee - scarfCost - packCost };
}

const inRange = (d, from, to) => (!from || d >= from) && (!to || d < to);
const RUNNING = ['Government', 'Store', 'Marketing', 'Photography', 'Logistic'];

// Profit and loss for a period [from, to). With the moving average started, every cost is the one locked
// (or worked out) for its record; before that, the older averages of all purchases.
export function pnl(args) {
  const L = args.money?.mapStart ? ledgerOf(args) : null;
  return L ? pnlMap(args, L) : pnlAvg(args);
}

function pnlAvg({ cfg, money, purchases, sales, moves, stock, from, to }) {
  const cm = costModel(money, purchases);
  const S = live(sales).filter((s) => inRange(s.date, from, to));
  const r = { pieces: 0, revenue: 0, byChannel: {}, scarfCost: 0, packUsed: 0, fees: 0, ship: 0, orders: 0 };
  for (const s of S) {
    const c = saleCosts(cm, s);
    r.pieces += c.q; r.revenue += c.price; r.scarfCost += c.scarfCost; r.packUsed += c.packCost; r.fees += c.fee; r.ship += c.ship;
    r.byChannel[s.channel || '—'] = (r.byChannel[s.channel || '—'] || 0) + c.price;
    if (c.price > 0) r.orders += 1;
  }
  const M = live(moves).filter((m) => inRange(m.date, from, to));
  for (const m of M) {
    if (m.kind !== 'pack') continue;
    const n = (m.to === USED ? 1 : 0) - (m.from === USED ? 1 : 0);
    if (n) for (const l of moveLines(m)) r.packUsed += n * l.qty * (cm.u[l.item] || 0);
  }
  r.costOfSales = r.scarfCost + r.packUsed + r.fees + r.ship;
  r.gross = r.revenue - r.costOfSales;
  const P = live(purchases).filter((p) => inRange(p.date, from, to));
  r.running = {};
  let noItem = 0;
  // «تصنيع» expenses are part of the scarf cost, so they count when scarves are sold, not here
  for (const p of P) if (!p.item && p.type !== 'Manufacturing') noItem += Number(p.amount) || 0;
  for (const t of RUNNING) r.running[t] = P.filter((p) => !p.item && p.type === t).reduce((a, p) => a + (Number(p.amount) || 0), 0);
  r.running.other = noItem - RUNNING.reduce((a, t) => a + r.running[t], 0);
  let gifts = 0, rawGifts = 0, waste = 0;
  for (const m of M) {
    if (m.kind !== 'scarf') continue;
    const q = moveQty(m);
    const g = (m.to === GIFTS ? q : 0) - (m.from === GIFTS ? q : 0);
    gifts += g; if (m.raw) rawGifts += g;
    waste += (m.to === WASTE ? q : 0) - (m.from === WASTE ? q : 0);
  }
  r.giftsCost = gifts * cm.bom - rawGifts * (cm.bom - cm.scarf);
  r.wasteCost = waste * cm.bom;
  r.gifts = gifts; r.waste = waste;
  r.runningTotal = RUNNING.reduce((a, t) => a + r.running[t], 0) + r.running.other + r.giftsCost + r.wasteCost;
  r.net = r.gross - r.runningTotal;
  r.cashOut = P.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  r.cashLeft = r.revenue - r.cashOut;
  r.margin = r.revenue ? r.gross / r.revenue : null;
  r.netMargin = r.revenue ? r.net / r.revenue : null;
  r.cm = cm;
  return r;
}

// Finished scarves (store, photo shoot, to fix) are worth their full cost; raw ones and those at a tailor, the scarf price.
export const FINISHED = [MAIN, 'التصوير', TO_FIX];
export function stockValue(cm, stock) {
  let scarves = 0, finished = 0, value = 0;
  const parts = { scarf: 0, supply: 0, pack: 0 };
  for (const [kind, places] of Object.entries(stock.on)) {
    for (const [place, items] of Object.entries(places)) {
      for (const [item, n] of Object.entries(items)) {
        const full = kind === 'scarf' && FINISHED.includes(place);
        const unit = kind === 'scarf' ? (full ? cm.bom : cm.scarf) : cm.u[item] || 0;
        parts[kind] += n * unit;
        if (kind === 'scarf') { scarves += n; if (full) finished += n; }
      }
    }
  }
  value = parts.scarf + parts.supply + parts.pack;
  return { value, parts, scarves, finished };
}

// Scarves still to sell to get back everything spent. Profit per scarf = price, less the card fee (the dearest
// card: fixed + rate), the full scarf cost, a one-scarf box and the box extras. At the set price and at the real
// average price.
export function breakEven(money, cm, allTimeCashLeft, sales) {
  const per = (price) => price * (1 - cm.cardFee) - (cm.cardFixed || 0) - cm.bom - (cm.u['One-scarf box'] || 0) - cm.extrasPerBox;
  const need = (pp) => (allTimeCashLeft >= 0 ? 0 : pp > 0 ? Math.ceil(-allTimeCashLeft / pp - 1e-9) : null);
  const price = Number(money?.breakEven) || 0;
  let rev = 0, q = 0;
  for (const s of live(sales)) { const n = saleQty(s), p = Number(s.price) || 0; if (n > 0 && p > 0) { rev += p; q += n; } }
  const real = q ? rev / q : null;
  return { price, perPiece: per(price), pieces: need(per(price)), real, realPerPiece: real === null ? null : per(real), realPieces: real === null ? null : need(per(real)) };
}

export function balances(money, purchases, bank) {
  const P = live(purchases), B = live(bank);
  const byPayer = {};
  for (const p of P) byPayer[p.payer || '—'] = (byPayer[p.payer || '—'] || 0) + (Number(p.amount) || 0);
  const rows = (money?.partners || []).map((pt) => {
    const deposits = B.filter((b) => b.partner === pt.key).reduce((a, b) => a + (Number(b.amount) || 0), 0);
    return { key: pt.key, share: Number(pt.share) || 0, paid: (byPayer[pt.key] || 0) + deposits, direct: byPayer[pt.key] || 0, deposits };
  });
  const total = rows.reduce((a, r) => a + r.paid, 0);
  for (const r of rows) { r.pct = total ? r.paid / total : 0; r.should = r.share * total; r.settle = r.paid - r.should; }
  const bankBalance = B.reduce((a, b) => a + (Number(b.amount) || 0), 0);
  const spent = P.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  return { rows, total, byPayer, bankBalance, spent };
}

// Where every scarf went, from day one.
export function scarfTrail(purchases, moves, sales, stock) {
  const P = live(purchases).filter((p) => p.item === 'Scarf');
  const bought = P.filter((p) => p.qty > 0).reduce((a, p) => a + Number(p.qty), 0);
  let returned = -P.filter((p) => p.qty < 0).reduce((a, p) => a + Number(p.qty), 0);
  let gifts = 0, waste = 0;
  for (const m of live(moves)) {
    if (m.kind !== 'scarf') continue;
    const q = moveQty(m);
    if (m.src !== 'purchase') returned += (m.to === SUPPLIER ? q : 0) - (m.from === SUPPLIER ? q : 0);
    gifts += (m.to === GIFTS ? q : 0) - (m.from === GIFTS ? q : 0);
    waste += (m.to === WASTE ? q : 0) - (m.from === WASTE ? q : 0);
  }
  const sold = live(sales).reduce((a, s) => a + saleQty(s), 0);
  const inStock = totals(stock.on.scarf).all;
  return { bought, returned, gifts, waste, sold, inStock, notPlaced: bought - returned - gifts - waste - sold - inStock };
}

export function bestColours(sales, n = 5) {
  const by = {};
  for (const s of live(sales)) for (const l of s.lines || []) if (l.colour !== ALL_COLOURS) by[l.colour] = (by[l.colour] || 0) + Number(l.qty || 0);
  return Object.entries(by).filter(([, q]) => q > 0).sort((a, b) => b[1] - a[1]).slice(0, n);
}

// Supplies a sewing payment uses up: the tailor's own share first, then the main store.
export function sewingUse(cfg, stock, service, qty) {
  const rule = cfg?.sewing?.[service];
  if (!rule || !(qty > 0)) return [];
  const out = [];
  for (const [item, per] of Object.entries(rule.uses || {})) {
    let need = Number(per) * qty;
    const atTailor = Math.max(0, stock.on.supply?.[rule.tailor]?.[item] || 0);
    const fromTailor = Math.min(need, atTailor);
    if (fromTailor > 0) out.push({ item, qty: fromTailor, from: rule.tailor });
    need -= fromTailor;
    if (need > 0) out.push({ item, qty: need, from: MAIN });
  }
  return out;
}

export function months(...lists) {
  const set = new Set();
  for (const l of lists) for (const r of live(l)) if (goodDate(r.date)) set.add(r.date.slice(0, 7));
  return Array.from(set).sort().reverse();
}
export function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return { from: ym + '-01', to: next + '-01' };
}

// ---------- moving average cost (from the opening point, 31 Dec 2026) ----------
// Pools: «raw» scarves (not sewn yet), «fin» finished scarves, each supply and packaging item, and box printing.
//  - A purchase adds what it cost to its pool when its stock arrives (or leaves, for a return to the supplier).
//  - Sewing («الخياطة كاملة» ×N) turns N raw scarves into finished ones: their raw cost, the supplies the sewing
//    uses and the sewing price. Repairs, tips and every other «تصنيع» cost go to the finished scarves in stock.
//  - What leaves stock (sale, gift, damage, use, a count that finds less) leaves at the average of that moment.
//    That cost is locked (money.locks[record id] = { u: { pool: unit }, f: card fee rate, fx: fixed fee, fm: the
//    payment method }), so nothing recorded
//    later changes it. Records before the opening point are locked at the cost the app showed when they were made.
// Tips and porters go on every scarf in stock (raw and finished, by count); repairs and other manufacturing costs
// on the finished ones. Once mapStart.printLinked is set, box printing is part of its own box's cost (printBoxOf);
// before that it was one pool shared by every box.
// money.mapStart = { date, t, raw: raw scarves, print: printed boxes, u: { pool: unit cost at the opening } }:
// the opening stock is what the app held at that moment (date, then time), valued at those units.
export const PRINT = 'Box printing (per box)';
export const BOX_ITEMS = ['One-scarf box', 'Two-scarf box'];
export const PRODUCTION = ['Full sewing'];
// Which box a printing purchase was for: the box saved on it, else the box code in its description (D19 is the
// one-scarf box, T222 the two-scarf box). Null when it can't tell (or names both).
export function printBoxOf(p) {
  if (BOX_ITEMS.includes(p?.box)) return p.box;
  const t = `${p?.text || ''} ${p?.remarks || ''}`;
  const pick = (one, two) => (one && !two ? BOX_ITEMS[0] : two && !one ? BOX_ITEMS[1] : null);
  return pick(/D19/i.test(t), /T222/i.test(t)) || pick(/صغير|شال واحد/.test(t), /كبير|شالين/.test(t));
}

// Payment fees per order: each card method has a fixed amount and a rate (money.fees, e.g. مدى 1 ر.س + 1%,
// فيزا 1 ر.س + 2%); the old «بطاقة» is a rate only (money.cardFee). Cash and transfers cost nothing.
export function feeRule(money, method) {
  const f = money?.fees?.[method];
  if (f) return { fixed: Number(f.fixed) || 0, rate: Number(f.rate) || 0 };
  if (method === 'بطاقة') return { fixed: 0, rate: Number(money?.cardFee ?? 0.03) };
  return null;
}
export const feeOf = (rule, price) => (rule && price > 0 ? rule.fixed + price * rule.rate : 0);
// The dearest card at a price: break-even counts every sale as paid with it, to be on the safe side.
export function dearestCard(money, price = 199) {
  const rules = Object.keys(money?.fees || {}).map((k) => feeRule(money, k));
  if (!rules.length) return { fixed: 0, rate: Number(money?.cardFee ?? 0.03) };
  return rules.reduce((a, b) => (feeOf(b, price) > feeOf(a, price) ? b : a));
}
const OUT_CAT = { [GIFTS]: 'gift', [WASTE]: 'waste', [USED]: 'used', [SUPPLIER]: 'waste' };
const tOf = (r) => Number(r.t || r.atMs || 0);
const PRI = { purchases: 0, moves: 1, sales: 2, counts: 3 };
const isScarfPool = (k) => k === 'raw' || k === 'fin';
// Whether a record comes after the opening point of the moving average (date, then the time it was made).
export const afterStart = (ms, r) => !!ms && (String(r.date || '') > ms.date || (String(r.date || '') === ms.date && tOf(r) > Number(ms.t || 0)));
export const upTo = (arr, d) => (d ? (arr || []).filter((r) => String(r.date || '') <= d) : arr || []);

export function ledger({ cfg, money, purchases, moves, sales, counts }, upto = null) {
  const ms = money?.mapStart;
  if (!ms || !goodDate(ms.date) || !ms.u) return null;
  if (upto && upto < ms.date) return null;
  const locks = money.locks || {};
  const K = [ms.date, Number(ms.t) || 0];
  const places = stockPlaces(cfg), isStock = new Set(places);
  const group = {};
  for (const it of cfg?.items || []) group[it.key] = it.group;

  // every record, in the app's order: date, then the time it was made
  const ev = [];
  const push = (col, arr) => {
    for (const r of live(arr)) {
      const d = String(r.date || '');
      if (upto && d > upto) continue;
      if (col === 'counts' && !goodDate(r.date)) continue;
      ev.push({ col, r, d, t: tOf(r) });
    }
  };
  push('purchases', purchases); push('moves', moves); push('sales', sales); push('counts', counts);
  ev.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (a.t - b.t) || (PRI[a.col] - PRI[b.col])));
  const purch = {}, linked = {}, byOrder = {};
  for (const e of ev) {
    if (e.col === 'purchases') purch[e.r.id] = e.r;
    if (e.col === 'moves' && e.r.src === 'purchase' && e.r.pid) (linked[e.r.pid] ||= []).push(e.r);
    if (e.col === 'sales' && e.r.orderNo && !(e.r.lines || []).some((l) => Number(l.qty) < 0)) byOrder[e.r.orderNo] = e.r.id;
  }

  // stock by place (the same rules as computeStock), and totals: tot[SC] all scarves, tot[item] the rest
  const SC = '#scarf';
  const on = { scarf: {}, supply: {}, pack: {} };
  for (const k of Object.keys(on)) for (const p of places) on[k][p] = {};
  const tot = {};
  const tk = (kind, item) => (kind === 'scarf' ? SC : item);
  const phys = (kind, place, item, n) => {
    if (!n || !on[kind] || !isStock.has(place)) return;
    const o = on[kind][place];
    o[item] = (o[item] || 0) + n;
    tot[tk(kind, item)] = (tot[tk(kind, item)] || 0) + n;
  };

  // pools: value v; quantity = stock held (finished = all scarves - raw), raw and printing counted here
  const linkedPrint = !!ms.printLinked;
  const pool = {};
  const P = (k) => (pool[k] ||= { v: 0, last: k === PRINT && linkedPrint ? 0 : Math.max(0, Number(ms.u[k]) || 0) });
  let rawQ = 0, printQ = 0, opened = false;
  const qOf = (k) => (k === 'raw' ? rawQ : k === 'fin' ? (tot[SC] || 0) - rawQ : k === PRINT ? printQ : tot[k] || 0);
  const unitOf = (k) => {
    const p = P(k), q = qOf(k);
    if (q > 1e-9 && p.v > 1e-9) p.last = p.v / q;
    return p.last;
  };
  const openU = (k) => Math.max(0, Number(ms.u[k]) || 0);
  const lockU = (id, k) => { const x = locks[id]?.u?.[k]; return typeof x === 'number' && Number.isFinite(x) ? x : null; };
  const take = (l) => { P(l.k).v -= l.q * l.u; if (l.k === 'raw') rawQ -= l.q; if (l.k === PRINT) printQ -= l.q; };
  function open() {
    opened = true;
    const all = tot[SC] || 0;
    rawQ = Math.max(0, Math.min(Number(ms.raw) || 0, all));
    P('raw').v = rawQ * openU('raw');
    P('fin').v = (all - rawQ) * openU('fin');
    for (const [k, n] of Object.entries(tot)) if (k !== SC) P(k).v = n * openU(k);
    printQ = linkedPrint ? 0 : Number(ms.print) || 0;
    P(PRINT).v = printQ * openU(PRINT);
  }

  // what changed each pool, event by event (the item card shows how an average came up)
  const hist = {};
  const keysNow = () => new Set(['raw', 'fin', PRINT, ...Object.keys(pool), ...Object.keys(tot).filter((x) => x !== SC)]);
  const snap = () => { const o = {}; for (const k of keysNow()) o[k] = [qOf(k), P(k).v]; return o; };
  function trace(e, before, kind) {
    for (const k of keysNow()) {
      const [q0, v0] = before[k] || [0, 0], q = qOf(k), v = P(k).v;
      if (Math.abs(q - q0) < 1e-9 && Math.abs(v - v0) < 1e-6) continue;
      (hist[k] ||= []).push({ id: e.r?.id || '', col: e.col, date: e.d, t: e.t, kind, dq: q - q0, dv: v - v0, q, v, u: q > 1e-9 && v > 1e-9 ? v / q : null });
    }
  }
  const costs = {}, toLock = [];
  // lines: { k: pool, q: count out of stock (negative = back in), u: unit cost }
  function note(e, cat, lines, extra = {}) {
    const id = e.r.id;
    const c = { id, col: e.col, cat, date: e.r.date, lines, ...extra };
    c.value = lines.reduce((a, l) => a + l.q * l.u, 0);
    costs[id] = c;
    if (!e.post) return;
    const need = {};
    let miss = e.col === 'sales' && typeof locks[id]?.f !== 'number';
    for (const l of lines) if (lockU(id, l.k) === null) { need[l.k] = l.u; miss = true; }
    if (miss) toLock.push({ id, u: { ...(locks[id]?.u || {}), ...need }, ...(e.col === 'sales' ? { f: extra.rate, fx: extra.fixed, fm: extra.method } : {}) });
  }
  const unitFor = (e, k, fallback) => lockU(e.r.id, k) ?? (e.post ? fallback ?? unitOf(k) : openU(k));
  const stockItem = (item) => item === 'Scarf' || group[item] === 'supply' || group[item] === 'pack';

  function onPurchase(p) {
    const amt = Number(p.amount) || 0, q = Number(p.qty) || 0;
    if (!p.item) { if (p.type === 'Manufacturing') P('fin').v += amt; return 'over'; }
    if (stockItem(p.item)) { if (!(linked[p.id] || []).length) P(p.item === 'Scarf' ? 'raw' : p.item).v += amt; return 'buy'; }
    if (p.item === PRINT) {
      if (linkedPrint) {
        // printing is part of its box's cost; printing that names no box is shared over the boxes held, by count
        const box = printBoxOf(p), held = BOX_ITEMS.filter((k) => (tot[k] || 0) > 0);
        const all = held.reduce((a, k) => a + tot[k], 0);
        if (box) { P(box).v += amt; return 'buy'; }
        if (all > 0) { for (const k of held) P(k).v += amt * tot[k] / all; return 'buy'; }
      }
      printQ += q; P(PRINT).v += amt; return 'buy';
    }
    if (SPREAD_ITEMS.includes(p.item)) {
      // tips and porters: on every scarf in stock, raw and finished alike, by count
      const all = Math.max(0, tot[SC] || 0), rq = Math.max(0, Math.min(rawQ, all));
      if (all > 0) { P('raw').v += amt * rq / all; P('fin').v += amt * (all - rq) / all; } else P('fin').v += amt;
      return 'over';
    }
    if (PRODUCTION.includes(p.item)) {
      const n = Math.max(0, Math.min(q, rawQ));
      if (n > 0) { const u = unitOf('raw'); P('raw').v -= n * u; rawQ -= n; P('fin').v += n * u; }
    }
    P('fin').v += amt; // the sewing itself, repairs, any other manufacturing cost
    return PRODUCTION.includes(p.item) ? 'sew' : 'over';
  }

  function onMove(e) {
    const m = e.r, kind = m.kind;
    if (!on[kind]) return;
    const lines = moveLines(m);
    const fromS = isStock.has(m.from), toS = isStock.has(m.to);
    const pk = (item, place) => (kind === 'scarf' ? (m.raw || place === RAW ? 'raw' : 'fin') : item);
    const p = m.src === 'purchase' && m.pid ? purch[m.pid] : null;
    const buy = p && ((m.from === SUPPLIER && toS) || (fromS && m.to === SUPPLIER));
    const sew = (m.to === SEW_SINK && fromS) || (m.from === SEW_SINK && toS);
    e.kind = buy ? 'buy' : sew ? 'use' : OUT_CAT[fromS ? m.to : m.from] || (fromS !== toS ? 'waste' : 'move');
    if (e.post && buy) {
      // stock bought, or sent back: the purchase's amount comes with it
      const mq = lines.reduce((a, l) => a + l.qty, 0), pq = Math.abs(Number(p.qty) || 0);
      P(p.item === 'Scarf' ? 'raw' : p.item).v += (Number(p.amount) || 0) * (pq ? mq / pq : 1);
      if (kind === 'scarf') rawQ += m.to === SUPPLIER ? -mq : mq;
    } else if (e.post && sew) {
      // used in sewing: its cost goes into the finished scarves
      const dir = m.to === SEW_SINK ? 1 : -1, place = dir === 1 ? m.from : m.to;
      for (const l of lines) {
        const k = pk(l.item, place), v = dir * l.qty * unitOf(k);
        P(k).v -= v; P('fin').v += v;
        if (k === 'raw') rawQ -= dir * l.qty;
      }
    } else if (!buy && !sew && fromS !== toS) {
      // out of stock (gift, damage, use, back to the supplier), or back into it
      const dir = fromS ? 1 : -1, place = fromS ? m.from : m.to;
      const cat = OUT_CAT[fromS ? m.to : m.from] || 'waste';
      const ls = [];
      for (const l of lines) {
        const k = pk(l.item, place);
        ls.push({ k, q: dir * l.qty, u: unitFor(e, k) });
        if (!linkedPrint && kind !== 'scarf' && BOX_ITEMS.includes(l.item)) ls.push({ k: PRINT, q: dir * l.qty, u: unitFor(e, PRINT) });
      }
      if (e.post) ls.forEach(take);
      note(e, cat, ls);
    }
    for (const l of lines) { phys(kind, m.to, l.item, l.qty); phys(kind, m.from, l.item, -l.qty); }
  }

  function onSale(e) {
    const s = e.r, place = s.place || MAIN, price = Number(s.price) || 0;
    const ls = [];
    const k = place === RAW ? 'raw' : 'fin';
    let ret = null;
    if ((s.lines || []).some((l) => Number(l.qty) < 0) && s.orderNo && byOrder[s.orderNo]) {
      const o = byOrder[s.orderNo];
      ret = lockU(o, k) ?? costs[o]?.lines.find((l) => l.k === k)?.u ?? null;
    }
    for (const l of s.lines || []) {
      const q = Number(l.qty) || 0;
      if (q) ls.push({ k, q, u: unitFor(e, k, q < 0 ? ret : null) });
    }
    for (const [item, n0] of Object.entries(s.pack || {})) {
      const n = Number(n0) || 0;
      if (!n) continue;
      ls.push({ k: item, q: n, u: unitFor(e, item) });
      if (!linkedPrint && BOX_ITEMS.includes(item)) ls.push({ k: PRINT, q: n, u: unitFor(e, PRINT) });
    }
    if (e.post) ls.forEach(take);
    for (const l of s.lines || []) phys('scarf', place, l.colour, -(Number(l.qty) || 0));
    for (const [item, n] of Object.entries(s.pack || {})) phys('pack', place, item, -(Number(n) || 0));
    // the fee as it stood when the sale was made (locked with its method); a card method changed since: today's
    const lk = locks[s.id], cur = feeRule(money, s.payment);
    const same = lk && typeof lk.f === 'number' && (lk.fm === undefined ? s.payment === 'بطاقة' : lk.fm === s.payment);
    const rule = !cur ? null : same ? { fixed: Number(lk.fx) || 0, rate: lk.f } : cur;
    note(e, 'sale', ls, { rate: rule ? rule.rate : 0, fixed: rule ? rule.fixed : 0, method: s.payment || '', fee: feeOf(rule, price) });
  }

  function onCount(e) {
    const c = e.r, kind = c.kind, place = c.place;
    if (!on[kind] || !isStock.has(place)) return;
    const was = on[kind][place], now = {};
    for (const [k, n] of Object.entries(c.lines || {})) if (Number.isFinite(Number(n)) && Number(n)) now[k] = Number(n);
    if (e.post) {
      // a count that finds less (or more) than the system: the difference at the average of that moment
      const ls = [];
      const sum = (o) => Object.values(o).reduce((a, n) => a + n, 0);
      if (kind === 'scarf') {
        const diff = sum(now) - sum(was), k = place === RAW ? 'raw' : 'fin';
        if (Math.abs(diff) > 1e-9) ls.push({ k, q: -diff, u: unitFor(e, k) });
      } else {
        for (const k of new Set([...Object.keys(was), ...Object.keys(now)])) {
          const diff = (now[k] || 0) - (was[k] || 0);
          if (Math.abs(diff) < 1e-9) continue;
          ls.push({ k, q: -diff, u: unitFor(e, k) });
          if (!linkedPrint && BOX_ITEMS.includes(k)) ls.push({ k: PRINT, q: -diff, u: unitFor(e, PRINT) });
        }
      }
      ls.forEach(take);
      if (ls.length) note(e, 'count', ls);
    }
    for (const [k, n] of Object.entries(was)) tot[tk(kind, k)] = (tot[tk(kind, k)] || 0) - n;
    on[kind][place] = now;
    for (const [k, n] of Object.entries(now)) tot[tk(kind, k)] = (tot[tk(kind, k)] || 0) + n;
  }

  const openNow = () => { const before = snap(); open(); trace({ col: 'open', d: ms.date, t: K[1], r: null }, before, 'open'); };
  for (const e of ev) {
    e.post = e.d > K[0] || (e.d === K[0] && e.t > K[1]);
    if (e.post && !opened) openNow();
    const before = e.post ? snap() : null;
    let kind = '';
    if (e.col === 'purchases') { if (e.post) kind = onPurchase(e.r); }
    else if (e.col === 'moves') { onMove(e); kind = e.kind; }
    else if (e.col === 'sales') { onSale(e); kind = 'sale'; }
    else { onCount(e); kind = 'count'; }
    if (before) trace(e, before, kind);
  }
  if (!opened) openNow();

  const pools = {};
  for (const k of new Set(['raw', 'fin', PRINT, ...Object.keys(pool), ...Object.keys(tot).filter((x) => x !== SC)])) {
    pools[k] = { q: qOf(k), v: P(k).v, u: unitOf(k) };
  }
  const parts = { scarf: pools.raw.v + pools.fin.v, supply: 0, pack: pools[PRINT].v };
  for (const [k, p] of Object.entries(pools)) {
    if (group[k] === 'supply') parts.supply += p.v;
    else if (group[k] === 'pack') parts.pack += p.v;
  }
  return {
    start: ms, upto, pools, parts, value: parts.scarf + parts.supply + parts.pack,
    scarves: tot[SC] || 0, finished: pools.fin.q, raw: pools.raw.q,
    unit: (k) => (k === PRINT && linkedPrint ? 0 : pools[k] ? pools[k].u : Math.max(0, Number(ms.u[k]) || 0)),
    costs, toLock, hist, stock: { on, places }, printLinked: linkedPrint,
  };
}

// One ledger per set of data (the screens ask for it several times per redraw).
const memo = { key: null, by: new Map() };
export function ledgerOf(data, upto = null) {
  const key = [data.cfg, data.money, data.purchases, data.moves, data.sales, data.counts];
  if (!memo.key || memo.key.some((x, i) => x !== key[i])) { memo.key = key; memo.by = new Map(); }
  const k = upto || '';
  if (!memo.by.has(k)) memo.by.set(k, ledger(data, upto));
  return memo.by.get(k);
}

function pnlMap({ money, purchases, sales, from, to }, L) {
  const S = live(sales).filter((s) => inRange(s.date, from, to));
  const r = { pieces: 0, revenue: 0, byChannel: {}, scarfCost: 0, packUsed: 0, fees: 0, ship: 0, orders: 0 };
  for (const s of S) {
    const q = saleQty(s), price = Number(s.price) || 0, c = L.costs[s.id];
    r.pieces += q; r.revenue += price; r.ship += Number(s.shipping) || 0;
    r.byChannel[s.channel || '—'] = (r.byChannel[s.channel || '—'] || 0) + price;
    if (price > 0) r.orders += 1;
    if (c) {
      for (const l of c.lines) { if (isScarfPool(l.k)) r.scarfCost += l.q * l.u; else r.packUsed += l.q * l.u; }
      r.fees += c.fee || 0;
    } else r.fees += feeOf(feeRule(money, s.payment), price);
  }
  let gifts = 0, waste = 0;
  r.giftsCost = 0; r.wasteCost = 0; r.countDiff = 0;
  for (const c of Object.values(L.costs)) {
    if (c.col === 'sales' || !inRange(c.date, from, to)) continue;
    for (const l of c.lines) {
      const v = l.q * l.u, sc = isScarfPool(l.k);
      if (c.cat === 'count') r.countDiff += v;
      else if (c.cat === 'gift') { r.giftsCost += v; if (sc) gifts += l.q; }
      else if (c.cat === 'used' && !sc) r.packUsed += v;
      else { r.wasteCost += v; if (sc) waste += l.q; }
    }
  }
  r.costOfSales = r.scarfCost + r.packUsed + r.fees + r.ship;
  r.gross = r.revenue - r.costOfSales;
  const P = live(purchases).filter((p) => inRange(p.date, from, to));
  r.running = {};
  let noItem = 0;
  // «تصنيع» expenses are part of the scarf cost, so they count when scarves are sold, not here
  for (const p of P) if (!p.item && p.type !== 'Manufacturing') noItem += Number(p.amount) || 0;
  for (const t of RUNNING) r.running[t] = P.filter((p) => !p.item && p.type === t).reduce((a, p) => a + (Number(p.amount) || 0), 0);
  r.running.other = noItem - RUNNING.reduce((a, t) => a + r.running[t], 0);
  r.gifts = gifts; r.waste = waste;
  r.runningTotal = RUNNING.reduce((a, t) => a + r.running[t], 0) + r.running.other + r.giftsCost + r.wasteCost + r.countDiff;
  r.net = r.gross - r.runningTotal;
  r.cashOut = P.reduce((a, p) => a + (Number(p.amount) || 0), 0);
  r.cashLeft = r.revenue - r.cashOut;
  r.margin = r.revenue ? r.gross / r.revenue : null;
  r.netMargin = r.revenue ? r.net / r.revenue : null;
  r.L = L;
  return r;
}

// What the screens show for stock value and unit costs, as of a date (or now): the moving average once it has
// started; for dates before it, the older averages of the purchases up to that date.
export function valuation(data, upto = null) {
  const L = data.money?.mapStart ? ledgerOf(data, upto) : null;
  if (L) {
    return {
      mode: 'map', L, value: L.value, parts: L.parts, scarves: L.scarves, finished: L.finished, raw: L.raw,
      unit: (k) => L.unit(k), itemValue: (k) => L.pools[k]?.v || 0,
    };
  }
  const cm = costModel(data.money, upTo(data.purchases, upto));
  const stock = computeStock({ cfg: data.cfg, moves: upTo(data.moves, upto), sales: upTo(data.sales, upto), counts: upTo(data.counts, upto) });
  const sv = stockValue(cm, stock);
  const by = { ...totals(stock.on.supply).byItem, ...totals(stock.on.pack).byItem };
  return {
    mode: 'avg', cm, value: sv.value, parts: sv.parts, scarves: sv.scarves, finished: sv.finished, raw: sv.scarves - sv.finished,
    unit: (k) => (k === 'fin' ? cm.bom : k === 'raw' ? cm.scarf : cm.u[k] || 0), itemValue: (k) => (by[k] || 0) * (cm.u[k] || 0),
  };
}

// The cost a record carries (sale, gift, damage, use, count difference): locked, or as it stands now.
export function recordCost(data, id) {
  const L = data.money?.mapStart ? ledgerOf(data) : null;
  return L ? L.costs[id] || null : null;
}

// Costs a scarf sale carries beyond the scarf: one-scarf box and what goes with it (moving average).
export function perScarfCosts(V, money) {
  const u = (k) => V.unit(k) || 0;
  if (V.mode !== 'map') return V.cm;
  const tissue = ['Tissue paper - white', 'Tissue paper - brown', 'Tissue paper - black'];
  const tq = tissue.reduce((a, k) => a + Math.max(0, V.L.pools[k]?.q || 0), 0);
  const tAvg = tq ? tissue.reduce((a, k) => a + Math.max(0, V.L.pools[k]?.q || 0) * u(k), 0) / tq : tissue.reduce((a, k) => a + u(k), 0) / tissue.length;
  return {
    bom: u('fin') + u('Care card'), scarf: u('raw'), u: { 'One-scarf box': u('One-scarf box') },
    extrasPerBox: u(PRINT) + tAvg + u('Sticker - inside') + u('Sticker - outside') + u('Story card'),
    ...(() => { const c = dearestCard(money, Number(money?.breakEven) || 199); return { cardFee: c.rate, cardFixed: c.fixed }; })(), overPerScarf: 0,
  };
}

// ---------- partners: what each put in, the bank, settlements ----------
// Bank records: partner + amount (+ deposit, - paid back to the partner); no partner = the bank paid or got
// money for the business. A settlement between two partners is two linked bank records (pair): + for the one
// who pays, - for the one who gets it, so it offsets and leaves the bank as it was.
export function partnerBooks(money, purchases, bank) {
  const rows = (money?.partners || []).map((pt) => ({ key: pt.key, share: Number(pt.share) || 0, spent: 0, deposited: 0, fromBank: 0, paidPartner: 0, fromPartner: 0 }));
  const by = Object.fromEntries(rows.map((r) => [r.key, r]));
  let spent = 0, bankPaid = 0, otherPaid = 0, bankBalance = 0, bankOut = 0, bankIn = 0;
  const byPayer = {};
  for (const p of live(purchases)) {
    const a = Number(p.amount) || 0;
    spent += a;
    byPayer[p.payer || '—'] = (byPayer[p.payer || '—'] || 0) + a;
    if (by[p.payer]) by[p.payer].spent += a;
    else if (p.payer === 'Bank') bankPaid += a;
    else otherPaid += a;
  }
  const settlements = [];
  for (const b of live(bank)) {
    const a = Number(b.amount) || 0, r = by[b.partner];
    bankBalance += a;
    if (isSettle(b) && (a > 0 || !b.pair)) settlements.push(b);
    if (b.pair) { if (r) { if (a > 0) r.paidPartner += a; else r.fromPartner -= a; } continue; }
    if (r) { if (a >= 0) r.deposited += a; else r.fromBank -= a; } else if (a < 0) bankOut -= a; else bankIn += a;
  }
  for (const r of rows) r.put = r.spent + r.deposited - r.fromBank + r.paidPartner - r.fromPartner;
  const total = rows.reduce((a, r) => a + r.put, 0);
  for (const r of rows) { r.pct = total ? r.put / total : 0; r.should = r.share * total; r.settle = r.put - r.should; }
  // total = spent + in the bank, when every expense paid from the bank has its bank record
  const gap = bankOut - bankIn - bankPaid - otherPaid;
  return { rows, total, spent, bankPaid, otherPaid, bankBalance, bankOut, bankIn, gap, byPayer, settlements };
}

// A settlement: recorded as one, or any money from the bank to a partner (paying them back offsets what they put in).
export const isSettle = (b) => b.type === 'settle' || (!!b.partner && Number(b.amount) < 0);
// A settlement record as «from → to, amount». A bank record with a partner is a transfer between that
// partner and the bank; a pair is a transfer between two partners.
export function settleParts(b) {
  const a = Number(b.amount) || 0;
  if (b.pair) return a >= 0 ? { from: b.partner, to: b.other, amount: a } : { from: b.other, to: b.partner, amount: -a };
  return a >= 0 ? { from: b.partner || 'Bank', to: 'Bank', amount: a } : { from: 'Bank', to: b.partner || 'Bank', amount: -a };
}

// The fewest transfers between partners that bring everyone to their agreed share.
export function settleSuggestions(rows) {
  const cred = rows.filter((r) => r.settle > 0.005).map((r) => ({ key: r.key, n: r.settle })).sort((a, b) => b.n - a.n);
  const debt = rows.filter((r) => r.settle < -0.005).map((r) => ({ key: r.key, n: -r.settle })).sort((a, b) => b.n - a.n);
  const out = [];
  let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const n = Math.min(debt[i].n, cred[j].n);
    out.push({ from: debt[i].key, to: cred[j].key, amount: round2(n) });
    debt[i].n -= n; cred[j].n -= n;
    if (debt[i].n < 0.005) i++;
    if (cred[j].n < 0.005) j++;
  }
  return out;
}

// ---------- one item: every record that changed it, with what the stock held after it ----------
export function itemTrail({ cfg, moves, sales, counts }, kind, item) {
  const all = [];
  for (const [col, arr] of [['moves', moves], ['sales', sales], ['counts', counts]]) {
    for (const r of live(arr)) {
      if (col === 'counts' && !goodDate(r.date)) continue;
      if (col !== 'sales' && r.kind !== kind) continue; // other kinds never change this item
      all.push({ col, r, d: String(r.date || ''), t: tOf(r) });
    }
  }
  all.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (a.t - b.t) || (PRI[a.col] - PRI[b.col])));
  const touches = (e) => {
    const r = e.r;
    if (e.col === 'moves') return r.kind === kind && moveLines(r).some((l) => l.item === item);
    if (e.col === 'sales') return kind === 'scarf' ? (r.lines || []).some((l) => l.colour === item) : kind === 'pack' && Number(r.pack?.[item]);
    return r.kind === kind;
  };
  // what the stock showed for the item after the first n records (the same rules as the stock page)
  const totalAt = (n) => {
    const part = all.slice(0, n);
    const pick = (c) => part.filter((x) => x.col === c).map((x) => x.r);
    const st = computeStock({ cfg, moves: pick('moves'), sales: pick('sales'), counts: pick('counts') });
    return totals(st.on[kind]).byItem[item] || 0;
  };
  const out = [];
  let prev = 0, i0 = 0;
  // the opening balance (the counts loaded from the workbook) is one line: what came before it is in it
  for (let i = 0; i < all.length; i++) if (all[i].col === 'counts' && all[i].r.opening) i0 = i + 1;
  if (i0) {
    prev = totalAt(i0);
    out.push({ col: 'opening', r: all[i0 - 1].r, change: prev, after: prev, direct: true });
  }
  for (let i = i0; i < all.length; i++) {
    const t = touches(all[i]);
    if (!t && all[i].col !== 'counts' && kind !== 'scarf') continue;
    const after = totalAt(i + 1);
    const change = after - prev;
    const own = all[i].col === 'counts' ? Number(all[i].r.lines?.[item]) || 0 : null;
    prev = after;
    // listed: what names the item, and anything else that changed it (a count, or scarves taken from «كل الألوان»)
    if (Math.abs(change) < 1e-9 && !(t && all[i].col !== 'counts') && !own) continue;
    out.push({ col: all[i].col, r: all[i].r, change, after, direct: !!t });
  }
  return out;
}
