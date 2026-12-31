// Names and labels. Data keeps the workbook's item keys (English) so totals line up
// with the Excel file; the app shows the Arabic labels below.
export const ALL_COLOURS = 'كل الألوان';
export const MAIN = 'المخزن';
export const SEW_SINK = 'استهلاك الخياطة';
export const SUPPLIER = 'المورد';
export const GIFTS = 'عينات وهدايا';
export const WASTE = 'هدر';
export const USED = 'مستخدم';
export const TO_FIX = 'يحتاج إصلاح';
export const RAW = 'خام';
// The factory that sews for us (from 29 Dec 2026, in place of the two tailors).
export const FACTORY = 'مصنع كيان';

// Place names stay as stored; some are shown with a clearer word.
const PLACE_AR = { 'هدر': 'تالف' };
export const placeAr = (p) => PLACE_AR[p] || p;

// A place in the settings can be retired ({ retired: true }), like a tailor we stopped working with: it stays
// in the history and the stock sums, but forms and the stock table stop showing it unless it still holds something.
// Places every setup has, added to the stored list when missing (name, kind, and the place it follows).
const BUILT_IN = [[TO_FIX, 'stock', 'التصوير'], [RAW, 'stock', TO_FIX]];
export function placesOf(cfg) {
  const out = [...(cfg?.places || [])];
  for (const [name, kind, afterName] of BUILT_IN) {
    if (out.some((p) => p.name === name)) continue;
    const i = out.findIndex((p) => p.name === afterName);
    out.splice(i >= 0 ? i + 1 : out.length, 0, { name, kind });
  }
  return out;
}

// Names shown for the team, by email (the profile name can be changed by anyone, so it isn't used).
const NAMES = {
  'apywas@gmail.com': 'عبدالرحمن', '97xmohmans@gmail.com': 'محمد', 'reem.20.st@gmail.com': 'ريم', 'nouraalhuthaily@gmail.com': 'نورة',
};
export const nameOf = (r) => (r && (r.src === 'import' || r.byName === 'من ملف الإكسل') ? 'من ملف الإكسل' : NAMES[String(r?.by || '').toLowerCase()] || r?.by || '');
export const nameOfEmail = (e) => NAMES[String(e || '').toLowerCase()] || e || '';

export const ITEM_AR = {
  'Scarf': 'شالات (شراء)',
  'Edge sewing + leather patch sewing': 'خياطة الأطراف والجلد',
  'Snap sewing': 'خياطة الطقطق',
  'Full sewing': 'الخياطة كاملة',
  'Repair': 'إصلاح/تعديل',
  'Tips': 'إكرامية',
  'Box printing (per box)': 'طباعة العلب',
  'Snaps (size 12)': 'طقطق مقاس 12',
  'NFC tag': 'شريحة NFC',
  'Leather patch with printing': 'جلد مطبوع',
  'One-scarf box': 'علبة شال واحد (D19)',
  'Two-scarf box': 'علبة شالين (T222)',
  'Tissue paper - white': 'ورق تغليف أبيض',
  'Tissue paper - brown': 'ورق تغليف بني',
  'Tissue paper - black': 'ورق تغليف أسود',
  'Sticker - inside': 'ستيكر داخلي',
  'Sticker - outside': 'ستيكر خارجي',
  'Story card': 'كرت القصة',
  'Care card': 'كرت العناية',
};
export const itemAr = (k) => ITEM_AR[k] || k;
// One service that took over from others (29 Dec 2026: all sewing at مصنع كيان in one payment). Until it has a
// price of its own (its first payment), the scarf cost counts the services it replaced.
export const REPLACES = { 'Full sewing': ['Edge sewing + leather patch sewing', 'Snap sewing'] };
// Manufacturing costs with no supplies of their own (31 Dec 2026): repairs or alterations and tips. Their total,
// with any «تصنيع» expense that has no item, is spread over every scarf bought, as part of the scarf cost.
export const OVERHEAD_ITEMS = ['Repair', 'Tips'];
// tips and porters: on every scarf in stock, raw and finished alike (repairs stay on the finished ones)
export const SPREAD_ITEMS = ['Tips'];

export const KIND_AR = { scarf: 'الشالات', supply: 'المستلزمات', pack: 'التغليف' };

export const TYPE_AR = {
  Goods: 'بضاعة', Manufacturing: 'تصنيع', Purchases: 'مشتريات', Packging: 'تغليف', Branding: 'هوية وطباعة',
  Sample: 'عينات وتجارب', Logistic: 'نقل ومصاريف صغيرة', Marketing: 'تسويق', Store: 'المتجر والموقع',
  Government: 'حكومي وتأسيس', Photography: 'تصوير',
};
export const typeAr = (k) => TYPE_AR[k] || k || '—';

export const PAYER_AR = { Abdulrahman: 'عبدالرحمن', Mohammed: 'محمد', Reem: 'ريم', Bank: 'حساب البنك' };
export const payerAr = (k) => PAYER_AR[k] || k || '—';
// A side of a settlement: a partner or the bank account.
export const partyAr = (k) => (k === 'Bank' ? 'البنك' : payerAr(k));

// Colour marks for the scarf tags "scarf colour / pattern colour", sampled from photos of
// the real scarves. The same word can look different as the scarf body (soft, heathered)
// and as the pattern (bright threads), so each part has its own map.
const HEX_B = {
  'أحمر': '#AE2331', 'أحمر ناري': '#E5532A', 'أخضر': '#42958D', 'أزرق': '#5F84B4', 'كحلي': '#3E4E70',
  'عودي': '#6F483E', 'عنابي': '#86483E', 'بني': '#8A5A3A', 'بيج': '#968572', 'فحمي': '#514D47', 'ذهبي': '#DAA262',
};
const HEX_P = {
  'ذهبي': '#DDA35F', 'أسود': '#1F1A1A', 'تركوازي': '#1F8487', 'أزرق': '#5B8DDC', 'أبيض': '#F3E7DD',
  'أحمر': '#DD2F3C', 'عنابي': '#6E3037', 'لافندر': '#CC4069', 'أحمر ناري': '#E9542A', 'أخضر': '#2F8A7F',
};
const HEX = {
  'أحمر ناري': '#E5532A', 'أحمر': '#AE2331', 'ذهبي': '#DAA262', 'أسود': '#1F1A1A', 'أخضر': '#42958D',
  'أزرق': '#5F84B4', 'كحلي': '#3E4E70', 'عودي': '#6F483E', 'بني': '#8A5A3A', 'عنابي': '#86483E',
  'تركوازي': '#1F8487', 'أبيض': '#F3E7DD', 'فوشي': '#C2185B', 'باذنجاني': '#4A2146', 'فحمي': '#514D47',
  'بيج': '#968572', 'لافندر': '#CC4069', 'وردي': '#E8A0B0', 'رمادي': '#8E8E8E', 'برتقالي': '#E07A22', 'زيتي': '#5B6B2E', 'سماوي': '#7EC4E6',
};
// Scarves photographed one by one: their exact scarf and pattern colours.
const TAG_HEX = {
  'أحمر / ذهبي': ['#9E1A25', '#D9884D'], 'أحمر / أسود': ['#C62537', '#1F1414'], 'أحمر / تركوازي': ['#A92332', '#24897F'],
  'أحمر / أزرق': ['#AE2131', '#5088D9'], 'أحمر / أبيض': ['#C32D28', '#F3E2D6'], 'كحلي / أحمر': ['#485981', '#E0373F'],
  'كحلي / ذهبي': ['#334260', '#E2B06C'], 'أزرق / أحمر': ['#6587B1', '#CA365D'], 'أزرق / عنابي': ['#5980B6', '#6E3037'],
  'أخضر / أسود': ['#42A6A1', '#0F1717'], 'أخضر / لافندر': ['#4F958D', '#D6436F'], 'أخضر / ذهبي': ['#206965', '#E0A662'],
  'عنابي / ذهبي': ['#8B5351', '#D69C5A'], 'عنابي / أحمر': ['#823D2B', '#E8252B'], 'عودي / أحمر': ['#785042', '#E3213C'],
  'عودي / أزرق': ['#66403B', '#6692DF'], 'فحمي / أحمر ناري': ['#514D47', '#F05425'], 'بيج / تركوازي': ['#968572', '#17808E'],
};

// Colours grouped by the scarf colour (the part before "/"): each group together,
// groups and pattern colours in Arabic alphabetical order, «كل الألوان» first.
export const baseOf = (tag) => String(tag || '').split('/')[0].trim();
const patternOf = (tag) => String(tag || '').split('/').slice(1).join('/').trim();
const arCmp = (a, b) => a.localeCompare(b, 'ar');
export function sortColours(list) {
  const out = [...new Set((list || []).filter(Boolean))];
  return out.sort((a, b) => (a === ALL_COLOURS ? -1 : b === ALL_COLOURS ? 1 : arCmp(baseOf(a), baseOf(b)) || arCmp(patternOf(a), patternOf(b))));
}
export function hexOf(name, role = 'b') {
  const n = String(name || '').trim();
  return (role === 'p' ? HEX_P[n] : HEX_B[n]) || HEX[n] || '#BFB3A3';
}
export function swatch(tag) {
  if (!tag) return '<span class="sw sw-none" aria-hidden="true"></span>';
  if (tag === ALL_COLOURS) return '<span class="sw sw-all" aria-hidden="true"></span>';
  const [a, b] = String(tag).split('/').map((s) => s.trim());
  const t = TAG_HEX[`${a} / ${b}`];
  const ca = t ? t[0] : hexOf(a, 'b'), cb = t ? t[1] : hexOf(b || a, b ? 'p' : 'b');
  return `<span class="sw" aria-hidden="true" style="--a:${ca};--b:${cb}"></span>`;
}
