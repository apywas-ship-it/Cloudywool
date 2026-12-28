# Turn the Cloudy Wool workbook into the stock app's starting data (JSON).
# Usage: python3 wb2json.py <workbook.xlsx> <out.json>
import json, sys, datetime as dt
from openpyxl import load_workbook

src, out = sys.argv[1], sys.argv[2]
wb = load_workbook(src, data_only=True)

def d2s(v):
    if isinstance(v, dt.datetime): return v.strftime('%Y-%m-%d')
    if isinstance(v, dt.date): return v.isoformat()
    return None

def num(v):
    if v is None or v == '': return 0
    try: return float(v) if not float(v).is_integer() else int(v)
    except Exception: return 0

def s(v):
    return '' if v is None else str(v).strip()

# ---- Items sheet: places, colours, items, low-stock levels
it = wb['Items']
places = []
for r in range(5, 14):
    name, kind, meaning = s(it[f'G{r}'].value), s(it[f'H{r}'].value), s(it[f'I{r}'].value)
    if name: places.append({'name': name, 'kind': 'stock' if kind == 'Stock' else 'out', 'note': meaning})
places.insert(next((i + 1 for i, p in enumerate(places) if p['name'] == 'التصوير'), len(places)), {'name': 'يحتاج إصلاح', 'kind': 'stock', 'note': 'Needs fixing'})
places.append({'name': 'استهلاك الخياطة', 'kind': 'out', 'note': 'Used in sewing (from tailor payments)', 'system': True})
colours = [s(it[f'A{r}'].value) for r in range(21, 61) if s(it[f'A{r}'].value)]
scarf_low = num(it['D21'].value) or 1
items = []
for r in range(5, 21):
    key, group, low, note = s(it[f'A{r}'].value), s(it[f'B{r}'].value), it[f'D{r}'].value, s(it[f'E{r}'].value)
    if not key: continue
    g = {'Supplies': 'supply', 'Packaging': 'pack', 'Cost only': 'cost'}.get(group, 'cost')
    items.append({'key': key, 'group': g, 'low': num(low), 'note': note})
channels = [s(it[f'K{r}'].value) for r in range(5, 10) if s(it[f'K{r}'].value)]
payments = [s(it[f'L{r}'].value) for r in range(5, 10) if s(it[f'L{r}'].value)]

# ---- BOM and packaging rules
bom = wb['BOM']
bom_qty = {}
for r in range(6, 13):
    k, q = s(bom[f'A{r}'].value), bom[f'E{r}'].value
    if k: bom_qty[k] = num(q)
card_fee = num(bom['B27'].value) or 0.03
pk = wb['Packaging']
per_box, per_scarf = {}, {}
for r in range(19, 28):
    k = s(pk[f'A{r}'].value)
    if not k: continue
    if num(pk[f'C{r}'].value): per_box[k] = num(pk[f'C{r}'].value)
    if num(pk[f'D{r}'].value): per_scarf[k] = num(pk[f'D{r}'].value)
sup = wb['Supplies']
sewing = {}
for r in range(13, 16):
    item, per, tailor, service = s(sup[f'A{r}'].value), num(sup[f'B{r}'].value), s(sup[f'C{r}'].value), s(sup[f'H{r}'].value)
    if service:
        sewing.setdefault(service, {'tailor': tailor, 'uses': {}})['uses'][item] = per

# ---- Partners and break-even
bal = wb['Balances']
partners = []
for r in range(4, 7):
    k, share = s(bal[f'H{r}'].value), bal[f'K{r}'].value
    if k: partners.append({'key': k, 'share': num(share)})
pl = wb['P&L']
break_even = num(pl['B45'].value) or 199

# ---- Paid -> purchases
paid = wb['Paid']
purchases = []
for r in range(2, paid.max_row + 1):
    row = {c: paid[f'{c}{r}'].value for c in 'ABCDEFGHI'}
    if not any(row[c] not in (None, '') for c in 'BCDEFGHI'): continue
    purchases.append({'sn': num(row['A']), 'text': s(row['B']), 'remarks': s(row['C']), 'item': s(row['D']),
                      'qty': num(row['E']), 'payer': s(row['F']), 'type': s(row['G']), 'date': d2s(row['H']),
                      'amount': num(row['I']), 'src': 'import'})

# ---- Stock moves (3 tables)
sm = wb['Stock moves']
moves = []
for kind, cols in (('scarf', 'ABCDEF'), ('supply', 'IJKLMN'), ('pack', 'QRSTUV')):
    for r in range(6, 306):
        v = [sm[f'{c}{r}'].value for c in cols]
        if not any(x not in (None, '') for x in v): continue
        note = s(v[5])
        m = {'kind': kind, 'date': d2s(v[0]), 'item': s(v[1]), 'qty': num(v[2]), 'from': s(v[3]), 'to': s(v[4]),
             'note': note, 'src': 'import'}
        if kind == 'scarf' and m['to'] == 'عينات وهدايا' and ('خام' in note or 'بدون جلد' in note): m['raw'] = True
        moves.append(m)

# ---- Sales (one row = one sale line; rows with the same order no. form one sale)
sl = wb['Sales']
sales, by_order = [], {}
for r in range(6, 506):
    v = {c: sl[f'{c}{r}'].value for c in 'ABCDEFGHIJO'}
    if not any(v[c] not in (None, '') for c in 'ABCDEFGHIJ'): continue
    order = s(v['B'])
    line = {'colour': s(v['D']), 'qty': num(v['E'])}
    if order and order in by_order:
        sale = by_order[order]
        sale['lines'].append(line)
        continue
    sale = {'date': d2s(v['A']), 'orderNo': order, 'channel': s(v['C']), 'lines': [line], 'price': num(v['F']),
            'box': s(v['G']), 'tissue': s(v['H']), 'payment': s(v['I']), 'shipping': num(v['J']),
            'note': s(v['O']), 'place': 'المخزن', 'src': 'import'}
    sales.append(sale)
    if order: by_order[order] = sale
for sale in sales:
    q = sum(l['qty'] for l in sale['lines'])
    pack = {}
    for k in (sale['box'], sale['tissue']):
        if k: pack[k] = pack.get(k, 0) + 1
    if sale['box']:
        for k, n in per_box.items(): pack[k] = pack.get(k, 0) + n
    if q > 0:
        for k, n in per_scarf.items(): pack[k] = pack.get(k, 0) + n * q
    sale['pack'] = pack

# ---- Opening counts: the workbook's stock "now", one count per kind and stock place
stock_places = [p['name'] for p in places if p['kind'] == 'stock']
sc, su = wb['Scarves'], wb['Supplies']
col_place = {c: s(sc[f'{c}6'].value) for c in 'BCDE'}
counts = {(k, p): {} for k in ('scarf', 'supply', 'pack') for p in stock_places}
for r in range(8, 49):
    colour = s(sc[f'A{r}'].value)
    if not colour: continue
    for c, p in col_place.items():
        n = num(sc[f'{c}{r}'].value)
        if n: counts[('scarf', p)][colour] = n
sup_place = {c: s(su[f'{c}6'].value) for c in 'BCD'}
for r in range(7, 10):
    item = s(su[f'A{r}'].value)
    for c, p in sup_place.items():
        n = num(su[f'{c}{r}'].value)
        if n: counts[('supply', p)][item] = n
printer = s(pk['J6'].value)
for r in range(7, 16):
    item = s(pk[f'A{r}'].value)
    total, at_printer = num(pk[f'B{r}'].value), num(pk[f'J{r}'].value)
    if total - at_printer: counts[('pack', 'المخزن')][item] = total - at_printer
    if at_printer: counts[('pack', printer)][item] = at_printer
count_date = '2026-12-28'
count_docs = [{'kind': k, 'place': p, 'date': count_date, 'lines': lines, 'opening': True,
               'note': 'رصيد افتتاحي من ملف الإكسل'} for (k, p), lines in counts.items()]

# ---- Bank account and upcoming payments
bk = wb['Bank Account']
bank = []
for r in range(2, bk.max_row + 1):
    v = {c: bk[f'{c}{r}'].value for c in 'ABCDEFG'}
    if v['G'] in (None, ''): continue
    bank.append({'sn': num(v['A']), 'text': s(v['B']), 'remarks': s(v['C']), 'type': s(v['D']), 'date': d2s(v['E']),
                 'partner': s(v['F']), 'amount': num(v['G']), 'src': 'import'})
up = wb['Upcoming']
upcoming = []
for r in range(2, up.max_row + 1):
    v = {c: up[f'{c}{r}'].value for c in 'ABCDEFG'}
    if not s(v['B']): continue
    upcoming.append({'sn': num(v['A']), 'text': s(v['B']), 'remarks': s(v['C']), 'type': s(v['D']), 'date': d2s(v['E']),
                     'amount': num(v['F']), 'status': s(v['G']), 'src': 'import'})

types = sorted({p['type'] for p in purchases if p['type']})
payers = []
for p in [x['key'] for x in partners] + [p['payer'] for p in purchases]:
    if p and p not in payers: payers.append(p)

data = {
    'config': {
        'main': {'places': places, 'colours': colours, 'scarfLow': scarf_low, 'items': items, 'channels': channels,
                 'payments': payments, 'packRules': {'perBoxOrder': per_box, 'perScarf': per_scarf}, 'sewing': sewing},
        'money': {'cardFee': card_fee, 'breakEven': break_even, 'bomQty': bom_qty, 'partners': partners,
                  'payers': payers, 'types': types},
    },
    'purchases': purchases, 'moves': moves, 'sales': sales, 'counts': count_docs, 'bank': bank, 'upcoming': upcoming,
}
json.dump(data, open(out, 'w'), ensure_ascii=False, indent=1)
print({k: len(v) for k, v in data.items() if isinstance(v, list)}, 'colours', len(colours), 'places', len(places))
