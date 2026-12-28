// Pure calculations: stock by place, costs, profit and loss, partner balances.
// Same rules as the Excel workbook:
//  - stock = last count of a place + moves, sales and purchases recorded after that count
//  - unit cost = everything paid for an item / quantity bought
//  - scarf cost in sales and gifts = full cost of one scarf (BOM)
import { ALL_COLOURS, MAIN, SUPPLIER, GIFTS, WASTE, USED } from './const.js';

const live = (arr) => (arr || []).filter((r) => r && !r.del);
const ord = (r) => [String(r.date || ''), Number(r.atMs || 0)];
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
  return (cfg?.places || []).filter((p) => p.kind === 'stock').map((p) => p.name);
}
export function outPlaces(cfg) {
  return (cfg?.places || []).filter((p) => p.kind !== 'stock').map((p) => p.name);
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
  if (tissue) pack[tissue] = (pack[tissue] || 0) + 1;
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
      if (c) for (const [item, n] of Object.entries(c.lines || {})) if (n) on[kind][p][item] = Number(n);
    }
  }
  const flows = { scarf: {}, supply: {}, pack: {} }; // all time, to places that are not stock
  const counted = (kind, place, r) => isStock.has(place) && after(r, last[kind + '|' + place]);

  for (const m of live(moves)) {
    const kind = m.kind, q = Number(m.qty) || 0;
    if (!on[kind] || !q) continue;
    if (counted(kind, m.to, m)) add(on[kind], m.to, m.item, q);
    if (counted(kind, m.from, m)) add(on[kind], m.from, m.item, -q);
    if (!isStock.has(m.to)) add(flows[kind], m.to, m.item, q);
    if (!isStock.has(m.from)) add(flows[kind], m.from, m.item, -q);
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
  return { on, flows, last, places };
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
  const bom = Object.entries(bomQty).reduce((a, [k, n]) => a + (u[k] || 0) * Number(n || 0), 0);
  const scarf = u['Scarf'] || 0;
  const boxPrint = u['Box printing (per box)'] || 0;
  const extrasPerBox = boxPrint + u.__tissueAvg + (u['Sticker - inside'] || 0) + (u['Sticker - outside'] || 0) + (u['Story card'] || 0);
  return { u, bom, scarf, boxPrint, extrasPerBox, bomQty, cardFee: Number(money?.cardFee ?? 0.03) };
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
  const fee = s.payment === 'بطاقة' && price > 0 ? price * cm.cardFee : 0;
  const ship = Number(s.shipping) || 0;
  return { q, price, scarfCost, packCost, fee, ship, profit: price - ship - fee - scarfCost - packCost };
}

const inRange = (d, from, to) => (!from || d >= from) && (!to || d < to);
const RUNNING = ['Government', 'Store', 'Marketing', 'Logistic'];

export function pnl({ cfg, money, purchases, sales, moves, stock, from, to }) {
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
    if (n) r.packUsed += n * Number(m.qty) * (cm.u[m.item] || 0);
  }
  r.costOfSales = r.scarfCost + r.packUsed + r.fees + r.ship;
  r.gross = r.revenue - r.costOfSales;
  const P = live(purchases).filter((p) => inRange(p.date, from, to));
  r.running = {};
  let noItem = 0;
  for (const p of P) if (!p.item) noItem += Number(p.amount) || 0;
  for (const t of RUNNING) r.running[t] = P.filter((p) => !p.item && p.type === t).reduce((a, p) => a + (Number(p.amount) || 0), 0);
  r.running.other = noItem - RUNNING.reduce((a, t) => a + r.running[t], 0);
  let gifts = 0, rawGifts = 0, waste = 0;
  for (const m of M) {
    if (m.kind !== 'scarf') continue;
    const q = Number(m.qty) || 0;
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

export function stockValue(cm, stock) {
  let scarves = 0, value = 0;
  const parts = { scarf: 0, supply: 0, pack: 0 };
  for (const [kind, places] of Object.entries(stock.on)) {
    for (const items of Object.values(places)) {
      for (const [item, n] of Object.entries(items)) {
        const unit = kind === 'scarf' ? cm.scarf : cm.u[item] || 0;
        parts[kind] += n * unit;
        if (kind === 'scarf') scarves += n;
      }
    }
  }
  value = parts.scarf + parts.supply + parts.pack;
  return { value, parts, scarves };
}

export function breakEven(money, cm, allTimeCashLeft) {
  const price = Number(money?.breakEven) || 0;
  const perPiece = price - cm.bom - (cm.u['One-scarf box'] || 0) - cm.extrasPerBox;
  const pieces = allTimeCashLeft >= 0 ? 0 : perPiece > 0 ? Math.ceil(-allTimeCashLeft / perPiece - 1e-9) : null;
  return { price, perPiece, pieces };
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
    const q = Number(m.qty) || 0;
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
  for (const l of lists) for (const r of live(l)) if (r.date) set.add(r.date.slice(0, 7));
  return Array.from(set).sort().reverse();
}
export function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return { from: ym + '-01', to: next + '-01' };
}
