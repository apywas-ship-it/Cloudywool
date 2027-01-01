// The BOM (what a finished scarf and each kind of order use) and the projections (the months ahead from today's
// stock and costs). Pure functions: the screens are v_bom.js and the «التوقعات» tab in v_reports.js.
import { BOX_ITEMS, PRINT, feeRule, feeOf, dearestCard } from './model.js';

export const TISSUES = ['Tissue paper - white', 'Tissue paper - brown', 'Tissue paper - black'];
export const TISSUE = '#tissue'; // any tissue colour, at their average
export const SEWING = 'Full sewing';
export const KINDS = ['single', 'offer', 'offline'];

// What a newly sewn scarf uses, on top of the raw scarf and the sewing itself (the factory's «الخياطة كاملة»).
export const scarfKit = (cfg) => ({ ...(cfg?.sewing?.[SEWING]?.uses || {}) });

// What one order of each kind uses: a one-scarf box order, the two-scarf offer, and an offline sale with no box.
export function orderKits(cfg) {
  const rules = cfg?.packRules || {};
  const perBox = rules.perBoxOrder || {}, perScarf = rules.perScarf || {};
  const tissue = Number(rules.tissuePerBox ?? 1) || 0;
  const kit = (q, box) => {
    const o = {};
    const add = (k, n) => { if (n) o[k] = (o[k] || 0) + n; };
    if (box) { add(box, 1); add(TISSUE, tissue); for (const [k, n] of Object.entries(perBox)) add(k, Number(n) || 0); }
    for (const [k, n] of Object.entries(perScarf)) add(k, (Number(n) || 0) * q);
    return { q, box, items: o };
  };
  return { single: kit(1, BOX_ITEMS[0]), offer: kit(2, BOX_ITEMS[1]), offline: kit(1, null) };
}

// Today's unit cost of anything in the BOM (V: the app's valuation). Boxes include their printing; tissue is the
// average of the colours held.
export function unitCosts(V) {
  const u = (k) => (V ? V.unit(k) || 0 : 0);
  const L = V?.L;
  const tq = TISSUES.reduce((a, k) => a + Math.max(0, L?.pools?.[k]?.q || 0), 0);
  const tissue = tq ? TISSUES.reduce((a, k) => a + Math.max(0, L.pools[k]?.q || 0) * u(k), 0) / tq : TISSUES.reduce((a, k) => a + u(k), 0) / TISSUES.length;
  const printShared = L && !L.printLinked ? u(PRINT) : 0;
  return (k) => (k === TISSUE ? tissue : BOX_ITEMS.includes(k) ? u(k) + printShared : u(k));
}

// What is on hand of each BOM item (tissue: all colours together).
export function onHand(V) {
  const L = V?.L, o = {};
  if (!L) return o;
  for (const [k, p] of Object.entries(L.pools)) if (k !== 'raw' && k !== 'fin') o[k] = Math.max(0, p.q || 0);
  o[TISSUE] = TISSUES.reduce((a, k) => a + (o[k] || 0), 0);
  return o;
}

// The cost of a newly sewn scarf: the raw scarf, the sewing and what the sewing uses (+ any extra per scarf).
export function newScarfCost({ kit, unit, raw, sew, extra = 0 }) {
  return raw + sew + extra + Object.entries(kit).reduce((a, [k, n]) => a + (Number(n) || 0) * unit(k), 0);
}

// What an online order pays in card fees on average at a price: the share paid by card (cardShare %), of which
// madaShare % by مدى and the rest by the dearest other card (فيزا). Fees per order: fixed + rate (money.fees).
export function feeAtFor(money, { cardShare = 100, madaShare = 0 } = {}) {
  const mada = feeRule(money, 'مدى');
  const others = Object.keys(money?.fees || {}).filter((k) => k !== 'مدى').map((k) => feeRule(money, k));
  const legacy = dearestCard(money);
  const card = Math.min(1, Math.max(0, (Number(cardShare) || 0) / 100)), ms = Math.min(1, Math.max(0, (Number(madaShare) || 0) / 100));
  return (price) => {
    if (!(price > 0)) return 0;
    const other = others.length ? Math.max(...others.map((r) => feeOf(r, price))) : feeOf(legacy, price);
    const m = mada ? feeOf(mada, price) : other;
    return card * (ms * m + (1 - ms) * other);
  };
}

// One order of each kind: price, what it costs (scarves at scarfCost, packaging, shipping, card fee) and the
// profit. feeAt(price): the card fee of an online order; ship: { single, offer } per order (offline: none).
export function orderEconomics({ kits, unit, scarfCost, prices, feeAt, ship = {} }) {
  const out = {};
  for (const k of KINDS) {
    const kit = kits[k], price = Number(prices[k]) || 0, online = k !== 'offline';
    const pack = Object.entries(kit.items).reduce((a, [it, n]) => a + n * unit(it), 0);
    const fee = online ? feeAt(price) : 0, shipK = online ? Number(ship[k]) || 0 : 0;
    const scarves = kit.q * scarfCost;
    const profit = price - scarves - pack - fee - shipK;
    out[k] = { q: kit.q, price, scarves, pack, fee, ship: shipK, cost: scarves + pack + fee + shipK, profit, perScarf: profit / kit.q };
  }
  return out;
}

export const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number), t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

// Month by month: scarves sold (finished stock first; the raw scarves are sewn when the finished run short; then a
// new batch is bought and sewn), revenue, the moving-average cost of what sold, packaging, card fees, shipping and
// the monthly costs; the cash still to recover goes down with each month's cash in and out.
// o: { start, months, perMonth, mix: {single, offer, offline} (shares of the scarves), prices (per order), feeAt
//      (card fee of an online order at a price), ship: { single, offer } per order, monthly, batch: { size, rawPrice,
//      sewPrice, extra }, kits, kit (what a sewn scarf uses), unit(k), have: { item: on hand }, fin: { q, v },
//      raw: { q, v }, cash (negative: still to recover) }
export function project(o) {
  let finQ = Math.max(0, o.fin.q), finV = o.fin.v, rawQ = Math.max(0, o.raw.q), rawV = o.raw.v, cash = o.cash;
  const have = { ...o.have };
  const mixSum = KINDS.reduce((a, k) => a + Math.max(0, Number(o.mix[k]) || 0), 0) || 1;
  const mix = Object.fromEntries(KINDS.map((k) => [k, Math.max(0, Number(o.mix[k]) || 0) / mixSum]));
  const B = o.batch;
  // take n of an item: from stock first, the rest bought at today's unit cost
  const take = (k, n) => {
    const from = Math.min(Math.max(0, have[k] || 0), n);
    have[k] = (have[k] || 0) - from;
    const u = o.unit(k);
    return { cost: n * u, cash: (n - from) * u };
  };
  const sew = (n, unitRaw) => {
    let cost = n * (unitRaw + B.sewPrice + B.extra), out = n * (B.sewPrice + B.extra);
    for (const [k, per] of Object.entries(o.kit)) { const t = take(k, n * (Number(per) || 0)); cost += t.cost; out += t.cash; }
    finQ += n; finV += cost;
    return out;
  };
  const rows = [], batches = [];
  let payback = o.cash >= 0 ? o.start : null, short = null;
  for (let i = 0; i < o.months; i++) {
    const month = addMonths(o.start, i), want = Math.max(0, Number(o.perMonth) || 0);
    let out = 0, sewn = 0;
    if (finQ + 1e-9 < want && rawQ > 0) { out += sew(rawQ, rawV / rawQ); sewn += rawQ; rawQ = 0; rawV = 0; }
    let guard = 0;
    while (finQ + 1e-9 < want && B.size > 0 && guard++ < 50) {
      out += B.size * B.rawPrice;
      out += sew(B.size, B.rawPrice);
      batches.push({ month, n: B.size });
      sewn += B.size;
    }
    const sold = Math.min(want, finQ);
    if (sold + 1e-9 < want && short === null) short = month;
    const avg = finQ > 0 ? finV / finQ : 0, cogs = sold * avg;
    finQ -= sold; finV -= cogs;
    let revenue = 0, fees = 0, ship = 0, pack = 0;
    for (const k of KINDS) {
      const orders = (sold * mix[k]) / o.kits[k].q;
      const price = Number(o.prices[k]) || 0;
      revenue += orders * price;
      if (k !== 'offline') { fees += orders * o.feeAt(price); ship += orders * (Number(o.ship?.[k]) || 0); }
      for (const [it, per] of Object.entries(o.kits[k].items)) { const t = take(it, orders * per); pack += t.cost; out += t.cash; }
    }
    const profit = revenue - fees - ship - cogs - pack - o.monthly;
    cash += revenue - fees - ship - o.monthly - out;
    if (payback === null && cash >= -0.005) payback = month;
    rows.push({ month, sold, sewn, revenue, fees, ship, cogs, pack, monthly: o.monthly, profit, cashOut: out, cash, left: finQ + rawQ });
  }
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  return { rows, batches, payback, short, sold: sum('sold'), revenue: sum('revenue'), profit: sum('profit'), cash, left: finQ + rawQ };
}

const r2 = (n) => Math.round(n * 100) / 100;
const latestUnit = (purchases, item) => {
  const l = (purchases || []).filter((x) => !x.del && x.item === item && Number(x.qty) > 0 && Number(x.amount) > 0 && x.type !== 'Sample')
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.t || b.atMs || 0) - (a.t || a.atMs || 0)))[0];
  return l ? Number(l.amount) / Number(l.qty) : null;
};

// The assumptions: what the partners saved (money.proj), else starting values to change. Shares are percents:
// cardShare of online orders paid by card, madaShare of those by مدى (0: all at the dearer card, to be safe).
// sewPrice (sewing per scarf) and ship (shipping per order: single, offer) belong to the BOM page.
export function projSettings(money, purchases) {
  const p = money?.proj || {};
  const sew = p.sewPrice ?? latestUnit(purchases, SEWING) ?? money?.mapStart?.finParts?.sewing ?? 8;
  const oldShip = typeof p.shipping === 'number' ? { single: p.shipping, offer: p.shipping } : {};
  return {
    months: p.months ?? 4,
    perMonth: { low: 30, base: 60, high: 90, ...(p.perMonth || {}) },
    mix: { single: 40, offer: 40, offline: 20, ...(p.mix || {}) },
    prices: { single: Number(money?.breakEven) || 199, offer: 299, offline: 150, ...(p.prices || {}) },
    cardShare: p.cardShare ?? 100,
    madaShare: p.madaShare ?? 0,
    ship: { single: 0, offer: 0, ...oldShip, ...(p.ship || {}) },
    marketing: p.marketing ?? 0,
    running: p.running ?? 0,
    batch: { size: 120, rawPrice: r2(latestUnit(purchases, 'Scarf') ?? 30), extra: 0, ...(p.batch || {}) },
    sewPrice: r2(sew),
  };
}
