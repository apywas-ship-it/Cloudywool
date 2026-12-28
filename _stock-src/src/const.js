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

// Place names stay as stored; some are shown with a clearer word.
const PLACE_AR = { 'هدر': 'تالف' };
export const placeAr = (p) => PLACE_AR[p] || p;

export const ITEM_AR = {
  'Scarf': 'شالات (شراء)',
  'Edge sewing + leather patch sewing': 'خياطة الأطراف والجلد',
  'Snap sewing': 'خياطة الطقطق',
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

export const KIND_AR = { scarf: 'الشالات', supply: 'المستلزمات', pack: 'التغليف' };

export const TYPE_AR = {
  Goods: 'بضاعة', Manufacturing: 'تصنيع', Purchases: 'مشتريات', Packging: 'تغليف', Branding: 'هوية وطباعة',
  Sample: 'عينات وتجارب', Logistic: 'نقل ومصاريف صغيرة', Marketing: 'تسويق', Store: 'المتجر والموقع',
  Government: 'حكومي وتأسيس',
};
export const typeAr = (k) => TYPE_AR[k] || k || '—';

export const PAYER_AR = { Abdulrahman: 'عبدالرحمن', Mohammed: 'محمد', Reem: 'ريم', Bank: 'حساب البنك' };
export const payerAr = (k) => PAYER_AR[k] || k || '—';

// Colour swatches for the scarf tags "scarf colour / pattern colour".
const HEX = {
  'أحمر ناري': '#E2471D', 'أحمر': '#A82630', 'ذهبي': '#C9A24B', 'أسود': '#1E1E1E', 'أخضر': '#2E6A3B',
  'أزرق': '#2C59A0', 'كحلي': '#1C2846', 'عودي': '#4A2B24', 'بني': '#7A4A2C', 'عنابي': '#6A1C2C',
  'تركوازي': '#27A6A3', 'أبيض': '#F3EFE7', 'فوشي': '#C2185B', 'باذنجاني': '#4A2146', 'فحمي': '#383A3D',
  'بيج': '#D8C3A3', 'وردي': '#E8A0B0', 'رمادي': '#8E8E8E', 'برتقالي': '#E07A22', 'زيتي': '#5B6B2E', 'سماوي': '#7EC4E6',
};
export function hexOf(name) {
  const n = String(name || '').trim();
  return HEX[n] || '#BFB3A3';
}
export function swatch(tag) {
  if (!tag) return '<span class="sw sw-none" aria-hidden="true"></span>';
  if (tag === ALL_COLOURS) return '<span class="sw sw-all" aria-hidden="true"></span>';
  const [a, b] = String(tag).split('/').map((s) => s.trim());
  return `<span class="sw" aria-hidden="true" style="--a:${hexOf(a)};--b:${hexOf(b || a)}"></span>`;
}
